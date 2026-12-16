import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isShareExhausted, isShareExpired } from '../../shared/format';
import type { ServiceRecord, ShareRecord, ShortLinkRecord } from '../../shared/types';
import type { BlobReadResult, StorageAdapter, StorageRuntimeCapabilities } from './types';

interface LocalDatabaseSnapshot {
  version: number;
  shares: ShareRecord[];
  services: ServiceRecord[];
  shortlinks: ShortLinkRecord[];
}

function createEmptyDb(): LocalDatabaseSnapshot {
  return {
    version: 1,
    shares: [],
    services: [],
    shortlinks: []
  };
}

export class LocalFsStorageAdapter implements StorageAdapter {
  private readonly dataDir: string;
  private readonly dbPath: string;
  private readonly filesDir: string;
  private readonly maxFileSizeBytes: number;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(options: { dataDir: string; maxLocalFileMb?: number }) {
    this.dataDir = path.resolve(options.dataDir);
    this.dbPath = path.join(this.dataDir, 'db.json');
    this.filesDir = path.join(this.dataDir, 'files');
    this.maxFileSizeBytes = Math.max(1, options.maxLocalFileMb ?? 100) * 1024 * 1024;
  }

  getCapabilities(): StorageRuntimeCapabilities {
    return {
      runtime: 'node',
      blobBackend: 'local-fs',
      maxFileSizeBytes: this.maxFileSizeBytes
    };
  }

  private async ensureDirs(): Promise<void> {
    await fsp.mkdir(this.filesDir, { recursive: true });
  }

  private async readDb(): Promise<LocalDatabaseSnapshot> {
    await this.ensureDirs();
    try {
      const raw = await fsp.readFile(this.dbPath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<LocalDatabaseSnapshot>;
      return {
        version: 1,
        shares: Array.isArray(parsed.shares) ? parsed.shares : [],
        services: Array.isArray(parsed.services) ? parsed.services : [],
        shortlinks: Array.isArray(parsed.shortlinks) ? parsed.shortlinks : []
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return createEmptyDb();
      }
      throw err;
    }
  }

  private async writeDbAtomic(snapshot: LocalDatabaseSnapshot): Promise<void> {
    await this.ensureDirs();
    const tmpPath = `${this.dbPath}.${crypto.randomUUID()}.tmp`;
    await fsp.writeFile(tmpPath, JSON.stringify(snapshot, null, 2), 'utf-8');
    await fsp.rename(tmpPath, this.dbPath);
  }

  private mutate<T>(fn: (db: LocalDatabaseSnapshot) => Promise<T> | T): Promise<T> {
    let result!: T;
    const next = this.writeQueue.then(async () => {
      const db = await this.readDb();
      result = await fn(db);
      await this.writeDbAtomic(db);
    });
    // Keep queue alive even if one mutation rejects
    this.writeQueue = next.catch(() => {});
    return next.then(() => result);
  }

  private resolveSafeBlobPath(key: string): string {
    const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
    const full = path.resolve(this.filesDir, safeKey);
    if (!full.startsWith(this.filesDir)) {
      throw new Error('Invalid storage key');
    }
    return full;
  }

  async createShare(record: ShareRecord): Promise<ShareRecord> {
    return this.mutate((db) => {
      if (db.shares.some((s) => s.code === record.code)) {
        throw new Error('提取码已存在，请换一个');
      }
      db.shares.unshift(record);
      return record;
    });
  }

  async getShareByCode(code: string): Promise<ShareRecord | null> {
    const db = await this.readDb();
    return db.shares.find((s) => s.code === code) ?? null;
  }

  async getShareById(id: string): Promise<ShareRecord | null> {
    const db = await this.readDb();
    return db.shares.find((s) => s.id === id) ?? null;
  }

  async listShares(options?: { onlyPublic?: boolean; includeExpired?: boolean }): Promise<ShareRecord[]> {
    const db = await this.readDb();
    let list = db.shares.slice();
    if (options?.onlyPublic) {
      list = list.filter((s) => s.visibility === 'public');
    }
    if (!options?.includeExpired) {
      const now = Date.now();
      list = list.filter((s) => !isShareExpired(s, now) && !isShareExhausted(s));
    }
    list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return list;
  }

  async incrementShareDownload(id: string): Promise<{ allowed: boolean; record: ShareRecord | null }> {
    return this.mutate((db) => {
      const target = db.shares.find((s) => s.id === id);
      if (!target) return { allowed: false, record: null };
      if (target.maxDownloads !== null && target.downloadCount >= target.maxDownloads) {
        return { allowed: false, record: target };
      }
      target.downloadCount += 1;
      return { allowed: true, record: { ...target } };
    });
  }

  async deleteShare(id: string): Promise<boolean> {
    let removedRecord: ShareRecord | null = null;
    const deleted = await this.mutate((db) => {
      const idx = db.shares.findIndex((s) => s.id === id);
      if (idx === -1) return false;
      removedRecord = db.shares[idx];
      db.shares.splice(idx, 1);
      return true;
    });
    if (deleted && removedRecord) {
      await this.deleteBlob(removedRecord);
    }
    return deleted;
  }

  async cleanupExpiredShares(): Promise<number> {
    const expiredRecords: ShareRecord[] = [];
    const now = Date.now();
    await this.mutate((db) => {
      const kept: ShareRecord[] = [];
      for (const item of db.shares) {
        if (isShareExpired(item, now) || isShareExhausted(item)) {
          expiredRecords.push(item);
        } else {
          kept.push(item);
        }
      }
      db.shares = kept;
    });
    for (const item of expiredRecords) {
      await this.deleteBlob(item);
    }
    return expiredRecords.length;
  }

  async putBlob(
    _shareId: string,
    key: string,
    body: ReadableStream<Uint8Array> | Uint8Array,
    options: { contentType: string; sizeBytes: number }
  ): Promise<'local-fs'> {
    if (options.sizeBytes > this.maxFileSizeBytes) {
      throw new Error(
        `文件超过当前存储上限（${Math.round(this.maxFileSizeBytes / (1024 * 1024))} MB）`
      );
    }
    await this.ensureDirs();
    const targetPath = this.resolveSafeBlobPath(key);
    if (body instanceof Uint8Array) {
      await fsp.writeFile(targetPath, body);
    } else {
      let written = 0;
      const limit = this.maxFileSizeBytes;
      const reader = body.getReader();
      const nodeReadable = new Readable({
        async read() {
          try {
            const { done, value } = await reader.read();
            if (done) {
              this.push(null);
              return;
            }
            if (value) {
              written += value.byteLength;
              if (written > limit) {
                await reader.cancel();
                this.destroy(new Error(`文件超过当前存储上限（${Math.round(limit / (1024 * 1024))} MB）`));
                return;
              }
              this.push(Buffer.from(value));
            }
          } catch (err) {
            this.destroy(err instanceof Error ? err : new Error(String(err)));
          }
        }
      });
      try {
        await pipeline(nodeReadable, fs.createWriteStream(targetPath));
      } catch (err) {
        await fsp.unlink(targetPath).catch(() => {});
        throw err;
      }
    }
    return 'local-fs';
  }

  async getBlob(record: ShareRecord): Promise<BlobReadResult | null> {
    if (record.storageBackend !== 'local-fs' || !record.storageKey) return null;
    const targetPath = this.resolveSafeBlobPath(record.storageKey);
    try {
      const stat = await fsp.stat(targetPath);
      const nodeStream = fs.createReadStream(targetPath);
      const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;
      return {
        stream: webStream,
        size: stat.size,
        contentType: record.mimeType
      };
    } catch {
      return null;
    }
  }

  async deleteBlob(record: ShareRecord): Promise<void> {
    if (record.storageBackend !== 'local-fs' || !record.storageKey) return;
    const targetPath = this.resolveSafeBlobPath(record.storageKey);
    await fsp.unlink(targetPath).catch(() => {});
  }

  async listServices(options?: { onlyPublic?: boolean }): Promise<ServiceRecord[]> {
    const db = await this.readDb();
    let list = db.services.slice();
    if (options?.onlyPublic) {
      list = list.filter((s) => s.visibility === 'public');
    }
    list.sort((a, b) => a.category.localeCompare(b.category) || a.createdAt.localeCompare(b.createdAt));
    return list;
  }

  async getServiceById(id: string): Promise<ServiceRecord | null> {
    const db = await this.readDb();
    return db.services.find((s) => s.id === id) ?? null;
  }

  async getServiceBySlug(slug: string): Promise<ServiceRecord | null> {
    const db = await this.readDb();
    return db.services.find((s) => s.slug === slug) ?? null;
  }

  async saveService(record: ServiceRecord): Promise<ServiceRecord> {
    return this.mutate((db) => {
      const conflict = db.services.find((s) => s.slug === record.slug && s.id !== record.id);
      if (conflict) {
        throw new Error(`服务路径标识 "${record.slug}" 已被占用`);
      }
      const idx = db.services.findIndex((s) => s.id === record.id);
      if (idx === -1) {
        db.services.push(record);
      } else {
        db.services[idx] = record;
      }
      return record;
    });
  }

  async deleteService(id: string): Promise<boolean> {
    return this.mutate((db) => {
      const idx = db.services.findIndex((s) => s.id === id);
      if (idx === -1) return false;
      db.services.splice(idx, 1);
      return true;
    });
  }

  async listShortLinks(): Promise<ShortLinkRecord[]> {
    const db = await this.readDb();
    return db.shortlinks.slice().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async getShortLink(slug: string): Promise<ShortLinkRecord | null> {
    const db = await this.readDb();
    return db.shortlinks.find((l) => l.slug === slug) ?? null;
  }

  async createShortLink(record: ShortLinkRecord): Promise<ShortLinkRecord> {
    return this.mutate((db) => {
      if (db.shortlinks.some((l) => l.slug === record.slug)) {
        throw new Error(`短链标识 "${record.slug}" 已存在`);
      }
      db.shortlinks.unshift(record);
      return record;
    });
  }

  async incrementShortLinkClicks(slug: string): Promise<void> {
    await this.mutate((db) => {
      const target = db.shortlinks.find((l) => l.slug === slug);
      if (target) target.clicks += 1;
    });
  }

  async deleteShortLink(slug: string): Promise<boolean> {
    return this.mutate((db) => {
      const idx = db.shortlinks.findIndex((l) => l.slug === slug);
      if (idx === -1) return false;
      db.shortlinks.splice(idx, 1);
      return true;
    });
  }
}

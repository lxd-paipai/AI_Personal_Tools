import { isShareExhausted, isShareExpired } from '../../shared/format';
import type { ServiceRecord, ShareRecord, ShortLinkRecord } from '../../shared/types';
import { base64ToBytes, bytesToBase64 } from '../security';
import type { BlobReadResult, StorageAdapter, StorageRuntimeCapabilities } from './types';

// 512 KB raw bytes -> ~683 KB base64 text, safely under Cloudflare D1's 2 MB row limit
const D1_CHUNK_RAW_BYTES = 512 * 1024;

const initializedDbs = new WeakSet<D1Database>();

const INIT_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS shares (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    file_name TEXT,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    text_content TEXT,
    storage_backend TEXT NOT NULL,
    storage_key TEXT,
    visibility TEXT NOT NULL DEFAULT 'private',
    max_downloads INTEGER,
    download_count INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shares_code ON shares(code)`,
  `CREATE INDEX IF NOT EXISTS idx_shares_visibility_created ON shares(visibility, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS share_chunks (
    share_id TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (share_id, chunk_index)
  )`,
  `CREATE TABLE IF NOT EXISTS services (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '我的服务',
    target_url TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'link',
    visibility TEXT NOT NULL DEFAULT 'public',
    icon TEXT NOT NULL DEFAULT 'globe',
    accent TEXT NOT NULL DEFAULT 'indigo',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_services_slug ON services(slug)`,
  `CREATE TABLE IF NOT EXISTS shortlinks (
    slug TEXT PRIMARY KEY,
    target_url TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    clicks INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`
];

interface ShareRow {
  id: string;
  code: string;
  kind: 'file' | 'text';
  title: string;
  description: string;
  file_name: string | null;
  mime_type: string;
  size_bytes: number;
  text_content: string | null;
  storage_backend: 'inline' | 'r2' | 'd1-chunks' | 'local-fs';
  storage_key: string | null;
  visibility: 'public' | 'private';
  max_downloads: number | null;
  download_count: number;
  expires_at: string | null;
  created_at: string;
}

interface ServiceRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  target_url: string;
  mode: 'link' | 'iframe' | 'proxy';
  visibility: 'public' | 'admin';
  icon: string;
  accent: string;
  created_at: string;
  updated_at: string;
}

interface ShortLinkRow {
  slug: string;
  target_url: string;
  title: string;
  clicks: number;
  created_at: string;
}

function mapShareRow(row: ShareRow): ShareRecord {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    title: row.title,
    description: row.description,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    textContent: row.text_content,
    storageBackend: row.storage_backend,
    storageKey: row.storage_key,
    visibility: row.visibility,
    maxDownloads: row.max_downloads === null ? null : Number(row.max_downloads),
    downloadCount: Number(row.download_count),
    expiresAt: row.expires_at,
    createdAt: row.created_at
  };
}

function mapServiceRow(row: ServiceRow): ServiceRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category,
    targetUrl: row.target_url,
    mode: row.mode,
    visibility: row.visibility,
    icon: row.icon,
    accent: row.accent,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapShortLinkRow(row: ShortLinkRow): ShortLinkRecord {
  return {
    slug: row.slug,
    targetUrl: row.target_url,
    title: row.title,
    clicks: Number(row.clicks),
    createdAt: row.created_at
  };
}

async function readStreamWithLimit(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`文件超出单文件限制 (${Math.round(maxBytes / (1024 * 1024))} MB)`);
      }
      chunks.push(value);
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export class CloudflareStorageAdapter implements StorageAdapter {
  private readonly db: D1Database;
  private readonly bucket?: R2Bucket;
  private readonly maxFileSizeBytes: number;

  constructor(options: {
    db: D1Database;
    bucket?: R2Bucket;
    maxD1FileMb?: number;
    maxR2FileMb?: number;
  }) {
    this.db = options.db;
    this.bucket = options.bucket;
    const maxMb = options.bucket
      ? Math.max(1, options.maxR2FileMb ?? 50)
      : Math.max(1, options.maxD1FileMb ?? 4);
    this.maxFileSizeBytes = maxMb * 1024 * 1024;
  }

  private async ensureSchema(): Promise<void> {
    if (initializedDbs.has(this.db)) return;
    await this.db.batch(INIT_STATEMENTS.map((sql) => this.db.prepare(sql)));
    initializedDbs.add(this.db);
  }

  getCapabilities(): StorageRuntimeCapabilities {
    return {
      runtime: 'cloudflare-workers',
      blobBackend: this.bucket ? 'r2' : 'd1-chunks',
      maxFileSizeBytes: this.maxFileSizeBytes
    };
  }

  async createShare(record: ShareRecord): Promise<ShareRecord> {
    await this.ensureSchema();
    await this.db
      .prepare(
        `INSERT INTO shares (
          id, code, kind, title, description, file_name, mime_type, size_bytes,
          text_content, storage_backend, storage_key, visibility,
          max_downloads, download_count, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        record.id,
        record.code,
        record.kind,
        record.title,
        record.description,
        record.fileName,
        record.mimeType,
        record.sizeBytes,
        record.textContent,
        record.storageBackend,
        record.storageKey,
        record.visibility,
        record.maxDownloads,
        record.downloadCount,
        record.expiresAt,
        record.createdAt
      )
      .run();
    return record;
  }

  async getShareByCode(code: string): Promise<ShareRecord | null> {
    await this.ensureSchema();
    const row = await this.db
      .prepare('SELECT * FROM shares WHERE code = ? LIMIT 1')
      .bind(code)
      .first<ShareRow>();
    return row ? mapShareRow(row) : null;
  }

  async getShareById(id: string): Promise<ShareRecord | null> {
    await this.ensureSchema();
    const row = await this.db
      .prepare('SELECT * FROM shares WHERE id = ? LIMIT 1')
      .bind(id)
      .first<ShareRow>();
    return row ? mapShareRow(row) : null;
  }

  async listShares(options?: { onlyPublic?: boolean; includeExpired?: boolean }): Promise<ShareRecord[]> {
    await this.ensureSchema();
    const sql = options?.onlyPublic
      ? "SELECT * FROM shares WHERE visibility = 'public' ORDER BY created_at DESC LIMIT 200"
      : 'SELECT * FROM shares ORDER BY created_at DESC LIMIT 300';
    const { results } = await this.db.prepare(sql).all<ShareRow>();
    const items = (results ?? []).map(mapShareRow);
    if (options?.includeExpired) return items;
    const now = Date.now();
    return items.filter((item) => !isShareExpired(item, now) && !isShareExhausted(item));
  }

  async incrementShareDownload(id: string): Promise<{ allowed: boolean; record: ShareRecord | null }> {
    await this.ensureSchema();
    const res = await this.db
      .prepare(
        `UPDATE shares
         SET download_count = download_count + 1
         WHERE id = ? AND (max_downloads IS NULL OR download_count < max_downloads)`
      )
      .bind(id)
      .run();
    const updated = await this.getShareById(id);
    const changes = res.meta?.changes ?? 0;
    return { allowed: changes > 0, record: updated };
  }

  async deleteShare(id: string): Promise<boolean> {
    await this.ensureSchema();
    const existing = await this.getShareById(id);
    if (!existing) return false;
    await this.deleteBlob(existing);
    await this.db.prepare('DELETE FROM share_chunks WHERE share_id = ?').bind(id).run();
    const res = await this.db.prepare('DELETE FROM shares WHERE id = ?').bind(id).run();
    return (res.meta?.changes ?? 0) > 0;
  }

  async cleanupExpiredShares(): Promise<number> {
    await this.ensureSchema();
    const all = await this.listShares({ includeExpired: true });
    const now = Date.now();
    const targets = all.filter((item) => isShareExpired(item, now) || isShareExhausted(item));
    let removed = 0;
    for (const target of targets) {
      const ok = await this.deleteShare(target.id);
      if (ok) removed += 1;
    }
    return removed;
  }

  async putBlob(
    shareId: string,
    key: string,
    body: ReadableStream<Uint8Array> | Uint8Array,
    options: { contentType: string; sizeBytes: number }
  ): Promise<'r2' | 'd1-chunks'> {
    await this.ensureSchema();
    if (options.sizeBytes > this.maxFileSizeBytes) {
      throw new Error(
        `文件超过当前存储上限（${Math.round(this.maxFileSizeBytes / (1024 * 1024))} MB）`
      );
    }

    if (this.bucket) {
      // Stream directly to R2 without buffering entire file in Worker memory
      await this.bucket.put(key, body, {
        httpMetadata: { contentType: options.contentType }
      });
      return 'r2';
    }

    // Card-free D1 fallback: split into <= 512 KB base64 chunks
    const bytes =
      body instanceof Uint8Array
        ? body
        : await readStreamWithLimit(body, this.maxFileSizeBytes);

    const statements: D1PreparedStatement[] = [];
    let chunkIndex = 0;
    for (let offset = 0; offset < bytes.byteLength; offset += D1_CHUNK_RAW_BYTES) {
      const slice = bytes.subarray(offset, Math.min(offset + D1_CHUNK_RAW_BYTES, bytes.byteLength));
      statements.push(
        this.db
          .prepare('INSERT INTO share_chunks (share_id, chunk_index, data) VALUES (?, ?, ?)')
          .bind(shareId, chunkIndex, bytesToBase64(slice))
      );
      chunkIndex += 1;
    }
    if (statements.length === 0) {
      statements.push(
        this.db
          .prepare('INSERT INTO share_chunks (share_id, chunk_index, data) VALUES (?, ?, ?)')
          .bind(shareId, 0, '')
      );
    }
    await this.db.batch(statements);
    return 'd1-chunks';
  }

  async getBlob(record: ShareRecord): Promise<BlobReadResult | null> {
    await this.ensureSchema();
    if (record.storageBackend === 'r2') {
      if (!this.bucket || !record.storageKey) return null;
      const obj = await this.bucket.get(record.storageKey);
      if (!obj) return null;
      return {
        stream: obj.body,
        size: obj.size,
        contentType: obj.httpMetadata?.contentType || record.mimeType
      };
    }

    if (record.storageBackend === 'd1-chunks') {
      const countRow = await this.db
        .prepare('SELECT COUNT(*) as total FROM share_chunks WHERE share_id = ?')
        .bind(record.id)
        .first<{ total: number }>();
      const totalChunks = Number(countRow?.total ?? 0);
      if (totalChunks === 0) return null;

      const db = this.db;
      const shareId = record.id;
      let nextIndex = 0;
      const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          if (nextIndex >= totalChunks) {
            controller.close();
            return;
          }
          const row = await db
            .prepare('SELECT data FROM share_chunks WHERE share_id = ? AND chunk_index = ?')
            .bind(shareId, nextIndex)
            .first<{ data: string }>();
          nextIndex += 1;
          if (row && row.data.length > 0) {
            controller.enqueue(base64ToBytes(row.data));
          }
        }
      });

      return {
        stream,
        size: record.sizeBytes,
        contentType: record.mimeType
      };
    }

    return null;
  }

  async deleteBlob(record: ShareRecord): Promise<void> {
    if (record.storageBackend === 'r2' && this.bucket && record.storageKey) {
      await this.bucket.delete(record.storageKey);
    } else if (record.storageBackend === 'd1-chunks') {
      await this.db.prepare('DELETE FROM share_chunks WHERE share_id = ?').bind(record.id).run();
    }
  }

  async listServices(options?: { onlyPublic?: boolean }): Promise<ServiceRecord[]> {
    await this.ensureSchema();
    const sql = options?.onlyPublic
      ? "SELECT * FROM services WHERE visibility = 'public' ORDER BY category ASC, created_at ASC"
      : 'SELECT * FROM services ORDER BY category ASC, created_at ASC';
    const { results } = await this.db.prepare(sql).all<ServiceRow>();
    return (results ?? []).map(mapServiceRow);
  }

  async getServiceById(id: string): Promise<ServiceRecord | null> {
    await this.ensureSchema();
    const row = await this.db
      .prepare('SELECT * FROM services WHERE id = ? LIMIT 1')
      .bind(id)
      .first<ServiceRow>();
    return row ? mapServiceRow(row) : null;
  }

  async getServiceBySlug(slug: string): Promise<ServiceRecord | null> {
    await this.ensureSchema();
    const row = await this.db
      .prepare('SELECT * FROM services WHERE slug = ? LIMIT 1')
      .bind(slug)
      .first<ServiceRow>();
    return row ? mapServiceRow(row) : null;
  }

  async saveService(record: ServiceRecord): Promise<ServiceRecord> {
    await this.ensureSchema();
    await this.db
      .prepare(
        `INSERT INTO services (
          id, slug, name, description, category, target_url, mode,
          visibility, icon, accent, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          slug = excluded.slug,
          name = excluded.name,
          description = excluded.description,
          category = excluded.category,
          target_url = excluded.target_url,
          mode = excluded.mode,
          visibility = excluded.visibility,
          icon = excluded.icon,
          accent = excluded.accent,
          updated_at = excluded.updated_at`
      )
      .bind(
        record.id,
        record.slug,
        record.name,
        record.description,
        record.category,
        record.targetUrl,
        record.mode,
        record.visibility,
        record.icon,
        record.accent,
        record.createdAt,
        record.updatedAt
      )
      .run();
    return record;
  }

  async deleteService(id: string): Promise<boolean> {
    await this.ensureSchema();
    const res = await this.db.prepare('DELETE FROM services WHERE id = ?').bind(id).run();
    return (res.meta?.changes ?? 0) > 0;
  }

  async listShortLinks(): Promise<ShortLinkRecord[]> {
    await this.ensureSchema();
    const { results } = await this.db
      .prepare('SELECT * FROM shortlinks ORDER BY created_at DESC LIMIT 200')
      .all<ShortLinkRow>();
    return (results ?? []).map(mapShortLinkRow);
  }

  async getShortLink(slug: string): Promise<ShortLinkRecord | null> {
    await this.ensureSchema();
    const row = await this.db
      .prepare('SELECT * FROM shortlinks WHERE slug = ? LIMIT 1')
      .bind(slug)
      .first<ShortLinkRow>();
    return row ? mapShortLinkRow(row) : null;
  }

  async createShortLink(record: ShortLinkRecord): Promise<ShortLinkRecord> {
    await this.ensureSchema();
    await this.db
      .prepare('INSERT INTO shortlinks (slug, target_url, title, clicks, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(record.slug, record.targetUrl, record.title, record.clicks, record.createdAt)
      .run();
    return record;
  }

  async incrementShortLinkClicks(slug: string): Promise<void> {
    await this.ensureSchema();
    await this.db.prepare('UPDATE shortlinks SET clicks = clicks + 1 WHERE slug = ?').bind(slug).run();
  }

  async deleteShortLink(slug: string): Promise<boolean> {
    await this.ensureSchema();
    const res = await this.db.prepare('DELETE FROM shortlinks WHERE slug = ?').bind(slug).run();
    return (res.meta?.changes ?? 0) > 0;
  }
}

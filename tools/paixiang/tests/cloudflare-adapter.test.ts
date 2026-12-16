import { describe, expect, it } from 'vitest';
import { CloudflareStorageAdapter } from '../src/server/storage/cloudflare';
import type { ShareRecord } from '../src/shared/types';

function createMockD1() {
  const chunks = new Map<string, Map<number, string>>();

  const makeStmt = (sql: string, args: unknown[] = []) => ({
    bind(...nextArgs: unknown[]) {
      return makeStmt(sql, nextArgs);
    },
    async run() {
      if (sql.includes('INSERT INTO share_chunks')) {
        const [shareId, chunkIndex, data] = args as [string, number, string];
        if (!chunks.has(shareId)) chunks.set(shareId, new Map());
        chunks.get(shareId)!.set(chunkIndex, data);
      } else if (sql.includes('DELETE FROM share_chunks')) {
        const [shareId] = args as [string];
        chunks.delete(shareId);
      }
      return { success: true, meta: { changes: 1 } };
    },
    async first<T>() {
      if (sql.includes('SELECT COUNT(*) as total FROM share_chunks')) {
        const [shareId] = args as [string];
        return { total: chunks.get(shareId)?.size ?? 0 } as T;
      }
      if (sql.includes('SELECT data FROM share_chunks')) {
        const [shareId, chunkIndex] = args as [string, number];
        const data = chunks.get(shareId)?.get(chunkIndex);
        return (data !== undefined ? { data } : null) as T;
      }
      return null;
    },
    async all() {
      return { results: [] };
    }
  });

  const db = {
    prepare(sql: string) {
      return makeStmt(sql);
    },
    async batch(stmts: Array<{ run: () => Promise<unknown> }>) {
      const results = [];
      for (const s of stmts) {
        results.push(await s.run());
      }
      return results;
    }
  } as unknown as D1Database;

  return { db, chunks };
}

function createMockR2() {
  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  const bucket = {
    async put(key: string, body: Uint8Array | ReadableStream<Uint8Array>, opts?: { httpMetadata?: { contentType?: string } }) {
      let bytes: Uint8Array;
      if (body instanceof Uint8Array) {
        bytes = body;
      } else {
        const reader = body.getReader();
        const parts: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            parts.push(value);
            total += value.byteLength;
          }
        }
        bytes = new Uint8Array(total);
        let offset = 0;
        for (const p of parts) {
          bytes.set(p, offset);
          offset += p.byteLength;
        }
      }
      objects.set(key, {
        body: bytes,
        contentType: opts?.httpMetadata?.contentType || 'application/octet-stream'
      });
    },
    async get(key: string) {
      const item = objects.get(key);
      if (!item) return null;
      return {
        size: item.body.byteLength,
        httpMetadata: { contentType: item.contentType },
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(item.body);
            controller.close();
          }
        })
      };
    },
    async delete(key: string) {
      objects.delete(key);
    }
  } as unknown as R2Bucket;

  return { bucket, objects };
}

async function readAllBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      parts.push(value);
      total += value.byteLength;
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    merged.set(p, offset);
    offset += p.byteLength;
  }
  return merged;
}

describe('CloudflareStorageAdapter dual blob modes', () => {
  it('supports card-free multi-chunk D1 storage when R2 is not bound', async () => {
    const { db, chunks } = createMockD1();
    const adapter = new CloudflareStorageAdapter({ db, maxD1FileMb: 4 });
    expect(adapter.getCapabilities().blobBackend).toBe('d1-chunks');

    // 700 KB payload spans 2 chunks (512 KB + 188 KB)
    const payload = new Uint8Array(700 * 1024);
    for (let i = 0; i < payload.length; i += 1) {
      payload[i] = i % 251;
    }

    const backend = await adapter.putBlob('share-1', 'key-1', payload, {
      contentType: 'application/octet-stream',
      sizeBytes: payload.byteLength
    });
    expect(backend).toBe('d1-chunks');
    expect(chunks.get('share-1')?.size).toBe(2);

    const record = {
      id: 'share-1',
      storageBackend: 'd1-chunks',
      storageKey: 'key-1',
      sizeBytes: payload.byteLength,
      mimeType: 'application/octet-stream'
    } as ShareRecord;

    const blob = await adapter.getBlob(record);
    expect(blob).not.toBeNull();
    const restored = await readAllBytes(blob!.stream);
    expect(restored.byteLength).toBe(payload.byteLength);
    expect(restored[0]).toBe(payload[0]);
    expect(restored[600000]).toBe(payload[600000]);
  });

  it('uses streaming R2 storage automatically when R2 bucket is bound', async () => {
    const { db } = createMockD1();
    const { bucket, objects } = createMockR2();
    const adapter = new CloudflareStorageAdapter({ db, bucket, maxR2FileMb: 50 });
    expect(adapter.getCapabilities().blobBackend).toBe('r2');

    const payload = new TextEncoder().encode('Hello R2 zero-egress storage!');
    const backend = await adapter.putBlob('share-2', 'r2-key', payload, {
      contentType: 'text/plain',
      sizeBytes: payload.byteLength
    });
    expect(backend).toBe('r2');
    expect(objects.has('r2-key')).toBe(true);

    const blob = await adapter.getBlob({
      id: 'share-2',
      storageBackend: 'r2',
      storageKey: 'r2-key',
      sizeBytes: payload.byteLength,
      mimeType: 'text/plain'
    } as ShareRecord);
    const text = new TextDecoder().decode(await readAllBytes(blob!.stream));
    expect(text).toBe('Hello R2 zero-egress storage!');
  });
});

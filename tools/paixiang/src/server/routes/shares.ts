import { Hono } from 'hono';
import {
  guessMimeType,
  isShareExhausted,
  isShareExpired,
  isValidCustomCode,
  normalizeCode,
  parseExpireToIso,
  toSharePublicDTO
} from '../../shared/format';
import type { ShareRecord, Visibility } from '../../shared/types';
import { requireAdminMiddleware, type AppEnv } from '../context';
import {
  buildContentDisposition,
  generateId,
  generatePickupCode,
  safeInlineContentType
} from '../security';

async function allocateUniqueCode(
  storage: AppEnv['Variables']['storage'],
  preferred?: string | null
): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  if (preferred && preferred.trim().length > 0) {
    const normalized = normalizeCode(preferred);
    if (!isValidCustomCode(normalized)) {
      return { ok: false, error: '自定义提取码需为 4~16 位字母或数字' };
    }
    const exists = await storage.getShareByCode(normalized);
    if (exists) {
      return { ok: false, error: `提取码 ${normalized} 已被占用，请更换一个` };
    }
    return { ok: true, code: normalized };
  }

  for (let i = 0; i < 8; i += 1) {
    const candidate = generatePickupCode(6);
    const exists = await storage.getShareByCode(candidate);
    if (!exists) return { ok: true, code: candidate };
  }
  return { ok: true, code: generatePickupCode(8) };
}

function parseMaxDownloads(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '' || raw === 'unlimited' || raw === '0') {
    return null;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.min(100000, Math.floor(n));
}

function parseVisibility(raw: unknown): Visibility {
  return raw === 'public' ? 'public' : 'private';
}

export function createShareRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  // Public gallery: returns only active public shares
  router.get('/public', async (c) => {
    const storage = c.get('storage');
    const items = await storage.listShares({ onlyPublic: true, includeExpired: false });
    return c.json({ items: items.map((item) => toSharePublicDTO(item)) });
  });

  // Admin list all shares (including private & expired for management)
  router.get('/admin/list', requireAdminMiddleware, async (c) => {
    const storage = c.get('storage');
    const items = await storage.listShares({ onlyPublic: false, includeExpired: true });
    return c.json({ items: items.map((item) => toSharePublicDTO(item)) });
  });

  // Admin cleanup expired/exhausted shares
  router.post('/admin/cleanup', requireAdminMiddleware, async (c) => {
    const storage = c.get('storage');
    const removedCount = await storage.cleanupExpiredShares();
    return c.json({ removedCount });
  });

  // Create share: supports both multipart/form-data (file upload) and application/json (text/Markdown share)
  router.post('/', requireAdminMiddleware, async (c) => {
    const storage = c.get('storage');
    const capabilities = storage.getCapabilities();
    const contentType = (c.req.header('content-type') || '').toLowerCase();

    if (contentType.includes('multipart/form-data')) {
      let formData: FormData;
      try {
        formData = await c.req.formData();
      } catch {
        return c.json({ error: '文件表单解析失败，请重试' }, 400);
      }

      const fileField = formData.get('file');
      if (!fileField || typeof fileField === 'string') {
        return c.json({ error: '请选择要上传的文件' }, 400);
      }

      const file = fileField as File;
      if (file.size > capabilities.maxFileSizeBytes) {
        const maxMb = Math.round(capabilities.maxFileSizeBytes / (1024 * 1024));
        return c.json(
          {
            error: `文件大小超出当前存储后端限制（上限 ${maxMb} MB，当前后端：${capabilities.blobBackend}）`,
            code: 'FILE_TOO_LARGE'
          },
          413
        );
      }

      const codeAlloc = await allocateUniqueCode(storage, String(formData.get('code') ?? ''));
      if (!codeAlloc.ok) {
        return c.json({ error: codeAlloc.error }, 400);
      }

      const id = generateId();
      const fileName = file.name || 'unnamed.bin';
      const title = String(formData.get('title') ?? '').trim() || fileName;
      const description = String(formData.get('description') ?? '').trim();
      const mimeType = file.type || guessMimeType(fileName);
      const visibility = parseVisibility(formData.get('visibility'));
      const maxDownloads = parseMaxDownloads(formData.get('maxDownloads'));
      const expiresAt = parseExpireToIso(String(formData.get('expire') ?? ''));
      const storageKey = `${id}-${fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80)}`;

      let backend: 'r2' | 'd1-chunks' | 'local-fs';
      try {
        backend = await storage.putBlob(id, storageKey, file.stream() as ReadableStream<Uint8Array>, {
          contentType: mimeType,
          sizeBytes: file.size
        });
      } catch (err) {
        return c.json(
          { error: err instanceof Error ? err.message : '文件保存失败' },
          413
        );
      }

      const record: ShareRecord = {
        id,
        code: codeAlloc.code,
        kind: 'file',
        title,
        description,
        fileName,
        mimeType,
        sizeBytes: file.size,
        textContent: null,
        storageBackend: backend,
        storageKey,
        visibility,
        maxDownloads,
        downloadCount: 0,
        expiresAt,
        createdAt: new Date().toISOString()
      };

      try {
        await storage.createShare(record);
      } catch (err) {
        await storage.deleteBlob(record);
        return c.json({ error: err instanceof Error ? err.message : '创建分享记录失败' }, 409);
      }

      return c.json({ item: toSharePublicDTO(record) }, 201);
    }

    // JSON text / Markdown / code snippet share
    let body: {
      title?: string;
      description?: string;
      content?: string;
      fileName?: string;
      mimeType?: string;
      code?: string;
      visibility?: string;
      maxDownloads?: number | string | null;
      expire?: string | null;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须为合法 JSON 或 multipart/form-data' }, 400);
    }

    const content = typeof body.content === 'string' ? body.content : '';
    if (!content.trim()) {
      return c.json({ error: '文本分享内容不能为空' }, 400);
    }

    const encodedBytes = new TextEncoder().encode(content);
    const maxTextBytes = 1024 * 1024; // 1 MB inline text cap (well below D1 2 MB row limit)
    if (encodedBytes.byteLength > maxTextBytes) {
      return c.json({ error: '在线文本分享单条不超过 1 MB，更大内容请作为文件上传' }, 413);
    }

    const codeAlloc = await allocateUniqueCode(storage, body.code);
    if (!codeAlloc.ok) {
      return c.json({ error: codeAlloc.error }, 400);
    }

    const fileName = (body.fileName || '').trim() || 'note.md';
    const title = (body.title || '').trim() || fileName.replace(/\.[^.]+$/, '') || '文本分享';
    const mimeType = body.mimeType || guessMimeType(fileName, 'text/markdown; charset=utf-8');

    const record: ShareRecord = {
      id: generateId(),
      code: codeAlloc.code,
      kind: 'text',
      title,
      description: (body.description || '').trim(),
      fileName,
      mimeType,
      sizeBytes: encodedBytes.byteLength,
      textContent: content,
      storageBackend: 'inline',
      storageKey: null,
      visibility: parseVisibility(body.visibility),
      maxDownloads: parseMaxDownloads(body.maxDownloads),
      downloadCount: 0,
      expiresAt: parseExpireToIso(body.expire),
      createdAt: new Date().toISOString()
    };

    try {
      await storage.createShare(record);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : '创建分享失败' }, 409);
    }

    return c.json({ item: toSharePublicDTO(record) }, 201);
  });

  // Lookup share metadata by pickup code
  router.get('/:code', async (c) => {
    const storage = c.get('storage');
    const code = normalizeCode(c.req.param('code'));
    if (!code) {
      return c.json({ error: '请输入有效的提取码' }, 400);
    }
    const record = await storage.getShareByCode(code);
    if (!record) {
      return c.json({ error: '未找到该提取码对应的资源，请核对后重试', code: 'NOT_FOUND' }, 404);
    }
    const isAdmin = c.get('isAdmin');
    if (!isAdmin && isShareExpired(record)) {
      return c.json({ error: '该分享已过期失效', code: 'EXPIRED' }, 410);
    }
    if (!isAdmin && isShareExhausted(record)) {
      return c.json({ error: '该分享已达到最大下载次数', code: 'EXHAUSTED' }, 410);
    }
    return c.json({ item: toSharePublicDTO(record) });
  });

  // Stream file preview or attachment download
  router.get('/:code/file', async (c) => {
    const storage = c.get('storage');
    const code = normalizeCode(c.req.param('code'));
    const record = await storage.getShareByCode(code);
    if (!record) {
      return c.json({ error: '资源不存在' }, 404);
    }

    const isAdmin = c.get('isAdmin');
    if (!isAdmin && isShareExpired(record)) {
      return c.json({ error: '该分享已过期失效', code: 'EXPIRED' }, 410);
    }
    if (!isAdmin && isShareExhausted(record)) {
      return c.json({ error: '该分享已达到最大下载次数', code: 'EXHAUSTED' }, 410);
    }

    const isDownload = c.req.query('download') !== '0';
    if (isDownload) {
      const inc = await storage.incrementShareDownload(record.id);
      if (!inc.allowed && !isAdmin) {
        return c.json({ error: '该分享已达到最大下载次数', code: 'EXHAUSTED' }, 410);
      }
    }

    const fileName = record.fileName || `${record.title}.txt`;
    const headers = new Headers();
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Cache-Control', 'private, no-store');
    headers.set('Content-Disposition', buildContentDisposition(fileName, isDownload));

    if (!isDownload) {
      // Sandbox untrusted inline previews to prevent XSS on same origin
      headers.set(
        'Content-Security-Policy',
        "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox"
      );
    }

    if (record.kind === 'text') {
      const text = record.textContent ?? '';
      headers.set(
        'Content-Type',
        isDownload ? record.mimeType : safeInlineContentType(record.mimeType)
      );
      return new Response(text, { status: 200, headers });
    }

    const blob = await storage.getBlob(record);
    if (!blob) {
      return c.json({ error: '底层文件内容缺失或已被清理' }, 404);
    }

    headers.set(
      'Content-Type',
      isDownload ? blob.contentType : safeInlineContentType(blob.contentType)
    );
    if (Number.isFinite(blob.size) && blob.size >= 0) {
      headers.set('Content-Length', String(blob.size));
    }

    return new Response(blob.stream, { status: 200, headers });
  });

  // Delete share by id or code (admin only)
  router.delete('/:idOrCode', requireAdminMiddleware, async (c) => {
    const storage = c.get('storage');
    const raw = c.req.param('idOrCode');
    let record = await storage.getShareById(raw);
    if (!record) {
      record = await storage.getShareByCode(normalizeCode(raw));
    }
    if (!record) {
      return c.json({ error: '分享记录不存在' }, 404);
    }
    await storage.deleteShare(record.id);
    return c.json({ deleted: true, id: record.id, code: record.code });
  });

  return router;
}

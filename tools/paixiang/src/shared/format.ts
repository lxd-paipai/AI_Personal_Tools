import type { PreviewKind, SharePublicDTO, ShareRecord } from './types';

export const APP_VERSION = '0.1.0';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[idx]}`;
}

export function normalizeCode(input: string): string {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/\/s\/([A-Za-z0-9_-]{3,32})/);
  const raw = urlMatch ? urlMatch[1] : trimmed;
  return raw.replace(/[\s-]+/g, '').toUpperCase();
}

export function isValidCustomCode(code: string): boolean {
  return /^[A-Z0-9]{4,16}$/.test(code);
}

export function normalizeSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{1,39}$/.test(slug);
}

export function parseExpireToIso(expire?: string | null, now = new Date()): string | null {
  if (!expire || expire === 'never' || expire === '0') {
    return null;
  }
  const normalized = expire.trim().toLowerCase();
  const match = normalized.match(/^(\d+)(m|h|d)$/);
  if (!match) {
    const parsed = Date.parse(expire);
    if (!Number.isNaN(parsed) && parsed > now.getTime()) {
      return new Date(parsed).toISOString();
    }
    return null;
  }
  const amount = Number(match[1]);
  const unit = match[2];
  const msMap: Record<string, number> = {
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000
  };
  const delta = amount * msMap[unit];
  if (!Number.isFinite(delta) || delta <= 0) return null;
  // Cap at 365 days
  const capped = Math.min(delta, 365 * 24 * 60 * 60 * 1000);
  return new Date(now.getTime() + capped).toISOString();
}

export function inferPreviewKind(mimeType: string, fileName?: string | null, kind?: 'file' | 'text'): PreviewKind {
  const lowerMime = (mimeType || '').toLowerCase();
  const lowerName = (fileName || '').toLowerCase();

  if (
    lowerMime.includes('markdown') ||
    lowerName.endsWith('.md') ||
    lowerName.endsWith('.mdx') ||
    lowerName.endsWith('.markdown')
  ) {
    return 'markdown';
  }
  if (kind === 'text') {
    return 'text';
  }
  if (
    lowerMime.startsWith('image/') &&
    !lowerMime.includes('svg') // SVG previewed as text/source to prevent active content execution
  ) {
    return 'image';
  }
  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return 'pdf';
  }
  if (lowerMime.startsWith('audio/')) {
    return 'audio';
  }
  if (lowerMime.startsWith('video/')) {
    return 'video';
  }
  if (
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/json' ||
    lowerMime === 'application/xml' ||
    lowerMime === 'application/javascript' ||
    lowerMime === 'image/svg+xml' ||
    /\.(txt|json|yaml|yml|toml|ini|env|ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|c|cpp|h|css|html|xml|sql|sh|ps1|log|csv|svg)$/i.test(
      lowerName
    )
  ) {
    return 'text';
  }
  return 'none';
}

export function guessMimeType(fileName: string, fallback = 'application/octet-stream'): string {
  const ext = fileName.toLowerCase().split('.').pop() || '';
  const map: Record<string, string> = {
    md: 'text/markdown; charset=utf-8',
    markdown: 'text/markdown; charset=utf-8',
    txt: 'text/plain; charset=utf-8',
    json: 'application/json; charset=utf-8',
    yaml: 'text/yaml; charset=utf-8',
    yml: 'text/yaml; charset=utf-8',
    csv: 'text/csv; charset=utf-8',
    html: 'text/html; charset=utf-8',
    css: 'text/css; charset=utf-8',
    js: 'application/javascript; charset=utf-8',
    ts: 'text/plain; charset=utf-8',
    tsx: 'text/plain; charset=utf-8',
    py: 'text/plain; charset=utf-8',
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif',
    svg: 'image/svg+xml',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    mp4: 'video/mp4',
    webm: 'video/webm',
    zip: 'application/zip',
    gz: 'application/gzip',
    tar: 'application/x-tar',
    '7z': 'application/x-7z-compressed'
  };
  return map[ext] || fallback;
}

export function isShareExpired(record: Pick<ShareRecord, 'expiresAt'>, now = Date.now()): boolean {
  if (!record.expiresAt) return false;
  const ts = Date.parse(record.expiresAt);
  return !Number.isNaN(ts) && ts <= now;
}

export function isShareExhausted(
  record: Pick<ShareRecord, 'maxDownloads' | 'downloadCount'>
): boolean {
  if (record.maxDownloads === null || record.maxDownloads === undefined) return false;
  return record.downloadCount >= record.maxDownloads;
}

export function toSharePublicDTO(record: ShareRecord, now = Date.now()): SharePublicDTO {
  const expired = isShareExpired(record, now);
  const exhausted = isShareExhausted(record);
  const remainingDownloads =
    record.maxDownloads === null ? null : Math.max(0, record.maxDownloads - record.downloadCount);

  return {
    id: record.id,
    code: record.code,
    kind: record.kind,
    title: record.title,
    description: record.description,
    fileName: record.fileName,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
    textContent: record.textContent,
    storageBackend: record.storageBackend,
    visibility: record.visibility,
    maxDownloads: record.maxDownloads,
    downloadCount: record.downloadCount,
    remainingDownloads,
    expiresAt: record.expiresAt,
    expired,
    exhausted,
    createdAt: record.createdAt,
    previewKind: inferPreviewKind(record.mimeType, record.fileName, record.kind),
    sharePath: `/s/${record.code}`,
    downloadUrl: `/api/shares/${encodeURIComponent(record.code)}/file?download=1`,
    previewUrl: `/api/shares/${encodeURIComponent(record.code)}/file?download=0`
  };
}

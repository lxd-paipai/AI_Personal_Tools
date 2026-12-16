import { timingSafeEqual as nodeTimingSafeEqual } from 'node:crypto';

const PICKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function generateId(): string {
  return crypto.randomUUID();
}

export function generatePickupCode(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += PICKUP_ALPHABET[bytes[i] % PICKUP_ALPHABET.length];
  }
  return out;
}

export function generateShortSlug(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  }
  return out;
}

export function generateRandomSecret(byteLength = 18): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

/**
 * Constant-time comparison of secrets using SHA-256 fixed-length hashing
 * plus SubtleCrypto / node:crypto timingSafeEqual (works in both Workers & Node.js).
 */
export async function constantTimeSecretEquals(provided: string, expected: string): Promise<boolean> {
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', textEncoder.encode(provided)),
    crypto.subtle.digest('SHA-256', textEncoder.encode(expected))
  ]);

  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView) => boolean;
  };
  if (typeof subtle.timingSafeEqual === 'function') {
    return subtle.timingSafeEqual(providedHash, expectedHash);
  }
  return nodeTimingSafeEqual(new Uint8Array(providedHash), new Uint8Array(expectedHash));
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(input: string): Uint8Array {
  const binary = atob(input);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

interface SessionPayload {
  role: 'admin';
  iat: number;
  exp: number;
  scope: 'web' | 'cli';
}

async function deriveHmacKey(secret: string): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.digest('SHA-256', textEncoder.encode(`paixiang-session:${secret}`));
  return crypto.subtle.importKey(
    'raw',
    keyMaterial,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signAdminToken(
  secret: string,
  options: { ttlSeconds?: number; scope?: 'web' | 'cli' } = {}
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = options.ttlSeconds ?? 7 * 24 * 60 * 60;
  const payload: SessionPayload = {
    role: 'admin',
    iat: nowSec,
    exp: nowSec + ttl,
    scope: options.scope ?? 'web'
  };
  const payloadB64 = bytesToBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const key = await deriveHmacKey(secret);
  const signature = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(signature));
  return `${payloadB64}.${sigB64}`;
}

export async function verifyAdminToken(token: string, secret: string): Promise<SessionPayload | null> {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  try {
    const key = await deriveHmacKey(secret);
    const sigBytes = base64UrlToBytes(sigB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer as ArrayBuffer,
      textEncoder.encode(payloadB64)
    );
    if (!valid) return null;
    const decoded = JSON.parse(textDecoder.decode(base64UrlToBytes(payloadB64))) as SessionPayload;
    if (decoded.role !== 'admin') return null;
    if (typeof decoded.exp !== 'number' || decoded.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return true;
  }

  // IPv4 private / loopback / link-local / CGNAT
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  // IPv6 unique local / link local
  if (host.includes(':')) {
    if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
      return true;
    }
  }

  return false;
}

export function validateExternalUrl(
  rawUrl: string,
  options: { allowPrivate?: boolean } = {}
): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: '请输入合法的 http:// 或 https:// 地址' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: '仅支持 http:// 与 https:// 协议' };
  }

  if (!options.allowPrivate && isPrivateHostname(parsed.hostname)) {
    return {
      ok: false,
      error: '默认禁止代理或探测内网/本机地址（如需支持局域网穿透，请设置 ALLOW_PRIVATE_PROXY=true）'
    };
  }

  return { ok: true, url: parsed };
}

export function buildContentDisposition(fileName: string, attachment: boolean): string {
  const cleanName = fileName.replace(/[\r\n"]/g, '_').trim() || 'download';
  const asciiFallback = cleanName.replace(/[^\x20-\x7E]/g, '_') || 'download';
  const encoded = encodeURIComponent(cleanName);
  const type = attachment ? 'attachment' : 'inline';
  return `${type}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export function safeInlineContentType(mimeType: string): string {
  const lower = (mimeType || 'application/octet-stream').toLowerCase();
  if (
    lower.includes('text/html') ||
    lower.includes('svg') ||
    lower.includes('javascript') ||
    lower.includes('xml')
  ) {
    return 'text/plain; charset=utf-8';
  }
  return mimeType || 'application/octet-stream';
}

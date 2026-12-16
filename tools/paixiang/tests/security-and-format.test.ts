import { describe, expect, it } from 'vitest';
import {
  buildContentDisposition,
  constantTimeSecretEquals,
  generatePickupCode,
  safeInlineContentType,
  signAdminToken,
  verifyAdminToken,
  validateExternalUrl
} from '../src/server/security';
import {
  formatBytes,
  inferPreviewKind,
  normalizeCode,
  normalizeSlug,
  parseExpireToIso
} from '../src/shared/format';

describe('format helpers', () => {
  it('normalizes pickup codes from raw text or full URLs', () => {
    expect(normalizeCode(' a7k-9m2 ')).toBe('A7K9M2');
    expect(normalizeCode('https://example.com/s/ab12cd')).toBe('AB12CD');
  });

  it('normalizes slugs safely', () => {
    expect(normalizeSlug(' My API_Service 01 ')).toBe('my-api_service-01');
  });

  it('parses relative expiration durations', () => {
    const base = new Date('2026-12-16T00:00:00.000Z');
    expect(parseExpireToIso('24h', base)).toBe('2026-12-17T00:00:00.000Z');
    expect(parseExpireToIso('never', base)).toBeNull();
  });

  it('infers preview kinds and prevents SVG active rendering', () => {
    expect(inferPreviewKind('image/png', 'photo.png', 'file')).toBe('image');
    expect(inferPreviewKind('image/svg+xml', 'diagram.svg', 'file')).toBe('text');
    expect(inferPreviewKind('text/markdown', 'note.md', 'file')).toBe('markdown');
    expect(inferPreviewKind('application/pdf', 'doc.pdf', 'file')).toBe('pdf');
    expect(formatBytes(1536)).toBe('1.50 KB');
  });
});

describe('security helpers', () => {
  it('generates unambiguous 6-char pickup codes', () => {
    const code = generatePickupCode(6);
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(code).not.toMatch(/[01IO]/);
  });

  it('performs constant-time secret comparison accurately', async () => {
    expect(await constantTimeSecretEquals('s3cr3t-pass', 's3cr3t-pass')).toBe(true);
    expect(await constantTimeSecretEquals('s3cr3t-pass', 'wrong-pass')).toBe(false);
    expect(await constantTimeSecretEquals('short', 'much-longer-secret')).toBe(false);
  });

  it('signs and verifies stateless HMAC admin tokens and rejects tampered tokens', async () => {
    const secret = 'super-strong-secret-key';
    const token = await signAdminToken(secret, { ttlSeconds: 600, scope: 'cli' });
    const payload = await verifyAdminToken(token, secret);
    expect(payload?.role).toBe('admin');
    expect(payload?.scope).toBe('cli');

    // Wrong secret or tampered signature fails
    expect(await verifyAdminToken(token, 'other-secret')).toBeNull();
    expect(await verifyAdminToken(`${token}x`, secret)).toBeNull();

    // Expired token fails
    const expiredToken = await signAdminToken(secret, { ttlSeconds: -10 });
    expect(await verifyAdminToken(expiredToken, secret)).toBeNull();
  });

  it('blocks private/SSRF URLs by default and permits public HTTPS URLs', () => {
    expect(validateExternalUrl('https://example.com/api').ok).toBe(true);
    expect(validateExternalUrl('http://127.0.0.1:8080').ok).toBe(false);
    expect(validateExternalUrl('http://localhost:3000').ok).toBe(false);
    expect(validateExternalUrl('http://169.254.169.254/latest/meta-data').ok).toBe(false);
    expect(validateExternalUrl('http://192.168.1.10').ok).toBe(false);
    expect(validateExternalUrl('file:///etc/passwd').ok).toBe(false);
    expect(validateExternalUrl('http://127.0.0.1:8080', { allowPrivate: true }).ok).toBe(true);
  });

  it('sanitizes dangerous inline content types and encodes UTF-8 filenames', () => {
    expect(safeInlineContentType('text/html; charset=utf-8')).toBe('text/plain; charset=utf-8');
    expect(safeInlineContentType('image/svg+xml')).toBe('text/plain; charset=utf-8');
    expect(safeInlineContentType('image/png')).toBe('image/png');
    expect(buildContentDisposition('派捷笔记.md', true)).toContain("filename*=UTF-8''");
  });
});

import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createNodeApp } from '../src/entries/node-runtime';

describe('PaiXiang API end-to-end (LocalFsStorageAdapter)', () => {
  let tempDir: string;
  let adminToken: string;
  let app: ReturnType<typeof createNodeApp>['app'];

  beforeEach(async () => {
    tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'paixiang-test-'));
    const created = createNodeApp({
      dataDir: tempDir,
      adminPassword: 'test-admin-password',
      siteTitle: '派享测试站'
    });
    app = created.app;

    const loginRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'test-admin-password', scope: 'cli' })
    });
    expect(loginRes.status).toBe(200);
    const loginBody = (await loginRes.json()) as { token: string };
    adminToken = loginBody.token;
  });

  afterEach(async () => {
    await fsp.rm(tempDir, { recursive: true, force: true });
  });

  it('rejects unauthenticated admin actions and reports system info', async () => {
    const unauth = await app.request('/api/shares/admin/list');
    expect(unauth.status).toBe(401);

    const sysRes = await app.request('/api/system/info');
    expect(sysRes.status).toBe(200);
    const info = (await sysRes.json()) as { runtime: string; blobBackend: string; plugins: unknown[] };
    expect(info.runtime).toBe('node');
    expect(info.blobBackend).toBe('local-fs');
    expect(info.plugins.length).toBeGreaterThanOrEqual(2);
  });

  it('publishes text & file shares, enforces visibility, burn-after-reading, and sandboxed preview', async () => {
    // 1. Create private Markdown share
    const textRes = await app.request('/api/shares', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        title: '派捷笔记同步测试',
        content: '# 标题\n\n测试正文',
        fileName: 'sync.md',
        visibility: 'private',
        maxDownloads: 1
      })
    });
    expect(textRes.status).toBe(201);
    const { item: textShare } = (await textRes.json()) as {
      item: { code: string; id: string; previewKind: string };
    };
    expect(textShare.previewKind).toBe('markdown');

    // Public gallery must NOT include private share
    const pubListRes = await app.request('/api/shares/public');
    const pubList = (await pubListRes.json()) as { items: Array<{ code: string }> };
    expect(pubList.items.some((s) => s.code === textShare.code)).toBe(false);

    // First download succeeds, second guest download returns 410 (burn-after-reading)
    const dl1 = await app.request(`/api/shares/${textShare.code}/file?download=1`);
    expect(dl1.status).toBe(200);
    expect(await dl1.text()).toContain('# 标题');

    const dl2 = await app.request(`/api/shares/${textShare.code}/file?download=1`);
    expect(dl2.status).toBe(410);

    // 2. Upload an HTML file as public share -> preview must downgrade to text/plain + sandbox CSP
    const form = new FormData();
    form.append('file', new File(['<script>alert(1)</script>'], 'evil.html', { type: 'text/html' }));
    form.append('visibility', 'public');
    form.append('code', 'HTML01');

    const uploadRes = await app.request('/api/shares', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: form
    });
    expect(uploadRes.status).toBe(201);

    const previewRes = await app.request('/api/shares/HTML01/file?download=0');
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(previewRes.headers.get('content-security-policy')).toContain('sandbox');

    // Cleanup removes exhausted share
    const cleanupRes = await app.request('/api/shares/admin/cleanup', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const cleanupBody = (await cleanupRes.json()) as { removedCount: number };
    expect(cleanupBody.removedCount).toBe(1);
  });

  it('manages external services, enforces visibility and SSRF guard', async () => {
    // Reject private URL in proxy mode by default
    const ssrfRes = await app.request('/api/services', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        name: '内网探测',
        slug: 'internal',
        targetUrl: 'http://127.0.0.1:8080',
        mode: 'proxy',
        visibility: 'public'
      })
    });
    expect(ssrfRes.status).toBe(400);

    // Create a private admin-only service
    const svcRes = await app.request('/api/services', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        name: '我的私密工具',
        slug: 'my-secret-app',
        targetUrl: 'https://example.com',
        mode: 'proxy',
        visibility: 'admin'
      })
    });
    expect(svcRes.status).toBe(201);

    // Guest cannot list private service or access its proxy
    const guestList = (await (await app.request('/api/services')).json()) as { items: unknown[] };
    expect(guestList.items).toHaveLength(0);

    const guestProxy = await app.request('/proxy/my-secret-app');
    expect(guestProxy.status).toBe(401);
  });

  it('runs built-in ShortLink and MdLab micro-app plugins', async () => {
    const createLinkRes = await app.request('/api/apps/shortlink/links', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        slug: 'gh',
        targetUrl: 'https://github.com/lxd-paipai/AI_Personal_Tools',
        title: 'AI Personal Tools'
      })
    });
    expect(createLinkRes.status).toBe(201);

    const redirectRes = await app.request('/go/gh');
    expect(redirectRes.status).toBe(302);
    expect(redirectRes.headers.get('location')).toBe('https://github.com/lxd-paipai/AI_Personal_Tools');

    const linksRes = await app.request('/api/apps/shortlink/links', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const linksBody = (await linksRes.json()) as { items: Array<{ slug: string; clicks: number }> };
    expect(linksBody.items[0].clicks).toBe(1);

    const tplRes = await app.request('/api/apps/md-lab/templates');
    expect(tplRes.status).toBe(200);
    const tplBody = (await tplRes.json()) as { items: unknown[] };
    expect(tplBody.items.length).toBeGreaterThanOrEqual(2);
  });
});

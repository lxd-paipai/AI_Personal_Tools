import { Hono } from 'hono';
import { isValidSlug, normalizeSlug } from '../../shared/format';
import { requireAdminMiddleware, type AppEnv } from '../context';
import { generateShortSlug, validateExternalUrl } from '../security';
import type { PaiXiangPlugin } from './types';

export const shortlinkPlugin: PaiXiangPlugin = {
  manifest: {
    id: 'shortlink',
    name: '短链工坊',
    description: '将任意长链接转为 /go/<标识> 短地址，内置点击计数与管理，复用同一免费数据库。',
    icon: 'link-2',
    category: '内置微应用',
    visibility: 'public',
    version: '0.1.0',
    appPath: '/apps/shortlink',
    apiBasePath: '/api/apps/shortlink'
  },

  mountApi(router: Hono<AppEnv>) {
    router.get('/links', requireAdminMiddleware, async (c) => {
      const storage = c.get('storage');
      const items = await storage.listShortLinks();
      return c.json({ items });
    });

    router.post('/links', requireAdminMiddleware, async (c) => {
      const storage = c.get('storage');
      let body: { slug?: string; targetUrl?: string; title?: string };
      try {
        body = await c.req.json();
      } catch {
        return c.json({ error: '请求体必须为合法 JSON' }, 400);
      }

      const urlCheck = validateExternalUrl(body.targetUrl || '', { allowPrivate: true });
      if (!urlCheck.ok) {
        return c.json({ error: urlCheck.error }, 400);
      }

      const rawSlug = (body.slug || '').trim();
      const slug = rawSlug ? normalizeSlug(rawSlug) : generateShortSlug(6);
      if (!isValidSlug(slug)) {
        return c.json({ error: '短链标识需为 2~40 位小写字母、数字、短横线或下划线' }, 400);
      }

      try {
        const record = await storage.createShortLink({
          slug,
          targetUrl: urlCheck.url.toString(),
          title: (body.title || '').trim() || urlCheck.url.hostname,
          clicks: 0,
          createdAt: new Date().toISOString()
        });
        return c.json({ item: record, shortPath: `/go/${record.slug}` }, 201);
      } catch (err) {
        return c.json({ error: err instanceof Error ? err.message : '短链创建失败' }, 409);
      }
    });

    router.delete('/links/:slug', requireAdminMiddleware, async (c) => {
      const storage = c.get('storage');
      const slug = normalizeSlug(c.req.param('slug'));
      const ok = await storage.deleteShortLink(slug);
      if (!ok) {
        return c.json({ error: '短链不存在' }, 404);
      }
      return c.json({ deleted: true, slug });
    });
  },

  mountPublic(app: Hono<AppEnv>) {
    app.get('/go/:slug', async (c) => {
      const storage = c.get('storage');
      const slug = normalizeSlug(c.req.param('slug'));
      const link = await storage.getShortLink(slug);
      if (!link) {
        return c.text('派享短链不存在或已删除', 404);
      }
      await storage.incrementShortLinkClicks(slug);
      return c.redirect(link.targetUrl, 302);
    });
  }
};

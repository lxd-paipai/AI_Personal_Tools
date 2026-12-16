import { Hono, type Context } from 'hono';
import { proxy } from 'hono/proxy';
import { isValidSlug, normalizeSlug } from '../../shared/format';
import type {
  ServiceDTO,
  ServiceHealthResult,
  ServiceMode,
  ServiceRecord,
  ServiceVisibility
} from '../../shared/types';
import { requireAdminMiddleware, type AppEnv } from '../context';
import { generateId, validateExternalUrl } from '../security';

function toServiceDTO(record: ServiceRecord): ServiceDTO {
  return {
    ...record,
    proxyPath: `/proxy/${record.slug}`
  };
}

function parseServiceMode(raw: unknown): ServiceMode {
  if (raw === 'iframe' || raw === 'proxy') return raw;
  return 'link';
}

function parseServiceVisibility(raw: unknown): ServiceVisibility {
  return raw === 'admin' ? 'admin' : 'public';
}

export function createServiceApiRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  // List visible services (admins see all, guests see public)
  router.get('/', async (c) => {
    const storage = c.get('storage');
    const isAdmin = c.get('isAdmin');
    const items = await storage.listServices({ onlyPublic: !isAdmin });
    return c.json({ items: items.map(toServiceDTO) });
  });

  // Create or update service (admin only)
  router.post('/', requireAdminMiddleware, async (c) => {
    const storage = c.get('storage');
    const config = c.get('config');

    let body: {
      id?: string;
      slug?: string;
      name?: string;
      description?: string;
      category?: string;
      targetUrl?: string;
      mode?: string;
      visibility?: string;
      icon?: string;
      accent?: string;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须为合法 JSON' }, 400);
    }

    const name = (body.name || '').trim();
    if (!name) {
      return c.json({ error: '请输入服务名称' }, 400);
    }

    const mode = parseServiceMode(body.mode);
    const urlCheck = validateExternalUrl(body.targetUrl || '', {
      // Direct links can point anywhere; proxy/iframe checks private-host policy
      allowPrivate: mode === 'link' ? true : config.allowPrivateProxy
    });
    if (!urlCheck.ok) {
      return c.json({ error: urlCheck.error }, 400);
    }

    const existing = body.id ? await storage.getServiceById(body.id) : null;
    const slug = normalizeSlug(body.slug || existing?.slug || name || generateId().slice(0, 8));
    if (!isValidSlug(slug)) {
      return c.json(
        { error: '路径标识（slug）需为 2~40 位小写字母、数字、短横线或下划线，且以字母或数字开头' },
        400
      );
    }

    const now = new Date().toISOString();
    const record: ServiceRecord = {
      id: existing?.id ?? generateId(),
      slug,
      name,
      description: (body.description || '').trim(),
      category: (body.category || '').trim() || '我的服务',
      targetUrl: urlCheck.url.toString(),
      mode,
      visibility: parseServiceVisibility(body.visibility),
      icon: (body.icon || '').trim() || 'globe',
      accent: (body.accent || '').trim() || 'indigo',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };

    try {
      await storage.saveService(record);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : '保存服务失败' }, 409);
    }

    return c.json({ item: toServiceDTO(record) }, existing ? 200 : 201);
  });

  // Delete service (admin only)
  router.delete('/:id', requireAdminMiddleware, async (c) => {
    const storage = c.get('storage');
    const id = c.req.param('id');
    const ok = await storage.deleteService(id);
    if (!ok) {
      return c.json({ error: '服务不存在' }, 404);
    }
    return c.json({ deleted: true, id });
  });

  // Health probe for a registered service
  router.get('/:id/health', async (c) => {
    const storage = c.get('storage');
    const config = c.get('config');
    const isAdmin = c.get('isAdmin');
    const service = await storage.getServiceById(c.req.param('id'));
    if (!service) {
      return c.json({ error: '服务不存在' }, 404);
    }
    if (service.visibility === 'admin' && !isAdmin) {
      return c.json({ error: '无权访问该私密服务状态' }, 403);
    }

    const urlCheck = validateExternalUrl(service.targetUrl, {
      allowPrivate: config.allowPrivateProxy
    });
    if (!urlCheck.ok) {
      const result: ServiceHealthResult = {
        serviceId: service.id,
        slug: service.slug,
        ok: false,
        status: null,
        latencyMs: 0,
        checkedAt: new Date().toISOString(),
        error: urlCheck.error
      };
      return c.json(result);
    }

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(urlCheck.url.toString(), {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal
      });
      const latencyMs = Date.now() - startedAt;
      // Some endpoints reject HEAD with 405; treat <500 as reachable
      const ok = resp.status < 500;
      const result: ServiceHealthResult = {
        serviceId: service.id,
        slug: service.slug,
        ok,
        status: resp.status,
        latencyMs,
        checkedAt: new Date().toISOString()
      };
      return c.json(result);
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const result: ServiceHealthResult = {
        serviceId: service.id,
        slug: service.slug,
        ok: false,
        status: null,
        latencyMs,
        checkedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : '连接超时或不可达'
      };
      return c.json(result);
    } finally {
      clearTimeout(timer);
    }
  });

  return router;
}

/**
 * Reverse proxy gateway mounted at /proxy/:slug and /proxy/:slug/*
 * Uses Hono's Web Standard proxy() helper so it runs identically on Cloudflare Workers & Node.js.
 */
export function createProxyGatewayRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  const handleProxy = async (c: Context<AppEnv>) => {
    const storage = c.get('storage');
    const config = c.get('config');
    const isAdmin = c.get('isAdmin');
    const slug = normalizeSlug(c.req.param('slug') || '');
    const service = await storage.getServiceBySlug(slug);

    if (!service) {
      return c.json({ error: `未找到标识为 "${slug}" 的服务` }, 404);
    }
    if (service.mode !== 'proxy') {
      return c.json({ error: '该服务未开启反向代理模式' }, 403);
    }
    if (service.visibility === 'admin' && !isAdmin) {
      return c.json({ error: '该代理服务为私密服务，请先登录派享管理台' }, 401);
    }

    const urlCheck = validateExternalUrl(service.targetUrl, {
      allowPrivate: config.allowPrivateProxy
    });
    if (!urlCheck.ok) {
      return c.json({ error: urlCheck.error }, 403);
    }

    const reqUrl = new URL(c.req.url);
    const prefix = `/proxy/${slug}`;
    const restPath = reqUrl.pathname.startsWith(prefix) ? reqUrl.pathname.slice(prefix.length) : '';
    const baseTarget = urlCheck.url.toString().replace(/\/+$/, '');
    const targetUrl = `${baseTarget}${restPath}${reqUrl.search}`;

    // Strip PaiXiang auth cookies/headers to avoid credential leakage to upstream services
    const forwardHeaders: Record<string, string | undefined> = {
      ...c.req.header(),
      host: undefined,
      cookie: undefined,
      authorization: undefined,
      'x-forwarded-host': c.req.header('host') || ''
    };

    const res = await proxy(targetUrl, {
      method: c.req.method,
      headers: forwardHeaders,
      body: c.req.method === 'GET' || c.req.method === 'HEAD' ? undefined : c.req.raw.body
    });

    // Prevent upstream services from planting cookies onto PaiXiang's admin origin
    const outHeaders = new Headers(res.headers);
    outHeaders.delete('set-cookie');
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: outHeaders
    });
  };

  router.all('/:slug', handleProxy);
  router.all('/:slug/*', handleProxy);

  return router;
}

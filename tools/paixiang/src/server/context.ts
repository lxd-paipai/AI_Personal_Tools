import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { verifyAdminToken } from './security';
import type { StorageAdapter } from './storage/types';

export const ADMIN_COOKIE_NAME = 'paixiang_session';

export interface AppConfig {
  siteTitle: string;
  siteSubtitle: string;
  adminPassword: string;
  authSecret: string;
  allowPrivateProxy: boolean;
}

export interface AppVariables {
  storage: StorageAdapter;
  config: AppConfig;
  isAdmin: boolean;
}

export type AppEnv = {
  Variables: AppVariables;
};

export function extractAuthToken(c: Context<AppEnv>): string | null {
  const authHeader = c.req.header('authorization') || c.req.header('Authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = getCookie(c, ADMIN_COOKIE_NAME);
  return cookieToken || null;
}

export const attachAuthMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const config = c.get('config');
  const token = extractAuthToken(c);
  if (token && config.authSecret) {
    const payload = await verifyAdminToken(token, config.authSecret);
    c.set('isAdmin', Boolean(payload));
  } else {
    c.set('isAdmin', false);
  }
  await next();
};

export const requireAdminMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const config = c.get('config');
  if (!config.adminPassword) {
    return c.json(
      {
        error: '管理员密码尚未配置，请先在服务端设置 ADMIN_PASSWORD（Cloudflare 请运行 wrangler secret put ADMIN_PASSWORD）',
        code: 'AUTH_NOT_CONFIGURED'
      },
      503
    );
  }
  if (!c.get('isAdmin')) {
    return c.json({ error: '需要管理员登录权限', code: 'UNAUTHORIZED' }, 401);
  }
  await next();
};

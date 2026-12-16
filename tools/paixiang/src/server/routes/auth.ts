import { Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import { ADMIN_COOKIE_NAME, type AppEnv } from '../context';
import { constantTimeSecretEquals, signAdminToken } from '../security';

export function createAuthRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get('/me', (c) => {
    const config = c.get('config');
    return c.json({
      authenticated: c.get('isAdmin'),
      authConfigured: Boolean(config.adminPassword)
    });
  });

  router.post('/login', async (c) => {
    const config = c.get('config');
    if (!config.adminPassword) {
      return c.json(
        {
          error:
            '管理员密码尚未配置。Cloudflare Workers 请运行 `wrangler secret put ADMIN_PASSWORD`，本地/Docker 请设置环境变量 `ADMIN_PASSWORD`。',
          code: 'AUTH_NOT_CONFIGURED'
        },
        503
      );
    }

    let body: { password?: string; scope?: 'web' | 'cli' };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须为合法 JSON' }, 400);
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) {
      return c.json({ error: '请输入管理员密码' }, 400);
    }

    const matched = await constantTimeSecretEquals(password, config.adminPassword);
    if (!matched) {
      return c.json({ error: '管理员密码错误', code: 'INVALID_PASSWORD' }, 401);
    }

    const scope = body.scope === 'cli' ? 'cli' : 'web';
    const ttlSeconds = scope === 'cli' ? 30 * 24 * 60 * 60 : 7 * 24 * 60 * 60;
    const token = await signAdminToken(config.authSecret, { ttlSeconds, scope });

    const isHttps = c.req.url.startsWith('https://');
    setCookie(c, ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: isHttps,
      path: '/',
      maxAge: ttlSeconds
    });

    return c.json({
      authenticated: true,
      token,
      expiresInSeconds: ttlSeconds
    });
  });

  router.post('/logout', (c) => {
    deleteCookie(c, ADMIN_COOKIE_NAME, { path: '/' });
    return c.json({ authenticated: false });
  });

  return router;
}

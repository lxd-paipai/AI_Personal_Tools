import { Hono } from 'hono';
import { attachAuthMiddleware, type AppConfig, type AppEnv } from './context';
import { BUILT_IN_PLUGINS } from './plugins/registry';
import { createAuthRoutes } from './routes/auth';
import { createProxyGatewayRoutes, createServiceApiRoutes } from './routes/services';
import { createShareRoutes } from './routes/shares';
import { createSystemRoutes } from './routes/system';
import type { StorageAdapter } from './storage/types';

export interface CreateAppOptions {
  resolveContext: (req: Request) => { storage: StorageAdapter; config: AppConfig };
}

export function createPaiXiangApp(options: CreateAppOptions): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  // Structured JSON request logging + per-request context injection (no mutable global request state)
  app.use('*', async (c, next) => {
    const startedAt = Date.now();
    const { storage, config } = options.resolveContext(c.req.raw);
    c.set('storage', storage);
    c.set('config', config);
    await next();
    const path = new URL(c.req.url).pathname;
    if (path.startsWith('/api/') || path.startsWith('/proxy/') || path.startsWith('/go/')) {
      console.log(
        JSON.stringify({
          level: 'info',
          event: 'http_request',
          method: c.req.method,
          path,
          status: c.res.status,
          durationMs: Date.now() - startedAt
        })
      );
    }
  });

  app.use('*', attachAuthMiddleware);

  // Explicit structured error handling (never passThroughOnException)
  app.onError((err, c) => {
    const path = new URL(c.req.url).pathname;
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'unhandled_error',
        method: c.req.method,
        path,
        error: err instanceof Error ? err.message : String(err)
      })
    );
    return c.json({ error: '服务器内部处理异常，请稍后重试', code: 'INTERNAL_ERROR' }, 500);
  });

  // Core API routes
  app.route('/api', createSystemRoutes());
  app.route('/api/auth', createAuthRoutes());
  app.route('/api/shares', createShareRoutes());
  app.route('/api/services', createServiceApiRoutes());

  // External service reverse proxy gateway
  app.route('/proxy', createProxyGatewayRoutes());

  // Mount built-in micro-app plugins
  for (const plugin of BUILT_IN_PLUGINS) {
    if (plugin.mountApi) {
      const pluginRouter = new Hono<AppEnv>();
      plugin.mountApi(pluginRouter);
      app.route(`/api/apps/${plugin.manifest.id}`, pluginRouter);
    }
    if (plugin.mountPublic) {
      plugin.mountPublic(app);
    }
  }

  return app;
}

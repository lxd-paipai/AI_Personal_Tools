import { Hono } from 'hono';
import { APP_VERSION } from '../../shared/format';
import type { RuntimeInfo } from '../../shared/types';
import type { AppEnv } from '../context';
import { getPluginManifests } from '../plugins/registry';

export function createSystemRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get('/health', (c) => {
    const capabilities = c.get('storage').getCapabilities();
    return c.json({
      ok: true,
      app: 'paixiang',
      version: APP_VERSION,
      runtime: capabilities.runtime,
      blobBackend: capabilities.blobBackend,
      timestamp: new Date().toISOString()
    });
  });

  router.get('/system/info', (c) => {
    const config = c.get('config');
    const capabilities = c.get('storage').getCapabilities();
    const isAdmin = c.get('isAdmin');
    const plugins = getPluginManifests().filter(
      (plugin) => plugin.visibility === 'public' || isAdmin
    );

    const info: RuntimeInfo = {
      appName: '派享',
      version: APP_VERSION,
      siteTitle: config.siteTitle,
      siteSubtitle: config.siteSubtitle,
      runtime: capabilities.runtime,
      blobBackend: capabilities.blobBackend,
      maxFileSizeBytes: capabilities.maxFileSizeBytes,
      allowPrivateProxy: config.allowPrivateProxy,
      authConfigured: Boolean(config.adminPassword),
      plugins
    };
    return c.json(info);
  });

  return router;
}

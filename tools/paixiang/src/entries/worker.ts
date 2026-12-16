import { createPaiXiangApp } from '../server/app';
import { CloudflareStorageAdapter } from '../server/storage/cloudflare';

/**
 * Runtime secrets and optional bindings extending the Wrangler-generated `Env`.
 * Keep wrangler.jsonc bindings synced via `pnpm run cf:types`.
 */
interface WorkerRuntimeEnv extends Env {
  ADMIN_PASSWORD?: string;
  AUTH_SECRET?: string;
  BUCKET?: R2Bucket;
}

export default {
  async fetch(request: Request, env: WorkerRuntimeEnv, ctx: ExecutionContext): Promise<Response> {
    const maxD1FileMb = Number(env.MAX_D1_FILE_MB || '4') || 4;
    const maxR2FileMb = Number(env.MAX_R2_FILE_MB || '50') || 50;
    const adminPassword = (env.ADMIN_PASSWORD || '').trim();
    const authSecret = (env.AUTH_SECRET || adminPassword).trim();

    const storage = new CloudflareStorageAdapter({
      db: env.DB,
      bucket: env.BUCKET,
      maxD1FileMb,
      maxR2FileMb
    });

    const app = createPaiXiangApp({
      resolveContext: () => ({
        storage,
        config: {
          siteTitle: env.SITE_TITLE || '派享 · PaiXiang',
          siteSubtitle: env.SITE_SUBTITLE || '个人免费资源共享与微应用门户',
          adminPassword,
          authSecret,
          allowPrivateProxy: String(env.ALLOW_PRIVATE_PROXY ?? '').toLowerCase() === 'true'
        }
      })
    });

    // Fallback to Cloudflare Workers Static Assets for any route not handled by Hono
    app.all('*', async (c) => {
      if (env.ASSETS) {
        return env.ASSETS.fetch(c.req.raw);
      }
      return c.json({ error: 'Not Found' }, 404);
    });

    return app.fetch(request, env, ctx);
  }
} satisfies ExportedHandler<WorkerRuntimeEnv>;

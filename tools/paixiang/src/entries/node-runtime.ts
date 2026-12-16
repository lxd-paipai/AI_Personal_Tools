import { serve } from '@hono/node-server';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createPaiXiangApp } from '../server/app';
import { generateRandomSecret } from '../server/security';
import { LocalFsStorageAdapter } from '../server/storage/local-fs';
import { guessMimeType } from '../shared/format';

function loadDotEnvIfPresent(baseDir: string): void {
  const envPath = path.join(baseDir, '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const raw = fs.readFileSync(envPath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore unreadable .env
  }
}

export interface NodeServerOptions {
  port?: number;
  host?: string;
  dataDir?: string;
  adminPassword?: string;
  authSecret?: string;
  siteTitle?: string;
  siteSubtitle?: string;
  maxLocalFileMb?: number;
  allowPrivateProxy?: boolean;
  clientDistDir?: string;
  silent?: boolean;
}

export function resolveClientDistDir(explicitDir?: string): string {
  if (explicitDir && fs.existsSync(explicitDir)) return path.resolve(explicitDir);
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, 'client'), // bundled dist/server.mjs -> dist/client
    path.resolve(currentDir, '../../dist/client'), // tsx src/entries/node.ts -> dist/client
    path.resolve(process.cwd(), 'dist/client'),
    path.resolve(process.cwd(), 'client')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'index.html'))) {
      return candidate;
    }
  }
  return candidates[0];
}

export function createNodeApp(options: NodeServerOptions = {}) {
  const dataDir = path.resolve(options.dataDir || process.env.DATA_DIR || './data');
  const maxLocalFileMb = options.maxLocalFileMb ?? (Number(process.env.MAX_LOCAL_FILE_MB || '100') || 100);
  const storage = new LocalFsStorageAdapter({ dataDir, maxLocalFileMb });

  let generatedPassword: string | null = null;
  let adminPassword = (options.adminPassword ?? process.env.ADMIN_PASSWORD ?? '').trim();
  if (!adminPassword) {
    generatedPassword = generateRandomSecret(12);
    adminPassword = generatedPassword;
  }

  const authSecret = (options.authSecret ?? process.env.AUTH_SECRET ?? adminPassword).trim();
  const siteTitle = options.siteTitle || process.env.SITE_TITLE || '派享 · PaiXiang';
  const siteSubtitle =
    options.siteSubtitle || process.env.SITE_SUBTITLE || '个人免费资源共享与微应用门户';
  const allowPrivateProxy =
    options.allowPrivateProxy ??
    String(process.env.ALLOW_PRIVATE_PROXY ?? '').toLowerCase() === 'true';

  const app = createPaiXiangApp({
    resolveContext: () => ({
      storage,
      config: {
        siteTitle,
        siteSubtitle,
        adminPassword,
        authSecret,
        allowPrivateProxy
      }
    })
  });

  const clientDir = resolveClientDistDir(options.clientDistDir);
  if (fs.existsSync(path.join(clientDir, 'index.html'))) {
    app.get('*', async (c) => {
      let pathname = new URL(c.req.url).pathname;
      try {
        pathname = decodeURIComponent(pathname);
      } catch {
        return c.json({ error: 'Invalid URL encoding' }, 400);
      }
      if (pathname.startsWith('/api/') || pathname.startsWith('/proxy/') || pathname.startsWith('/go/')) {
        return c.json({ error: 'Not Found' }, 404);
      }

      const safeRel = pathname.replace(/^\/+/, '');
      if (safeRel) {
        const candidate = path.resolve(clientDir, safeRel);
        if (candidate.startsWith(clientDir + path.sep)) {
          try {
            const stat = await fsp.stat(candidate);
            if (stat.isFile()) {
              const stream = Readable.toWeb(fs.createReadStream(candidate)) as unknown as ReadableStream;
              const isImmutableAsset = pathname.startsWith('/assets/');
              return new Response(stream, {
                status: 200,
                headers: {
                  'Content-Type': guessMimeType(candidate, 'application/octet-stream'),
                  'Content-Length': String(stat.size),
                  'Cache-Control': isImmutableAsset
                    ? 'public, max-age=31536000, immutable'
                    : 'no-cache'
                }
              });
            }
          } catch {
            // Fallback to SPA index.html
          }
        }
      }

      const html = await fsp.readFile(path.join(clientDir, 'index.html'), 'utf-8');
      return c.html(html);
    });
  } else {
    app.get('/', (c) =>
      c.json({
        app: '派享 (PaiXiang)',
        status: 'API 运行中（未找到 dist/client 前端构建产物，请先执行 pnpm run build:client）'
      })
    );
  }

  return { app, storage, generatedPassword, adminPassword, dataDir, clientDir };
}

export async function startNodeServer(options: NodeServerOptions = {}) {
  loadDotEnvIfPresent(process.cwd());
  const port = options.port ?? (Number(process.env.PORT || '8787') || 8787);
  const host = options.host || process.env.HOST || '0.0.0.0';

  const { app, generatedPassword, dataDir, clientDir } = createNodeApp(options);

  return new Promise<{ close: () => Promise<void>; port: number; url: string }>((resolve) => {
    const server = serve(
      {
        fetch: app.fetch,
        port,
        hostname: host
      },
      (info) => {
        const displayHost = host === '0.0.0.0' ? 'localhost' : host;
        const url = `http://${displayHost}:${info.port}`;
        if (!options.silent) {
          console.log('');
          console.log('====================================================');
          console.log(`  派享（PaiXiang）Node 服务端已启动`);
          console.log(`  访问地址: ${url}`);
          console.log(`  数据目录: ${dataDir}`);
          console.log(`  前端目录: ${clientDir}`);
          if (generatedPassword) {
            console.log(`  ⚠️  未配置 ADMIN_PASSWORD，本次启动已生成临时管理员口令：`);
            console.log(`      ${generatedPassword}`);
            console.log(`  （建议在 .env 或启动参数中配置固定 ADMIN_PASSWORD）`);
          }
          console.log('====================================================');
          console.log('');
        }
        resolve({
          port: info.port,
          url,
          close: () =>
            new Promise<void>((res, rej) => {
              server.close((err) => (err ? rej(err) : res()));
              if ('closeAllConnections' in server && typeof server.closeAllConnections === 'function') {
                server.closeAllConnections();
              }
            })
        });
      }
    );
  });
}

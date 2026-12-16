import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { startNodeServer } from '../entries/node-runtime';
import { APP_VERSION, formatBytes, guessMimeType } from '../shared/format';
import type { RuntimeInfo, ServiceDTO, SharePublicDTO } from '../shared/types';

interface CliConfig {
  url: string;
  token: string;
  updatedAt: string;
}

const CONFIG_DIR = path.join(os.homedir(), '.paixiang');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

async function loadConfig(): Promise<CliConfig | null> {
  try {
    const raw = await fsp.readFile(CONFIG_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<CliConfig>;
    if (parsed.url && parsed.token) {
      return {
        url: parsed.url.replace(/\/+$/, ''),
        token: parsed.token,
        updatedAt: parsed.updatedAt || ''
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function saveConfig(config: CliConfig): Promise<void> {
  await fsp.mkdir(CONFIG_DIR, { recursive: true });
  await fsp.writeFile(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
  if (process.platform !== 'win32') {
    await fsp.chmod(CONFIG_FILE, 0o600).catch(() => {});
  }
}

function parseArgs(argv: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('-')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else if (token.startsWith('-') && token.length === 2) {
      const key = token.slice(1);
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(token);
    }
  }
  return { positional, flags };
}

function getStringFlag(flags: Record<string, string | boolean>, ...names: string[]): string | undefined {
  for (const name of names) {
    const val = flags[name];
    if (typeof val === 'string' && val.length > 0) return val;
  }
  return undefined;
}

async function remoteFetch<T>(
  config: CliConfig,
  apiPath: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${config.token}`);
  const res = await fetch(`${config.url}${apiPath}`, { ...init, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `请求失败 (${res.status})`);
  }
  return data as T;
}

function printHelp(): void {
  console.log(`
派享（PaiXiang）CLI v${APP_VERSION} — 跨平台（Windows / macOS）远程资源共享与部署工具

用法:
  paixiang <command> [options]

核心命令:
  serve [options]              在本地启动完整派享服务端（适合局域网共享或搭配 Cloudflare Tunnel 穿透）
      --port <8787>            指定监听端口
      --host <0.0.0.0>         指定监听主机
      --data <./data>          指定本地数据与文件存储目录
      --password <pwd>         设置管理员登录口令

  login <url> [--password pwd] 登录远程派享实例并保存凭证到 ~/.paixiang/config.json

  share <file> [options]       上传本地文件（含派捷笔记 .md）到远程派享并输出提取码与链接
  share --text "..." [options] 直接分享一段文本或 Markdown 内容
      --title <text>           自定义标题
      --desc <text>            附加说明
      --code <CODE>            自定义提取码（4~16 位字母数字）
      --expire <7d|24h|never>  有效期（默认 7d）
      --max-downloads <N>      最大下载次数（不填则不限）
      --public                 设为公开（展示在远程首页资源广场）
      --filename <note.md>     文本分享时的文件名（用于识别 Markdown / 代码高亮）

  ls                           查看远程派享已发布的资源列表
  rm <id-or-code>              删除远程派享中的指定资源
  services                     查看远程已注册服务与内置微应用
  status                       查看当前连接状态、远程运行模式与存储后端信息
  deploy [guide|cf]            打印免费部署速查指引，或调用 wrangler 一键部署到 Cloudflare Workers
  help                         显示本帮助信息
`);
}

function printDeployGuide(): void {
  console.log(`
========================================================================
  派享（PaiXiang）免费远程部署速查指引
========================================================================

方案一：Cloudflare Workers 免费部署（推荐 · 不休眠 · 全球访问）
  1. 安装并登录 Cloudflare：
       npx wrangler login
  2. 创建免费 D1 数据库（5GB 免费，无需绑定信用卡）：
       npx wrangler d1 create paixiang-db
     将输出的 database_id 填入 wrangler.jsonc 中
  3. 设置管理员密码（加密存储在 Cloudflare Secrets）：
       npx wrangler secret put ADMIN_PASSWORD
  4. 初始化数据库并一键发布：
       pnpm run cf:migrate:remote
       pnpm run cf:deploy
  （可选）如需 10GB 免费大文件存储：在 Cloudflare 开通 R2，创建名为
  paixiang-files 的 Bucket，取消 wrangler.jsonc 中 r2_buckets 注释后再 deploy。

方案二：免费 Docker PaaS（Hugging Face Spaces / Render · 无需绑卡）
  - Hugging Face Spaces（Docker SDK，2 vCPU / 16GB RAM 免费）：
    直接上传 tools/paixiang 下的 Dockerfile 与源码，在 Space Settings 添加
    Secret: ADMIN_PASSWORD，监听端口 PORT=7860 即可公开访问。
  - Render / Zeabur / 自建 VPS：
    直接使用项目根目录 Dockerfile 或 docker-compose.yml 一键部署。

方案三：本地电脑 + Cloudflare Tunnel 免费公网穿透（无需公网 IP / 无需绑卡）
  1. 启动本地派享：
       paixiang serve --port 8787 --password your-strong-password
  2. 另开终端执行免费临时公网穿透：
       cloudflared tunnel --url http://localhost:8787
========================================================================
`);
}

async function cmdServe(flags: Record<string, string | boolean>): Promise<void> {
  const portStr = getStringFlag(flags, 'port', 'p');
  const host = getStringFlag(flags, 'host');
  const dataDir = getStringFlag(flags, 'data', 'd');
  const password = getStringFlag(flags, 'password');

  await startNodeServer({
    port: portStr ? Number(portStr) : undefined,
    host,
    dataDir,
    adminPassword: password
  });
}

async function cmdLogin(positional: string[], flags: Record<string, string | boolean>): Promise<void> {
  const rawUrl = positional[0];
  if (!rawUrl) {
    throw new Error('请指定远程派享地址，例如：paixiang login https://paixiang.example.com');
  }
  const normalizedUrl = rawUrl.replace(/\/+$/, '');
  let password = getStringFlag(flags, 'password', 'p');
  if (!password) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      password = (await rl.question('请输入远程派享管理员密码: ')).trim();
    } finally {
      rl.close();
    }
  }
  if (!password) {
    throw new Error('密码不能为空');
  }

  const res = await fetch(`${normalizedUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, scope: 'cli' })
  });
  const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(data.error || `登录失败 (${res.status})`);
  }

  await saveConfig({
    url: normalizedUrl,
    token: data.token,
    updatedAt: new Date().toISOString()
  });
  console.log(`✅ 登录成功！凭证已保存至 ${CONFIG_FILE}`);
  console.log(`   远程实例：${normalizedUrl}`);
}

async function requireSavedConfig(): Promise<CliConfig> {
  const cfg = await loadConfig();
  if (!cfg) {
    throw new Error('尚未登录远程派享实例，请先运行：paixiang login <远程地址>');
  }
  return cfg;
}

async function cmdShare(positional: string[], flags: Record<string, string | boolean>): Promise<void> {
  const config = await requireSavedConfig();
  const inlineText = getStringFlag(flags, 'text', 't');
  const title = getStringFlag(flags, 'title');
  const description = getStringFlag(flags, 'desc', 'description');
  const code = getStringFlag(flags, 'code', 'c');
  const expire = getStringFlag(flags, 'expire', 'e') || '7d';
  const maxDownloads = getStringFlag(flags, 'max-downloads', 'm');
  const visibility = flags.public ? 'public' : 'private';

  let created: SharePublicDTO;

  if (inlineText !== undefined) {
    const fileName = getStringFlag(flags, 'filename', 'f') || 'note.md';
    const res = await remoteFetch<{ item: SharePublicDTO }>(config, '/api/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        description,
        content: inlineText,
        fileName,
        code,
        expire,
        maxDownloads,
        visibility
      })
    });
    created = res.item;
  } else {
    const filePath = positional[0];
    if (!filePath) {
      throw new Error('请指定要分享的本地文件路径，或使用 --text "..." 分享文本');
    }
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`文件不存在：${resolved}`);
    }
    const fileName = path.basename(resolved);
    const buf = await fsp.readFile(resolved);
    const mimeType = guessMimeType(fileName);
    const file = new File([buf], fileName, { type: mimeType });

    const form = new FormData();
    form.append('file', file);
    if (title) form.append('title', title);
    if (description) form.append('description', description);
    if (code) form.append('code', code);
    form.append('expire', expire);
    if (maxDownloads) form.append('maxDownloads', maxDownloads);
    form.append('visibility', visibility);

    const res = await remoteFetch<{ item: SharePublicDTO }>(config, '/api/shares', {
      method: 'POST',
      body: form
    });
    created = res.item;
  }

  console.log('');
  console.log('✅ 发布成功！');
  console.log(`   标题:   ${created.title}`);
  console.log(`   大小:   ${formatBytes(created.sizeBytes)} (${created.storageBackend})`);
  console.log(`   提取码: ${created.code}`);
  console.log(`   链接:   ${config.url}${created.sharePath}`);
  console.log(`   可见性: ${created.visibility === 'public' ? '公开' : '私密'}`);
  console.log('');
}

async function cmdLs(): Promise<void> {
  const config = await requireSavedConfig();
  const res = await remoteFetch<{ items: SharePublicDTO[] }>(config, '/api/shares/admin/list');
  if (res.items.length === 0) {
    console.log('当前远程派享暂无共享资源。');
    return;
  }
  console.log(`\n共 ${res.items.length} 条资源（${config.url}）：\n`);
  for (const item of res.items) {
    const status = item.expired ? '[已过期]' : item.exhausted ? '[次数耗尽]' : '[有效]';
    const vis = item.visibility === 'public' ? '公开' : '私密';
    console.log(
      `${item.code.padEnd(10)} ${status.padEnd(8)} ${vis}  ${formatBytes(item.sizeBytes).padStart(9)}  ${item.title}`
    );
  }
  console.log('');
}

async function cmdRm(positional: string[]): Promise<void> {
  const target = positional[0];
  if (!target) {
    throw new Error('请指定要删除的提取码或资源 ID，例如：paixiang rm A7K9M2');
  }
  const config = await requireSavedConfig();
  const res = await remoteFetch<{ deleted: boolean; code: string }>(
    config,
    `/api/shares/${encodeURIComponent(target)}`,
    { method: 'DELETE' }
  );
  console.log(`✅ 已删除资源（提取码：${res.code}）`);
}

async function cmdServices(): Promise<void> {
  const config = await requireSavedConfig();
  const [info, svcs] = await Promise.all([
    remoteFetch<RuntimeInfo>(config, '/api/system/info'),
    remoteFetch<{ items: ServiceDTO[] }>(config, '/api/services')
  ]);
  console.log('\n【内置微应用】');
  for (const plugin of info.plugins) {
    console.log(`  - ${plugin.name} (${plugin.id}) -> ${config.url}${plugin.appPath}`);
  }
  console.log('\n【已登记外部服务】');
  if (svcs.items.length === 0) {
    console.log('  （暂无）');
  } else {
    for (const svc of svcs.items) {
      const access = svc.mode === 'proxy' ? `${config.url}${svc.proxyPath}` : svc.targetUrl;
      console.log(`  - [${svc.category}] ${svc.name} (${svc.mode}/${svc.visibility}) -> ${access}`);
    }
  }
  console.log('');
}

async function cmdStatus(): Promise<void> {
  const config = await requireSavedConfig();
  const info = await remoteFetch<RuntimeInfo>(config, '/api/system/info');
  console.log(`
派享远程实例状态
  地址:       ${config.url}
  站点名称:   ${info.siteTitle}
  版本:       v${info.version}
  运行模式:   ${info.runtime}
  存储后端:   ${info.blobBackend}
  单文件上限: ${formatBytes(info.maxFileSizeBytes)}
  内置插件:   ${info.plugins.map((p) => p.name).join('、')}
`);
}

async function cmdDeploy(positional: string[]): Promise<void> {
  const target = (positional[0] || 'guide').toLowerCase();
  if (target === 'cf' || target === 'cloudflare') {
    if (!fs.existsSync(path.resolve(process.cwd(), 'wrangler.jsonc'))) {
      throw new Error('当前目录未找到 wrangler.jsonc，请先切换到 tools/paixiang 源码目录再执行 deploy cf');
    }
    console.log('正在执行 Cloudflare Workers 构建与部署 (pnpm run cf:deploy)...');
    const cmd = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
    await new Promise<void>((resolve, reject) => {
      const child = spawn(cmd, ['run', 'cf:deploy'], { stdio: 'inherit' });
      child.on('exit', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`部署命令退出码：${code}`));
      });
      child.on('error', reject);
    });
    return;
  }
  printDeployGuide();
}

async function main(): Promise<void> {
  const rawArgs = process.argv.slice(2);
  const command = rawArgs[0];
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return;
  }
  if (command === '--version' || command === '-v') {
    console.log(`paixiang v${APP_VERSION}`);
    return;
  }

  const { positional, flags } = parseArgs(rawArgs.slice(1));

  switch (command) {
    case 'serve':
      await cmdServe(flags);
      break;
    case 'login':
      await cmdLogin(positional, flags);
      break;
    case 'share':
      await cmdShare(positional, flags);
      break;
    case 'ls':
      await cmdLs();
      break;
    case 'rm':
      await cmdRm(positional);
      break;
    case 'services':
      await cmdServices();
      break;
    case 'status':
      await cmdStatus();
      break;
    case 'deploy':
      await cmdDeploy(positional);
      break;
    default:
      console.error(`未知命令：${command}`);
      printHelp();
      process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`❌ ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});

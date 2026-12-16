import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const releaseDir = path.join(rootDir, 'release');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
const version = pkg.version;

const targetArg = (process.argv[2] || 'all').toLowerCase();

async function ensureBuildExists() {
  for (const required of ['cli.mjs', 'server.mjs', path.join('client', 'index.html')]) {
    const full = path.join(distDir, required);
    if (!fs.existsSync(full)) {
      throw new Error(`缺少构建产物 ${required}，请先执行 pnpm run build`);
    }
  }
}

async function copyBundleBase(stageDir) {
  await fsp.rm(stageDir, { recursive: true, force: true });
  await fsp.mkdir(stageDir, { recursive: true });
  await fsp.copyFile(path.join(distDir, 'cli.mjs'), path.join(stageDir, 'cli.mjs'));
  await fsp.copyFile(path.join(distDir, 'server.mjs'), path.join(stageDir, 'server.mjs'));
  await fsp.cp(path.join(distDir, 'client'), path.join(stageDir, 'client'), { recursive: true });
  await fsp.copyFile(path.join(rootDir, '.env.example'), path.join(stageDir, '.env.example'));
}

async function buildWindowsPackage() {
  const bundleName = `paixiang-v${version}-win-x64`;
  const stageDir = path.join(releaseDir, bundleName);
  const archivePath = path.join(releaseDir, `${bundleName}.zip`);
  await copyBundleBase(stageDir);

  await fsp.writeFile(
    path.join(stageDir, 'paixiang.cmd'),
    `@echo off\r\nnode "%~dp0cli.mjs" %*\r\n`,
    'utf-8'
  );

  await fsp.writeFile(
    path.join(stageDir, 'start-paixiang-server.bat'),
    `@echo off\r\nchcp 65001 >nul\r\ncd /d "%~dp0"\r\necho 正在启动 派享 (PaiXiang) 本地服务端...\r\nnode "%~dp0server.mjs"\r\npause\r\n`,
    'utf-8'
  );

  await fsp.writeFile(
    path.join(stageDir, 'README-QUICKSTART.txt'),
    [
      `派享 (PaiXiang) v${version} — Windows 便携包（CLI + 本地服务端）`,
      '',
      '前置要求：已安装 Node.js 20+（https://nodejs.org）',
      '',
      '常用方式：',
      '  1. 双击 start-paixiang-server.bat 一键在本地启动派享完整服务（默认 http://localhost:8787）',
      '  2. 在命令行使用本目录下的 paixiang.cmd：',
      '       .\\paixiang.cmd help',
      '       .\\paixiang.cmd login https://你的派享地址',
      '       .\\paixiang.cmd share .\\file.md --public',
      '  3. 可将本目录加入系统 PATH，之后可在任意终端直接使用 paixiang 命令。',
      ''
    ].join('\r\n'),
    'utf-8'
  );

  await fsp.rm(archivePath, { force: true });
  if (process.platform === 'win32') {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `$ProgressPreference = 'SilentlyContinue'; Compress-Archive -Path '${stageDir}' -DestinationPath '${archivePath}' -Force`
      ],
      { stdio: 'inherit' }
    );
  } else {
    execFileSync('zip', ['-rq', archivePath, bundleName], { cwd: releaseDir, stdio: 'inherit' });
  }
  await fsp.rm(stageDir, { recursive: true, force: true });
  console.log(`✅ 已生成 Windows 便携包：${archivePath}`);
}

async function buildMacPackage() {
  const bundleName = `paixiang-v${version}-mac-universal`;
  const stageDir = path.join(releaseDir, bundleName);
  const archivePath = path.join(releaseDir, `${bundleName}.tar.gz`);
  await copyBundleBase(stageDir);

  const cliLauncher = path.join(stageDir, 'paixiang');
  await fsp.writeFile(
    cliLauncher,
    `#!/usr/bin/env sh\nDIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"\nexec node "$DIR/cli.mjs" "$@"\n`,
    'utf-8'
  );

  const serverLauncher = path.join(stageDir, 'start-paixiang-server.command');
  await fsp.writeFile(
    serverLauncher,
    `#!/usr/bin/env sh\nDIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"\ncd "$DIR"\necho "正在启动 派享 (PaiXiang) 本地服务端..."\nexec node "$DIR/server.mjs"\n`,
    'utf-8'
  );

  if (process.platform !== 'win32') {
    await fsp.chmod(cliLauncher, 0o755);
    await fsp.chmod(serverLauncher, 0o755);
  }

  await fsp.writeFile(
    path.join(stageDir, 'README-QUICKSTART.txt'),
    [
      `派享 (PaiXiang) v${version} — macOS 通用便携包（Apple Silicon & Intel）`,
      '',
      '前置要求：已安装 Node.js 20+（推荐 brew install node）',
      '',
      '常用方式：',
      '  1. 解压后运行 ./paixiang serve 启动本地完整派享服务端（默认 http://localhost:8787）',
      '     （也可双击 start-paixiang-server.command；若首次提示权限请执行 chmod +x ./paixiang ./start-paixiang-server.command）',
      '  2. 连接远程 Cloudflare / Docker 派享实例：',
      '       ./paixiang login https://你的派享地址',
      '       ./paixiang share ./notes.md --public',
      '  3. 可执行 sudo ln -sf "$(pwd)/paixiang" /usr/local/bin/paixiang 全局使用 paixiang 命令。',
      ''
    ].join('\n'),
    'utf-8'
  );

  await fsp.rm(archivePath, { force: true });
  execFileSync('tar', ['-czf', archivePath, '-C', releaseDir, bundleName], { stdio: 'inherit' });
  await fsp.rm(stageDir, { recursive: true, force: true });
  console.log(`✅ 已生成 macOS 通用便携包：${archivePath}`);
}

async function main() {
  await ensureBuildExists();
  await fsp.mkdir(releaseDir, { recursive: true });

  if (targetArg === 'win' || targetArg === 'all') {
    await buildWindowsPackage();
  }
  if (targetArg === 'mac' || targetArg === 'all') {
    await buildMacPackage();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

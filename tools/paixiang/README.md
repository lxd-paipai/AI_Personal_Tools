# 派享（PaiXiang）

> **当前版本**：`v0.1.0` ｜ **形态**：免费远程 Web 服务端（Cloudflare Workers / Node.js / Docker）+ Windows & macOS 跨平台 CLI

**派享（PaiXiang）** 是面向个人的轻量、免费、可部署到远程服务器的**资源共享站与混合微应用门户**。

针对“想长期免费拥有一台远程小站，既能随时给别人分享文件/笔记，又能持续挂载自己开发的各种小工具与外部服务”的痛点，派享采用**双模式运行时架构**：一套代码既可零运维、不休眠地部署到 **Cloudflare Workers 免费层**，也能通过 **Node.js / Docker** 零成本部署到 Hugging Face Spaces、Render、自建 VPS 或配合 Cloudflare Tunnel 穿透运行。

---

## 核心特性

### 1. 文件快递与资源共享（Share Hub）
- **极简 6 位提取码与直链**：支持自动生成高辨识度 6 位提取码（排除 `0/O/1/I`）或自定义提取码，支持 `/s/<提取码>` 直达链接与**纯本地生成二维码**（无外网依赖）。
- **文件 & 文本/Markdown 双模式发布**：支持拖拽上传任意文件，也支持直接发布文本、代码片段或 Markdown 文档（天然兼容同仓库 **[派捷笔记](../paijie-note/README.md)** 的 `.md` 文件）。
- **精细化分享控制**：
  - 有效期：`1h` / `24h` / `7d` / `30d` / 长期有效
  - 最大下载次数：不限 / `1` 次（阅后即焚）/ 自定义次数
  - 可见性：**私密**（仅凭提取码或分享链接访问）或 **公开**（展示在首页公开资源广场）
- **安全在线预览**：支持图片、PDF、Markdown（渲染/源码双视图）、代码/纯文本、音频、视频在线预览；对上传的 HTML/SVG 等潜在脚本文件强制采用 `sandbox` CSP 与 `text/plain` 降级，防止同源 XSS 攻击。

### 2. 混合微应用门户（Hybrid Micro-App & Service Hub）
- **内置插件化微应用（同项目一套部署）**：
  - 统一插件规范（`src/server/plugins/`），后续开发个人 Web 工具或轻 API 只需新增一个插件并注册一行，**前端入口卡片 + `/api/apps/<id>/*` 后端路由**自动挂载，一次部署全部上线。
  - `v0.1.0` 随包内置 2 个实用微应用（同时作为二次开发模板）：
    - **短链工坊（`/apps/shortlink`）**：复用同一免费数据库，将长网址转为 `/go/<slug>` 短链并统计点击量。
    - **Markdown 快展（`/apps/md-lab`）**：拖入本地 `.md`（含派捷笔记文件）实时排版预览、导出独立 HTML，或一键发布远程分享链接。
- **外部远程服务聚合 + 反向代理网关**：
  - 将你部署在 Cloudflare、Vercel、Hugging Face Spaces、Render、GitHub Pages 或本地内网穿透的各类服务统一收口到门户卡片，支持分组、公开/私密权限控制与**一键连通性/延迟探测**。
  - 支持三种接入模式：**直达链接（`link`）**、**内嵌窗口（`iframe`）**、**反向代理网关（`proxy`，自动暴露于 `/proxy/<slug>/*`）**。
  - 反向代理默认开启 **SSRF 内网防护** 并剥离管理员 Cookie / Authorization，防止凭证泄露与内网探测。

### 3. 双模式免费存储引擎
| 部署模式 | 元数据存储 | 文件二进制存储 | 是否需要绑卡 | 单文件默认上限 |
| :--- | :--- | :--- | :--- | :--- |
| **Cloudflare Workers（默认免绑卡）** | Cloudflare D1（免费 5 GB） | D1 安全分片（每片 ≤ 512 KB） | **不需要** | `4 MB`（适合文档/笔记/图片/中小文件） |
| **Cloudflare Workers + R2（推荐）** | Cloudflare D1（免费 5 GB） | Cloudflare R2（免费 10 GB，**0 流量费**） | 开通 R2 需验证支付方式（不超额不扣费） | `50 MB`（流式读写，可按需调高） |
| **Node.js / Docker 自托管** | 开放 JSON（`data/db.json`，零原生依赖） | 本地磁盘流式存储（`data/files/`） | **不需要** | `100 MB`（可通过 `MAX_LOCAL_FILE_MB` 调整） |

---

## 免费远程部署指南（三种零成本方案）

### 方案一：Cloudflare Workers 免费部署（主打推荐 · 不休眠 · 全球访问）

> 免费层包含：每天 10 万次 Worker 请求、静态资源不限量免费、D1 数据库 5 GB 免费（免绑卡）、可选 R2 对象存储 10 GB 免费 + 0 流量费。

1. **安装依赖并登录 Cloudflare**（要求 Node.js 20+）：
   ```bash
   cd tools/paixiang
   pnpm install
   npx wrangler login
   ```
2. **创建免费 D1 数据库**（无需绑定信用卡）：
   ```bash
   npx wrangler d1 create paixiang-db
   ```
   将命令行输出的 `database_id` 替换填入 [`wrangler.jsonc`](./wrangler.jsonc) 的 `d1_databases[0].database_id`。
3. **设置管理员登录口令**（加密保存于 Cloudflare Secrets，切勿明文写入代码）：
   ```bash
   npx wrangler secret put ADMIN_PASSWORD
   ```
4. **初始化远端数据库并一键发布**：
   ```bash
   pnpm run cf:migrate:remote
   pnpm run cf:deploy
   ```
   发布完成后终端会打印你的公网访问地址（例如 `https://paixiang.<你的子域>.workers.dev`；如有自有域名，可在 Cloudflare 控制台绑定自定义域名获得更佳国内访问速度）。
5. **（可选）升级至 10 GB 免费 R2 大文件存储**：
   - 在 Cloudflare 控制台开通 R2，并执行 `npx wrangler r2 bucket create paixiang-files`。
   - 取消 [`wrangler.jsonc`](./wrangler.jsonc) 中 `r2_buckets` 的注释，再运行 `pnpm run cf:types && pnpm run cf:deploy`，系统会自动无缝切换为 R2 流式存储！

---

### 方案二：免费 Docker 容器部署（Hugging Face Spaces / Render / 自建机）

无需绑定信用卡，支持直接保存大文件到容器磁盘（自建 VPS/Docker Compose 可通过卷持久化）。

#### A. Hugging Face Spaces（免费 2 vCPU / 16 GB RAM）
1. 在 [Hugging Face Spaces](https://huggingface.co/spaces) 新建一个 Space，SDK 选择 **Docker（Blank）**。
2. 将 `tools/paixiang/` 目录内的源码与 [`Dockerfile`](./Dockerfile) 推送到该 Space 仓库（Dockerfile 已默认监听 `PORT=7860` 并兼容非 root 写入 `/app/data`）。
3. 在 Space 的 **Settings → Variables and secrets** 中添加 Secret：`ADMIN_PASSWORD=<你的强密码>`。
4. 构建完成后即可获得免费 HTTPS 公网地址。

#### B. Docker Compose 一键自托管（任意免费/低价 VPS 或家庭主机）
```bash
cd tools/paixiang
cp .env.example .env
# 编辑 .env 设置 ADMIN_PASSWORD
docker compose up -d --build
```
访问 `http://<服务器IP>:8787`，数据持久化在 `./data` 目录。

---

### 方案三：本地电脑 + Cloudflare Tunnel 免费公网穿透

适合临时把本地大文件或本机服务安全分享给朋友，无需公网 IP、无需购买服务器：
```bash
# 终端 1：启动本地派享服务
paixiang serve --port 8787 --password your-strong-password

# 终端 2：免费公网穿透（需安装 cloudflared）
cloudflared tunnel --url http://localhost:8787
```

---

## Windows 与 macOS 双端使用指引（CLI + 本地服务端）

每次发布（Tag `paixiang-v*`）都会通过 GitHub Actions 自动构建并发布 Windows 与 macOS 双端便携包（前置仅需安装 Node.js 20+，压缩包内已全量打包前后端与 CLI，**无需 `npm install`**）。

### Windows 使用方式
1. 从 GitHub Releases 下载 `paixiang-v*-win-x64.zip` 并解压。
2. **本地一键启动**：双击 `start-paixiang-server.bat`，访问 `http://localhost:8787`。
3. **命令行远程分享**：在 PowerShell / CMD 中使用 `paixiang.cmd`（可将解压目录加入系统 `PATH` 后直接用 `paixiang`）：
   ```powershell
   .\paixiang.cmd login https://你的派享地址
   .\paixiang.cmd share .\我的笔记.md --expire 7d --public
   .\paixiang.cmd share --text "项目交付说明..." --title "交接文档"
   .\paixiang.cmd ls
   .\paixiang.cmd status
   ```

### macOS 使用方式（Apple Silicon & Intel 通用）
1. 从 GitHub Releases 下载 `paixiang-v*-mac-universal.tar.gz` 并解压：
   ```bash
   tar -xzf paixiang-v*-mac-universal.tar.gz
   cd paixiang-v*-mac-universal
   chmod +x ./paixiang ./start-paixiang-server.command
   ```
2. **本地一键启动**：运行 `./paixiang serve` 或双击 `start-paixiang-server.command`。
3. **全局安装 CLI 快捷命令（可选）**：
   ```bash
   sudo ln -sf "$(pwd)/paixiang" /usr/local/bin/paixiang
   paixiang login https://你的派享地址
   paixiang share ~/Desktop/demo.pdf --expire 24h
   ```

### 从源码开发与打包
```bash
cd tools/paixiang
pnpm install
pnpm run build          # 构建前端 SPA + 独立 Node 服务端 + CLI
pnpm run dev            # 本地热重载开发（或 pnpm run dev:worker 调试 Cloudflare Workers）
pnpm test               # 运行单元测试与 API 集成测试
pnpm run typecheck      # TypeScript 类型检查
pnpm run package:win    # 生成 Windows 便携 zip
pnpm run package:mac    # 生成 macOS 通用 tar.gz
```

---

## 如何挂载你自己的内置微应用？

派享采用轻量插件注册机制，添加一个新的个人服务（前端页面 + 后端 API）只需 3 步：

1. 在 `src/server/plugins/` 下新建插件文件（实现 `PaiXiangPlugin` 接口，参考 [`shortlink.ts`](./src/server/plugins/shortlink.ts)），通过 `mountApi(router)` 编写你的 Hono API 路由（会自动挂载到 `/api/apps/<你的插件ID>/*`）。
2. 在 [`src/server/plugins/registry.ts`](./src/server/plugins/registry.ts) 的 `BUILT_IN_PLUGINS` 数组中注册该插件。
3. （可选）在 `src/client/pages/` 下编写对应前端界面并在 [`src/client/App.tsx`](./src/client/App.tsx) 添加 `/apps/<你的插件ID>` 路由，然后执行 `pnpm run cf:deploy` 或 `docker compose up -d --build` 一次上线！

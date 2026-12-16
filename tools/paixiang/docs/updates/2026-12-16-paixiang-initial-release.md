# 新增工具「派享（PaiXiang）」v0.1.0：免费远程资源共享与混合微应用门户

- **更新日期**：2026-12-16
- **所属范围**：`tools/paixiang`（含根目录索引、协作规范与 GitHub Actions 双端发版流水线）
- **更新类型**：新功能模块 / 新增独立工具与跨平台发布体系
- **关联版本 / 状态**：`paixiang-v0.1.0`（已完成本地构建、单元测试、Cloudflare Workers dry-run 与 Windows 端到端冒烟验证；macOS 原生打包待 GitHub Actions `macos-latest` CI 验证）

---

## 1. 本次需求

### 1.1 背景与痛点
日常工作、学习与协作中经常需要一台**免费、稳定、可随时访问的个人远程服务站**：
- 临时把文件、文档或派捷笔记 `.md` 分享给他人时，常见网盘普遍限速、需登录客户端或链接繁琐；
- 个人平时会开发各种轻量 Web 小工具或 API 服务，希望有一个统一门户既能挂载同项目内置微应用，也能聚合/代理部署在不同免费平台上的外部服务；
- 希望整体方案**零费用**（优先支持 Cloudflare 免费层不休眠运行，同时兼容免费 Docker PaaS 或本地穿透自托管），并且符合本仓库 Windows + macOS 双端可用规范。

### 1.2 目标与范围
- **核心目标**：
  - 打造名为 **派享（PaiXiang）** 的独立工具，位于 `tools/paixiang/`。
  - 实现**双模式架构**：主打 **Cloudflare Workers** 免费部署（零休眠、全球访问），同时无缝兼容 **Node.js / Docker**（可部署到 Hugging Face Spaces、Render、自建主机或搭配 Cloudflare Tunnel）。
  - 实现**文件快递与资源共享**：上传文件或发布文本/Markdown、生成 6 位高辨识度提取码与分享直链、本地生成二维码、有效期/下载次数（含阅后即焚）与公开/私密可见性控制、常见格式安全在线预览。
  - 实现**混合微应用门户**：内置插件化微应用体系（随包提供「短链工坊」「Markdown 快展」两个实用示范微应用），同时支持外部远程服务登记、分组展示、实时连通性探测、内嵌窗口与安全反向代理网关（`/proxy/:slug/*`）。
  - 提供**跨平台 CLI 与 Win/macOS 双端便携构建**：支持一键本地启动、远程登录、命令行传文件/发笔记、资源管理与免费部署速查指引，并接入 GitHub Actions 双端自动发布与旧 Release 自动清理策略（仅保留最新 2 个版本）。
- **覆盖范围**：
  - `tools/paixiang/` 完整前后端源码、Cloudflare D1/R2 适配器与迁移脚本、Node 本地存储适配器、跨平台 CLI、Dockerfile / docker-compose、双端打包脚本、自动化测试与详细部署文档。
  - `.github/workflows/release-paixiang.yml` Windows & macOS 双端自动构建发布工作流。
  - 根目录 `README.md` 与 `AGENTS.md` 工具列表与结构索引同步。
- **暂不纳入范围（Out of Scope）**：
  - 多租户注册与计费系统（派享定位为个人自用与对外分享门户，采用轻量单管理员鉴权）。
  - 访客匿名反向投递箱与大文件分片断点续传（留作后续迭代）。

### 1.3 关键约束
- **免费优先与免绑卡可用**：Cloudflare Workers 模式下默认使用免费 D1（5 GB，无需绑卡）并内置安全分片存储兜底；绑定 R2 后自动升级为 10 GB 免费零流量费流式对象存储。
- **跨平台与零原生编译依赖**：Node/Docker 与 Win/macOS CLI 不引入 `better-sqlite3` 等 C++ 原生扩展，确保在 Windows、macOS（Apple Silicon / Intel）与 Linux Alpine 容器中零障碍运行。
- **安全基线**：管理员口令使用 SHA-256 + `timingSafeEqual` 恒定时间比对；无状态 HMAC-SHA256 令牌鉴权；内联预览对 HTML/SVG 强制 `text/plain` + `sandbox` CSP 防 XSS；反向代理默认拦截内网/元数据地址防 SSRF 并剥离 Cookie/Authorization。

---

## 2. 最终结论

### 2.1 调研与参考
遵循仓库规范二，动工前调研了对标产品与开源生态：
- **FileCodeBox（文件快递柜） / Pingvin Share**：借鉴了 6 位提取码极简取件体验、有效期/次数限制、二维码取件与在线预览交互。
- **Homepage / Sun-Panel**：借鉴了简洁直观的个人服务卡片门户、分类组织与服务健康探测设计。
- **Cloudflare Workers Static Assets + Hono 官方最佳实践**：采用 `wrangler.jsonc` 的 `assets.not_found_handling: "single-page-application"` 与 `run_worker_first: ["/api/*", "/go/*", "/proxy/*"]`，让静态页面由边缘 CDN 免费直出而不消耗 Worker 请求额度，并启用 `observability` 日志与链路追踪。
- **Hono 跨运行时生态（`hono` + `@hono/node-server` + `hono/proxy`）**：一套基于 Web Standards 的服务端与反向代理代码同时跑在 Cloudflare Workers 与 Node.js 20+。

### 2.2 最终方案
- **架构分层**：
  - `src/shared/`：前后端共享数据模型、提取码/Slug 规范化、过期/预览类型判断与格式化工具。
  - `src/server/storage/`：统一 `StorageAdapter` 抽象层，分别由 `CloudflareStorageAdapter`（D1 + 可选 R2 流式 / D1 512 KB 安全分片兜底）与 `LocalFsStorageAdapter`（开放格式 `data/db.json` 原子写入 + 本地磁盘流式文件存储）实现。
  - `src/server/plugins/`：标准 `PaiXiangPlugin` 插件接口与集中注册表 `registry.ts`，内置 `shortlink`（`/go/:slug` 短链跳转与计数）与 `md-lab`（Markdown 预览/模板/一键发布）两个示范微应用。
  - `src/server/routes/`：统一的鉴权、资源共享、外部服务管理、连通性探测与 `/proxy/:slug/*` 反向代理网关。
  - `src/entries/`：拆分为 `worker.ts`（Cloudflare Workers 入口）、`node-runtime.ts`（Node 服务核心库）与 `node.ts`（独立可执行入口），避免 CLI 打包引入服务端库时误自启动。
  - `src/client/`：React 19 + Vite 7 + Tailwind CSS v4 + Lucide 图标 + `marked`（安全清洗）+ `qrcode`（纯本地二维码生成）构建的单页应用，含取件首页、独立取件预览页、服务门户、内置微应用页面与管理控制台。
  - `src/cli/` + `scripts/package-release.mjs`：通过 `esbuild` 打包为 160 KB 单文件零依赖 CLI（内置 `serve` / `login` / `share` / `ls` / `rm` / `services` / `status` / `deploy`），并打包 Windows `.zip` 与 macOS 通用 `.tar.gz` 便携发布包。

### 2.3 关键决策与取舍
| 决策点 | 最终选择 | 备选方案 | 选择理由与取舍说明 |
| :--- | :--- | :--- | :--- |
| 服务端与双端运行框架 | Hono（Workers + `@hono/node-server`） | Express / Fastify / Next.js | Hono 基于 Web Standards，同一份业务与反向代理代码可零改动跑在 Cloudflare Workers 与 Node/Docker，打包体积极小（Worker 仅 32 KB gzip）。 |
| Cloudflare 未绑卡大文件策略 | 默认 D1 分片兜底（≤4MB），绑定 R2 自动切换流式存储 | 强依赖 R2 | 开通 R2 需要验证信用卡/PayPal；提供 D1 安全分片兜底可让用户零绑卡先跑通完整服务，后续随时一行配置无缝升级 10 GB 免费 R2。 |
| Node/Docker 元数据存储 | 原子写入开放 JSON（`data/db.json`） | `better-sqlite3` / PostgreSQL | 避免 Windows/macOS/Alpine 上 C++ 原生模块编译失败，零外部数据库运维负担，且契合仓库“本地优先、开放格式”约定。 |
| Wrangler 版本锁定 | 固定 `wrangler@4.86.0` | 最新 `4.173+`（强制 Node 22.19+） | 兼容当前本地与 CI 的 Node.js 20.x 环境，同时完整支持 `wrangler.jsonc`、`assets.run_worker_first`、`observability` 与 `wrangler types`。 |
| 双端便携包形态 | 零 `node_modules` 预打包便携包（依赖本机 Node 20+） | Node SEA 单二进制（~90 MB/端） | 便携包仅 ~205 KB、启动瞬时、无需 macOS 复杂签名重签流程，且自动同时兼容 Apple Silicon 与 Intel Mac。 |

---

## 3. 实施效果

### 3.1 核心变更清单
- `tools/paixiang/package.json`、`tsconfig.json`、`vite.config.ts`、`vitest.config.ts`、`wrangler.jsonc`、`migrations/0001_init.sql`、`Dockerfile`、`docker-compose.yml`、`.env.example`：项目工程、Cloudflare Workers/D1 配置与容器部署配置。
- `tools/paixiang/src/shared/`：共享类型与格式化/预览推导逻辑。
- `tools/paixiang/src/server/`：Web Crypto 安全层、Cloudflare & LocalFS 双存储适配器、核心 API 路由、反向代理网关与内置微应用插件体系。
- `tools/paixiang/src/entries/`：Cloudflare Workers 入口、Node 运行时库与 Node 独立服务入口。
- `tools/paixiang/src/client/`：React + Tailwind v4 全功能门户、安全在线预览器、二维码弹窗、微应用页面与管理台。
- `tools/paixiang/src/cli/index.ts` 与 `tools/paixiang/scripts/package-release.mjs`：跨平台 CLI 与 Win/macOS 便携包构建脚本。
- `tools/paixiang/tests/`：安全与格式化单测、LocalFS 全流程 API 集成测试、Cloudflare D1 分片 / R2 流式适配器测试（共 15 项测试）。
- `.github/workflows/release-paixiang.yml`：Windows & macOS 双端自动构建、GitHub Release 发布与 `.github/scripts/prune-github-releases.mjs` 旧版清理流水线。
- `tools/paixiang/README.md`、`README.md`、`AGENTS.md`：工具使用部署文档与仓库级索引更新。

### 3.2 效果达成情况
| 需求项 | 落地状态 | 实施效果说明 |
| :--- | :--- | :--- |
| 免费远程双模式部署 | ✅ 已完成 | 支持 Cloudflare Workers 免费部署（免绑卡 D1 / 可选 10 GB R2）及 Docker / Hugging Face Spaces / Render / Tunnel 自托管。 |
| 文件快递与安全在线预览 | ✅ 已完成 | 支持文件与文本/Markdown 发布、6 位提取码、二维码、过期与下载次数（含阅后即焚）、图片/PDF/Markdown/代码/音视频在线预览与 XSS 沙箱隔离。 |
| 混合微应用与外部服务门户 | ✅ 已完成 | 内置插件注册中心（含短链工坊与 Markdown 快展），并支持外部服务分类展示、实时健康测速、内嵌窗口与安全反向代理 `/proxy/:slug/*`。 |
| Win / macOS 跨平台 CLI 与双端发版 | ✅ 已完成 | 提供 `serve` / `login` / `share` / `ls` / `rm` / `services` / `status` / `deploy` 完整命令与双端便携包脚本，并配置 GitHub Actions 自动发布与 2 版本保留策略。 |

### 3.3 验证记录
- **本地验证（Windows 11 + Node.js `v20.19.5` + pnpm `10.33.0`）**：
  - `pnpm run cf:types`：✅ 通过，由 `wrangler 4.86.0` 成功生成 `worker-configuration.d.ts`。
  - `pnpm run typecheck`：✅ 通过（`tsc --noEmit` 0 错误）。
  - `pnpm test`：✅ 通过，3 个测试文件共 15 项测试全部通过（覆盖安全校验、HMAC 鉴权、SSRF 防护、分享生命周期、沙箱预览、短链与 Markdown 插件、Cloudflare D1 分片与 R2 适配器）。
  - `pnpm run build`：✅ 通过，产物含前端 SPA（115 KB gzip）、独立 Node 服务端（`dist/server.mjs` 142.7 KB）与跨平台 CLI（`dist/cli.mjs` 159.9 KB）。
  - `pnpm exec wrangler deploy --dry-run`：✅ 通过，成功读取静态资产并完成 Workers 打包（总上传 127.54 KiB / 32.02 KiB gzip）。
  - `pnpm run package:all`：✅ 通过，成功生成 `paixiang-v0.1.0-win-x64.zip`（~205 KB）与 `paixiang-v0.1.0-mac-universal.tar.gz`（~204 KB）。
  - 真实进程端到端冒烟验证：✅ 通过，拉起打包产物 `dist/server.mjs` 验证首页与 SPA 回退路由 `/s/DEMO01`（HTTP 200）、管理员登录、创建分享并下载校验内容一致，同时验证打包产物 `dist/cli.mjs --version`（输出 `paixiang v0.1.0`）与 `deploy guide` 正常退出。
- **双端验证（Windows / macOS）**：
  - Windows：本地已完成构建、测试、打包与运行冒烟验证。
  - macOS：已在 Windows 下生成 `mac-universal.tar.gz` 结构并通过代码跨平台检查；macOS 原生环境下的构建、测试、可执行权限与冒烟检查将在推送 Tag `paixiang-v0.1.0` 后由 GitHub Actions `macos-latest` Runner 自动验证。

### 3.4 已知限制与后续计划
- **已知限制**：
  - Cloudflare Workers 未开通 R2 时默认受 D1 单行与总请求限制，单文件上限为 `4 MB`；上传较大文件建议开通免费 R2（10 GB，0 流量费）或使用 Docker/本地 Tunnel 模式。
  - Cloudflare `*.workers.dev` 域名在国内部分网络环境可能存在访问波动，建议按需在 Cloudflare 绑定自有自定义域名。
  - 便携发布包需要目标电脑预装 Node.js 20+。
- **后续计划**：
  - 支持访客凭口令反向投递文件（双向投递箱）。
  - 支持与「派捷笔记」桌面端直接联动（一键将当前打开的 `.md` 笔记发布到派享）。
  - 按需补充更多内置微应用插件（如粘贴板同步、临时图床、Webhook 调试器）。

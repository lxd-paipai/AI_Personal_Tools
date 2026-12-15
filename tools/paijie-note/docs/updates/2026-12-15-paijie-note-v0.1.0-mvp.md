# 派捷笔记（PaiJie Note）v0.1.0 首个可用版本落地

- **更新日期**：2026-12-15
- **所属范围**：`tools/paijie-note`
- **更新类型**：新功能模块 / 跨平台发布体系
- **关联版本 / 状态**：`v0.1.0`（标签 `paijie-note-v0.1.0`，已完成 Windows 本地构建验证，macOS 双架构构建交由 GitHub Actions `macos-latest` 执行）

---

## 1. 本次需求

### 1.1 背景与痛点
在日常查资料、看视频课程、写代码或开会时，频繁在浏览器、IDE 与传统笔记软件之间切换窗口极易打断思路；同时，线性记录（Markdown）与发散/梳理框架（思维导图）往往分散在不同软件中，难以基于同一份本地文件自由切换。因此需要落地仓库的第一个工具——**派捷笔记**，以悬浮置顶窗体承载 Markdown 与思维导图双模式本地笔记体验。

### 1.2 目标与范围
- **核心目标**：
  - 打造可随时固定在桌面最上层（Always on Top）的轻量浮窗笔记软件，支持窗口透明度调节、全局快捷键呼出/隐藏、系统托盘常驻与窗口位置/状态持久化。
  - 实现 **Markdown 模式**（源码编辑 + 实时预览/分屏 + 可点击待办清单）与 **思维导图模式**（可交互编辑 + 节点正文备注 + PNG/SVG 导出）以及 **双栏联动模式**，支持基于单一 `.md` 文本的双向同步。
  - 实现完整的本地文件读取与保存能力（新建、打开、保存、另存为、拖拽打开、最近文件列表、临时草稿自动留存、可选自动保存、外部修改检测）。
  - 建立 Windows 与 macOS 双平台打包配置及 GitHub Actions 自动发布流水线。
- **覆盖范围**：`tools/paijie-note/` 完整工程源码、单元测试、双端构建配置、工具 `README.md`、根目录 `.gitignore`、`.github/workflows/release-paijie-note.yml` 以及根目录文档同步。
- **暂不纳入范围**：云端同步、多标签页/知识库全文检索、Windows/macOS 商业代码签名证书。

### 1.3 关键约束
- 遵循仓库 `AGENTS.md` 四项规范：先调研市面成熟产品与开源生态再定方案；持续兼容 Windows 与 macOS 双端；纯本地开放格式（标准 `.md`）；提交前完成构建测试并随更新文档一并推送。
- 中文输入法（IME）输入稳定，不能因富文本重写破坏用户的原始 `.md` 文件格式。

---

## 2. 最终结论

### 2.1 调研与参考
- **成熟产品对标**：
  - **Raycast Notes / Sticky Notes**：借鉴极简无边框顶部栏、一键置顶、窗口透明度调节、全局快捷键呼出与自动记住窗口几何状态。
  - **Obsidian / Typora**：坚持标准 `.md` 单一数据源、本地优先、外改提醒与可交互待办清单。
  - **XMind / Markmap / Mind Elixir 生态**：避免“只能看不能改”的单向预览割裂感，在导图视图下支持完整键盘流编辑（`Tab`/`Enter`/`F2`/拖拽）并双向回写 Markdown。
- **开源生态调研**：
  - 桌面端框架对比 **Electron** vs **Tauri 2**；
  - Markdown 编辑器对比 **CodeMirror 6** vs **Milkdown / TipTap / Vditor**；
  - 思维导图库对比 **Mind Elixir** vs **Simple Mind Map** vs **Markmap**。

### 2.2 最终方案
- **桌面框架**：`Electron 33 + electron-vite + React 18 + TypeScript + Tailwind CSS 3 + electron-builder`。
  - 主进程按平台显式适配：macOS 采用 `hiddenInset` 原生红绿灯标题栏 + `setAlwaysOnTop(..., 'floating')` + `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })` + 原生 Edit 菜单确保 `Cmd+C/V/Z` 可用；Windows 采用无边框自定义窗口控制按钮 + `setAlwaysOnTop(..., 'screen-saver')`。
- **Markdown 模式**：`CodeMirror 6`（`@codemirror/lang-markdown` + 多语言代码块高亮 + `Mod-b/i/\`` 快捷键）配合 `react-markdown + remark-gfm` 实时预览，支持编辑/分屏/阅读三种子视图与预览区点击勾选待办。
- **思维导图与双向同步**：基于 `mind-elixir@4.6.2`（MIT，原生 TS），自研无损优先转换引擎 `markdownMindmap.ts`：
  - `#`–`######` 标题与嵌套列表（含 `- [ ]`/`- [x]` 待办）映射为导图节点树；
  - YAML Frontmatter、普通正文段落、引用与代码块（含防误识别代码围栏内 `#`）保留在节点元数据中，并可在导图右下角「节点备注」抽屉中查看与编辑；
  - 仅在导图实际发生结构/文字变更时触发回写，未编辑时来回切换 100% 保持原文本不变。
- **双端构建与发布**：配置 `electron-builder.yml` 与 `.github/workflows/release-paijie-note.yml`，推送 `paijie-note-v*` 标签自动在 `windows-latest`（NSIS 安装版 + Portable 便携版）与 `macos-latest`（`arm64` + `x64` `.dmg`）并行构建并发布至 GitHub Releases。

### 2.3 关键决策与取舍
| 决策点 | 最终选择 | 备选方案 | 选择理由与取舍说明 |
| :--- | :--- | :--- | :--- |
| 桌面端框架 | Electron (`electron-vite`) | Tauri 2 | 本机已具备 Node 20 环境（未装 Rust/MSVC），Electron 原生支持 Win/Mac 一致的置顶与 `setOpacity` 透明度且无跨 WebView 样式/IME 差异；取舍是包体约 81MB |
| Markdown 内核 | CodeMirror 6 + 实时预览 | Milkdown / TipTap (WYSIWYG) | CodeMirror 6 中文拼音 IME 最稳且 100% 保留原始 `.md` 排版，避免富文本规范化改动原文件 |
| 思维导图引擎 | `mind-elixir` + 自定义双向转换器 | `markmap` / `simple-mind-map` | `markmap` 偏只读难以直接画导图，`simple-mind-map` 较重；`mind-elixir` 轻量现代、键盘流完备、JSON 树清晰易于做无损优先 Markdown 双向映射 |
| pnpm 打包策略 | `.npmrc` 设 `node-linker=hoisted` + `package.json` 放行 `onlyBuiltDependencies` | 默认 pnpm 符号链接布局 | 避免 `electron-builder` 打包 `app.asar` 时符号链接遗漏依赖，并解决 pnpm v10 忽略 `electron`/`esbuild` postinstall 脚本的问题 |

---

## 3. 实施效果

### 3.1 核心变更清单
- `.gitignore`：新增仓库忽略规则，隔离 `node_modules/`、`out/`、`release/` 等构建临时产物。
- `.github/workflows/release-paijie-note.yml`：新增 Windows + macOS 双端 CI 校验、打包与 GitHub Releases 自动发布流水线。
- `tools/paijie-note/src/shared/types.ts`：定义主/渲染进程 IPC 协议与设置类型。
- `tools/paijie-note/src/main/{index.ts,store.ts,fileService.ts}`：实现置顶/透明度窗体、托盘、全局快捷键、窗口几何持久化、本地文件读写与 `fs.watch` 外部变更监听。
- `tools/paijie-note/src/preload/{index.ts,index.d.ts}`：通过 `contextBridge` 安全暴露 `window.paijieAPI`。
- `tools/paijie-note/src/renderer/src/lib/{markdownMindmap.ts,markdownMindmap.test.ts,defaultNote.ts}`：实现 Markdown ↔ 思维导图双向无损优先转换引擎、5 组单元测试与首次引导笔记。
- `tools/paijie-note/src/renderer/src/components/{TitleBar.tsx,ActionBar.tsx,MarkdownEditor.tsx,MindMapView.tsx,StatusBar.tsx}` 与 `App.tsx`：实现完整浅/深色 UI、三视图切换、拖拽打开文件与导图节点正文抽屉。
- `tools/paijie-note/scripts/generate-icon.mjs` 与 `build/{icon.svg,icon.png}`：生成 512×512 高清应用图标并通过 `extraResources` 打包进运行态资源。
- `tools/paijie-note/README.md`、根目录 `README.md`、`AGENTS.md`：同步工具索引、使用指南与双端安装放行说明。

### 3.2 效果达成情况
| 需求项 | 落地状态 | 实施效果说明 |
| :--- | :--- | :--- |
| 窗口置顶、透明度调节与托盘/全局快捷键 | ✅ 已完成 | 支持一键置顶（`Ctrl/Cmd+Shift+T`）、35%–100% 透明度滑块、`Ctrl/Cmd+Alt+P` 全局呼出与窗口位置记忆 |
| Markdown 源码编辑与实时预览/待办联动 | ✅ 已完成 | CodeMirror 6 编辑 + 编辑/分屏/阅读三态 + GFM 预览待办复选框点击回写源码 |
| 思维导图交互编辑与 Markdown 双向同步 | ✅ 已完成 | 支持键盘增删改/拖拽/缩放/导出 PNG & SVG/节点正文抽屉，双向转换通过 5 项单测 |
| 本地文件读写、拖拽、最近文件与草稿留存 | ✅ 已完成 | 支持新建/打开/保存/另存为、拖拽 `.md` 打开、最近 10 个文件、草稿持久化与外改提醒 |
| Windows & macOS 双端构建发布体系 | ✅ 已完成 | Windows 本地实测打包出 NSIS 安装版与便携版；双端自动发布流水线已配置就绪 |

### 3.3 验证记录
- **本地验证（Windows 11 / Node v20.19.5 / pnpm v10.33.0）**：
  - `pnpm --dir tools/paijie-note run typecheck`：主进程与渲染进程 TypeScript 类型检查全部通过（0 errors）。
  - `pnpm --dir tools/paijie-note test`：Vitest 单元测试 5/5 全部通过（涵盖标题与嵌套列表双向还原、Frontmatter/正文/代码围栏保留、待办复选框状态同步、导图新建节点自动分层、无 H1 文档处理）。
  - `pnpm --dir tools/paijie-note run build`：`electron-vite build` 成功输出 `out/main`、`out/preload`、`out/renderer`。
  - Windows 实机打包（配合 `npmmirror` 镜像）：`electron-builder --win --publish never` 退出码 0，成功产出：
    - `tools/paijie-note/release/PaiJieNote-0.1.0-win-x64-setup.exe`（81.85 MB）
    - `tools/paijie-note/release/PaiJieNote-0.1.0-win-x64-portable.exe`（81.64 MB）
    - 已确认 `release/win-unpacked/resources/icon.png` 打包完整。
- **双端验证（Windows / macOS）**：
  - **Windows**：本地编译、单测、NSIS 与便携版打包均已实测通过。
  - **macOS**：本地为 Windows 环境无法直接实机打包 macOS `.dmg`；已通过 `.github/workflows/release-paijie-note.yml` 配置 `macos-latest` 自动执行 `typecheck`、`test` 与 `package:mac`（产出 `arm64` 与 `x64` `.dmg`），将在推送标签 `paijie-note-v0.1.0` 后由 GitHub Actions 云端验证并上传至 GitHub Releases。

### 3.4 已知限制与后续计划
- **已知限制**：暂未配置商业代码签名证书，Windows SmartScreen 与 macOS Gatekeeper 首次启动会提示未签名警告（已在 `tools/paijie-note/README.md` 写明放行步骤）。
- **后续计划**：
  - 关注首版 `paijie-note-v0.1.0` 在 GitHub Actions 上 `macos-latest` 与 `windows-latest` 的双端构建结果并做实机交互体验打磨；
  - 按实际日常使用反馈迭代增强：多文件标签页/快捷切换面板、自定义全局快捷键、Markdown 实时行内渲染（Live Preview）选项、导图自定义配色主题等。

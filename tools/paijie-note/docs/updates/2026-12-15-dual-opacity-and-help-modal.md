# 派捷笔记 v0.2.0：双模式背景透明、失焦自动半透与快速上手入口

- **更新日期**：2026-12-15
- **所属范围**：`tools/paijie-note`
- **更新类型**：新功能模块 / 窗体架构升级
- **关联版本 / 状态**：`v0.2.0`（标签 `paijie-note-v0.2.0`，已完成 Windows 本地构建打包）

---

## 1. 本次需求

### 1.1 背景与痛点
1. 在 `v0.1.0` 中，调节透明度采用的是整窗 `win.setOpacity()`，导致顶部栏、Markdown 正文与思维导图节点一起发灰发虚，长时间边看资料边记笔记时阅读吃力；用户希望只让编辑面板与导图画布的空白背景透明，而顶部栏与笔记内容保持原有清晰度。
2. 首次启动展示的《快速上手》引导文档一旦被新建或打开本地文件替换后，界面上没有常驻入口可以随时回看功能说明和快捷键。

### 1.2 目标与范围
- **核心目标**：
  - 将窗口改造为透明合成窗体，落地**双模式透明度调节**：默认「仅背景透明」（顶部栏、工具条、状态栏、文字与导图节点 100% 清晰），同时保留「整窗透明」以兼顾全屏视频弱参考场景。
  - 新增**「失焦自动半透」**开关：鼠标切到浏览器/IDE 等其他窗口时自动降至 45%，切回派捷笔记立即恢复清晰。
  - 新增常驻的**「快速上手与快捷键」**入口（顶部栏 `?` 图标、`F1` / `Ctrl(Cmd)+/`、托盘右键菜单、应用菜单），支持不覆盖当前笔记直接查阅指南，并提供一键载入示例文档。
- **覆盖范围**：`tools/paijie-note` 主进程窗体与配置存储、Preload 桥接、渲染进程顶部栏/编辑器/导图透明背景层与 `HelpModal` 组件，以及双端文档同步。
- **暂不纳入范围**：Windows Acrylic / macOS Vibrancy 系统级毛玻璃材质开关（先采用稳定可控的纯 CSS 半透背景层，避免部分 Windows 集显拖拽掉帧或失焦变黑问题）。

### 1.3 关键约束
- Windows 透明窗体上若背景像素 `alpha === 0` 会产生点击穿透，背景不透明度最低限制在 `10%`（`0.10`）以确保点击、滚动和选中文字始终稳定；整窗透明最低保持 `35%`（`0.35`）避免窗口“隐身找不到”。
- 兼顾 Windows（无边框自定义边框与最大化圆角切换）与 macOS（`hiddenInset` 红绿灯 + 透明窗体）。

---

## 2. 最终结论

### 2.1 调研与参考
- 调研桌面悬浮终端（Windows Terminal / iTerm2）与悬浮笔记最佳实践：行业公认 **Background Alpha（仅背景透明、前景 100% 不透明）** 在长时阅读场景显著优于全局 Window Opacity，同时在透明无边框窗口下需补充细边框与卡片底板以保证窗口边界与节点文字的辨识度。
- 调研 Electron `transparent: true` 在 Windows / macOS 的常见坑点：必须配合 `backgroundColor: '#00000000'` 与根元素 `background: transparent`；最大化时去除圆角和外边框避免 Windows 边缘白线；非必要时不默认强开 Windows Acrylic 以防部分显卡兼容问题。

### 2.2 最终方案
- **主进程（`src/main/index.ts`、`src/main/store.ts`）**：
  - `BrowserWindow` 启用 `transparent: true`、`backgroundColor: '#00000000'`、`hasShadow: true`。
  - 监听窗口 `focus` / `blur` 事件，通过 `window:state-changed` 实时同步 `isFocused`、`opacityMode`、`autoDimOnBlur`。
  - 处于 `'background'` 模式时原生 `win.setOpacity(1)` 恒为 100%，由渲染进程控制编辑区与导图画布的 `rgba(...)` 背景透明度；处于 `'window'` 模式时调用 `win.setOpacity()` 并配合 `autoDimOnBlur` 自动淡化。
- **渲染进程透明分层（`App.tsx`、`MarkdownEditor.tsx`、`MindMapView.tsx`、`index.css`）**：
  - `TitleBar`、`ActionBar`、`StatusBar` 与所有弹窗保持 100% 不透明；窗口未最大化时附加 `rounded-xl` + 1px 细边框，最大化时无缝贴边。
  - Markdown 编辑器（CodeMirror 6 + 预览区）与思维导图画布外层容器绑定平滑过渡的 `rgba(...)` 背景层；思维导图在背景透明（`surfaceAlpha < 0.95`）时为各级子节点的 `me-tpc` 启用 94% 不透明卡片底板与柔和阴影，确保每个导图节点在透明画布上依旧锐利易读。
- **快速上手弹窗（`HelpModal.tsx`）**：
  - 「使用指南」与「快捷键（自动适配 Win `Ctrl` / macOS `⌘`）」双标签页，复用 `DEFAULT_WELCOME_NOTE` 单一数据源渲染，并提供「载入快速上手示例笔记」按钮。

### 2.3 关键决策与取舍
| 决策点 | 最终选择 | 备选方案 | 选择理由与取舍说明 |
| :--- | :--- | :--- | :--- |
| 透明度模式 | 双模式（「仅背景透明」默认 +「整窗透明」可选）+「失焦自动半透」 | 仅支持单一模式 | 既满足日常对照阅读时顶栏与文字保持清晰的核心诉求，也保留看视频弱参考的整窗淡化场景 |
| 背景最低不透明度 | 10%（`0.10`） | 允许调至 0% | 避免 Windows 透明窗体 `alpha=0` 触发鼠标点击穿透，保证编辑器与导图画布随时可点击滚动 |
| 透明质感实现 | 稳定可控的 `rgba` 半透背景 + 导图节点不透明底板 | 默认开启 Windows Acrylic 毛玻璃 | 规避部分 Win10/集显机器上 Acrylic 与 `transparent: true` 叠加导致的缩放卡顿或失焦变黑风险 |

---

## 3. 实施效果

### 3.1 核心变更清单
- `tools/paijie-note/src/shared/types.ts`：新增 `OpacityMode`、`autoDimOnBlur`、`isFocused` 与对应 IPC 方法类型。
- `tools/paijie-note/src/main/{store.ts,index.ts}`：升级透明 `BrowserWindow`、按模式钳位不透明度、监听 `focus`/`blur` 并支持菜单/托盘唤起帮助弹窗。
- `tools/paijie-note/src/preload/index.ts`：暴露 `setOpacityMode`、`setAutoDimOnBlur`。
- `tools/paijie-note/src/renderer/src/components/{TitleBar.tsx,HelpModal.tsx,MarkdownEditor.tsx,MindMapView.tsx}`、`App.tsx`、`index.css`、`defaultNote.ts`：实现双模式透明度弹窗、纯背景透明分层、导图节点清晰底板与快速上手弹窗。
- `tools/paijie-note/package.json`、`tools/paijie-note/README.md`、根目录 `README.md`：版本升级至 `v0.2.0` 并同步功能说明。

### 3.2 效果达成情况
| 需求项 | 落地状态 | 实施效果说明 |
| :--- | :--- | :--- |
| 仅编辑区与导图画布空白背景透明 | ✅ 已完成 | 顶栏、工具条、状态栏、文字与导图节点均保持 100% 清晰，空白背景支持 10%–100% 平滑调节 |
| 支持切回「整窗透明」与「失焦自动半透」 | ✅ 已完成 | 顶部栏透明度弹窗内可一键切换双模式及开启失焦自动降至 45% |
| 常驻「快速上手与快捷键」入口 | ✅ 已完成 | 支持顶部栏 `?`、`F1`/`Ctrl(Cmd)+/`、托盘及应用菜单打开，不覆盖当前笔记且可一键载入示例 |

### 3.3 验证记录
- **本地验证（Windows 11 / Node v20.19.5 / pnpm v10.33.0）**：
  - `pnpm --dir tools/paijie-note run typecheck`：主进程与渲染进程类型检查全部通过（0 errors）。
  - `pnpm --dir tools/paijie-note test`：Vitest 5/5 全部通过。
  - `pnpm --dir tools/paijie-note run build`：`electron-vite build` 顺利通过。
  - Windows 本地打包：`electron-builder --win --publish never` 构建产出 `v0.2.0` 安装版与便携版。
- **双端验证（Windows / macOS）**：
  - **Windows**：本地实测构建与 NSIS/Portable 打包通过。
  - **macOS**：由 `.github/workflows/release-paijie-note.yml` 在推送标签 `paijie-note-v0.2.0` 后于 `macos-latest` 自动验证并生成 `arm64.dmg` 与 `x64.dmg`。

### 3.4 已知限制与后续计划
- 透明窗口开启后，Windows 原生外阴影消失（已通过 1px 精致边框与圆角补偿边界辨识度）；后续可按需探索作为可选开关的 macOS `vibrancy` 与 Windows 11 `acrylic` 原生毛玻璃材质。
- 后续可根据实机体验继续迭代「失焦目标不透明度自定义」与「自定义全局快捷键」。

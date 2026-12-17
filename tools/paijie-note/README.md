# 派捷笔记（PaiJie Note）

> 一款可固定在桌面最上层（Always on Top）的轻量级本地笔记软件，支持 **Markdown** 与 **思维导图** 双向切换编辑，兼容 **Windows** 与 **macOS** 双平台。

- **当前版本**：`v0.4.0`
- **支持平台**：Windows (x64) · macOS (Apple Silicon `arm64` & Intel `x64`)
- **技术栈**：Electron + React + TypeScript + CodeMirror 6 + Mind Elixir + React Flow + Dagre + Tailwind CSS

---

## 核心功能

1. **桌面置顶与轻量浮窗体验**
   - 一键固定/取消固定到桌面最上层（macOS 支持跨全屏空间悬浮）。
   - **双模式透明度调节**：默认「仅背景透明」（10%–100%，仅编辑区与导图画布空白背景透明，顶部栏、文字与导图节点卡片始终保持 100% 清晰），同时支持切换「整窗透明」（35%–100%）以及开启「失焦自动半透」（切去其他窗口时自动降至 45%，切回立即恢复）。
   - **极简专注模式 & 快捷命令面板**：按 `Ctrl/Cmd + K` 打开类 Raycast 命令面板（秒切最近文件、视图、透明度预设与导出）；按 `Ctrl/Cmd + Shift + F` 隐藏次级工具条与状态栏，悬浮小窗更纯净；双击顶部栏空白处可最大化/还原。
   - 全局快捷键 `Ctrl+Alt+P`（macOS `⌘⌥P`）随时呼出/隐藏；右上角 `?` 或 `F1` 随时打开快速上手与快捷键指南；支持系统托盘/菜单栏常驻，并自动记住窗口尺寸、位置、主题与置顶状态。
2. **Markdown、思维导图与可视化流程图三合一**
   - **Markdown 模式**：基于 CodeMirror 6，支持类 Obsidian **实时排版**（非当前行自动隐藏 `#`/`**`/`~~`/`` ` `` 符号，光标移入即显露源码，可一键切换）、选中文字自动弹出浮动微格式条、左右预览（原生矢量渲染 ` ```mermaid ` 流程图，一键跳可视化编辑）与可点击待办复选框。
   - **思维导图模式**：基于 Mind Elixir，支持选中节点**直接键入文字/中文拼音**即覆写编辑、零重叠实时动态伸缩、`Tab`/`Enter` 快速建节点、**MindNode 风格单分支专注模式**、拖拽重组、一键适配全图及导出 **PNG / SVG**。
   - **可视化流程图模式**：基于 React Flow + Dagre，支持拖拽节点、拖圆点连线、双击节点改字、双击连线编辑条件与实/虚线、5 种专业形状（起止胶囊/圆角步骤/矩形/条件菱形/数据存储）、竖向 `TD` / 横向 `LR` 一键自动排版与导出 **PNG / SVG**；底层 100% 双向同步为标准 Markdown ` ```mermaid ` 代码块（支持同文档多流程图切换）。
   - **双栏联动模式**：宽屏下左写 Markdown、右看思维导图防抖实时同步（保留当前缩放比例），中间分割线支持鼠标自由拖动调节左右比例。
   - **无损优先双向转换**：标题（`#`–`######`）与嵌套列表（`-` / `1.` / `- [ ]`）映射为导图节点；节点下的正文段落、代码块与 YAML Frontmatter 会作为节点备注保留，可在导图右下角「查看/编辑节点正文」面板中随时修改并回写。
3. **本地文件读写与安全留存**
   - 支持新建、打开、保存、另存为标准本地 `.md` 文件，支持拖拽文件到窗口直接打开与最近文件快速切换。
   - 未绑定文件时自动本地留存临时草稿（300ms 防抖）；绑定本地文件后默认开启自动保存（500ms 防抖 + 失焦/关闭前强制落盘）与外部修改检测提醒。

---

## 快捷键一览

| 操作 | Windows | macOS |
| :--- | :--- | :--- |
| 打开快捷命令面板 | `Ctrl + K` | `⌘ + K` |
| 切换专注模式（隐藏工具条与状态栏） | `Ctrl + Shift + F` | `⌘ + ⇧ + F` |
| 全局呼出 / 隐藏窗口 | `Ctrl + Alt + P` | `⌘ + ⌥ + P` |
| 切换窗口置顶 | `Ctrl + Shift + T` | `⌘ + ⇧ + T` |
| 打开 / 关闭快速上手与快捷键 | `F1` 或 `Ctrl + /` | `F1` 或 `⌘ + /` |
| 切换 Markdown / 思维导图 | `Ctrl + M` | `⌘ + M` |
| Markdown / 导图 / 流程图 / 双栏视图 | `Ctrl + 1 / 2 / 3 / 4` | `⌘ + 1 / 2 / 3 / 4` |
| 新建 / 打开 / 保存 / 另存为 | `Ctrl + N / O / S / Shift+S` | `⌘ + N / O / S / ⇧+S` |
| Markdown 加粗 / 斜体 / 代码 | `Ctrl + B / I / \`` | `⌘ + B / I / \`` |
| 导图新增子节点 / 同级节点 | `Tab` / `Enter` | `Tab` / `Enter` |
| 导图直接改字 / 原文微调 / 取消 | 选中直接打字 / `Space`·`F2`·双击 / `Esc` | 选中直接打字 / `Space`·`F2`·双击 / `Esc` |

---

## 下载与安装（Windows & macOS）

前往本仓库的 [GitHub Releases](https://github.com/lxd-paipai/AI_Personal_Tools/releases) 下载对应平台最新安装包（按仓库规范，每个工具的 Releases 仅保留最新的 2 个版本安装包，历史源码可通过 Git 标签追溯）：

### Windows
- **安装版**：下载 `PaiJieNote-<version>-win-x64-setup.exe`，双击按向导安装（支持自选路径与桌面快捷方式）。
- **便携版**：下载 `PaiJieNote-<version>-win-x64-portable.exe`，免安装双击即运行。
- *说明*：由于个人开源工具暂未购买商业代码签名证书，首次运行若弹出 Windows SmartScreen 提示，点击「更多信息」→「仍要运行」即可。

### macOS
- **Apple Silicon（M1 / M2 / M3 / M4）**：下载 `PaiJieNote-<version>-mac-arm64.dmg`。
- **Intel 芯片 Mac**：下载 `PaiJieNote-<version>-mac-x64.dmg`。
- 打开 `.dmg` 将 **派捷笔记.app** 拖入 `Applications（应用程序）` 文件夹。
- *首次启动未签名应用放行方式*：若 macOS Gatekeeper 提示“无法验证开发者”或“已损坏，无法打开”，在终端执行以下命令移除隔离属性后重新打开即可：
  ```bash
  xattr -cr /Applications/派捷笔记.app
  ```
  或在「系统设置 → 隐私与安全性」中点击「仍要打开」。

---

## 本地开发与构建

前置要求：`Node.js >= 20`、`pnpm >= 10`。

```bash
cd tools/paijie-note
pnpm install

# 启动本地开发模式
pnpm dev

# 类型检查与单元测试
pnpm run typecheck
pnpm test

# 本地打包 Windows 安装包与便携版（产物输出至 release/）
pnpm run package:win

# 如国内网络直连 GitHub 下载打包依赖超时，可在打包前设置镜像环境变量（PowerShell 示例）：
# $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
# $env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"

# 本地打包 macOS arm64 / x64 DMG（需在 macOS 下运行，产物输出至 release/）
pnpm run package:mac
```

> 双平台正式发布由仓库根目录 `.github/workflows/release-paijie-note.yml` 在推送 `paijie-note-v*` 标签或手动触发工作流时自动在 `windows-latest` 与 `macos-latest` 上并行构建并上传至 GitHub Releases。

---

## 更新记录

大模块更新文档归档于 [`docs/updates/`](./docs/updates/)。

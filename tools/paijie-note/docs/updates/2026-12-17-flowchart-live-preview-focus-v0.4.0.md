# 派捷笔记 v0.4.0：可视化流程图（双向同步 Mermaid）、Markdown 实时排版与导图分支专注

- **更新日期**：2026-12-17
- **所属范围**：`tools/paijie-note`
- **更新类型**：核心功能模块新增 / 交互体验升级
- **关联版本 / 状态**：`v0.4.0`（标签 `paijie-note-v0.4.0`，已完成 Windows 本地构建打包与 14 项单元测试验证，macOS 双架构交由 GitHub Actions 自动构建）

---

## 1. 本次需求

### 1.1 背景与痛点
1. 在日常梳理业务流程、系统架构或排查问题时，光靠线性的 Markdown 与树状思维导图难以表达带分支条件、回环重试与多入度的有向流程图；而纯手写 Mermaid 文本语法记忆成本高、改连线和调结构不够直观。
2. Markdown 源码模式下，大段笔记充斥 `##`、`**`、`~~`、`` ` `` 等符号，纯编辑视角的视觉干净度不如 Obsidian 的 Live Preview；思维导图节点增多时，也缺少类似 MindNode 的「单分支专注」来屏蔽周围分支干扰。

### 1.2 目标与范围
- **核心目标**：
  - 新增**可视化流程图模式（`Ctrl/Cmd + 3`）**：支持拖拽节点、拖圆点连线、双击节点改字、双击连线加条件/切虚实线、5 种专业形状切换、竖向（`TD`）/横向（`LR`）一键自动排版与导出 PNG/SVG，并且**底层 100% 双向同步为标准 Markdown ` ```mermaid ` 代码块**（支持同一文档多流程图切换与新增）。
  - 在 **Markdown 预览/阅读模式** 中原生矢量渲染文档内的 ` ```mermaid ` 流程图，并提供「可视化编辑」一键跳转按钮。
  - 新增 **类 Obsidian Markdown 实时排版（Live Preview）**：非当前光标行自动隐藏 `#`/`**`/`*`/`~~`/`` ` `` 语法标记，光标移入该行即显露源码，可一键开关且兼容中文 IME。
  - 新增 **类 MindNode 思维导图单分支专注模式**：选中任意非根节点可一键只专注查看编辑该分支，右上角一键还原全图。
- **覆盖范围**：`tools/paijie-note` 新增 `mermaidFlowchart.ts`、`mermaidFlowchart.test.ts`、`FlowchartView.tsx`、`MermaidPreviewBlock.tsx`，升级 `MarkdownEditor.tsx`、`MindMapView.tsx`、`TitleBar.tsx`、`ActionBar.tsx`、`HelpModal.tsx`、`App.tsx`、配置类型及文档。

### 1.3 关键约束
- 坚持纯标准本地 `.md` 单一数据源，流程图必须存为通用标准 ` ```mermaid ` 代码块，确保文件在 GitHub、Typora、Obsidian、Notion 中无损可读。
- 保持 Windows 与 macOS 双端一致，并遵守每工具仅保留最新 2 个版本 Release 产物的仓库规范。

---

## 2. 最终结论

### 2.1 调研与参考
- **可视化流程图生态**：调研 `@xyflow/react`（React Flow v13）+ `@dagrejs/dagre` 自动排版 + `html-to-image` 导出，以及开源 Mermaid 双向可视化编辑器（Visimer / mermaid-visual-editor）架构；决定采用 **React Flow 交互画布 + 自研零冗余 Mermaid `flowchart` 双向解析/序列化引擎**，避免引入数 MB 的重型 `mermaid` 运行时包，且在预览区用 Dagre + 轻量 SVG 渲染，启动快、离线零依赖、浅深主题自适应。
- **CodeMirror 6 实时排版**：调研 `ViewPlugin` + `syntaxTree(state)` + `Decoration.replace` 方案，确认在跳过 `FencedCode` 且不对当前光标所在行做替换的前提下，能完美兼顾清爽排版与中文拼音 IME 稳定性。

### 2.2 最终方案
- **Mermaid 流程图双向引擎（`mermaidFlowchart.ts`）**：
  - `parseMermaidFlowchart`：支持 `flowchart/graph TD|TB|LR|RL|BT`，支持 5 种形状（`(["起止"])`、`("圆角")`、`["矩形"]`、`{"菱形"}`、`[("数据")]`）与实线/虚线带标签连线（`-->`、`-.->`、`-->|label|`、`-- label -->`）。
  - `serializeMermaidFlowchart`：稳定输出规范缩进、带引号转义的标准 `flowchart TD/LR` 语法。
  - `extractMermaidFlowBlocks` & `upsertMermaidFlowBlock`：精准定位并原位替换文档内对应 ` ```mermaid ` 块，不破坏文档其余正文；无块时自动附加 `## 流程图` 章节。
- **可视化画布（`FlowchartView.tsx`） & 矢量预览（`MermaidPreviewBlock.tsx`）**：
  - 5 种自定义 React Flow 节点形状，支持双击行内改字、选中底部快捷换形状/删除、拖圆点连线、双击连线改条件与虚实线、顶部一键添加与竖向/横向 Dagre 自动排版、导出高清 PNG（2x）与 SVG；
  - Markdown 预览区拦截 `language-mermaid` 代码块，渲染自带「可视化编辑」跳转按钮的矢量 SVG 流程图卡片。
- **Live Preview & 单分支专注**：
  - `MarkdownEditor.tsx` 新增 `livePreviewCompartment` 动态挂载 `createLivePreviewExtension()`，配置持久化于 `settings.livePreview`（默认开）；
  - `MindMapView.tsx` 接入 `mind.focusNode()` 与 `mind.cancelFocus()`，提供右下角「专注分支」与右上角「退出分支专注」入口。

### 2.3 关键决策与取舍
| 决策点 | 最终选择 | 备选方案 | 选择理由与取舍说明 |
| :--- | :--- | :--- | :--- |
| 流程图渲染与编辑方案 | `@xyflow/react` + `@dagrejs/dagre` + 标准 Mermaid 双向引擎 | 仅引入 `mermaid` 做纯文本只读预览 | 真正实现拖拽连线可视化画图，同时保持纯 `.md` + 标准 Mermaid 代码块开放兼容，且无重型 bundle 膨胀 |
| 实时排版实现方式 | CodeMirror 6 原生 `ViewPlugin` 隐藏非当前行语法标记 | 更换为 Milkdown/TipTap 富文本内核 | 既获得类 Obsidian 的干净排版视觉，又 100% 保留 CodeMirror 6 的中文 IME 稳定性与原文件零改写优势 |

---

## 3. 实施效果

### 3.1 核心变更清单
- `tools/paijie-note/src/renderer/src/lib/{mermaidFlowchart.ts,mermaidFlowchart.test.ts}`：新增 Mermaid 流程图双向解析/序列化、多块提取与原位回写引擎及 4 组单元测试。
- `tools/paijie-note/src/renderer/src/components/{FlowchartView.tsx,MermaidPreviewBlock.tsx}`：新增 React Flow 可视化流程图编辑器与 Markdown 预览区矢量 Mermaid 卡片。
- `tools/paijie-note/src/renderer/src/components/{MarkdownEditor.tsx,MindMapView.tsx,TitleBar.tsx,ActionBar.tsx,HelpModal.tsx}` & `App.tsx`：接入 Markdown 实时排版、思维导图单分支专注模式、顶部四模式切换（`Ctrl/Cmd+1/2/3/4`）与命令面板扩展。
- `tools/paijie-note/src/shared/types.ts`、`src/main/store.ts`、`defaultNote.ts`、`package.json`、`README.md`、根目录 `README.md`：同步持久化字段、`v0.4.0` 版本与使用文档。

### 3.2 效果达成情况
| 需求项 | 落地状态 | 实施效果说明 |
| :--- | :--- | :--- |
| 可视化流程图编辑与标准 Mermaid 双向同步 | ✅ 已完成 | 支持 5 种形状、拖拽连线、条件标签/虚实线、竖向/横向自动排版、多块切换与 PNG/SVG 导出 |
| Markdown 预览区原生渲染流程图 | ✅ 已完成 | 自动渲染 ` ```mermaid ` 矢量流程图卡片并支持一键跳入可视化画布编辑 |
| 类 Obsidian Markdown 实时排版 | ✅ 已完成 | 非当前行自动隐藏语法标记，光标移入即时显露源码，可随时在工具条或命令面板开关 |
| 类 MindNode 导图单分支专注模式 | ✅ 已完成 | 选中任意非根节点一键专注该分支，右上角一键还原全图 |

### 3.3 验证记录
- **本地验证（Windows 11 / Node v20.19.5 / pnpm v10.33.0）**：
  - `pnpm --dir tools/paijie-note run typecheck`：主进程与渲染进程 0 错误通过。
  - `pnpm --dir tools/paijie-note test`：Vitest **14/14** 全部通过（`mermaidFlowchart.test.ts` 4/4 + `markdownMindmap.test.ts` 10/10）。
  - `pnpm --dir tools/paijie-note run build`：`electron-vite build` 通过。
  - Windows 本地打包：`electron-builder --win --publish never` 产出 `v0.4.0` 安装版与便携版，并按规范清理本地旧包仅保留 `0.3.0` 与 `0.4.0`。
- **双端验证（Windows / macOS）**：
  - **Windows**：本地编译、14 项单测及 NSIS/Portable 打包全部实测通过。
  - **macOS**：推送标签 `paijie-note-v0.4.0` 后由 GitHub Actions `macos-latest` 自动构建发布 `arm64` / `x64` `.dmg`，并自动执行旧 Release 清理保留最新 2 版。

### 3.4 已知限制与后续计划
- 当前可视化流程图聚焦高频核心 `flowchart TD/LR` 语法（节点形状、有向实/虚线与标签）；复杂 `subgraph` 分组容器与样式类指令将在后续版本按需扩展。
- 后续可继续迭代：文档左侧可折叠大纲目录（Outline）、多文件标签页、自定义全局快捷键与系统原生毛玻璃材质开关。

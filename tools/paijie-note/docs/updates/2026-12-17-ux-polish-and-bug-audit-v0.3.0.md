# 派捷笔记 v0.3.0：全量多轮 Bug 审计修复与竞品级极简优雅体验升级

- **更新日期**：2026-12-17
- **所属范围**：`tools/paijie-note`
- **更新类型**：大版本体验升级 / 全量缺陷修复
- **关联版本 / 状态**：`v0.3.0`（标签 `paijie-note-v0.3.0`，已完成 Windows 本地构建与 10 项单测验证，macOS 双架构交由 GitHub Actions 自动构建）

---

## 1. 本次需求

### 1.1 背景与痛点
随着 `v0.1.0`–`v0.2.3` 快速落地核心能力，需要对整个派捷笔记做一次系统性、多视角的深度审计，彻底清理潜伏在主进程、渲染进程与 Markdown 解析中的隐患，同时对标市面口碑最好的悬浮笔记与思维导图产品（Raycast Notes、Bear、Typora、Obsidian、MindNode、XMind），让软件在“界面更简洁美观、操作更优雅符合人类直觉”上迈上一个台阶。

### 1.2 目标与范围
- **核心目标**：
  - 修复审计发现的全部 P0/P1 数据安全、并发竞态与交互逻辑 Bug（包括原子写盘、主/渲染进程快捷键双触发冲突、外改监听失效与覆盖竞态、关闭/退出可靠落盘、二进制文件拖入防护、`---` 水平线误判 Frontmatter、套娃加粗、双栏高频重建抖动等）。
  - 落地对标优秀竞品的 5 项高价值 UX/UI 升级：
    1. **类 Raycast `Ctrl/Cmd + K` 快捷命令面板**（键盘直达最近文件、视图、透明度预设、主题与导出）。
    2. **极简专注模式（`Ctrl/Cmd + Shift + F`）**（一键隐藏次级工具条与底部状态栏，悬浮小窗更纯净）。
    3. **类 Bear / Notion 选中文字浮动微格式条**（支持加粗/斜体/删除线/行内代码/超链接，且支持二次点击取消格式）。
    4. **优雅内置确认弹窗（`ConfirmDialog`）** 取代原生 `window.confirm`，开启自动保存时切换文件零打断自动先落盘。
    5. **双栏可拖拽分割线** + 导图画布 **一键适配全图（`scaleFit`）** + 顶部栏双击最大化/还原。
- **覆盖范围**：`tools/paijie-note` 主进程、Preload、共享类型、渲染进程核心组件与单元测试，以及工具和仓库根目录文档。

### 1.3 关键约束
- 保持 Windows 与 macOS 双平台一致体验，严格遵循「每工具仅保留最新 2 个版本 Release 包」策略。
- 不引入破坏用户 `.md` 原始格式的改动。

---

## 2. 最终结论

### 2.1 调研与参考
- **Raycast Notes / Obsidian**：借鉴 `⌘K / Ctrl+K` 命令面板与“隐形 Chrome / 专注模式”理念，减少常驻按钮对小浮窗的视觉干扰。
- **Bear / Notion / Typora**：借鉴选中文字时按需浮现的微格式条（Progressive Disclosure），以及再次触发自动取消包裹的自然格式逻辑。
- **MindNode / XMind**：借鉴一键适配全图（Fit View）、防抖保留缩放比例平滑同步与键盘优先流。

### 2.2 最终方案
1. **数据安全与底层 Bug 修复**：
   - `fileService.ts`：写入改为同目录临时文件 + `renameSync` 原子替换；监听改为父目录 `fs.watch` 兼容 VS Code / Typora / Vim 等原子改名保存；读文件前增加 10MB 体积限制、二进制 NULL 字节检测与 UTF-8 BOM 剥离。
   - `main/index.ts` & `preload/index.ts`：统一应用级快捷键仅由渲染进程监听，彻底消除与菜单 accelerator 的双触发（此前按 `Ctrl/Cmd+M`、`Ctrl/Cmd+Shift+T` 会来回切两次）；建立 `app:request-flush` → `app:flush-complete`（800ms 超时兜底）优雅退出刷盘协议；`file:save` 不再重复重建 watcher。
   - `App.tsx`：移除 `setState` updater 内异步副作用；外改监听用 Ref 单次绑定且冲突横幅存在时自动暂停自动保存防覆盖；新建笔记初始即干净无假脏点；`handleSaveAs` 提交导图编辑态并使用最新 Ref；以 O(N) 轻量 `estimateMarkdownNodeCount` 替代每次敲键的全量 AST 解析。
   - `markdownMindmap.ts`：修复文档首行 `---` 水平线误吞正文为 Frontmatter 的边界缺陷。
2. **竞品级极简优雅体验落地**：
   - 新增 `CommandPalette.tsx`、`ConfirmDialog.tsx`；
   - `TitleBar.tsx` 新增命令面板与专注模式按钮、支持双击空白区最大化/还原；
   - `MarkdownEditor.tsx` 升级 `smartToggleWrap`（自动识别已包裹并反选取消）与选中浮动微格式条；
   - `MindMapView.tsx` 外部刷新增加 180ms 防抖并保留当前缩放比例，底部控制条增加 `scaleFit` 一键适配全图；
   - `App.tsx` 双栏模式加入可鼠标拖拽调节（25%–75%）的分割条。

### 2.3 关键决策与取舍
| 决策点 | 最终选择 | 备选方案 | 选择理由与取舍说明 |
| :--- | :--- | :--- | :--- |
| 快捷键归属 | 应用级快捷键统一收口在渲染进程，菜单仅保留点击与 macOS 系统 `Edit`/`Cmd+Q` | 主进程菜单与渲染进程同时注册 | 彻底根治 `Ctrl/Cmd+M`、`Ctrl/Cmd+Shift+T`、`Ctrl/Cmd+O` 双触发冲突，双端行为 100% 一致 |
| 外改监听机制 | 监听文件所在父目录并匹配文件名 | 监听单文件 inode | 兼容 VS Code / Typora 等通过 `tmp -> rename` 保存的编辑器，避免一次保存后 watcher 永久失效 |
| 自动保存下的切文件交互 | 自动静默先落盘再切换（关闭自动保存时弹内置三选一确认框） | 每次都弹 `window.confirm` | 符合 Raycast / Obsidian 的零打断心流体验，同时在手动保存模式下保护未保存数据 |

---

## 3. 实施效果

### 3.1 核心变更清单
- `tools/paijie-note/src/main/{fileService.ts,index.ts,store.ts}`、`src/preload/index.ts`、`src/shared/types.ts`：原子保存、父目录监听、二进制/BOM 防护、快捷键去重、退出前可靠刷盘与 `focusMode` 持久化。
- `tools/paijie-note/src/renderer/src/components/{CommandPalette.tsx,ConfirmDialog.tsx}`：新增快捷命令面板与内置确认弹窗。
- `tools/paijie-note/src/renderer/src/components/{TitleBar.tsx,MarkdownEditor.tsx,MindMapView.tsx,HelpModal.tsx}` & `App.tsx`：专注模式、选中浮动微格式条、智能开关格式、双栏可拖拽宽度、防抖保缩放同步与一键适配全图。
- `tools/paijie-note/src/renderer/src/lib/{markdownMindmap.ts,markdownMindmap.test.ts,defaultNote.ts}`：Frontmatter 误判修复、轻量节点计数与 2 组新增边界单测（共 10 组）。
- `tools/paijie-note/package.json`、`tools/paijie-note/README.md`、根目录 `README.md`：升级至 `v0.3.0` 并同步功能与快捷键说明。

### 3.2 效果达成情况
| 需求项 | 落地状态 | 实施效果说明 |
| :--- | :--- | :--- |
| 全量数据安全与交互 Bug 修复 | ✅ 已完成 | 原子写盘、父目录监听、快捷键去重、外改防覆盖、优雅退出刷盘、Frontmatter 边界修复全部落地 |
| 类 Raycast 命令面板 + 专注模式 | ✅ 已完成 | `Ctrl/Cmd+K` 全局命令/最近文件直达，`Ctrl/Cmd+Shift+F` 一键极简无干扰浮窗 |
| 类 Bear 选中浮动微格式条与智能取消格式 | ✅ 已完成 | 拖选文本自动弹出微格式条，再次点击或快捷键自动取消包裹不再套娃 |
| 导图与双栏流畅度升级 | ✅ 已完成 | 双栏支持鼠标拖动调宽、180ms 防抖保留缩放比例，导图支持一键适配全图 |

### 3.3 验证记录
- **本地验证（Windows 11 / Node v20.19.5 / pnpm v10.33.0）**：
  - `pnpm --dir tools/paijie-note run typecheck`：主进程与渲染进程 0 错误通过。
  - `pnpm --dir tools/paijie-note test`：Vitest **10/10** 全部通过（涵盖双向回显闭环、40 轮随机树压测、水平线 `---` 防误判、轻量节点计数一致性）。
  - `pnpm --dir tools/paijie-note run build`：`electron-vite build` 顺利通过。
  - Windows 本地打包：`electron-builder --win --publish never` 产出 `v0.3.0` 安装版与便携版，并按规范清理本地旧包仅保留 `0.2.3` 与 `0.3.0`。
- **双端验证（Windows / macOS）**：
  - **Windows**：本地编译、10 项单测及 NSIS/Portable 打包全部实测通过。
  - **macOS**：推送标签 `paijie-note-v0.3.0` 后由 GitHub Actions `macos-latest` 自动执行双端构建发布，并自动执行 `prune-github-releases.mjs` 仅保留最新 2 个版本。

### 3.4 已知限制与后续计划
- 下阶段可选迭代方向（供用户按需挑选）：
  1. Markdown 编辑器内 **所见即所得行内渲染（Obsidian Live Preview 风格）** 可选开关；
  2. 多文档标签页或左侧可折叠大纲目录（Outline）；
  3. 自定义全局呼出快捷键设置项与 macOS 原生 `vibrancy` / Windows 11 `acrylic` 毛玻璃可选材质；
  4. 思维导图分支折叠状态持久化与单分支专注模式（Focus Branch）。

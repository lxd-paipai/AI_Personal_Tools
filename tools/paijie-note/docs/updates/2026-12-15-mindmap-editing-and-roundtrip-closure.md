# 派捷笔记 v0.2.3：思维导图直接键入动态编辑与双向回显闭环修复

- **更新日期**：2026-12-15
- **所属范围**：`tools/paijie-note`
- **更新类型**：核心功能模块重构 / 缺陷修复
- **关联版本 / 状态**：`v0.2.3`（标签 `paijie-note-v0.2.3`，覆盖 `v0.2.1`–`v0.2.3` 导图交互与保存回显闭环改造）

---

## 1. 本次需求

### 1.1 背景与痛点
在实机使用思维导图模式时暴露出三类高频痛点：
1. **选中节点不能直接打字编辑**：必须双击或按 `F2` 才能编辑，与 XMind / MindNode 的键盘流直觉差距明显；直接加上编辑后又暴露出旧文字透底重叠、编辑框不随内容动态变宽及子分支连线不跟着让位的问题。
2. **导图拖拽/调整层级后，保存并重新打开时树结构发生变形**：典型场景为将原本是二级标题（`##`）的分支拖入另一分支（如「框架」）且排在已有列表子节点前面，保存后回显时该分支重新跳回主干并吞并了原本同级的列表节点。
3. **保存与撤销闭环存在边角漏洞**：`mind-elixir` 内置 `Ctrl+Z/Y` 撤销重做不触发 `operation` 事件导致 Markdown 不同步；1.4 秒自动保存防抖在快速切窗/关窗或编辑框尚未回车退出时可能漏掉最后一笔修改。

### 1.2 目标与范围
- **核心目标**：
  - 实现对标 XMind 的选中节点**直接打字即覆写编辑**（支持英文与中文拼音 IME），编辑态零旧字重叠、光标精准聚焦末尾，且编辑框、节点与子分支连线随输入实时动态伸缩。
  - 彻底修复 `markdownMindmap.ts` 序列化器的 Markdown 层级不变量缺陷，确保任意拖拽、换父、包裹父节点、重排与增删后的导图树满足严格回显闭环：`markdownToMindData(mindDataToMarkdown(T)) ≅ T`。
  - 补齐 `Ctrl+Z/Y` 同步、切换视图/保存/关窗前提交编辑中节点，以及 500ms 自动保存 + 失焦/关窗前强制落盘。
- **覆盖范围**：`MindMapView.tsx`、`index.css`、`markdownMindmap.ts`、`markdownMindmap.test.ts`、`App.tsx` 与双端版本文档。

### 1.3 关键约束
- 保持纯标准 `.md` 本地文件格式，不引入私有专有文件后缀。
- 严格遵循 Windows/macOS 双端一致行为，并在本地与 GitHub Releases 均只保留最新 2 个版本产物。

---

## 2. 最终结论

### 2.1 调研与参考
- 对标 XMind / MindNode / Google Sheets 在画布选中态下启用中文 IME 的成熟做法，采用定位在选中节点上方的**自动伸缩 `contentEditable` IME 代理**解决 Windows TSF 在非可编辑 `div` 上自动禁用中文输入法的问题。
- 审计 `mind-elixir@4.6.2` 源码，确认了 `map.onkeydown` 无条件 `preventDefault()`、`selectNode` 与 `selectNodes` 事件区分、`#input-box` 未过滤 IME `isComposing`/`keyCode=229`，以及 `undo`/`redo` 不触发 `operation` 事件等底层细节。

### 2.2 最终方案
1. **Markdown ↔ 思维导图严格同构序列化（`markdownMindmap.ts`）**：
   - **不变量一（严格按当前树层级）**：废弃节点元数据中过期的 `headingLevel`，统一按 `父级标题级别 + 1` 输出；列表节点下的所有后代强制输出为缩进列表；隐式无 H1 根节点的顶层标题子节点最低从 `##` 开始，杜绝新增节点输出 `#` 劫持根节点。
   - **不变量二（同级防吞噬约束）**：在同一标题父节点下扫描全部同级节点，定位最后一个列表节点索引 `lastListIndex`；凡排在 `lastListIndex` 之前的同级节点（即便曾是标题）一律降级为缩进列表输出，从语法上杜绝后续同级列表被前序标题吞并。
   - **不变量三（单行结构消毒）**：对标题/列表行内换行做安全消毒，避免多行节点文本在回显时逃逸为正文段落。
2. **导图直接键入与实时动态伸缩（`MindMapView.tsx`、`index.css`）**：
   - 选中节点时隐藏 `contentEditable="plaintext-only"` 代理覆盖在节点坐标上；直接输入英文/中文拼音即刻隐藏原节点 `.text`/`.tags` 与旧底框，展示 100% 不透明聚焦编辑框，并在 `input`/`compositionupdate` 中同步隐藏占位文本与 `mind.linkDiv()` 实现编辑框与连线实时动态变宽/换行。
   - 保留 `Space` / `F2` / 双击作为原文本微调入口，支持 `Esc` 取消还原；拦截编辑框内 IME 组合态的 `Enter`/`Tab` 防误关闭。
3. **全链路保存与撤销闭环（`MindMapView.tsx`、`App.tsx`）**：
   - 包装 `mind.undo` 与 `mind.redo` 使其立即回写 Markdown；
   - 暴露 `commitPendingEdit()` 配合同步 `contentRef` 更新，在点击保存、切换视图、窗口失焦或关闭前先提交仍在编辑中的节点并立即刷盘；
   - 绑定本地文件自动保存缩短至 `500ms`，临时草稿缩短至 `300ms`。

### 2.3 关键决策与取舍
| 决策点 | 最终选择 | 备选方案 | 选择理由与取舍说明 |
| :--- | :--- | :--- | :--- |
| 同级混排标题与列表时的序列化策略 | 排在列表同级之前的节点统一降级为缩进列表 | 强制保留旧的 `heading` 风格 | Markdown 语法无法在 `###` 之后回到 `##` 挂载 `-` 列表，降级为列表是保证 100% 结构不丢失、不变形的唯一标准解法 |
| 导图直接键入代理元素 | 自动伸缩 `contentEditable` `div` | 原生 `<input type="text">` | `<input>` 定宽不随中文拼音输入自动变宽且无法自动换行；`contentEditable` 与 `#input-box` 渲染完全一致 |
| 自动保存防抖与落盘时机 | 500ms 防抖 + 失焦/关闭前同步 flush | 仅靠 1.4s 定时器 | 兼顾磁盘 IO 频率与快速操作后立刻切窗/关窗不丢字 |

---

## 3. 实施效果

### 3.1 核心变更清单
- `tools/paijie-note/src/renderer/src/lib/markdownMindmap.ts`：重构 `mindDataToMarkdown`，落地三条 Markdown 树同构不变量与主题单行消毒。
- `tools/paijie-note/src/renderer/src/lib/markdownMindmap.test.ts`：新增精准复现用例（原 `##` 拖入「框架」且位于列表同级之前）、标题拖入列表、`insertParent` 包裹及 40 轮随机结构变更回显一致性压测（共 8 组单测）。
- `tools/paijie-note/src/renderer/src/components/MindMapView.tsx` 与 `index.css`：落地零重叠直接键入、实时动态伸缩、中文 IME 保护、`undo`/`redo` 同步及 `commitPendingEdit()`。
- `tools/paijie-note/src/renderer/src/App.tsx`：接入 `updateContent` 同步 Ref、500ms 自动保存及失焦/关窗前强制落盘。
- `tools/paijie-note/package.json`、`HelpModal.tsx`、`tools/paijie-note/README.md`、根目录 `README.md`：版本升级至 `v0.2.3` 并同步说明。

### 3.2 效果达成情况
| 需求项 | 落地状态 | 实施效果说明 |
| :--- | :--- | :--- |
| 选中节点直接键入替换且零重叠、光标聚焦末尾 | ✅ 已完成 | 英文与中文拼音均可直接覆盖原内容，原节点旧字与旧框立即隐藏 |
| 编辑框、节点与子分支随输入动态伸缩 | ✅ 已完成 | `input` 与 `compositionupdate` 实时撑开编辑框并触发 `mind.linkDiv()` 平滑重排 |
| 保存与回显结构严格闭环不变形 | ✅ 已完成 | 图二精确复现用例及 40 轮随机拖拽/包裹/重排测试 100% 同构通过 |
| 撤销重做与快速关窗不丢字闭环 | ✅ 已完成 | `Ctrl+Z/Y` 即时回写 Markdown，失焦/关窗/切视图前自动提交并刷盘 |

### 3.3 验证记录
- **本地验证（Windows 11 / Node v20.19.5 / pnpm v10.33.0）**：
  - `pnpm --dir tools/paijie-note run typecheck`：主进程与渲染进程 0 错误通过。
  - `pnpm --dir tools/paijie-note test`：Vitest 8/8 全部通过（含 40 轮随机树结构变形同构压测）。
  - `pnpm --dir tools/paijie-note run build`：`electron-vite build` 通过。
  - Windows 本地打包：`electron-builder --win --publish never` 产出 `v0.2.3` 安装版与便携版，并按规范清理本地旧包仅保留 `0.2.2` 与 `0.2.3`。
- **双端验证（Windows / macOS）**：
  - **Windows**：本地编译、8 项单测及 NSIS/Portable 打包全部实测通过。
  - **macOS**：推送标签 `paijie-note-v0.2.3` 后由 GitHub Actions `macos-latest` 自动执行类型检查、单测与 `arm64`/`x64` `.dmg` 构建发布，并自动执行 `prune-github-releases.mjs` 仅保留最新 2 个版本。

### 3.4 已知限制与后续计划
- 在 Markdown 文本中若某分支因结构闭环自动从 `###` 转为多级 `- ` 列表，语义层级 100% 保留，且后续在 Markdown 模式中依然可自由编辑；
- 后续可根据实际使用补充更多结构化功能（如节点折叠状态持久化、大纲目录侧栏、自定义快捷键等）。

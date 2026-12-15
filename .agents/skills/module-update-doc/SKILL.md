---
name: module-update-doc
description: >-
  Standard workflow for writing and committing a structured update document
  whenever a major module update occurs in the AI_Personal_Tools repository.
  Use this skill whenever adding a new tool or core feature module, refactoring
  core architecture, introducing cross-platform build/release pipelines,
  shipping a major iteration, or establishing/overhauling repository workflows
  and rules.
---

# 大模块更新文档规范（module-update-doc）

本 Skill 用于规范 `AI_Personal_Tools` 仓库在发生**大模块更新**时的更新文档沉淀流程，确保每次重要迭代都有清晰的「需求 → 结论 → 实施效果」记录，并与代码变更一并提交到 GitHub。

## 1. 适用与触发范围

**必须执行本规范的场景（大模块更新）**：
- 新增独立工具，或为现有工具新增核心功能模块（如编辑器内核、思维导图模式、文件读写管理、窗口置顶体系等）。
- 对现有架构、数据格式、核心交互流程或目录结构进行较大重构。
- 新增或重大调整跨平台构建、打包、CI/CD 与 GitHub Releases 发版流程。
- 仓库级核心工程规范、自动化流程或 Skill 体系的新增与大改。

**无需触发的场景**：
- 单个错别字修正、局部注释/格式微调、极小的低风险 bug 小修小补（通过清晰的 Git commit 信息说明即可）。

## 2. 文档存放位置与命名规范

按更新的影响范围确定存放目录：

- **单个工具的大模块更新**：`tools/<tool-name>/docs/updates/YYYY-MM-DD-<module-slug>.md`
- **仓库级大模块更新**（全局基础设施、多工具共享变更、协作规范体系等）：`docs/updates/YYYY-MM-DD-<module-slug>.md`

**命名规则**：
- 日期采用实际完成日期 `YYYY-MM-DD`。
- `<module-slug>` 使用简洁的小写英文与短横线（kebab-case），直观表达本次更新主题，例如 `2026-12-15-top-notes-mindmap-mode.md`、`2026-12-15-macos-windows-ci-release.md`。
- 若同一天同一范围内存在多次大模块更新，可在 slug 后追加语义区分或序号（如 `-v2`）。

## 3. 必须包含的内容结构

编写更新文档时，读取并套用模板 [update-doc-template.md](./resources/update-doc-template.md)，确保完整覆盖以下三大核心部分：

1. **本次需求（需求背景与目标）**
   - 说明为什么做（解决什么痛点或承接什么诉求）。
   - 明确本次需求的具体目标、覆盖范围与明确不做（Out of Scope）的边界。
   - 列出关键约束（如 Windows/macOS 双端兼容、本地优先、文件格式兼容等）。
2. **最终结论（调研、方案与关键决策）**
   - 简述调研参考（结合仓库规范二，列出对标过的成熟产品或开源方案）。
   - 描述最终确定的设计方案、技术选型或流程约定。
   - 记录关键取舍及原因（为什么这样定，放弃了什么替代方案，规避了哪些风险）。
3. **实施效果（落地结果与验证）**
   - 列出核心变更文件/模块与新增能力（必要时注明构建产物或发布入口）。
   - 对照「本次需求」逐项说明达成效果；若有可视化界面变化，可补充交互效果描述或截图说明。
   - **如实记录验证情况**：写明已执行的构建、测试或运行检查结果；若受限于本地系统环境（例如在 Windows 开发，macOS 需通过 CI 验证），必须诚实标注已验证项与待验证项，禁止编造未执行的验证结果。
   - 记录已知限制、遗留问题与后续计划。

## 4. 执行步骤

1. **确认触发条件**：判断本次任务是否属于大模块更新。
2. **读取模板**：查阅 [update-doc-template.md](./resources/update-doc-template.md)。
3. **撰写更新文档**：在对应 `docs/updates/` 路径下创建 `YYYY-MM-DD-<module-slug>.md`，如实填写需求、最终结论与实施效果。
4. **同步关联文档**：检查是否需要同步更新根目录 `README.md`、工具目录 `README.md` 或 `AGENTS.md`，保持文档体系一致。
5. **交叉自检**：
   - 运行 `git status` 与 `git diff --stat`，确认更新文档中提到的文件、功能、结论与实际工作区变更完全一致。
   - 确认文档中无敏感信息、无占位符残留（如未删掉的模板提示语）。
6. **一并提交与推送**：
   - 将更新文档与本次代码/配置改动**一并暂存并提交**（避免把更新文档遗漏在工作区或拖延到很久以后补交）。
   - 编写清晰、语义化的 Git commit 信息（标题指明类型与范围，正文概括需求要点、核心结论及本次更新文档路径），然后推送到 GitHub 远程仓库。

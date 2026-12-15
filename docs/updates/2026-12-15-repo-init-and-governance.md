# 仓库初始化与协作规范体系建设

- **更新日期**：2026-12-15
- **所属范围**：仓库全局
- **更新类型**：规范与工作流
- **关联版本 / 状态**：已完成（仓库初始化首个正式提交）

---

## 1. 本次需求

### 1.1 背景与痛点
`AI_Personal_Tools` 作为全新的个人 AI 效率工具集合仓库，初始化时本地仅包含 `.git` 目录，缺少项目定位说明、首个工具规划实例以及可供 AI Agent 长期遵循的工程协作规范。为避免后续工具开发陷入闭门造车、产物与代码不同步、单平台偏科或大模块改动缺少记录等问题，需要在编码前先建立清晰的项目说明与规范体系。

### 1.2 目标与范围
- **核心目标**：
  - 编写根目录 `README.md`，说明项目定位、仓库规划，并以规划中的首个工具（桌面置顶笔记软件，支持窗口置顶、Markdown / 思维导图双模式及本地文件读写保存，尚未开发）作为示例。
  - 制定根目录 `AGENTS.md`，落地四项核心工程协作规范：
    1. 软件更新后及时同步代码与工具产物至 GitHub（随时可推、无需二次询问，但 commit 信息必须清晰规范）。
    2. 工具设计前必须上网调研市面成熟产品与开源生态最佳实践，拒绝封闭思考。
    3. 持续维护 Windows 与 macOS 双平台可用版本。
    4. 每次大模块更新必须撰写包含「需求、最终结论、实施效果」的更新文档，并与代码一并提交。
  - 将「大模块更新文档」流程沉淀为标准仓库级 Skill 规范。
- **覆盖范围**：根目录文档（`README.md`、`AGENTS.md`）、仓库级 Skill（`.agents/skills/module-update-doc/`）以及本篇初始化更新文档。
- **暂不纳入范围**：首个工具（桌面置顶笔记软件）的调研、技术选型与代码实现。

### 1.3 关键约束
- Skill 文件路径与 Frontmatter 结构需遵循 Antigravity 工作区 Skill 自动发现规范（`.agents/skills/<name>/SKILL.md`），便于版本控制共享与按需加载。
- 文档内容需如实反映当前项目状态（首个工具明确标注为规划中、尚未开始开发）。

---

## 2. 最终结论

### 2.1 调研与参考
- 参考 Antigravity Customization System 官方内置文档（`agy-customizations` 及其 `docs/skills.md`），确认工作区级 Skill 的标准存放路径为 `.agents/skills/<skill_name>/SKILL.md`，并通过 `resources/` 目录分离模板文件实现渐进式加载（Progressive Disclosure）。

### 2.2 最终方案
- **项目总览（`README.md`）**：明确 `AI_Personal_Tools` 的场景驱动、轻量实用、独立管理与 Windows/macOS 双端可用原则，提供工具索引表、桌面置顶笔记软件规划示例及完整目录结构规划。
- **工程协作规范（`AGENTS.md`）**：定义四大核心规范与通用协作约定，明确大体积二进制产物优先走 GitHub Releases、单端开发时优先配合 GitHub Actions 保障双端构建、以及随时可推+清晰语义化提交规则。
- **更新文档 Skill（`.agents/skills/module-update-doc/`）**：
  - `SKILL.md` 定义触发边界（大模块更新 vs 琐碎微调）、分域归档路径（仓库级 `docs/updates/` 与工具级 `tools/<tool-name>/docs/updates/`）、`YYYY-MM-DD-<module-slug>.md` 命名规则及 6 步执行与自检流程。
  - `resources/update-doc-template.md` 提供统一模板，结构化覆盖「本次需求」「最终结论」「实施效果」三大板块。

### 2.3 关键决策与取舍
| 决策点 | 最终选择 | 备选方案 | 选择理由与取舍说明 |
| :--- | :--- | :--- | :--- |
| Skill 存放路径 | `.agents/skills/module-update-doc/` | 仅写在 `AGENTS.md` 内或放本机全局目录 | 放仓库内可随 Git 版本共享，且符合工作区 Skill 标准发现路径，兼顾渐进式加载 |
| 更新文档归档方式 | 仓库级放 `docs/updates/`，工具级放 `tools/<tool-name>/docs/updates/` | 全部堆在根目录单一 `CHANGELOG.md` | 保持各工具独立解耦，同时支持详尽记录「需求-决策-效果」而不污染总览文件 |
| 产物分发策略 | 优先 GitHub Releases 发布双端二进制产物 | 直接把大安装包提交进 Git 仓库 | 避免二进制大文件膨胀 Git 历史，同时便于按 Tag 管理 Windows/macOS 对应版本 |

---

## 3. 实施效果

### 3.1 核心变更清单
- `README.md`：创建仓库总览、工具列表、桌面置顶笔记软件规划示例与目录结构规划。
- `AGENTS.md`：创建仓库级 AI 协作规范，落地 4 项核心规范与通用协作约定。
- `.agents/skills/module-update-doc/SKILL.md`：创建大模块更新文档工作流 Skill 规范。
- `.agents/skills/module-update-doc/resources/update-doc-template.md`：创建标准化更新文档模板。
- `docs/updates/2026-12-15-repo-init-and-governance.md`：按新规范产出首篇仓库初始化更新文档。

### 3.2 效果达成情况
| 需求项 | 落地状态 | 实施效果说明 |
| :--- | :--- | :--- |
| 编写 `README.md` 并以桌面置顶笔记软件为实例 | ✅ 已完成 | 已明确双模式、本地读写与规划中状态 |
| 制定 `AGENTS.md` 四项核心规范 | ✅ 已完成 | 涵盖及时同步与清晰提交、先调研后设计、Win/Mac 双端维护、大模块更新文档 |
| 沉淀更新文档 Skill 规范 | ✅ 已完成 | 遵循 `.agents/skills/` 标准结构，附独立模板与执行核对清单 |
| 首次初始化变更提交并推送至 GitHub | ✅ 已完成 | 与本篇更新文档一并提交推送至 `origin/main` |

### 3.3 验证记录
- **本地验证**：已回读校验全部新建与修改的 Markdown 文件格式、Frontmatter 字段与相对路径引用；通过 `git status` 检查变更文件清单完整无冗余文件。
- **双端验证（Windows / macOS）**：本次仅为纯文档与 Skill 规范变更，无平台相关二进制产物，不涉及双端编译。

### 3.4 已知限制与后续计划
- 当前仓库尚未配置 `.gitignore` 与跨平台构建 CI（将在首个工具正式选型立项时结合具体技术栈同步配置）。
- 下一步可按规范二启动首个工具（桌面置顶笔记软件）的市面产品与开源生态调研，再输出技术方案并立项开发。

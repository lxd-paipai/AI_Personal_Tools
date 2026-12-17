import { describe, expect, it } from 'vitest'
import type { MindElixirData, NodeObj } from 'mind-elixir'
import {
  countMindNodes,
  estimateMarkdownNodeCount,
  markdownToMindData,
  mindDataToMarkdown
} from './markdownMindmap'

interface TreeShape {
  topic: string
  children: TreeShape[]
}

function toShape(node: NodeObj): TreeShape {
  return {
    topic: node.topic.trim(),
    children: (node.children ?? []).map(toShape)
  }
}

describe('markdownMindmap bidirectional converter', () => {
  it('parses headings and nested lists into mindmap tree and serializes cleanly back', () => {
    const md = [
      '# 派捷笔记',
      '',
      '## 核心能力',
      '',
      '- 桌面置顶',
      '  - 一键固定',
      '  - 透明度调节',
      '- 双模式切换',
      '',
      '## 本地文件',
      '',
      '- 打开与保存',
      ''
    ].join('\n')

    const parsed = markdownToMindData(md)
    expect(parsed.mindData.nodeData.topic).toBe('派捷笔记')
    expect(parsed.mindData.nodeData.children).toHaveLength(2)
    expect(parsed.mindData.nodeData.children?.[0].topic).toBe('核心能力')
    expect(parsed.mindData.nodeData.children?.[0].children?.[0].children).toHaveLength(2)
    expect(parsed.nodeCount).toBe(8)
    expect(countMindNodes(parsed.mindData.nodeData)).toBe(8)

    const output = mindDataToMarkdown(parsed.mindData, parsed.metaById)
    expect(output).toBe(md)
  })

  it('preserves YAML frontmatter, paragraphs, and fenced code blocks containing # comments', () => {
    const md = [
      '---',
      'title: 开发备忘',
      '---',
      '',
      '# 项目规划',
      '',
      '这是根节点的说明正文。',
      '',
      '## 脚本示例',
      '',
      '```bash',
      '# 这不是标题，是代码注释',
      '- 这也不是列表',
      'echo "hello"',
      '```',
      ''
    ].join('\n')

    const parsed = markdownToMindData(md)
    expect(parsed.mindData.nodeData.topic).toBe('项目规划')
    expect(parsed.mindData.nodeData.children).toHaveLength(1)
    expect(parsed.mindData.nodeData.children?.[0].topic).toBe('脚本示例')
    expect(parsed.mindData.nodeData.children?.[0].tags).toContain('备注')

    const roundtrip = mindDataToMarkdown(parsed.mindData, parsed.metaById)
    expect(roundtrip).toContain('title: 开发备忘')
    expect(roundtrip).toContain('# 这不是标题，是代码注释')
    expect(roundtrip).toContain('这是根节点的说明正文。')
  })

  it('preserves task list checkboxes across mindmap conversion and edits', () => {
    const md = ['# 今日待办', '', '- [ ] 调研竞品', '- [x] 完成架构设计', ''].join('\n')
    const parsed = markdownToMindData(md)

    const items = parsed.mindData.nodeData.children ?? []
    expect(items[0].topic).toBe('☐ 调研竞品')
    expect(items[1].topic).toBe('☑ 完成架构设计')

    items[0].topic = '☑ 调研竞品（已完成）'
    const result = mindDataToMarkdown(parsed.mindData, parsed.metaById)
    expect(result).toContain('- [x] 调研竞品（已完成）')
    expect(result).toContain('- [x] 完成架构设计')
  })

  it('handles brand-new nodes added in mindmap mode with idiomatic markdown hierarchy', () => {
    const parsed = markdownToMindData('# 产品构想\n')
    parsed.mindData.nodeData.children = [
      {
        id: 'new-1',
        topic: '第一阶段',
        children: [
          {
            id: 'new-2',
            topic: '需求梳理',
            children: [
              {
                id: 'new-3',
                topic: '收集用户痛点',
                children: []
              }
            ]
          }
        ]
      }
    ]

    const md = mindDataToMarkdown(parsed.mindData, parsed.metaById)
    expect(md).toBe(['# 产品构想', '', '## 第一阶段', '', '### 需求梳理', '', '- 收集用户痛点', ''].join('\n'))
  })

  it('handles documents without an explicit H1 without injecting an unwanted H1 unless renamed', () => {
    const md = ['## 灵感速记', '', '- 灵感一', '- 灵感二', ''].join('\n')
    const parsed = markdownToMindData(md, '临时文件')
    expect(parsed.mindData.nodeData.topic).toBe('临时文件')

    const unchanged = mindDataToMarkdown(parsed.mindData, parsed.metaById)
    expect(unchanged).toBe(md)

    // Adding another sibling under implicit root must NOT emit an H1 that hijacks root
    parsed.mindData.nodeData.children!.push({
      id: 'new-branch',
      topic: '第二分支',
      children: [{ id: 'new-leaf', topic: '子项', children: [] }]
    })
    const withNewBranch = mindDataToMarkdown(parsed.mindData, parsed.metaById)
    expect(withNewBranch).not.toMatch(/^# /m)
    const reparsed = markdownToMindData(withNewBranch, '临时文件')
    expect(toShape(reparsed.mindData.nodeData)).toEqual(toShape(parsed.mindData.nodeData))

    // If user explicitly renames root in mindmap, emit H1
    parsed.mindData.nodeData.topic = '正式主题'
    const renamed = mindDataToMarkdown(parsed.mindData, parsed.metaById)
    expect(renamed.startsWith('# 正式主题\n')).toBe(true)
  })

  it('repro: preserves exact hierarchy when a former H2 heading is dragged under another H2 before list siblings', () => {
    // User starts with two H2 sections, then drags "先装脑子里的地图" into "框架" as its FIRST child
    const initialMd = [
      '# 学习路线',
      '',
      '## 先装脑子里的“地图”，不抠细节',
      '',
      '- controller、services、mapper',
      '- 新节点',
      '',
      '## 框架',
      '',
      '- 搭通本机环境+跑绿基线（实操能过）',
      '- 完整跑通R1用户管理5个skill',
      '- 跑通R2知识库与成员',
      ''
    ].join('\n')

    const parsed = markdownToMindData(initialMd)
    const rootChildren = parsed.mindData.nodeData.children!
    const mapBranch = rootChildren.shift()! // formerly H2 (meta.kind === 'heading', headingLevel === 2)
    const frameworkBranch = rootChildren[0] // 框架
    // Drag mapBranch as the FIRST child of 框架 (before the 3 existing list items)
    frameworkBranch.children = [mapBranch, ...(frameworkBranch.children ?? [])]

    const expectedShape = toShape(parsed.mindData.nodeData)
    const serialized = mindDataToMarkdown(parsed.mindData, parsed.metaById)
    const reloaded = markdownToMindData(serialized)

    expect(toShape(reloaded.mindData.nodeData)).toEqual(expectedShape)
    expect(reloaded.mindData.nodeData.children).toHaveLength(1)
    expect(reloaded.mindData.nodeData.children?.[0].topic).toBe('框架')
    expect(reloaded.mindData.nodeData.children?.[0].children?.map((n) => n.topic)).toEqual([
      '先装脑子里的“地图”，不抠细节',
      '搭通本机环境+跑绿基线（实操能过）',
      '完整跑通R1用户管理5个skill',
      '跑通R2知识库与成员'
    ])
    expect(
      reloaded.mindData.nodeData.children?.[0].children?.[0].children?.map((n) => n.topic)
    ).toEqual(['controller、services、mapper', '新节点'])
  })

  it('preserves exact hierarchy when a former heading node is dragged inside a list item or wrapped by insertParent', () => {
    const initialMd = [
      '# 总纲',
      '',
      '## 章节一',
      '',
      '- 子项 A',
      '',
      '## 章节二',
      '',
      '- 列表容器',
      ''
    ].join('\n')

    const parsed = markdownToMindData(initialMd)
    const [sec1, sec2] = parsed.mindData.nodeData.children!
    const listContainer = sec2.children![0]

    // Drag former H2 (sec1) INSIDE a list item (listContainer)
    parsed.mindData.nodeData.children = [sec2]
    listContainer.children = [sec1]

    const shapeAfterDragIntoList = toShape(parsed.mindData.nodeData)
    const md1 = mindDataToMarkdown(parsed.mindData, parsed.metaById)
    const reloaded1 = markdownToMindData(md1)
    expect(toShape(reloaded1.mindData.nodeData)).toEqual(shapeAfterDragIntoList)

    // Simulate insertParent wrapping sec2 (which still has stale headingLevel: 2)
    const wrapped: MindElixirData = {
      nodeData: {
        ...parsed.mindData.nodeData,
        children: [
          {
            id: 'inserted-parent',
            topic: '新父节点',
            children: [sec2]
          }
        ]
      }
    }
    const shapeAfterWrap = toShape(wrapped.nodeData)
    const md2 = mindDataToMarkdown(wrapped, parsed.metaById)
    const reloaded2 = markdownToMindData(md2)
    expect(toShape(reloaded2.mindData.nodeData)).toEqual(shapeAfterWrap)
  })

  it('maintains strict tree isomorphism across 40 arbitrary structural mutations (drag, reorder, wrap, add)', () => {
    // Deterministic PRNG for reproducible fuzz testing
    let seed = 20261215
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 0x100000000
    }

    const baseMd = [
      '# 根节点',
      '',
      '## 分支甲',
      '',
      '### 子标题甲一',
      '',
      '- 叶子一',
      '- 叶子二',
      '',
      '## 分支乙',
      '',
      '- 条目一',
      '  - 嵌套条目',
      '- [ ] 待办条目',
      '',
      '## 分支丙',
      '',
      '- 丙项',
      ''
    ].join('\n')

    const parsed = markdownToMindData(baseMd)
    let idCounter = 1000

    function collectNodesWithParent(
      node: NodeObj,
      parent: NodeObj | null,
      out: Array<{ node: NodeObj; parent: NodeObj | null }>
    ) {
      out.push({ node, parent })
      for (const child of node.children ?? []) {
        collectNodesWithParent(child, node, out)
      }
    }

    function isDescendant(ancestor: NodeObj, target: NodeObj): boolean {
      if (ancestor === target) return true
      return (ancestor.children ?? []).some((c) => isDescendant(c, target))
    }

    for (let step = 0; step < 40; step++) {
      const list: Array<{ node: NodeObj; parent: NodeObj | null }> = []
      collectNodesWithParent(parsed.mindData.nodeData, null, list)
      const nonRoots = list.filter((x) => x.parent !== null)
      const op = step % 4

      if (op === 0 && nonRoots.length >= 2) {
        // Drag a random node into another non-descendant node at a random child index
        const pick = nonRoots[Math.floor(rand() * nonRoots.length)]
        const targets = list.filter((x) => !isDescendant(pick.node, x.node))
        if (targets.length > 0) {
          const target = targets[Math.floor(rand() * targets.length)].node
          const pChildren = pick.parent!.children!
          pChildren.splice(pChildren.indexOf(pick.node), 1)
          target.children = target.children ?? []
          const insertIdx = Math.floor(rand() * (target.children.length + 1))
          target.children.splice(insertIdx, 0, pick.node)
        }
      } else if (op === 1) {
        // Add a brand-new node under a random existing node
        const target = list[Math.floor(rand() * list.length)].node
        target.children = target.children ?? []
        idCounter += 1
        target.children.splice(Math.floor(rand() * (target.children.length + 1)), 0, {
          id: `fuzz-${idCounter}`,
          topic: `新增节点_${idCounter}`,
          children: []
        })
      } else if (op === 2 && nonRoots.length >= 1) {
        // Wrap a random node with an inserted parent
        const pick = nonRoots[Math.floor(rand() * nonRoots.length)]
        const pChildren = pick.parent!.children!
        const idx = pChildren.indexOf(pick.node)
        idCounter += 1
        pChildren[idx] = {
          id: `wrap-${idCounter}`,
          topic: `包裹父节点_${idCounter}`,
          children: [pick.node]
        }
      } else if (op === 3 && nonRoots.length >= 2) {
        // Reverse siblings of a random parent with >= 2 children
        const parents = list.filter((x) => (x.node.children?.length ?? 0) >= 2)
        if (parents.length > 0) {
          const chosen = parents[Math.floor(rand() * parents.length)].node
          chosen.children!.reverse()
        }
      }

      const expected = toShape(parsed.mindData.nodeData)
      const md = mindDataToMarkdown(parsed.mindData, parsed.metaById)
      const reparsed = markdownToMindData(md)
      expect(toShape(reparsed.mindData.nodeData)).toEqual(expected)
    }
  })

  it('does not confuse leading Markdown horizontal rules (---) with YAML frontmatter', () => {
    const md = ['---', '', '# 标题正文', '', '- 要点一', '', '---', '', '- 要点二', ''].join('\n')
    const parsed = markdownToMindData(md)
    expect(parsed.mindData.nodeData.topic).toBe('标题正文')
    expect(parsed.metaById.get(parsed.mindData.nodeData.id)?.frontmatter).toBeUndefined()
    expect(parsed.mindData.nodeData.children?.map((c) => c.topic)).toEqual(['要点一', '要点二'])
  })

  it('estimateMarkdownNodeCount matches full parser nodeCount', () => {
    const samples = [
      '# 根\n\n## A\n- 1\n  - 2\n## B\n- 3\n',
      '---\ntitle: demo\n---\n\n# 根\n- [ ] 任务\n```md\n# 注释\n- 假列表\n```\n',
      '## 无H1分支一\n- 条目\n## 无H1分支二\n'
    ]
    for (const s of samples) {
      expect(estimateMarkdownNodeCount(s)).toBe(markdownToMindData(s).nodeCount)
    }
  })
})

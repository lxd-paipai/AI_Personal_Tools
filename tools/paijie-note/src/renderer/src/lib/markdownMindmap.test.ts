import { describe, expect, it } from 'vitest'
import { countMindNodes, markdownToMindData, mindDataToMarkdown } from './markdownMindmap'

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

    // Simulate user marking first node complete in mindmap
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

    // Without renaming root, serialize keeps original H2 structure
    const unchanged = mindDataToMarkdown(parsed.mindData, parsed.metaById)
    expect(unchanged).toBe(md)

    // If user renames root in mindmap, emit H1
    parsed.mindData.nodeData.topic = '正式主题'
    const renamed = mindDataToMarkdown(parsed.mindData, parsed.metaById)
    expect(renamed.startsWith('# 正式主题\n')).toBe(true)
  })
})

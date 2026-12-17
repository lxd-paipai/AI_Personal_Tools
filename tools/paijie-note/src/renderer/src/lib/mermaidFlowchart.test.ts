import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FLOW_GRAPH,
  extractMermaidFlowBlocks,
  parseMermaidFlowchart,
  serializeMermaidFlowchart,
  upsertMermaidFlowBlock
} from './mermaidFlowchart'

describe('mermaidFlowchart bidirectional engine', () => {
  it('round-trips DEFAULT_FLOW_GRAPH cleanly through Mermaid flowchart syntax', () => {
    const code = serializeMermaidFlowchart(DEFAULT_FLOW_GRAPH)
    expect(code).toContain('flowchart TD')
    expect(code).toContain('N1(["开始"])')
    expect(code).toContain('N3{"条件是否满足？"}')
    expect(code).toContain('N3 -.->|否| N5')

    const parsed = parseMermaidFlowchart(code)
    expect(parsed.direction).toBe('TD')
    expect(parsed.nodes).toEqual(DEFAULT_FLOW_GRAPH.nodes)
    expect(parsed.edges.map(({ source, target, label, dashed }) => ({ source, target, label, dashed }))).toEqual(
      DEFAULT_FLOW_GRAPH.edges.map(({ source, target, label, dashed }) => ({
        source,
        target,
        label,
        dashed
      }))
    )
  })

  it('parses inline Mermaid declarations with mixed shapes and LR direction', () => {
    const code = [
      'graph LR',
      '  A([用户请求]) --> B(鉴权网关)',
      '  B -->|通过| C[(主数据库)]',
      '  B -. 拒绝 .-> D[返回 403]'
    ].join('\n')

    const parsed = parseMermaidFlowchart(code)
    expect(parsed.direction).toBe('LR')
    expect(parsed.nodes).toEqual([
      { id: 'A', label: '用户请求', shape: 'stadium' },
      { id: 'B', label: '鉴权网关', shape: 'rounded' },
      { id: 'C', label: '主数据库', shape: 'database' },
      { id: 'D', label: '返回 403', shape: 'rect' }
    ])
    expect(parsed.edges).toHaveLength(3)
    expect(parsed.edges[1].label).toBe('通过')
    expect(parsed.edges[2].dashed).toBe(true)
    expect(parsed.edges[2].label).toBe('拒绝')
  })

  it('extracts and replaces mermaid blocks in Markdown without disturbing surrounding text', () => {
    const md = [
      '# 系统设计',
      '',
      '前导说明文字。',
      '',
      '## 登录流程',
      '',
      '```mermaid',
      'flowchart TD',
      '  A["开始"] --> B["结束"]',
      '```',
      '',
      '结尾说明文字。',
      ''
    ].join('\n')

    const blocks = extractMermaidFlowBlocks(md)
    expect(blocks).toHaveLength(1)
    expect(blocks[0].title).toBe('登录流程')

    const updatedCode = 'flowchart LR\n  A(["开始"])\n  B(["完成"])\n  A --> B'
    const nextMd = upsertMermaidFlowBlock(md, 0, updatedCode)
    expect(nextMd).toContain('前导说明文字。')
    expect(nextMd).toContain('结尾说明文字。')
    expect(nextMd).toContain('flowchart LR')
    expect(extractMermaidFlowBlocks(nextMd)[0].code).toBe(updatedCode)
  })

  it('appends a new mermaid flowchart section when document has none', () => {
    const md = '# 会议纪要\n\n- 讨论需求\n'
    const code = 'flowchart TD\n  N1(["开始"])\n  N2["结束"]\n  N1 --> N2'
    const nextMd = upsertMermaidFlowBlock(md, null, code)
    expect(nextMd).toContain('# 会议纪要')
    expect(nextMd).toContain('## 流程图')
    expect(extractMermaidFlowBlocks(nextMd)).toHaveLength(1)
  })
})

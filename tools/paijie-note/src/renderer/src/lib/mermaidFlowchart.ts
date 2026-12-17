export type FlowDirection = 'TD' | 'LR'
export type FlowNodeShape = 'rect' | 'rounded' | 'stadium' | 'diamond' | 'database'

export interface FlowNodeModel {
  id: string
  label: string
  shape: FlowNodeShape
}

export interface FlowEdgeModel {
  id: string
  source: string
  target: string
  label?: string
  dashed?: boolean
}

export interface FlowGraphModel {
  direction: FlowDirection
  nodes: FlowNodeModel[]
  edges: FlowEdgeModel[]
}

export interface MermaidBlockSpan {
  index: number
  startLine: number
  endLine: number
  code: string
  title: string
}

export const DEFAULT_FLOW_GRAPH: FlowGraphModel = {
  direction: 'TD',
  nodes: [
    { id: 'N1', label: '开始', shape: 'stadium' },
    { id: 'N2', label: '核心处理步骤', shape: 'rounded' },
    { id: 'N3', label: '条件是否满足？', shape: 'diamond' },
    { id: 'N4', label: '执行成功分支', shape: 'rect' },
    { id: 'N5', label: '异常处理 / 重试', shape: 'rect' },
    { id: 'N6', label: '结束', shape: 'stadium' }
  ],
  edges: [
    { id: 'e-N1-N2-0', source: 'N1', target: 'N2' },
    { id: 'e-N2-N3-1', source: 'N2', target: 'N3' },
    { id: 'e-N3-N4-2', source: 'N3', target: 'N4', label: '是' },
    { id: 'e-N3-N5-3', source: 'N3', target: 'N5', label: '否', dashed: true },
    { id: 'e-N4-N6-4', source: 'N4', target: 'N6' },
    { id: 'e-N5-N2-5', source: 'N5', target: 'N2', dashed: true }
  ]
}

function unquoteLabel(raw: string): string {
  const trimmed = raw.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/<br\s*\/?>/gi, '\n')
  }
  return trimmed.replace(/<br\s*\/?>/gi, '\n')
}

function formatNodeToken(node: FlowNodeModel): string {
  const safeLabel = (node.label || node.id)
    .replace(/\r\n?/g, '\n')
    .replace(/"/g, "'")
    .replace(/\n/g, '<br/>')
  const quoted = `"${safeLabel}"`

  switch (node.shape) {
    case 'stadium':
      return `${node.id}([${quoted}])`
    case 'rounded':
      return `${node.id}(${quoted})`
    case 'diamond':
      return `${node.id}{${quoted}}`
    case 'database':
      return `${node.id}[(${quoted})]`
    case 'rect':
    default:
      return `${node.id}[${quoted}]`
  }
}

/**
 * Parse a single Mermaid node expression such as:
 *   A["开始"], B([开始]), C(步骤), D{判断?}, E[(数据库)], or bare ID `A`
 */
function parseNodeToken(rawToken: string): { id: string; label?: string; shape?: FlowNodeShape } | null {
  const token = rawToken.trim().replace(/;$/, '').trim()
  if (!token) return null

  const idMatch = token.match(/^([A-Za-z0-9_-]+)\s*(.*)$/)
  if (!idMatch) return null
  const id = idMatch[1]
  const rest = idMatch[2].trim()

  if (!rest) {
    return { id }
  }
  if (rest.startsWith('([') && rest.endsWith('])')) {
    return { id, label: unquoteLabel(rest.slice(2, -2)), shape: 'stadium' }
  }
  if (rest.startsWith('[(') && rest.endsWith(')]')) {
    return { id, label: unquoteLabel(rest.slice(2, -2)), shape: 'database' }
  }
  if (rest.startsWith('((') && rest.endsWith('))')) {
    return { id, label: unquoteLabel(rest.slice(2, -2)), shape: 'stadium' }
  }
  if (rest.startsWith('{') && rest.endsWith('}')) {
    return { id, label: unquoteLabel(rest.slice(1, -1)), shape: 'diamond' }
  }
  if (rest.startsWith('(') && rest.endsWith(')')) {
    return { id, label: unquoteLabel(rest.slice(1, -1)), shape: 'rounded' }
  }
  if (rest.startsWith('[') && rest.endsWith(']')) {
    return { id, label: unquoteLabel(rest.slice(1, -1)), shape: 'rect' }
  }
  return { id }
}

/**
 * Parse Mermaid `flowchart` / `graph` syntax into a structured FlowGraphModel.
 */
export function parseMermaidFlowchart(code: string): FlowGraphModel {
  const lines = code.replace(/\r\n?/g, '\n').split('\n')
  let direction: FlowDirection = 'TD'
  const nodeMap = new Map<string, FlowNodeModel>()
  const edges: FlowEdgeModel[] = []

  const upsertNode = (parsed: { id: string; label?: string; shape?: FlowNodeShape }) => {
    const existing = nodeMap.get(parsed.id)
    if (!existing) {
      nodeMap.set(parsed.id, {
        id: parsed.id,
        label: parsed.label ?? parsed.id,
        shape: parsed.shape ?? 'rect'
      })
    } else {
      if (parsed.label !== undefined) existing.label = parsed.label
      if (parsed.shape !== undefined) existing.shape = parsed.shape
    }
  }

  // Edge pattern supporting:
  //   A --> B
  //   A -->|label| B
  //   A -.->|label| B
  //   A -- label --> B
  //   A -. label .-> B
  const edgeRe =
    /^(.+?)\s+(-->|-.->|==>|--\s+([^->]+?)\s+-->|-\.\s+([^->]+?)\s+\.->)\s*(?:\|([^|]*)\|)?\s*(.+?)\s*;?$/

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('%%')) continue
    if (/^(subgraph|end|style|classDef|class|linkStyle|click)\b/i.test(line)) continue

    const headerMatch = line.match(/^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)\b/i)
    if (headerMatch) {
      const dir = headerMatch[1].toUpperCase()
      direction = dir === 'LR' || dir === 'RL' ? 'LR' : 'TD'
      continue
    }

    const eMatch = line.match(edgeRe)
    if (eMatch) {
      const leftToken = parseNodeToken(eMatch[1])
      const rightToken = parseNodeToken(eMatch[6])
      if (leftToken && rightToken) {
        upsertNode(leftToken)
        upsertNode(rightToken)
        const arrowRaw = eMatch[2]
        const dashed = arrowRaw.includes('-.')
        const inlineLabel = eMatch[3] || eMatch[4] || eMatch[5]
        edges.push({
          id: `e-${leftToken.id}-${rightToken.id}-${edges.length}`,
          source: leftToken.id,
          target: rightToken.id,
          label: inlineLabel ? unquoteLabel(inlineLabel) : undefined,
          dashed: dashed || undefined
        })
        continue
      }
    }

    // Standalone node declaration line
    const single = parseNodeToken(line)
    if (single) {
      upsertNode(single)
    }
  }

  return {
    direction,
    nodes: Array.from(nodeMap.values()),
    edges
  }
}

/**
 * Serialize FlowGraphModel into clean, portable standard Mermaid `flowchart` syntax.
 */
export function serializeMermaidFlowchart(graph: FlowGraphModel): string {
  const dir: FlowDirection = graph.direction === 'LR' ? 'LR' : 'TD'
  const lines: string[] = [`flowchart ${dir}`]

  for (const node of graph.nodes) {
    lines.push(`  ${formatNodeToken(node)}`)
  }

  for (const edge of graph.edges) {
    const arrow = edge.dashed ? '-.->' : '-->'
    const cleanLabel = edge.label?.trim().replace(/\|/g, '/').replace(/\n/g, ' ')
    if (cleanLabel) {
      lines.push(`  ${edge.source} ${arrow}|${cleanLabel}| ${edge.target}`)
    } else {
      lines.push(`  ${edge.source} ${arrow} ${edge.target}`)
    }
  }

  return lines.join('\n')
}

/**
 * Find all ```mermaid flowchart/graph fenced blocks inside a Markdown document.
 */
export function extractMermaidFlowBlocks(markdown: string): MermaidBlockSpan[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const blocks: MermaidBlockSpan[] = []
  let inMermaid = false
  let startLine = -1
  let buf: string[] = []
  let lastHeading = ''

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!inMermaid) {
      const hm = line.match(/^#{1,6}\s+(.+?)\s*#*$/)
      if (hm) {
        lastHeading = hm[1].trim()
      }
      if (/^[ \t]*```mermaid\s*$/i.test(line)) {
        inMermaid = true
        startLine = i
        buf = []
      }
    } else if (/^[ \t]*```\s*$/.test(line)) {
      const code = buf.join('\n').trim()
      // Include empty mermaid blocks or flowchart/graph blocks
      if (!code || /^(flowchart|graph)\b/im.test(code)) {
        blocks.push({
          index: blocks.length,
          startLine,
          endLine: i,
          code,
          title: lastHeading || `流程图 #${blocks.length + 1}`
        })
      }
      inMermaid = false
      startLine = -1
      buf = []
    } else {
      buf.push(line)
    }
  }

  return blocks
}

/**
 * Replace an existing mermaid block in Markdown, or append a new ```mermaid block cleanly.
 */
export function upsertMermaidFlowBlock(
  markdown: string,
  blockIndex: number | null,
  newMermaidCode: string
): string {
  const normalized = markdown.replace(/\r\n?/g, '\n')
  const blocks = extractMermaidFlowBlocks(normalized)
  const fenced = ['```mermaid', newMermaidCode.trim(), '```']

  if (blockIndex !== null && blocks[blockIndex]) {
    const target = blocks[blockIndex]
    const lines = normalized.split('\n')
    const nextLines = [
      ...lines.slice(0, target.startLine),
      ...fenced,
      ...lines.slice(target.endLine + 1)
    ]
    return `${nextLines.join('\n').replace(/\n+$/, '')}\n`
  }

  const trimmed = normalized.trimEnd()
  const prefix = trimmed ? `${trimmed}\n\n## 流程图\n\n` : `# 流程图\n\n`
  return `${prefix}${fenced.join('\n')}\n`
}

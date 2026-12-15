import type { MindElixirData, NodeObj } from 'mind-elixir'

export interface NodeMarkdownMeta {
  kind: 'heading' | 'list'
  headingLevel?: number
  listMarker?: string
  checkbox?: 'unchecked' | 'checked'
  body?: string
  implicitRoot?: boolean
  originalRootTopic?: string
  frontmatter?: string
}

export interface ParsedMindDocument {
  mindData: MindElixirData
  metaById: Map<string, NodeMarkdownMeta>
  nodeCount: number
}

interface InternalNode {
  id: string
  topic: string
  meta: NodeMarkdownMeta
  bodyLines: string[]
  children: InternalNode[]
}

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*$/
const LIST_RE = /^([ \t]*)([-*+]|\d+[.)])\s+(.*)$/
const CHECKBOX_RE = /^\[( |x|X)\]\s+(.*)$/
const FENCE_RE = /^[ \t]*(`{3,}|~{3,})/

let seq = 0
function nextId(prefix = 'pj'): string {
  seq += 1
  return `${prefix}-${seq}`
}

function measureIndent(indent: string): number {
  let width = 0
  for (const ch of indent) {
    width += ch === '\t' ? 2 : 1
  }
  return width
}

function cleanBodyLines(lines: string[]): string | undefined {
  let start = 0
  let end = lines.length - 1
  while (start <= end && lines[start].trim() === '') start++
  while (end >= start && lines[end].trim() === '') end--
  if (start > end) return undefined
  return lines.slice(start, end + 1).join('\n')
}

function extractFrontmatter(lines: string[]): { frontmatter?: string; startIndex: number } {
  if (lines.length >= 3 && lines[0].trim() === '---') {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '---') {
        return {
          frontmatter: lines.slice(0, i + 1).join('\n'),
          startIndex: i + 1
        }
      }
    }
  }
  return { startIndex: 0 }
}

function formatTopicWithCheckbox(text: string, checkbox?: 'unchecked' | 'checked'): string {
  if (checkbox === 'checked') return `☑ ${text}`
  if (checkbox === 'unchecked') return `☐ ${text}`
  return text
}

function stripCheckboxPrefix(topic: string): {
  text: string
  checkbox?: 'unchecked' | 'checked'
} {
  const trimmed = topic.trim()
  if (trimmed.startsWith('☑ ')) {
    return { text: trimmed.slice(2).trim(), checkbox: 'checked' }
  }
  if (trimmed.startsWith('☐ ')) {
    return { text: trimmed.slice(2).trim(), checkbox: 'unchecked' }
  }
  const cbMatch = trimmed.match(CHECKBOX_RE)
  if (cbMatch) {
    return {
      text: cbMatch[2].trim(),
      checkbox: cbMatch[1].toLowerCase() === 'x' ? 'checked' : 'unchecked'
    }
  }
  return { text: trimmed }
}

/**
 * Parse a Markdown document into MindElixirData plus per-node lossless metadata.
 */
export function markdownToMindData(
  markdown: string,
  fallbackRootTitle = '派捷笔记'
): ParsedMindDocument {
  seq = 0
  const normalized = markdown.replace(/\r\n?/g, '\n')
  const rawLines = normalized.split('\n')
  const { frontmatter, startIndex } = extractFrontmatter(rawLines)

  // Check whether the document has a single top-level H1 before any other structural node
  let h1Count = 0
  let firstStructuralIsH1 = false
  let seenStructural = false
  let scanFence: { char: string; len: number } | null = null

  for (let i = startIndex; i < rawLines.length; i++) {
    const line = rawLines[i]
    const fenceMatch = line.match(FENCE_RE)
    if (fenceMatch) {
      const marker = fenceMatch[1]
      if (!scanFence) {
        scanFence = { char: marker[0], len: marker.length }
      } else if (marker[0] === scanFence.char && marker.length >= scanFence.len) {
        scanFence = null
      }
      continue
    }
    if (scanFence) continue

    const hMatch = line.match(HEADING_RE)
    if (hMatch) {
      if (!seenStructural) {
        seenStructural = true
        firstStructuralIsH1 = hMatch[1].length === 1
      }
      if (hMatch[1].length === 1) h1Count++
      continue
    }

    if (LIST_RE.test(line)) {
      if (!seenStructural) {
        seenStructural = true
        firstStructuralIsH1 = false
      }
    }
  }

  const useExplicitH1AsRoot = firstStructuralIsH1 && h1Count === 1

  const root: InternalNode = {
    id: nextId('root'),
    topic: fallbackRootTitle || '派捷笔记',
    meta: {
      kind: 'heading',
      headingLevel: 1,
      implicitRoot: !useExplicitH1AsRoot,
      originalRootTopic: fallbackRootTitle || '派捷笔记',
      frontmatter
    },
    bodyLines: [],
    children: []
  }

  // headingStack holds active heading hierarchy (level 0 for virtual root, or level 1 for explicit H1 root)
  const headingStack: Array<{ level: number; node: InternalNode }> = [
    { level: useExplicitH1AsRoot ? 1 : 0, node: root }
  ]
  // listStack holds active nested list items under the current heading
  let listStack: Array<{ indent: number; node: InternalNode }> = []
  let currentNode: InternalNode = root
  let rootInitializedFromH1 = false
  let inFence: { char: string; len: number } | null = null

  for (let i = startIndex; i < rawLines.length; i++) {
    const line = rawLines[i]

    // Track fenced code blocks so `#` or `-` inside code stays in node body
    const fenceMatch = line.match(FENCE_RE)
    if (fenceMatch) {
      const marker = fenceMatch[1]
      if (!inFence) {
        inFence = { char: marker[0], len: marker.length }
      } else if (marker[0] === inFence.char && marker.length >= inFence.len) {
        inFence = null
      }
      currentNode.bodyLines.push(line)
      continue
    }

    if (inFence) {
      currentNode.bodyLines.push(line)
      continue
    }

    // Heading line
    const hMatch = line.match(HEADING_RE)
    if (hMatch) {
      const level = hMatch[1].length
      const title = hMatch[2].trim()

      if (useExplicitH1AsRoot && level === 1 && !rootInitializedFromH1) {
        root.topic = title
        root.meta.implicitRoot = false
        root.meta.headingLevel = 1
        rootInitializedFromH1 = true
        currentNode = root
        listStack = []
        continue
      }

      while (headingStack.length > 1 && headingStack[headingStack.length - 1].level >= level) {
        headingStack.pop()
      }
      const parent = headingStack[headingStack.length - 1].node
      const node: InternalNode = {
        id: nextId('h'),
        topic: title,
        meta: {
          kind: 'heading',
          headingLevel: level
        },
        bodyLines: [],
        children: []
      }
      parent.children.push(node)
      headingStack.push({ level, node })
      listStack = []
      currentNode = node
      continue
    }

    // List item line
    const lMatch = line.match(LIST_RE)
    if (lMatch) {
      const indent = measureIndent(lMatch[1])
      const marker = lMatch[2]
      const rawText = lMatch[3].trim()
      const cbMatch = rawText.match(CHECKBOX_RE)

      let checkbox: 'unchecked' | 'checked' | undefined
      let text = rawText
      if (cbMatch) {
        checkbox = cbMatch[1].toLowerCase() === 'x' ? 'checked' : 'unchecked'
        text = cbMatch[2].trim()
      }

      while (listStack.length > 0 && listStack[listStack.length - 1].indent >= indent) {
        listStack.pop()
      }

      const parent =
        listStack.length > 0
          ? listStack[listStack.length - 1].node
          : headingStack[headingStack.length - 1].node

      const node: InternalNode = {
        id: nextId('li'),
        topic: formatTopicWithCheckbox(text, checkbox),
        meta: {
          kind: 'list',
          listMarker: marker,
          checkbox
        },
        bodyLines: [],
        children: []
      }

      parent.children.push(node)
      listStack.push({ indent, node })
      currentNode = node
      continue
    }

    // Continuation / paragraph / blockquote / blank line
    if (line.trim() === '') {
      if (currentNode.bodyLines.length > 0) {
        currentNode.bodyLines.push('')
      }
    } else {
      // If we are on a list item and see an unindented non-list paragraph after a blank line,
      // attach to the owning heading instead of trapping it inside the last list item.
      const isIndented = /^[ \t]+/.test(line)
      const prevWasBlank =
        currentNode.bodyLines.length > 0 &&
        currentNode.bodyLines[currentNode.bodyLines.length - 1] === ''
      if (currentNode.meta.kind === 'list' && !isIndented && prevWasBlank) {
        const activeHeading = headingStack[headingStack.length - 1].node
        activeHeading.bodyLines.push(line)
        currentNode = activeHeading
        listStack = []
      } else {
        currentNode.bodyLines.push(line)
      }
    }
  }

  const metaById = new Map<string, NodeMarkdownMeta>()
  let nodeCount = 0

  function toNodeObj(internal: InternalNode): NodeObj {
    nodeCount += 1
    const body = cleanBodyLines(internal.bodyLines)
    const meta: NodeMarkdownMeta = {
      ...internal.meta,
      body
    }
    metaById.set(internal.id, meta)

    const obj: NodeObj = {
      id: internal.id,
      topic: internal.topic || '（空节点）',
      children: internal.children.map(toNodeObj)
    }

    if (body) {
      obj.tags = ['备注']
    }

    return obj
  }

  const rootObj = toNodeObj(root)

  return {
    mindData: {
      nodeData: rootObj
    },
    metaById,
    nodeCount
  }
}

/**
 * Serialize MindElixirData back into clean Markdown while preserving
 * heading/list styles, task checkboxes, frontmatter, and node body notes.
 */
export function mindDataToMarkdown(
  mindData: MindElixirData,
  metaById: Map<string, NodeMarkdownMeta> = new Map()
): string {
  const root = mindData.nodeData
  const rootMeta = metaById.get(root.id)
  const output: string[] = []

  if (rootMeta?.frontmatter) {
    output.push(rootMeta.frontmatter)
    output.push('')
  }

  const rootTopic = (root.topic || '').trim() || '未命名笔记'
  const keepImplicit =
    Boolean(rootMeta?.implicitRoot) && rootTopic === (rootMeta?.originalRootTopic ?? rootTopic)

  if (!keepImplicit) {
    output.push(`# ${rootTopic}`)
    if (rootMeta?.body) {
      output.push('')
      output.push(rootMeta.body)
    }
  } else if (rootMeta?.body) {
    output.push(rootMeta.body)
  }

  const children = root.children ?? []

  function renderChildren(
    nodes: NodeObj[],
    parentKind: 'heading' | 'list',
    parentHeadingLevel: number,
    listDepth: number
  ): void {
    // Check if any sibling already uses heading style
    const hasHeadingSibling = nodes.some((n) => metaById.get(n.id)?.kind === 'heading')
    const hasListSibling = nodes.some((n) => metaById.get(n.id)?.kind === 'list')

    for (let idx = 0; idx < nodes.length; idx++) {
      const node = nodes[idx]
      const meta = metaById.get(node.id)
      const parsedTopic = stripCheckboxPrefix(node.topic || '')

      // Determine whether this node should serialize as heading or list item
      let kind: 'heading' | 'list'
      let headingLevel = Math.min(6, parentHeadingLevel + 1)

      if (meta) {
        kind = meta.kind
        if (meta.kind === 'heading' && meta.headingLevel) {
          headingLevel = Math.min(6, Math.max(1, meta.headingLevel))
        }
      } else if (parentKind === 'list') {
        kind = 'list'
      } else if (hasHeadingSibling && !hasListSibling && parentHeadingLevel < 6) {
        kind = 'heading'
      } else if (hasListSibling) {
        kind = 'list'
      } else if (parentHeadingLevel < 3) {
        // Brand-new top-level (##) or second-level (###) branch under a heading
        kind = 'heading'
      } else {
        kind = 'list'
      }

      if (kind === 'heading') {
        if (output.length > 0 && output[output.length - 1] !== '') {
          output.push('')
        }
        output.push(`${'#'.repeat(headingLevel)} ${parsedTopic.text || '新主题'}`)
        if (meta?.body) {
          output.push('')
          output.push(meta.body)
        }
        if (node.children && node.children.length > 0) {
          renderChildren(node.children, 'heading', headingLevel, 0)
        }
      } else {
        // Add a blank line between a heading/body and the start of a top-level list
        if (
          listDepth === 0 &&
          idx === 0 &&
          output.length > 0 &&
          output[output.length - 1] !== '' &&
          !output[output.length - 1].trimStart().startsWith('-')
        ) {
          output.push('')
        }
        const indent = '  '.repeat(listDepth)
        const marker = meta?.listMarker || '-'
        const checkbox = parsedTopic.checkbox
        const checkboxStr =
          checkbox === 'checked' ? '[x] ' : checkbox === 'unchecked' ? '[ ] ' : ''
        output.push(`${indent}${marker} ${checkboxStr}${parsedTopic.text || '新节点'}`)

        if (meta?.body) {
          const bodyIndent = '  '.repeat(listDepth + 1)
          const bodyLines = meta.body.split('\n')
          for (const bLine of bodyLines) {
            output.push(bLine.trim() === '' ? '' : `${bodyIndent}${bLine.trimStart()}`)
          }
        }

        if (node.children && node.children.length > 0) {
          renderChildren(node.children, 'list', parentHeadingLevel, listDepth + 1)
        }
      }
    }
  }

  renderChildren(children, 'heading', keepImplicit ? 0 : 1, 0)

  // Clean up trailing/excessive blank lines and ensure trailing newline
  const joined = output
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return joined ? `${joined}\n` : ''
}

export function countMindNodes(root: NodeObj): number {
  let count = 1
  if (root.children) {
    for (const child of root.children) {
      count += countMindNodes(child)
    }
  }
  return count
}

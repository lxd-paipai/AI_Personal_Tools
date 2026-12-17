import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState
} from 'react'
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import dagre from '@dagrejs/dagre'
import { toPng, toSvg } from 'html-to-image'
import {
  ArrowDown,
  ArrowRight,
  Database,
  Diamond,
  LayoutGrid,
  Pill,
  Plus,
  RectangleHorizontal,
  Square,
  Trash2
} from 'lucide-react'
import type { ThemeMode } from '@shared/types'
import {
  DEFAULT_FLOW_GRAPH,
  extractMermaidFlowBlocks,
  parseMermaidFlowchart,
  serializeMermaidFlowchart,
  upsertMermaidFlowBlock,
  type FlowDirection,
  type FlowGraphModel,
  type FlowNodeShape
} from '@renderer/lib/mermaidFlowchart'

export interface FlowchartViewHandle {
  exportImage: (format: 'png' | 'svg') => Promise<string | null>
  fitView: () => void
}

interface FlowchartViewProps {
  markdown: string
  theme: ThemeMode
  surfaceAlpha: number
  onMarkdownChange: (markdown: string) => void
}

interface CustomFlowNodeData extends Record<string, unknown> {
  label: string
  shape: FlowNodeShape
  direction: FlowDirection
  isDark: boolean
  onRename: (id: string, nextLabel: string) => void
}

type CustomFlowNode = Node<CustomFlowNodeData, 'pjNode'>

function getShapeDimensions(label: string, shape: FlowNodeShape): { width: number; height: number } {
  const longest = Math.max(4, ...label.split('\n').map((l) => l.length))
  const baseW = Math.min(240, Math.max(116, longest * 13 + 36))
  if (shape === 'diamond') {
    const w = Math.min(184, Math.max(124, baseW + 20))
    return { width: w, height: Math.round(w * 0.66) }
  }
  const lines = label.split('\n').length
  return { width: baseW, height: Math.max(46, lines * 20 + 24) }
}

function layoutWithDagre(
  graph: FlowGraphModel,
  isDark: boolean,
  onRename: (id: string, nextLabel: string) => void
): { nodes: CustomFlowNode[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({
    rankdir: graph.direction === 'LR' ? 'LR' : 'TB',
    nodesep: 54,
    ranksep: 68,
    marginx: 32,
    marginy: 32
  })

  const dimMap = new Map<string, { width: number; height: number }>()
  for (const n of graph.nodes) {
    const dim = getShapeDimensions(n.label, n.shape)
    dimMap.set(n.id, dim)
    g.setNode(n.id, dim)
  }
  for (const e of graph.edges) {
    g.setEdge(e.source, e.target)
  }

  dagre.layout(g)

  const nodes: CustomFlowNode[] = graph.nodes.map((n) => {
    const pos = g.node(n.id) || { x: 0, y: 0 }
    const dim = dimMap.get(n.id) || { width: 140, height: 48 }
    return {
      id: n.id,
      type: 'pjNode',
      position: {
        x: Math.round(pos.x - dim.width / 2),
        y: Math.round(pos.y - dim.height / 2)
      },
      data: {
        label: n.label,
        shape: n.shape,
        direction: graph.direction,
        isDark,
        onRename
      }
    }
  })

  const edgeStroke = isDark ? '#94a3b8' : '#64748b'
  const edges: Edge[] = graph.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    label: e.label,
    type: 'smoothstep',
    animated: false,
    style: {
      stroke: edgeStroke,
      strokeWidth: 1.8,
      strokeDasharray: e.dashed ? '6 4' : undefined
    },
    labelStyle: {
      fill: isDark ? '#e2e8f0' : '#334155',
      fontSize: 11.5,
      fontWeight: 500
    },
    labelBgStyle: {
      fill: isDark ? '#1e293b' : '#ffffff',
      fillOpacity: 0.94,
      stroke: isDark ? '#334155' : '#e2e8f0'
    },
    labelBgPadding: [6, 3],
    labelBgBorderRadius: 6,
    markerEnd: {
      type: MarkerType.ArrowClosed,
      color: edgeStroke,
      width: 18,
      height: 18
    },
    data: { dashed: Boolean(e.dashed) }
  }))

  return { nodes, edges }
}

const PaiJieFlowNode: React.FC<NodeProps<CustomFlowNode>> = ({ id, data, selected }) => {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(data.label)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setDraft(data.label)
  }, [data.label])

  useEffect(() => {
    if (editing) {
      requestAnimationFrame(() => {
        inputRef.current?.focus()
        inputRef.current?.select()
      })
    }
  }, [editing])

  const commitEdit = () => {
    setEditing(false)
    const trimmed = draft.trim()
    if (trimmed && trimmed !== data.label) {
      data.onRename(id, trimmed)
    } else {
      setDraft(data.label)
    }
  }

  const isLR = data.direction === 'LR'
  const targetPos = isLR ? Position.Left : Position.Top
  const sourcePos = isLR ? Position.Right : Position.Bottom
  const dim = getShapeDimensions(data.label, data.shape)

  const handleClass =
    '!w-2.5 !h-2.5 !border-2 !border-white dark:!border-slate-900 !bg-blue-500 transition-opacity opacity-50 group-hover:opacity-100'

  if (data.shape === 'diamond') {
    const fill = data.isDark ? '#451a03' : '#fffbeb'
    const stroke = selected ? '#2563eb' : '#f59e0b'
    return (
      <div
        onDoubleClick={() => setEditing(true)}
        style={{ width: dim.width, height: dim.height }}
        className="group relative flex items-center justify-center select-none"
      >
        <svg
          width={dim.width}
          height={dim.height}
          viewBox={`0 0 ${dim.width} ${dim.height}`}
          className="absolute inset-0 pointer-events-none drop-shadow-sm"
        >
          <polygon
            points={`${dim.width / 2},2 ${dim.width - 2},${dim.height / 2} ${dim.width / 2},${dim.height - 2} 2,${dim.height / 2}`}
            fill={fill}
            stroke={stroke}
            strokeWidth={selected ? 2.4 : 1.8}
          />
        </svg>
        <Handle type="target" position={targetPos} className={handleClass} />
        <div className="relative z-10 px-4 text-center text-xs font-medium text-slate-800 dark:text-amber-100 leading-snug">
          {editing ? (
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') commitEdit()
                if (e.key === 'Escape') {
                  setDraft(data.label)
                  setEditing(false)
                }
              }}
              className="w-24 rounded bg-white/95 px-1.5 py-0.5 text-center text-xs text-slate-900 outline-none ring-2 ring-blue-500 select-text"
            />
          ) : (
            <span>{data.label}</span>
          )}
        </div>
        <Handle type="source" position={sourcePos} className={handleClass} />
      </div>
    )
  }

  const shapeClasses =
    data.shape === 'stadium'
      ? 'rounded-full bg-blue-600 text-white border-blue-700 font-semibold'
      : data.shape === 'database'
        ? 'rounded-2xl bg-emerald-50 text-emerald-950 border-emerald-500 dark:bg-emerald-950/90 dark:text-emerald-100 dark:border-emerald-500'
        : data.shape === 'rounded'
          ? 'rounded-xl bg-white text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600'
          : 'rounded-md bg-white text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600'

  return (
    <div
      onDoubleClick={() => setEditing(true)}
      style={{ minWidth: dim.width, minHeight: dim.height }}
      className={`group relative flex items-center justify-center border-2 px-4 py-2 text-xs shadow-sm transition-shadow select-none ${shapeClasses} ${
        selected ? 'ring-2 ring-blue-500/70 ring-offset-1 dark:ring-sky-400/70' : ''
      }`}
    >
      <Handle type="target" position={targetPos} className={handleClass} />
      {editing ? (
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') commitEdit()
            if (e.key === 'Escape') {
              setDraft(data.label)
              setEditing(false)
            }
          }}
          className="w-full min-w-[80px] rounded bg-white px-1.5 py-0.5 text-center text-xs text-slate-900 outline-none ring-2 ring-blue-500 select-text"
        />
      ) : (
        <span className="text-center leading-snug whitespace-pre-wrap">{data.label}</span>
      )}
      <Handle type="source" position={sourcePos} className={handleClass} />
    </div>
  )
}

const nodeTypes = { pjNode: PaiJieFlowNode }

const FlowchartInner = forwardRef<FlowchartViewHandle, FlowchartViewProps>(
  ({ markdown, theme, surfaceAlpha, onMarkdownChange }, ref) => {
    const isDark = theme === 'dark'
    const reactFlow = useReactFlow()
    const canvasRef = useRef<HTMLDivElement>(null)
    const lastEmittedMdRef = useRef<string | null>(null)

    const blocks = useMemo(() => extractMermaidFlowBlocks(markdown), [markdown])
    const [activeBlockIdx, setActiveBlockIdx] = useState<number>(0)
    const effectiveBlockIdx = blocks.length > 0 ? Math.min(activeBlockIdx, blocks.length - 1) : null
    const activeBlock = effectiveBlockIdx !== null ? blocks[effectiveBlockIdx] : null

    const [direction, setDirection] = useState<FlowDirection>('TD')
    const [nodes, setNodes, onNodesChange] = useNodesState<CustomFlowNode>([])
    const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
    const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
    const [editingEdge, setEditingEdge] = useState<{
      id: string
      label: string
      dashed: boolean
    } | null>(null)

    const nodesRef = useRef(nodes)
    nodesRef.current = nodes
    const edgesRef = useRef(edges)
    edgesRef.current = edges
    const directionRef = useRef(direction)
    directionRef.current = direction
    const markdownRef = useRef(markdown)
    markdownRef.current = markdown
    const effectiveBlockIdxRef = useRef(effectiveBlockIdx)
    effectiveBlockIdxRef.current = effectiveBlockIdx

    const syncGraphToMarkdown = useCallback(
      (nextNodes: CustomFlowNode[], nextEdges: Edge[], nextDir: FlowDirection) => {
        const model: FlowGraphModel = {
          direction: nextDir,
          nodes: nextNodes.map((n) => ({
            id: n.id,
            label: n.data.label,
            shape: n.data.shape
          })),
          edges: nextEdges.map((e) => ({
            id: e.id,
            source: e.source,
            target: e.target,
            label: typeof e.label === 'string' && e.label.trim() ? e.label.trim() : undefined,
            dashed: Boolean((e.data as { dashed?: boolean } | undefined)?.dashed)
          }))
        }
        const mermaidCode = serializeMermaidFlowchart(model)
        const nextMd = upsertMermaidFlowBlock(
          markdownRef.current,
          effectiveBlockIdxRef.current,
          mermaidCode
        )
        lastEmittedMdRef.current = nextMd
        onMarkdownChange(nextMd)
      },
      [onMarkdownChange]
    )

    const handleRenameNode = useCallback(
      (id: string, nextLabel: string) => {
        const nextNodes = nodesRef.current.map((n) =>
          n.id === id ? { ...n, data: { ...n.data, label: nextLabel } } : n
        )
        setNodes(nextNodes)
        syncGraphToMarkdown(nextNodes, edgesRef.current, directionRef.current)
      },
      [setNodes, syncGraphToMarkdown]
    )

    // Hydrate React Flow from active Mermaid block (or default starter graph if doc has none)
    useEffect(() => {
      if (lastEmittedMdRef.current !== null && markdown === lastEmittedMdRef.current) {
        return
      }
      lastEmittedMdRef.current = null
      const parsed =
        activeBlock && activeBlock.code
          ? parseMermaidFlowchart(activeBlock.code)
          : DEFAULT_FLOW_GRAPH
      const usable = parsed.nodes.length > 0 ? parsed : DEFAULT_FLOW_GRAPH
      setDirection(usable.direction)
      const laid = layoutWithDagre(usable, isDark, handleRenameNode)
      setNodes(laid.nodes)
      setEdges(laid.edges)
      setSelectedNodeId(null)
      setEditingEdge(null)
      requestAnimationFrame(() => {
        reactFlow.fitView({ padding: 0.22, duration: 200 })
      })
    }, [markdown, activeBlock, isDark, handleRenameNode, setNodes, setEdges, reactFlow])

    // Keep theme & rename callback fresh inside existing nodes/edges without losing positions
    useEffect(() => {
      setNodes((curr) =>
        curr.map((n) => ({
          ...n,
          data: { ...n.data, isDark, direction, onRename: handleRenameNode }
        }))
      )
      const edgeStroke = isDark ? '#94a3b8' : '#64748b'
      setEdges((curr) =>
        curr.map((e) => ({
          ...e,
          style: {
            ...e.style,
            stroke: edgeStroke
          },
          labelStyle: {
            fill: isDark ? '#e2e8f0' : '#334155',
            fontSize: 11.5,
            fontWeight: 500
          },
          labelBgStyle: {
            fill: isDark ? '#1e293b' : '#ffffff',
            fillOpacity: 0.94,
            stroke: isDark ? '#334155' : '#e2e8f0'
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: edgeStroke,
            width: 18,
            height: 18
          }
        }))
      )
    }, [isDark, direction, handleRenameNode, setNodes, setEdges])

    useImperativeHandle(ref, () => ({
      fitView: () => {
        reactFlow.fitView({ padding: 0.2, duration: 220 })
      },
      exportImage: async (format) => {
        const viewport = canvasRef.current?.querySelector('.react-flow__viewport') as HTMLElement | null
        if (!viewport) return null
        try {
          const bg = isDark ? '#0f172a' : '#f8fafc'
          if (format === 'svg') {
            const dataUrl = await toSvg(viewport, { backgroundColor: bg, cacheBust: true })
            const encoded = dataUrl.replace(/^data:image\/svg\+xml;charset=utf-8,/, '')
            return decodeURIComponent(encoded)
          }
          return await toPng(viewport, { backgroundColor: bg, pixelRatio: 2, cacheBust: true })
        } catch {
          return null
        }
      }
    }))

    const handleConnect = useCallback(
      (connection: Connection) => {
        if (!connection.source || !connection.target) return
        const edgeStroke = isDark ? '#94a3b8' : '#64748b'
        const newEdge: Edge = {
          id: `e-${connection.source}-${connection.target}-${Date.now()}`,
          source: connection.source,
          target: connection.target,
          type: 'smoothstep',
          style: { stroke: edgeStroke, strokeWidth: 1.8 },
          markerEnd: { type: MarkerType.ArrowClosed, color: edgeStroke, width: 18, height: 18 },
          data: { dashed: false }
        }
        const nextEdges = addEdge(newEdge, edgesRef.current)
        setEdges(nextEdges)
        syncGraphToMarkdown(nodesRef.current, nextEdges, directionRef.current)
      },
      [isDark, setEdges, syncGraphToMarkdown]
    )

    const handleAddNode = (shape: FlowNodeShape) => {
      const existingIds = new Set(nodesRef.current.map((n) => n.id))
      let num = nodesRef.current.length + 1
      while (existingIds.has(`N${num}`)) num += 1
      const id = `N${num}`

      const defaultLabel =
        shape === 'stadium'
          ? '开始 / 结束'
          : shape === 'diamond'
            ? '条件判断？'
            : shape === 'database'
              ? '数据存储'
              : `步骤 ${num}`

      const anchor = nodesRef.current.find((n) => n.id === selectedNodeId) ?? nodesRef.current[nodesRef.current.length - 1]
      const newPos = anchor
        ? directionRef.current === 'LR'
          ? { x: anchor.position.x + 210, y: anchor.position.y }
          : { x: anchor.position.x, y: anchor.position.y + 110 }
        : { x: 180, y: 120 }

      const newNode: CustomFlowNode = {
        id,
        type: 'pjNode',
        position: newPos,
        data: {
          label: defaultLabel,
          shape,
          direction: directionRef.current,
          isDark,
          onRename: handleRenameNode
        }
      }

      const nextNodes = [...nodesRef.current, newNode]
      let nextEdges = edgesRef.current
      if (anchor) {
        const edgeStroke = isDark ? '#94a3b8' : '#64748b'
        nextEdges = [
          ...nextEdges,
          {
            id: `e-${anchor.id}-${id}-${Date.now()}`,
            source: anchor.id,
            target: id,
            type: 'smoothstep',
            style: { stroke: edgeStroke, strokeWidth: 1.8 },
            markerEnd: { type: MarkerType.ArrowClosed, color: edgeStroke, width: 18, height: 18 },
            data: { dashed: false }
          }
        ]
      }
      setNodes(nextNodes)
      setEdges(nextEdges)
      setSelectedNodeId(id)
      syncGraphToMarkdown(nextNodes, nextEdges, directionRef.current)
    }

    const handleAutoLayout = (nextDir: FlowDirection) => {
      setDirection(nextDir)
      const model: FlowGraphModel = {
        direction: nextDir,
        nodes: nodesRef.current.map((n) => ({
          id: n.id,
          label: n.data.label,
          shape: n.data.shape
        })),
        edges: edgesRef.current.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          label: typeof e.label === 'string' ? e.label : undefined,
          dashed: Boolean((e.data as { dashed?: boolean } | undefined)?.dashed)
        }))
      }
      const laid = layoutWithDagre(model, isDark, handleRenameNode)
      setNodes(laid.nodes)
      setEdges(laid.edges)
      syncGraphToMarkdown(laid.nodes, laid.edges, nextDir)
      requestAnimationFrame(() => {
        reactFlow.fitView({ padding: 0.22, duration: 220 })
      })
    }

    const handleChangeSelectedShape = (shape: FlowNodeShape) => {
      if (!selectedNodeId) return
      const nextNodes = nodesRef.current.map((n) =>
        n.id === selectedNodeId ? { ...n, data: { ...n.data, shape } } : n
      )
      setNodes(nextNodes)
      syncGraphToMarkdown(nextNodes, edgesRef.current, directionRef.current)
    }

    const handleDeleteSelected = () => {
      if (!selectedNodeId) return
      const nextNodes = nodesRef.current.filter((n) => n.id !== selectedNodeId)
      const nextEdges = edgesRef.current.filter(
        (e) => e.source !== selectedNodeId && e.target !== selectedNodeId
      )
      setNodes(nextNodes)
      setEdges(nextEdges)
      setSelectedNodeId(null)
      syncGraphToMarkdown(nextNodes, nextEdges, directionRef.current)
    }

    const handleSaveEdgeEdit = () => {
      if (!editingEdge) return
      const nextEdges = edgesRef.current.map((e) =>
        e.id === editingEdge.id
          ? {
              ...e,
              label: editingEdge.label.trim() || undefined,
              style: {
                ...e.style,
                strokeDasharray: editingEdge.dashed ? '6 4' : undefined
              },
              data: { dashed: editingEdge.dashed }
            }
          : e
      )
      setEdges(nextEdges)
      setEditingEdge(null)
      syncGraphToMarkdown(nodesRef.current, nextEdges, directionRef.current)
    }

    const handleDeleteEdge = (edgeId: string) => {
      const nextEdges = edgesRef.current.filter((e) => e.id !== edgeId)
      setEdges(nextEdges)
      setEditingEdge(null)
      syncGraphToMarkdown(nodesRef.current, nextEdges, directionRef.current)
    }

    const handleInsertNewFlowBlock = () => {
      const code = serializeMermaidFlowchart(DEFAULT_FLOW_GRAPH)
      const nextMd = upsertMermaidFlowBlock(markdownRef.current, null, code)
      onMarkdownChange(nextMd)
      setActiveBlockIdx(blocks.length)
    }

    const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null
    const canvasBg = isDark
      ? `rgba(15, 23, 42, ${surfaceAlpha})`
      : `rgba(248, 250, 252, ${surfaceAlpha})`

    return (
      <div
        ref={canvasRef}
        className="pj-surface-transition relative h-full w-full overflow-hidden"
        style={{ backgroundColor: canvasBg }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={handleConnect}
          onNodesDelete={(deleted) => {
            const removed = new Set(deleted.map((d) => d.id))
            const nextNodes = nodesRef.current.filter((n) => !removed.has(n.id))
            const nextEdges = edgesRef.current.filter(
              (e) => !removed.has(e.source) && !removed.has(e.target)
            )
            setSelectedNodeId(null)
            syncGraphToMarkdown(nextNodes, nextEdges, directionRef.current)
          }}
          onEdgesDelete={(deleted) => {
            const removed = new Set(deleted.map((d) => d.id))
            const nextEdges = edgesRef.current.filter((e) => !removed.has(e.id))
            syncGraphToMarkdown(nodesRef.current, nextEdges, directionRef.current)
          }}
          onNodeClick={(_e, node) => {
            setSelectedNodeId(node.id)
            setEditingEdge(null)
          }}
          onEdgeDoubleClick={(_e, edge) => {
            setSelectedNodeId(null)
            setEditingEdge({
              id: edge.id,
              label: typeof edge.label === 'string' ? edge.label : '',
              dashed: Boolean((edge.data as { dashed?: boolean } | undefined)?.dashed)
            })
          }}
          onPaneClick={() => {
            setSelectedNodeId(null)
            setEditingEdge(null)
          }}
          fitView
          deleteKeyCode={['Delete', 'Backspace']}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={18}
            size={1}
            color={isDark ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.35)'}
          />
          <Controls
            showInteractive={false}
            className="!shadow-sm !border !border-slate-200 dark:!border-slate-700 !rounded-lg overflow-hidden"
          />
        </ReactFlow>

        {/* Top-left floating creation & auto-layout pill */}
        <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/95 px-2 py-1.5 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-800/95">
          <button
            type="button"
            onClick={() => handleAddNode('rounded')}
            title="新增步骤节点（自动连接当前选中节点）"
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/70 dark:text-sky-300 dark:hover:bg-blue-900/70 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>步骤</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddNode('diamond')}
            title="新增条件判断菱形节点"
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/60 transition-colors"
          >
            <Diamond className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">判断</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddNode('stadium')}
            title="新增开始/结束节点"
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            <Pill className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">起止</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddNode('database')}
            title="新增数据/存储节点"
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/60 transition-colors"
          >
            <Database className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">数据</span>
          </button>

          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

          <button
            type="button"
            onClick={() => handleAutoLayout('TD')}
            title="竖向自动排版 (flowchart TD)"
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs transition-colors ${
              direction === 'TD'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            <ArrowDown className="w-3 h-3" />
            <span>竖向</span>
          </button>
          <button
            type="button"
            onClick={() => handleAutoLayout('LR')}
            title="横向自动排版 (flowchart LR)"
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs transition-colors ${
              direction === 'LR'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            <ArrowRight className="w-3 h-3" />
            <span>横向</span>
          </button>
          <button
            type="button"
            onClick={() => handleAutoLayout(direction)}
            title="一键重新整齐排版"
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Top-right Mermaid block switcher / insert hint */}
        <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
          {blocks.length === 0 ? (
            <button
              type="button"
              onClick={handleInsertNewFlowBlock}
              className="rounded-xl border border-blue-200 bg-blue-50/95 px-2.5 py-1.5 text-xs font-medium text-blue-700 shadow-sm hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/90 dark:text-sky-300 transition-colors"
              title="将当前示例流程图写入笔记的 ```mermaid 代码块中"
            >
              写入当前笔记 (.md)
            </button>
          ) : (
            <div className="flex items-center gap-1 rounded-xl border border-slate-200/90 bg-white/95 px-2 py-1 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-800/95">
              {blocks.length > 1 && (
                <select
                  value={effectiveBlockIdx ?? 0}
                  onChange={(e) => setActiveBlockIdx(Number(e.target.value))}
                  className="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 outline-none cursor-pointer pr-1"
                >
                  {blocks.map((b) => (
                    <option key={b.index} value={b.index} className="dark:bg-slate-800">
                      {b.title} (#{b.index + 1})
                    </option>
                  ))}
                </select>
              )}
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 px-1">
                已同步 Mermaid
              </span>
              <button
                type="button"
                onClick={handleInsertNewFlowBlock}
                title="在笔记末尾再插入一张新流程图"
                className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Selected Node quick shape & delete toolbar */}
        {selectedNode && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 px-2 py-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-800/95">
            <span className="text-[11px] text-slate-400 px-1">形状</span>
            {(
              [
                { id: 'stadium', label: '起止', icon: <Pill className="w-3.5 h-3.5" /> },
                { id: 'rounded', label: '圆角', icon: <RectangleHorizontal className="w-3.5 h-3.5" /> },
                { id: 'rect', label: '矩形', icon: <Square className="w-3.5 h-3.5" /> },
                { id: 'diamond', label: '判断', icon: <Diamond className="w-3.5 h-3.5" /> },
                { id: 'database', label: '数据', icon: <Database className="w-3.5 h-3.5" /> }
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleChangeSelectedShape(item.id)}
                title={item.label}
                className={`p-1.5 rounded-lg transition-colors ${
                  selectedNode.data.shape === item.id
                    ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/70 dark:text-sky-300'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {item.icon}
              </button>
            ))}
            <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
            <button
              type="button"
              onClick={handleDeleteSelected}
              title="删除该节点 (Delete)"
              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Double-click Edge label editor popover */}
        {editingEdge && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-xl dark:border-slate-700 dark:bg-slate-800">
            <input
              type="text"
              value={editingEdge.label}
              onChange={(e) => setEditingEdge({ ...editingEdge, label: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveEdgeEdit()
                if (e.key === 'Escape') setEditingEdge(null)
              }}
              placeholder="连线文字（如：是 / 否）"
              autoFocus
              className="w-40 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 select-text"
            />
            <button
              type="button"
              onClick={() => setEditingEdge({ ...editingEdge, dashed: !editingEdge.dashed })}
              className={`px-2 py-1 rounded-lg text-xs border transition-colors ${
                editingEdge.dashed
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-sky-300'
                  : 'border-slate-200 text-slate-500 dark:border-slate-600 dark:text-slate-300'
              }`}
            >
              {editingEdge.dashed ? '虚线' : '实线'}
            </button>
            <button
              type="button"
              onClick={handleSaveEdgeEdit}
              className="px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700"
            >
              确定
            </button>
            <button
              type="button"
              onClick={() => handleDeleteEdge(editingEdge.id)}
              title="删除连线"
              className="p-1 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Subtle bottom-right interaction hint when nothing is selected */}
        {!selectedNode && !editingEdge && (
          <div className="pointer-events-none absolute bottom-3 right-3 z-10 hidden md:flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/90 px-3 py-1 text-[11px] text-slate-500 dark:border-slate-700/80 dark:bg-slate-800/90 dark:text-slate-400">
            <span>双击节点改字</span>
            <span>·</span>
            <span>拖圆点连线</span>
            <span>·</span>
            <span>双击连线加条件</span>
            <span>·</span>
            <span>Del 删除</span>
          </div>
        )}
      </div>
    )
  }
)

FlowchartInner.displayName = 'FlowchartInner'

export const FlowchartView = forwardRef<FlowchartViewHandle, FlowchartViewProps>((props, ref) => (
  <ReactFlowProvider>
    <FlowchartInner {...props} ref={ref} />
  </ReactFlowProvider>
))

FlowchartView.displayName = 'FlowchartView'

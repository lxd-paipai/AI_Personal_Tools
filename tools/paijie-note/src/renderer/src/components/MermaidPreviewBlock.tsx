import React, { useMemo } from 'react'
import dagre from '@dagrejs/dagre'
import { Workflow } from 'lucide-react'
import type { ThemeMode } from '@shared/types'
import { parseMermaidFlowchart, type FlowNodeShape } from '@renderer/lib/mermaidFlowchart'

interface MermaidPreviewBlockProps {
  code: string
  theme: ThemeMode
  onOpenVisualEditor?: () => void
}

function getNodeBoxSize(label: string, shape: FlowNodeShape): { width: number; height: number } {
  const longest = Math.max(4, ...label.split('\n').map((l) => l.length))
  const baseW = Math.min(220, Math.max(96, longest * 13 + 32))
  if (shape === 'diamond') {
    const w = Math.min(180, Math.max(112, baseW + 18))
    return { width: w, height: Math.round(w * 0.62) }
  }
  const lines = label.split('\n').length
  return { width: baseW, height: Math.max(42, lines * 20 + 22) }
}

export const MermaidPreviewBlock: React.FC<MermaidPreviewBlockProps> = ({
  code,
  theme,
  onOpenVisualEditor
}) => {
  const isDark = theme === 'dark'

  const layout = useMemo(() => {
    const graph = parseMermaidFlowchart(code)
    if (graph.nodes.length === 0) return null

    const g = new dagre.graphlib.Graph()
    g.setDefaultEdgeLabel(() => ({}))
    g.setGraph({
      rankdir: graph.direction === 'LR' ? 'LR' : 'TB',
      nodesep: 38,
      ranksep: 48,
      marginx: 24,
      marginy: 24
    })

    const sizeMap = new Map<string, { width: number; height: number }>()
    for (const n of graph.nodes) {
      const sz = getNodeBoxSize(n.label, n.shape)
      sizeMap.set(n.id, sz)
      g.setNode(n.id, sz)
    }
    for (const e of graph.edges) {
      g.setEdge(e.source, e.target)
    }

    dagre.layout(g)

    const positionedNodes = graph.nodes.map((n) => {
      const pos = g.node(n.id)
      const sz = sizeMap.get(n.id)!
      return {
        ...n,
        x: pos.x,
        y: pos.y,
        width: sz.width,
        height: sz.height
      }
    })

    const positionedEdges = graph.edges.map((e) => {
      const edgeLayout = g.edge(e.source, e.target)
      const points: Array<{ x: number; y: number }> = edgeLayout?.points ?? []
      return { ...e, points }
    })

    const graphMeta = g.graph()
    const totalW = Math.max(260, Math.ceil((graphMeta.width || 300) + 24))
    const totalH = Math.max(120, Math.ceil((graphMeta.height || 160) + 24))

    return { positionedNodes, positionedEdges, totalW, totalH }
  }, [code])

  if (!layout) {
    return (
      <pre className="rounded-lg bg-slate-100 p-3 text-xs font-mono dark:bg-slate-800">
        <code>{code}</code>
      </pre>
    )
  }

  const markerId = `pj-arrow-${isDark ? 'dark' : 'light'}`
  const strokeColor = isDark ? '#94a3b8' : '#64748b'
  const textColor = isDark ? '#f1f5f9' : '#0f172a'

  return (
    <div className="my-3 rounded-xl border border-slate-200/90 bg-slate-50/90 overflow-hidden dark:border-slate-700/80 dark:bg-slate-900/80">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-200/70 bg-white/80 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-400">
        <span className="flex items-center gap-1.5 font-medium">
          <Workflow className="w-3.5 h-3.5 text-blue-500" />
          <span>Mermaid 流程图</span>
        </span>
        {onOpenVisualEditor && (
          <button
            type="button"
            onClick={onOpenVisualEditor}
            className="px-2 py-0.5 rounded-md text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-sky-400 dark:hover:bg-blue-950/60 transition-colors"
          >
            可视化编辑
          </button>
        )}
      </div>

      <div className="overflow-x-auto p-3 flex justify-center">
        <svg
          width={layout.totalW}
          height={layout.totalH}
          viewBox={`0 0 ${layout.totalW} ${layout.totalH}`}
          className="max-w-full h-auto"
        >
          <defs>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill={strokeColor} />
            </marker>
          </defs>

          {/* Edges */}
          {layout.positionedEdges.map((edge) => {
            if (edge.points.length < 2) return null
            const d = edge.points
              .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
              .join(' ')
            const mid = edge.points[Math.floor(edge.points.length / 2)]
            return (
              <g key={edge.id}>
                <path
                  d={d}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={1.6}
                  strokeDasharray={edge.dashed ? '5,4' : undefined}
                  markerEnd={`url(#${markerId})`}
                />
                {edge.label && mid && (
                  <g transform={`translate(${mid.x}, ${mid.y})`}>
                    <rect
                      x={-(edge.label.length * 6 + 8)}
                      y={-10}
                      width={edge.label.length * 12 + 16}
                      height={20}
                      rx={6}
                      fill={isDark ? '#1e293b' : '#ffffff'}
                      stroke={isDark ? '#334155' : '#e2e8f0'}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={11}
                      fill={isDark ? '#cbd5e1' : '#475569'}
                    >
                      {edge.label}
                    </text>
                  </g>
                )}
              </g>
            )
          })}

          {/* Nodes */}
          {layout.positionedNodes.map((node) => {
            const left = node.x - node.width / 2
            const top = node.y - node.height / 2
            const fill =
              node.shape === 'stadium'
                ? isDark
                  ? '#1d4ed8'
                  : '#2563eb'
                : node.shape === 'diamond'
                  ? isDark
                    ? '#451a03'
                    : '#fffbeb'
                  : node.shape === 'database'
                    ? isDark
                      ? '#064e3b'
                      : '#ecfdf5'
                    : isDark
                      ? '#1e293b'
                      : '#ffffff'
            const border =
              node.shape === 'stadium'
                ? '#1d4ed8'
                : node.shape === 'diamond'
                  ? '#f59e0b'
                  : node.shape === 'database'
                    ? '#10b981'
                    : isDark
                      ? '#475569'
                      : '#cbd5e1'
            const labelColor = node.shape === 'stadium' ? '#ffffff' : textColor

            return (
              <g key={node.id}>
                {node.shape === 'diamond' ? (
                  <polygon
                    points={`${node.x},${top} ${left + node.width},${node.y} ${node.x},${top + node.height} ${left},${node.y}`}
                    fill={fill}
                    stroke={border}
                    strokeWidth={1.6}
                  />
                ) : (
                  <rect
                    x={left}
                    y={top}
                    width={node.width}
                    height={node.height}
                    rx={node.shape === 'stadium' ? node.height / 2 : node.shape === 'rounded' ? 10 : 4}
                    fill={fill}
                    stroke={border}
                    strokeWidth={1.6}
                  />
                )}
                <text
                  x={node.x}
                  y={node.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={12.5}
                  fontWeight={node.shape === 'stadium' ? 600 : 500}
                  fill={labelColor}
                >
                  {node.label.split('\n')[0]}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}

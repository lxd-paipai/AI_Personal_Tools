import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import MindElixir, { type MindElixirInstance, type NodeObj, type Theme } from 'mind-elixir'
import { Crosshair, FileText, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { MindMapDirection, ThemeMode } from '@shared/types'
import {
  markdownToMindData,
  mindDataToMarkdown,
  type NodeMarkdownMeta
} from '@renderer/lib/markdownMindmap'

export interface MindMapViewHandle {
  exportImage: (format: 'png' | 'svg') => Promise<string | null>
  centerMap: () => void
}

interface MindMapViewProps {
  markdown: string
  fallbackRootTitle: string
  direction: MindMapDirection
  theme: ThemeMode
  surfaceAlpha: number
  onMarkdownChange: (markdown: string) => void
}

const LIGHT_THEME: Theme = {
  name: 'PaiJieLight',
  type: 'light',
  palette: ['#2563eb', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6'],
  cssVar: {
    '--main-color': '#0f172a',
    '--main-bgcolor': '#ffffff',
    '--color': '#1e293b',
    '--bgcolor': 'transparent',
    '--selected': '#2563eb',
    '--root-color': '#ffffff',
    '--root-bgcolor': '#2563eb',
    '--root-border-color': '#1d4ed8',
    '--root-radius': '10px',
    '--main-radius': '8px',
    '--panel-color': '#1e293b',
    '--panel-bgcolor': '#ffffff',
    '--panel-border-color': '#e2e8f0'
  }
}

const DARK_THEME: Theme = {
  name: 'PaiJieDark',
  type: 'dark',
  palette: ['#60a5fa', '#38bdf8', '#34d399', '#fbbf24', '#a78bfa', '#f472b6', '#2dd4bf'],
  cssVar: {
    '--main-color': '#f8fafc',
    '--main-bgcolor': '#1e293b',
    '--color': '#f1f5f9',
    '--bgcolor': 'transparent',
    '--selected': '#38bdf8',
    '--root-color': '#ffffff',
    '--root-bgcolor': '#2563eb',
    '--root-border-color': '#60a5fa',
    '--root-radius': '10px',
    '--main-radius': '8px',
    '--panel-color': '#f1f5f9',
    '--panel-bgcolor': '#1e293b',
    '--panel-border-color': '#334155'
  }
}

const MUTATION_OPS = new Set([
  'finishEdit',
  'addChild',
  'insertSibling',
  'insertBefore',
  'insertParent',
  'removeNode',
  'removeNodes',
  'moveNode',
  'moveNodeIn',
  'moveNodeBefore',
  'moveNodeAfter',
  'moveUpNode',
  'moveDownNode',
  'copyNode',
  'copyNodes',
  'editTags',
  'reshapeNode'
])

const MINDMAP_FORWARD_KEYS = new Set([
  'Tab',
  'Enter',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Delete',
  'Backspace',
  'PageUp',
  'PageDown'
])

const MINDMAP_MOD_KEYS = new Set([
  'c',
  'x',
  'v',
  'z',
  'y',
  '+',
  '=',
  '-',
  '0',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp'
])

function placeCaretAtEnd(el: HTMLElement): void {
  const range = document.createRange()
  range.selectNodeContents(el)
  range.collapse(false)
  const sel = window.getSelection()
  if (sel) {
    sel.removeAllRanges()
    sel.addRange(range)
  }
}

export const MindMapView = forwardRef<MindMapViewHandle, MindMapViewProps>(
  ({ markdown, fallbackRootTitle, direction, theme, surfaceAlpha, onMarkdownChange }, ref) => {
    const wrapperRef = useRef<HTMLDivElement>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const imeProxyRef = useRef<HTMLInputElement>(null)
    const mindRef = useRef<MindElixirInstance | null>(null)
    const metaByIdRef = useRef<Map<string, NodeMarkdownMeta>>(new Map())
    const lastEmittedMdRef = useRef<string | null>(null)
    const isProxyComposingRef = useRef(false)
    const noteDrawerOpenRef = useRef(false)
    const onChangeRef = useRef(onMarkdownChange)
    onChangeRef.current = onMarkdownChange

    const [selectedNode, setSelectedNode] = useState<{ id: string; topic: string } | null>(null)
    const [noteDrawerOpen, setNoteDrawerOpen] = useState(false)
    const [noteDraft, setNoteDraft] = useState('')
    const [scaleValue, setScaleValue] = useState(1)
    const [proxyStyle, setProxyStyle] = useState<React.CSSProperties>({
      left: 0,
      top: 0,
      width: 4,
      height: 24,
      opacity: 0
    })

    noteDrawerOpenRef.current = noteDrawerOpen

    const syncMindToMarkdown = useCallback(() => {
      const mind = mindRef.current
      if (!mind) return
      const data = mind.getData()
      const nextMd = mindDataToMarkdown(data, metaByIdRef.current)
      lastEmittedMdRef.current = nextMd
      onChangeRef.current(nextMd)
    }, [])

    /**
     * Attach IME-safe Enter/Tab protection and Escape-to-cancel on MindElixir's #input-box.
     */
    const enhanceActiveInputBox = useCallback((originalTopic?: string) => {
      const mind = mindRef.current
      if (!mind) return
      const inputBox = mind.el.querySelector('#input-box') as HTMLElement | null
      if (!inputBox || inputBox.dataset.pjEnhanced === '1') return
      inputBox.dataset.pjEnhanced = '1'

      const fallbackOriginal = originalTopic ?? inputBox.textContent ?? ''
      let isInputBoxComposing = false

      inputBox.addEventListener('compositionstart', () => {
        isInputBoxComposing = true
      })
      inputBox.addEventListener('compositionend', () => {
        isInputBoxComposing = false
      })
      inputBox.addEventListener(
        'keydown',
        (ev) => {
          // Guard MindElixir's Enter/Tab handler from prematurely closing #input-box during CJK IME
          if (isInputBoxComposing || ev.isComposing || ev.keyCode === 229 || ev.key === 'Process') {
            ev.stopImmediatePropagation()
            return
          }
          if (ev.key === 'Escape') {
            ev.preventDefault()
            ev.stopImmediatePropagation()
            inputBox.textContent = fallbackOriginal
            inputBox.blur()
            mind.map.focus()
          }
        },
        true
      )
    }, [])

    /**
     * Position the hidden IME proxy directly over the currently selected node so OS IME candidate
     * windows align right below the node, and focus it so Windows/macOS IME stays enabled.
     */
    const positionAndFocusProxy = useCallback((shouldFocus = true) => {
      const mind = mindRef.current
      const wrapper = wrapperRef.current
      const proxy = imeProxyRef.current
      if (!mind || !wrapper || !proxy || noteDrawerOpenRef.current) return
      if (mind.el.querySelector('#input-box')) return

      const nodeEl = mind.currentNode
      if (!nodeEl) return

      const wrapRect = wrapper.getBoundingClientRect()
      const nodeRect = nodeEl.getBoundingClientRect()
      const computed = window.getComputedStyle(nodeEl)

      setProxyStyle({
        left: Math.max(0, nodeRect.left - wrapRect.left),
        top: Math.max(0, nodeRect.top - wrapRect.top),
        minWidth: Math.max(40, nodeRect.width),
        height: Math.max(24, nodeRect.height),
        font: computed.font,
        padding: computed.padding,
        color: computed.color,
        backgroundColor:
          computed.backgroundColor && computed.backgroundColor !== 'rgba(0, 0, 0, 0)'
            ? computed.backgroundColor
            : theme === 'dark'
              ? '#1e293b'
              : '#ffffff',
        borderRadius: computed.borderRadius || '6px',
        opacity: isProxyComposingRef.current ? 1 : 0
      })

      if (shouldFocus) {
        const active = document.activeElement
        // Never steal focus from the Markdown editor (CodeMirror) or dialogs/drawers
        const isInExternalEditor =
          active instanceof HTMLElement &&
          active !== document.body &&
          active !== mind.map &&
          !wrapper.contains(active)
        if (!isInExternalEditor) {
          proxy.value = ''
          proxy.focus({ preventScroll: true })
        }
      }
    }, [theme])

    /**
     * Begin inline editing on the currently selected node, optionally replacing existing text
     * with freshly typed characters (direct type-to-edit).
     */
    const beginNodeEdit = useCallback(
      (initialText?: string) => {
        const mind = mindRef.current
        if (!mind || !mind.currentNode) return
        const originalTopic = mind.currentNode.nodeObj?.topic ?? ''
        mind.beginEdit(mind.currentNode)
        const inputBox = mind.el.querySelector('#input-box') as HTMLElement | null
        if (inputBox) {
          enhanceActiveInputBox(originalTopic)
          if (initialText !== undefined) {
            inputBox.textContent = initialText
            placeCaretAtEnd(inputBox)
          }
        }
      },
      [enhanceActiveInputBox]
    )

    useImperativeHandle(ref, () => ({
      centerMap: () => {
        mindRef.current?.toCenter()
      },
      exportImage: async (format) => {
        const mind = mindRef.current
        if (!mind) return null
        try {
          if (format === 'svg') {
            const blob = mind.exportSvg()
            return await blob.text()
          }
          const pngBlob = await mind.exportPng()
          if (!pngBlob) return null
          return await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result || ''))
            reader.onerror = () => reject(reader.error)
            reader.readAsDataURL(pngBlob)
          })
        } catch {
          return null
        }
      }
    }))

    // Initialize MindElixir once
    useEffect(() => {
      const el = containerRef.current
      if (!el) return

      const parsed = markdownToMindData(markdown, fallbackRootTitle)
      metaByIdRef.current = parsed.metaById

      const mind = new MindElixir({
        el,
        direction,
        draggable: true,
        editable: true,
        contextMenu: true,
        toolBar: false,
        keypress: true,
        allowUndo: true,
        newTopicName: '新节点',
        locale: 'zh_CN',
        overflowHidden: false,
        theme: theme === 'dark' ? DARK_THEME : LIGHT_THEME
      })

      mind.init(parsed.mindData)
      mindRef.current = mind

      setTimeout(() => {
        mind.toCenter()
      }, 60)

      mind.bus.addListener('operation', (op) => {
        if (op.name === 'beginEdit') {
          enhanceActiveInputBox(op.obj?.topic)
          return
        }
        if (MUTATION_OPS.has(op.name)) {
          syncMindToMarkdown()
        }
        if (op.name === 'finishEdit') {
          setTimeout(() => {
            if (mindRef.current?.currentNode && !mindRef.current.el.querySelector('#input-box')) {
              positionAndFocusProxy(true)
            }
          }, 0)
        }
      })

      mind.bus.addListener('selectNode', (node: NodeObj) => {
        if (!node) return
        setSelectedNode({ id: node.id, topic: node.topic })
        setNoteDraft(metaByIdRef.current.get(node.id)?.body || '')
        setTimeout(() => {
          positionAndFocusProxy(true)
        }, 0)
      })

      mind.bus.addListener('selectNewNode', (node: NodeObj) => {
        if (!node) return
        setSelectedNode({ id: node.id, topic: node.topic })
        setNoteDraft(metaByIdRef.current.get(node.id)?.body || '')
      })

      mind.bus.addListener('unselectNode', () => {
        setSelectedNode(null)
        setNoteDrawerOpen(false)
      })

      mind.bus.addListener('selectNodes', (nodes: NodeObj[]) => {
        if (nodes && nodes.length === 1) {
          const node = nodes[0]
          setSelectedNode({ id: node.id, topic: node.topic })
          setNoteDraft(metaByIdRef.current.get(node.id)?.body || '')
          setTimeout(() => {
            positionAndFocusProxy(true)
          }, 0)
        } else {
          setSelectedNode(null)
          setNoteDrawerOpen(false)
        }
      })

      mind.bus.addListener('unselectNodes', () => {
        if (!mind.currentNode) {
          setSelectedNode(null)
          setNoteDrawerOpen(false)
        }
      })

      mind.bus.addListener('scale', (s: number) => {
        setScaleValue(Math.round(s * 100) / 100)
      })

      // Also support direct typing if focus ever lands directly on mind.map
      const handleMapKeyDownCapture = (ev: KeyboardEvent) => {
        if (ev.target !== mind.map || !mind.currentNode || mind.el.querySelector('#input-box')) {
          return
        }
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return
        if (ev.key === ' ') {
          ev.preventDefault()
          ev.stopImmediatePropagation()
          beginNodeEdit()
          return
        }
        if (ev.key.length === 1 && !ev.isComposing) {
          ev.preventDefault()
          ev.stopImmediatePropagation()
          beginNodeEdit(ev.key)
        }
      }
      mind.map.addEventListener('keydown', handleMapKeyDownCapture, true)

      return () => {
        mind.map.removeEventListener('keydown', handleMapKeyDownCapture, true)
        try {
          mind.destroy()
        } catch {
          // Ignore destroy errors if container already detached
        }
        mindRef.current = null
        el.innerHTML = ''
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // Refresh MindElixir when Markdown changes from outside (e.g. MD editor or file open)
    useEffect(() => {
      const mind = mindRef.current
      if (!mind) return
      if (lastEmittedMdRef.current !== null && markdown === lastEmittedMdRef.current) {
        return
      }
      lastEmittedMdRef.current = null
      const parsed = markdownToMindData(markdown, fallbackRootTitle)
      metaByIdRef.current = parsed.metaById
      mind.refresh(parsed.mindData)
      setSelectedNode(null)
      setNoteDrawerOpen(false)
    }, [markdown, fallbackRootTitle])

    // Sync layout direction
    useEffect(() => {
      const mind = mindRef.current
      if (!mind) return
      if (direction === 0) mind.initLeft()
      else if (direction === 1) mind.initRight()
      else mind.initSide()
    }, [direction])

    // Sync light/dark theme
    useEffect(() => {
      const mind = mindRef.current
      if (!mind) return
      mind.changeTheme(theme === 'dark' ? DARK_THEME : LIGHT_THEME)
    }, [theme])

    const handleZoom = (delta: number) => {
      const mind = mindRef.current
      if (!mind) return
      const next = Math.max(0.4, Math.min(2, Math.round((scaleValue + delta) * 10) / 10))
      mind.scale(next)
      setScaleValue(next)
    }

    const handleProxyKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      const mind = mindRef.current
      if (!mind || !mind.currentNode) return

      // Let CJK IME composition run completely uninterrupted inside the proxy input
      if (
        isProxyComposingRef.current ||
        e.nativeEvent.isComposing ||
        e.key === 'Process' ||
        e.keyCode === 229
      ) {
        return
      }

      const mod = e.ctrlKey || e.metaKey

      // Space or F2 enters edit mode preserving existing text (selected)
      if (!mod && !e.altKey && (e.key === ' ' || e.key === 'F2')) {
        e.preventDefault()
        e.stopPropagation()
        beginNodeEdit()
        return
      }

      // Forward MindElixir navigation / node mutation shortcuts directly to mind.map
      if (!mod && MINDMAP_FORWARD_KEYS.has(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        mind.map.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: e.key,
            code: e.code,
            shiftKey: e.shiftKey,
            altKey: e.altKey,
            ctrlKey: e.ctrlKey,
            metaKey: e.metaKey,
            bubbles: false,
            cancelable: true
          })
        )
        return
      }

      // Forward MindElixir modifier shortcuts (copy/cut/paste/undo/redo/zoom/layout)
      const lower = e.key.length === 1 ? e.key.toLowerCase() : e.key
      if (mod && MINDMAP_MOD_KEYS.has(lower)) {
        e.preventDefault()
        e.stopPropagation()
        mind.map.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: e.key,
            code: e.code,
            shiftKey: e.shiftKey,
            altKey: e.altKey,
            ctrlKey: e.ctrlKey,
            metaKey: e.metaKey,
            bubbles: false,
            cancelable: true
          })
        )
      }
    }

    const handleProxyCompositionStart = () => {
      isProxyComposingRef.current = true
      positionAndFocusProxy(false)
      setProxyStyle((prev) => ({ ...prev, opacity: 1 }))
    }

    const handleProxyCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
      isProxyComposingRef.current = false
      const committed = e.currentTarget.value
      e.currentTarget.value = ''
      setProxyStyle((prev) => ({ ...prev, opacity: 0 }))
      if (committed) {
        beginNodeEdit(committed)
      }
    }

    const handleProxyInput = (e: React.FormEvent<HTMLInputElement>) => {
      if (isProxyComposingRef.current) return
      const typed = e.currentTarget.value
      if (!typed) return
      e.currentTarget.value = ''
      beginNodeEdit(typed)
    }

    const handleSaveNodeNote = () => {
      if (!selectedNode || !mindRef.current) return
      const existing = metaByIdRef.current.get(selectedNode.id) ?? { kind: 'list' }
      const trimmed = noteDraft.trim()
      metaByIdRef.current.set(selectedNode.id, {
        ...existing,
        body: trimmed || undefined
      })
      syncMindToMarkdown()
      // Re-refresh tags badge cleanly
      const parsed = markdownToMindData(lastEmittedMdRef.current || markdown, fallbackRootTitle)
      metaByIdRef.current = parsed.metaById
      mindRef.current.refresh(parsed.mindData)
      setNoteDrawerOpen(false)
    }

    const selectedHasNote = selectedNode
      ? Boolean(metaByIdRef.current.get(selectedNode.id)?.body)
      : false

    const canvasBg =
      theme === 'dark'
        ? `rgba(15, 23, 42, ${surfaceAlpha})`
        : `rgba(248, 250, 252, ${surfaceAlpha})`

    return (
      <div
        ref={wrapperRef}
        className={`pj-surface-transition relative h-full w-full overflow-hidden ${
          surfaceAlpha < 0.95 ? 'paijie-mindmap-translucent' : ''
        }`}
        style={{ backgroundColor: canvasBg }}
      >
        <div ref={containerRef} className="paijie-mindmap-host" />

        {/* Hidden IME proxy over selected node: enables direct English & Chinese Pinyin typing without double-click */}
        <input
          ref={imeProxyRef}
          type="text"
          aria-label="导图节点直接键入代理"
          tabIndex={-1}
          autoComplete="off"
          spellCheck={false}
          onKeyDown={handleProxyKeyDown}
          onCompositionStart={handleProxyCompositionStart}
          onCompositionEnd={handleProxyCompositionEnd}
          onInput={handleProxyInput}
          style={proxyStyle}
          className="pointer-events-none absolute z-30 border-0 outline-none ring-2 ring-blue-500/80 shadow-sm"
        />

        {/* Bottom-left zoom & center toolbar */}
        <div className="absolute bottom-3 left-3 z-20 flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 px-1.5 py-1 shadow-sm dark:border-slate-700 dark:bg-slate-800/95">
          <button
            type="button"
            onClick={() => handleZoom(-0.1)}
            title="缩小画布"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400 px-1">
            {Math.round(scaleValue * 100)}%
          </span>
          <button
            type="button"
            onClick={() => handleZoom(0.1)}
            title="放大画布"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-3.5 bg-slate-200 dark:bg-slate-700 mx-0.5" />
          <button
            type="button"
            onClick={() => {
              mindRef.current?.scale(1)
              setScaleValue(1)
              mindRef.current?.toCenter()
            }}
            title="居中并重置缩放"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Bottom-center shortcut hint */}
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-10 hidden lg:flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/90 px-3 py-1 text-[11px] text-slate-500 dark:border-slate-700/80 dark:bg-slate-800/90 dark:text-slate-400">
          <span>选中直接打字编辑</span>
          <span>·</span>
          <span>Tab 子节点</span>
          <span>·</span>
          <span>Enter 同级</span>
          <span>·</span>
          <span>Space/F2 微调</span>
          <span>·</span>
          <span>Esc 取消</span>
        </div>

        {/* Bottom-right node note trigger */}
        {selectedNode && !noteDrawerOpen && (
          <button
            type="button"
            onClick={() => {
              setNoteDraft(metaByIdRef.current.get(selectedNode.id)?.body || '')
              setNoteDrawerOpen(true)
            }}
            className={`absolute bottom-3 right-3 z-20 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium shadow-sm transition-colors ${
              selectedHasNote
                ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-700 dark:bg-blue-950 dark:text-sky-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{selectedHasNote ? '查看 / 编辑节点正文' : '添加节点备注'}</span>
          </button>
        )}

        {/* Node Body Note Drawer */}
        {selectedNode && noteDrawerOpen && (
          <div className="absolute bottom-3 right-3 z-30 w-80 max-w-[90%] rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-800">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-100 truncate pr-2">
                节点备注：{selectedNode.topic}
              </div>
              <button
                type="button"
                onClick={() => setNoteDrawerOpen(false)}
                className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <textarea
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              rows={5}
              placeholder="在此输入该节点的详细说明、引用或代码块（支持 Markdown，会完整回写到文档中）"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs font-mono text-slate-700 outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 select-text resize-none"
            />
            <div className="flex justify-end gap-1.5 mt-2">
              <button
                type="button"
                onClick={() => setNoteDrawerOpen(false)}
                className="px-2.5 py-1 rounded-md text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveNodeNote}
                className="px-2.5 py-1 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700"
              >
                同步到 Markdown
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }
)

MindMapView.displayName = 'MindMapView'

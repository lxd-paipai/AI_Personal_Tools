import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import MindElixir, { type MindElixirInstance, type NodeObj, type Theme } from 'mind-elixir'
import { Crosshair, FileText, Focus, Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { MindMapDirection, ThemeMode } from '@shared/types'
import {
  markdownToMindData,
  mindDataToMarkdown,
  type NodeMarkdownMeta
} from '@renderer/lib/markdownMindmap'

export interface MindMapViewHandle {
  exportImage: (format: 'png' | 'svg') => Promise<string | null>
  centerMap: () => void
  commitPendingEdit: () => void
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
    const imeProxyRef = useRef<HTMLDivElement>(null)
    const mindRef = useRef<MindElixirInstance | null>(null)
    const metaByIdRef = useRef<Map<string, NodeMarkdownMeta>>(new Map())
    const lastEmittedMdRef = useRef<string | null>(null)
    const isProxyComposingRef = useRef(false)
    const replacingStateRef = useRef<{
      nodeEl: HTMLElement
      textEl: HTMLElement | null
      originalTopic: string
    } | null>(null)
    const layoutRafRef = useRef<number>(0)
    const noteDrawerOpenRef = useRef(false)
    const onChangeRef = useRef(onMarkdownChange)
    onChangeRef.current = onMarkdownChange

    const [selectedNode, setSelectedNode] = useState<{
      id: string
      topic: string
      isRoot?: boolean
    } | null>(null)
    const [isFocusBranch, setIsFocusBranch] = useState(false)
    const [noteDrawerOpen, setNoteDrawerOpen] = useState(false)
    const [noteDraft, setNoteDraft] = useState('')
    const [scaleValue, setScaleValue] = useState(1)
    const [isProxyComposing, setIsProxyComposing] = useState(false)
    const [proxyStyle, setProxyStyle] = useState<React.CSSProperties>({
      left: 0,
      top: 0,
      width: 4,
      height: 24,
      opacity: 0
    })

    noteDrawerOpenRef.current = noteDrawerOpen

    const scheduleLinkDiv = useCallback(() => {
      if (layoutRafRef.current) cancelAnimationFrame(layoutRafRef.current)
      layoutRafRef.current = requestAnimationFrame(() => {
        layoutRafRef.current = 0
        try {
          mindRef.current?.linkDiv()
        } catch {
          // Ignore if mind map unmounted mid-frame
        }
      })
    }, [])

    const clearReplacingState = useCallback(
      (restoreOriginalText: boolean) => {
        const st = replacingStateRef.current
        if (!st) return
        st.nodeEl.classList.remove('pj-ime-replacing')
        if (restoreOriginalText && st.textEl) {
          st.textEl.textContent = st.originalTopic
          scheduleLinkDiv()
        }
        replacingStateRef.current = null
      },
      [scheduleLinkDiv]
    )

    const syncMindToMarkdown = useCallback(() => {
      const mind = mindRef.current
      if (!mind) return
      const data = mind.getData()
      const nextMd = mindDataToMarkdown(data, metaByIdRef.current)
      lastEmittedMdRef.current = nextMd
      onChangeRef.current(nextMd)
    }, [])

    /**
     * Enhance MindElixir's #input-box:
     * 1. Dynamically sync hidden .text placeholder + branch connectors on every keystroke/IME update
     *    so both the edit box and node layout grow/shrink fluidly with typed text.
     * 2. Guard Enter/Tab during CJK IME composition so selecting candidates never closes editing early.
     * 3. Support Escape to cancel editing and restore original text & branch layout.
     */
    const enhanceActiveInputBox = useCallback(
      (originalTopic?: string) => {
        const mind = mindRef.current
        if (!mind) return
        const inputBox = mind.el.querySelector('#input-box') as HTMLElement | null
        if (!inputBox || inputBox.dataset.pjEnhanced === '1') return
        inputBox.dataset.pjEnhanced = '1'

        const nodeEl = inputBox.parentElement
        const topicTextEl = nodeEl?.querySelector('.text') as HTMLElement | null
        const fallbackOriginal = originalTopic ?? topicTextEl?.textContent ?? inputBox.textContent ?? ''
        let isInputBoxComposing = false
        let canceledByEscape = false

        const syncLiveSize = () => {
          const liveText = inputBox.textContent ?? ''
          if (topicTextEl) {
            topicTextEl.textContent = liveText || '\u200B'
          }
          scheduleLinkDiv()
        }

        // Sync initial dimensions immediately (important when short new text replaces long old text)
        syncLiveSize()

        inputBox.addEventListener('compositionstart', () => {
          isInputBoxComposing = true
        })
        inputBox.addEventListener('compositionupdate', () => {
          syncLiveSize()
        })
        inputBox.addEventListener('compositionend', () => {
          isInputBoxComposing = false
          syncLiveSize()
        })
        inputBox.addEventListener('input', () => {
          syncLiveSize()
        })
        inputBox.addEventListener(
          'keydown',
          (ev) => {
            if (isInputBoxComposing || ev.isComposing || ev.keyCode === 229 || ev.key === 'Process') {
              ev.stopImmediatePropagation()
              return
            }
            if (ev.key === 'Escape') {
              ev.preventDefault()
              ev.stopImmediatePropagation()
              canceledByEscape = true
              inputBox.textContent = fallbackOriginal
              if (topicTextEl) {
                topicTextEl.textContent = fallbackOriginal
              }
              inputBox.blur()
              mind.map.focus()
            }
          },
          true
        )
        inputBox.addEventListener('blur', () => {
          const finalText = (inputBox.textContent ?? '').trim()
          if (canceledByEscape || !finalText || finalText === fallbackOriginal) {
            if (topicTextEl) {
              topicTextEl.textContent = fallbackOriginal
            }
            scheduleLinkDiv()
          }
        })
      },
      [scheduleLinkDiv]
    )

    /**
     * Position the auto-growing contentEditable IME proxy directly over the selected node so
     * OS IME candidate windows align right below the node and Windows/macOS IME stays active.
     */
    const positionAndFocusProxy = useCallback(
      (shouldFocus = true) => {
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
        const isRootNode = nodeEl.parentElement?.tagName === 'ME-ROOT'
        const isLhs = Boolean(nodeEl.closest('.lhs'))
        const composing = isProxyComposingRef.current

        const posStyle: React.CSSProperties = isLhs
          ? {
              left: 'auto',
              right: Math.max(0, wrapRect.right - nodeRect.right),
              top: Math.max(0, nodeRect.top - wrapRect.top)
            }
          : {
              left: Math.max(0, nodeRect.left - wrapRect.left),
              right: 'auto',
              top: Math.max(0, nodeRect.top - wrapRect.top)
            }

        setProxyStyle({
          ...posStyle,
          width: composing ? 'max-content' : 4,
          minWidth: composing ? 72 : 4,
          maxWidth: composing ? '35em' : 4,
          minHeight: Math.max(28, nodeRect.height),
          font: computed.font,
          lineHeight: computed.lineHeight,
          padding: composing ? '4px 10px' : 0,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          color: isRootNode ? '#ffffff' : theme === 'dark' ? '#f8fafc' : '#0f172a',
          backgroundColor: isRootNode ? '#2563eb' : theme === 'dark' ? '#1e293b' : '#ffffff',
          borderRadius: computed.borderRadius || '7px',
          opacity: composing ? 1 : 0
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
            proxy.textContent = ''
            proxy.focus({ preventScroll: true })
          }
        }
      },
      [theme]
    )

    /**
     * Begin inline editing on the currently selected node, optionally replacing existing text
     * with freshly typed characters (direct type-to-edit) and focusing caret at the end.
     */
    const beginNodeEdit = useCallback(
      (initialText?: string) => {
        const mind = mindRef.current
        if (!mind || !mind.currentNode) return
        const originalTopic = mind.currentNode.nodeObj?.topic ?? ''
        const topicTextEl = mind.currentNode.querySelector('.text') as HTMLElement | null
        // Ensure MindElixir captures the true originalTopic before opening #input-box
        if (topicTextEl && topicTextEl.textContent !== originalTopic) {
          topicTextEl.textContent = originalTopic
        }
        clearReplacingState(false)
        mind.beginEdit(mind.currentNode)
        const inputBox = mind.el.querySelector('#input-box') as HTMLElement | null
        if (inputBox) {
          if (initialText !== undefined) {
            inputBox.textContent = initialText
          }
          enhanceActiveInputBox(originalTopic)
          if (initialText !== undefined) {
            inputBox.focus()
            placeCaretAtEnd(inputBox)
            requestAnimationFrame(() => {
              if (inputBox.isConnected) {
                inputBox.focus()
                placeCaretAtEnd(inputBox)
              }
            })
          }
        }
      },
      [clearReplacingState, enhanceActiveInputBox]
    )

    useImperativeHandle(ref, () => ({
      centerMap: () => {
        mindRef.current?.toCenter()
      },
      commitPendingEdit: () => {
        const activeInput = mindRef.current?.el.querySelector('#input-box') as HTMLElement | null
        if (activeInput) {
          activeInput.blur()
        }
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

    // Ensure plaintext-only editing mode on our proxy div
    useEffect(() => {
      if (imeProxyRef.current) {
        imeProxyRef.current.contentEditable = 'plaintext-only'
      }
    }, [])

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

      // MindElixir's undo/redo calls refresh() without emitting an 'operation' event;
      // wrap them so Ctrl+Z / Ctrl+Y in Mind Map mode immediately syncs back to Markdown.
      const origUndo = mind.undo?.bind(mind)
      if (origUndo) {
        mind.undo = () => {
          origUndo()
          syncMindToMarkdown()
        }
      }
      const origRedo = mind.redo?.bind(mind)
      if (origRedo) {
        mind.redo = () => {
          origRedo()
          syncMindToMarkdown()
        }
      }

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
        setSelectedNode({
          id: node.id,
          topic: node.topic,
          isRoot: node.id === mind.nodeData?.id
        })
        setNoteDraft(metaByIdRef.current.get(node.id)?.body || '')
        setTimeout(() => {
          positionAndFocusProxy(true)
        }, 0)
      })

      mind.bus.addListener('selectNewNode', (node: NodeObj) => {
        if (!node) return
        setSelectedNode({
          id: node.id,
          topic: node.topic,
          isRoot: node.id === mind.nodeData?.id
        })
        setNoteDraft(metaByIdRef.current.get(node.id)?.body || '')
      })

      mind.bus.addListener('unselectNode', () => {
        setSelectedNode(null)
        setNoteDrawerOpen(false)
      })

      mind.bus.addListener('selectNodes', (nodes: NodeObj[]) => {
        if (nodes && nodes.length === 1) {
          const node = nodes[0]
          setSelectedNode({
            id: node.id,
            topic: node.topic,
            isRoot: node.id === mind.nodeData?.id
          })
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
        // Flush any in-progress inline node edit before unmounting / switching modes
        const activeInput = mind.el?.querySelector('#input-box') as HTMLElement | null
        if (activeInput) {
          activeInput.blur()
        }
        if (layoutRafRef.current) cancelAnimationFrame(layoutRafRef.current)
        clearReplacingState(false)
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

    // Debounced refresh when Markdown changes from outside (e.g. split-view typing),
    // preserving zoom scale to eliminate flicker while typing in the Markdown pane.
    useEffect(() => {
      const mind = mindRef.current
      if (!mind) return
      if (lastEmittedMdRef.current !== null && markdown === lastEmittedMdRef.current) {
        return
      }
      const timer = window.setTimeout(() => {
        const activeMind = mindRef.current
        if (!activeMind) return
        if (lastEmittedMdRef.current !== null && markdown === lastEmittedMdRef.current) {
          return
        }
        lastEmittedMdRef.current = null
        const prevScale = activeMind.scaleVal || 1
        const parsed = markdownToMindData(markdown, fallbackRootTitle)
        metaByIdRef.current = parsed.metaById
        activeMind.refresh(parsed.mindData)
        if (prevScale !== 1) {
          activeMind.scale(prevScale)
        }
        setSelectedNode(null)
        setNoteDrawerOpen(false)
      }, 180)
      return () => window.clearTimeout(timer)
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

    const handleProxyKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      const mind = mindRef.current
      if (!mind || !mind.currentNode) return

      // Let CJK IME composition run completely uninterrupted inside the proxy div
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
      const mind = mindRef.current
      isProxyComposingRef.current = true
      setIsProxyComposing(true)
      if (mind?.currentNode) {
        clearReplacingState(true)
        const textEl = mind.currentNode.querySelector('.text') as HTMLElement | null
        const originalTopic = mind.currentNode.nodeObj?.topic ?? textEl?.textContent ?? ''
        mind.currentNode.classList.add('pj-ime-replacing')
        replacingStateRef.current = {
          nodeEl: mind.currentNode,
          textEl,
          originalTopic
        }
      }
      positionAndFocusProxy(false)
    }

    const handleProxyCompositionUpdate = (e: React.CompositionEvent<HTMLDivElement>) => {
      const st = replacingStateRef.current
      if (st?.textEl) {
        const liveText = e.currentTarget.textContent || e.data || '\u200B'
        st.textEl.textContent = liveText
        scheduleLinkDiv()
      }
    }

    const handleProxyCompositionEnd = (e: React.CompositionEvent<HTMLDivElement>) => {
      isProxyComposingRef.current = false
      setIsProxyComposing(false)
      const committed = e.currentTarget.textContent || ''
      e.currentTarget.textContent = ''
      setProxyStyle((prev) => ({ ...prev, width: 4, minWidth: 4, maxWidth: 4, padding: 0, opacity: 0 }))
      if (committed) {
        clearReplacingState(true)
        beginNodeEdit(committed)
      } else {
        clearReplacingState(true)
      }
    }

    const handleProxyBlur = (e: React.FocusEvent<HTMLDivElement>) => {
      if (isProxyComposingRef.current) {
        isProxyComposingRef.current = false
        setIsProxyComposing(false)
        e.currentTarget.textContent = ''
        setProxyStyle((prev) => ({ ...prev, width: 4, minWidth: 4, maxWidth: 4, padding: 0, opacity: 0 }))
        clearReplacingState(true)
      }
    }

    const handleProxyInput = (e: React.FormEvent<HTMLDivElement>) => {
      if (isProxyComposingRef.current) return
      const typed = e.currentTarget.textContent || ''
      if (!typed) return
      e.currentTarget.textContent = ''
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

        {/* Auto-growing contentEditable IME proxy over selected node */}
        <div
          ref={imeProxyRef}
          role="textbox"
          aria-label="导图节点直接键入代理"
          tabIndex={-1}
          suppressContentEditableWarning
          spellCheck={false}
          onKeyDown={handleProxyKeyDown}
          onCompositionStart={handleProxyCompositionStart}
          onCompositionUpdate={handleProxyCompositionUpdate}
          onCompositionEnd={handleProxyCompositionEnd}
          onBlur={handleProxyBlur}
          onInput={handleProxyInput}
          style={proxyStyle}
          className={`absolute z-30 border-2 border-blue-500 outline-none shadow-md dark:border-sky-400 ${
            isProxyComposing ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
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
              mindRef.current?.scaleFit()
              setTimeout(() => {
                if (mindRef.current) {
                  setScaleValue(Math.round((mindRef.current.scaleVal || 1) * 100) / 100)
                }
              }, 30)
            }}
            title="自适应画布查看全图"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              mindRef.current?.scale(1)
              setScaleValue(1)
              mindRef.current?.toCenter()
            }}
            title="居中并重置 100%"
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

        {/* Top-right Focus Branch exit pill (MindNode style) */}
        {isFocusBranch && (
          <button
            type="button"
            onClick={() => {
              mindRef.current?.cancelFocus()
              setIsFocusBranch(false)
            }}
            className="absolute top-3 right-3 z-20 flex items-center gap-1.5 rounded-full border border-indigo-300 bg-indigo-50/95 px-3 py-1 text-xs font-medium text-indigo-700 shadow-sm hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/95 dark:text-indigo-300 transition-colors"
          >
            <Focus className="w-3.5 h-3.5" />
            <span>退出分支专注 · 显示全图</span>
          </button>
        )}

        {/* Bottom-right node focus & note triggers */}
        {selectedNode && !noteDrawerOpen && (
          <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1.5">
            {!selectedNode.isRoot && !isFocusBranch && (
              <button
                type="button"
                onClick={() => {
                  const mind = mindRef.current
                  if (mind?.currentNode) {
                    mind.focusNode(mind.currentNode)
                    setIsFocusBranch(true)
                  }
                }}
                title="只专注查看与编辑当前选中分支"
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 shadow-sm hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
              >
                <Focus className="w-3.5 h-3.5" />
                <span>专注分支</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setNoteDraft(metaByIdRef.current.get(selectedNode.id)?.body || '')
                setNoteDrawerOpen(true)
              }}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium shadow-sm transition-colors ${
                selectedHasNote
                  ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-700 dark:bg-blue-950 dark:text-sky-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{selectedHasNote ? '查看 / 编辑节点正文' : '添加节点备注'}</span>
            </button>
          </div>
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

import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { EditorState, Compartment, RangeSetBuilder } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  keymap,
  highlightActiveLine,
  placeholder as cmPlaceholder,
  drawSelection
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { HighlightStyle, syntaxHighlighting, bracketMatching, syntaxTree } from '@codemirror/language'
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search'
import { tags } from '@lezer/highlight'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Bold, Code, Italic, Link2, Strikethrough } from 'lucide-react'
import type { MarkdownSubMode, ThemeMode } from '@shared/types'
import { MermaidPreviewBlock } from './MermaidPreviewBlock'

export interface MarkdownEditorHandle {
  applyFormat: (
    action: 'heading' | 'bold' | 'italic' | 'strike' | 'list' | 'checkbox' | 'code' | 'link'
  ) => void
  focus: () => void
}

interface MarkdownEditorProps {
  value: string
  onChange: (value: string) => void
  subMode: MarkdownSubMode
  livePreview: boolean
  theme: ThemeMode
  surfaceAlpha: number
  onOpenExternal: (url: string) => void
  onOpenFlowchart?: () => void
}

interface SelectionPopoverState {
  left: number
  top: number
}

function createEditorTheme(isDark: boolean) {
  return EditorView.theme(
    {
      '&': {
        backgroundColor: 'transparent',
        color: isDark ? '#f1f5f9' : '#0f172a'
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: isDark ? '#38bdf8' : '#2563eb',
        borderLeftWidth: '2px'
      },
      '.cm-activeLine': {
        backgroundColor: isDark ? 'rgba(30, 41, 59, 0.45)' : 'rgba(241, 245, 249, 0.65)'
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
        backgroundColor: isDark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(37, 99, 235, 0.16)'
      },
      '.cm-placeholder': {
        color: isDark ? '#64748b' : '#94a3b8'
      }
    },
    { dark: isDark }
  )
}

function createHighlightStyle(isDark: boolean) {
  return HighlightStyle.define([
    {
      tag: tags.heading1,
      fontSize: '1.45em',
      fontWeight: '700',
      color: isDark ? '#f8fafc' : '#0f172a'
    },
    {
      tag: tags.heading2,
      fontSize: '1.22em',
      fontWeight: '700',
      color: isDark ? '#e2e8f0' : '#1e293b'
    },
    {
      tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6],
      fontSize: '1.08em',
      fontWeight: '600',
      color: isDark ? '#cbd5e1' : '#334155'
    },
    { tag: tags.strong, fontWeight: '700', color: isDark ? '#f8fafc' : '#0f172a' },
    { tag: tags.emphasis, fontStyle: 'italic' },
    { tag: tags.strikethrough, textDecoration: 'line-through', opacity: '0.65' },
    {
      tag: [tags.monospace, tags.processingInstruction],
      fontFamily: '"JetBrains Mono", Menlo, Consolas, monospace',
      color: isDark ? '#38bdf8' : '#2563eb'
    },
    { tag: tags.link, color: isDark ? '#60a5fa' : '#2563eb', textDecoration: 'underline' },
    { tag: tags.url, color: isDark ? '#94a3b8' : '#64748b' },
    { tag: tags.quote, color: isDark ? '#94a3b8' : '#475569', fontStyle: 'italic' },
    { tag: [tags.meta, tags.comment], color: isDark ? '#64748b' : '#94a3b8' },
    { tag: tags.keyword, color: isDark ? '#c084fc' : '#7c3aed' },
    { tag: tags.string, color: isDark ? '#4ade80' : '#15803d' },
    { tag: tags.number, color: isDark ? '#fb923c' : '#c2410c' }
  ])
}

/**
 * Smart Markdown inline wrapper: unwraps if already wrapped (either inside or around selection),
 * otherwise wraps cleanly.
 */
function smartToggleWrap(view: EditorView, prefix: string, suffix: string, fallback: string) {
  const { from, to } = view.state.selection.main
  const docLen = view.state.doc.length
  const selected = view.state.sliceDoc(from, to)

  // Case 1: Surrounding characters outside selection match prefix/suffix -> unwrap
  if (from >= prefix.length && to + suffix.length <= docLen) {
    const before = view.state.sliceDoc(from - prefix.length, from)
    const after = view.state.sliceDoc(to, to + suffix.length)
    if (before === prefix && after === suffix) {
      view.dispatch({
        changes: { from: from - prefix.length, to: to + suffix.length, insert: selected },
        selection: { anchor: from - prefix.length, head: from - prefix.length + selected.length }
      })
      view.focus()
      return
    }
  }

  // Case 2: Selected text itself starts with prefix & ends with suffix -> unwrap
  if (
    selected.length >= prefix.length + suffix.length &&
    selected.startsWith(prefix) &&
    selected.endsWith(suffix)
  ) {
    const inner = selected.slice(prefix.length, selected.length - suffix.length)
    view.dispatch({
      changes: { from, to, insert: inner },
      selection: { anchor: from, head: from + inner.length }
    })
    view.focus()
    return
  }

  // Case 3: Wrap selected text (or fallback placeholder)
  const text = selected || fallback
  const insert = `${prefix}${text}${suffix}`
  view.dispatch({
    changes: { from, to, insert },
    selection: {
      anchor: from + prefix.length,
      head: from + prefix.length + text.length
    }
  })
  view.focus()
}

function insertLink(view: EditorView) {
  const { from, to } = view.state.selection.main
  const selected = view.state.sliceDoc(from, to) || '链接文字'
  const insert = `[${selected}](https://)`
  const urlStart = from + selected.length + 3
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: urlStart, head: urlStart + 8 }
  })
  view.focus()
}

function toggleLinePrefix(view: EditorView, prefix: string) {
  const { from } = view.state.selection.main
  const line = view.state.doc.lineAt(from)
  const insert = line.text.startsWith(prefix)
    ? line.text.slice(prefix.length)
    : `${prefix}${line.text}`
  view.dispatch({
    changes: { from: line.from, to: line.to, insert },
    selection: { anchor: line.from + insert.length }
  })
  view.focus()
}

const HIDDEN_MARK_NODES = new Set([
  'HeaderMark',
  'EmphasisMark',
  'StrikethroughMark',
  'CodeMark'
])

/**
 * Obsidian-style Live Preview extension for CodeMirror 6:
 * hides raw Markdown markers (##, **, *, ~~, `) on non-active lines while revealing
 * raw source immediately when the cursor enters a line. Safe with CJK IME.
 */
function createLivePreviewExtension() {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = this.build(view)
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          this.decorations = this.build(update.view)
        }
      }

      build(view: EditorView): DecorationSet {
        const builder = new RangeSetBuilder<Decoration>()
        const doc = view.state.doc
        const sel = view.state.selection.main
        const activeStartLine = doc.lineAt(sel.from).number
        const activeEndLine = doc.lineAt(sel.to).number

        const ranges: Array<{ from: number; to: number }> = []

        for (const { from, to } of view.visibleRanges) {
          syntaxTree(view.state).iterate({
            from,
            to,
            enter: (node) => {
              // Skip fenced code blocks completely
              if (node.name === 'FencedCode') return false
              if (!HIDDEN_MARK_NODES.has(node.name)) return

              const line = doc.lineAt(node.from)
              if (line.number >= activeStartLine && line.number <= activeEndLine) return

              let hideTo = node.to
              // Also absorb the single trailing space after ATX heading marks (`## `)
              if (node.name === 'HeaderMark' && doc.sliceString(hideTo, hideTo + 1) === ' ') {
                hideTo += 1
              }
              if (hideTo > node.from) {
                ranges.push({ from: node.from, to: hideTo })
              }
            }
          })
        }

        ranges.sort((a, b) => a.from - b.from || a.to - b.to)
        let lastEnd = -1
        for (const r of ranges) {
          if (r.from >= lastEnd) {
            builder.add(r.from, r.to, Decoration.replace({}))
            lastEnd = r.to
          }
        }

        return builder.finish()
      }
    },
    { decorations: (v) => v.decorations }
  )
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(
  (
    { value, onChange, subMode, livePreview, theme, surfaceAlpha, onOpenExternal, onOpenFlowchart },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null)
    const editorHostRef = useRef<HTMLDivElement>(null)
    const viewRef = useRef<EditorView | null>(null)
    const onChangeRef = useRef(onChange)
    onChangeRef.current = onChange

    const [selPopover, setSelPopover] = useState<SelectionPopoverState | null>(null)

    const themeCompartment = useMemo(() => new Compartment(), [])
    const highlightCompartment = useMemo(() => new Compartment(), [])
    const livePreviewCompartment = useMemo(() => new Compartment(), [])

    const applyAction = (
      action: 'heading' | 'bold' | 'italic' | 'strike' | 'list' | 'checkbox' | 'code' | 'link'
    ) => {
      const view = viewRef.current
      if (!view) return
      if (action === 'bold') smartToggleWrap(view, '**', '**', '加粗文字')
      else if (action === 'italic') smartToggleWrap(view, '*', '*', '斜体文字')
      else if (action === 'strike') smartToggleWrap(view, '~~', '~~', '删除线')
      else if (action === 'code') smartToggleWrap(view, '`', '`', 'code')
      else if (action === 'link') insertLink(view)
      else if (action === 'heading') toggleLinePrefix(view, '## ')
      else if (action === 'list') toggleLinePrefix(view, '- ')
      else if (action === 'checkbox') toggleLinePrefix(view, '- [ ] ')
      setSelPopover(null)
    }

    useImperativeHandle(ref, () => ({
      applyFormat: applyAction,
      focus: () => {
        viewRef.current?.focus()
      }
    }))

    // Initialize CodeMirror 6 once
    useEffect(() => {
      const host = editorHostRef.current
      if (!host) return

      const isDark = theme === 'dark'
      const customKeymap = keymap.of([
        {
          key: 'Mod-b',
          run: (view) => {
            smartToggleWrap(view, '**', '**', '加粗文字')
            return true
          }
        },
        {
          key: 'Mod-i',
          run: (view) => {
            smartToggleWrap(view, '*', '*', '斜体文字')
            return true
          }
        },
        {
          key: 'Mod-`',
          run: (view) => {
            smartToggleWrap(view, '`', '`', 'code')
            return true
          }
        },
        {
          key: 'Mod-Shift-x',
          run: (view) => {
            smartToggleWrap(view, '~~', '~~', '删除线')
            return true
          }
        }
      ])

      const updateSelectionPopover = (view: EditorView) => {
        const sel = view.state.selection.main
        if (sel.empty || !view.hasFocus) {
          setSelPopover(null)
          return
        }
        const selectedText = view.state.sliceDoc(sel.from, sel.to)
        // Only show micro-toolbar for single-line / concise inline selections
        if (!selectedText.trim() || selectedText.includes('\n')) {
          setSelPopover(null)
          return
        }
        const coords = view.coordsAtPos(sel.from)
        const endCoords = view.coordsAtPos(sel.to)
        const wrap = containerRef.current?.getBoundingClientRect()
        if (!coords || !wrap) {
          setSelPopover(null)
          return
        }
        const midX = endCoords ? (coords.left + endCoords.right) / 2 : coords.left
        const relLeft = Math.max(96, Math.min(wrap.width - 96, midX - wrap.left))
        const relTop = Math.max(8, coords.top - wrap.top - 40)
        setSelPopover({ left: relLeft, top: relTop })
      }

      const state = EditorState.create({
        doc: value,
        extensions: [
          history(),
          drawSelection(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          bracketMatching(),
          EditorView.lineWrapping,
          cmPlaceholder('开始记录你的想法... 支持标准 Markdown，按 Ctrl/Cmd+K 打开命令面板'),
          markdown({ base: markdownLanguage, codeLanguages: languages }),
          themeCompartment.of(createEditorTheme(isDark)),
          highlightCompartment.of(syntaxHighlighting(createHighlightStyle(isDark))),
          livePreviewCompartment.of(livePreview ? createLivePreviewExtension() : []),
          customKeymap,
          keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString())
            }
            if (update.selectionSet || update.focusChanged || update.geometryChanged) {
              updateSelectionPopover(update.view)
            }
          })
        ]
      })

      const view = new EditorView({ state, parent: host })
      viewRef.current = view

      return () => {
        view.destroy()
        viewRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // Sync external value changes without disrupting IME or cursor
    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      const current = view.state.doc.toString()
      if (current !== value) {
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value }
        })
      }
    }, [value])

    // Sync theme changes live
    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      const isDark = theme === 'dark'
      view.dispatch({
        effects: [
          themeCompartment.reconfigure(createEditorTheme(isDark)),
          highlightCompartment.reconfigure(syntaxHighlighting(createHighlightStyle(isDark)))
        ]
      })
    }, [theme, themeCompartment, highlightCompartment])

    // Sync Live Preview toggle without recreating editor
    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      view.dispatch({
        effects: livePreviewCompartment.reconfigure(livePreview ? createLivePreviewExtension() : [])
      })
    }, [livePreview, livePreviewCompartment])

    // Toggle task checkbox at N-th task item directly in Markdown source
    const toggleTaskCheckboxAtIndex = (targetIndex: number) => {
      const lines = value.split('\n')
      let count = 0
      let inFence = false
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        if (/^[ \t]*(`{3,}|~{3,})/.test(line)) {
          inFence = !inFence
          continue
        }
        if (inFence) continue
        const match = line.match(/^([ \t]*(?:>\s*)*(?:[-*+]|\d+[.)])\s+)\[( |x|X)\](.*)$/)
        if (match) {
          if (count === targetIndex) {
            const nextState = match[2].toLowerCase() === 'x' ? ' ' : 'x'
            lines[i] = `${match[1]}[${nextState}]${match[3]}`
            onChange(lines.join('\n'))
            return
          }
          count += 1
        }
      }
    }

    const showEditor = subMode === 'edit' || subMode === 'split'
    const showPreview = subMode === 'split' || subMode === 'preview'
    const surfaceBg =
      theme === 'dark'
        ? `rgba(15, 23, 42, ${surfaceAlpha})`
        : `rgba(255, 255, 255, ${surfaceAlpha})`

    let checkboxRenderCounter = 0

    return (
      <div
        ref={containerRef}
        className="pj-surface-transition relative flex h-full w-full min-h-0 overflow-hidden"
        style={{ backgroundColor: surfaceBg }}
      >
        <div
          ref={editorHostRef}
          className={`h-full min-w-0 select-text ${
            !showEditor
              ? 'hidden'
              : showPreview
                ? 'w-1/2 border-r border-slate-200/80 dark:border-slate-700/80'
                : 'w-full'
          }`}
        />

        {/* Bear/Notion-style floating selection micro-toolbar */}
        {showEditor && selPopover && (
          <div
            onMouseDown={(e) => e.preventDefault()}
            style={{ left: selPopover.left, top: selPopover.top }}
            className="absolute z-30 -translate-x-1/2 flex items-center gap-0.5 rounded-lg border border-slate-700/80 bg-slate-900/95 px-1 py-1 text-slate-100 shadow-lg backdrop-blur dark:border-slate-600 dark:bg-slate-800/95"
          >
            <button
              type="button"
              onClick={() => applyAction('bold')}
              title="加粗 / 取消加粗 (Ctrl/Cmd+B)"
              className="p-1 rounded hover:bg-slate-700 transition-colors"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyAction('italic')}
              title="斜体 / 取消斜体 (Ctrl/Cmd+I)"
              className="p-1 rounded hover:bg-slate-700 transition-colors"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyAction('strike')}
              title="删除线 (Ctrl/Cmd+Shift+X)"
              className="p-1 rounded hover:bg-slate-700 transition-colors"
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyAction('code')}
              title="行内代码 (Ctrl/Cmd+`)"
              className="p-1 rounded hover:bg-slate-700 transition-colors"
            >
              <Code className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyAction('link')}
              title="插入超链接"
              className="p-1 rounded hover:bg-slate-700 transition-colors"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {showPreview && (
          <div
            className={`h-full overflow-y-auto px-6 py-5 select-text text-slate-900 dark:text-slate-100 ${
              showEditor ? 'w-1/2' : 'w-full max-w-3xl mx-auto'
            }`}
          >
            <article className="markdown-preview">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  pre: ({ children }) => {
                    const child = React.Children.toArray(children)[0]
                    if (
                      React.isValidElement<{ className?: string; children?: React.ReactNode }>(
                        child
                      ) &&
                      typeof child.props.className === 'string' &&
                      child.props.className.includes('language-mermaid')
                    ) {
                      const code = String(child.props.children ?? '').trim()
                      return (
                        <MermaidPreviewBlock
                          code={code}
                          theme={theme}
                          onOpenVisualEditor={onOpenFlowchart}
                        />
                      )
                    }
                    return <pre>{children}</pre>
                  },
                  a: ({ href, children, ...props }) => (
                    <a
                      {...props}
                      href={href}
                      onClick={(e) => {
                        e.preventDefault()
                        if (href) onOpenExternal(href)
                      }}
                    >
                      {children}
                    </a>
                  ),
                  input: ({ type, checked, ...props }) => {
                    if (type === 'checkbox') {
                      const idx = checkboxRenderCounter
                      checkboxRenderCounter += 1
                      return (
                        <input
                          {...props}
                          type="checkbox"
                          checked={Boolean(checked)}
                          onChange={() => toggleTaskCheckboxAtIndex(idx)}
                        />
                      )
                    }
                    return <input type={type} checked={checked} {...props} />
                  }
                }}
              >
                {value}
              </ReactMarkdown>
            </article>
          </div>
        )}
      </div>
    )
  }
)

MarkdownEditor.displayName = 'MarkdownEditor'

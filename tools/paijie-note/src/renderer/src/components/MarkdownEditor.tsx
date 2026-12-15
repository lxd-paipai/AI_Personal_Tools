import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import { EditorState, Compartment } from '@codemirror/state'
import {
  EditorView,
  keymap,
  highlightActiveLine,
  placeholder as cmPlaceholder,
  drawSelection
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { HighlightStyle, syntaxHighlighting, bracketMatching } from '@codemirror/language'
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search'
import { tags } from '@lezer/highlight'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { MarkdownSubMode, ThemeMode } from '@shared/types'

export interface MarkdownEditorHandle {
  applyFormat: (action: 'heading' | 'bold' | 'list' | 'checkbox' | 'code') => void
  focus: () => void
}

interface MarkdownEditorProps {
  value: string
  onChange: (value: string) => void
  subMode: MarkdownSubMode
  theme: ThemeMode
  surfaceAlpha: number
  onOpenExternal: (url: string) => void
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
        backgroundColor: isDark ? 'rgba(30, 41, 59, 0.55)' : 'rgba(241, 245, 249, 0.72)'
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
        backgroundColor: isDark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(37, 99, 235, 0.18)'
      },
      '.cm-placeholder': {
        color: isDark ? '#64748b' : '#64748b'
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

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(
  ({ value, onChange, subMode, theme, surfaceAlpha, onOpenExternal }, ref) => {
    const editorHostRef = useRef<HTMLDivElement>(null)
    const viewRef = useRef<EditorView | null>(null)
    const onChangeRef = useRef(onChange)
    onChangeRef.current = onChange

    const themeCompartment = useMemo(() => new Compartment(), [])
    const highlightCompartment = useMemo(() => new Compartment(), [])

    const toggleWrap = (view: EditorView, prefix: string, suffix: string, fallback: string) => {
      const { from, to } = view.state.selection.main
      const selected = view.state.sliceDoc(from, to) || fallback
      const insert = `${prefix}${selected}${suffix}`
      view.dispatch({
        changes: { from, to, insert },
        selection: {
          anchor: from + prefix.length,
          head: from + prefix.length + selected.length
        }
      })
      view.focus()
    }

    const insertLinePrefix = (view: EditorView, prefix: string) => {
      const { from } = view.state.selection.main
      const line = view.state.doc.lineAt(from)
      const insert = line.text.startsWith(prefix) ? line.text.slice(prefix.length) : `${prefix}${line.text}`
      view.dispatch({
        changes: { from: line.from, to: line.to, insert },
        selection: { anchor: line.from + insert.length }
      })
      view.focus()
    }

    useImperativeHandle(ref, () => ({
      applyFormat: (action) => {
        const view = viewRef.current
        if (!view) return
        if (action === 'bold') toggleWrap(view, '**', '**', '加粗文字')
        if (action === 'code') toggleWrap(view, '`', '`', 'code')
        if (action === 'heading') insertLinePrefix(view, '## ')
        if (action === 'list') insertLinePrefix(view, '- ')
        if (action === 'checkbox') insertLinePrefix(view, '- [ ] ')
      },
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
            toggleWrap(view, '**', '**', '加粗文字')
            return true
          }
        },
        {
          key: 'Mod-i',
          run: (view) => {
            toggleWrap(view, '*', '*', '斜体文字')
            return true
          }
        },
        {
          key: 'Mod-`',
          run: (view) => {
            toggleWrap(view, '`', '`', 'code')
            return true
          }
        }
      ])

      const state = EditorState.create({
        doc: value,
        extensions: [
          history(),
          drawSelection(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          bracketMatching(),
          EditorView.lineWrapping,
          cmPlaceholder('开始记录你的想法... 支持标准 Markdown 语法，随时切换思维导图模式'),
          markdown({ base: markdownLanguage, codeLanguages: languages }),
          themeCompartment.of(createEditorTheme(isDark)),
          highlightCompartment.of(syntaxHighlighting(createHighlightStyle(isDark))),
          customKeymap,
          keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString())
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
        const match = line.match(/^([ \t]*(?:[-*+]|\d+[.)])\s+)\[( |x|X)\](.*)$/)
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
        className="pj-surface-transition flex h-full w-full min-h-0 overflow-hidden"
        style={{ backgroundColor: surfaceBg }}
      >
        <div
          ref={editorHostRef}
          className={`h-full min-w-0 select-text ${
            !showEditor ? 'hidden' : showPreview ? 'w-1/2 border-r border-slate-200/80 dark:border-slate-700/80' : 'w-full'
          }`}
        />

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

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'

export interface CommandItem {
  id: string
  group: string
  title: string
  subtitle?: string
  shortcut?: string
  icon?: React.ReactNode
  keywords?: string
  action: () => void
}

interface CommandPaletteProps {
  open: boolean
  items: CommandItem[]
  onClose: () => void
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, items, onClose }) => {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((item) => {
      const hay = `${item.title} ${item.subtitle || ''} ${item.group} ${item.keywords || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [items, query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    if (!open) return
    const activeEl = listRef.current?.querySelector(`[data-cmd-idx="${activeIndex}"]`)
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ block: 'nearest' })
    }
  }, [activeIndex, open])

  if (!open) return null

  const runItem = (item: CommandItem | undefined) => {
    if (!item) return
    onClose()
    item.action()
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((prev) =>
        filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length
      )
    } else if (e.key === 'Enter') {
      e.preventDefault()
      runItem(filtered[activeIndex])
    }
  }

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-slate-900/35 backdrop-blur-[2px] px-4"
    >
      <div
        onKeyDown={handleKeyDown}
        className="w-full max-w-lg rounded-2xl border border-slate-200/90 bg-white text-slate-800 shadow-2xl overflow-hidden dark:border-slate-700/90 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入命令、视图、透明度或最近文件名..."
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400 select-text"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-400 dark:bg-slate-800">
            ESC
          </kbd>
        </div>

        <div ref={listRef} className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">未找到匹配的命令或文件</div>
          ) : (
            filtered.map((item, idx) => {
              const showGroup = idx === 0 || filtered[idx - 1].group !== item.group
              const isActive = idx === activeIndex
              return (
                <React.Fragment key={item.id}>
                  {showGroup && (
                    <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    data-cmd-idx={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => runItem(item)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-sky-300'
                        : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.icon && (
                        <span
                          className={`shrink-0 ${
                            isActive ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400'
                          }`}
                        >
                          {item.icon}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{item.title}</div>
                        {item.subtitle && (
                          <div className="text-[10px] text-slate-400 truncate">{item.subtitle}</div>
                        )}
                      </div>
                    </div>
                    {item.shortcut && (
                      <kbd className="px-1.5 py-0.5 rounded bg-slate-100/90 border border-slate-200/80 font-mono text-[10px] text-slate-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400 shrink-0">
                        {item.shortcut}
                      </kbd>
                    )}
                  </button>
                </React.Fragment>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

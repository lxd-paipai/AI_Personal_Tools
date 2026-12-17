import React, { useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { BookOpen, FileText, Keyboard, X } from 'lucide-react'
import { DEFAULT_WELCOME_NOTE } from '@renderer/lib/defaultNote'

interface HelpModalProps {
  open: boolean
  platform: string
  onClose: () => void
  onLoadWelcomeNote: () => void
  onOpenExternal: (url: string) => void
}

type HelpTab = 'guide' | 'shortcuts'

export const HelpModal: React.FC<HelpModalProps> = ({
  open,
  platform,
  onClose,
  onLoadWelcomeNote,
  onOpenExternal
}) => {
  const [tab, setTab] = useState<HelpTab>('guide')
  const isMac = platform === 'darwin'
  const mod = isMac ? '⌘' : 'Ctrl'
  const alt = isMac ? '⌥' : 'Alt'
  const shift = isMac ? '⇧' : 'Shift'

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) return null

  const shortcutGroups = [
    {
      title: '窗口与悬浮控制',
      items: [
        { label: '打开快捷命令面板', keys: `${mod} + K` },
        { label: '切换专注模式（隐藏工具栏与状态栏）', keys: `${mod} + ${shift} + F` },
        { label: '全局呼出 / 隐藏窗口', keys: `${mod} + ${alt} + P` },
        { label: '切换窗口置顶', keys: `${mod} + ${shift} + T` },
        { label: '打开 / 关闭快速上手', keys: `F1 或 ${mod} + /` }
      ]
    },
    {
      title: '模式切换、导图与流程图',
      items: [
        { label: '快速切换 Markdown / 思维导图', keys: `${mod} + M` },
        { label: 'Markdown / 导图 / 流程图 / 双栏视图', keys: `${mod} + 1 / 2 / 3 / 4` },
        { label: '导图新增子节点 / 同级节点', keys: 'Tab / Enter' },
        { label: '导图直接覆写节点文字', keys: '选中节点直接打字（支持中文输入法）' },
        { label: '导图微调节点文字 / 取消编辑', keys: 'Space / F2 / 双击 · Esc 取消' },
        { label: '导图 / 流程图删除选中元素', keys: 'Delete / Backspace' },
        { label: '流程图改字 / 连线条件', keys: '双击节点改字 · 拖圆点连线 · 双击连线改条件' }
      ]
    },
    {
      title: '文件与 Markdown 编辑',
      items: [
        { label: '新建 / 打开本地文件', keys: `${mod} + N / O` },
        { label: '保存 / 另存为', keys: `${mod} + S / ${mod} + ${shift} + S` },
        { label: '加粗 / 斜体 / 删除线 / 行内代码', keys: `${mod} + B / I / ${shift}+X / \`` }
      ]
    }
  ]

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
    >
      <div className="flex flex-col w-full max-w-xl max-h-[82vh] rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-2xl overflow-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center shadow-sm">
              <span className="text-xs font-bold text-white leading-none">派</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">派捷笔记 · 快速上手</h2>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 text-blue-600 dark:bg-blue-950/70 dark:text-sky-300">
                  v0.4.0
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setTab('guide')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  tab === 'guide'
                    ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-700 dark:text-sky-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>使用指南</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('shortcuts')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  tab === 'shortcuts'
                    ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-700 dark:text-sky-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>快捷键</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              title="关闭 (Esc)"
              className="p-1 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 select-text">
          {tab === 'guide' ? (
            <article className="markdown-preview text-[13.5px]">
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
                  )
                }}
              >
                {DEFAULT_WELCOME_NOTE}
              </ReactMarkdown>
            </article>
          ) : (
            <div className="space-y-4">
              {shortcutGroups.map((group) => (
                <div key={group.title}>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    {group.title}
                  </div>
                  <div className="rounded-xl border border-slate-200/80 divide-y divide-slate-100 dark:border-slate-800 dark:divide-slate-800">
                    {group.items.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <span className="text-slate-700 dark:text-slate-200">{item.label}</span>
                        <kbd className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 shrink-0">
                          {item.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-950/60">
          <button
            type="button"
            onClick={onLoadWelcomeNote}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-sky-300 dark:hover:bg-blue-900/60 transition-colors"
            title="将快速上手示例载入编辑区，便于亲自测试双模式联动"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>载入快速上手示例笔记</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors"
          >
            知道了
          </button>
        </div>
      </div>
    </div>
  )
}

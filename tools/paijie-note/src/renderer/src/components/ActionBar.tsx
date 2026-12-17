import React, { useEffect, useRef, useState } from 'react'
import {
  Bold,
  CheckSquare,
  Code,
  Download,
  Eye,
  FilePlus2,
  FolderOpen,
  Heading2,
  History,
  List,
  PanelLeft,
  Save,
  SaveAll,
  Sparkles,
  SquarePen,
  Trash2
} from 'lucide-react'
import type { MarkdownSubMode, MindMapDirection, ViewMode } from '@shared/types'

interface ActionBarProps {
  viewMode: ViewMode
  markdownSubMode: MarkdownSubMode
  livePreview: boolean
  mindMapDirection: MindMapDirection
  autoSave: boolean
  recentFiles: string[]
  isDirty: boolean
  onNewFile: () => void
  onOpenFile: () => void
  onOpenRecent: (filePath: string) => void
  onRemoveRecent: (filePath: string) => void
  onSave: () => void
  onSaveAs: () => void
  onToggleAutoSave: () => void
  onToggleLivePreview: () => void
  onMarkdownSubModeChange: (mode: MarkdownSubMode) => void
  onFormatMarkdown: (action: 'heading' | 'bold' | 'list' | 'checkbox' | 'code') => void
  onMindMapDirectionChange: (dir: MindMapDirection) => void
  onExportDiagram: (format: 'png' | 'svg') => void
}

function getBaseName(filePath: string): string {
  const parts = filePath.split(/[/\\]/)
  return parts[parts.length - 1] || filePath
}

export const ActionBar: React.FC<ActionBarProps> = ({
  viewMode,
  markdownSubMode,
  livePreview,
  mindMapDirection,
  autoSave,
  recentFiles,
  isDirty,
  onNewFile,
  onOpenFile,
  onOpenRecent,
  onRemoveRecent,
  onSave,
  onSaveAs,
  onToggleAutoSave,
  onToggleLivePreview,
  onMarkdownSubModeChange,
  onFormatMarkdown,
  onMindMapDirectionChange,
  onExportDiagram
}) => {
  const [showRecent, setShowRecent] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const recentRef = useRef<HTMLDivElement>(null)
  const exportRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (recentRef.current && !recentRef.current.contains(e.target as Node)) {
        setShowRecent(false)
      }
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setShowExport(false)
      }
    }
    window.addEventListener('mousedown', onOutsideClick)
    return () => window.removeEventListener('mousedown', onOutsideClick)
  }, [])

  return (
    <div className="h-9 shrink-0 flex items-center justify-between gap-2 px-2.5 border-b border-slate-200/80 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
      {/* Left: File actions */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={onNewFile}
          title="新建笔记 (Ctrl/Cmd+N)"
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">新建</span>
        </button>

        <button
          type="button"
          onClick={onOpenFile}
          title="打开本地 Markdown 文件 (Ctrl/Cmd+O)"
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">打开</span>
        </button>

        {/* Recent files dropdown */}
        <div className="relative" ref={recentRef}>
          <button
            type="button"
            onClick={() => setShowRecent((v) => !v)}
            title="最近打开的本地文件"
            className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">最近</span>
          </button>

          {showRecent && (
            <div className="absolute left-0 top-8 z-50 w-72 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-800">
              <div className="px-2 py-1 text-[11px] font-medium text-slate-400">最近文件</div>
              {recentFiles.length === 0 ? (
                <div className="px-2 py-4 text-center text-xs text-slate-400">暂无最近打开记录</div>
              ) : (
                recentFiles.map((path) => (
                  <div
                    key={path}
                    className="group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-700/70"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowRecent(false)
                        onOpenRecent(path)
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-100 truncate">
                        {getBaseName(path)}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">{path}</div>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onRemoveRecent(path)
                      }}
                      title="从最近列表移除"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-400 hover:text-red-500 transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onSave}
          title="保存 (Ctrl/Cmd+S)"
          className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs transition-colors ${
            isDirty
              ? 'text-blue-600 font-medium hover:bg-blue-50 dark:text-sky-400 dark:hover:bg-blue-950/50'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">保存</span>
        </button>

        <button
          type="button"
          onClick={onSaveAs}
          title="另存为 (Ctrl/Cmd+Shift+S)"
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <SaveAll className="w-3.5 h-3.5" />
          <span className="hidden md:inline">另存为</span>
        </button>
      </div>

      {/* Right: Contextual mode tools */}
      <div className="flex items-center gap-1.5">
        {viewMode === 'markdown' && (
          <>
            {markdownSubMode !== 'preview' && (
              <div className="hidden md:flex items-center gap-0.5 pr-1.5 border-r border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onFormatMarkdown('heading')}
                  title="插入二级标题"
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Heading2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onFormatMarkdown('bold')}
                  title="加粗 (Ctrl/Cmd+B)"
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onFormatMarkdown('list')}
                  title="无序列表"
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onFormatMarkdown('checkbox')}
                  title="待办清单"
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onFormatMarkdown('code')}
                  title="行内代码"
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Code className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {markdownSubMode !== 'preview' && (
              <button
                type="button"
                onClick={onToggleLivePreview}
                title={
                  livePreview
                    ? '实时排版已开：光标离开行自动隐藏 Markdown 语法符号（点击切回纯源码）'
                    : '点击开启类 Obsidian 实时排版（非当前行自动隐藏 # / ** 等符号）'
                }
                className={`hidden sm:flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] border transition-colors ${
                  livePreview
                    ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-sky-300'
                    : 'border-slate-200 text-slate-500 hover:text-slate-700 dark:border-slate-700 dark:text-slate-400'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>实时排版</span>
              </button>
            )}

            <div className="flex items-center bg-slate-100 dark:bg-slate-900 rounded-md p-0.5">
              {(
                [
                  { id: 'edit', label: '编辑', icon: <SquarePen className="w-3 h-3" /> },
                  { id: 'split', label: '预览', icon: <PanelLeft className="w-3 h-3" /> },
                  { id: 'preview', label: '阅读', icon: <Eye className="w-3 h-3" /> }
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => onMarkdownSubModeChange(sub.id)}
                  title={`Markdown ${sub.label}视图`}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] transition-colors ${
                    markdownSubMode === sub.id
                      ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-700 dark:text-sky-300'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {sub.icon}
                  <span>{sub.label}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {(viewMode === 'mindmap' || viewMode === 'split' || viewMode === 'flowchart') && (
          <>
            {(viewMode === 'mindmap' || viewMode === 'split') && (
              <div className="flex items-center bg-slate-100 dark:bg-slate-900 rounded-md p-0.5">
                {(
                  [
                    { id: 1 as MindMapDirection, label: '右向' },
                    { id: 2 as MindMapDirection, label: '双向' },
                    { id: 0 as MindMapDirection, label: '左向' }
                  ] as const
                ).map((dir) => (
                  <button
                    key={dir.id}
                    type="button"
                    onClick={() => onMindMapDirectionChange(dir.id)}
                    className={`px-2 py-0.5 rounded text-[11px] transition-colors ${
                      mindMapDirection === dir.id
                        ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-700 dark:text-sky-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {dir.label}
                  </button>
                ))}
              </div>
            )}

            <div className="relative" ref={exportRef}>
              <button
                type="button"
                onClick={() => setShowExport((v) => !v)}
                title={viewMode === 'flowchart' ? '导出流程图图片' : '导出思维导图图片'}
                className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">导出</span>
              </button>
              {showExport && (
                <div className="absolute right-0 top-8 z-50 w-36 rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setShowExport(false)
                      onExportDiagram('png')
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    导出 PNG 图片
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExport(false)
                      onExportDiagram('svg')
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    导出 SVG 矢量图
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {/* Auto-save toggle */}
        <button
          type="button"
          onClick={onToggleAutoSave}
          title={autoSave ? '已开启自动保存（绑定本地文件后自动落盘）' : '自动保存已关闭（需手动 Ctrl/Cmd+S）'}
          className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
            autoSave
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
              : 'border-slate-200 text-slate-400 hover:text-slate-600 dark:border-slate-700 dark:text-slate-500'
          }`}
        >
          自动保存{autoSave ? '开' : '关'}
        </button>
      </div>
    </div>
  )
}

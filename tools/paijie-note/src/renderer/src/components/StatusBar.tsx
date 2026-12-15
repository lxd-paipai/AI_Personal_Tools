import React from 'react'
import { FolderSearch } from 'lucide-react'

interface StatusBarProps {
  filePath: string | null
  isDirty: boolean
  saveMessage: string | null
  charCount: number
  lineCount: number
  nodeCount: number
  platform: string
  onRevealFile: () => void
}

export const StatusBar: React.FC<StatusBarProps> = ({
  filePath,
  isDirty,
  saveMessage,
  charCount,
  lineCount,
  nodeCount,
  platform,
  onRevealFile
}) => {
  const isMac = platform === 'darwin'
  const hotkeyLabel = isMac ? '⌘⌥P 呼出/隐藏' : 'Ctrl+Alt+P 呼出/隐藏'

  return (
    <footer className="h-6 shrink-0 flex items-center justify-between gap-2 px-3 border-t border-slate-200/80 bg-slate-50 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
      <div className="flex items-center gap-1.5 min-w-0">
        {filePath ? (
          <button
            type="button"
            onClick={onRevealFile}
            title="在系统文件夹中显示该文件"
            className="flex items-center gap-1 min-w-0 hover:text-blue-600 dark:hover:text-sky-400 transition-colors"
          >
            <FolderSearch className="w-3 h-3 shrink-0" />
            <span className="truncate">{filePath}</span>
          </button>
        ) : (
          <span className="truncate">临时草稿模式（已自动本地留存，按 {isMac ? '⌘S' : 'Ctrl+S'} 保存为 .md 文件）</span>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0 tabular-nums">
        {saveMessage ? (
          <span className="text-emerald-600 dark:text-emerald-400 font-medium">{saveMessage}</span>
        ) : (
          <span className={isDirty ? 'text-amber-600 dark:text-amber-400' : ''}>
            {isDirty ? '未保存' : filePath ? '已保存' : '草稿已留存'}
          </span>
        )}
        <span className="hidden sm:inline">{charCount} 字</span>
        <span className="hidden md:inline">{lineCount} 行</span>
        <span className="hidden md:inline">{nodeCount} 节点</span>
        <span className="hidden lg:inline text-slate-400 dark:text-slate-500">{hotkeyLabel}</span>
      </div>
    </footer>
  )
}

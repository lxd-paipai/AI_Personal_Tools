import React, { useEffect, useRef, useState } from 'react'
import {
  Columns2,
  Command,
  Droplets,
  FileText,
  Focus,
  HelpCircle,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Network,
  Pin,
  PinOff,
  Sun,
  Workflow,
  X
} from 'lucide-react'
import type { OpacityMode, ThemeMode, ViewMode } from '@shared/types'

interface TitleBarProps {
  fileName: string
  filePath: string | null
  isDirty: boolean
  viewMode: ViewMode
  alwaysOnTop: boolean
  opacity: number
  opacityMode: OpacityMode
  autoDimOnBlur: boolean
  focusMode: boolean
  theme: ThemeMode
  isMaximized: boolean
  platform: string
  onViewModeChange: (mode: ViewMode) => void
  onToggleAlwaysOnTop: () => void
  onOpacityChange: (value: number) => void
  onOpacityModeChange: (mode: OpacityMode) => void
  onAutoDimChange: (enabled: boolean) => void
  onToggleFocusMode: () => void
  onOpenCommandPalette: () => void
  onToggleTheme: () => void
  onOpenHelp: () => void
  onMinimize: () => void
  onToggleMaximize: () => void
  onClose: () => void
}

export const TitleBar: React.FC<TitleBarProps> = ({
  fileName,
  filePath,
  isDirty,
  viewMode,
  alwaysOnTop,
  opacity,
  opacityMode,
  autoDimOnBlur,
  focusMode,
  theme,
  isMaximized,
  platform,
  onViewModeChange,
  onToggleAlwaysOnTop,
  onOpacityChange,
  onOpacityModeChange,
  onAutoDimChange,
  onToggleFocusMode,
  onOpenCommandPalette,
  onToggleTheme,
  onOpenHelp,
  onMinimize,
  onToggleMaximize,
  onClose
}) => {
  const [showOpacityPopover, setShowOpacityPopover] = useState(false)
  const popoverRef = useRef<HTMLDivElement>(null)
  const isMac = platform === 'darwin'

  useEffect(() => {
    if (!showOpacityPopover) return
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShowOpacityPopover(false)
      }
    }
    window.addEventListener('mousedown', handleClickOutside)
    return () => window.removeEventListener('mousedown', handleClickOutside)
  }, [showOpacityPopover])

  const viewItems: Array<{ id: ViewMode; label: string; icon: React.ReactNode; title: string }> = [
    {
      id: 'markdown',
      label: 'Markdown',
      icon: <FileText className="w-3.5 h-3.5" />,
      title: 'Markdown 模式 (Ctrl/Cmd+1)'
    },
    {
      id: 'mindmap',
      label: '导图',
      icon: <Network className="w-3.5 h-3.5" />,
      title: '思维导图模式 (Ctrl/Cmd+2)'
    },
    {
      id: 'flowchart',
      label: '流程图',
      icon: <Workflow className="w-3.5 h-3.5" />,
      title: '可视化流程图模式，双向同步 Mermaid 代码块 (Ctrl/Cmd+3)'
    },
    {
      id: 'split',
      label: '双栏',
      icon: <Columns2 className="w-3.5 h-3.5" />,
      title: 'Markdown + 思维导图双栏联动 (Ctrl/Cmd+4)'
    }
  ]

  const minPct = opacityMode === 'window' ? 35 : 10
  const presets = opacityMode === 'window' ? [50, 75, 90, 100] : [25, 50, 75, 100]
  const opacityActive = opacity < 1 || autoDimOnBlur

  return (
    <header
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('.app-no-drag')) return
        onToggleMaximize()
      }}
      className={`app-drag h-10 shrink-0 flex items-center justify-between gap-2 border-b px-2.5 transition-colors ${
        isMac ? 'pl-[76px]' : 'pl-3'
      } bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200`}
    >
      {/* Left: Brand & File Title */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <div
          className="w-5 h-5 rounded-md bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center shrink-0 shadow-sm"
          title="派捷笔记"
        >
          <span className="text-[11px] font-bold text-white leading-none">派</span>
        </div>
        <div className="flex items-center gap-1.5 min-w-0" title={filePath || '未命名笔记'}>
          <span className="text-xs font-semibold truncate">{fileName}</span>
          {isDirty && (
            <span
              className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
              title="有未保存的修改"
            />
          )}
        </div>
      </div>

      {/* Center: Mode Switcher */}
      <div className="app-no-drag flex items-center bg-slate-200/70 dark:bg-slate-800 p-0.5 rounded-lg shrink-0">
        {viewItems.map((item) => {
          const active = viewMode === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onViewModeChange(item.id)}
              title={item.title}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                active
                  ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-700 dark:text-sky-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {item.icon}
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          )
        })}
      </div>

      {/* Right: Command, Focus, Opacity, Pin, Theme, Help & Window Controls */}
      <div className="app-no-drag flex items-center gap-1 flex-1 justify-end">
        {/* Command Palette Trigger */}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          title={`命令面板 (${isMac ? '⌘K' : 'Ctrl+K'})`}
          className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-md text-xs text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"
        >
          <Command className="w-3.5 h-3.5" />
          <span className="hidden lg:inline text-[11px] font-mono opacity-80">
            {isMac ? '⌘K' : 'Ctrl+K'}
          </span>
        </button>

        {/* Focus Mode Toggle */}
        <button
          type="button"
          onClick={onToggleFocusMode}
          title={
            focusMode
              ? `退出专注模式 (${isMac ? '⌘⇧F' : 'Ctrl+Shift+F'})`
              : `专注模式：隐藏工具条与状态栏 (${isMac ? '⌘⇧F' : 'Ctrl+Shift+F'})`
          }
          className={`p-1.5 rounded-md transition-colors ${
            focusMode
              ? 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200/80 dark:bg-indigo-500/25 dark:text-indigo-300'
              : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <Focus className="w-3.5 h-3.5" />
        </button>

        {/* Opacity control */}
        <div className="relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setShowOpacityPopover((v) => !v)}
            title={
              opacityMode === 'background'
                ? `背景不透明度 ${Math.round(opacity * 100)}%（顶栏与笔记内容保持清晰）`
                : `整窗不透明度 ${Math.round(opacity * 100)}%`
            }
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs transition-colors ${
              opacityActive
                ? 'bg-blue-50 text-blue-600 hover:bg-blue-100/80 dark:bg-blue-950/60 dark:text-sky-300 dark:hover:bg-blue-900/60'
                : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Droplets className="w-3.5 h-3.5" />
            <span className="hidden md:inline tabular-nums">{Math.round(opacity * 100)}%</span>
          </button>

          {showOpacityPopover && (
            <div className="absolute right-0 top-9 z-50 w-64 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-700 dark:bg-slate-800">
              {/* Dual Mode Switcher */}
              <div className="flex items-center bg-slate-100 dark:bg-slate-900 p-0.5 rounded-lg mb-3">
                <button
                  type="button"
                  onClick={() => onOpacityModeChange('background')}
                  className={`flex-1 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    opacityMode === 'background'
                      ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-700 dark:text-sky-300'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  仅背景透明
                </button>
                <button
                  type="button"
                  onClick={() => onOpacityModeChange('window')}
                  className={`flex-1 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    opacityMode === 'window'
                      ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-700 dark:text-sky-300'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  整窗透明
                </button>
              </div>

              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {opacityMode === 'background' ? '编辑区背景不透明度' : '整窗不透明度'}
                </span>
                <span className="tabular-nums font-semibold text-blue-600 dark:text-sky-400">
                  {Math.round(opacity * 100)}%
                </span>
              </div>

              <input
                type="range"
                min={minPct}
                max={100}
                step={5}
                value={Math.max(minPct, Math.round(opacity * 100))}
                onChange={(e) => onOpacityChange(Number(e.target.value) / 100)}
                className="w-full accent-blue-600 cursor-pointer"
              />

              <div className="flex justify-between mt-2 gap-1">
                {presets.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => onOpacityChange(pct / 100)}
                    className={`flex-1 py-0.5 rounded text-[11px] border transition-colors ${
                      Math.round(opacity * 100) === pct
                        ? 'border-blue-500 bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-sky-300'
                        : 'border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-700'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>

              <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-400 leading-relaxed">
                {opacityMode === 'background'
                  ? '顶部栏、文字与导图节点保持 100% 清晰，仅空白背景透明。'
                  : '整个窗口连同顶栏与文字一起淡化，适合全屏弱参考。'}
              </p>

              {/* Auto-dim on blur switch */}
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-700/80">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <div>
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      失焦自动半透
                    </div>
                    <div className="text-[10px] text-slate-400">
                      切去其他窗口降至 45%，切回立即恢复
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoDimOnBlur}
                    onClick={() => onAutoDimChange(!autoDimOnBlur)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      autoDimOnBlur ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        autoDimOnBlur ? 'translate-x-[18px]' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Always-on-Top Pin Button */}
        <button
          type="button"
          onClick={onToggleAlwaysOnTop}
          title={alwaysOnTop ? '已置顶（点击取消置顶 · Ctrl/Cmd+Shift+T）' : '固定到桌面最上层 (Ctrl/Cmd+Shift+T)'}
          className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-all ${
            alwaysOnTop
              ? 'bg-amber-100 text-amber-700 hover:bg-amber-200/80 dark:bg-amber-500/20 dark:text-amber-300 dark:hover:bg-amber-500/30'
              : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800'
          }`}
        >
          {alwaysOnTop ? <Pin className="w-3.5 h-3.5 fill-current" /> : <PinOff className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">{alwaysOnTop ? '已置顶' : '置顶'}</span>
        </button>

        {/* Theme Switch */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        {/* Quick Start & Shortcuts Help */}
        <button
          type="button"
          onClick={onOpenHelp}
          title="快速上手与快捷键 (F1)"
          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>

        {/* Custom Windows/Linux Window Buttons */}
        {!isMac && (
          <div className="flex items-center ml-1 pl-1 border-l border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onMinimize}
              title="最小化"
              className="p-1.5 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMaximize}
              title={isMaximized ? '还原窗口' : '最大化'}
              className="p-1.5 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              {isMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="关闭"
              className="p-1.5 rounded hover:bg-red-500 hover:text-white text-slate-600 dark:text-slate-300 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  )
}

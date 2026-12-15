import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, RefreshCw, Upload } from 'lucide-react'
import type {
  MarkdownSubMode,
  MindMapDirection,
  ThemeMode,
  ViewMode,
  WindowStateSnapshot
} from '@shared/types'
import { TitleBar } from './components/TitleBar'
import { ActionBar } from './components/ActionBar'
import { MarkdownEditor, type MarkdownEditorHandle } from './components/MarkdownEditor'
import { MindMapView, type MindMapViewHandle } from './components/MindMapView'
import { StatusBar } from './components/StatusBar'
import { HelpModal } from './components/HelpModal'
import { markdownToMindData } from './lib/markdownMindmap'
import { DEFAULT_WELCOME_NOTE } from './lib/defaultNote'

function fileNameFromPath(filePath: string | null): string {
  if (!filePath) return '未命名笔记.md'
  const parts = filePath.split(/[/\\]/)
  return parts[parts.length - 1] || '未命名笔记.md'
}

function rootFallbackTitle(fileName: string): string {
  return fileName.replace(/\.(md|markdown|mdown|txt)$/i, '') || '派捷笔记'
}

export default function App() {
  const [content, setContent] = useState<string>(DEFAULT_WELCOME_NOTE)
  const [savedContent, setSavedContent] = useState<string>(DEFAULT_WELCOME_NOTE)
  const [filePath, setFilePath] = useState<string | null>(null)
  const [recentFiles, setRecentFiles] = useState<string[]>([])

  const [viewMode, setViewMode] = useState<ViewMode>('markdown')
  const [markdownSubMode, setMarkdownSubMode] = useState<MarkdownSubMode>('edit')
  const [mindMapDirection, setMindMapDirection] = useState<MindMapDirection>(1)
  const [theme, setTheme] = useState<ThemeMode>('light')
  const [autoSave, setAutoSave] = useState<boolean>(true)
  const [windowState, setWindowState] = useState<WindowStateSnapshot>({
    alwaysOnTop: true,
    opacity: 1,
    opacityMode: 'background',
    autoDimOnBlur: false,
    isFocused: true,
    isMaximized: false,
    platform: 'win32'
  })

  const [ready, setReady] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [externalUpdate, setExternalUpdate] = useState<{
    filePath: string
    content: string
  } | null>(null)

  const editorRef = useRef<MarkdownEditorHandle>(null)
  const mindMapRef = useRef<MindMapViewHandle>(null)
  const toastTimerRef = useRef<number | null>(null)
  const saveMsgTimerRef = useRef<number | null>(null)

  const isDirty = content !== savedContent
  const fileName = fileNameFromPath(filePath)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400)
  }, [])

  const flashSaved = useCallback((msg = '已保存') => {
    setSaveMessage(msg)
    if (saveMsgTimerRef.current) window.clearTimeout(saveMsgTimerRef.current)
    saveMsgTimerRef.current = window.setTimeout(() => setSaveMessage(null), 1800)
  }, [])

  // Apply dark mode class to root document
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark') {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
  }, [theme])

  // Load persisted initial state from main process
  useEffect(() => {
    let mounted = true
    window.paijieAPI
      .getInitialState()
      .then((payload) => {
        if (!mounted) return
        const { settings, windowState: ws, initialFile } = payload
        setWindowState(ws)
        setTheme(settings.theme)
        setViewMode(settings.viewMode)
        setMarkdownSubMode(settings.markdownSubMode)
        setMindMapDirection(settings.mindMapDirection)
        setAutoSave(settings.autoSave)
        setRecentFiles(settings.recentFiles)

        if (initialFile) {
          setFilePath(initialFile.filePath)
          setContent(initialFile.content)
          setSavedContent(initialFile.content)
        } else if (settings.draftContent !== null) {
          setFilePath(null)
          setContent(settings.draftContent)
          setSavedContent(settings.draftContent)
        } else {
          setFilePath(null)
          setContent(DEFAULT_WELCOME_NOTE)
          setSavedContent(DEFAULT_WELCOME_NOTE)
        }
        setReady(true)
      })
      .catch(() => {
        if (mounted) setReady(true)
      })
    return () => {
      mounted = false
    }
  }, [])

  const contentRef = useRef(content)
  contentRef.current = content
  const savedContentRef = useRef(savedContent)
  savedContentRef.current = savedContent
  const filePathRef = useRef(filePath)
  filePathRef.current = filePath
  const isDirtyRef = useRef(isDirty)
  isDirtyRef.current = isDirty
  const autoSaveRef = useRef(autoSave)
  autoSaveRef.current = autoSave

  const updateContent = useCallback((next: string) => {
    contentRef.current = next
    isDirtyRef.current = next !== savedContentRef.current
    setContent(next)
  }, [])

  const flushPendingSave = useCallback(async () => {
    mindMapRef.current?.commitPendingEdit()
    const currentPath = filePathRef.current
    const currentText = contentRef.current
    if (!currentPath) {
      await window.paijieAPI.saveDraft(currentText)
      return
    }
    if (autoSaveRef.current && isDirtyRef.current) {
      const res = await window.paijieAPI.saveFile(currentPath, currentText)
      if (res.ok) {
        setSavedContent(currentText)
      }
    }
  }, [])

  // Subscribe to window state updates (and flush pending edits on blur for zero-loss saving)
  useEffect(() => {
    return window.paijieAPI.onWindowStateChange((next) => {
      setWindowState((prev) => {
        if (prev.isFocused && !next.isFocused) {
          void flushPendingSave()
        }
        return next
      })
    })
  }, [flushPendingSave])

  // Flush pending edits before page/window unload
  useEffect(() => {
    const onBeforeUnload = () => {
      void flushPendingSave()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [flushPendingSave])

  // Subscribe to external file changes
  useEffect(() => {
    return window.paijieAPI.onExternalFileChange((evt) => {
      if (evt.filePath === filePath && evt.content !== content) {
        setExternalUpdate(evt)
      }
    })
  }, [filePath, content])

  const openFileByPath = useCallback(
    async (targetPath: string) => {
      if (isDirty && filePath) {
        const confirmed = window.confirm('当前文件有未保存的修改，是否放弃修改并打开新文件？')
        if (!confirmed) return
      }
      const res = await window.paijieAPI.readFile(targetPath)
      if (!res.ok || res.content === undefined || !res.filePath) {
        showToast(res.error || '打开文件失败')
        return
      }
      setFilePath(res.filePath)
      setContent(res.content)
      setSavedContent(res.content)
      setExternalUpdate(null)
      setRecentFiles((prev) => [res.filePath!, ...prev.filter((p) => p !== res.filePath)].slice(0, 10))
      flashSaved('已打开文件')
    },
    [filePath, isDirty, showToast, flashSaved]
  )

  // Open file invoked from OS file association / second-instance
  useEffect(() => {
    return window.paijieAPI.onOpenFileFromOS((targetPath) => {
      openFileByPath(targetPath)
    })
  }, [openFileByPath])

  const handleNewFile = useCallback(() => {
    if (isDirty && filePath) {
      const confirmed = window.confirm('当前文件有未保存的修改，确定新建空白笔记吗？')
      if (!confirmed) return
    }
    const starter = '# 未命名笔记\n\n- 记录你的第一条想法\n'
    setFilePath(null)
    setContent(starter)
    setSavedContent('')
    setExternalUpdate(null)
    window.paijieAPI.updateSettings({ lastFilePath: null })
    window.paijieAPI.saveDraft(starter)
  }, [filePath, isDirty])

  const handleLoadWelcomeNote = useCallback(() => {
    if (isDirty && filePath) {
      const confirmed = window.confirm('当前文件有未保存的修改，确定载入快速上手示例笔记吗？')
      if (!confirmed) return
    }
    setFilePath(null)
    setContent(DEFAULT_WELCOME_NOTE)
    setSavedContent(DEFAULT_WELCOME_NOTE)
    setExternalUpdate(null)
    setHelpOpen(false)
    window.paijieAPI.updateSettings({ lastFilePath: null })
    window.paijieAPI.saveDraft(DEFAULT_WELCOME_NOTE)
    flashSaved('已载入快速上手示例')
  }, [filePath, isDirty, flashSaved])

  const handleOpenFileDialog = useCallback(async () => {
    if (isDirty && filePath) {
      const confirmed = window.confirm('当前文件有未保存的修改，是否放弃修改并打开其他文件？')
      if (!confirmed) return
    }
    const res = await window.paijieAPI.openFileDialog()
    if (res.canceled) return
    if (!res.ok || res.content === undefined || !res.filePath) {
      showToast(res.error || '打开文件失败')
      return
    }
    setFilePath(res.filePath)
    setContent(res.content)
    setSavedContent(res.content)
    setExternalUpdate(null)
    setRecentFiles((prev) => [res.filePath!, ...prev.filter((p) => p !== res.filePath)].slice(0, 10))
    flashSaved('已加载')
  }, [filePath, isDirty, showToast, flashSaved])

  const handleSaveAs = useCallback(async () => {
    const firstHeading = content.match(/^#\s+(.+)$/m)?.[1]?.trim()
    const suggested = filePath ? fileName : firstHeading || '派捷笔记'
    const res = await window.paijieAPI.saveFileAs(content, suggested)
    if (res.canceled) return
    if (!res.ok || !res.filePath) {
      showToast(res.error || '另存为失败')
      return
    }
    setFilePath(res.filePath)
    setSavedContent(content)
    setExternalUpdate(null)
    setRecentFiles((prev) => [res.filePath!, ...prev.filter((p) => p !== res.filePath)].slice(0, 10))
    window.paijieAPI.saveDraft(null)
    flashSaved('已另存为')
  }, [content, fileName, filePath, showToast, flashSaved])

  const handleSave = useCallback(async () => {
    mindMapRef.current?.commitPendingEdit()
    const latestContent = contentRef.current
    if (!filePath) {
      await handleSaveAs()
      return
    }
    const res = await window.paijieAPI.saveFile(filePath, latestContent)
    if (!res.ok) {
      showToast(res.error || '保存失败')
      return
    }
    setSavedContent(latestContent)
    setExternalUpdate(null)
    flashSaved('已保存')
  }, [filePath, handleSaveAs, showToast, flashSaved])

  // Auto-save bound local file (500ms) or persist untitled scratchpad draft (300ms)
  useEffect(() => {
    if (!ready) return
    if (!filePath) {
      const timer = window.setTimeout(() => {
        window.paijieAPI.saveDraft(content)
      }, 300)
      return () => window.clearTimeout(timer)
    }

    if (autoSave && isDirty) {
      const timer = window.setTimeout(async () => {
        const res = await window.paijieAPI.saveFile(filePath, content)
        if (res.ok) {
          setSavedContent(content)
          flashSaved('已自动保存')
        }
      }, 500)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [ready, filePath, content, autoSave, isDirty, flashSaved])

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    mindMapRef.current?.commitPendingEdit()
    setViewMode(mode)
    window.paijieAPI.updateSettings({ viewMode: mode })
  }, [])

  const handleToggleModeCycle = useCallback(() => {
    mindMapRef.current?.commitPendingEdit()
    setViewMode((prev) => {
      const next: ViewMode = prev === 'markdown' ? 'mindmap' : 'markdown'
      window.paijieAPI.updateSettings({ viewMode: next })
      return next
    })
  }, [])

  // Subscribe to menu / tray commands
  useEffect(() => {
    return window.paijieAPI.onMenuCommand((cmd) => {
      if (cmd === 'new-file') handleNewFile()
      else if (cmd === 'open-file') handleOpenFileDialog()
      else if (cmd === 'save-file') handleSave()
      else if (cmd === 'save-file-as') handleSaveAs()
      else if (cmd === 'toggle-mode') handleToggleModeCycle()
      else if (cmd === 'open-help') setHelpOpen(true)
    })
  }, [handleNewFile, handleOpenFileDialog, handleSave, handleSaveAs, handleToggleModeCycle])

  // Renderer keyboard shortcuts (works uniformly on Windows Ctrl and macOS Cmd)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault()
        setHelpOpen((v) => !v)
        return
      }
      const mod = e.metaKey || e.ctrlKey
      if (!mod) return
      const key = e.key.toLowerCase()

      if (key === '/') {
        e.preventDefault()
        setHelpOpen((v) => !v)
      } else if (key === 's' && e.shiftKey) {
        e.preventDefault()
        handleSaveAs()
      } else if (key === 's') {
        e.preventDefault()
        handleSave()
      } else if (key === 'o') {
        e.preventDefault()
        handleOpenFileDialog()
      } else if (key === 'n') {
        e.preventDefault()
        handleNewFile()
      } else if (key === 'm') {
        e.preventDefault()
        handleToggleModeCycle()
      } else if (key === 't' && e.shiftKey) {
        e.preventDefault()
        window.paijieAPI.setAlwaysOnTop(!windowState.alwaysOnTop)
      } else if (key === '1') {
        e.preventDefault()
        handleViewModeChange('markdown')
      } else if (key === '2') {
        e.preventDefault()
        handleViewModeChange('mindmap')
      } else if (key === '3') {
        e.preventDefault()
        handleViewModeChange('split')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    handleNewFile,
    handleOpenFileDialog,
    handleSave,
    handleSaveAs,
    handleToggleModeCycle,
    handleViewModeChange,
    windowState.alwaysOnTop
  ])

  const handleExportMindMap = useCallback(
    async (format: 'png' | 'svg') => {
      const data = await mindMapRef.current?.exportImage(format)
      if (!data) {
        showToast('导图导出失败，请稍后重试')
        return
      }
      const res = await window.paijieAPI.exportBinaryFile(data, rootFallbackTitle(fileName), format)
      if (res.canceled) return
      if (res.ok) {
        showToast(`已导出 ${res.fileName}`)
      } else {
        showToast(res.error || '导出失败')
      }
    },
    [fileName, showToast]
  )

  // Drag & drop local .md/.txt file to open
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingFile(true)
    }
  }

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return
    setIsDraggingFile(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDraggingFile(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const droppedPath = window.paijieAPI.getPathForDroppedFile(file)
    if (droppedPath) {
      openFileByPath(droppedPath)
    } else {
      showToast('无法获取拖入文件的本地路径')
    }
  }

  const stats = useMemo(() => {
    const charCount = content.replace(/\s/g, '').length
    const lineCount = content ? content.split('\n').length : 0
    const parsed = markdownToMindData(content, rootFallbackTitle(fileName))
    return { charCount, lineCount, nodeCount: parsed.nodeCount }
  }, [content, fileName])

  const effectiveBgAlpha = useMemo(() => {
    if (windowState.opacityMode === 'window') return 1
    if (windowState.autoDimOnBlur && !windowState.isFocused) {
      return Math.min(windowState.opacity, 0.45)
    }
    return windowState.opacity
  }, [
    windowState.opacityMode,
    windowState.autoDimOnBlur,
    windowState.isFocused,
    windowState.opacity
  ])

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative flex flex-col h-screen w-screen overflow-hidden bg-transparent text-slate-800 dark:text-slate-100 ${
        windowState.isMaximized
          ? 'rounded-none border-0'
          : 'rounded-xl border border-slate-300/85 dark:border-slate-700/90'
      }`}
    >
      <TitleBar
        fileName={fileName}
        filePath={filePath}
        isDirty={isDirty}
        viewMode={viewMode}
        alwaysOnTop={windowState.alwaysOnTop}
        opacity={windowState.opacity}
        opacityMode={windowState.opacityMode}
        autoDimOnBlur={windowState.autoDimOnBlur}
        theme={theme}
        isMaximized={windowState.isMaximized}
        platform={windowState.platform}
        onViewModeChange={handleViewModeChange}
        onToggleAlwaysOnTop={() => window.paijieAPI.setAlwaysOnTop(!windowState.alwaysOnTop)}
        onOpacityChange={(val) => window.paijieAPI.setOpacity(val)}
        onOpacityModeChange={(mode) => window.paijieAPI.setOpacityMode(mode)}
        onAutoDimChange={(enabled) => window.paijieAPI.setAutoDimOnBlur(enabled)}
        onToggleTheme={() => {
          const next: ThemeMode = theme === 'dark' ? 'light' : 'dark'
          setTheme(next)
          window.paijieAPI.updateSettings({ theme: next })
        }}
        onOpenHelp={() => setHelpOpen(true)}
        onMinimize={() => window.paijieAPI.minimizeWindow()}
        onToggleMaximize={() => window.paijieAPI.toggleMaximizeWindow()}
        onClose={async () => {
          await flushPendingSave()
          await window.paijieAPI.closeWindow()
        }}
      />

      <ActionBar
        viewMode={viewMode}
        markdownSubMode={markdownSubMode}
        mindMapDirection={mindMapDirection}
        autoSave={autoSave}
        recentFiles={recentFiles}
        isDirty={isDirty}
        onNewFile={handleNewFile}
        onOpenFile={handleOpenFileDialog}
        onOpenRecent={openFileByPath}
        onRemoveRecent={async (p) => {
          const next = await window.paijieAPI.removeRecentFile(p)
          setRecentFiles(next)
        }}
        onSave={handleSave}
        onSaveAs={handleSaveAs}
        onToggleAutoSave={() => {
          const next = !autoSave
          setAutoSave(next)
          window.paijieAPI.updateSettings({ autoSave: next })
        }}
        onMarkdownSubModeChange={(sub: MarkdownSubMode) => {
          setMarkdownSubMode(sub)
          window.paijieAPI.updateSettings({ markdownSubMode: sub })
        }}
        onFormatMarkdown={(action) => editorRef.current?.applyFormat(action)}
        onMindMapDirectionChange={(dir) => {
          setMindMapDirection(dir)
          window.paijieAPI.updateSettings({ mindMapDirection: dir })
        }}
        onExportMindMap={handleExportMindMap}
      />

      {/* External File Change Banner */}
      {externalUpdate && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-800 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>检测到该本地文件已在外部被修改，是否重新加载最新内容？</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setContent(externalUpdate.content)
                setSavedContent(externalUpdate.content)
                setExternalUpdate(null)
                flashSaved('已重新加载')
              }}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-amber-600 text-white hover:bg-amber-700"
            >
              <RefreshCw className="w-3 h-3" />
              <span>重新加载</span>
            </button>
            <button
              type="button"
              onClick={() => setExternalUpdate(null)}
              className="px-2 py-0.5 rounded hover:bg-amber-200/60 dark:hover:bg-amber-900"
            >
              忽略
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 flex overflow-hidden bg-transparent">
        {viewMode === 'markdown' && (
          <MarkdownEditor
            ref={editorRef}
            value={content}
            onChange={updateContent}
            subMode={markdownSubMode}
            theme={theme}
            surfaceAlpha={effectiveBgAlpha}
            onOpenExternal={(url) => window.paijieAPI.openExternal(url)}
          />
        )}

        {viewMode === 'mindmap' && (
          <MindMapView
            ref={mindMapRef}
            markdown={content}
            fallbackRootTitle={rootFallbackTitle(fileName)}
            direction={mindMapDirection}
            theme={theme}
            surfaceAlpha={effectiveBgAlpha}
            onMarkdownChange={updateContent}
          />
        )}

        {viewMode === 'split' && (
          <div className="flex h-full w-full min-h-0">
            <div className="w-[44%] min-w-[260px] h-full border-r border-slate-200/80 dark:border-slate-700/80">
              <MarkdownEditor
                ref={editorRef}
                value={content}
                onChange={updateContent}
                subMode="edit"
                theme={theme}
                surfaceAlpha={effectiveBgAlpha}
                onOpenExternal={(url) => window.paijieAPI.openExternal(url)}
              />
            </div>
            <div className="flex-1 min-w-0 h-full">
              <MindMapView
                ref={mindMapRef}
                markdown={content}
                fallbackRootTitle={rootFallbackTitle(fileName)}
                direction={mindMapDirection}
                theme={theme}
                surfaceAlpha={effectiveBgAlpha}
                onMarkdownChange={updateContent}
              />
            </div>
          </div>
        )}
      </main>

      <StatusBar
        filePath={filePath}
        isDirty={isDirty}
        saveMessage={saveMessage}
        charCount={stats.charCount}
        lineCount={stats.lineCount}
        nodeCount={stats.nodeCount}
        platform={windowState.platform}
        onRevealFile={() => {
          if (filePath) window.paijieAPI.showItemInFolder(filePath)
        }}
      />

      {/* Drag & drop overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center bg-blue-500/15 backdrop-blur-[2px] border-2 border-dashed border-blue-500 m-2 rounded-xl">
          <Upload className="w-8 h-8 text-blue-600 dark:text-sky-400 mb-2" />
          <span className="text-sm font-semibold text-blue-700 dark:text-sky-300">
            松开以打开本地 Markdown 文件
          </span>
        </div>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-50 rounded-lg bg-slate-900/90 px-3.5 py-1.5 text-xs text-white shadow-lg dark:bg-slate-100/95 dark:text-slate-900">
          {toast}
        </div>
      )}

      <HelpModal
        open={helpOpen}
        platform={windowState.platform}
        onClose={() => setHelpOpen(false)}
        onLoadWelcomeNote={handleLoadWelcomeNote}
        onOpenExternal={(url) => window.paijieAPI.openExternal(url)}
      />
    </div>
  )
}

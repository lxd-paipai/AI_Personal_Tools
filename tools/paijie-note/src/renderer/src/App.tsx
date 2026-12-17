import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Columns2,
  Download,
  Droplets,
  FilePlus2,
  FileText,
  Focus,
  FolderOpen,
  HelpCircle,
  Moon,
  Network,
  Pin,
  RefreshCw,
  Save,
  SaveAll,
  Sparkles,
  Sun,
  Upload,
  Workflow
} from 'lucide-react'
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
import { FlowchartView, type FlowchartViewHandle } from './components/FlowchartView'
import { StatusBar } from './components/StatusBar'
import { HelpModal } from './components/HelpModal'
import { CommandPalette, type CommandItem } from './components/CommandPalette'
import { ConfirmDialog } from './components/ConfirmDialog'
import { estimateMarkdownNodeCount } from './lib/markdownMindmap'
import { DEFAULT_WELCOME_NOTE } from './lib/defaultNote'

function fileNameFromPath(filePath: string | null): string {
  if (!filePath) return '未命名笔记.md'
  const parts = filePath.split(/[/\\]/)
  return parts[parts.length - 1] || '未命名笔记.md'
}

function rootFallbackTitle(fileName: string): string {
  return fileName.replace(/\.(md|markdown|mdown|txt)$/i, '') || '派捷笔记'
}

interface PendingConfirmState {
  title: string
  message: string
  proceed: () => void | Promise<void>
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
  const [focusMode, setFocusMode] = useState<boolean>(false)
  const [livePreview, setLivePreview] = useState<boolean>(true)
  const [splitRatio, setSplitRatio] = useState<number>(44)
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
  const [commandOpen, setCommandOpen] = useState(false)
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmState | null>(null)
  const [externalUpdate, setExternalUpdate] = useState<{
    filePath: string
    content: string
  } | null>(null)

  const editorRef = useRef<MarkdownEditorHandle>(null)
  const mindMapRef = useRef<MindMapViewHandle>(null)
  const flowchartRef = useRef<FlowchartViewHandle>(null)
  const splitContainerRef = useRef<HTMLDivElement>(null)
  const toastTimerRef = useRef<number | null>(null)
  const saveMsgTimerRef = useRef<number | null>(null)
  const prevFocusedRef = useRef<boolean>(true)

  const isDirty = content !== savedContent
  const fileName = fileNameFromPath(filePath)
  const isMac = windowState.platform === 'darwin'
  const modKey = isMac ? '⌘' : 'Ctrl+'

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
        prevFocusedRef.current = ws.isFocused
        setWindowState(ws)
        setTheme(settings.theme)
        setViewMode(settings.viewMode)
        setMarkdownSubMode(settings.markdownSubMode)
        setMindMapDirection(settings.mindMapDirection)
        setAutoSave(settings.autoSave)
        setFocusMode(Boolean(settings.focusMode))
        setLivePreview(settings.livePreview !== false)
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
  const externalUpdateRef = useRef(externalUpdate)
  externalUpdateRef.current = externalUpdate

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
    // Never overwrite external changes silently when a conflict banner is active
    if (externalUpdateRef.current) return
    if (autoSaveRef.current && isDirtyRef.current) {
      const res = await window.paijieAPI.saveFile(currentPath, currentText)
      if (res.ok) {
        savedContentRef.current = currentText
        isDirtyRef.current = false
        setSavedContent(currentText)
      }
    }
  }, [])

  // Subscribe to window state updates (side effect kept outside setState updater)
  useEffect(() => {
    return window.paijieAPI.onWindowStateChange((next) => {
      const wasFocused = prevFocusedRef.current
      prevFocusedRef.current = next.isFocused
      setWindowState(next)
      if (wasFocused && !next.isFocused) {
        void flushPendingSave()
      }
    })
  }, [flushPendingSave])

  // Reliably flush pending edits when main process initiates quit/close
  useEffect(() => {
    return window.paijieAPI.onRequestFlushBeforeQuit(async () => {
      try {
        await flushPendingSave()
      } finally {
        window.paijieAPI.notifyFlushComplete()
      }
    })
  }, [flushPendingSave])

  // Subscribe to external file changes ONCE using refs (no re-binding per keystroke)
  useEffect(() => {
    return window.paijieAPI.onExternalFileChange((evt) => {
      if (evt.filePath === filePathRef.current && evt.content !== contentRef.current) {
        setExternalUpdate(evt)
      }
    })
  }, [])

  /**
   * Guard destructive document switch:
   * - If auto-save is enabled, silently flush to disk first (zero interruption).
   * - If auto-save is disabled and file has unsaved changes, show our styled ConfirmDialog.
   */
  const runWithUnsavedGuard = useCallback(
    async (title: string, message: string, proceed: () => void | Promise<void>) => {
      mindMapRef.current?.commitPendingEdit()
      if (filePathRef.current && isDirtyRef.current) {
        if (autoSaveRef.current && !externalUpdateRef.current) {
          await flushPendingSave()
          await proceed()
          return
        }
        setPendingConfirm({ title, message, proceed })
        return
      }
      await proceed()
    },
    [flushPendingSave]
  )

  const openFileByPath = useCallback(
    async (targetPath: string) => {
      await runWithUnsavedGuard(
        '当前笔记有未保存修改',
        '打开新文件前，是否先保存当前文件的修改？',
        async () => {
          const res = await window.paijieAPI.readFile(targetPath)
          if (!res.ok || res.content === undefined || !res.filePath) {
            showToast(res.error || '打开文件失败')
            return
          }
          setFilePath(res.filePath)
          setContent(res.content)
          setSavedContent(res.content)
          setExternalUpdate(null)
          setRecentFiles((prev) =>
            [res.filePath!, ...prev.filter((p) => p !== res.filePath)].slice(0, 10)
          )
          flashSaved('已打开文件')
        }
      )
    },
    [runWithUnsavedGuard, showToast, flashSaved]
  )

  // Open file invoked from OS file association / second-instance
  useEffect(() => {
    return window.paijieAPI.onOpenFileFromOS((targetPath) => {
      void openFileByPath(targetPath)
    })
  }, [openFileByPath])

  const handleNewFile = useCallback(() => {
    void runWithUnsavedGuard(
      '当前笔记有未保存修改',
      '新建空白笔记前，是否先保存当前文件的修改？',
      () => {
        const starter = '# 未命名笔记\n\n- 记录你的第一条想法\n'
        setFilePath(null)
        setContent(starter)
        setSavedContent(starter)
        setExternalUpdate(null)
        window.paijieAPI.updateSettings({ lastFilePath: null })
        window.paijieAPI.saveDraft(starter)
        flashSaved('已新建笔记')
      }
    )
  }, [runWithUnsavedGuard, flashSaved])

  const handleLoadWelcomeNote = useCallback(() => {
    setHelpOpen(false)
    void runWithUnsavedGuard(
      '当前笔记有未保存修改',
      '载入快速上手示例前，是否先保存当前文件的修改？',
      () => {
        setFilePath(null)
        setContent(DEFAULT_WELCOME_NOTE)
        setSavedContent(DEFAULT_WELCOME_NOTE)
        setExternalUpdate(null)
        window.paijieAPI.updateSettings({ lastFilePath: null })
        window.paijieAPI.saveDraft(DEFAULT_WELCOME_NOTE)
        flashSaved('已载入快速上手示例')
      }
    )
  }, [runWithUnsavedGuard, flashSaved])

  const handleOpenFileDialog = useCallback(() => {
    void runWithUnsavedGuard(
      '当前笔记有未保存修改',
      '打开其他文件前，是否先保存当前文件的修改？',
      async () => {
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
        setRecentFiles((prev) =>
          [res.filePath!, ...prev.filter((p) => p !== res.filePath)].slice(0, 10)
        )
        flashSaved('已加载')
      }
    )
  }, [runWithUnsavedGuard, showToast, flashSaved])

  const handleSaveAs = useCallback(async () => {
    mindMapRef.current?.commitPendingEdit()
    const latestContent = contentRef.current
    const firstHeading = latestContent.match(/^#\s+(.+)$/m)?.[1]?.trim()
    const suggested = filePathRef.current ? fileName : firstHeading || '派捷笔记'
    const res = await window.paijieAPI.saveFileAs(latestContent, suggested)
    if (res.canceled) return
    if (!res.ok || !res.filePath) {
      showToast(res.error || '另存为失败')
      return
    }
    setFilePath(res.filePath)
    setSavedContent(latestContent)
    setExternalUpdate(null)
    setRecentFiles((prev) =>
      [res.filePath!, ...prev.filter((p) => p !== res.filePath)].slice(0, 10)
    )
    window.paijieAPI.saveDraft(null)
    flashSaved('已另存为')
  }, [fileName, showToast, flashSaved])

  const handleSave = useCallback(async () => {
    mindMapRef.current?.commitPendingEdit()
    const latestContent = contentRef.current
    if (!filePathRef.current) {
      await handleSaveAs()
      return
    }
    const res = await window.paijieAPI.saveFile(filePathRef.current, latestContent)
    if (!res.ok) {
      showToast(res.error || '保存失败')
      return
    }
    setSavedContent(latestContent)
    setExternalUpdate(null)
    flashSaved('已保存')
  }, [handleSaveAs, showToast, flashSaved])

  // Auto-save bound local file (500ms) or persist untitled scratchpad draft (300ms)
  useEffect(() => {
    if (!ready) return
    if (!filePath) {
      const timer = window.setTimeout(() => {
        window.paijieAPI.saveDraft(content)
      }, 300)
      return () => window.clearTimeout(timer)
    }

    // Pause auto-save while external-change conflict banner is unresolved
    if (autoSave && isDirty && !externalUpdate) {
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
  }, [ready, filePath, content, autoSave, isDirty, externalUpdate, flashSaved])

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

  const handleToggleFocusMode = useCallback(() => {
    setFocusMode((prev) => {
      const next = !prev
      window.paijieAPI.updateSettings({ focusMode: next })
      return next
    })
  }, [])

  const handleToggleLivePreview = useCallback(() => {
    setLivePreview((prev) => {
      const next = !prev
      window.paijieAPI.updateSettings({ livePreview: next })
      return next
    })
  }, [])

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark'
      window.paijieAPI.updateSettings({ theme: next })
      return next
    })
  }, [])

  // Subscribe to menu / tray commands
  useEffect(() => {
    return window.paijieAPI.onMenuCommand((cmd) => {
      if (cmd === 'new-file') handleNewFile()
      else if (cmd === 'open-file') handleOpenFileDialog()
      else if (cmd === 'save-file') void handleSave()
      else if (cmd === 'save-file-as') void handleSaveAs()
      else if (cmd === 'toggle-mode') handleToggleModeCycle()
      else if (cmd === 'toggle-focus-mode') handleToggleFocusMode()
      else if (cmd === 'command-palette') setCommandOpen((v) => !v)
      else if (cmd === 'open-help') setHelpOpen(true)
    })
  }, [
    handleNewFile,
    handleOpenFileDialog,
    handleSave,
    handleSaveAs,
    handleToggleModeCycle,
    handleToggleFocusMode
  ])

  // Unified renderer keyboard shortcuts (single source of truth on Win & macOS)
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

      if (key === 'k') {
        e.preventDefault()
        setCommandOpen((v) => !v)
      } else if (key === 'f' && e.shiftKey) {
        e.preventDefault()
        handleToggleFocusMode()
      } else if (key === '/') {
        e.preventDefault()
        setHelpOpen((v) => !v)
      } else if (key === 's' && e.shiftKey) {
        e.preventDefault()
        void handleSaveAs()
      } else if (key === 's') {
        e.preventDefault()
        void handleSave()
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
        void window.paijieAPI.setAlwaysOnTop(!windowState.alwaysOnTop)
      } else if (key === '1') {
        e.preventDefault()
        handleViewModeChange('markdown')
      } else if (key === '2') {
        e.preventDefault()
        handleViewModeChange('mindmap')
      } else if (key === '3') {
        e.preventDefault()
        handleViewModeChange('flowchart')
      } else if (key === '4') {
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
    handleToggleFocusMode,
    handleToggleModeCycle,
    handleViewModeChange,
    windowState.alwaysOnTop
  ])

  const handleExportDiagram = useCallback(
    async (format: 'png' | 'svg') => {
      const isFlow = viewMode === 'flowchart'
      const data = isFlow
        ? await flowchartRef.current?.exportImage(format)
        : await mindMapRef.current?.exportImage(format)
      if (!data) {
        showToast('请先切换到思维导图、流程图或双栏模式后再导出')
        return
      }
      const suffix = isFlow ? '-flowchart' : ''
      const res = await window.paijieAPI.exportBinaryFile(
        data,
        `${rootFallbackTitle(fileName)}${suffix}`,
        format
      )
      if (res.canceled) return
      if (res.ok) {
        showToast(`已导出 ${res.fileName}`)
      } else {
        showToast(res.error || '导出失败')
      }
    },
    [fileName, showToast, viewMode]
  )

  // Resizable split divider drag handler
  const handleStartSplitResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    const container = splitContainerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()
    const onMove = (ev: MouseEvent) => {
      const pct = ((ev.clientX - rect.left) / rect.width) * 100
      setSplitRatio(Math.max(25, Math.min(75, Math.round(pct * 10) / 10)))
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [])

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
      void openFileByPath(droppedPath)
    } else {
      showToast('无法获取拖入文件的本地路径')
    }
  }

  // Fast O(N) live stats (no full MindElixir tree construction per keystroke)
  const stats = useMemo(() => {
    const charCount = content.replace(/\s/g, '').length
    const lineCount = content ? content.split('\n').length : 0
    const nodeCount = estimateMarkdownNodeCount(content)
    return { charCount, lineCount, nodeCount }
  }, [content])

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

  // Command Palette items (Raycast / Obsidian style)
  const commandItems = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: 'view-md',
        group: '视图与布局',
        title: '切换到 Markdown 模式',
        shortcut: `${modKey}1`,
        icon: <FileText className="w-3.5 h-3.5" />,
        keywords: 'markdown edit 文本',
        action: () => handleViewModeChange('markdown')
      },
      {
        id: 'view-mindmap',
        group: '视图与布局',
        title: '切换到思维导图模式',
        shortcut: `${modKey}2`,
        icon: <Network className="w-3.5 h-3.5" />,
        keywords: 'mindmap 脑图 导图',
        action: () => handleViewModeChange('mindmap')
      },
      {
        id: 'view-flowchart',
        group: '视图与布局',
        title: '切换到可视化流程图模式',
        shortcut: `${modKey}3`,
        icon: <Workflow className="w-3.5 h-3.5" />,
        keywords: 'flowchart mermaid 流程图 架构图',
        action: () => handleViewModeChange('flowchart')
      },
      {
        id: 'view-split',
        group: '视图与布局',
        title: '切换到双栏联动模式',
        shortcut: `${modKey}4`,
        icon: <Columns2 className="w-3.5 h-3.5" />,
        keywords: 'split 分屏 联动',
        action: () => handleViewModeChange('split')
      },
      {
        id: 'toggle-live-preview',
        group: '视图与布局',
        title: livePreview ? '关闭 Markdown 实时排版（显示源码符号）' : '开启 Markdown 实时排版（类 Obsidian）',
        icon: <Sparkles className="w-3.5 h-3.5" />,
        keywords: 'live preview wysiwyg 实时排版',
        action: handleToggleLivePreview
      },
      {
        id: 'toggle-focus',
        group: '视图与布局',
        title: focusMode ? '退出专注模式（显示工具条）' : '开启专注模式（极简界面）',
        shortcut: `${modKey}${isMac ? '⇧F' : 'Shift+F'}`,
        icon: <Focus className="w-3.5 h-3.5" />,
        keywords: 'zen focus 极简 隐藏',
        action: handleToggleFocusMode
      },
      {
        id: 'toggle-pin',
        group: '窗口与透明',
        title: windowState.alwaysOnTop ? '取消窗口置顶' : '固定窗口到桌面最上层',
        shortcut: `${modKey}${isMac ? '⇧T' : 'Shift+T'}`,
        icon: <Pin className="w-3.5 h-3.5" />,
        keywords: 'pin top 置顶 悬浮',
        action: () => void window.paijieAPI.setAlwaysOnTop(!windowState.alwaysOnTop)
      },
      {
        id: 'opacity-bg-35',
        group: '窗口与透明',
        title: '背景透明度：35%（高透视）',
        icon: <Droplets className="w-3.5 h-3.5" />,
        keywords: 'opacity alpha 透明',
        action: async () => {
          await window.paijieAPI.setOpacityMode('background')
          await window.paijieAPI.setOpacity(0.35)
        }
      },
      {
        id: 'opacity-bg-75',
        group: '窗口与透明',
        title: '背景透明度：75%（柔和半透）',
        icon: <Droplets className="w-3.5 h-3.5" />,
        keywords: 'opacity alpha 透明',
        action: async () => {
          await window.paijieAPI.setOpacityMode('background')
          await window.paijieAPI.setOpacity(0.75)
        }
      },
      {
        id: 'opacity-100',
        group: '窗口与透明',
        title: '恢复 100% 不透明',
        icon: <Droplets className="w-3.5 h-3.5" />,
        keywords: 'opacity solid 不透明',
        action: () => void window.paijieAPI.setOpacity(1)
      },
      {
        id: 'toggle-theme',
        group: '窗口与透明',
        title: theme === 'dark' ? '切换为浅色主题' : '切换为深色主题',
        icon: theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />,
        keywords: 'theme dark light 深色 浅色',
        action: handleToggleTheme
      },
      {
        id: 'file-new',
        group: '文件操作',
        title: '新建空白笔记',
        shortcut: `${modKey}N`,
        icon: <FilePlus2 className="w-3.5 h-3.5" />,
        keywords: 'new create 新建',
        action: handleNewFile
      },
      {
        id: 'file-open',
        group: '文件操作',
        title: '打开本地 Markdown 文件...',
        shortcut: `${modKey}O`,
        icon: <FolderOpen className="w-3.5 h-3.5" />,
        keywords: 'open file 打开',
        action: handleOpenFileDialog
      },
      {
        id: 'file-save',
        group: '文件操作',
        title: '立即保存当前笔记',
        shortcut: `${modKey}S`,
        icon: <Save className="w-3.5 h-3.5" />,
        keywords: 'save 保存',
        action: () => void handleSave()
      },
      {
        id: 'file-save-as',
        group: '文件操作',
        title: '另存为新文件...',
        shortcut: `${modKey}${isMac ? '⇧S' : 'Shift+S'}`,
        icon: <SaveAll className="w-3.5 h-3.5" />,
        keywords: 'save as 另存为',
        action: () => void handleSaveAs()
      },
      ...(viewMode !== 'markdown'
        ? [
            {
              id: 'export-png',
              group: '文件操作',
              title: viewMode === 'flowchart' ? '导出流程图为 PNG 图片' : '导出思维导图为 PNG 图片',
              icon: <Download className="w-3.5 h-3.5" />,
              keywords: 'export png 图片',
              action: () => void handleExportDiagram('png')
            },
            {
              id: 'export-svg',
              group: '文件操作',
              title: viewMode === 'flowchart' ? '导出流程图为 SVG 矢量图' : '导出思维导图为 SVG 矢量图',
              icon: <Download className="w-3.5 h-3.5" />,
              keywords: 'export svg 矢量',
              action: () => void handleExportDiagram('svg')
            }
          ]
        : []),
      {
        id: 'open-help',
        group: '帮助',
        title: '查看快速上手与快捷键指南',
        shortcut: 'F1',
        icon: <HelpCircle className="w-3.5 h-3.5" />,
        keywords: 'help guide shortcut 帮助',
        action: () => setHelpOpen(true)
      }
    ]

    const recentItems: CommandItem[] = recentFiles.slice(0, 6).map((p) => ({
      id: `recent-${p}`,
      group: '最近打开的文件',
      title: fileNameFromPath(p),
      subtitle: p,
      icon: <FileText className="w-3.5 h-3.5" />,
      keywords: `recent ${p}`,
      action: () => void openFileByPath(p)
    }))

    return [...base, ...recentItems]
  }, [
    focusMode,
    handleExportDiagram,
    handleNewFile,
    handleOpenFileDialog,
    handleSave,
    handleSaveAs,
    handleToggleFocusMode,
    handleToggleLivePreview,
    handleToggleTheme,
    handleViewModeChange,
    isMac,
    livePreview,
    modKey,
    openFileByPath,
    recentFiles,
    theme,
    viewMode,
    windowState.alwaysOnTop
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
        focusMode={focusMode}
        theme={theme}
        isMaximized={windowState.isMaximized}
        platform={windowState.platform}
        onViewModeChange={handleViewModeChange}
        onToggleAlwaysOnTop={() => void window.paijieAPI.setAlwaysOnTop(!windowState.alwaysOnTop)}
        onOpacityChange={(val) => void window.paijieAPI.setOpacity(val)}
        onOpacityModeChange={(mode) => void window.paijieAPI.setOpacityMode(mode)}
        onAutoDimChange={(enabled) => void window.paijieAPI.setAutoDimOnBlur(enabled)}
        onToggleFocusMode={handleToggleFocusMode}
        onOpenCommandPalette={() => setCommandOpen(true)}
        onToggleTheme={handleToggleTheme}
        onOpenHelp={() => setHelpOpen(true)}
        onMinimize={() => void window.paijieAPI.minimizeWindow()}
        onToggleMaximize={() => void window.paijieAPI.toggleMaximizeWindow()}
        onClose={async () => {
          await flushPendingSave()
          await window.paijieAPI.closeWindow()
        }}
      />

      {!focusMode && (
        <ActionBar
          viewMode={viewMode}
          markdownSubMode={markdownSubMode}
          livePreview={livePreview}
          mindMapDirection={mindMapDirection}
          autoSave={autoSave}
          recentFiles={recentFiles}
          isDirty={isDirty}
          onNewFile={handleNewFile}
          onOpenFile={handleOpenFileDialog}
          onOpenRecent={(p) => void openFileByPath(p)}
          onRemoveRecent={async (p) => {
            const next = await window.paijieAPI.removeRecentFile(p)
            setRecentFiles(next)
          }}
          onSave={() => void handleSave()}
          onSaveAs={() => void handleSaveAs()}
          onToggleAutoSave={() => {
            const next = !autoSave
            setAutoSave(next)
            window.paijieAPI.updateSettings({ autoSave: next })
          }}
          onToggleLivePreview={handleToggleLivePreview}
          onMarkdownSubModeChange={(sub: MarkdownSubMode) => {
            setMarkdownSubMode(sub)
            window.paijieAPI.updateSettings({ markdownSubMode: sub })
          }}
          onFormatMarkdown={(action) => editorRef.current?.applyFormat(action)}
          onMindMapDirectionChange={(dir) => {
            setMindMapDirection(dir)
            window.paijieAPI.updateSettings({ mindMapDirection: dir })
          }}
          onExportDiagram={(fmt) => void handleExportDiagram(fmt)}
        />
      )}

      {/* External File Change Banner */}
      {externalUpdate && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-800 dark:bg-amber-950/80 dark:border-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>检测到该本地文件已在外部被修改（已暂停自动保存以防覆盖）</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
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
              保留当前版本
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
            livePreview={livePreview}
            theme={theme}
            surfaceAlpha={effectiveBgAlpha}
            onOpenExternal={(url) => void window.paijieAPI.openExternal(url)}
            onOpenFlowchart={() => handleViewModeChange('flowchart')}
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

        {viewMode === 'flowchart' && (
          <FlowchartView
            ref={flowchartRef}
            markdown={content}
            theme={theme}
            surfaceAlpha={effectiveBgAlpha}
            onMarkdownChange={updateContent}
          />
        )}

        {viewMode === 'split' && (
          <div ref={splitContainerRef} className="flex h-full w-full min-h-0">
            <div style={{ width: `${splitRatio}%` }} className="min-w-[220px] h-full shrink-0">
              <MarkdownEditor
                ref={editorRef}
                value={content}
                onChange={updateContent}
                subMode="edit"
                livePreview={livePreview}
                theme={theme}
                surfaceAlpha={effectiveBgAlpha}
                onOpenExternal={(url) => void window.paijieAPI.openExternal(url)}
                onOpenFlowchart={() => handleViewModeChange('flowchart')}
              />
            </div>
            {/* Draggable split resizer handle */}
            <div
              role="separator"
              aria-orientation="vertical"
              title="拖动调整左右双栏宽度"
              onMouseDown={handleStartSplitResize}
              className="w-1 shrink-0 cursor-col-resize bg-slate-200/90 hover:bg-blue-500/70 active:bg-blue-600 dark:bg-slate-700/90 dark:hover:bg-sky-400/70 transition-colors"
            />
            <div className="flex-1 min-w-[240px] h-full">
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

      {!focusMode && (
        <StatusBar
          filePath={filePath}
          isDirty={isDirty}
          saveMessage={saveMessage}
          charCount={stats.charCount}
          lineCount={stats.lineCount}
          nodeCount={stats.nodeCount}
          platform={windowState.platform}
          onRevealFile={() => {
            if (filePath) void window.paijieAPI.showItemInFolder(filePath)
          }}
        />
      )}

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

      <CommandPalette
        open={commandOpen}
        items={commandItems}
        onClose={() => setCommandOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || ''}
        message={pendingConfirm?.message || ''}
        onSaveAndContinue={async () => {
          const action = pendingConfirm?.proceed
          setPendingConfirm(null)
          await handleSave()
          if (action) await action()
        }}
        onDiscardAndContinue={async () => {
          const action = pendingConfirm?.proceed
          setPendingConfirm(null)
          if (action) await action()
        }}
        onCancel={() => setPendingConfirm(null)}
      />

      <HelpModal
        open={helpOpen}
        platform={windowState.platform}
        onClose={() => setHelpOpen(false)}
        onLoadWelcomeNote={handleLoadWelcomeNote}
        onOpenExternal={(url) => void window.paijieAPI.openExternal(url)}
      />
    </div>
  )
}

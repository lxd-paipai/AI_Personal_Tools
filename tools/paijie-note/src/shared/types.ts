export type ViewMode = 'markdown' | 'mindmap' | 'flowchart' | 'split'
export type MarkdownSubMode = 'edit' | 'split' | 'preview'
export type ThemeMode = 'light' | 'dark'
export type MindMapDirection = 0 | 1 | 2
export type OpacityMode = 'background' | 'window'

export interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
}

export interface AppSettings {
  alwaysOnTop: boolean
  opacity: number
  opacityMode: OpacityMode
  autoDimOnBlur: boolean
  focusMode: boolean
  livePreview: boolean
  theme: ThemeMode
  viewMode: ViewMode
  markdownSubMode: MarkdownSubMode
  autoSave: boolean
  mindMapDirection: MindMapDirection
  globalShortcut: string
  recentFiles: string[]
  lastFilePath: string | null
  draftContent: string | null
  windowBounds: WindowBounds
}

export interface WindowStateSnapshot {
  alwaysOnTop: boolean
  opacity: number
  opacityMode: OpacityMode
  autoDimOnBlur: boolean
  isFocused: boolean
  isMaximized: boolean
  platform: string
}

export interface FileOpenResult {
  ok: boolean
  canceled?: boolean
  filePath?: string
  fileName?: string
  content?: string
  error?: string
}

export interface FileSaveResult {
  ok: boolean
  canceled?: boolean
  filePath?: string
  fileName?: string
  error?: string
}

export interface InitialStatePayload {
  settings: AppSettings
  windowState: WindowStateSnapshot
  initialFile: {
    filePath: string
    fileName: string
    content: string
  } | null
}

export interface ExternalFileChangeEvent {
  filePath: string
  content: string
}

export interface PaiJieAPI {
  getInitialState: () => Promise<InitialStatePayload>
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>
  saveDraft: (content: string | null) => Promise<void>

  setAlwaysOnTop: (enabled: boolean) => Promise<boolean>
  setOpacity: (opacity: number) => Promise<number>
  setOpacityMode: (mode: OpacityMode) => Promise<OpacityMode>
  setAutoDimOnBlur: (enabled: boolean) => Promise<boolean>
  minimizeWindow: () => Promise<void>
  toggleMaximizeWindow: () => Promise<boolean>
  closeWindow: () => Promise<void>

  openFileDialog: () => Promise<FileOpenResult>
  readFile: (filePath: string) => Promise<FileOpenResult>
  saveFile: (filePath: string, content: string) => Promise<FileSaveResult>
  saveFileAs: (content: string, suggestedName?: string) => Promise<FileSaveResult>
  exportBinaryFile: (
    dataUrlOrText: string,
    suggestedName: string,
    format: 'png' | 'svg'
  ) => Promise<FileSaveResult>
  removeRecentFile: (filePath: string) => Promise<string[]>
  showItemInFolder: (filePath: string) => Promise<void>
  openExternal: (url: string) => Promise<void>
  getPathForDroppedFile: (file: File) => string

  onWindowStateChange: (callback: (state: WindowStateSnapshot) => void) => () => void
  onExternalFileChange: (callback: (event: ExternalFileChangeEvent) => void) => () => void
  onMenuCommand: (callback: (command: string) => void) => () => void
  onOpenFileFromOS: (callback: (filePath: string) => void) => () => void
  onRequestFlushBeforeQuit: (callback: () => void) => () => void
  notifyFlushComplete: () => void
}

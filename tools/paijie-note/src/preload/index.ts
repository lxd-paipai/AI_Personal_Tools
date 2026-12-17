import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AppSettings,
  ExternalFileChangeEvent,
  OpacityMode,
  PaiJieAPI,
  WindowStateSnapshot
} from '../shared/types'

const api: PaiJieAPI = {
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  updateSettings: (partial: Partial<AppSettings>) =>
    ipcRenderer.invoke('app:update-settings', partial),
  saveDraft: (content: string | null) => ipcRenderer.invoke('app:save-draft', content),

  setAlwaysOnTop: (enabled: boolean) => ipcRenderer.invoke('window:set-always-on-top', enabled),
  setOpacity: (opacity: number) => ipcRenderer.invoke('window:set-opacity', opacity),
  setOpacityMode: (mode: OpacityMode) => ipcRenderer.invoke('window:set-opacity-mode', mode),
  setAutoDimOnBlur: (enabled: boolean) => ipcRenderer.invoke('window:set-auto-dim', enabled),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),

  openFileDialog: () => ipcRenderer.invoke('file:open-dialog'),
  readFile: (filePath: string) => ipcRenderer.invoke('file:read', filePath),
  saveFile: (filePath: string, content: string) =>
    ipcRenderer.invoke('file:save', filePath, content),
  saveFileAs: (content: string, suggestedName?: string) =>
    ipcRenderer.invoke('file:save-as', content, suggestedName),
  exportBinaryFile: (dataUrlOrText: string, suggestedName: string, format: 'png' | 'svg') =>
    ipcRenderer.invoke('file:export-binary', dataUrlOrText, suggestedName, format),
  removeRecentFile: (filePath: string) => ipcRenderer.invoke('file:remove-recent', filePath),
  showItemInFolder: (filePath: string) => ipcRenderer.invoke('file:show-in-folder', filePath),
  openExternal: (url: string) => ipcRenderer.invoke('app:open-external', url),
  getPathForDroppedFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },

  onWindowStateChange: (callback: (state: WindowStateSnapshot) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: WindowStateSnapshot) =>
      callback(state)
    ipcRenderer.on('window:state-changed', listener)
    return () => ipcRenderer.removeListener('window:state-changed', listener)
  },

  onExternalFileChange: (callback: (event: ExternalFileChangeEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: ExternalFileChangeEvent) =>
      callback(payload)
    ipcRenderer.on('file:external-change', listener)
    return () => ipcRenderer.removeListener('file:external-change', listener)
  },

  onMenuCommand: (callback: (command: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, command: string) => callback(command)
    ipcRenderer.on('menu:command', listener)
    return () => ipcRenderer.removeListener('menu:command', listener)
  },

  onOpenFileFromOS: (callback: (filePath: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, filePath: string) => callback(filePath)
    ipcRenderer.on('os:open-file', listener)
    return () => ipcRenderer.removeListener('os:open-file', listener)
  },

  onRequestFlushBeforeQuit: (callback: () => void) => {
    const listener = () => callback()
    ipcRenderer.on('app:request-flush', listener)
    return () => ipcRenderer.removeListener('app:request-flush', listener)
  },

  notifyFlushComplete: () => {
    ipcRenderer.send('app:flush-complete')
  }
}

contextBridge.exposeInMainWorld('paijieAPI', api)

import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  shell,
  Tray
} from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { clampOpacity, SettingsStore } from './store'
import { FileService } from './fileService'
import type { AppSettings, InitialStatePayload, OpacityMode, WindowStateSnapshot } from '../shared/types'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let store: SettingsStore | null = null
const fileService = new FileService()
let isQuitting = false
let isFlushInProgress = false
let isWindowFocused = true
let pendingOpenFilePath: string | null = null

const isMac = process.platform === 'darwin'

function resolveIconPath(): string {
  const candidates = [
    join(__dirname, '../../build/icon.png'),
    join(process.resourcesPath, 'icon.png'),
    join(app.getAppPath(), 'build/icon.png')
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate
    }
  }
  return ''
}

function createAppIcon(): Electron.NativeImage {
  const iconPath = resolveIconPath()
  if (iconPath) {
    const img = nativeImage.createFromPath(iconPath)
    if (!img.isEmpty()) return img
  }
  // 1x1 blue fallback PNG
  return nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  )
}

function getSafeWindowBounds(saved: AppSettings['windowBounds']) {
  const width = Math.max(420, Math.min(2400, saved.width || 960))
  const height = Math.max(320, Math.min(1800, saved.height || 680))
  const displays = screen.getAllDisplays()

  if (typeof saved.x === 'number' && typeof saved.y === 'number') {
    const visible = displays.some(({ workArea }) => {
      return (
        saved.x! < workArea.x + workArea.width - 80 &&
        saved.x! + width > workArea.x + 80 &&
        saved.y! < workArea.y + workArea.height - 60 &&
        saved.y! + height > workArea.y + 40
      )
    })
    if (visible) {
      return { x: saved.x, y: saved.y, width, height }
    }
  }

  return { width, height }
}

function getWindowSnapshot(win: BrowserWindow): WindowStateSnapshot {
  const settings = store!.getAll()
  return {
    alwaysOnTop: win.isAlwaysOnTop(),
    opacity: settings.opacity,
    opacityMode: settings.opacityMode,
    autoDimOnBlur: settings.autoDimOnBlur,
    isFocused: isWindowFocused,
    isMaximized: win.isMaximized(),
    platform: process.platform
  }
}

function emitWindowState(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send('window:state-changed', getWindowSnapshot(mainWindow))
  updateTrayMenu()
}

function syncNativeWindowOpacity(win: BrowserWindow): void {
  const settings = store!.getAll()
  if (settings.opacityMode === 'window') {
    const target =
      settings.autoDimOnBlur && !isWindowFocused
        ? Math.min(settings.opacity, 0.45)
        : settings.opacity
    win.setOpacity(clampOpacity(target, 'window'))
  } else {
    // Keep OS window 100% opaque so titlebar, text, and mindmap nodes stay razor-sharp;
    // background translucency is rendered smoothly via CSS alpha on the transparent BrowserWindow.
    win.setOpacity(1)
  }
}

function applyAlwaysOnTop(win: BrowserWindow, enabled: boolean): boolean {
  if (isMac) {
    win.setAlwaysOnTop(enabled, 'floating')
    win.setVisibleOnAllWorkspaces(enabled, { visibleOnFullScreen: true })
  } else {
    win.setAlwaysOnTop(enabled, 'screen-saver')
  }
  store!.update({ alwaysOnTop: enabled })
  emitWindowState()
  return enabled
}

function applyOpacity(win: BrowserWindow, rawValue: number): number {
  const current = store!.getAll()
  const opacity = clampOpacity(rawValue, current.opacityMode)
  store!.update({ opacity })
  syncNativeWindowOpacity(win)
  emitWindowState()
  return opacity
}

function applyOpacityMode(win: BrowserWindow, mode: OpacityMode): OpacityMode {
  const next = store!.update({ opacityMode: mode })
  syncNativeWindowOpacity(win)
  emitWindowState()
  return next.opacityMode
}

function applyAutoDimOnBlur(win: BrowserWindow, enabled: boolean): boolean {
  store!.update({ autoDimOnBlur: enabled })
  syncNativeWindowOpacity(win)
  emitWindowState()
  return enabled
}

function toggleWindowVisibility(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide()
  } else {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  }
}

function flushRendererBeforeQuit(onDone: () => void): void {
  if (!mainWindow || mainWindow.isDestroyed() || isFlushInProgress) {
    onDone()
    return
  }
  isFlushInProgress = true
  let settled = false
  const finish = () => {
    if (settled) return
    settled = true
    ipcMain.removeListener('app:flush-complete', finish)
    clearTimeout(timer)
    isFlushInProgress = false
    onDone()
  }
  const timer = setTimeout(finish, 800)
  ipcMain.once('app:flush-complete', finish)
  try {
    mainWindow.webContents.send('app:request-flush')
  } catch {
    finish()
  }
}

function quitGracefully(): void {
  if (isQuitting) return
  flushRendererBeforeQuit(() => {
    isQuitting = true
    app.quit()
  })
}

function updateTrayMenu(): void {
  if (!tray) return
  const pinned = mainWindow && !mainWindow.isDestroyed() ? mainWindow.isAlwaysOnTop() : true
  const contextMenu = Menu.buildFromTemplate([
    {
      label: '显示 / 隐藏 派捷笔记',
      accelerator: 'CommandOrControl+Alt+P',
      click: () => toggleWindowVisibility()
    },
    {
      label: '窗口置顶',
      type: 'checkbox',
      checked: pinned,
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        applyAlwaysOnTop(mainWindow, !mainWindow.isAlwaysOnTop())
      }
    },
    { type: 'separator' },
    {
      label: '新建笔记',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        mainWindow.show()
        mainWindow.focus()
        mainWindow.webContents.send('menu:command', 'new-file')
      }
    },
    {
      label: '打开本地文件...',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        mainWindow.show()
        mainWindow.focus()
        mainWindow.webContents.send('menu:command', 'open-file')
      }
    },
    {
      label: '快速上手与快捷键',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        mainWindow.show()
        mainWindow.focus()
        mainWindow.webContents.send('menu:command', 'open-help')
      }
    },
    { type: 'separator' },
    {
      label: '退出派捷笔记',
      click: () => quitGracefully()
    }
  ])
  tray.setContextMenu(contextMenu)
}

function setupTray(): void {
  const icon = createAppIcon()
  const trayIcon = isMac ? icon.resize({ width: 18, height: 18 }) : icon.resize({ width: 20, height: 20 })
  tray = new Tray(trayIcon)
  tray.setToolTip('派捷笔记 - 桌面置顶 Markdown & 思维导图笔记')
  tray.on('click', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow()
      return
    }
    if (mainWindow.isVisible()) {
      mainWindow.focus()
    } else {
      mainWindow.show()
      mainWindow.focus()
    }
  })
  updateTrayMenu()
}

function setupApplicationMenu(): void {
  const sendCmd = (cmd: string) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.show()
    mainWindow.focus()
    mainWindow.webContents.send('menu:command', cmd)
  }

  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const, label: '关于派捷笔记' },
              { type: 'separator' as const },
              { role: 'hide' as const, label: '隐藏派捷笔记' },
              { role: 'hideOthers' as const, label: '隐藏其他' },
              { role: 'unhide' as const, label: '全部显示' },
              { type: 'separator' as const },
              {
                label: '退出派捷笔记',
                accelerator: 'Command+Q',
                click: () => quitGracefully()
              }
            ]
          }
        ]
      : []),
    {
      label: '文件',
      submenu: [
        // Application-level shortcuts are handled uniformly in the renderer to prevent
        // duplicate firing (e.g. Ctrl/Cmd+M or Ctrl/Cmd+Shift+T toggling twice).
        { label: '新建笔记', click: () => sendCmd('new-file') },
        { label: '打开文件...', click: () => sendCmd('open-file') },
        { label: '保存', click: () => sendCmd('save-file') },
        { label: '另存为...', click: () => sendCmd('save-file-as') },
        { type: 'separator' },
        isMac
          ? { role: 'close', label: '关闭窗口' }
          : { label: '退出', click: () => quitGracefully() }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '命令面板', click: () => sendCmd('command-palette') },
        { label: '切换专注模式', click: () => sendCmd('toggle-focus-mode') },
        {
          label: '切换置顶',
          click: () => {
            if (!mainWindow || mainWindow.isDestroyed()) return
            applyAlwaysOnTop(mainWindow, !mainWindow.isAlwaysOnTop())
          }
        },
        { label: '切换 Markdown / 思维导图模式', click: () => sendCmd('toggle-mode') },
        { type: 'separator' },
        { role: 'toggleDevTools', label: '开发者工具' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '快速上手与快捷键',
          click: () => sendCmd('open-help')
        }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function registerGlobalShortcuts(): void {
  const settings = store!.getAll()
  const shortcut = settings.globalShortcut || 'CommandOrControl+Alt+P'
  try {
    globalShortcut.register(shortcut, () => {
      toggleWindowVisibility()
    })
  } catch {
    // Ignore registration error if shortcut is occupied by another app
  }
}

function createWindow(): void {
  const settings = store!.getAll()
  const bounds = getSafeWindowBounds(settings.windowBounds)

  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 420,
    minHeight: 320,
    title: '派捷笔记',
    icon: createAppIcon(),
    show: false,
    transparent: true,
    hasShadow: true,
    frame: isMac ? true : false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    trafficLightPosition: isMac ? { x: 12, y: 12 } : undefined,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  isWindowFocused = true
  applyAlwaysOnTop(mainWindow, settings.alwaysOnTop)
  syncNativeWindowOpacity(mainWindow)

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('focus', () => {
    isWindowFocused = true
    if (mainWindow && !mainWindow.isDestroyed()) {
      syncNativeWindowOpacity(mainWindow)
      emitWindowState()
    }
  })

  mainWindow.on('blur', () => {
    isWindowFocused = false
    if (mainWindow && !mainWindow.isDestroyed()) {
      syncNativeWindowOpacity(mainWindow)
      emitWindowState()
    }
  })

  let boundsTimer: NodeJS.Timeout | null = null
  const persistBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMaximized() || mainWindow.isMinimized()) {
      return
    }
    if (boundsTimer) clearTimeout(boundsTimer)
    boundsTimer = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return
      const b = mainWindow.getBounds()
      store!.update({ windowBounds: { x: b.x, y: b.y, width: b.width, height: b.height } })
    }, 300)
  }

  mainWindow.on('resize', persistBounds)
  mainWindow.on('move', persistBounds)
  mainWindow.on('maximize', emitWindowState)
  mainWindow.on('unmaximize', emitWindowState)

  mainWindow.on('close', (event) => {
    if (!isQuitting && isMac) {
      event.preventDefault()
      mainWindow?.hide()
      return
    }
    if (!isQuitting && !isMac) {
      event.preventDefault()
      quitGracefully()
    }
  })

  mainWindow.on('closed', () => {
    fileService.unwatch()
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function extractFileArg(argv: string[]): string | null {
  for (const arg of argv.slice(1)) {
    if (
      !arg.startsWith('-') &&
      /\.(md|markdown|mdown|txt)$/i.test(arg) &&
      existsSync(arg)
    ) {
      return arg
    }
  }
  return null
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:get-initial-state', (): InitialStatePayload => {
    const settings = store!.getAll()
    let initialFile: InitialStatePayload['initialFile'] = null

    const targetPath = pendingOpenFilePath || settings.lastFilePath
    pendingOpenFilePath = null

    if (targetPath) {
      const opened = fileService.readFile(targetPath)
      if (opened.ok && opened.filePath && opened.fileName && opened.content !== undefined) {
        store!.addRecentFile(opened.filePath)
        initialFile = {
          filePath: opened.filePath,
          fileName: opened.fileName,
          content: opened.content
        }
        fileService.watchFile(opened.filePath, (changedPath, content) => {
          mainWindow?.webContents.send('file:external-change', {
            filePath: changedPath,
            content
          })
        })
      }
    }

    return {
      settings: store!.getAll(),
      windowState: mainWindow
        ? getWindowSnapshot(mainWindow)
        : {
            alwaysOnTop: settings.alwaysOnTop,
            opacity: settings.opacity,
            opacityMode: settings.opacityMode,
            autoDimOnBlur: settings.autoDimOnBlur,
            isFocused: true,
            isMaximized: false,
            platform: process.platform
          },
      initialFile
    }
  })

  ipcMain.handle('app:update-settings', (_event, partial: Partial<AppSettings>) => {
    return store!.update(partial)
  })

  ipcMain.handle('app:save-draft', (_event, content: string | null) => {
    store!.update({ draftContent: content })
  })

  ipcMain.handle('window:set-always-on-top', (_event, enabled: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return enabled
    return applyAlwaysOnTop(mainWindow, enabled)
  })

  ipcMain.handle('window:set-opacity', (_event, opacity: number) => {
    if (!mainWindow || mainWindow.isDestroyed()) return opacity
    return applyOpacity(mainWindow, opacity)
  })

  ipcMain.handle('window:set-opacity-mode', (_event, mode: OpacityMode) => {
    if (!mainWindow || mainWindow.isDestroyed()) return mode
    return applyOpacityMode(mainWindow, mode)
  })

  ipcMain.handle('window:set-auto-dim', (_event, enabled: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return enabled
    return applyAutoDimOnBlur(mainWindow, enabled)
  })

  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize()
  })

  ipcMain.handle('window:toggle-maximize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize()
    } else {
      mainWindow.maximize()
    }
    return mainWindow.isMaximized()
  })

  ipcMain.handle('window:close', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    isQuitting = !isMac
    mainWindow.close()
  })

  ipcMain.handle('file:open-dialog', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, error: '窗口不可用' }
    const result = await fileService.openDialog(mainWindow)
    if (result.ok && result.filePath) {
      store!.addRecentFile(result.filePath)
      fileService.watchFile(result.filePath, (changedPath, content) => {
        mainWindow?.webContents.send('file:external-change', {
          filePath: changedPath,
          content
        })
      })
    }
    return result
  })

  ipcMain.handle('file:read', (_event, filePath: string) => {
    const result = fileService.readFile(filePath)
    if (result.ok && result.filePath) {
      store!.addRecentFile(result.filePath)
      fileService.watchFile(result.filePath, (changedPath, content) => {
        mainWindow?.webContents.send('file:external-change', {
          filePath: changedPath,
          content
        })
      })
    }
    return result
  })

  ipcMain.handle('file:save', (_event, filePath: string, content: string) => {
    const result = fileService.saveFile(filePath, content)
    if (result.ok && result.filePath) {
      store!.addRecentFile(result.filePath)
    }
    return result
  })

  ipcMain.handle('file:save-as', async (_event, content: string, suggestedName?: string) => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, error: '窗口不可用' }
    const result = await fileService.saveFileAs(mainWindow, content, suggestedName)
    if (result.ok && result.filePath) {
      store!.addRecentFile(result.filePath)
      fileService.watchFile(result.filePath, (changedPath, updatedContent) => {
        mainWindow?.webContents.send('file:external-change', {
          filePath: changedPath,
          content: updatedContent
        })
      })
    }
    return result
  })

  ipcMain.handle(
    'file:export-binary',
    async (_event, dataUrlOrText: string, suggestedName: string, format: 'png' | 'svg') => {
      if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, error: '窗口不可用' }
      return fileService.exportBinaryFile(mainWindow, dataUrlOrText, suggestedName, format)
    }
  )

  ipcMain.handle('file:remove-recent', (_event, filePath: string) => {
    return store!.removeRecentFile(filePath)
  })

  ipcMain.handle('file:show-in-folder', (_event, filePath: string) => {
    if (filePath && existsSync(filePath)) {
      shell.showItemInFolder(filePath)
    }
  })

  ipcMain.handle('app:open-external', (_event, url: string) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url)
    }
  })
}

pendingOpenFilePath = extractFileArg(process.argv)

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    const fileArg = extractFileArg(argv)
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
      if (fileArg) {
        mainWindow.webContents.send('os:open-file', fileArg)
      }
    }
  })

  app.on('open-file', (event, filePath) => {
    event.preventDefault()
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show()
      mainWindow.focus()
      mainWindow.webContents.send('os:open-file', filePath)
    } else {
      pendingOpenFilePath = filePath
    }
  })

  app.whenReady().then(() => {
    app.setName('派捷笔记')
    store = new SettingsStore()
    registerIpcHandlers()
    setupApplicationMenu()
    setupTray()
    createWindow()
    registerGlobalShortcuts()

    app.on('activate', () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        createWindow()
      } else {
        mainWindow.show()
        mainWindow.focus()
      }
    })
  })

  app.on('before-quit', () => {
    isQuitting = true
  })

  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    fileService.unwatch()
  })

  app.on('window-all-closed', () => {
    if (!isMac) {
      app.quit()
    }
  })
}

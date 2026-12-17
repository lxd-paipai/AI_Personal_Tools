import { BrowserWindow, dialog } from 'electron'
import {
  existsSync,
  FSWatcher,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  watch,
  writeFileSync
} from 'fs'
import { basename, dirname, extname, join } from 'path'
import type { FileOpenResult, FileSaveResult } from '../shared/types'

const MAX_TEXT_FILE_BYTES = 10 * 1024 * 1024 // 10 MB safety guard
const ALLOWED_TEXT_EXTS = new Set([
  '.md',
  '.markdown',
  '.mdown',
  '.mkd',
  '.txt',
  '.json',
  '.yaml',
  '.yml',
  '.csv',
  '.log'
])

export function isLikelyBinaryBuffer(buf: Buffer): boolean {
  const sampleLen = Math.min(buf.length, 4096)
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) return true
  }
  return false
}

export class FileService {
  private watcher: FSWatcher | null = null
  private watchedPath: string | null = null
  private lastSelfWriteAt = 0
  private watchDebounce: NodeJS.Timeout | null = null

  async openDialog(win: BrowserWindow): Promise<FileOpenResult> {
    const result = await dialog.showOpenDialog(win, {
      title: '打开 Markdown 笔记',
      properties: ['openFile'],
      filters: [
        { name: 'Markdown 文件', extensions: ['md', 'markdown', 'mdown', 'txt'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    })

    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true }
    }

    return this.readFile(result.filePaths[0])
  }

  readFile(filePath: string): FileOpenResult {
    try {
      if (!existsSync(filePath)) {
        return { ok: false, error: `文件不存在：${filePath}` }
      }
      const stat = statSync(filePath)
      if (!stat.isFile()) {
        return { ok: false, error: '所选路径不是普通文件' }
      }
      if (stat.size > MAX_TEXT_FILE_BYTES) {
        return { ok: false, error: '文件超过 10MB，暂不支持作为笔记直接打开' }
      }
      const ext = extname(filePath).toLowerCase()
      const rawBuf = readFileSync(filePath)
      if (ext && !ALLOWED_TEXT_EXTS.has(ext) && isLikelyBinaryBuffer(rawBuf)) {
        return { ok: false, error: `不支持打开二进制文件（${ext}），请选择 Markdown 或纯文本文件` }
      }
      if (isLikelyBinaryBuffer(rawBuf)) {
        return { ok: false, error: '检测到二进制文件内容，请选择 Markdown 或纯文本文件' }
      }
      // Strip UTF-8 BOM if present to keep Markdown heading/frontmatter detection clean
      const content = rawBuf.toString('utf-8').replace(/^\uFEFF/, '')
      return {
        ok: true,
        filePath,
        fileName: basename(filePath),
        content
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : '读取文件失败'
      }
    }
  }

  saveFile(filePath: string, content: string): FileSaveResult {
    try {
      this.lastSelfWriteAt = Date.now()
      // Atomic write: write to temp file in same directory, then rename over target
      const tmpPath = join(
        dirname(filePath),
        `.${basename(filePath)}.${process.pid}.${Date.now()}.tmp`
      )
      try {
        writeFileSync(tmpPath, content, 'utf-8')
        renameSync(tmpPath, filePath)
      } catch {
        try {
          if (existsSync(tmpPath)) unlinkSync(tmpPath)
        } catch {
          // Ignore cleanup error
        }
        writeFileSync(filePath, content, 'utf-8')
      }
      return {
        ok: true,
        filePath,
        fileName: basename(filePath)
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : '保存文件失败'
      }
    }
  }

  async saveFileAs(
    win: BrowserWindow,
    content: string,
    suggestedName?: string
  ): Promise<FileSaveResult> {
    const defaultName =
      suggestedName && extname(suggestedName)
        ? suggestedName
        : `${(suggestedName || '未命名笔记').replace(/[\\/:*?"<>|]/g, '_')}.md`

    const result = await dialog.showSaveDialog(win, {
      title: '保存 Markdown 笔记',
      defaultPath: defaultName,
      filters: [
        { name: 'Markdown 文件', extensions: ['md'] },
        { name: '纯文本文件', extensions: ['txt'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    })

    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true }
    }

    return this.saveFile(result.filePath, content)
  }

  async exportBinaryFile(
    win: BrowserWindow,
    dataUrlOrText: string,
    suggestedName: string,
    format: 'png' | 'svg'
  ): Promise<FileSaveResult> {
    const cleanBase = suggestedName.replace(/\.[^/.]+$/, '').replace(/[\\/:*?"<>|]/g, '_') || '派捷导图'
    const result = await dialog.showSaveDialog(win, {
      title: format === 'png' ? '导出思维导图为 PNG 图片' : '导出思维导图为 SVG 矢量图',
      defaultPath: `${cleanBase}.${format}`,
      filters:
        format === 'png'
          ? [{ name: 'PNG 图片', extensions: ['png'] }]
          : [{ name: 'SVG 矢量图', extensions: ['svg'] }]
    })

    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true }
    }

    try {
      if (format === 'png') {
        const base64 = dataUrlOrText.replace(/^data:image\/png;base64,/, '')
        writeFileSync(result.filePath, Buffer.from(base64, 'base64'))
      } else {
        writeFileSync(result.filePath, dataUrlOrText, 'utf-8')
      }
      return {
        ok: true,
        filePath: result.filePath,
        fileName: basename(result.filePath)
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : '导出文件失败'
      }
    }
  }

  watchFile(filePath: string | null, onExternalChange: (filePath: string, content: string) => void): void {
    this.unwatch()
    if (!filePath || !existsSync(filePath)) return

    this.watchedPath = filePath
    const targetDir = dirname(filePath)
    const targetBase = basename(filePath)
    const isCaseInsensitive = process.platform === 'win32' || process.platform === 'darwin'

    try {
      // Watch the parent directory instead of the single file inode so atomic rename-saves
      // from editors like VS Code, Typora, or Vim continue to fire reliably.
      this.watcher = watch(targetDir, { persistent: false }, (_eventType, changedName) => {
        if (changedName) {
          const matches = isCaseInsensitive
            ? changedName.toLowerCase() === targetBase.toLowerCase()
            : changedName === targetBase
          if (!matches) return
        }
        if (Date.now() - this.lastSelfWriteAt < 1200) return

        if (this.watchDebounce) {
          clearTimeout(this.watchDebounce)
        }
        this.watchDebounce = setTimeout(() => {
          if (!this.watchedPath || !existsSync(this.watchedPath)) return
          try {
            const content = readFileSync(this.watchedPath, 'utf-8').replace(/^\uFEFF/, '')
            onExternalChange(this.watchedPath, content)
          } catch {
            // File might be temporarily locked by external editor
          }
        }, 300)
      })
    } catch {
      this.watcher = null
    }
  }

  unwatch(): void {
    if (this.watchDebounce) {
      clearTimeout(this.watchDebounce)
      this.watchDebounce = null
    }
    if (this.watcher) {
      this.watcher.close()
      this.watcher = null
    }
    this.watchedPath = null
  }
}

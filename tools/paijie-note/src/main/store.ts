import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { AppSettings } from '../shared/types'

export const DEFAULT_SETTINGS: AppSettings = {
  alwaysOnTop: true,
  opacity: 1,
  theme: 'light',
  viewMode: 'markdown',
  markdownSubMode: 'edit',
  autoSave: true,
  mindMapDirection: 1,
  globalShortcut: 'CommandOrControl+Alt+P',
  recentFiles: [],
  lastFilePath: null,
  draftContent: null,
  windowBounds: {
    width: 960,
    height: 680
  }
}

export class SettingsStore {
  private filePath: string
  private cache: AppSettings

  constructor() {
    this.filePath = join(app.getPath('userData'), 'paijie-note-settings.json')
    this.cache = this.load()
  }

  private load(): AppSettings {
    try {
      if (!existsSync(this.filePath)) {
        return structuredClone(DEFAULT_SETTINGS)
      }
      const raw = readFileSync(this.filePath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<AppSettings>
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        opacity: clampOpacity(parsed.opacity ?? DEFAULT_SETTINGS.opacity),
        recentFiles: Array.isArray(parsed.recentFiles)
          ? parsed.recentFiles.filter((item): item is string => typeof item === 'string').slice(0, 12)
          : [],
        windowBounds: {
          ...DEFAULT_SETTINGS.windowBounds,
          ...(parsed.windowBounds ?? {})
        }
      }
    } catch {
      return structuredClone(DEFAULT_SETTINGS)
    }
  }

  private persist(): void {
    try {
      const dir = dirname(this.filePath)
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true })
      }
      const payload = JSON.stringify(this.cache, null, 2)
      const tmpPath = `${this.filePath}.tmp`
      writeFileSync(tmpPath, payload, 'utf-8')
      try {
        renameSync(tmpPath, this.filePath)
      } catch {
        writeFileSync(this.filePath, payload, 'utf-8')
      }
    } catch {
      // Ignore disk write failure on shutdown
    }
  }

  getAll(): AppSettings {
    return structuredClone(this.cache)
  }

  update(partial: Partial<AppSettings>): AppSettings {
    this.cache = {
      ...this.cache,
      ...partial,
      opacity:
        partial.opacity !== undefined ? clampOpacity(partial.opacity) : this.cache.opacity,
      windowBounds: partial.windowBounds
        ? { ...this.cache.windowBounds, ...partial.windowBounds }
        : this.cache.windowBounds
    }
    this.persist()
    return this.getAll()
  }

  addRecentFile(filePath: string): string[] {
    const normalized = filePath.trim()
    if (!normalized) return this.cache.recentFiles
    const next = [normalized, ...this.cache.recentFiles.filter((p) => p !== normalized)].slice(
      0,
      10
    )
    this.cache.recentFiles = next
    this.cache.lastFilePath = normalized
    this.persist()
    return [...next]
  }

  removeRecentFile(filePath: string): string[] {
    this.cache.recentFiles = this.cache.recentFiles.filter((p) => p !== filePath)
    if (this.cache.lastFilePath === filePath) {
      this.cache.lastFilePath = null
    }
    this.persist()
    return [...this.cache.recentFiles]
  }
}

export function clampOpacity(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(1, Math.max(0.35, Math.round(value * 100) / 100))
}

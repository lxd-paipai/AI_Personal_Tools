import type { PaiJieAPI } from '../shared/types'

declare global {
  interface Window {
    paijieAPI: PaiJieAPI
  }
}

export {}

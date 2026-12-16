import type { Hono } from 'hono';
import type { PluginManifest } from '../../shared/types';
import type { AppEnv } from '../context';

export interface PaiXiangPlugin {
  manifest: PluginManifest;
  /** Mounted automatically at /api/apps/<manifest.id> */
  mountApi?: (router: Hono<AppEnv>) => void;
  /** Optional custom top-level routes (e.g. /go/:slug) */
  mountPublic?: (app: Hono<AppEnv>) => void;
}

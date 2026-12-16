export type ShareKind = 'file' | 'text';
export type Visibility = 'public' | 'private';
export type ServiceVisibility = 'public' | 'admin';
export type ServiceMode = 'link' | 'iframe' | 'proxy';
export type StorageBackendKind = 'inline' | 'r2' | 'd1-chunks' | 'local-fs';
export type RuntimeKind = 'cloudflare-workers' | 'node';

export interface ShareRecord {
  id: string;
  code: string;
  kind: ShareKind;
  title: string;
  description: string;
  fileName: string | null;
  mimeType: string;
  sizeBytes: number;
  textContent: string | null;
  storageBackend: StorageBackendKind;
  storageKey: string | null;
  visibility: Visibility;
  maxDownloads: number | null;
  downloadCount: number;
  expiresAt: string | null;
  createdAt: string;
}

export interface SharePublicDTO {
  id: string;
  code: string;
  kind: ShareKind;
  title: string;
  description: string;
  fileName: string | null;
  mimeType: string;
  sizeBytes: number;
  textContent: string | null;
  storageBackend: StorageBackendKind;
  visibility: Visibility;
  maxDownloads: number | null;
  downloadCount: number;
  remainingDownloads: number | null;
  expiresAt: string | null;
  expired: boolean;
  exhausted: boolean;
  createdAt: string;
  previewKind: PreviewKind;
  sharePath: string;
  downloadUrl: string;
  previewUrl: string;
}

export type PreviewKind = 'image' | 'pdf' | 'markdown' | 'text' | 'audio' | 'video' | 'none';

export interface ServiceRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  targetUrl: string;
  mode: ServiceMode;
  visibility: ServiceVisibility;
  icon: string;
  accent: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceDTO extends ServiceRecord {
  proxyPath: string;
}

export interface ServiceHealthResult {
  serviceId: string;
  slug: string;
  ok: boolean;
  status: number | null;
  latencyMs: number;
  checkedAt: string;
  error?: string;
}

export interface ShortLinkRecord {
  slug: string;
  targetUrl: string;
  title: string;
  clicks: number;
  createdAt: string;
}

export interface PluginManifest {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  visibility: ServiceVisibility;
  version: string;
  appPath: string;
  apiBasePath: string;
}

export interface RuntimeInfo {
  appName: string;
  version: string;
  siteTitle: string;
  siteSubtitle: string;
  runtime: RuntimeKind;
  blobBackend: 'r2' | 'd1-chunks' | 'local-fs';
  maxFileSizeBytes: number;
  allowPrivateProxy: boolean;
  authConfigured: boolean;
  plugins: PluginManifest[];
}

export interface ApiErrorBody {
  error: string;
  code?: string;
}

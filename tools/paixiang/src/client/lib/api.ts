import type {
  RuntimeInfo,
  ServiceDTO,
  ServiceHealthResult,
  ServiceMode,
  ServiceVisibility,
  SharePublicDTO,
  ShortLinkRecord,
  Visibility
} from '../../shared/types';

export class ApiClientError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    throw new ApiClientError(
      typeof data.error === 'string' ? data.error : `请求失败 (${res.status})`,
      res.status,
      typeof data.code === 'string' ? data.code : undefined
    );
  }
  return data as T;
}

export const api = {
  getSystemInfo(): Promise<RuntimeInfo> {
    return requestJson('/api/system/info');
  },

  getAuthStatus(): Promise<{ authenticated: boolean; authConfigured: boolean }> {
    return requestJson('/api/auth/me');
  },

  login(password: string): Promise<{ authenticated: boolean; token: string }> {
    return requestJson('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, scope: 'web' })
    });
  },

  logout(): Promise<{ authenticated: boolean }> {
    return requestJson('/api/auth/logout', { method: 'POST' });
  },

  getPublicShares(): Promise<{ items: SharePublicDTO[] }> {
    return requestJson('/api/shares/public');
  },

  getAdminShares(): Promise<{ items: SharePublicDTO[] }> {
    return requestJson('/api/shares/admin/list');
  },

  getShareByCode(code: string): Promise<{ item: SharePublicDTO }> {
    return requestJson(`/api/shares/${encodeURIComponent(code)}`);
  },

  async createFileShare(params: {
    file: File;
    title?: string;
    description?: string;
    code?: string;
    expire?: string;
    maxDownloads?: string;
    visibility: Visibility;
  }): Promise<{ item: SharePublicDTO }> {
    const form = new FormData();
    form.append('file', params.file);
    if (params.title) form.append('title', params.title);
    if (params.description) form.append('description', params.description);
    if (params.code) form.append('code', params.code);
    if (params.expire) form.append('expire', params.expire);
    if (params.maxDownloads) form.append('maxDownloads', params.maxDownloads);
    form.append('visibility', params.visibility);
    return requestJson('/api/shares', { method: 'POST', body: form });
  },

  createTextShare(params: {
    title?: string;
    description?: string;
    content: string;
    fileName?: string;
    code?: string;
    expire?: string;
    maxDownloads?: string;
    visibility: Visibility;
  }): Promise<{ item: SharePublicDTO }> {
    return requestJson('/api/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
  },

  deleteShare(idOrCode: string): Promise<{ deleted: boolean }> {
    return requestJson(`/api/shares/${encodeURIComponent(idOrCode)}`, { method: 'DELETE' });
  },

  cleanupExpiredShares(): Promise<{ removedCount: number }> {
    return requestJson('/api/shares/admin/cleanup', { method: 'POST' });
  },

  getServices(): Promise<{ items: ServiceDTO[] }> {
    return requestJson('/api/services');
  },

  saveService(params: {
    id?: string;
    slug?: string;
    name: string;
    description?: string;
    category?: string;
    targetUrl: string;
    mode: ServiceMode;
    visibility: ServiceVisibility;
    icon?: string;
    accent?: string;
  }): Promise<{ item: ServiceDTO }> {
    return requestJson('/api/services', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
  },

  deleteService(id: string): Promise<{ deleted: boolean }> {
    return requestJson(`/api/services/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  checkServiceHealth(id: string): Promise<ServiceHealthResult> {
    return requestJson(`/api/services/${encodeURIComponent(id)}/health`);
  },

  // Built-in Micro-App: ShortLink
  getShortLinks(): Promise<{ items: ShortLinkRecord[] }> {
    return requestJson('/api/apps/shortlink/links');
  },

  createShortLink(params: {
    targetUrl: string;
    slug?: string;
    title?: string;
  }): Promise<{ item: ShortLinkRecord; shortPath: string }> {
    return requestJson('/api/apps/shortlink/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
  },

  deleteShortLink(slug: string): Promise<{ deleted: boolean }> {
    return requestJson(`/api/apps/shortlink/links/${encodeURIComponent(slug)}`, {
      method: 'DELETE'
    });
  },

  // Built-in Micro-App: MdLab
  getMdTemplates(): Promise<{
    items: Array<{ id: string; name: string; fileName: string; content: string }>;
  }> {
    return requestJson('/api/apps/md-lab/templates');
  }
};

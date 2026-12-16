import {
  Check,
  Copy,
  ExternalLink,
  FileUp,
  LogOut,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Type
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatBytes } from '../../shared/format';
import type {
  RuntimeInfo,
  ServiceDTO,
  ServiceMode,
  ServiceVisibility,
  SharePublicDTO,
  Visibility
} from '../../shared/types';
import { ShareResultModal } from '../components/ShareResultModal';
import { api } from '../lib/api';

interface AdminPageProps {
  info: RuntimeInfo | null;
  isAdmin: boolean;
  onAuthChange: (authenticated: boolean) => void;
  navigate: (path: string) => void;
}

type AdminTab = 'shares' | 'services' | 'system';

export function AdminPage({ info, isAdmin, onAuthChange, navigate }: AdminPageProps) {
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [tab, setTab] = useState<AdminTab>('shares');

  // Share publish state
  const [publishMode, setPublishMode] = useState<'file' | 'text'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [textContent, setTextContent] = useState('');
  const [textFileName, setTextFileName] = useState('share.md');
  const [shareTitle, setShareTitle] = useState('');
  const [shareDesc, setShareDesc] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [expire, setExpire] = useState('7d');
  const [maxDownloads, setMaxDownloads] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [uploading, setUploading] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [createdShare, setCreatedShare] = useState<SharePublicDTO | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Share list
  const [shares, setShares] = useState<SharePublicDTO[]>([]);
  const [loadingShares, setLoadingShares] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Service form & list
  const [services, setServices] = useState<ServiceDTO[]>([]);
  const [svcId, setSvcId] = useState<string | undefined>(undefined);
  const [svcName, setSvcName] = useState('');
  const [svcSlug, setSvcSlug] = useState('');
  const [svcUrl, setSvcUrl] = useState('');
  const [svcCategory, setSvcCategory] = useState('我的服务');
  const [svcDesc, setSvcDesc] = useState('');
  const [svcMode, setSvcMode] = useState<ServiceMode>('link');
  const [svcVisibility, setSvcVisibility] = useState<ServiceVisibility>('public');
  const [svcSaving, setSvcSaving] = useState(false);
  const [svcError, setSvcError] = useState<string | null>(null);

  const loadAdminData = async () => {
    if (!isAdmin) return;
    setLoadingShares(true);
    try {
      const [sharesRes, servicesRes] = await Promise.all([
        api.getAdminShares(),
        api.getServices()
      ]);
      setShares(sharesRes.items);
      setServices(servicesRes.items);
    } finally {
      setLoadingShares(false);
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, [isAdmin]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      await api.login(password);
      setPassword('');
      onAuthChange(true);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : '登录失败');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await api.logout();
    onAuthChange(false);
  };

  const handlePublishShare = async (e: React.FormEvent) => {
    e.preventDefault();
    setShareError(null);
    setUploading(true);
    try {
      const res =
        publishMode === 'file'
          ? await (async () => {
              if (!selectedFile) throw new Error('请先选择或拖拽要上传的文件');
              return api.createFileShare({
                file: selectedFile,
                title: shareTitle || undefined,
                description: shareDesc || undefined,
                code: customCode || undefined,
                expire,
                maxDownloads,
                visibility
              });
            })()
          : await api.createTextShare({
              content: textContent,
              fileName: textFileName || 'note.md',
              title: shareTitle || undefined,
              description: shareDesc || undefined,
              code: customCode || undefined,
              expire,
              maxDownloads,
              visibility
            });

      setCreatedShare(res.item);
      setSelectedFile(null);
      setTextContent('');
      setShareTitle('');
      setShareDesc('');
      setCustomCode('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadAdminData();
    } catch (err) {
      setShareError(err instanceof Error ? err.message : '发布失败');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteShare = async (id: string) => {
    await api.deleteShare(id);
    await loadAdminData();
  };

  const handleCleanupExpired = async () => {
    const res = await api.cleanupExpiredShares();
    if (res.removedCount >= 0) {
      await loadAdminData();
    }
  };

  const handleCopyShareLink = async (item: SharePublicDTO) => {
    await navigator.clipboard.writeText(`${window.location.origin}${item.sharePath}`);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const resetServiceForm = () => {
    setSvcId(undefined);
    setSvcName('');
    setSvcSlug('');
    setSvcUrl('');
    setSvcCategory('我的服务');
    setSvcDesc('');
    setSvcMode('link');
    setSvcVisibility('public');
    setSvcError(null);
  };

  const handleEditService = (svc: ServiceDTO) => {
    setSvcId(svc.id);
    setSvcName(svc.name);
    setSvcSlug(svc.slug);
    setSvcUrl(svc.targetUrl);
    setSvcCategory(svc.category);
    setSvcDesc(svc.description);
    setSvcMode(svc.mode);
    setSvcVisibility(svc.visibility);
    setSvcError(null);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setSvcError(null);
    setSvcSaving(true);
    try {
      await api.saveService({
        id: svcId,
        name: svcName,
        slug: svcSlug || undefined,
        targetUrl: svcUrl,
        category: svcCategory || '我的服务',
        description: svcDesc,
        mode: svcMode,
        visibility: svcVisibility
      });
      resetServiceForm();
      await loadAdminData();
    } catch (err) {
      setSvcError(err instanceof Error ? err.message : '保存服务失败');
    } finally {
      setSvcSaving(false);
    }
  };

  const handleDeleteService = async (id: string) => {
    await api.deleteService(id);
    await loadAdminData();
  };

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">站长管理台登录</h1>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          登录后可上传分享文件、发布 Markdown 文档、管理外部远程服务与反向代理网关。
        </p>

        {info && !info.authConfigured && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            检测到当前实例尚未设置管理员密码。Cloudflare 部署请先执行：
            <code className="mt-1 block rounded bg-black/10 px-2 py-1 font-mono">
              npx wrangler secret put ADMIN_PASSWORD
            </code>
          </div>
        )}

        <form onSubmit={handleLogin} className="mt-5 space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">管理员口令</label>
            <input
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="输入服务端配置的 ADMIN_PASSWORD"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          {loginError && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{loginError}</p>}
          <button
            type="submit"
            disabled={loggingIn}
            className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
          >
            {loggingIn ? '验证中…' : '登录管理台'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Admin Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'shares', label: `资源共享 (${shares.length})` },
              { id: 'services', label: `服务与代理 (${services.length})` },
              { id: 'system', label: '运行与部署状态' }
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                tab === item.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void handleLogout()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>退出登录</span>
        </button>
      </div>

      {/* TAB 1: Shares Publisher & Manager */}
      {tab === 'shares' && (
        <div className="space-y-6">
          <form
            onSubmit={handlePublishShare}
            className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">发布新资源</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  当前单文件上限：{formatBytes(info?.maxFileSizeBytes ?? 4 * 1024 * 1024)}（存储后端：
                  <code className="font-mono">{info?.blobBackend || 'local-fs'}</code>）
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs dark:border-slate-700 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setPublishMode('file')}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-medium transition ${
                    publishMode === 'file'
                      ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
                      : 'text-slate-500'
                  }`}
                >
                  <FileUp className="h-3.5 w-3.5" />
                  <span>上传文件</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPublishMode('text')}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-medium transition ${
                    publishMode === 'text'
                      ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
                      : 'text-slate-500'
                  }`}
                >
                  <Type className="h-3.5 w-3.5" />
                  <span>文本 / Markdown</span>
                </button>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              {publishMode === 'file' ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer.files?.[0];
                    if (f) {
                      setSelectedFile(f);
                      if (!shareTitle) setShareTitle(f.name);
                    }
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center transition hover:border-indigo-400 hover:bg-indigo-50/30 dark:border-slate-700 dark:bg-slate-950/60"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setSelectedFile(f);
                      if (f && !shareTitle) setShareTitle(f.name);
                    }}
                  />
                  <FileUp className="h-8 w-8 text-indigo-500" />
                  {selectedFile ? (
                    <div className="mt-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {selectedFile.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatBytes(selectedFile.size)} · 点击可重新选择
                      </p>
                    </div>
                  ) : (
                    <div className="mt-2">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        拖拽文件到此处，或点击选择本地文件
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        支持图片、PDF、Markdown、压缩包、音视频等任意格式
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={textFileName}
                    onChange={(e) => setTextFileName(e.target.value)}
                    placeholder="文件名（例如 note.md / snippet.ts / config.json，用于识别高亮与渲染模式）"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <textarea
                    rows={6}
                    value={textContent}
                    onChange={(e) => setTextContent(e.target.value)}
                    placeholder="粘贴文本、代码片段或 Markdown 文档内容…"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <input
                  type="text"
                  value={shareTitle}
                  onChange={(e) => setShareTitle(e.target.value)}
                  placeholder="资源标题（可选，默认使用文件名）"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={shareDesc}
                  onChange={(e) => setShareDesc(e.target.value)}
                  placeholder="简要说明 / 备注（可选）"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={customCode}
                  onChange={(e) => setCustomCode(e.target.value)}
                  placeholder="自定义提取码（留空自动生成 6 位码）"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-sm uppercase outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={expire}
                  onChange={(e) => setExpire(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="1h">有效期：1 小时</option>
                  <option value="24h">有效期：24 小时</option>
                  <option value="7d">有效期：7 天</option>
                  <option value="30d">有效期：30 天</option>
                  <option value="never">有效期：长期有效</option>
                </select>
                <select
                  value={maxDownloads}
                  onChange={(e) => setMaxDownloads(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">下载次数：不限制</option>
                  <option value="1">下载次数：1 次（阅后即焚）</option>
                  <option value="5">下载次数：最多 5 次</option>
                  <option value="10">下载次数：最多 10 次</option>
                  <option value="50">下载次数：最多 50 次</option>
                </select>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as Visibility)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="private">可见性：私密（凭提取码 / 直链访问）</option>
                  <option value="public">可见性：公开（展示在首页资源广场）</option>
                </select>
              </div>

              {shareError && <p className="text-sm font-medium text-rose-600 dark:text-rose-400">{shareError}</p>}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={uploading}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{uploading ? '发布中…' : '立即发布并生成提取码'}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Existing shares table */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">已发布资源列表</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCleanupExpired()}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  清理过期/耗尽项
                </button>
                <button
                  type="button"
                  onClick={() => void loadAdminData()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>刷新</span>
                </button>
              </div>
            </div>

            {loadingShares ? (
              <div className="py-10 text-center text-sm text-slate-500">加载中…</div>
            ) : shares.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">暂无分享记录</div>
            ) : (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {shares.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                          {item.code}
                        </span>
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {item.title}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-slate-800">
                          {item.visibility === 'public' ? '公开' : '私密'}
                        </span>
                        {(item.expired || item.exhausted) && (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                            {item.expired ? '已过期' : '次数已尽'}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                        <span>{formatBytes(item.sizeBytes)}</span>
                        <span>
                          下载 {item.downloadCount}
                          {item.maxDownloads !== null ? ` / ${item.maxDownloads}` : ''}
                        </span>
                        <span>后端：{item.storageBackend}</span>
                        <span>{new Date(item.createdAt).toLocaleString('zh-CN')}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyShareLink(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        {copiedId === item.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedId === item.id ? '已复制' : '复制链接'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/s/${item.code}`)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 dark:border-slate-700"
                        title="打开取件页"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteShare(item.id)}
                        className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:hover:bg-rose-500/10"
                        title="删除资源"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: External Services & Reverse Proxy Manager */}
      {tab === 'services' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveService}
            className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {svcId ? '编辑服务' : '登记新远程服务'}
              </h2>
              {svcId && (
                <button
                  type="button"
                  onClick={resetServiceForm}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  取消编辑
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              把你部署在 Cloudflare Workers、Vercel、Hugging Face Spaces、Render 或本地 Tunnel 的服务统一收口到派享门户。
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <input
                type="text"
                required
                value={svcName}
                onChange={(e) => setSvcName(e.target.value)}
                placeholder="服务名称（如：AI 助手 / 个人博客）"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={svcSlug}
                onChange={(e) => setSvcSlug(e.target.value)}
                placeholder="路径标识 slug（如 my-api，用于 /proxy/my-api）"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="url"
                required
                value={svcUrl}
                onChange={(e) => setSvcUrl(e.target.value)}
                placeholder="目标地址（https://...）"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={svcCategory}
                onChange={(e) => setSvcCategory(e.target.value)}
                placeholder="分组名（如：我的服务 / AI 应用）"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={svcMode}
                onChange={(e) => setSvcMode(e.target.value as ServiceMode)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="link">接入模式：门户直达链接</option>
                <option value="iframe">接入模式：门户内嵌窗口</option>
                <option value="proxy">接入模式：反向代理网关 (/proxy/:slug)</option>
              </select>
              <select
                value={svcVisibility}
                onChange={(e) => setSvcVisibility(e.target.value as ServiceVisibility)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="public">可见性：公开（门户访客可见）</option>
                <option value="admin">可见性：私密（仅管理员登录可见/可代理）</option>
              </select>
            </div>
            <input
              type="text"
              value={svcDesc}
              onChange={(e) => setSvcDesc(e.target.value)}
              placeholder="服务简介（可选）"
              className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            />

            {svcError && <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{svcError}</p>}

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={svcSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                <span>{svcSaving ? '保存中…' : svcId ? '更新服务' : '添加服务'}</span>
              </button>
            </div>
          </form>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">已登记服务</h3>
            {services.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">暂未添加外部服务</div>
            ) : (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {services.map((svc) => (
                  <div
                    key={svc.id}
                    className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {svc.name}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {svc.mode === 'proxy' ? svc.proxyPath : svc.mode}
                        </span>
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                          {svc.category}
                        </span>
                        {svc.visibility === 'admin' && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                            私密
                          </span>
                        )}
                      </div>
                      <div className="mt-1 truncate font-mono text-xs text-slate-400">
                        {svc.targetUrl}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleEditService(svc)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteService(svc.id)}
                        className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: System & CLI Guide */}
      {tab === 'system' && info && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <Server className="h-5 w-5 text-indigo-500" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">运行时与存储状态</h2>
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                <dt className="text-slate-500">当前版本</dt>
                <dd className="font-mono font-semibold">v{info.version}</dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                <dt className="text-slate-500">运行模式</dt>
                <dd className="font-mono font-semibold">{info.runtime}</dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                <dt className="text-slate-500">文件存储后端</dt>
                <dd className="font-mono font-semibold">{info.blobBackend}</dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                <dt className="text-slate-500">单文件上传上限</dt>
                <dd className="font-mono font-semibold">{formatBytes(info.maxFileSizeBytes)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">内网反向代理开关</dt>
                <dd className="font-mono font-semibold">
                  {info.allowPrivateProxy ? '已允许 (ALLOW_PRIVATE_PROXY=true)' : '默认安全拦截'}
                </dd>
              </div>
            </dl>
            {info.blobBackend === 'd1-chunks' && (
              <div className="mt-4 rounded-xl bg-indigo-50/80 p-3 text-xs leading-relaxed text-indigo-800 dark:bg-indigo-500/10 dark:text-indigo-200">
                提示：当前运行在 Cloudflare <strong>免绑卡 D1 分片模式</strong>（适合文档、笔记与中小文件）。如需上传更大文件，只需在 Cloudflare 控制台开通免费 R2（10 GB 存储 + 0 流量费），并在 <code className="font-mono">wrangler.jsonc</code> 中取消 <code className="font-mono">r2_buckets</code> 注释即可自动无缝升级。
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <Terminal className="h-5 w-5 text-emerald-500" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Win / macOS 命令行（CLI）快速接入
              </h2>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              在 Windows 或 macOS 终端连接当前派享站点，即可一键上传本地文件、同步派捷笔记 `.md` 并生成提取码：
            </p>
            <pre className="mt-4 overflow-x-auto rounded-2xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
{`# 1. 登录并保存远程派享站点
paixiang login ${window.location.origin}

# 2. 一键上传本地文件或派捷笔记 .md
paixiang share ./notes.md --expire 7d --public

# 3. 直接分享文本片段
paixiang share --text "会议接入地址：https://..." --title "临时备忘"

# 4. 查看远程资源列表与状态
paixiang ls
paixiang status`}
            </pre>
          </div>
        </div>
      )}

      <ShareResultModal
        share={createdShare}
        onClose={() => setCreatedShare(null)}
        onOpenDetail={(code) => navigate(`/s/${code}`)}
      />
    </div>
  );
}

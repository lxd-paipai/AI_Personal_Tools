import {
  ArrowRight,
  Clock,
  Download,
  FileArchive,
  FileCode2,
  FileImage,
  FileText,
  Film,
  Music,
  PackageOpen,
  Search,
  Sparkles
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatBytes, normalizeCode } from '../../shared/format';
import type { PreviewKind, RuntimeInfo, SharePublicDTO } from '../../shared/types';
import { api } from '../lib/api';

interface HomePageProps {
  info: RuntimeInfo | null;
  navigate: (path: string) => void;
}

function renderKindIcon(kind: PreviewKind) {
  switch (kind) {
    case 'image':
      return <FileImage className="h-5 w-5 text-emerald-500" />;
    case 'markdown':
      return <FileText className="h-5 w-5 text-indigo-500" />;
    case 'text':
      return <FileCode2 className="h-5 w-5 text-cyan-500" />;
    case 'video':
      return <Film className="h-5 w-5 text-rose-500" />;
    case 'audio':
      return <Music className="h-5 w-5 text-amber-500" />;
    case 'pdf':
      return <FileText className="h-5 w-5 text-red-500" />;
    default:
      return <FileArchive className="h-5 w-5 text-slate-500" />;
  }
}

function formatExpiry(expiresAt: string | null): string {
  if (!expiresAt) return '长期有效';
  const diffMs = Date.parse(expiresAt) - Date.now();
  if (diffMs <= 0) return '已过期';
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  if (hours < 1) {
    const mins = Math.max(1, Math.ceil(diffMs / (1000 * 60)));
    return `${mins} 分钟后过期`;
  }
  if (hours < 48) return `${hours} 小时后过期`;
  return `${Math.ceil(hours / 24)} 天后过期`;
}

export function HomePage({ info, navigate }: HomePageProps) {
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [publicShares, setPublicShares] = useState<SharePublicDTO[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setLoadingPublic(true);
    api
      .getPublicShares()
      .then((res) => setPublicShares(res.items))
      .catch(() => setPublicShares([]))
      .finally(() => setLoadingPublic(false));
  }, []);

  const handlePickup = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeCode(codeInput);
    if (!code) {
      setCodeError('请输入提取码或粘贴完整分享链接');
      return;
    }
    setCodeError(null);
    setChecking(true);
    try {
      await api.getShareByCode(code);
      navigate(`/s/${code}`);
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : '提取码无效或已过期');
    } finally {
      setChecking(false);
    }
  };

  const filteredPublic = publicShares.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      (item.fileName || '').toLowerCase().includes(q) ||
      item.code.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-10">
      {/* Pickup Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-br from-white via-indigo-50/40 to-cyan-50/50 p-7 shadow-sm sm:p-10 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/30">
        <div className="mx-auto max-w-2xl text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200/80 bg-white/80 px-3 py-1 text-xs font-medium text-indigo-700 shadow-xs dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {info?.runtime === 'cloudflare-workers'
                ? '运行于 Cloudflare 边缘网络 · 全球高速免费访问'
                : '运行于自托管 Node 服务端 · 轻量开放'}
            </span>
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
            输入提取码，立即取件或在线预览
          </h1>
          <p className="mt-2.5 text-sm text-slate-600 sm:text-base dark:text-slate-400">
            支持 6 位提取码或完整分享链接，内置图片、PDF、Markdown、代码与音视频在线预览
          </p>

          <form onSubmit={handlePickup} className="mt-6 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <PackageOpen className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value);
                  if (codeError) setCodeError(null);
                }}
                placeholder="输入提取码（如 A7K9M2）或粘贴 /s/ 链接"
                className="w-full rounded-2xl border border-slate-300 bg-white py-3.5 pr-4 pl-12 font-mono text-base tracking-wider text-slate-900 shadow-xs outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={checking}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:opacity-60"
            >
              <span>{checking ? '查询中…' : '立即提取'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {codeError && (
            <p className="mt-3 text-sm font-medium text-rose-600 dark:text-rose-400">{codeError}</p>
          )}
        </div>
      </section>

      {/* Public Resource Gallery */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">公开资源广场</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              仅展示站长明确公开的资源；私密资源请使用上方提取码或分享直链访问
            </p>
          </div>
          {publicShares.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="筛选公开资源…"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 dark:border-slate-800 dark:bg-slate-900"
              />
            </div>
          )}
        </div>

        {loadingPublic ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
        ) : filteredPublic.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900/50">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {publicShares.length === 0 ? '暂未发布公开资源' : '没有匹配的公开资源'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              站长可在管理台上传文件或发布 Markdown 笔记，勾选「公开展示」后即会出现在这里
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
              >
                前往管理台发布
              </button>
              <button
                type="button"
                onClick={() => navigate('/services')}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                逛逛服务门户
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredPublic.map((item) => (
              <article
                key={item.id}
                onClick={() => navigate(`/s/${item.code}`)}
                className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/60"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800">
                      {renderKindIcon(item.previewKind)}
                    </div>
                    <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {item.code}
                    </span>
                  </div>
                  <h3 className="mt-3 line-clamp-1 text-base font-bold text-slate-900 group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
                    {item.title}
                  </h3>
                  {item.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {formatExpiry(item.expiresAt)}
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span>{formatBytes(item.sizeBytes)}</span>
                    <span className="inline-flex items-center gap-0.5">
                      <Download className="h-3.5 w-3.5" />
                      {item.downloadCount}
                    </span>
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

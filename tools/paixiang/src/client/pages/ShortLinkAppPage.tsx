import { ArrowLeft, Check, Copy, ExternalLink, Link2, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ShortLinkRecord } from '../../shared/types';
import { api } from '../lib/api';

interface ShortLinkAppPageProps {
  isAdmin: boolean;
  navigate: (path: string) => void;
}

export function ShortLinkAppPage({ isAdmin, navigate }: ShortLinkAppPageProps) {
  const [links, setLinks] = useState<ShortLinkRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [targetUrl, setTargetUrl] = useState('');
  const [slug, setSlug] = useState('');
  const [title, setTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const loadLinks = () => {
    if (!isAdmin) return;
    setLoading(true);
    api
      .getShortLinks()
      .then((res) => setLinks(res.items))
      .catch((err) => setError(err instanceof Error ? err.message : '加载短链失败'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadLinks();
  }, [isAdmin]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.createShortLink({ targetUrl, slug: slug || undefined, title: title || undefined });
      setTargetUrl('');
      setSlug('');
      setTitle('');
      loadLinks();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建短链失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (itemSlug: string) => {
    await api.deleteShortLink(itemSlug);
    loadLinks();
  };

  const copyShortUrl = async (itemSlug: string) => {
    await navigator.clipboard.writeText(`${window.location.origin}/go/${itemSlug}`);
    setCopiedSlug(itemSlug);
    setTimeout(() => setCopiedSlug(null), 1600);
  };

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate('/services')}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>返回服务门户</span>
      </button>

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
            <Link2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">短链工坊</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              派享内置示范微应用：将长网址映射为 <code className="font-mono">/go/&lt;slug&gt;</code>，支持点击次数统计
            </p>
          </div>
        </div>

        {!isAdmin ? (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/70 p-5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <p>短链访问（<code className="font-mono">/go/:slug</code>）对所有访客开放；创建与管理短链需先登录管理员账户。</p>
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              前往管理台登录
            </button>
          </div>
        ) : (
          <form onSubmit={handleCreate} className="mt-6 grid gap-3 sm:grid-cols-12">
            <input
              type="url"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="目标长链接（https://...）"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 sm:col-span-5 dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="自定义短码（可选，如 docs）"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-indigo-500 sm:col-span-3 dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="备注名称（可选）"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60 sm:col-span-2"
            >
              <Plus className="h-4 w-4" />
              <span>生成短链</span>
            </button>
          </form>
        )}

        {error && <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      </div>

      {isAdmin && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">加载中…</div>
          ) : links.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">还没有创建过短链</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {links.map((item) => (
                <div
                  key={item.slug}
                  className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-indigo-600 dark:text-indigo-400">
                        /go/{item.slug}
                      </span>
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {item.title}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-slate-800">
                        {item.clicks} 次访问
                      </span>
                    </div>
                    <div className="mt-1 truncate text-xs text-slate-400">{item.targetUrl}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyShortUrl(item.slug)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      {copiedSlug === item.slug ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedSlug === item.slug ? '已复制' : '复制'}</span>
                    </button>
                    <a
                      href={`/go/${item.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 dark:border-slate-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.slug)}
                      className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

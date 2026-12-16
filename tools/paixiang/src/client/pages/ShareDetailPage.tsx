import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  HardDrive,
  QrCode,
  Share2
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatBytes } from '../../shared/format';
import type { SharePublicDTO } from '../../shared/types';
import { PreviewPane } from '../components/PreviewPane';
import { api } from '../lib/api';
import { generateQrDataUrl } from '../lib/qrcode';

interface ShareDetailPageProps {
  code: string;
  navigate: (path: string) => void;
}

export function ShareDetailPage({ code, navigate }: ShareDetailPageProps) {
  const [share, setShare] = useState<SharePublicDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrUrl, setQrUrl] = useState('');

  const loadShare = () => {
    setLoading(true);
    setError(null);
    api
      .getShareByCode(code)
      .then((res) => setShare(res.item))
      .catch((err) => {
        setShare(null);
        setError(err instanceof Error ? err.message : '加载资源失败');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadShare();
  }, [code]);

  useEffect(() => {
    if (!showQr || !share) return;
    generateQrDataUrl(`${window.location.origin}${share.sharePath}`)
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [showQr, share]);

  const handleCopyLink = async () => {
    if (!share) return;
    await navigator.clipboard.writeText(`${window.location.origin}${share.sharePath}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    if (!share) return;
    const link = document.createElement('a');
    link.href = share.downloadUrl;
    link.download = share.fileName || share.title;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => loadShare(), 1200);
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-slate-500">
        正在获取取件信息（提取码：{code}）…
      </div>
    );
  }

  if (error || !share) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
          <Share2 className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">无法提取该资源</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{error || '资源不存在'}</p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>返回首页重新输入</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate('/')}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>返回资源取件</span>
      </button>

      {/* Metadata & actions card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-indigo-50 px-2.5 py-0.5 font-mono text-xs font-bold tracking-wider text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                提取码 {share.code}
              </span>
              <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {share.kind === 'text' ? '在线文档 / 文本' : '文件分享'}
              </span>
              {share.visibility === 'public' && (
                <span className="rounded-lg bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  公开资源
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{share.title}</h1>
            {share.description && (
              <p className="text-sm text-slate-600 dark:text-slate-400">{share.description}</p>
            )}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <HardDrive className="h-3.5 w-3.5" />
                {formatBytes(share.sizeBytes)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Download className="h-3.5 w-3.5" />
                已下载 {share.downloadCount} 次
                {share.maxDownloads !== null
                  ? `（剩余 ${share.remainingDownloads ?? 0} 次）`
                  : '（不限次数）'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {share.expiresAt
                  ? `有效期至 ${new Date(share.expiresAt).toLocaleString('zh-CN')}`
                  : '长期有效'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? '链接已复制' : '复制链接'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowQr((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <QrCode className="h-4 w-4" />
              <span>二维码</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-500"
            >
              <Download className="h-4 w-4" />
              <span>立即下载</span>
            </button>
          </div>
        </div>

        {showQr && qrUrl && (
          <div className="mt-5 flex items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <img src={qrUrl} alt="分享二维码" className="h-28 w-28 rounded-lg bg-white p-1" />
            <div className="text-xs text-slate-600 dark:text-slate-400">
              <div className="font-semibold text-slate-900 dark:text-white">手机扫码直接打开</div>
              <p className="mt-1">扫描二维码即可在手机或其他设备上直接查看和下载本资源。</p>
            </div>
          </div>
        )}
      </section>

      {/* Rich online preview */}
      <PreviewPane share={share} />
    </div>
  );
}

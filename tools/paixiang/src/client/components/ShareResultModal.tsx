import { Check, Copy, ExternalLink, QrCode, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SharePublicDTO } from '../../shared/types';
import { generateQrDataUrl } from '../lib/qrcode';

interface ShareResultModalProps {
  share: SharePublicDTO | null;
  onClose: () => void;
  onOpenDetail: (code: string) => void;
}

export function ShareResultModal({ share, onClose, onOpenDetail }: ShareResultModalProps) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);

  const shareFullUrl = share ? `${window.location.origin}${share.sharePath}` : '';

  useEffect(() => {
    if (!shareFullUrl) {
      setQrUrl('');
      return;
    }
    generateQrDataUrl(shareFullUrl)
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [shareFullUrl]);

  if (!share) return null;

  const copy = async (value: string, field: 'code' | 'link') => {
    await navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              发布成功
            </span>
            <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">{share.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 rounded-xl bg-slate-50 p-4 text-center dark:bg-slate-950/70">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">取件提取码</div>
          <div className="mt-1 flex items-center justify-center gap-3">
            <span className="font-mono text-3xl font-bold tracking-[0.22em] text-indigo-600 dark:text-indigo-400">
              {share.code}
            </span>
            <button
              type="button"
              onClick={() => copy(share.code, 'code')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {copiedField === 'code' ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedField === 'code' ? '已复制' : '复制'}</span>
            </button>
          </div>
        </div>

        <div className="mt-4">
          <label className="text-xs font-medium text-slate-500">直达分享链接</label>
          <div className="mt-1 flex items-center gap-2">
            <input
              readOnly
              value={shareFullUrl}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            />
            <button
              type="button"
              onClick={() => copy(shareFullUrl, 'link')}
              className="shrink-0 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
            >
              {copiedField === 'link' ? '已复制' : '复制链接'}
            </button>
          </div>
        </div>

        {qrUrl && (
          <div className="mt-4 flex flex-col items-center rounded-xl border border-slate-200 p-3 dark:border-slate-800">
            <div className="mb-2 flex items-center gap-1.5 text-xs text-slate-500">
              <QrCode className="h-3.5 w-3.5" />
              <span>手机扫码直达预览与下载</span>
            </div>
            <img src={qrUrl} alt="分享二维码" className="h-40 w-40 rounded-lg" />
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            完成
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDetail(share.code);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
          >
            <ExternalLink className="h-4 w-4" />
            <span>打开取件页</span>
          </button>
        </div>
      </div>
    </div>
  );
}

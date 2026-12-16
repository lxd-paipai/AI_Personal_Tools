import { Check, Copy, Eye, FileCode2, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SharePublicDTO } from '../../shared/types';
import { renderSafeMarkdown } from '../lib/markdown';

interface PreviewPaneProps {
  share: SharePublicDTO;
}

export function PreviewPane({ share }: PreviewPaneProps) {
  const [textBody, setTextBody] = useState<string | null>(share.textContent);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mdMode, setMdMode] = useState<'rendered' | 'source'>('rendered');

  useEffect(() => {
    setLoadError(null);
    if (share.kind === 'text') {
      setTextBody(share.textContent ?? '');
      return;
    }
    if (share.previewKind === 'markdown' || share.previewKind === 'text') {
      if (share.sizeBytes > 2 * 1024 * 1024) {
        setLoadError('文本文件超过 2 MB，请直接下载查看');
        return;
      }
      setLoading(true);
      fetch(share.previewUrl, { credentials: 'include' })
        .then(async (res) => {
          if (!res.ok) throw new Error('预览加载失败');
          return res.text();
        })
        .then((txt) => setTextBody(txt))
        .catch((err) => setLoadError(err instanceof Error ? err.message : '预览加载失败'))
        .finally(() => setLoading(false));
    }
  }, [share.id, share.kind, share.previewKind, share.previewUrl, share.sizeBytes, share.textContent]);

  const handleCopyText = async () => {
    if (!textBody) return;
    await navigator.clipboard.writeText(textBody);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (share.previewKind === 'image') {
    return (
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100/80 p-4 text-center dark:border-slate-800 dark:bg-slate-900/70">
        <img
          src={share.previewUrl}
          alt={share.title}
          className="mx-auto max-h-[540px] rounded-xl object-contain shadow-sm"
        />
      </div>
    );
  }

  if (share.previewKind === 'pdf') {
    return (
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <iframe
          src={share.previewUrl}
          title={share.title}
          className="h-[600px] w-full border-0"
        />
      </div>
    );
  }

  if (share.previewKind === 'audio') {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <audio controls src={share.previewUrl} className="w-full" />
      </div>
    );
  }

  if (share.previewKind === 'video') {
    return (
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-black dark:border-slate-800">
        <video controls src={share.previewUrl} className="mx-auto max-h-[540px] w-full" />
      </div>
    );
  }

  if (share.previewKind === 'markdown' || share.previewKind === 'text') {
    return (
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            {share.previewKind === 'markdown' ? (
              <FileText className="h-4 w-4 text-indigo-500" />
            ) : (
              <FileCode2 className="h-4 w-4 text-cyan-500" />
            )}
            <span>{share.fileName || '在线预览'}</span>
          </div>
          <div className="flex items-center gap-2">
            {share.previewKind === 'markdown' && (
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setMdMode('rendered')}
                  className={`rounded-md px-2.5 py-1 transition ${
                    mdMode === 'rendered'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  渲染视图
                </button>
                <button
                  type="button"
                  onClick={() => setMdMode('source')}
                  className={`rounded-md px-2.5 py-1 transition ${
                    mdMode === 'source'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  源码
                </button>
              </div>
            )}
            {textBody !== null && (
              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? '已复制' : '复制全文'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="max-h-[600px] overflow-auto p-5">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">正在加载预览内容…</div>
          ) : loadError ? (
            <div className="py-12 text-center text-sm text-amber-600 dark:text-amber-400">{loadError}</div>
          ) : share.previewKind === 'markdown' && mdMode === 'rendered' ? (
            <div
              className="px-markdown text-sm sm:text-base"
              dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(textBody || '') }}
            />
          ) : (
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-slate-800 sm:text-sm dark:text-slate-200">
              {textBody}
            </pre>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900/40">
      <Eye className="mb-3 h-8 w-8 text-slate-400" />
      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
        当前文件格式（{share.mimeType}）不支持浏览器直接预览
      </p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        请点击上方「立即下载」按钮保存到本地查看
      </p>
    </div>
  );
}

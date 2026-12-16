import { ArrowLeft, Download, FileText, Share2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SharePublicDTO } from '../../shared/types';
import { ShareResultModal } from '../components/ShareResultModal';
import { api } from '../lib/api';
import { renderSafeMarkdown } from '../lib/markdown';

interface MdLabAppPageProps {
  isAdmin: boolean;
  navigate: (path: string) => void;
}

export function MdLabAppPage({ isAdmin, navigate }: MdLabAppPageProps) {
  const [title, setTitle] = useState('派享 Markdown 快展');
  const [content, setContent] = useState(
    '# 欢迎使用 Markdown 快展\n\n拖入本地 `.md` 文件（兼容 **派捷笔记** 导出文档），即可实时渲染预览、导出独立 HTML，或一键生成派享分享链接。\n'
  );
  const [templates, setTemplates] = useState<
    Array<{ id: string; name: string; fileName: string; content: string }>
  >([]);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdShare, setCreatedShare] = useState<SharePublicDTO | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    api
      .getMdTemplates()
      .then((res) => setTemplates(res.items))
      .catch(() => {});
  }, []);

  const handleLoadLocalFile = async (file: File) => {
    const text = await file.text();
    setContent(text);
    setTitle(file.name.replace(/\.[^.]+$/, ''));
  };

  const handleExportHtml = () => {
    const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${title.replace(/</g, '&lt;')}</title>
<style>
  body { max-width: 820px; margin: 40px auto; padding: 0 20px; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; line-height: 1.75; color: #0f172a; }
  pre { background: #0f172a; color: #e2e8f0; padding: 16px; border-radius: 10px; overflow-x: auto; }
  code { font-family: ui-monospace, monospace; background: #f1f5f9; padding: 2px 6px; border-radius: 4px; }
  pre code { background: transparent; padding: 0; }
  blockquote { border-left: 4px solid #6366f1; margin: 16px 0; padding: 8px 16px; background: #eef2ff; }
</style>
</head>
<body>${renderSafeMarkdown(content)}</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html; charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title || 'document'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePublish = async () => {
    if (!isAdmin) {
      navigate('/admin');
      return;
    }
    setError(null);
    setPublishing(true);
    try {
      const res = await api.createTextShare({
        title: title || 'Markdown 分享',
        fileName: `${title || 'note'}.md`,
        content,
        visibility: 'private',
        expire: '7d'
      });
      setCreatedShare(res.item);
    } catch (err) {
      setError(err instanceof Error ? err.message : '发布分享失败');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/services')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>返回服务门户</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.markdown,.txt"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleLoadLocalFile(f);
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>导入 .md 文件</span>
          </button>
          <button
            type="button"
            onClick={handleExportHtml}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            <span>导出 HTML</span>
          </button>
          <button
            type="button"
            onClick={() => void handlePublish()}
            disabled={publishing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>{isAdmin ? (publishing ? '发布中…' : '一键发布分享') : '登录后一键分享'}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-1 items-center gap-2">
          <FileText className="h-4 w-4 text-cyan-500" />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="文档标题"
            className="w-full bg-transparent text-sm font-semibold outline-none"
          />
        </div>
        {templates.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-400">模板：</span>
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  setTitle(tpl.name);
                  setContent(tpl.content);
                }}
                className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-300"
              >
                {tpl.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file) void handleLoadLocalFile(file);
          }}
          spellCheck={false}
          className="h-[520px] w-full resize-none rounded-2xl border border-slate-200 bg-white p-4 font-mono text-sm leading-relaxed outline-none focus:border-indigo-500 dark:border-slate-800 dark:bg-slate-900"
          placeholder="在此输入 Markdown 内容，或直接把本地 .md 文件拖拽进来…"
        />
        <div className="h-[520px] overflow-auto rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div
            className="px-markdown text-sm sm:text-base"
            dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(content) }}
          />
        </div>
      </div>

      <ShareResultModal
        share={createdShare}
        onClose={() => setCreatedShare(null)}
        onOpenDetail={(code) => navigate(`/s/${code}`)}
      />
    </div>
  );
}

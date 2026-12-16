import {
  Activity,
  AppWindow,
  Boxes,
  ExternalLink,
  FileText,
  Globe,
  Link2,
  Lock,
  Radio,
  RefreshCw,
  Server,
  X
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  RuntimeInfo,
  ServiceDTO,
  ServiceHealthResult
} from '../../shared/types';
import { api } from '../lib/api';

interface ServicesPageProps {
  info: RuntimeInfo | null;
  isAdmin: boolean;
  navigate: (path: string) => void;
}

function renderPluginIcon(icon: string) {
  switch (icon) {
    case 'link-2':
      return <Link2 className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />;
    case 'file-text':
      return <FileText className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />;
    default:
      return <Boxes className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />;
  }
}

export function ServicesPage({ info, isAdmin, navigate }: ServicesPageProps) {
  const [services, setServices] = useState<ServiceDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [healthMap, setHealthMap] = useState<Record<string, ServiceHealthResult | 'checking'>>({});
  const [embeddedService, setEmbeddedService] = useState<ServiceDTO | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .getServices()
      .then((res) => setServices(res.items))
      .catch(() => setServices([]))
      .finally(() => setLoading(false));
  }, [isAdmin]);

  const checkHealth = async (service: ServiceDTO) => {
    setHealthMap((prev) => ({ ...prev, [service.id]: 'checking' }));
    try {
      const res = await api.checkServiceHealth(service.id);
      setHealthMap((prev) => ({ ...prev, [service.id]: res }));
    } catch {
      setHealthMap((prev) => ({
        ...prev,
        [service.id]: {
          serviceId: service.id,
          slug: service.slug,
          ok: false,
          status: null,
          latencyMs: 0,
          checkedAt: new Date().toISOString(),
          error: '探测请求失败'
        }
      }));
    }
  };

  const checkAllHealth = () => {
    for (const svc of services) {
      void checkHealth(svc);
    }
  };

  const grouped = services.reduce<Record<string, ServiceDTO[]>>((acc, svc) => {
    const key = svc.category || '我的服务';
    if (!acc[key]) acc[key] = [];
    acc[key].push(svc);
    return acc;
  }, {});

  return (
    <div className="space-y-10">
      {/* Built-in Micro-Apps */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">内置微应用</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              随派享同项目部署的插件化轻应用与 API（后续可在 <code className="font-mono">src/server/plugins/</code> 持续扩展）
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(info?.plugins ?? []).map((plugin) => (
            <div
              key={plugin.id}
              onClick={() => navigate(plugin.appPath)}
              className="group cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/10">
                  {renderPluginIcon(plugin.icon)}
                </div>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                  v{plugin.version}
                </span>
              </div>
              <h2 className="mt-4 text-base font-bold text-slate-900 group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
                {plugin.name}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {plugin.description}
              </p>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 font-mono text-[11px] text-slate-400 dark:border-slate-800">
                <span>{plugin.apiBasePath}</span>
                <span className="font-sans font-semibold text-indigo-600 dark:text-indigo-400">
                  进入应用 →
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* External Services & Reverse Proxy Hub */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">远程服务与代理网关</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              聚合挂载部署在 Cloudflare / Vercel / Hugging Face Spaces / Render 或本地穿透上的个人服务
            </p>
          </div>
          <div className="flex items-center gap-2">
            {services.length > 0 && (
              <button
                type="button"
                onClick={checkAllHealth}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Activity className="h-3.5 w-3.5" />
                <span>全部连通性探测</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              管理服务
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">正在加载服务目录…</div>
        ) : services.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900/50">
            <Server className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              暂未登记外部服务
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              你可以在管理台中把自己的其他站点、API 服务或免费云应用登记到这里，支持直达、内嵌或 <code className="font-mono">/proxy/:slug</code> 反向代理
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {Object.entries(grouped).map(([category, list]) => (
              <div key={category} className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400">{category}</h3>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((svc) => {
                    const health = healthMap[svc.id];
                    const openHref = svc.mode === 'proxy' ? svc.proxyPath : svc.targetUrl;
                    return (
                      <div
                        key={svc.id}
                        className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              {svc.mode === 'proxy' ? (
                                <Radio className="h-5 w-5 text-emerald-500" />
                              ) : svc.mode === 'iframe' ? (
                                <AppWindow className="h-5 w-5 text-cyan-500" />
                              ) : (
                                <Globe className="h-5 w-5 text-indigo-500" />
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              {svc.visibility === 'admin' && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                                  <Lock className="h-3 w-3" />
                                  私密
                                </span>
                              )}
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                {svc.mode === 'proxy'
                                  ? '反向代理'
                                  : svc.mode === 'iframe'
                                    ? '内嵌窗口'
                                    : '直达'}
                              </span>
                            </div>
                          </div>

                          <h4 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                            {svc.name}
                          </h4>
                          {svc.description && (
                            <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                              {svc.description}
                            </p>
                          )}
                          <div className="mt-2 truncate font-mono text-[11px] text-slate-400">
                            {svc.mode === 'proxy' ? svc.proxyPath : svc.targetUrl}
                          </div>
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => void checkHealth(svc)}
                            className="inline-flex items-center gap-1.5 text-xs text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                          >
                            {health === 'checking' ? (
                              <>
                                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                <span>探测中</span>
                              </>
                            ) : health ? (
                              <>
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    health.ok ? 'bg-emerald-500' : 'bg-rose-500'
                                  }`}
                                />
                                <span>
                                  {health.ok
                                    ? `在线 ${health.latencyMs}ms`
                                    : health.error
                                      ? '不可达'
                                      : `异常 (${health.status})`}
                                </span>
                              </>
                            ) : (
                              <>
                                <Activity className="h-3.5 w-3.5" />
                                <span>测速</span>
                              </>
                            )}
                          </button>

                          {svc.mode === 'iframe' ? (
                            <button
                              type="button"
                              onClick={() => setEmbeddedService(svc)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
                            >
                              <span>窗口打开</span>
                              <AppWindow className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <a
                              href={openHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
                            >
                              <span>访问服务</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Embedded iframe viewer modal */}
      {embeddedService && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 p-4 backdrop-blur-xs">
          <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-white shadow-2xl dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <AppWindow className="h-4 w-4 text-indigo-500" />
                <span className="text-sm font-bold">{embeddedService.name}</span>
                <span className="hidden font-mono text-xs text-slate-400 sm:inline">
                  {embeddedService.targetUrl}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={embeddedService.targetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>新窗口</span>
                </a>
                <button
                  type="button"
                  onClick={() => setEmbeddedService(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe
              src={embeddedService.targetUrl}
              title={embeddedService.name}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              className="flex-1 border-0 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}

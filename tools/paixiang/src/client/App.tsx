import { useCallback, useEffect, useState } from 'react';
import type { RuntimeInfo } from '../shared/types';
import { Header } from './components/Header';
import { api } from './lib/api';
import { AdminPage } from './pages/AdminPage';
import { HomePage } from './pages/HomePage';
import { MdLabAppPage } from './pages/MdLabAppPage';
import { ServicesPage } from './pages/ServicesPage';
import { ShareDetailPage } from './pages/ShareDetailPage';
import { ShortLinkAppPage } from './pages/ShortLinkAppPage';

export function App() {
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [info, setInfo] = useState<RuntimeInfo | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [dark, setDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('paixiang_theme');
    if (saved) return saved === 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('paixiang_theme', dark ? 'dark' : 'light');
  }, [dark]);

  const navigate = useCallback((nextPath: string) => {
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, '', nextPath);
    }
    setPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshSystemAndAuth = useCallback(async () => {
    try {
      const [authRes, sysInfo] = await Promise.all([api.getAuthStatus(), api.getSystemInfo()]);
      setIsAdmin(authRes.authenticated);
      setInfo(sysInfo);
      if (sysInfo.siteTitle) {
        document.title = sysInfo.siteTitle;
      }
    } catch {
      // Keep graceful defaults
    }
  }, []);

  useEffect(() => {
    void refreshSystemAndAuth();
  }, [refreshSystemAndAuth]);

  const handleAuthChange = (authenticated: boolean) => {
    setIsAdmin(authenticated);
    void refreshSystemAndAuth();
  };

  const renderPage = () => {
    const shareMatch = path.match(/^\/s\/([^/]+)/);
    if (shareMatch) {
      return <ShareDetailPage code={decodeURIComponent(shareMatch[1])} navigate={navigate} />;
    }
    if (path === '/services' || path.startsWith('/services/')) {
      return <ServicesPage info={info} isAdmin={isAdmin} navigate={navigate} />;
    }
    if (path === '/apps/shortlink') {
      return <ShortLinkAppPage isAdmin={isAdmin} navigate={navigate} />;
    }
    if (path === '/apps/md-lab') {
      return <MdLabAppPage isAdmin={isAdmin} navigate={navigate} />;
    }
    if (path === '/admin' || path.startsWith('/admin/')) {
      return (
        <AdminPage
          info={info}
          isAdmin={isAdmin}
          onAuthChange={handleAuthChange}
          navigate={navigate}
        />
      );
    }
    return <HomePage info={info} navigate={navigate} />;
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        currentPath={path}
        navigate={navigate}
        info={info}
        isAdmin={isAdmin}
        dark={dark}
        onToggleDark={() => setDark((d) => !d)}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{renderPage()}</main>

      <footer className="border-t border-slate-200/80 py-6 text-center text-xs text-slate-400 dark:border-slate-800/80">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <span>派享（PaiXiang）v{info?.version || '0.1.0'} · 个人免费资源共享与混合微应用门户</span>
          <span>
            双模式引擎：{info?.runtime === 'cloudflare-workers' ? 'Cloudflare Workers' : 'Node.js / Docker'}
            {' · '}
            存储：{info?.blobBackend || 'local-fs'}
          </span>
        </div>
      </footer>
    </div>
  );
}

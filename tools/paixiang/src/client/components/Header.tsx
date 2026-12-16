import { Boxes, Moon, PackageOpen, ShieldCheck, Sun } from 'lucide-react';
import type { RuntimeInfo } from '../../shared/types';

interface HeaderProps {
  currentPath: string;
  navigate: (path: string) => void;
  info: RuntimeInfo | null;
  isAdmin: boolean;
  dark: boolean;
  onToggleDark: () => void;
}

export function Header({
  currentPath,
  navigate,
  info,
  isAdmin,
  dark,
  onToggleDark
}: HeaderProps) {
  const navItems = [
    { path: '/', label: '资源取件', icon: PackageOpen, match: (p: string) => p === '/' || p.startsWith('/s/') },
    {
      path: '/services',
      label: '服务门户',
      icon: Boxes,
      match: (p: string) => p.startsWith('/services') || p.startsWith('/apps/')
    },
    { path: '/admin', label: isAdmin ? '管理台' : '管理登录', icon: ShieldCheck, match: (p: string) => p.startsWith('/admin') }
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/80">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="flex items-center gap-3 text-left transition hover:opacity-90"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-500 text-sm font-bold text-white shadow-sm shadow-indigo-500/25">
            派
          </div>
          <div className="leading-tight">
            <div className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              {info?.siteTitle || '派享 · PaiXiang'}
            </div>
            <div className="hidden text-xs text-slate-500 sm:block dark:text-slate-400">
              {info?.siteSubtitle || '个人免费资源共享与微应用门户'}
            </div>
          </div>
        </button>

        <nav className="flex items-center gap-1 sm:gap-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.match(currentPath);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onToggleDark}
            aria-label="切换深浅色主题"
            className="ml-1 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </nav>
      </div>
    </header>
  );
}

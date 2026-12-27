import React from 'react';
import { Bell, Menu, Moon, Sun, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NAV_ITEMS } from './Sidebar';
import { PWAInstallButton } from './PWAInstallButton';

export const TopBar: React.FC = () => {
  const {
    activeRoute,
    setActiveRoute,
    setMobileNavOpen,
    settings,
    toggleTheme,
    activeDataset,
    unreadAlertsCount,
  } = useApp();

  const currentNav = NAV_ITEMS.find((n) => n.id === activeRoute);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] px-4 sm:px-6">
      {/* Left: Mobile menu + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open navigation menu"
          className="lg:hidden rounded-md p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            OneFris DataLab
          </span>
          <span
            className="hidden sm:inline text-slate-300 dark:text-slate-600 shrink-0"
            aria-hidden="true"
          >
            /
          </span>
          <span className="font-display font-semibold text-[#10243A] dark:text-white truncate whitespace-nowrap">
            {currentNav?.label ?? 'Overview'}
          </span>
          {activeDataset &&
            [
              'workspace',
              'cleaning',
              'catalogue',
              'statistics',
              'visualizations',
              'ai-analyst',
              'predictive',
              'impact',
              'gis',
              'financial',
              'surveys',
            ].includes(activeRoute) && (
              <>
                <span
                  className="hidden md:inline text-slate-300 dark:text-slate-600 shrink-0"
                  aria-hidden="true"
                >
                  /
                </span>
                <span className="hidden md:inline text-slate-500 dark:text-slate-400 truncate max-w-[220px] whitespace-nowrap">
                  {activeDataset.name}
                </span>
              </>
            )}
        </nav>
      </div>

      {/* Right: Install + Alerts + Theme toggle + Primary action */}
      <div className="flex items-center gap-2.5 shrink-0">
        <PWAInstallButton />
        <button
          type="button"
          onClick={() => setActiveRoute('alerts')}
          aria-label={unreadAlertsCount > 0 ? `${unreadAlertsCount} unread alerts` : 'Alerts & notifications'}
          title="Alerts & Notifications"
          className="relative flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 dark:border-[#22364C] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A36A]"
        >
          <Bell className="h-4 w-4" />
          {unreadAlertsCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-mono font-semibold text-white leading-none">
              {unreadAlertsCount > 9 ? '9+' : unreadAlertsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} theme`}
          className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 dark:border-[#22364C] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A36A]"
        >
          {settings.theme === 'dark' ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>

        {activeRoute !== 'import' && (
          <button
            type="button"
            onClick={() => setActiveRoute('import')}
            className="flex h-9 items-center gap-2 rounded-md bg-[#16A36A] px-3.5 text-sm font-medium text-white hover:bg-[#128A59] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A36A] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#101E2E]"
          >
            <Upload className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Upload Dataset</span>
            <span className="sm:hidden">Upload</span>
          </button>
        )}
      </div>
    </header>
  );
};

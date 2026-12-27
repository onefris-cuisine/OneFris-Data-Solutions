import React, { useEffect, useState } from 'react';
import { HardDrive, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { estimateStorageBytes } from '../../services/storage';
import { formatBytes } from '../../utils/formatters';

export const SettingsPage: React.FC = () => {
  const {
    settings,
    updateSettings,
    datasets,
    projects,
    visualizations,
    clearWorkspace,
  } = useApp();

  const [storageBytes, setStorageBytes] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    estimateStorageBytes().then(setStorageBytes);
  }, [datasets, projects, visualizations]);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage appearance, workspace defaults, and local browser persistence.
        </p>
      </div>

      {/* Appearance & Formatting */}
      <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-5">
        <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white">
          Appearance &amp; display defaults
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Color theme
            </label>
            <div className="flex items-center gap-1 rounded-md bg-[#F4F6F8] dark:bg-[#0B1520] p-1 w-fit">
              {(['light', 'dark'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateSettings({ theme: mode })}
                  className={`rounded px-4 py-1.5 text-xs font-medium capitalize transition-colors ${
                    settings.theme === mode
                      ? 'bg-white dark:bg-[#16273A] text-[#10243A] dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Default table rows per page
            </label>
            <select
              value={settings.defaultPageSize}
              onChange={(e) => updateSettings({ defaultPageSize: Number(e.target.value) })}
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
            >
              {[10, 25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n} rows
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Decimal precision (statistics)
            </label>
            <select
              value={settings.decimalPlaces}
              onChange={(e) => updateSettings({ decimalPlaces: Number(e.target.value) })}
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
            >
              {[0, 1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n} decimal place{n === 1 ? '' : 's'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Date format
            </label>
            <select
              value={settings.dateFormat}
              onChange={(e) =>
                updateSettings({ dateFormat: e.target.value as 'iso' | 'short' | 'long' })
              }
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
            >
              <option value="short">Short (Jan 12, 2026)</option>
              <option value="long">Long (January 12, 2026)</option>
              <option value="iso">ISO (2026-01-12)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Local Storage Inspector */}
      <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <HardDrive className="h-4 w-4 text-[#16A36A]" />
          <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white">
            Browser storage &amp; persistence
          </h2>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Imported datasets, projects, charts, and activity history persist locally in IndexedDB so
          your workspace remains intact across page reloads. The storage service layer is modular
          and ready to connect to a Python FastAPI and PostgreSQL backend in a future phase.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-y border-slate-100 dark:border-[#1C2F43] py-3 text-xs tabular-nums">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Stored size</div>
            <div className="mt-0.5 font-mono font-semibold text-[#10243A] dark:text-white">
              {formatBytes(storageBytes)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Datasets</div>
            <div className="mt-0.5 font-mono font-semibold text-[#10243A] dark:text-white">
              {datasets.length}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Projects</div>
            <div className="mt-0.5 font-mono font-semibold text-[#10243A] dark:text-white">
              {projects.length}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Saved charts</div>
            <div className="mt-0.5 font-mono font-semibold text-[#10243A] dark:text-white">
              {visualizations.length}
            </div>
          </div>
        </div>

        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="flex items-center gap-1.5 rounded-md border border-rose-200 dark:border-rose-900/60 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All Workspace Data
          </button>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/25 p-3 text-xs">
            <span className="text-rose-800 dark:text-rose-200">
              This will permanently remove all locally stored datasets, projects, charts, and logs.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded px-2.5 py-1 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await clearWorkspace();
                  setConfirmReset(false);
                }}
                className="rounded bg-rose-600 px-3 py-1 font-medium text-white hover:bg-rose-700"
              >
                Confirm Clear
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Brand Footer Info */}
      <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 text-xs text-slate-600 dark:text-slate-400 space-y-1">
        <div className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
          OneFris DataLab
        </div>
        <div>OneFris Data Solutions · Transforming Data into Intelligence.</div>
        <div>Architecture: React, TypeScript, Tailwind CSS, Recharts, SheetJS, Express API proxy.</div>
      </section>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { fetchIntegrationHealth, type IntegrationHealthSnapshot } from '../../services/connectorClient';
import { formatDateTime } from '../../utils/formatters';

export const IntegrationHealthPage: React.FC = () => {
  const {
    connections,
    syncJobs,
    syncRunLogs,
    offlineQueue,
    markOfflineItemStatus,
    clearOfflineQueue,
    setActiveRoute,
  } = useApp();
  const isOnline = useOnlineStatus();
  const [snapshot, setSnapshot] = useState<IntegrationHealthSnapshot | null>(null);
  const [checking, setChecking] = useState(false);

  const refresh = async () => {
    setChecking(true);
    const data = await fetchIntegrationHealth();
    setSnapshot(data);
    setChecking(false);
  };

  useEffect(() => {
    void refresh();
  }, []);

  const connectedCount = connections.filter((c) => c.status === 'connected').length;
  const errorCount = connections.filter((c) => c.status === 'error').length;
  const activeJobs = syncJobs.filter((j) => !j.paused).length;
  const failedRuns = syncRunLogs.filter((l) => l.status === 'failed');
  const pendingQueue = offlineQueue.filter((q) => q.status === 'pending');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Integration Health Monitor
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track connector status, active schedules, failed synchronizations, server readiness, and queued offline actions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={refresh}
            disabled={checking}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#10243A] hover:border-[#16A36A] dark:border-[#22364C] dark:bg-[#101E2E] dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            Re-check Server
          </button>
          <button
            type="button"
            onClick={() => setActiveRoute('connections')}
            className="rounded-md bg-[#10243A] px-3.5 py-2 text-xs font-semibold text-white dark:bg-[#16A36A]"
          >
            Manage Connections
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#22364C] dark:bg-[#101E2E]">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {isOnline ? <Wifi className="h-3.5 w-3.5 text-[#16A36A]" /> : <WifiOff className="h-3.5 w-3.5 text-amber-500" />}
            Network
          </div>
          <div className="mt-1 font-display text-xl font-bold text-[#10243A] dark:text-white">
            {isOnline ? 'Online' : 'Offline'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#22364C] dark:bg-[#101E2E]">
          <div className="text-xs text-slate-500">Connected Platforms</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[#16A36A]">
            {connectedCount} / {connections.length}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#22364C] dark:bg-[#101E2E]">
          <div className="text-xs text-slate-500">Active Sync Jobs</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[#10243A] dark:text-white">
            {activeJobs}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#22364C] dark:bg-[#101E2E]">
          <div className="text-xs text-slate-500">Attention / Errors</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {errorCount + failedRuns.length}
          </div>
        </div>
      </div>

      {/* Server Services Readiness */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-[#22364C] dark:bg-[#101E2E]">
        <div className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-[#10243A] dark:text-white">
          <Activity className="h-4 w-4 text-[#16A36A]" />
          Backend Service Readiness
        </div>
        {!snapshot ? (
          <p className="text-xs text-slate-500">
            Backend health endpoint is currently unreachable (you may be offline or the server is restarting).
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'KoboToolbox Proxy', ok: snapshot.services.koboProxy.available, note: 'Server-side vault enabled' },
              { label: 'REST API Proxy', ok: snapshot.services.restProxy.available, note: 'Outbound host check active' },
              { label: 'AI Engine (Gemini)', ok: snapshot.services.geminiAi.configured, note: snapshot.services.geminiAi.configured ? 'Key configured' : 'Missing server key' },
              { label: 'OneDrive OAuth', ok: snapshot.services.onedriveOAuth.configured, note: snapshot.services.onedriveOAuth.configured ? 'Configured' : 'Set server env vars' },
              { label: 'Dropbox OAuth', ok: snapshot.services.dropboxOAuth.configured, note: snapshot.services.dropboxOAuth.configured ? 'Configured' : 'Set server env vars' },
              { label: 'Inbound Webhooks', ok: true, note: `${snapshot.services.webhooks.activeCount} endpoint(s)` },
              { label: 'Developer API Keys', ok: true, note: `${snapshot.services.developerApi.activeKeys} active key(s)` },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-start gap-2 rounded-md border border-slate-200 bg-[#F4F6F8]/60 p-3 dark:border-[#22364C] dark:bg-[#0B1520]"
              >
                {item.ok ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16A36A]" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                )}
                <div>
                  <div className="font-medium text-[#10243A] dark:text-white">{item.label}</div>
                  <div className="text-[11px] text-slate-500">{item.note}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Offline Queue */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-[#22364C] dark:bg-[#101E2E]">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#10243A] dark:text-white">
            <CloudOff className="h-4 w-4 text-amber-500" />
            Offline Action Queue ({pendingQueue.length} pending)
          </div>
          {offlineQueue.length > 0 && (
            <button
              type="button"
              onClick={clearOfflineQueue}
              className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline dark:text-rose-400"
            >
              <Trash2 className="h-3 w-3" />
              Clear all
            </button>
          )}
        </div>
        {offlineQueue.length === 0 ? (
          <p className="text-xs text-slate-500">
            No queued offline actions. Local datasets and reports remain accessible even without internet access.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs dark:divide-[#1C2F43]">
            {offlineQueue.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="font-medium">{item.label}</div>
                  <div className="font-mono text-[10px] text-slate-500">
                    {item.status} · queued {formatDateTime(item.queuedAt)}
                  </div>
                </div>
                {item.status === 'pending' && isOnline && (
                  <button
                    type="button"
                    onClick={() => {
                      markOfflineItemStatus(item.id, 'synced');
                      setActiveRoute('connections');
                    }}
                    className="rounded border border-[#16A36A]/40 px-2.5 py-1 text-[11px] font-medium text-[#16A36A]"
                  >
                    Open &amp; Retry
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Failed Sync Alerts */}
      {failedRuns.length > 0 && (
        <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-5 dark:border-rose-800/60 dark:bg-rose-950/30">
          <div className="mb-2 font-display text-sm font-semibold text-rose-900 dark:text-rose-200">
            Recent Synchronization Failures
          </div>
          <ul className="space-y-2 text-xs text-rose-800 dark:text-rose-300">
            {failedRuns.slice(0, 6).map((f) => (
              <li key={f.id}>
                <strong>{f.targetName}</strong> ({f.provider}): {f.message} —{' '}
                <span className="font-mono text-[10px]">{formatDateTime(f.timestamp)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

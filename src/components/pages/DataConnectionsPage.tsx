import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  ClipboardList,
  Cloud,
  Database,
  FileSpreadsheet,
  FolderOpen,
  Globe,
  Webhook,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { ConnectionCategory, ConnectionProviderId, DataConnection } from '../../types';
import { formatDateTime } from '../../utils/formatters';
import { KoboConnectorPanel } from '../connections/KoboConnectorPanel';
import { GoogleWorkspacePanel } from '../connections/GoogleWorkspacePanel';
import {
  DatabaseConnectorPanel,
  PowerBiPanel,
  RestApiConnectorPanel,
  ThirdPartyOAuthPanel,
  WebhooksConnectorPanel,
} from '../connections/OtherConnectorPanels';

const CATEGORY_TABS: Array<{ id: 'all' | ConnectionCategory; label: string }> = [
  { id: 'all', label: 'All Integrations' },
  { id: 'survey', label: 'Survey & Field Data' },
  { id: 'cloud_storage', label: 'Cloud Storage' },
  { id: 'database', label: 'Databases' },
  { id: 'bi', label: 'Business Intelligence' },
  { id: 'developer', label: 'Developer & APIs' },
];

const PROVIDER_ICON: Record<ConnectionProviderId, React.ComponentType<{ className?: string }>> = {
  kobotoolbox: ClipboardList,
  google_forms: ClipboardList,
  odk_central: ClipboardList,
  google_drive: FolderOpen,
  google_sheets: FileSpreadsheet,
  onedrive: Cloud,
  dropbox: Cloud,
  postgresql: Database,
  mysql: Database,
  mssql: Database,
  sqlite: Database,
  power_bi: BarChart3,
  rest_api: Globe,
  webhook: Webhook,
};

const STATUS_LABEL: Record<DataConnection['status'], string> = {
  connected: 'Connected',
  configured_pending_auth: 'Configured · pending setup',
  not_connected: 'Not connected',
  error: 'Attention required',
  paused: 'Paused',
};

const STATUS_DOT: Record<DataConnection['status'], string> = {
  connected: 'bg-[#16A36A]',
  configured_pending_auth: 'bg-amber-500',
  not_connected: 'bg-slate-400',
  error: 'bg-rose-500',
  paused: 'bg-slate-400',
};

export const DataConnectionsPage: React.FC = () => {
  const { connections, datasets, syncRunLogs, updateConnection, setActiveRoute } = useApp();
  const [category, setCategory] = useState<'all' | ConnectionCategory>('all');
  const [activeConn, setActiveConn] = useState<DataConnection | null>(null);

  // Generic config state for ODK Central
  const [odkUrl, setOdkUrl] = useState('');
  const [odkProjectId, setOdkProjectId] = useState('');
  const [odkNotes, setOdkNotes] = useState('');

  const filtered = useMemo(
    () =>
      category === 'all'
        ? connections
        : connections.filter((c) => c.category === category),
    [connections, category]
  );

  const datasetCountByProvider = useMemo(() => {
    const map: Record<string, number> = {};
    for (const d of datasets) {
      if (d.sourceMeta?.provider) {
        map[d.sourceMeta.provider] = (map[d.sourceMeta.provider] || 0) + 1;
      }
    }
    return map;
  }, [datasets]);

  const openConnector = (conn: DataConnection) => {
    setActiveConn(conn);
    if (conn.id === 'odk_central') {
      setOdkUrl(conn.endpointUrl);
      setOdkProjectId(conn.resourceId);
      setOdkNotes(conn.notes);
    }
  };

  const recentLogs = useMemo(() => {
    if (!activeConn) return [];
    return syncRunLogs.filter((l) => l.provider === activeConn.id).slice(0, 6);
  }, [activeConn, syncRunLogs]);

  const saveOdkConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConn) return;
    updateConnection('odk_central', {
      endpointUrl: odkUrl.trim(),
      resourceId: odkProjectId.trim(),
      notes: odkNotes.trim(),
      status: odkUrl.trim() ? 'configured_pending_auth' : 'not_connected',
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Data Connections Centre
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Connect survey platforms, cloud storage, databases, BI tools, and REST APIs using verified server-side proxies and read-only OAuth.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveRoute('integration-health')}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-[#10243A] hover:border-[#16A36A] dark:border-[#22364C] dark:bg-[#101E2E] dark:text-slate-200"
        >
          <Activity className="h-3.5 w-3.5 text-[#16A36A]" />
          Integration Health
        </button>
      </div>

      {/* Category Filter Bar */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3 dark:border-[#22364C]">
        {CATEGORY_TABS.map((tab) => {
          const isActive = category === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-[#10243A] text-white dark:bg-[#16A36A]'
                  : 'text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-[#16273A]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Connector Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((conn) => {
          const Icon = PROVIDER_ICON[conn.id] || Globe;
          const linked = datasetCountByProvider[conn.id] || 0;
          return (
            <div
              key={conn.id}
              className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5 transition-colors hover:border-[#16A36A]/50 dark:border-[#22364C] dark:bg-[#101E2E]"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#F4F6F8] text-[#10243A] dark:bg-[#16273A] dark:text-slate-200">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                        {conn.name}
                      </h2>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[conn.status]}`} />
                        <span>{STATUS_LABEL[conn.status]}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {conn.description}
                </p>

                <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-[11px] dark:border-[#1C2F43]">
                  <div>
                    <dt className="text-slate-400">Authentication</dt>
                    <dd className="mt-0.5 truncate font-medium text-[#172B3A] dark:text-slate-200">
                      {conn.authMethod || 'Configurable'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Datasets</dt>
                    <dd className="mt-0.5 font-mono font-semibold tabular-nums text-[#172B3A] dark:text-slate-200">
                      {linked}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-slate-400">Last synchronization</dt>
                    <dd className="mt-0.5 text-slate-600 dark:text-slate-300 tabular-nums">
                      {conn.lastSyncAt ? formatDateTime(conn.lastSyncAt) : 'Not yet synced'}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-4 flex items-center justify-end border-t border-slate-100 pt-3 dark:border-[#1C2F43]">
                <button
                  type="button"
                  onClick={() => openConnector(conn)}
                  className="rounded-md bg-[#10243A] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#193454] dark:bg-[#16A36A] dark:hover:bg-[#128A59]"
                >
                  Open Connector
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Connector Modal */}
      {activeConn && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10243A]/65 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`${activeConn.name} connector`}
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-[#2A4159] dark:bg-[#101E2E]">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-[#22364C]">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#10243A] dark:text-white">
                  {activeConn.name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeConn.authMethod} · {STATUS_LABEL[activeConn.status]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveConn(null)}
                aria-label="Close connector"
                className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#16273A] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-6">
              {activeConn.id === 'kobotoolbox' && (
                <KoboConnectorPanel initialServerUrl={activeConn.endpointUrl} />
              )}
              {(activeConn.id === 'google_drive' ||
                activeConn.id === 'google_sheets' ||
                activeConn.id === 'google_forms') && (
                <GoogleWorkspacePanel mode={activeConn.id} />
              )}
              {(activeConn.id === 'onedrive' || activeConn.id === 'dropbox') && (
                <ThirdPartyOAuthPanel provider={activeConn.id} />
              )}
              {(activeConn.id === 'postgresql' ||
                activeConn.id === 'mysql' ||
                activeConn.id === 'mssql' ||
                activeConn.id === 'sqlite') && (
                <DatabaseConnectorPanel engine={activeConn.id} />
              )}
              {activeConn.id === 'rest_api' && <RestApiConnectorPanel />}
              {activeConn.id === 'webhook' && <WebhooksConnectorPanel />}
              {activeConn.id === 'power_bi' && <PowerBiPanel />}
              {activeConn.id === 'odk_central' && (
                <form onSubmit={saveOdkConfig} className="space-y-4">
                  <div className="rounded-md border border-slate-200 bg-[#F4F6F8]/70 p-3 text-xs text-slate-600 dark:border-[#22364C] dark:bg-[#0B1520] dark:text-slate-300">
                    Store your ODK Central server endpoint and project identifier here. Automated
                    ODK Central OData pulls require server-side service credentials.
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium">ODK Central URL</label>
                      <input
                        type="url"
                        value={odkUrl}
                        onChange={(e) => setOdkUrl(e.target.value)}
                        placeholder="https://odk.institution.org"
                        className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">Project ID / Form ID</label>
                      <input
                        type="text"
                        value={odkProjectId}
                        onChange={(e) => setOdkProjectId(e.target.value)}
                        placeholder="e.g. 1 / household_survey"
                        className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Integration Notes</label>
                    <textarea
                      rows={2}
                      value={odkNotes}
                      onChange={(e) => setOdkNotes(e.target.value)}
                      className="w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 py-2 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-md bg-[#16A36A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#128A59]"
                  >
                    Save Configuration
                  </button>
                </form>
              )}

              {/* Sync History */}
              {recentLogs.length > 0 && (
                <div className="border-t border-slate-200 pt-4 dark:border-[#22364C]">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Synchronization History
                  </h3>
                  <div className="divide-y divide-slate-100 rounded-md border border-slate-200 text-xs dark:divide-[#1C2F43] dark:border-[#22364C]">
                    {recentLogs.map((log) => (
                      <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <div>
                          <div className="font-medium text-[#10243A] dark:text-white">{log.targetName}</div>
                          <div className="text-[11px] text-slate-500">{log.message}</div>
                        </div>
                        <div className="text-right font-mono text-[10px] text-slate-500 tabular-nums">
                          <div>{log.status.toUpperCase()}</div>
                          <div>{formatDateTime(log.timestamp)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

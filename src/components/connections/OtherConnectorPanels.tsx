import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  Download,
  ExternalLink,
  Globe,
  Plus,
  Trash2,
  Webhook,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  fetchRestApiData,
  getOAuthProvidersStatus,
  testDatabaseConnector,
  type ThirdPartyOAuthStatus,
} from '../../services/connectorClient';
import { formatDateTime } from '../../utils/formatters';
import type { DataRow, DataValue } from '../../types';

// =========================================================================
// 1. Third-Party OAuth Cloud Storage (OneDrive / Dropbox)
// =========================================================================
export const ThirdPartyOAuthPanel: React.FC<{ provider: 'onedrive' | 'dropbox' }> = ({ provider }) => {
  const { updateConnection } = useApp();
  const [status, setStatus] = useState<ThirdPartyOAuthStatus | null>(null);
  const [files, setFiles] = useState<Array<{ id: string; name: string; size?: number; modified?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');

  const refreshStatus = async () => {
    setLoading(true);
    const list = await getOAuthProvidersStatus();
    const match = list.find((p) => p.id === provider) ?? null;
    setStatus(match);
    if (match?.connected) {
      updateConnection(provider, { status: 'connected' });
      const res = await fetch(`/api/connectors/${provider}/files`, { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as { files?: typeof files };
        setFiles(data.files ?? []);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    void refreshStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider]);

  const handleConnect = async () => {
    setConnecting(true);
    setError('');
    try {
      const res = await fetch(`/api/auth/${provider}/url`, { credentials: 'include' });
      const data = (await res.json()) as { authUrl?: string; error?: string };
      if (!res.ok || !data.authUrl) {
        setError(data.error || 'OAuth provider is not configured on the server.');
        setConnecting(false);
        return;
      }
      const popup = window.open(data.authUrl, `${provider}_oauth`, 'width=540,height=660');
      if (!popup) {
        setError('Popup was blocked by your browser. Allow popups to complete sign-in.');
        setConnecting(false);
        return;
      }

      const handleMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        const payload = event.data as { type?: string; provider?: string; error?: string };
        if (payload?.type === 'OAUTH_COMPLETE' && payload.provider === provider) {
          window.removeEventListener('message', handleMessage);
          clearInterval(poll);
          setConnecting(false);
          void refreshStatus();
        } else if (payload?.type === 'OAUTH_ERROR' && payload.provider === provider) {
          window.removeEventListener('message', handleMessage);
          clearInterval(poll);
          setError(payload.error || 'Authorization was declined.');
          setConnecting(false);
        }
      };
      window.addEventListener('message', handleMessage);
      const poll = window.setInterval(() => {
        if (popup.closed) {
          window.removeEventListener('message', handleMessage);
          clearInterval(poll);
          setConnecting(false);
        }
      }, 600);
    } catch {
      setError('Unable to reach server OAuth endpoint.');
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    await fetch(`/api/auth/${provider}/logout`, { method: 'POST', credentials: 'include' });
    setFiles([]);
    updateConnection(provider, { status: 'not_connected' });
    await refreshStatus();
  };

  if (loading) {
    return <div className="h-24 animate-pulse rounded-md bg-slate-100 dark:bg-[#16273A]" />;
  }

  const label = provider === 'onedrive' ? 'Microsoft OneDrive' : 'Dropbox';
  const callbackUrl = status?.callbackUrl || `${window.location.origin}/auth/callback`;

  return (
    <div className="space-y-4">
      {!status?.configured ? (
        <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-200">
          <div className="flex items-start gap-2 font-semibold">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{label} OAuth credentials are not yet configured on this server.</span>
          </div>
          <p className="leading-relaxed opacity-90">
            To enable live {label} sign-in without exposing secrets in the browser, configure these
            environment variables in the server Secrets panel and register the redirect URI below:
          </p>
          <div className="space-y-1.5 rounded bg-white/70 p-3 font-mono text-[11px] dark:bg-black/25">
            <div>{status?.clientIdEnv || `${provider.toUpperCase()}_CLIENT_ID`}</div>
            <div>{status?.clientSecretEnv || `${provider.toUpperCase()}_CLIENT_SECRET`}</div>
            <div className="pt-1 text-[10px] opacity-80">Callback URI:</div>
            <div className="break-all font-semibold">{callbackUrl}</div>
          </div>
        </div>
      ) : !status.connected ? (
        <div className="space-y-3 rounded-md border border-slate-200 bg-[#F4F6F8]/60 p-4 dark:border-[#22364C] dark:bg-[#0B1520]/60">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Server OAuth credentials detected. Click below to authorize read-only {label} access via a secure popup.
          </p>
          <button
            type="button"
            onClick={handleConnect}
            disabled={connecting}
            className="rounded-md bg-[#10243A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#193454] disabled:opacity-60 dark:bg-[#16A36A]"
          >
            {connecting ? 'Waiting for authorization…' : `Connect ${label}`}
          </button>
          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-md border border-[#16A36A]/30 bg-[#16A36A]/10 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#10243A] dark:text-[#34D399]">
              <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
              Connected to {label}
            </span>
            <button
              type="button"
              onClick={handleDisconnect}
              className="text-rose-600 hover:underline dark:text-rose-400"
            >
              Disconnect
            </button>
          </div>
          {files.length === 0 ? (
            <p className="text-xs text-slate-500">No files returned in root folder.</p>
          ) : (
            <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 text-xs dark:divide-[#1C2F43] dark:border-[#22364C]">
              {files.map((f) => (
                <div key={f.id} className="flex items-center justify-between px-3 py-2">
                  <span className="truncate font-medium">{f.name}</span>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                    {f.size ? `${Math.round(f.size / 1024)} KB` : '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 2. Database Connector Panel (PostgreSQL / MySQL / MSSQL / SQLite)
// =========================================================================
const DEFAULT_PORTS: Record<'postgresql' | 'mysql' | 'mssql' | 'sqlite', number> = {
  postgresql: 5432,
  mysql: 3306,
  mssql: 1433,
  sqlite: 0,
};

export const DatabaseConnectorPanel: React.FC<{ engine: 'postgresql' | 'mysql' | 'mssql' | 'sqlite' }> = ({
  engine,
}) => {
  const { updateConnection } = useApp();
  const [host, setHost] = useState(engine === 'sqlite' ? 'local.db' : '');
  const [port, setPort] = useState(DEFAULT_PORTS[engine]);
  const [database, setDatabase] = useState('');
  const [username, setUsername] = useState('');
  const [sqlPreview, setSqlPreview] = useState('SELECT * FROM survey_summary LIMIT 100');
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ connected: boolean; error?: string; sqlValid?: boolean } | null>(null);

  const handleTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setTesting(true);
    setResult(null);
    const res = await testDatabaseConnector({ engine, host, port, database, username, sqlPreview });
    setResult(res);
    updateConnection(engine, {
      endpointUrl: host,
      resourceId: database,
      status: res.connected ? 'connected' : 'configured_pending_auth',
      notes: res.error || 'Validated connection parameters and read-only SQL.',
    });
    setTesting(false);
  };

  return (
    <form onSubmit={handleTest} className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-[#F4F6F8]/70 p-3 text-xs text-slate-600 dark:border-[#22364C] dark:bg-[#0B1520] dark:text-slate-300">
        <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#16A36A]" />
        <span>
          Database passwords are never stored in the browser. Test runs validate host safety and
          enforce read-only SELECT queries before reporting server driver readiness.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium">Host / File path</label>
          <input
            type="text"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder={engine === 'sqlite' ? 'data/analytics.sqlite' : 'db.institution.org'}
            required
            className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          />
        </div>
        {engine !== 'sqlite' && (
          <div>
            <label className="mb-1 block text-xs font-medium">Port</label>
            <input
              type="number"
              value={port}
              onChange={(e) => setPort(Number(e.target.value) || DEFAULT_PORTS[engine])}
              className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
            />
          </div>
        )}
        <div>
          <label className="mb-1 block text-xs font-medium">Database / Schema</label>
          <input
            type="text"
            value={database}
            onChange={(e) => setDatabase(e.target.value)}
            placeholder="analytics_prod"
            className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          />
        </div>
        {engine !== 'sqlite' && (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Read-only username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="onefris_reader"
              className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
            />
          </div>
        )}
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium">Read-only SQL validation preview</label>
        <textarea
          rows={2}
          value={sqlPreview}
          onChange={(e) => setSqlPreview(e.target.value)}
          className="w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 py-2 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
        />
      </div>

      <button
        type="submit"
        disabled={testing}
        className="rounded-md bg-[#10243A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#193454] disabled:opacity-60 dark:bg-[#16A36A]"
      >
        {testing ? 'Validating…' : 'Validate Host & Query'}
      </button>

      {result && (
        <div
          className={`rounded-md border px-3 py-2.5 text-xs ${
            result.connected
              ? 'border-[#16A36A]/30 bg-[#16A36A]/10 text-[#10243A] dark:text-[#34D399]'
              : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200'
          }`}
        >
          {result.error || 'Connection succeeded.'}
        </div>
      )}
    </form>
  );
};

// =========================================================================
// 3. REST API / JSON Endpoint Proxy Panel
// =========================================================================
export const RestApiConnectorPanel: React.FC = () => {
  const { upsertSyncedDataset, updateConnection, recordSyncRun } = useApp();
  const [url, setUrl] = useState('');
  const [method, setMethod] = useState<'GET' | 'POST'>('GET');
  const [authType, setAuthType] = useState<'none' | 'bearer' | 'api_key'>('none');
  const [authToken, setAuthToken] = useState('');
  const [apiKeyHeader, setApiKeyHeader] = useState('X-API-Key');
  const [jsonPath, setJsonPath] = useState('');
  const [datasetName, setDatasetName] = useState('');

  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<{ rows: Record<string, unknown>[]; fields: string[]; total: number } | null>(
    null
  );
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const handleFetch = async () => {
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetchRestApiData({
        url: url.trim(),
        method,
        authType,
        authToken: authToken.trim() || undefined,
        apiKeyHeader,
        jsonPath: jsonPath.trim() || undefined,
        maxRows: 500,
      });
      setPreview({ rows: res.rows, fields: res.detectedFields, total: res.totalExtracted });
      updateConnection('rest_api', { endpointUrl: url.trim(), status: 'connected' });
      setNotice({
        kind: 'success',
        text: `Fetched ${res.totalExtracted} record(s) with ${res.detectedFields.length} detected fields.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'REST API request failed.' });
    } finally {
      setLoading(false);
    }
  };

  const handleImport = () => {
    if (!preview || preview.rows.length === 0) return;
    const rows: DataRow[] = preview.rows.map((r) => {
      const clean: DataRow = {};
      for (const [k, v] of Object.entries(r)) {
        if (v === null || v === undefined) clean[k] = null;
        else if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') clean[k] = v as DataValue;
        else clean[k] = JSON.stringify(v);
      }
      return clean;
    });
    const name = datasetName.trim() || `REST API (${new URL(url).hostname})`;
    const outcome = upsertSyncedDataset({
      name,
      fileName: `${name.replace(/\W+/g, '_').toLowerCase()}.json`,
      rows,
      mode: 'full_refresh',
      sourceMeta: {
        provider: 'rest_api',
        externalId: url.trim(),
        serverUrl: url.trim(),
        lastSyncedAt: new Date().toISOString(),
        supportsIncremental: false,
      },
    });
    recordSyncRun({
      provider: 'rest_api',
      targetName: name,
      mode: 'full_refresh',
      status: 'success',
      newRecords: outcome.newRecords,
      updatedRecords: outcome.updatedRecords,
      skippedDuplicates: outcome.skippedDuplicates,
      message: `Imported ${rows.length} rows via REST API proxy.`,
    });
    updateConnection('rest_api', { syncStatus: 'synced', lastSyncAt: new Date().toISOString() });
    setNotice({ kind: 'success', text: `Saved "${outcome.dataset.name}" (${rows.length} rows).` });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="sm:col-span-3">
          <label className="mb-1 block text-xs font-medium">Public HTTPS JSON Endpoint</label>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://api.worldbank.org/v2/country/MWI/indicator/NY.GDP.MKTP.CD?format=json"
            className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Method</label>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as 'GET' | 'POST')}
            className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-2 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          >
            <option value="GET">GET</option>
            <option value="POST">POST</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Auth</label>
          <select
            value={authType}
            onChange={(e) => setAuthType(e.target.value as 'none' | 'bearer' | 'api_key')}
            className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-2 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          >
            <option value="none">None</option>
            <option value="bearer">Bearer token</option>
            <option value="api_key">API Key header</option>
          </select>
        </div>
        {authType !== 'none' && (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Token / Key (sent once via server proxy)</label>
            <input
              type="password"
              value={authToken}
              onChange={(e) => setAuthToken(e.target.value)}
              autoComplete="off"
              className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
            />
          </div>
        )}
        {authType === 'api_key' && (
          <div>
            <label className="mb-1 block text-xs font-medium">Header name</label>
            <input
              type="text"
              value={apiKeyHeader}
              onChange={(e) => setApiKeyHeader(e.target.value)}
              className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
            />
          </div>
        )}
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium">JSON dot-path (optional, e.g. data.items)</label>
          <input
            type="text"
            value={jsonPath}
            onChange={(e) => setJsonPath(e.target.value)}
            placeholder="data.results"
            className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium">Dataset name on import</label>
          <input
            type="text"
            value={datasetName}
            onChange={(e) => setDatasetName(e.target.value)}
            placeholder="Optional custom name"
            className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleFetch}
          disabled={!url.trim() || loading}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#10243A] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#16A36A]"
        >
          <Globe className="h-3.5 w-3.5" />
          {loading ? 'Fetching…' : 'Fetch & Preview'}
        </button>
        {preview && preview.rows.length > 0 && (
          <button
            type="button"
            onClick={handleImport}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#128A59]"
          >
            <Download className="h-3.5 w-3.5" />
            Import {preview.total} Rows
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`rounded-md border px-3 py-2 text-xs ${
            notice.kind === 'success'
              ? 'border-[#16A36A]/30 bg-[#16A36A]/10 text-[#10243A] dark:text-[#34D399]'
              : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {preview && preview.fields.length > 0 && (
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          Detected fields: <span className="font-mono">{preview.fields.slice(0, 12).join(', ')}</span>
          {preview.fields.length > 12 ? ` (+${preview.fields.length - 12} more)` : ''}
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 4. Inbound Webhooks Panel (HMAC-SHA256 verified)
// =========================================================================
interface WebhookItem {
  id: string;
  name: string;
  createdAt: string;
  eventCount: number;
  latestEvents: Array<{ receivedAt: string; payload: unknown }>;
}

export const WebhooksConnectorPanel: React.FC = () => {
  const { upsertSyncedDataset, updateConnection } = useApp();
  const [hooks, setHooks] = useState<WebhookItem[]>([]);
  const [name, setName] = useState('');
  const [createdSecret, setCreatedSecret] = useState<{ id: string; secret: string; path: string } | null>(null);
  const [error, setError] = useState('');

  const loadHooks = async () => {
    const res = await fetch('/api/webhooks');
    if (res.ok) {
      const data = (await res.json()) as { webhooks?: WebhookItem[] };
      setHooks(data.webhooks ?? []);
    }
  };

  useEffect(() => {
    void loadHooks();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError('');
    const res = await fetch('/api/webhooks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim() }),
    });
    const data = (await res.json()) as { id?: string; signingSecret?: string; ingestPath?: string; error?: string };
    if (!res.ok || !data.id || !data.signingSecret) {
      setError(data.error || 'Unable to create webhook.');
      return;
    }
    setCreatedSecret({ id: data.id, secret: data.signingSecret, path: data.ingestPath || `/api/webhooks/${data.id}` });
    setName('');
    updateConnection('webhook', { status: 'connected' });
    await loadHooks();
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/webhooks/${id}`, { method: 'DELETE' });
    await loadHooks();
  };

  const handleImportEvents = (hook: WebhookItem) => {
    const rows: DataRow[] = (hook.latestEvents ?? []).map((ev, i) => {
      const base: DataRow = { eventIndex: i + 1, receivedAt: ev.receivedAt };
      if (ev.payload && typeof ev.payload === 'object' && !Array.isArray(ev.payload)) {
        for (const [k, v] of Object.entries(ev.payload as Record<string, unknown>)) {
          base[k] = typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : JSON.stringify(v);
        }
      } else {
        base.payload = JSON.stringify(ev.payload);
      }
      return base;
    });
    upsertSyncedDataset({
      name: `Webhook: ${hook.name}`,
      fileName: `webhook_${hook.id}.json`,
      rows,
      mode: 'full_refresh',
      sourceMeta: {
        provider: 'webhook',
        externalId: hook.id,
        lastSyncedAt: new Date().toISOString(),
        supportsIncremental: false,
      },
    });
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleCreate} className="flex flex-wrap gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Webhook name (e.g. Field Device Submissions)"
          className="h-9 min-w-[220px] flex-1 rounded-md border border-slate-200 bg-[#F4F6F8] px-3 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#128A59]"
        >
          <Plus className="h-3.5 w-3.5" />
          Create Endpoint
        </button>
      </form>
      {error && <p className="text-xs text-rose-600">{error}</p>}

      {createdSecret && (
        <div className="space-y-2 rounded-md border border-[#16A36A]/40 bg-[#16A36A]/10 p-3.5 text-xs">
          <div className="font-semibold text-[#10243A] dark:text-[#34D399]">
            Save this HMAC-SHA256 signing secret now (shown once)
          </div>
          <div className="flex items-center justify-between gap-2 rounded bg-white px-2.5 py-1.5 font-mono text-[11px] dark:bg-[#0B1520]">
            <span className="break-all">{createdSecret.secret}</span>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(createdSecret.secret)}
              className="shrink-0 text-slate-500 hover:text-[#16A36A]"
              aria-label="Copy signing secret"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
            POST {window.location.origin}
            {createdSecret.path} with header <code>X-OneFris-Signature</code>
          </div>
        </div>
      )}

      {hooks.length === 0 ? (
        <div className="flex items-center gap-2 rounded-md border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-[#2A4159]">
          <Webhook className="h-4 w-4 shrink-0" />
          No inbound webhooks created yet.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-[#1C2F43] dark:border-[#22364C]">
          {hooks.map((h) => (
            <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
              <div>
                <div className="font-semibold text-[#10243A] dark:text-white">{h.name}</div>
                <div className="font-mono text-[10px] text-slate-500">
                  /api/webhooks/{h.id} · {h.eventCount} event(s) · created {formatDateTime(h.createdAt)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {h.eventCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleImportEvents(h)}
                    className="rounded border border-[#16A36A]/40 px-2.5 py-1 text-[11px] font-medium text-[#16A36A]"
                  >
                    Import Events
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(h.id)}
                  className="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  aria-label="Delete webhook"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 5. Microsoft Power BI Export & Embed Panel
// =========================================================================
export const PowerBiPanel: React.FC = () => {
  const { datasets, recordExport } = useApp();
  const [datasetId, setDatasetId] = useState(datasets[0]?.id ?? '');
  const [embedUrl, setEmbedUrl] = useState('');
  const [activeEmbed, setActiveEmbed] = useState('');
  const [embedError, setEmbedError] = useState('');

  const dataset = datasets.find((d) => d.id === datasetId);

  const exportCsv = () => {
    if (!dataset) return;
    const ws = XLSX.utils.json_to_sheet(dataset.rows);
    const csv = XLSX.utils.sheet_to_csv(ws);
    downloadBlob(csv, `${dataset.name.replace(/\W+/g, '_')}_powerbi.csv`, 'text/csv;charset=utf-8');
    recordExport(`Power BI CSV: ${dataset.name}`, 'Analysis-ready CSV export for Power BI Desktop.', dataset.id);
  };

  const exportXlsx = () => {
    if (!dataset) return;
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(dataset.rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Data');
    const schemaRows = dataset.columns.map((c) => ({
      Column: c.name,
      DataType: c.type,
      MissingCount: c.missingCount,
      UniqueCount: c.uniqueCount,
      Description: c.description || '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(schemaRows), 'Schema_Dictionary');
    XLSX.writeFile(wb, `${dataset.name.replace(/\W+/g, '_')}_powerbi.xlsx`);
    recordExport(`Power BI Workbook: ${dataset.name}`, 'Excel workbook with data and schema dictionary.', dataset.id);
  };

  const exportReadme = () => {
    if (!dataset) return;
    const lines = [
      `# Power BI Schema Guide — ${dataset.name}`,
      '',
      `- Records: ${dataset.rows.length}`,
      `- Variables: ${dataset.columns.length}`,
      `- Generated: ${new Date().toISOString()}`,
      '',
      '## Column Dictionary',
      '| Column | Type | Missing | Unique |',
      '|---|---|---|---|',
      ...dataset.columns.map((c) => `| ${c.name} | ${c.type} | ${c.missingCount} | ${c.uniqueCount} |`),
    ];
    downloadBlob(lines.join('\n'), `${dataset.name.replace(/\W+/g, '_')}_README.md`, 'text/markdown');
  };

  const handleApplyEmbed = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = embedUrl.trim();
    if (!trimmed.startsWith('https://app.powerbi.com/')) {
      setEmbedError('Only official https://app.powerbi.com/ embed URLs are permitted.');
      return;
    }
    setEmbedError('');
    setActiveEmbed(trimmed);
  };

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-md border border-slate-200 bg-[#F4F6F8]/60 p-4 dark:border-[#22364C] dark:bg-[#0B1520]/60">
        <div className="text-xs font-semibold text-[#10243A] dark:text-white">
          Export Dataset Package for Power BI Desktop
        </div>
        {datasets.length === 0 ? (
          <p className="text-xs text-slate-500">Import a dataset first to generate Power BI packages.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={datasetId}
              onChange={(e) => setDatasetId(e.target.value)}
              className="h-9 min-w-[220px] rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-[#2A4159] dark:bg-[#101E2E]"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.rows.length} rows)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={exportXlsx}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#16A36A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#128A59]"
            >
              <Download className="h-3.5 w-3.5" />
              Excel + Schema
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2A4159] dark:bg-[#101E2E] dark:text-slate-200"
            >
              CSV
            </button>
            <button
              type="button"
              onClick={exportReadme}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2A4159] dark:bg-[#101E2E] dark:text-slate-200"
            >
              Schema Guide (.md)
            </button>
          </div>
        )}
      </div>

      <form onSubmit={handleApplyEmbed} className="space-y-3">
        <label className="block text-xs font-semibold text-[#10243A] dark:text-white">
          Embed Authorized Power BI Report (Optional)
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            type="url"
            value={embedUrl}
            onChange={(e) => setEmbedUrl(e.target.value)}
            placeholder="https://app.powerbi.com/reportEmbed?reportId=..."
            className="h-9 min-w-[240px] flex-1 rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#10243A] px-3.5 py-2 text-xs font-semibold text-white dark:bg-[#16A36A]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Load Embed
          </button>
        </div>
        {embedError && <p className="text-xs text-rose-600">{embedError}</p>}
        {activeEmbed && (
          <div className="overflow-hidden rounded-md border border-slate-200 dark:border-[#22364C]">
            <iframe
              src={activeEmbed}
              title="Power BI Embedded Report"
              className="h-[420px] w-full bg-white"
              sandbox="allow-scripts allow-same-origin allow-popups"
              allowFullScreen
            />
          </div>
        )}
      </form>
    </div>
  );
};

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

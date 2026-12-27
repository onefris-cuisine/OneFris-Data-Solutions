import React, { useEffect, useState } from 'react';
import { Copy, KeyRound, Play, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatDateTime } from '../../utils/formatters';

interface ApiKeyMeta {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  rateLimitPerMin: number;
  createdAt: string;
  revoked: boolean;
  lastUsedAt: string | null;
}

interface ApiRequestLog {
  id: string;
  keyName: string;
  method: string;
  path: string;
  status: number;
  timestamp: string;
}

interface ApiDocs {
  version: string;
  auth: string;
  endpoints: Array<{ method: string; path: string; scope: string; description: string }>;
}

const ALL_SCOPES = ['datasets:read', 'indicators:read', 'dashboards:read', 'health:read'];

export const DeveloperApiPage: React.FC = () => {
  const { datasets } = useApp();
  const [keys, setKeys] = useState<ApiKeyMeta[]>([]);
  const [logs, setLogs] = useState<ApiRequestLog[]>([]);
  const [docs, setDocs] = useState<ApiDocs | null>(null);

  const [label, setLabel] = useState('');
  const [scopes, setScopes] = useState<string[]>(['datasets:read', 'indicators:read', 'health:read']);
  const [rateLimit, setRateLimit] = useState(60);
  const [newRawKey, setNewRawKey] = useState<string | null>(null);

  const [testPath, setTestPath] = useState('/api/v1/health');
  const [testKey, setTestKey] = useState('');
  const [testOutput, setTestOutput] = useState('');
  const [notice, setNotice] = useState('');

  const loadAll = async () => {
    const [kRes, dRes] = await Promise.all([fetch('/api/dev-keys'), fetch('/api/v1/docs')]);
    if (kRes.ok) {
      const data = (await kRes.json()) as { keys?: ApiKeyMeta[]; logs?: ApiRequestLog[] };
      setKeys(data.keys ?? []);
      setLogs(data.logs ?? []);
    }
    if (dRes.ok) {
      setDocs((await dRes.json()) as ApiDocs);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const toggleScope = (s: string) => {
    setScopes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || scopes.length === 0) return;
    const res = await fetch('/api/dev-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: label.trim(), scopes, rateLimitPerMin: rateLimit }),
    });
    const data = (await res.json()) as { rawKey?: string; error?: string };
    if (res.ok && data.rawKey) {
      setNewRawKey(data.rawKey);
      setTestKey(data.rawKey);
      setLabel('');
      await loadAll();
    } else {
      setNotice(data.error || 'Could not create API key.');
    }
  };

  const handleRotate = async (id: string) => {
    const res = await fetch(`/api/dev-keys/${id}/rotate`, { method: 'POST' });
    const data = (await res.json()) as { rawKey?: string };
    if (res.ok && data.rawKey) {
      setNewRawKey(data.rawKey);
      setTestKey(data.rawKey);
      await loadAll();
    }
  };

  const handleRevoke = async (id: string) => {
    await fetch(`/api/dev-keys/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const handlePublish = async () => {
    const payload = {
      datasets: datasets.map((d) => ({
        id: d.id,
        name: d.name,
        rowCount: d.rows.length,
        columnCount: d.columns.length,
        updatedAt: d.updatedAt,
        columns: d.columns.map((c) => ({ name: c.name, type: c.type })),
        sampleRows: d.rows.slice(0, 20),
      })),
      indicators: datasets.map((d) => ({
        datasetId: d.id,
        datasetName: d.name,
        records: d.rows.length,
        variables: d.columns.length,
      })),
    };
    const res = await fetch('/api/v1/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setNotice(`Published ${datasets.length} dataset snapshot(s) to /api/v1/datasets and /api/v1/indicators.`);
    } else {
      setNotice('Unable to publish workspace snapshots.');
    }
  };

  const handleTestCall = async () => {
    setTestOutput('Calling endpoint…');
    try {
      const res = await fetch(testPath, {
        headers: testKey.trim() ? { 'X-API-Key': testKey.trim() } : {},
      });
      const text = await res.text();
      setTestOutput(`HTTP ${res.status}\n${text}`);
      await loadAll();
    } catch (err) {
      setTestOutput(err instanceof Error ? err.message : 'Request failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Developer API &amp; External Access
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage SHA-256 hashed API keys, scoped permissions, rate limits, and versioned <code>/api/v1</code> data endpoints.
          </p>
        </div>
        <button
          type="button"
          onClick={handlePublish}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#10243A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#193454] dark:bg-[#16A36A]"
        >
          <UploadCloud className="h-3.5 w-3.5" />
          Publish Workspace Snapshots
        </button>
      </div>

      {notice && (
        <div className="rounded-md border border-[#16A36A]/30 bg-[#16A36A]/10 px-3.5 py-2 text-xs text-[#10243A] dark:text-[#34D399]">
          {notice}
        </div>
      )}

      {newRawKey && (
        <div className="space-y-2 rounded-md border border-[#16A36A]/40 bg-[#16A36A]/10 p-4 text-xs">
          <div className="font-semibold text-[#10243A] dark:text-[#34D399]">
            Copy your new API key now — only its SHA-256 hash is stored on the server
          </div>
          <div className="flex items-center justify-between gap-2 rounded bg-white px-3 py-2 font-mono text-xs dark:bg-[#0B1520]">
            <span className="break-all">{newRawKey}</span>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(newRawKey)}
              className="shrink-0 text-slate-500 hover:text-[#16A36A]"
              aria-label="Copy API key"
            >
              <Copy className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Key Generator */}
      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 dark:border-[#22364C] dark:bg-[#101E2E]"
      >
        <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
          Generate Scoped API Key
        </h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium">Key label</label>
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="BI Reporting Integration"
              className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Rate limit (req/min)</label>
            <input
              type="number"
              min={10}
              max={600}
              value={rateLimit}
              onChange={(e) => setRateLimit(Number(e.target.value) || 60)}
              className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {ALL_SCOPES.map((s) => (
              <label key={s} className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-[#F4F6F8] px-2.5 py-1 font-mono text-[11px] dark:border-[#2A4159] dark:bg-[#0B1520]">
                <input
                  type="checkbox"
                  checked={scopes.includes(s)}
                  onChange={() => toggleScope(s)}
                  className="accent-[#16A36A]"
                />
                {s}
              </label>
            ))}
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#16A36A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#128A59]"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Create Key
          </button>
        </div>
      </form>

      {/* Active Keys */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#22364C] dark:bg-[#101E2E]">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-[#1C2F43]">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-[#16273A]">
            <tr>
              <th className="px-4 py-2.5">Label</th>
              <th className="px-4 py-2.5">Prefix</th>
              <th className="px-4 py-2.5">Scopes</th>
              <th className="px-4 py-2.5">Limit</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
            {keys.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No API keys generated yet.
                </td>
              </tr>
            ) : (
              keys.map((k) => (
                <tr key={k.id}>
                  <td className="px-4 py-2.5 font-medium">{k.name}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px]">{k.prefix}</td>
                  <td className="px-4 py-2.5 font-mono text-[10px] text-slate-500">{k.scopes.join(', ')}</td>
                  <td className="px-4 py-2.5 font-mono tabular-nums">{k.rateLimitPerMin}/min</td>
                  <td className="px-4 py-2.5">{k.revoked ? 'Revoked' : 'Active'}</td>
                  <td className="px-4 py-2.5 text-right">
                    {!k.revoked && (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRotate(k.id)}
                          className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 dark:border-[#2A4159] dark:text-slate-300"
                          title="Rotate key"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRevoke(k.id)}
                          className="rounded border border-rose-200 p-1 text-rose-600 hover:bg-rose-50 dark:border-rose-800/60"
                          title="Revoke key"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Interactive Tester + Docs */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 dark:border-[#22364C] dark:bg-[#101E2E]">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            Endpoint Tester
          </h2>
          <select
            value={testPath}
            onChange={(e) => setTestPath(e.target.value)}
            className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-2.5 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          >
            <option value="/api/v1/health">GET /api/v1/health</option>
            <option value="/api/v1/datasets">GET /api/v1/datasets</option>
            <option value="/api/v1/indicators">GET /api/v1/indicators</option>
          </select>
          <input
            type="password"
            value={testKey}
            onChange={(e) => setTestKey(e.target.value)}
            placeholder="Paste API key (X-API-Key)"
            className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          />
          <button
            type="button"
            onClick={handleTestCall}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#10243A] px-3.5 py-2 text-xs font-semibold text-white dark:bg-[#16A36A]"
          >
            <Play className="h-3.5 w-3.5" />
            Send Request
          </button>
          {testOutput && (
            <pre className="max-h-56 overflow-auto rounded-md bg-[#0B1520] p-3 font-mono text-[11px] text-emerald-300">
              {testOutput}
            </pre>
          )}
        </div>

        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 dark:border-[#22364C] dark:bg-[#101E2E]">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            Versioned API Documentation ({docs?.version || 'v1'})
          </h2>
          <p className="text-xs text-slate-500">{docs?.auth || 'Pass X-API-Key or Authorization: Bearer <key>.'}</p>
          <div className="divide-y divide-slate-100 text-xs dark:divide-[#1C2F43]">
            {(docs?.endpoints ?? []).map((ep) => (
              <div key={ep.path} className="py-2">
                <div className="font-mono text-[11px] font-semibold text-[#10243A] dark:text-white">
                  {ep.method} {ep.path}
                </div>
                <div className="text-[11px] text-slate-500">
                  {ep.description} · scope: <code>{ep.scope}</code>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {logs.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#22364C] dark:bg-[#101E2E]">
          <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-[#22364C]">
            API Request Log
          </div>
          <table className="min-w-full divide-y divide-slate-100 text-left text-xs dark:divide-[#1C2F43]">
            <tbody>
              {logs.slice(0, 10).map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 font-mono text-[11px]">{l.keyName}</td>
                  <td className="px-4 py-2 font-mono text-[11px]">
                    {l.method} {l.path}
                  </td>
                  <td className="px-4 py-2 font-mono text-[11px]">{l.status}</td>
                  <td className="px-4 py-2 text-right font-mono text-[10px] text-slate-500 tabular-nums">
                    {formatDateTime(l.timestamp)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

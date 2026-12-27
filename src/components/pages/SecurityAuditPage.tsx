import React, { useMemo, useRef, useState } from 'react';
import { Download, Lock, ShieldCheck, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { PersistedWorkspace } from '../../services/storage';
import { formatDateTime } from '../../utils/formatters';

export const SecurityAuditPage: React.FC = () => {
  const {
    settings,
    updateSettings,
    datasets,
    auditLogs,
    exportBackupJson,
    importBackupJson,
    logAudit,
    notify,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const allowExternalAi = settings.allowExternalAi !== false;
  const retentionDays = settings.defaultRetentionDays ?? 365;

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditLogs.filter((ev) => {
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      if (
        q &&
        !`${ev.action} ${ev.target} ${ev.details} ${ev.actor}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [auditLogs, categoryFilter, searchQuery]);

  const handleToggleAiConsent = () => {
    const next = !allowExternalAi;
    updateSettings({ allowExternalAi: next });
    logAudit({
      category: 'security',
      action: next ? 'Enabled external AI processing' : 'Disabled external AI processing',
      actor: 'Local Admin',
      target: 'Workspace Privacy Policy',
      details: next
        ? 'Server-side AI analyst, document analysis, and decision support calls permitted.'
        : 'All external AI endpoints blocked client-side.',
    });
    notify(
      next ? 'info' : 'warning',
      next ? 'External AI enabled' : 'External AI blocked',
      next
        ? 'AI features may send summarized context when you run them.'
        : 'No workspace data or documents will be sent to external AI endpoints.'
    );
  };

  const handleDownloadBackup = () => {
    const backup = exportBackupJson();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `onefris_datalab_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'Backup downloaded', 'Full IndexedDB workspace exported as JSON.');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as PersistedWorkspace;
      if (!parsed || !Array.isArray(parsed.datasets) || !Array.isArray(parsed.projects)) {
        throw new Error('Invalid backup structure: expected datasets and projects arrays.');
      }
      await importBackupJson(parsed);
      notify('success', 'Workspace restored', `Loaded ${parsed.datasets.length} dataset(s) from backup.`);
    } catch (err) {
      notify(
        'error',
        'Restore failed',
        err instanceof Error ? err.message : 'Unable to parse backup JSON file.'
      );
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#10243A] dark:text-white">
          Data Security & Audit Management
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Privacy consent controls for external AI calls, retention policies, deletion protection overview, encrypted-ready backups, and immutable workspace audit log.
        </p>
      </div>

      {/* Policy Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                External AI Processing Consent
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Controls whether AI Analyst, Document Intelligence, Decision Support, and Storytelling may send summarized context to <span className="font-mono">/api/ai/*</span>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleToggleAiConsent}
            className={`w-full h-9 rounded-md text-sm font-medium transition-colors ${
              allowExternalAi
                ? 'bg-[#16A36A] text-white hover:bg-[#128A59]'
                : 'bg-amber-600 text-white hover:bg-amber-700'
            }`}
          >
            {allowExternalAi ? 'Permitted — Click to Disable' : 'Blocked — Click to Enable'}
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            Default Data Retention Policy
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Baseline retention horizon applied to newly governed datasets inside the Data Catalogue.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={30}
              max={3650}
              value={retentionDays}
              onChange={(e) =>
                updateSettings({ defaultRetentionDays: Math.max(30, Number(e.target.value) || 365) })
              }
              className="w-28 h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm font-mono"
            />
            <span className="text-xs text-slate-500">days</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            Full Workspace Backup & Restore
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Export all datasets, governance metadata, charts, layers, decks, and audit records as portable JSON.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="flex-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[#10243A] dark:bg-[#16A36A] text-xs font-medium text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Backup JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-slate-300 dark:border-[#22364C] text-xs font-medium text-[#10243A] dark:text-white hover:bg-slate-50 dark:hover:bg-white/5"
            >
              <Upload className="h-3.5 w-3.5" />
              Restore JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleRestoreFile(e)}
              className="sr-only"
            />
          </div>
        </div>
      </div>

      {/* Security Architecture Note */}
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 flex items-start gap-3 text-xs text-slate-600 dark:text-slate-400">
        <ShieldCheck className="h-5 w-5 text-[#16A36A] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-medium text-[#10243A] dark:text-white">
            Browser-Local Security Boundary & Enterprise Auth Readiness
          </div>
          <p>
            API keys (<span className="font-mono">GEMINI_API_KEY</span>) are held strictly server-side inside Express proxy routes and are never exposed in client bundles or browser inputs. Multi-user SSO, MFA, KMS encryption at rest, and tamper-evident remote SIEM logging require provisioning an enterprise backend database and authentication provider.
          </p>
        </div>
      </div>

      {/* Deletion Protection Summary */}
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white flex items-center gap-2">
          <Lock className="h-4 w-4 text-[#16A36A]" />
          Dataset Classification & Deletion Protection Status
        </div>
        {datasets.length === 0 ? (
          <div className="p-5 text-sm text-slate-500">No datasets imported yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Dataset</th>
                  <th className="px-4 py-2 text-left font-medium">Classification</th>
                  <th className="px-4 py-2 text-left font-medium">Retention</th>
                  <th className="px-4 py-2 text-left font-medium">Deletion Lock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#22364C]">
                {datasets.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-2 font-medium text-[#10243A] dark:text-white">{d.name}</td>
                    <td className="px-4 py-2 font-mono text-xs uppercase text-slate-600 dark:text-slate-300">
                      {d.governance?.accessClassification ?? 'internal'}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {d.governance?.retentionDays ?? retentionDays} days
                    </td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {d.governance?.deletionProtected ? (
                        <span className="text-[#16A36A] font-semibold">Protected</span>
                      ) : (
                        <span className="text-slate-400">Unlocked</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Audit Trail */}
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            Workspace Audit Trail ({filteredLogs.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-8 rounded border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2 text-xs"
            >
              <option value="all">All categories</option>
              <option value="governance">Governance</option>
              <option value="security">Security</option>
              <option value="export">Export</option>
              <option value="deletion">Deletion</option>
              <option value="backup">Backup</option>
              <option value="ai">AI Calls</option>
              <option value="collaboration">Collaboration</option>
              <option value="sync">Survey Sync</option>
            </select>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search logs..."
              className="h-8 rounded border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-xs"
            />
          </div>
        </div>
        {filteredLogs.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">No audit events match the current filter.</div>
        ) : (
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500 sticky top-0">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Timestamp</th>
                  <th className="px-4 py-2 text-left font-medium">Category</th>
                  <th className="px-4 py-2 text-left font-medium">Action</th>
                  <th className="px-4 py-2 text-left font-medium">Target</th>
                  <th className="px-4 py-2 text-left font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#22364C]">
                {filteredLogs.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-2 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(ev.timestamp)}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs uppercase text-[#16A36A]">
                      {ev.category}
                    </td>
                    <td className="px-4 py-2 text-xs font-medium text-[#10243A] dark:text-white">
                      {ev.action}
                    </td>
                    <td className="px-4 py-2 text-xs text-slate-600 dark:text-slate-300">
                      {ev.target}
                    </td>
                    <td className="px-4 py-2 text-xs text-slate-500 dark:text-slate-400">
                      {ev.details}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

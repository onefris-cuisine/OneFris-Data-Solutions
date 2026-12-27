import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Shield, Trash2, AlertTriangle, Download } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  clearKoboToken,
  fetchKoboSubmissions,
  getKoboTokenStatus,
  listKoboForms,
  testKoboConnection,
  type KoboFormItem,
  type KoboTokenStatus,
} from '../../services/connectorClient';
import { formatDateTime } from '../../utils/formatters';
import type { DataRow } from '../../types';

interface Props {
  initialServerUrl?: string;
  onClose?: () => void;
}

const PRESET_SERVERS = [
  { label: 'Global (kf.kobotoolbox.org)', url: 'https://kf.kobotoolbox.org' },
  { label: 'EU Humanitarian (eu.kobotoolbox.org)', url: 'https://eu.kobotoolbox.org' },
  { label: 'Custom server', url: 'custom' },
];

export const KoboConnectorPanel: React.FC<Props> = ({ initialServerUrl }) => {
  const { upsertSyncedDataset, updateConnection, recordSyncRun, datasets, enqueueOfflineAction } = useApp();
  const isOnline = useOnlineStatus();

  const initialPreset = PRESET_SERVERS.some((p) => p.url === initialServerUrl)
    ? initialServerUrl || 'https://kf.kobotoolbox.org'
    : initialServerUrl
      ? 'custom'
      : 'https://kf.kobotoolbox.org';

  const [preset, setPreset] = useState(initialPreset);
  const [customUrl, setCustomUrl] = useState(initialPreset === 'custom' ? initialServerUrl || '' : '');
  const [apiToken, setApiToken] = useState('');
  const [saveToken, setSaveToken] = useState(true);
  const [tokenMeta, setTokenMeta] = useState<KoboTokenStatus>({ stored: false });

  const [testing, setTesting] = useState(false);
  const [connectedInfo, setConnectedInfo] = useState<{ totalAssets: number; checkedAt: string } | null>(null);
  const [forms, setForms] = useState<KoboFormItem[]>([]);
  const [loadingForms, setLoadingForms] = useState(false);
  const [selectedForm, setSelectedForm] = useState<KoboFormItem | null>(null);

  const [useLabels, setUseLabels] = useState(true);
  const [repeatMode, setRepeatMode] = useState<'flatten' | 'count' | 'json'>('count');
  const [selectMultiMode, setSelectMultiMode] = useState<'space' | 'semicolon' | 'columns'>('semicolon');
  const [syncMode, setSyncMode] = useState<'incremental' | 'full_refresh'>('incremental');
  const [limit, setLimit] = useState(250);

  const [previewRows, setPreviewRows] = useState<DataRow[]>([]);
  const [previewMeta, setPreviewMeta] = useState<{
    formUid: string;
    formName: string;
    totalAvailable: number;
    latestSubmissionTime: string | null;
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const activeServerUrl = preset === 'custom' ? customUrl.trim() : preset;

  useEffect(() => {
    void getKoboTokenStatus('default').then(setTokenMeta);
  }, []);

  const handleTest = async () => {
    if (!isOnline) {
      setStatusMessage({ kind: 'error', text: 'You are currently offline. Connect to test KoboToolbox.' });
      return;
    }
    if (!activeServerUrl || !/^https?:\/\//i.test(activeServerUrl)) {
      setStatusMessage({ kind: 'error', text: 'Enter a valid https:// KoboToolbox server URL.' });
      return;
    }
    if (!apiToken.trim() && !tokenMeta.stored) {
      setStatusMessage({ kind: 'error', text: 'Enter your KoboToolbox API token (found in Account Settings → Security).' });
      return;
    }

    setTesting(true);
    setStatusMessage(null);
    try {
      const result = await testKoboConnection({
        serverUrl: activeServerUrl,
        apiToken: apiToken.trim() || undefined,
        saveToken,
        profileId: 'default',
      });
      setTokenMeta(result.tokenMeta);
      setConnectedInfo({ totalAssets: result.totalAssets, checkedAt: result.checkedAt });
      updateConnection('kobotoolbox', {
        endpointUrl: result.serverUrl,
        status: 'connected',
        notes: saveToken ? 'Token encrypted in server vault.' : 'Session-only test completed.',
      });
      setStatusMessage({
        kind: 'success',
        text: `Connected to ${result.serverUrl}. Found ${result.totalAssets} survey asset${result.totalAssets === 1 ? '' : 's'}.`,
      });
      await handleDiscoverForms(result.serverUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to connect to KoboToolbox.';
      updateConnection('kobotoolbox', { status: 'error' });
      setStatusMessage({ kind: 'error', text: msg });
    } finally {
      setTesting(false);
    }
  };

  const handleDiscoverForms = async (overrideUrl?: string) => {
    const url = overrideUrl || activeServerUrl;
    setLoadingForms(true);
    try {
      const res = await listKoboForms({
        serverUrl: url,
        apiToken: apiToken.trim() || undefined,
        profileId: 'default',
      });
      setForms(res.forms);
      if (res.forms.length > 0 && !selectedForm) {
        setSelectedForm(res.forms[0]);
      }
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to list KoboToolbox forms.',
      });
    } finally {
      setLoadingForms(false);
    }
  };

  const handleClearVault = async () => {
    await clearKoboToken('default');
    setTokenMeta({ stored: false });
    setConnectedInfo(null);
    setForms([]);
    setSelectedForm(null);
    updateConnection('kobotoolbox', { status: 'not_connected' });
    setStatusMessage({ kind: 'success', text: 'Cleared encrypted KoboToolbox token from the server vault.' });
  };

  const existingDataset = selectedForm
    ? datasets.find(
        (d) => d.sourceMeta?.provider === 'kobotoolbox' && d.sourceMeta.externalId === selectedForm.uid
      )
    : undefined;

  const handleFetchSubmissions = async (commitImport: boolean) => {
    if (!selectedForm) return;
    if (!isOnline) {
      enqueueOfflineAction({
        kind: 'sync_job',
        targetId: selectedForm.uid,
        label: `KoboToolbox sync: ${selectedForm.name}`,
      });
      setStatusMessage({ kind: 'error', text: 'Offline mode: sync queued until connection returns.' });
      return;
    }

    setImporting(true);
    setStatusMessage(null);
    try {
      const since =
        syncMode === 'incremental' && existingDataset?.sourceMeta?.lastCursor
          ? existingDataset.sourceMeta.lastCursor
          : undefined;

      const res = await fetchKoboSubmissions({
        serverUrl: activeServerUrl,
        apiToken: apiToken.trim() || undefined,
        profileId: 'default',
        formUid: selectedForm.uid,
        limit,
        sinceSubmissionTime: since,
        useLabels,
        repeatMode,
        selectMultiMode,
        includeMetadata: true,
      });

      setPreviewRows(res.rows.slice(0, 6));
      setPreviewMeta({
        formUid: res.formUid,
        formName: res.formName,
        totalAvailable: res.totalAvailable,
        latestSubmissionTime: res.latestSubmissionTime,
      });

      if (commitImport) {
        const outcome = upsertSyncedDataset({
          name: existingDataset?.name || `Kobo: ${res.formName}`,
          fileName: `kobo_${res.formUid}.json`,
          rows: res.rows,
          mode: syncMode,
          targetDatasetId: existingDataset?.id ?? null,
          sourceMeta: {
            provider: 'kobotoolbox',
            externalId: res.formUid,
            serverUrl: activeServerUrl,
            recordIdColumn: '_id',
            lastCursor: res.latestSubmissionTime ?? existingDataset?.sourceMeta?.lastCursor ?? null,
            lastSyncedAt: res.syncedAt,
            supportsIncremental: true,
          },
        });

        updateConnection('kobotoolbox', {
          status: 'connected',
          syncStatus: 'synced',
          lastSyncAt: res.syncedAt,
          resourceId: res.formUid,
        });
        recordSyncRun({
          provider: 'kobotoolbox',
          targetName: res.formName,
          mode: syncMode,
          status: 'success',
          newRecords: outcome.newRecords,
          updatedRecords: outcome.updatedRecords,
          skippedDuplicates: outcome.skippedDuplicates,
          message: `Synced ${res.fetchedCount} submission(s) (${outcome.newRecords} new, ${outcome.updatedRecords} updated).`,
        });
        setStatusMessage({
          kind: 'success',
          text: `Imported "${outcome.dataset.name}": ${outcome.newRecords} new, ${outcome.updatedRecords} updated, ${outcome.skippedDuplicates} duplicates skipped.`,
        });
      } else {
        setStatusMessage({
          kind: 'success',
          text: `Previewed ${res.rows.length} submission(s) from "${res.formName}" (${res.totalAvailable} total available).`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch KoboToolbox submissions.';
      recordSyncRun({
        provider: 'kobotoolbox',
        targetName: selectedForm.name,
        mode: syncMode,
        status: 'failed',
        newRecords: 0,
        updatedRecords: 0,
        skippedDuplicates: 0,
        message: msg,
      });
      setStatusMessage({ kind: 'error', text: msg });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            KoboToolbox server
          </label>
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
            className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-2.5 text-xs dark:border-[#2A4159] dark:bg-[#0B1520] dark:text-white"
          >
            {PRESET_SERVERS.map((s) => (
              <option key={s.url} value={s.url}>
                {s.label}
              </option>
            ))}
          </select>
          {preset === 'custom' && (
            <input
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://kc.your-org.org"
              className="mt-2 h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
            />
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            API v2 Token
          </label>
          <input
            type="password"
            value={apiToken}
            onChange={(e) => setApiToken(e.target.value)}
            placeholder={tokenMeta.stored ? `Vault stored (${tokenMeta.hint})` : 'Paste KoboToolbox API token'}
            autoComplete="off"
            className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          />
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
            <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={saveToken}
                onChange={(e) => setSaveToken(e.target.checked)}
                className="rounded border-slate-300 accent-[#16A36A]"
              />
              Encrypt in server vault (never stored in browser)
            </label>
            {tokenMeta.stored && (
              <button
                type="button"
                onClick={handleClearVault}
                className="inline-flex items-center gap-1 text-rose-600 hover:underline dark:text-rose-400"
              >
                <Trash2 className="h-3 w-3" />
                Remove
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleTest}
          disabled={testing}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#10243A] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#193454] disabled:opacity-60 dark:bg-[#16A36A] dark:hover:bg-[#128A59]"
        >
          <Shield className="h-3.5 w-3.5" />
          {testing ? 'Testing…' : 'Test & Discover Forms'}
        </button>
        {(tokenMeta.stored || apiToken.trim()) && (
          <button
            type="button"
            onClick={() => handleDiscoverForms()}
            disabled={loadingForms}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2A4159] dark:text-slate-200 dark:hover:bg-[#16273A]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingForms ? 'animate-spin' : ''}`} />
            Refresh Forms
          </button>
        )}
        {connectedInfo && (
          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Verified {formatDateTime(connectedInfo.checkedAt)}
          </span>
        )}
      </div>

      {statusMessage && (
        <div
          className={`flex items-start gap-2 rounded-md border px-3 py-2.5 text-xs ${
            statusMessage.kind === 'success'
              ? 'border-[#16A36A]/30 bg-[#16A36A]/10 text-[#10243A] dark:text-[#34D399]'
              : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {statusMessage.kind === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16A36A]" />
          ) : (
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {forms.length > 0 && (
        <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-[#22364C]">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Discovered Forms ({forms.length})
            </h3>
            <div className="mt-2 max-h-48 overflow-y-auto divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-[#1C2F43] dark:border-[#22364C]">
              {forms.map((form) => {
                const isSelected = selectedForm?.uid === form.uid;
                return (
                  <button
                    key={form.uid}
                    type="button"
                    onClick={() => {
                      setSelectedForm(form);
                      setPreviewRows([]);
                      setPreviewMeta(null);
                    }}
                    className={`flex w-full items-center justify-between px-3 py-2.5 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-[#16A36A]/10 text-[#10243A] dark:bg-[#16A36A]/15 dark:text-white'
                        : 'hover:bg-slate-50 dark:hover:bg-[#16273A]'
                    }`}
                  >
                    <div>
                      <div className="font-medium">{form.name}</div>
                      <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {form.uid} · {form.deployed ? 'Deployed' : 'Draft'}
                      </div>
                    </div>
                    <div className="font-mono text-[11px] font-semibold tabular-nums text-[#16A36A]">
                      {form.submissionCount} rows
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedForm && (
            <div className="space-y-4 rounded-md border border-slate-200 bg-[#F4F6F8]/60 p-4 dark:border-[#22364C] dark:bg-[#0B1520]/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-[#10243A] dark:text-white">
                    {selectedForm.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {existingDataset
                      ? `Linked to "${existingDataset.name}" (${existingDataset.rows.length} local rows)`
                      : 'Creates a new dataset keyed on submission _id for duplicate prevention.'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Sync mode
                  </label>
                  <select
                    value={syncMode}
                    onChange={(e) => setSyncMode(e.target.value as 'incremental' | 'full_refresh')}
                    className="h-8 w-full rounded border border-slate-200 bg-white px-2 text-xs dark:border-[#2A4159] dark:bg-[#101E2E]"
                  >
                    <option value="incremental">Incremental (new/updated)</option>
                    <option value="full_refresh">Full refresh</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Repeat groups
                  </label>
                  <select
                    value={repeatMode}
                    onChange={(e) => setRepeatMode(e.target.value as 'flatten' | 'count' | 'json')}
                    className="h-8 w-full rounded border border-slate-200 bg-white px-2 text-xs dark:border-[#2A4159] dark:bg-[#101E2E]"
                  >
                    <option value="count">Count items</option>
                    <option value="flatten">Flatten columns</option>
                    <option value="json">Preserve JSON</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Select-multiple
                  </label>
                  <select
                    value={selectMultiMode}
                    onChange={(e) => setSelectMultiMode(e.target.value as 'space' | 'semicolon' | 'columns')}
                    className="h-8 w-full rounded border border-slate-200 bg-white px-2 text-xs dark:border-[#2A4159] dark:bg-[#101E2E]"
                  >
                    <option value="semicolon">Semicolon separated</option>
                    <option value="space">Space separated</option>
                    <option value="columns">Split binary columns</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Batch limit
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={2000}
                    value={limit}
                    onChange={(e) => setLimit(Math.min(2000, Math.max(10, Number(e.target.value) || 250)))}
                    className="h-8 w-full rounded border border-slate-200 bg-white px-2 font-mono text-xs dark:border-[#2A4159] dark:bg-[#101E2E]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={useLabels}
                  onChange={(e) => setUseLabels(e.target.checked)}
                  className="rounded border-slate-300 accent-[#16A36A]"
                />
                Map XLSForm field codes to human-readable question labels
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleFetchSubmissions(false)}
                  disabled={importing}
                  className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 dark:border-[#2A4159] dark:bg-[#101E2E] dark:text-slate-100"
                >
                  Preview Rows
                </button>
                <button
                  type="button"
                  onClick={() => handleFetchSubmissions(true)}
                  disabled={importing}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#128A59] disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  {importing ? 'Syncing…' : existingDataset ? 'Sync Updates' : 'Import Dataset'}
                </button>
              </div>
            </div>
          )}

          {previewRows.length > 0 && previewMeta && (
            <div>
              <div className="mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Preview ({previewRows.length} of {previewMeta.totalAvailable} submissions in {previewMeta.formName})
              </div>
              <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-[#22364C]">
                <table className="min-w-full divide-y divide-slate-200 text-left text-[11px] dark:divide-[#1C2F43]">
                  <thead className="bg-slate-50 dark:bg-[#16273A]">
                    <tr>
                      {Object.keys(previewRows[0])
                        .slice(0, 6)
                        .map((col) => (
                          <th key={col} className="whitespace-nowrap px-3 py-2 font-semibold text-slate-600 dark:text-slate-300">
                            {col}
                          </th>
                        ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white dark:divide-[#1C2F43] dark:bg-[#101E2E]">
                    {previewRows.map((row, idx) => (
                      <tr key={idx}>
                        {Object.keys(previewRows[0])
                          .slice(0, 6)
                          .map((col) => (
                            <td key={col} className="max-w-[180px] truncate whitespace-nowrap px-3 py-1.5 text-slate-700 dark:text-slate-300">
                              {row[col] === null || row[col] === undefined ? '—' : String(row[col])}
                            </td>
                          ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

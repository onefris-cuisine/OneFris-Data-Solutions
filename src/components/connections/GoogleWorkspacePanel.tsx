import React, { useEffect, useState } from 'react';
import {
  ClipboardList,
  Download,
  FileSpreadsheet,
  FolderOpen,
  LogOut,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  clearCachedGoogleToken,
  getGoogleAccessToken,
  googleWorkspaceSignIn,
  googleWorkspaceSignOut,
  initGoogleAuth,
  type GoogleSession,
} from '../../services/googleAuth';
import {
  fetchGoogleFormAndResponses,
  getSpreadsheetMetadata,
  importDriveFileRows,
  listDriveDataFiles,
  readSpreadsheetTab,
  type DriveFileSummary,
  type GoogleFormResponsesResult,
  type SheetTabMeta,
} from '../../services/googleWorkspaceService';
import { formatDateTime } from '../../utils/formatters';

interface Props {
  mode: 'google_drive' | 'google_sheets' | 'google_forms';
}

const GoogleSignInButton: React.FC<{ onClick: () => void; loading: boolean }> = ({ onClick, loading }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={loading}
    className="inline-flex h-10 items-center gap-3 rounded border border-[#747775] bg-white px-4 text-sm font-medium text-[#1F1F1F] transition-shadow hover:shadow-sm disabled:opacity-60 dark:border-[#8E918F] dark:bg-[#131314] dark:text-[#E3E3E3]"
  >
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
    <span>{loading ? 'Signing in…' : 'Sign in with Google'}</span>
  </button>
);

export const GoogleWorkspacePanel: React.FC<Props> = ({ mode }) => {
  const { upsertSyncedDataset, updateConnection, recordSyncRun } = useApp();
  const isOnline = useOnlineStatus();

  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(() => getGoogleAccessToken());
  const [signingIn, setSigningIn] = useState(false);

  const [files, setFiles] = useState<DriveFileSummary[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [selectedFile, setSelectedFile] = useState<DriveFileSummary | null>(null);

  const [sheetTabs, setSheetTabs] = useState<SheetTabMeta[]>([]);
  const [spreadsheetTitle, setSpreadsheetTitle] = useState('');
  const [selectedTab, setSelectedTab] = useState('');
  const [manualId, setManualId] = useState('');

  const [formResult, setFormResult] = useState<GoogleFormResponsesResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (s: GoogleSession) => {
        setToken(s.accessToken);
        setSessionEmail(s.user.email || s.user.displayName || 'Google Account');
      },
      () => {
        setToken(null);
        setSessionEmail(null);
      }
    );
    return () => unsub();
  }, []);

  const loadFiles = async (activeToken: string) => {
    setLoadingFiles(true);
    setNotice(null);
    try {
      const filter = mode === 'google_sheets' ? 'sheets' : mode === 'google_forms' ? 'forms' : 'all';
      const list = await listDriveDataFiles(activeToken, filter);
      setFiles(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to browse Google Drive.';
      if (msg.includes('401')) {
        clearCachedGoogleToken();
        setToken(null);
      }
      setNotice({ kind: 'error', text: msg });
    } finally {
      setLoadingFiles(false);
    }
  };

  useEffect(() => {
    if (token) {
      void loadFiles(token);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, mode]);

  const handleSignIn = async () => {
    if (!isOnline) {
      setNotice({ kind: 'error', text: 'Offline mode: reconnect to sign in with Google.' });
      return;
    }
    setSigningIn(true);
    setNotice(null);
    try {
      const session = await googleWorkspaceSignIn();
      setToken(session.accessToken);
      setSessionEmail(session.user.email || session.user.displayName || 'Google Account');
      updateConnection('google_drive', { status: 'connected' });
      updateConnection('google_sheets', { status: 'connected' });
      updateConnection('google_forms', { status: 'connected' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.',
      });
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await googleWorkspaceSignOut();
    setToken(null);
    setSessionEmail(null);
    setFiles([]);
    setSelectedFile(null);
    setSheetTabs([]);
    setFormResult(null);
    updateConnection('google_drive', { status: 'not_connected' });
    updateConnection('google_sheets', { status: 'not_connected' });
    updateConnection('google_forms', { status: 'not_connected' });
  };

  const handleInspectSheet = async (id: string) => {
    if (!token || !id.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const meta = await getSpreadsheetMetadata(token, id.trim());
      setSpreadsheetTitle(meta.title);
      setSheetTabs(meta.sheets);
      setSelectedTab(meta.sheets[0]?.title ?? '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not inspect spreadsheet.';
      if (msg.includes('401')) {
        clearCachedGoogleToken();
        setToken(null);
      }
      setNotice({ kind: 'error', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const handleImportSheetTab = async () => {
    const id = selectedFile?.id || manualId.trim();
    if (!token || !id || !selectedTab) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await readSpreadsheetTab(token, id, spreadsheetTitle || 'Google Sheet', selectedTab);
      const outcome = upsertSyncedDataset({
        name: `${res.spreadsheetTitle} — ${res.sheetTitle}`,
        fileName: `${res.spreadsheetTitle}_${res.sheetTitle}.gsheet`,
        rows: res.rows,
        mode: 'full_refresh',
        sourceMeta: {
          provider: 'google_sheets',
          externalId: `${res.spreadsheetId}:${res.sheetTitle}`,
          sheetTitle: res.sheetTitle,
          lastSyncedAt: new Date().toISOString(),
          supportsIncremental: false,
        },
      });
      updateConnection('google_sheets', {
        status: 'connected',
        syncStatus: 'synced',
        lastSyncAt: new Date().toISOString(),
        resourceId: res.spreadsheetId,
      });
      recordSyncRun({
        provider: 'google_sheets',
        targetName: `${res.spreadsheetTitle} (${res.sheetTitle})`,
        mode: 'full_refresh',
        status: 'success',
        newRecords: outcome.newRecords,
        updatedRecords: outcome.updatedRecords,
        skippedDuplicates: outcome.skippedDuplicates,
        message: `Imported ${res.rows.length} rows from worksheet tab "${res.sheetTitle}".`,
      });
      setNotice({
        kind: 'success',
        text: `Imported ${res.rows.length} row(s) from "${res.sheetTitle}" into your workspace.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Sheet import failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleImportDriveFile = async (file: DriveFileSummary) => {
    if (!token) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await importDriveFileRows(token, file);
      const outcome = upsertSyncedDataset({
        name: file.name.replace(/\.(xlsx|xls|csv)$/i, ''),
        fileName: file.name,
        rows: res.rows,
        mode: 'full_refresh',
        sourceMeta: {
          provider: 'google_drive',
          externalId: file.id,
          sheetTitle: res.sheetName,
          lastSyncedAt: new Date().toISOString(),
          supportsIncremental: false,
        },
      });
      updateConnection('google_drive', {
        status: 'connected',
        syncStatus: 'synced',
        lastSyncAt: new Date().toISOString(),
        resourceId: file.id,
      });
      recordSyncRun({
        provider: 'google_drive',
        targetName: file.name,
        mode: 'full_refresh',
        status: 'success',
        newRecords: outcome.newRecords,
        updatedRecords: outcome.updatedRecords,
        skippedDuplicates: outcome.skippedDuplicates,
        message: `Downloaded and parsed ${res.rows.length} rows from Google Drive.`,
      });
      setNotice({
        kind: 'success',
        text: `Imported "${file.name}" (${res.rows.length} rows from sheet "${res.sheetName}").`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Drive import failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleFetchForm = async (formId: string) => {
    if (!token || !formId.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetchGoogleFormAndResponses(token, formId.trim());
      setFormResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not fetch Google Form.';
      if (msg.includes('401')) {
        clearCachedGoogleToken();
        setToken(null);
      }
      setNotice({ kind: 'error', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const handleCommitForm = () => {
    if (!formResult) return;
    const outcome = upsertSyncedDataset({
      name: `Google Form: ${formResult.form.title}`,
      fileName: `google_form_${formResult.form.formId}.json`,
      rows: formResult.rows,
      mode: 'incremental',
      sourceMeta: {
        provider: 'google_forms',
        externalId: formResult.form.formId,
        recordIdColumn: 'responseId',
        lastSyncedAt: new Date().toISOString(),
        supportsIncremental: true,
      },
    });
    updateConnection('google_forms', {
      status: 'connected',
      syncStatus: 'synced',
      lastSyncAt: new Date().toISOString(),
      resourceId: formResult.form.formId,
    });
    recordSyncRun({
      provider: 'google_forms',
      targetName: formResult.form.title,
      mode: 'incremental',
      status: 'success',
      newRecords: outcome.newRecords,
      updatedRecords: outcome.updatedRecords,
      skippedDuplicates: outcome.skippedDuplicates,
      message: `Synced ${formResult.rows.length} Google Form responses.`,
    });
    setNotice({
      kind: 'success',
      text: `Saved "${outcome.dataset.name}" (${outcome.newRecords} new, ${outcome.updatedRecords} updated).`,
    });
  };

  if (!token) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-md border border-slate-200 bg-[#F4F6F8]/60 p-5 dark:border-[#22364C] dark:bg-[#0B1520]/60">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            Authorize read-only Google Workspace access
          </h3>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            OneFris DataLab requests read-only access to Google Drive, Google Sheets, and Google Forms.
            Your OAuth token is held strictly in browser memory for this session and is never saved to
            local storage or sent to external servers.
          </p>
        </div>
        <GoogleSignInButton onClick={handleSignIn} loading={signingIn} />
        {notice && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{notice.text}</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#16A36A]/30 bg-[#16A36A]/10 px-3.5 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-[#10243A] dark:text-[#34D399]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A36A]" />
          <span>
            Signed in as <strong>{sessionEmail || 'Google Account'}</strong> (read-only in-memory session)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadFiles(token)}
            disabled={loadingFiles}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2A4159] dark:bg-[#101E2E] dark:text-slate-200"
          >
            <RefreshCw className={`h-3 w-3 ${loadingFiles ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1 rounded border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800/60 dark:bg-[#101E2E] dark:text-rose-300"
          >
            <LogOut className="h-3 w-3" />
            Sign out
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
            notice.kind === 'success'
              ? 'border-[#16A36A]/30 bg-[#16A36A]/10 text-[#10243A] dark:text-[#34D399]'
              : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {notice.kind === 'error' && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {(mode === 'google_sheets' || mode === 'google_forms') && (
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={manualId}
            onChange={(e) => setManualId(e.target.value)}
            placeholder={
              mode === 'google_sheets'
                ? 'Or paste Google Spreadsheet ID directly'
                : 'Or paste Google Form ID directly'
            }
            className="h-9 min-w-[240px] flex-1 rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
          />
          <button
            type="button"
            disabled={!manualId.trim() || busy}
            onClick={() =>
              mode === 'google_sheets' ? handleInspectSheet(manualId) : handleFetchForm(manualId)
            }
            className="rounded-md bg-[#10243A] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#16A36A]"
          >
            {mode === 'google_sheets' ? 'Load Tabs' : 'Load Form'}
          </button>
        </div>
      )}

      {/* Drive / Sheets / Forms File Browser */}
      <div>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {mode === 'google_sheets'
            ? 'Your Google Spreadsheets'
            : mode === 'google_forms'
              ? 'Your Google Forms'
              : 'Your Google Drive Data Files'}
        </div>

        {loadingFiles ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded-md bg-slate-100 dark:bg-[#16273A]" />
            ))}
          </div>
        ) : files.length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-[#2A4159] dark:text-slate-400">
            No matching files were returned by Google Drive for this account.
          </div>
        ) : (
          <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 dark:divide-[#1C2F43] dark:border-[#22364C]">
            {files.map((file) => {
              const isSheet = file.mimeType === 'application/vnd.google-apps.spreadsheet';
              const isForm = file.mimeType === 'application/vnd.google-apps.form';
              const Icon = isForm ? ClipboardList : isSheet ? FileSpreadsheet : FolderOpen;
              return (
                <div
                  key={file.id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs hover:bg-slate-50 dark:hover:bg-[#16273A]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0 text-[#16A36A]" />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[#10243A] dark:text-white">{file.name}</div>
                      {file.modifiedTime && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Modified {formatDateTime(file.modifiedTime)}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setSelectedFile(file);
                      setSheetTabs([]);
                      setFormResult(null);
                      if (isForm) void handleFetchForm(file.id);
                      else if (isSheet && mode === 'google_sheets') void handleInspectSheet(file.id);
                      else void handleImportDriveFile(file);
                    }}
                    className="shrink-0 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#10243A] hover:border-[#16A36A] hover:text-[#16A36A] disabled:opacity-50 dark:border-[#2A4159] dark:bg-[#101E2E] dark:text-slate-200"
                  >
                    {isForm ? 'Load Form' : isSheet && mode === 'google_sheets' ? 'Select Tab' : 'Import'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Dynamic Sheet Tab Selector */}
      {sheetTabs.length > 0 && (
        <div className="space-y-3 rounded-md border border-slate-200 bg-[#F4F6F8]/60 p-4 dark:border-[#22364C] dark:bg-[#0B1520]/60">
          <div className="text-xs font-semibold text-[#10243A] dark:text-white">
            {spreadsheetTitle} — choose worksheet tab
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedTab}
              onChange={(e) => setSelectedTab(e.target.value)}
              className="h-9 min-w-[200px] rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-[#2A4159] dark:bg-[#101E2E]"
            >
              {sheetTabs.map((t) => (
                <option key={t.sheetId} value={t.title}>
                  {t.title} ({t.rowCount}×{t.columnCount})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleImportSheetTab}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#128A59] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {busy ? 'Importing…' : 'Import Tab'}
            </button>
          </div>
        </div>
      )}

      {/* Google Form Schema & Responses */}
      {formResult && (
        <div className="space-y-3 rounded-md border border-slate-200 bg-[#F4F6F8]/60 p-4 dark:border-[#22364C] dark:bg-[#0B1520]/60">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-[#10243A] dark:text-white">
                {formResult.form.title}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {formResult.form.questionCount} questions · {formResult.rows.length} responses
                {formResult.form.linkedSheetId ? ` · Linked sheet: ${formResult.form.linkedSheetId}` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCommitForm}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#128A59]"
            >
              <Download className="h-3.5 w-3.5" />
              Import Responses
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

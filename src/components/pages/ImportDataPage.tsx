import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  createDatasetFromParsedSheet,
  downloadSampleExcelFile,
  parseWorksheet,
  readSpreadsheetFile,
  type ParsedSheetData,
  type ParsedWorkbookMeta,
} from '../../services/importExport';
import { formatBytes } from '../../utils/formatters';
import { DataTable } from '../layout/DataTable';

export const ImportDataPage: React.FC = () => {
  const { projects, addDataset, loadSampleData, setActiveRoute, notify } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [workbookMeta, setWorkbookMeta] = useState<ParsedWorkbookMeta | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [parsedSheet, setParsedSheet] = useState<ParsedSheetData | null>(null);
  const [datasetName, setDatasetName] = useState<string>('');
  const [projectId, setProjectId] = useState<string>('');

  const handleFile = async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      const meta = await readSpreadsheetFile(file);
      const firstSheet = meta.sheetNames[0];
      const sheetData = parseWorksheet(meta.workbook, firstSheet);

      setWorkbookMeta(meta);
      setSelectedSheet(firstSheet);
      setParsedSheet(sheetData);
      setDatasetName(file.name.replace(/\.(xlsx|xls|csv)$/i, ''));
      notify(
        'success',
        'File parsed successfully',
        `${meta.sheetNames.length} worksheet${meta.sheetNames.length > 1 ? 's' : ''} detected.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read the selected file.';
      setError(msg);
      setWorkbookMeta(null);
      setParsedSheet(null);
      notify('error', 'Import error', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSheetChange = (sheetName: string) => {
    if (!workbookMeta) return;
    setError(null);
    try {
      const sheetData = parseWorksheet(workbookMeta.workbook, sheetName);
      setSelectedSheet(sheetName);
      setParsedSheet(sheetData);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to parse selected worksheet.';
      setError(msg);
      setParsedSheet(null);
    }
  };

  const handleConfirmImport = () => {
    if (!workbookMeta || !parsedSheet) return;
    if (!datasetName.trim()) {
      setError('Please enter a name for this dataset before importing.');
      return;
    }

    const ds = createDatasetFromParsedSheet(
      workbookMeta,
      parsedSheet,
      datasetName,
      projectId || null
    );
    addDataset(ds);
    notify(
      'success',
      'Dataset imported',
      `${ds.name} (${ds.rows.length.toLocaleString()} rows, ${ds.columns.length} columns)`
    );
    setActiveRoute('workspace');
  };

  const handleClear = () => {
    setWorkbookMeta(null);
    setSelectedSheet('');
    setParsedSheet(null);
    setDatasetName('');
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Data Import Centre
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Upload Excel (.xlsx, .xls) or CSV (.csv) files, inspect worksheets and data quality, and import into your workspace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              downloadSampleExcelFile();
              notify('info', 'Sample workbook downloaded', 'Use it to test multi-sheet Excel import.');
            }}
            className="flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 py-2 text-xs font-medium text-[#172B3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Download Sample .xlsx
          </button>
          <button
            type="button"
            onClick={() => {
              loadSampleData();
              setActiveRoute('workspace');
            }}
            className="rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 py-2 text-xs font-medium text-[#10243A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 whitespace-nowrap"
          >
            Load Sample Directly
          </button>
        </div>
      </div>

      {/* Upload Dropzone */}
      {!workbookMeta && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFile(file);
          }}
          className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-16 text-center transition-colors ${
            isDragging
              ? 'border-[#16A36A] bg-[#16A36A]/5'
              : 'border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#101E2E]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
            }}
          />

          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-[#F4F6F8] dark:bg-[#16273A] text-[#10243A] dark:text-slate-200">
            {loading ? (
              <Loader2 className="h-6 w-6 animate-spin text-[#16A36A]" />
            ) : (
              <Upload className="h-6 w-6" />
            )}
          </div>

          <h2 className="font-display text-lg font-semibold text-[#10243A] dark:text-white">
            {loading ? 'Reading file...' : 'Drop your spreadsheet here'}
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Supported formats: .xlsx, .xls, and .csv up to 25 MB. Processing runs locally in your browser.
          </p>

          <button
            type="button"
            disabled={loading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-6 rounded-md bg-[#16A36A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#128A59] disabled:opacity-60 transition-colors"
          >
            Select File
          </button>
        </div>
      )}

      {/* Error Alert */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Parsed File Staging & Preview */}
      {workbookMeta && (
        <div className="space-y-5">
          {/* File Metadata & Config */}
          <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-[#1C2F43] pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#16A36A]/10 text-[#16A36A]">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-base font-semibold text-[#10243A] dark:text-white truncate">
                    {workbookMeta.fileName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {workbookMeta.fileType.toUpperCase()} · {formatBytes(workbookMeta.fileSize)} ·{' '}
                    {workbookMeta.sheetNames.length} worksheet
                    {workbookMeta.sheetNames.length > 1 ? 's' : ''}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClear}
                className="flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#10243A] dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                Choose another file
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="import-dataset-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Dataset name
                </label>
                <input
                  id="import-dataset-name"
                  type="text"
                  value={datasetName}
                  onChange={(e) => setDatasetName(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm text-[#172B3A] dark:text-slate-100 focus:border-[#16A36A] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="import-sheet-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Worksheet
                </label>
                <select
                  id="import-sheet-select"
                  value={selectedSheet}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm text-[#172B3A] dark:text-slate-100 focus:border-[#16A36A] focus:outline-none"
                >
                  {workbookMeta.sheetNames.map((sheet) => (
                    <option key={sheet} value={sheet}>
                      {sheet}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="import-project-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Assign to project (optional)
                </label>
                <select
                  id="import-project-select"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm text-[#172B3A] dark:text-slate-100 focus:border-[#16A36A] focus:outline-none"
                >
                  <option value="">Unassigned</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Quality Checks */}
            {parsedSheet && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-slate-100 dark:border-[#1C2F43] pt-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Total rows</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold text-[#10243A] dark:text-white tabular-nums">
                    {parsedSheet.rows.length.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Columns detected</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold text-[#10243A] dark:text-white tabular-nums">
                    {parsedSheet.columns.length}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Missing observations
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${
                      parsedSheet.missingTotal > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-[#16A36A]'
                    }`}
                  >
                    {parsedSheet.missingTotal.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Duplicate rows</div>
                  <div
                    className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${
                      parsedSheet.duplicateCount > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-[#16A36A]'
                    }`}
                  >
                    {parsedSheet.duplicateCount.toLocaleString()}
                  </div>
                </div>
              </div>
            )}

            {/* Confirm Action */}
            {parsedSheet && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-[#1C2F43] pt-4">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Original imported data is preserved automatically for undo and reset.
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleClear}
                    className="rounded-md border border-slate-200 dark:border-[#2A4159] px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    className="flex items-center gap-2 rounded-md bg-[#16A36A] px-5 py-2 text-sm font-medium text-white hover:bg-[#128A59] transition-colors"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Confirm &amp; Import Dataset
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Schema Preview */}
          {parsedSheet && (
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-3">
                Detected schema &amp; column profiles
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-[#22364C] text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="pb-2 pr-4 font-medium">Column name</th>
                      <th className="pb-2 pr-4 font-medium">Detected type</th>
                      <th className="pb-2 pr-4 font-medium text-right">Unique</th>
                      <th className="pb-2 pr-4 font-medium text-right">Missing</th>
                      <th className="pb-2 font-medium">Sample values</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                    {parsedSheet.columns.map((col) => (
                      <tr key={col.name}>
                        <td className="py-2 pr-4 font-medium text-[#10243A] dark:text-slate-100">
                          {col.name}
                        </td>
                        <td className="py-2 pr-4 font-mono text-slate-600 dark:text-slate-300">
                          {col.type}
                        </td>
                        <td className="py-2 pr-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {col.uniqueCount.toLocaleString()}
                        </td>
                        <td
                          className={`py-2 pr-4 text-right font-mono tabular-nums ${
                            col.missingCount > 0
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {col.missingCount.toLocaleString()}
                        </td>
                        <td className="py-2 text-slate-500 dark:text-slate-400 truncate max-w-[300px]">
                          {col.sampleValues.length > 0 ? col.sampleValues.join(', ') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Data Preview Table */}
          {parsedSheet && (
            <div>
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-2.5">
                Data preview ({selectedSheet})
              </h2>
              <DataTable
                columns={parsedSheet.columns}
                rows={parsedSheet.rows}
                initialPageSize={25}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useState } from 'react';
import {
  Calculator,
  Download,
  Pencil,
  Table2,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { exportRowsToCsv, exportRowsToExcel } from '../../services/importExport';
import {
  evaluateFormulaForRow,
  validateFormulaColumns,
} from '../../utils/dataProcessing';
import { formatBytes, formatDate } from '../../utils/formatters';
import { DataTable } from '../layout/DataTable';
import { EmptyState } from '../layout/EmptyState';

export const DataWorkspacePage: React.FC = () => {
  const {
    datasets,
    projects,
    activeDataset,
    setActiveDatasetId,
    setActiveRoute,
    settings,
    renameDataset,
    assignDatasetProject,
    deleteDataset,
    applyDatasetTransform,
    recordExport,
    loadSampleData,
    notify,
  } = useApp();

  const [viewMode, setViewMode] = useState<'working' | 'original'>('working');
  const [editingDatasetName, setEditingDatasetName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [renamingCol, setRenamingCol] = useState<string | null>(null);
  const [colDraft, setColDraft] = useState('');
  const [showCalcForm, setShowCalcForm] = useState(false);
  const [calcColName, setCalcColName] = useState('');
  const [calcFormula, setCalcFormula] = useState('');
  const [calcError, setCalcError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!activeDataset) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Data Workspace
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Explore, filter, rename variables, create calculated columns, and export your datasets.
          </p>
        </div>
        <EmptyState
          icon={Table2}
          title="No dataset open"
          description="Import an Excel or CSV file, or load the sample dataset to start inspecting records and variables."
          primaryAction={{ label: 'Upload Dataset', onClick: () => setActiveRoute('import') }}
          secondaryAction={{ label: 'Load Sample Dataset', onClick: loadSampleData }}
        />
      </div>
    );
  }

  const displayedCols =
    viewMode === 'original' ? activeDataset.originalColumns : activeDataset.columns;
  const displayedRows =
    viewMode === 'original' ? activeDataset.originalRows : activeDataset.rows;

  const handleRenameColumn = (oldName: string) => {
    const next = colDraft.trim();
    if (!next || next === oldName) {
      setRenamingCol(null);
      return;
    }
    if (activeDataset.columns.some((c) => c.name === next)) {
      notify('error', 'Column already exists', `Choose a unique name instead of "${next}".`);
      return;
    }
    const nextCols = activeDataset.columns.map((c) =>
      c.name === oldName ? { ...c, name: next } : c
    );
    const nextRows = activeDataset.rows.map((row) => {
      const updated: typeof row = {};
      for (const col of activeDataset.columns) {
        const key = col.name === oldName ? next : col.name;
        updated[key] = row[col.name] ?? null;
      }
      return updated;
    });
    applyDatasetTransform(activeDataset.id, nextCols, nextRows, {
      action: 'Rename column',
      details: `${oldName} → ${next}`,
      affectedRecords: nextRows.length,
      column: next,
    });
    setRenamingCol(null);
    notify('success', 'Variable renamed', `${oldName} → ${next}`);
  };

  const handleRemoveColumn = (colName: string) => {
    if (activeDataset.columns.length <= 1) {
      notify('warning', 'Cannot remove column', 'A dataset must keep at least one variable.');
      return;
    }
    const nextCols = activeDataset.columns.filter((c) => c.name !== colName);
    const nextRows = activeDataset.rows.map((r) => {
      const copy = { ...r };
      delete copy[colName];
      return copy;
    });
    applyDatasetTransform(activeDataset.id, nextCols, nextRows, {
      action: 'Remove column',
      details: `Removed variable "${colName}"`,
      affectedRecords: nextRows.length,
      column: colName,
    });
    notify('info', 'Column removed', `Removed "${colName}".`);
  };

  const handleCreateCalculatedColumn = (e: React.FormEvent) => {
    e.preventDefault();
    setCalcError('');
    const trimmedName = calcColName.trim();
    if (!trimmedName) {
      setCalcError('Enter a name for the new variable.');
      return;
    }
    if (activeDataset.columns.some((c) => c.name === trimmedName)) {
      setCalcError('A column with that name already exists.');
      return;
    }
    const colNames = activeDataset.columns.map((c) => c.name);
    const validation = validateFormulaColumns(calcFormula, colNames);
    if (!validation.valid) {
      setCalcError(validation.error || 'Invalid formula.');
      return;
    }

    let computedCount = 0;
    const nextRows = activeDataset.rows.map((row) => {
      const value = evaluateFormulaForRow(calcFormula, row);
      if (value !== null) computedCount++;
      return { ...row, [trimmedName]: value };
    });

    const nextCols = [
      ...activeDataset.columns,
      {
        name: trimmedName,
        originalName: trimmedName,
        type: 'number' as const,
        missingCount: nextRows.length - computedCount,
        uniqueCount: 0,
        sampleValues: [],
        isCalculated: true,
        formula: calcFormula.trim(),
      },
    ];

    applyDatasetTransform(activeDataset.id, nextCols, nextRows, {
      action: 'Create calculated column',
      details: `${trimmedName} = ${calcFormula.trim()}`,
      affectedRecords: computedCount,
      column: trimmedName,
    });

    setCalcColName('');
    setCalcFormula('');
    setShowCalcForm(false);
    setViewMode('working');
    notify('success', 'Calculated variable added', `${trimmedName} (${computedCount} values computed)`);
  };

  const handleExport = (format: 'csv' | 'xlsx') => {
    const colNames = displayedCols.map((c) => c.name);
    const suffix = viewMode === 'original' ? '_original' : activeDataset.isModified ? '_cleaned' : '';
    const filename = `${activeDataset.name}${suffix}`;
    if (format === 'csv') {
      exportRowsToCsv(displayedRows, colNames, filename);
    } else {
      exportRowsToExcel(displayedRows, colNames, filename, activeDataset.sheetName || 'Data');
    }
    recordExport(
      `Exported ${activeDataset.name} (${format.toUpperCase()})`,
      `${displayedRows.length.toLocaleString()} rows · ${viewMode} version`,
      activeDataset.id
    );
    notify('success', `Exported ${format.toUpperCase()}`, `${filename}.${format}`);
  };

  return (
    <div className="space-y-5">
      {/* Top Dataset Selector & Metadata Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            {editingDatasetName ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      renameDataset(activeDataset.id, nameDraft);
                      setEditingDatasetName(false);
                    } else if (e.key === 'Escape') {
                      setEditingDatasetName(false);
                    }
                  }}
                  aria-label="Dataset name"
                  className="rounded-md border border-[#16A36A] bg-white dark:bg-[#0B1520] px-2.5 py-1 font-display text-lg font-bold text-[#10243A] dark:text-white focus:outline-none"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    renameDataset(activeDataset.id, nameDraft);
                    setEditingDatasetName(false);
                  }}
                  aria-label="Save name"
                  className="rounded p-1.5 text-[#16A36A] hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  <Check className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingDatasetName(false)}
                  aria-label="Cancel rename"
                  className="rounded p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white truncate">
                  {activeDataset.name}
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(activeDataset.name);
                    setEditingDatasetName(true);
                  }}
                  title="Rename dataset"
                  aria-label="Rename dataset"
                  className="rounded p-1 text-slate-400 hover:text-[#10243A] dark:hover:text-white"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{activeDataset.fileName}</span>
            <span aria-hidden="true">·</span>
            <span>{formatBytes(activeDataset.fileSize)}</span>
            {activeDataset.sheetName && (
              <>
                <span aria-hidden="true">·</span>
                <span>Sheet: {activeDataset.sheetName}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Imported {formatDate(activeDataset.importedAt, settings.dateFormat)}</span>
            <span aria-hidden="true">·</span>
            <span className={activeDataset.isModified ? 'text-[#16A36A] font-medium' : ''}>
              {activeDataset.isModified
                ? `Modified (${activeDataset.cleaningLog.length} ops)`
                : 'Original unmodified'}
            </span>
          </div>
        </div>

        {/* Dataset switcher + Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeDataset.id}
            onChange={(e) => {
              setActiveDatasetId(e.target.value);
              setViewMode('working');
              setConfirmDelete(false);
            }}
            aria-label="Select dataset"
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 text-xs font-medium text-[#172B3A] dark:text-slate-100 max-w-[200px]"
          >
            {datasets.map((ds) => (
              <option key={ds.id} value={ds.id}>
                {ds.name}
              </option>
            ))}
          </select>

          <select
            value={activeDataset.projectId ?? ''}
            onChange={(e) => assignDatasetProject(activeDataset.id, e.target.value || null)}
            aria-label="Assign project"
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 text-xs text-[#172B3A] dark:text-slate-100 max-w-[170px]"
          >
            <option value="">No project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium text-[#172B3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="flex h-9 items-center gap-1.5 rounded-md bg-[#10243A] dark:bg-[#16A36A] px-3 text-xs font-medium text-white hover:bg-[#193452] dark:hover:bg-[#128A59] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </button>
        </div>
      </div>

      {/* Summary Metrics + Original/Modified Switch */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] px-4 py-3">
        <div className="flex flex-wrap items-center gap-5 text-xs">
          <div>
            <span className="text-slate-500 dark:text-slate-400">Observations: </span>
            <span className="font-mono font-semibold text-[#10243A] dark:text-white tabular-nums">
              {displayedRows.length.toLocaleString()}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Variables: </span>
            <span className="font-mono font-semibold text-[#10243A] dark:text-white tabular-nums">
              {displayedCols.length}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Missing cells: </span>
            <span className="font-mono font-semibold text-[#10243A] dark:text-white tabular-nums">
              {viewMode === 'original'
                ? activeDataset.originalColumns.reduce((a, b) => a + b.missingCount, 0)
                : activeDataset.missingTotal}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Duplicate rows: </span>
            <span className="font-mono font-semibold text-[#10243A] dark:text-white tabular-nums">
              {activeDataset.duplicateCount}
            </span>
          </div>
        </div>

        {/* Version Segmented Control */}
        <div className="flex items-center gap-1 rounded-md bg-[#F4F6F8] dark:bg-[#0B1520] p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('working')}
            className={`rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'working'
                ? 'bg-white dark:bg-[#16273A] text-[#10243A] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-[#10243A] dark:hover:text-white'
            }`}
          >
            Working Dataset
          </button>
          <button
            type="button"
            onClick={() => setViewMode('original')}
            className={`rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'original'
                ? 'bg-white dark:bg-[#16273A] text-[#10243A] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-[#10243A] dark:hover:text-white'
            }`}
          >
            Original Imported
          </button>
        </div>
      </div>

      {/* Main Split: Data Grid + Variable Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
        <div className="xl:col-span-3 space-y-4 min-w-0">
          <DataTable
            columns={displayedCols}
            rows={displayedRows}
            initialPageSize={settings.defaultPageSize}
          />
        </div>

        {/* Variables Panel */}
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                Variables ({displayedCols.length})
              </h2>
              {viewMode === 'working' && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCalcForm((v) => !v);
                    setCalcError('');
                  }}
                  className="flex items-center gap-1 text-xs font-medium text-[#16A36A] hover:underline whitespace-nowrap"
                >
                  <Calculator className="h-3.5 w-3.5" />
                  Calculate
                </button>
              )}
            </div>

            {showCalcForm && viewMode === 'working' && (
              <form
                onSubmit={handleCreateCalculatedColumn}
                className="mb-4 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] p-3 space-y-2.5"
              >
                <div className="text-xs font-semibold text-[#10243A] dark:text-white">
                  New calculated variable
                </div>
                <input
                  type="text"
                  value={calcColName}
                  onChange={(e) => setCalcColName(e.target.value)}
                  placeholder="Column name (e.g. savings)"
                  className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 text-xs text-[#172B3A] dark:text-slate-100 focus:border-[#16A36A] focus:outline-none"
                />
                <input
                  type="text"
                  value={calcFormula}
                  onChange={(e) => setCalcFormula(e.target.value)}
                  placeholder="[monthly_income] - [monthly_expenditure]"
                  className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 font-mono text-[11px] text-[#172B3A] dark:text-slate-100 focus:border-[#16A36A] focus:outline-none"
                />
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Wrap column names in brackets. Supports +, -, *, / and parentheses.
                </div>
                {calcError && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">{calcError}</p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCalcForm(false)}
                    className="rounded px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded bg-[#16A36A] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#128A59]"
                  >
                    Add Column
                  </button>
                </div>
              </form>
            )}

            <ul className="divide-y divide-slate-100 dark:divide-[#1C2F43] max-h-[420px] overflow-y-auto pr-1">
              {displayedCols.map((col) => (
                <li key={col.name} className="py-2 first:pt-0 last:pb-0">
                  {renamingCol === col.name && viewMode === 'working' ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={colDraft}
                        onChange={(e) => setColDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleRenameColumn(col.name);
                          if (e.key === 'Escape') setRenamingCol(null);
                        }}
                        className="h-7 flex-1 rounded border border-[#16A36A] bg-white dark:bg-[#0B1520] px-2 text-xs focus:outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameColumn(col.name)}
                        aria-label="Confirm column rename"
                        className="p-1 text-[#16A36A]"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingCol(null)}
                        aria-label="Cancel column rename"
                        className="p-1 text-slate-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#10243A] dark:text-slate-100 truncate">
                          {col.name}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {col.type} · {col.missingCount} miss · {col.uniqueCount} uniq
                        </div>
                      </div>
                      {viewMode === 'working' && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingCol(col.name);
                              setColDraft(col.name);
                            }}
                            aria-label={`Rename ${col.name}`}
                            title="Rename variable"
                            className="rounded p-1 text-slate-400 hover:text-[#10243A] dark:hover:text-white"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveColumn(col.name)}
                            aria-label={`Remove ${col.name}`}
                            title="Remove column"
                            className="rounded p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {/* Delete Dataset Control */}
          <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
            {!confirmDelete ? (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setActiveRoute('cleaning')}
                  className="text-xs font-medium text-[#16A36A] hover:underline"
                >
                  Open in Data Cleaning
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
                >
                  Delete dataset
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <p className="text-rose-700 dark:text-rose-300">
                  Permanently remove &ldquo;{activeDataset.name}&rdquo; and its linked visualizations?
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded px-2.5 py-1 text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteDataset(activeDataset.id);
                      setConfirmDelete(false);
                    }}
                    className="rounded bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-700"
                  >
                    Confirm Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

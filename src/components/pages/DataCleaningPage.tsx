import React, { useMemo, useState } from 'react';
import {
  RotateCcw,
  Undo2,
  Wand2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { ColumnDataType } from '../../types';
import {
  convertColumnValues,
  evaluateFormulaForRow,
  findDuplicateRowIndices,
  isMissingValue,
  parseNumericStrict,
  toTitleCase,
  validateFormulaColumns,
} from '../../utils/dataProcessing';
import { formatDateTime } from '../../utils/formatters';
import { DataTable } from '../layout/DataTable';
import { EmptyState } from '../layout/EmptyState';

type CleaningTab =
  | 'quality'
  | 'columns'
  | 'text'
  | 'recode'
  | 'filter'
  | 'calculated';

export const DataCleaningPage: React.FC = () => {
  const {
    datasets,
    activeDataset,
    setActiveDatasetId,
    setActiveRoute,
    applyDatasetTransform,
    undoDatasetChange,
    resetDatasetToOriginal,
    loadSampleData,
    notify,
  } = useApp();

  const [tab, setTab] = useState<CleaningTab>('quality');

  // Column operations state
  const [selectedCol, setSelectedCol] = useState('');
  const [newColName, setNewColName] = useState('');
  const [targetType, setTargetType] = useState<ColumnDataType>('number');
  const [colsToDrop, setColsToDrop] = useState<string[]>([]);

  // Text standardization state
  const [textCol, setTextCol] = useState('');
  const [textMode, setTextMode] = useState<'trim' | 'upper' | 'lower' | 'title'>('trim');

  // Recode state
  const [recodeCol, setRecodeCol] = useState('');
  const [recodeFrom, setRecodeFrom] = useState('');
  const [recodeTo, setRecodeTo] = useState('');

  // Filter observations state
  const [filterCol, setFilterCol] = useState('');
  const [filterOp, setFilterOp] = useState<
    'equals' | 'not_equals' | 'contains' | 'gt' | 'lt' | 'is_missing' | 'not_missing'
  >('not_missing');
  const [filterVal, setFilterVal] = useState('');
  const [filterAction, setFilterAction] = useState<'keep' | 'drop'>('keep');

  // Calculated column state
  const [calcName, setCalcName] = useState('');
  const [calcFormula, setCalcFormula] = useState('');
  const [calcError, setCalcError] = useState('');

  const missingSummary = useMemo(() => {
    if (!activeDataset) return [];
    return activeDataset.columns.map((col) => ({
      name: col.name,
      type: col.type,
      missing: col.missingCount,
      pct:
        activeDataset.rows.length > 0
          ? (col.missingCount / activeDataset.rows.length) * 100
          : 0,
    }));
  }, [activeDataset]);

  if (!activeDataset) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Data Cleaning
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Audit missing values, remove duplicates, standardize text, recode variables, and track every affected record.
          </p>
        </div>
        <EmptyState
          icon={Wand2}
          title="No dataset selected for cleaning"
          description="Upload a spreadsheet or load the sample dataset to start applying reversible cleaning operations."
          primaryAction={{ label: 'Upload Dataset', onClick: () => setActiveRoute('import') }}
          secondaryAction={{ label: 'Load Sample Dataset', onClick: loadSampleData }}
        />
      </div>
    );
  }

  const colNames = activeDataset.columns.map((c) => c.name);
  const currentSelectedCol = colNames.includes(selectedCol) ? selectedCol : colNames[0];
  const currentTextCol = colNames.includes(textCol) ? textCol : colNames[0];
  const currentRecodeCol = colNames.includes(recodeCol) ? recodeCol : colNames[0];
  const currentFilterCol = colNames.includes(filterCol) ? filterCol : colNames[0];

  const handleRemoveDuplicates = () => {
    const dupIndices = new Set(findDuplicateRowIndices(activeDataset.rows, colNames));
    if (dupIndices.size === 0) {
      notify('info', 'No duplicates found', 'Every row in this dataset is already unique.');
      return;
    }
    const nextRows = activeDataset.rows.filter((_, idx) => !dupIndices.has(idx));
    applyDatasetTransform(activeDataset.id, activeDataset.columns, nextRows, {
      action: 'Remove duplicates',
      details: `Removed ${dupIndices.size} exact duplicate observation${dupIndices.size > 1 ? 's' : ''}`,
      affectedRecords: dupIndices.size,
    });
    notify('success', 'Duplicates removed', `${dupIndices.size} record(s) removed.`);
  };

  const handleRemoveMissingRowsForCol = (colName: string) => {
    const nextRows = activeDataset.rows.filter((r) => !isMissingValue(r[colName]));
    const removed = activeDataset.rows.length - nextRows.length;
    if (removed === 0) return;
    applyDatasetTransform(activeDataset.id, activeDataset.columns, nextRows, {
      action: 'Drop missing rows',
      details: `Dropped rows where "${colName}" was missing`,
      affectedRecords: removed,
      column: colName,
    });
    notify('success', 'Missing rows removed', `${removed} record(s) dropped for "${colName}".`);
  };

  const handleRenameColumn = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed || trimmed === currentSelectedCol) return;
    if (colNames.includes(trimmed)) {
      notify('error', 'Duplicate name', `Column "${trimmed}" already exists.`);
      return;
    }
    const nextCols = activeDataset.columns.map((c) =>
      c.name === currentSelectedCol ? { ...c, name: trimmed } : c
    );
    const nextRows = activeDataset.rows.map((r) => {
      const updated: typeof r = {};
      for (const c of activeDataset.columns) {
        const key = c.name === currentSelectedCol ? trimmed : c.name;
        updated[key] = r[c.name] ?? null;
      }
      return updated;
    });
    applyDatasetTransform(activeDataset.id, nextCols, nextRows, {
      action: 'Rename column',
      details: `${currentSelectedCol} → ${trimmed}`,
      affectedRecords: nextRows.length,
      column: trimmed,
    });
    setSelectedCol(trimmed);
    setNewColName('');
    notify('success', 'Column renamed', `${currentSelectedCol} → ${trimmed}`);
  };

  const handleChangeType = () => {
    const result = convertColumnValues(activeDataset.rows, currentSelectedCol, targetType);
    const nextCols = activeDataset.columns.map((c) =>
      c.name === currentSelectedCol ? { ...c, type: targetType, typeLocked: true } : c
    );
    applyDatasetTransform(activeDataset.id, nextCols, result.rows, {
      action: 'Change data type',
      details: `Converted "${currentSelectedCol}" to ${targetType}${
        result.failed > 0 ? ` (${result.failed} unconvertible)` : ''
      }`,
      affectedRecords: result.affected,
      column: currentSelectedCol,
    });
    notify(
      result.failed > 0 ? 'warning' : 'success',
      'Type conversion applied',
      `${result.affected} cell(s) updated${result.failed > 0 ? `, ${result.failed} could not be converted` : ''}.`
    );
  };

  const handleDropSelectedColumns = () => {
    if (colsToDrop.length === 0) return;
    if (colsToDrop.length >= activeDataset.columns.length) {
      notify('warning', 'Cannot drop all columns', 'Keep at least one column in the dataset.');
      return;
    }
    const dropSet = new Set(colsToDrop);
    const nextCols = activeDataset.columns.filter((c) => !dropSet.has(c.name));
    const nextRows = activeDataset.rows.map((r) => {
      const copy = { ...r };
      colsToDrop.forEach((cn) => delete copy[cn]);
      return copy;
    });
    applyDatasetTransform(activeDataset.id, nextCols, nextRows, {
      action: 'Remove columns',
      details: `Removed: ${colsToDrop.join(', ')}`,
      affectedRecords: nextRows.length,
    });
    notify('success', 'Columns removed', `Removed ${colsToDrop.length} column(s).`);
    setColsToDrop([]);
  };

  const handleStandardizeText = () => {
    let affected = 0;
    const nextRows = activeDataset.rows.map((r) => {
      const val = r[currentTextCol];
      if (isMissingValue(val) || typeof val !== 'string') return r;
      let nextVal = val;
      if (textMode === 'trim') nextVal = val.trim().replace(/\s+/g, ' ');
      if (textMode === 'upper') nextVal = val.toUpperCase();
      if (textMode === 'lower') nextVal = val.toLowerCase();
      if (textMode === 'title') nextVal = toTitleCase(val.trim().replace(/\s+/g, ' '));
      if (nextVal !== val) {
        affected++;
        return { ...r, [currentTextCol]: nextVal };
      }
      return r;
    });
    if (affected === 0) {
      notify('info', 'No changes required', `All values in "${currentTextCol}" already match.`);
      return;
    }
    applyDatasetTransform(activeDataset.id, activeDataset.columns, nextRows, {
      action: 'Standardize text',
      details: `Applied ${textMode} transform to "${currentTextCol}"`,
      affectedRecords: affected,
      column: currentTextCol,
    });
    notify('success', 'Text standardized', `${affected} cell(s) updated.`);
  };

  const handleRecode = (e: React.FormEvent) => {
    e.preventDefault();
    const fromVal = recodeFrom.trim();
    const toVal = recodeTo.trim();
    if (!fromVal) {
      notify('warning', 'Missing source value', 'Enter the existing value you want to recode.');
      return;
    }
    let affected = 0;
    const isFromMissing = fromVal.toLowerCase() === '(missing)';
    const nextRows = activeDataset.rows.map((r) => {
      const raw = r[currentRecodeCol];
      const matches = isFromMissing
        ? isMissingValue(raw)
        : !isMissingValue(raw) && String(raw).trim() === fromVal;
      if (matches) {
        affected++;
        return { ...r, [currentRecodeCol]: toVal === '' ? null : toVal };
      }
      return r;
    });
    if (affected === 0) {
      notify('info', 'No matching values', `No records matched "${fromVal}" in "${currentRecodeCol}".`);
      return;
    }
    applyDatasetTransform(activeDataset.id, activeDataset.columns, nextRows, {
      action: 'Recode values',
      details: `"${currentRecodeCol}": ${fromVal} → ${toVal || '(missing)'}`,
      affectedRecords: affected,
      column: currentRecodeCol,
    });
    setRecodeFrom('');
    setRecodeTo('');
    notify('success', 'Values recoded', `${affected} cell(s) updated.`);
  };

  const handleFilterObservations = (e: React.FormEvent) => {
    e.preventDefault();
    const matchesRow = (r: (typeof activeDataset.rows)[number]): boolean => {
      const val = r[currentFilterCol];
      if (filterOp === 'is_missing') return isMissingValue(val);
      if (filterOp === 'not_missing') return !isMissingValue(val);
      if (isMissingValue(val)) return false;

      if (filterOp === 'equals') {
        return String(val).trim().toLowerCase() === filterVal.trim().toLowerCase();
      }
      if (filterOp === 'not_equals') {
        return String(val).trim().toLowerCase() !== filterVal.trim().toLowerCase();
      }
      if (filterOp === 'contains') {
        return String(val).toLowerCase().includes(filterVal.trim().toLowerCase());
      }
      const numVal = parseNumericStrict(val);
      const targetNum = Number(filterVal);
      if (numVal === null || Number.isNaN(targetNum)) return false;
      if (filterOp === 'gt') return numVal > targetNum;
      if (filterOp === 'lt') return numVal < targetNum;
      return false;
    };

    const nextRows = activeDataset.rows.filter((r) =>
      filterAction === 'keep' ? matchesRow(r) : !matchesRow(r)
    );
    const affected = activeDataset.rows.length - nextRows.length;

    if (affected === 0) {
      notify('info', 'No rows affected', 'All records remained after applying this rule.');
      return;
    }
    if (nextRows.length === 0) {
      notify('warning', 'Filter blocked', 'This rule would delete every row in the dataset.');
      return;
    }
    applyDatasetTransform(activeDataset.id, activeDataset.columns, nextRows, {
      action: 'Filter observations',
      details: `${filterAction === 'keep' ? 'Kept' : 'Dropped'} rows where "${currentFilterCol}" ${filterOp} ${filterVal}`.trim(),
      affectedRecords: affected,
      column: currentFilterCol,
    });
    notify('success', 'Observations filtered', `${affected} record(s) removed.`);
  };

  const handleCreateCalculated = (e: React.FormEvent) => {
    e.preventDefault();
    setCalcError('');
    const name = calcName.trim();
    if (!name) {
      setCalcError('Please provide a column name.');
      return;
    }
    if (colNames.includes(name)) {
      setCalcError('A column with that name already exists.');
      return;
    }
    const validation = validateFormulaColumns(calcFormula, colNames);
    if (!validation.valid) {
      setCalcError(validation.error || 'Invalid formula.');
      return;
    }
    let computed = 0;
    const nextRows = activeDataset.rows.map((r) => {
      const val = evaluateFormulaForRow(calcFormula, r);
      if (val !== null) computed++;
      return { ...r, [name]: val };
    });
    const nextCols = [
      ...activeDataset.columns,
      {
        name,
        originalName: name,
        type: 'number' as const,
        missingCount: nextRows.length - computed,
        uniqueCount: 0,
        sampleValues: [],
        isCalculated: true,
        formula: calcFormula.trim(),
      },
    ];
    applyDatasetTransform(activeDataset.id, nextCols, nextRows, {
      action: 'Create calculated column',
      details: `${name} = ${calcFormula.trim()}`,
      affectedRecords: computed,
      column: name,
    });
    setCalcName('');
    setCalcFormula('');
    notify('success', 'Calculated column created', `${name} (${computed} computed values).`);
  };

  const tabs: { id: CleaningTab; label: string }[] = [
    { id: 'quality', label: 'Missing & Duplicates' },
    { id: 'columns', label: 'Columns & Types' },
    { id: 'text', label: 'Text Standardization' },
    { id: 'recode', label: 'Recode Values' },
    { id: 'filter', label: 'Filter Observations' },
    { id: 'calculated', label: 'Calculated Columns' },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Data Cleaning
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Apply reversible transformations while preserving the original imported dataset.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeDataset.id}
            onChange={(e) => setActiveDatasetId(e.target.value)}
            aria-label="Select dataset to clean"
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 text-xs font-medium text-[#172B3A] dark:text-slate-100"
          >
            {datasets.map((ds) => (
              <option key={ds.id} value={ds.id}>
                {ds.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={activeDataset.undoStack.length === 0}
            onClick={() => undoDatasetChange(activeDataset.id)}
            className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium text-[#172B3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-40 whitespace-nowrap"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo ({activeDataset.undoStack.length})
          </button>

          <button
            type="button"
            disabled={!activeDataset.isModified}
            onClick={() => resetDatasetToOriginal(activeDataset.id)}
            className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium text-[#172B3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-40 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Original
          </button>
        </div>
      </div>

      {/* Live Status Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Current records</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[#10243A] dark:text-white tabular-nums">
            {activeDataset.rows.length.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums">
            Original: {activeDataset.originalRows.length.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Missing cells</div>
          <div
            className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
              activeDataset.missingTotal > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-[#16A36A]'
            }`}
          >
            {activeDataset.missingTotal.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Duplicate rows</div>
          <div
            className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
              activeDataset.duplicateCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-[#16A36A]'
            }`}
          >
            {activeDataset.duplicateCount.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Operations applied</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[#10243A] dark:text-white tabular-nums">
            {activeDataset.cleaningLog.length}
          </div>
        </div>
      </div>

      {/* Cleaning Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-white dark:bg-[#101E2E] border border-slate-200 dark:border-[#22364C] p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === t.id
                ? 'bg-[#10243A] dark:bg-[#16A36A] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Active Tool Panel + Operation Log */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
          {tab === 'quality' && (
            <div className="space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 dark:border-[#1C2F43] pb-4">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                    Duplicate records
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeDataset.duplicateCount === 0
                      ? 'No exact duplicate records detected.'
                      : `${activeDataset.duplicateCount} exact duplicate row(s) found across all columns.`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={activeDataset.duplicateCount === 0}
                  onClick={handleRemoveDuplicates}
                  className="rounded-md bg-[#16A36A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#128A59] disabled:opacity-40 whitespace-nowrap"
                >
                  Remove Duplicates
                </button>
              </div>

              <div>
                <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-2.5">
                  Missing observations by column
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-[#22364C] text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="pb-2 pr-3 font-medium">Column</th>
                        <th className="pb-2 pr-3 font-medium">Type</th>
                        <th className="pb-2 pr-3 text-right font-medium">Missing</th>
                        <th className="pb-2 pr-3 text-right font-medium">Share</th>
                        <th className="pb-2 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                      {missingSummary.map((row) => (
                        <tr key={row.name}>
                          <td className="py-2 pr-3 font-medium text-[#10243A] dark:text-slate-100">
                            {row.name}
                          </td>
                          <td className="py-2 pr-3 font-mono text-slate-500 dark:text-slate-400">
                            {row.type}
                          </td>
                          <td
                            className={`py-2 pr-3 text-right font-mono tabular-nums ${
                              row.missing > 0
                                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                : 'text-slate-400'
                            }`}
                          >
                            {row.missing}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {row.pct.toFixed(1)}%
                          </td>
                          <td className="py-2 text-right">
                            {row.missing > 0 ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveMissingRowsForCol(row.name)}
                                className="font-medium text-[#16A36A] hover:underline whitespace-nowrap"
                              >
                                Drop rows
                              </button>
                            ) : (
                              <span className="text-slate-400">Complete</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'columns' && (
            <div className="space-y-6">
              {/* Rename & Type */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <form onSubmit={handleRenameColumn} className="space-y-3">
                  <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                    Rename column
                  </h2>
                  <select
                    value={currentSelectedCol}
                    onChange={(e) => setSelectedCol(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                  >
                    {colNames.map((cn) => (
                      <option key={cn} value={cn}>
                        {cn}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newColName}
                    onChange={(e) => setNewColName(e.target.value)}
                    placeholder="New column name"
                    className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-[#16A36A] px-4 py-2 text-xs font-medium text-white hover:bg-[#128A59]"
                  >
                    Rename Column
                  </button>
                </form>

                <div className="space-y-3">
                  <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                    Change data type
                  </h2>
                  <select
                    value={currentSelectedCol}
                    onChange={(e) => setSelectedCol(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                  >
                    {colNames.map((cn) => (
                      <option key={cn} value={cn}>
                        {cn}
                      </option>
                    ))}
                  </select>
                  <select
                    value={targetType}
                    onChange={(e) => setTargetType(e.target.value as ColumnDataType)}
                    className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                  >
                    <option value="number">Number</option>
                    <option value="string">Text (String)</option>
                    <option value="date">Date (YYYY-MM-DD)</option>
                    <option value="boolean">Boolean (true/false)</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleChangeType}
                    className="rounded-md bg-[#10243A] dark:bg-[#16A36A] px-4 py-2 text-xs font-medium text-white hover:bg-[#193452] dark:hover:bg-[#128A59]"
                  >
                    Apply Data Type
                  </button>
                </div>
              </div>

              {/* Drop selected columns */}
              <div className="border-t border-slate-100 dark:border-[#1C2F43] pt-4 space-y-3">
                <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                  Remove selected columns
                </h2>
                <div className="flex flex-wrap gap-2">
                  {colNames.map((cn) => {
                    const checked = colsToDrop.includes(cn);
                    return (
                      <label
                        key={cn}
                        className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                            : 'border-slate-200 dark:border-[#2A4159] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setColsToDrop((prev) =>
                              prev.includes(cn) ? prev.filter((x) => x !== cn) : [...prev, cn]
                            )
                          }
                          className="accent-rose-600"
                        />
                        {cn}
                      </label>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={colsToDrop.length === 0}
                  onClick={handleDropSelectedColumns}
                  className="rounded-md bg-rose-600 px-4 py-2 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-40"
                >
                  Remove {colsToDrop.length > 0 ? `${colsToDrop.length} Selected` : 'Columns'}
                </button>
              </div>
            </div>
          )}

          {tab === 'text' && (
            <div className="space-y-4 max-w-md">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                Standardize text formatting
              </h2>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Target column
                </label>
                <select
                  value={currentTextCol}
                  onChange={(e) => setTextCol(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                >
                  {colNames.map((cn) => (
                    <option key={cn} value={cn}>
                      {cn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Transformation
                </label>
                <select
                  value={textMode}
                  onChange={(e) =>
                    setTextMode(e.target.value as 'trim' | 'upper' | 'lower' | 'title')
                  }
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                >
                  <option value="trim">Trim extra spaces</option>
                  <option value="title">Title Case (e.g. Lilongwe Urban)</option>
                  <option value="upper">UPPERCASE</option>
                  <option value="lower">lowercase</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleStandardizeText}
                className="rounded-md bg-[#16A36A] px-4 py-2 text-xs font-medium text-white hover:bg-[#128A59]"
              >
                Apply Standardization
              </button>
            </div>
          )}

          {tab === 'recode' && (
            <form onSubmit={handleRecode} className="space-y-4 max-w-md">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                Basic value recoding
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Replace exact values (or type <span className="font-mono">(missing)</span> to impute blank cells).
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Target column
                </label>
                <select
                  value={currentRecodeCol}
                  onChange={(e) => setRecodeCol(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                >
                  {colNames.map((cn) => (
                    <option key={cn} value={cn}>
                      {cn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Current value
                  </label>
                  <input
                    type="text"
                    value={recodeFrom}
                    onChange={(e) => setRecodeFrom(e.target.value)}
                    placeholder="e.g. Yes or (missing)"
                    className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    New value
                  </label>
                  <input
                    type="text"
                    value={recodeTo}
                    onChange={(e) => setRecodeTo(e.target.value)}
                    placeholder="Leave blank for missing"
                    className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-md bg-[#16A36A] px-4 py-2 text-xs font-medium text-white hover:bg-[#128A59]"
              >
                Recode Values
              </button>
            </form>
          )}

          {tab === 'filter' && (
            <form onSubmit={handleFilterObservations} className="space-y-4 max-w-xl">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                Filter observations
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Action
                  </label>
                  <select
                    value={filterAction}
                    onChange={(e) => setFilterAction(e.target.value as 'keep' | 'drop')}
                    className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                  >
                    <option value="keep">Keep matching rows</option>
                    <option value="drop">Drop matching rows</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Column
                  </label>
                  <select
                    value={currentFilterCol}
                    onChange={(e) => setFilterCol(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                  >
                    {colNames.map((cn) => (
                      <option key={cn} value={cn}>
                        {cn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Condition
                  </label>
                  <select
                    value={filterOp}
                    onChange={(e) => setFilterOp(e.target.value as typeof filterOp)}
                    className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                  >
                    <option value="not_missing">Is not missing</option>
                    <option value="is_missing">Is missing</option>
                    <option value="equals">Equals</option>
                    <option value="not_equals">Does not equal</option>
                    <option value="contains">Contains text</option>
                    <option value="gt">Greater than (&gt;)</option>
                    <option value="lt">Less than (&lt;)</option>
                  </select>
                </div>
                {filterOp !== 'is_missing' && filterOp !== 'not_missing' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Comparison value
                    </label>
                    <input
                      type="text"
                      value={filterVal}
                      onChange={(e) => setFilterVal(e.target.value)}
                      placeholder="Enter value..."
                      className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm"
                    />
                  </div>
                )}
              </div>
              <button
                type="submit"
                className="rounded-md bg-[#16A36A] px-4 py-2 text-xs font-medium text-white hover:bg-[#128A59]"
              >
                Apply Filter Rule
              </button>
            </form>
          )}

          {tab === 'calculated' && (
            <form onSubmit={handleCreateCalculated} className="space-y-4 max-w-lg">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                Create calculated column
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Reference variables inside square brackets. Supports arithmetic operators +, -, *, / and parentheses.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  New column name
                </label>
                <input
                  type="text"
                  value={calcName}
                  onChange={(e) => setCalcName(e.target.value)}
                  placeholder="e.g. disposable_income"
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Formula expression
                </label>
                <input
                  type="text"
                  value={calcFormula}
                  onChange={(e) => setCalcFormula(e.target.value)}
                  placeholder="[monthly_income] - [monthly_expenditure]"
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 font-mono text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeDataset.columns
                  .filter((c) => c.type === 'number')
                  .map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() =>
                        setCalcFormula((prev) => `${prev}${prev ? ' ' : ''}[${c.name}]`)
                      }
                      className="rounded border border-slate-200 dark:border-[#2A4159] px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 hover:border-[#16A36A] hover:text-[#16A36A]"
                    >
                      [{c.name}]
                    </button>
                  ))}
              </div>
              {calcError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{calcError}</p>
              )}
              <button
                type="submit"
                className="rounded-md bg-[#16A36A] px-4 py-2 text-xs font-medium text-white hover:bg-[#128A59]"
              >
                Create Calculated Column
              </button>
            </form>
          )}
        </div>

        {/* Operation Log */}
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 flex flex-col">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-1">
            Cleaning history
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            Records affected by every operation
          </p>

          {activeDataset.cleaningLog.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No cleaning operations applied yet.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#1C2F43] overflow-y-auto max-h-[300px] pr-1">
              {activeDataset.cleaningLog.map((entry) => (
                <li key={entry.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#10243A] dark:text-slate-100">
                      {entry.action}
                    </span>
                    <span className="font-mono text-[11px] text-[#16A36A] tabular-nums whitespace-nowrap">
                      {entry.affectedRecords.toLocaleString()} affected
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 break-words">
                    {entry.details}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                    {formatDateTime(entry.timestamp)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Live Preview Grid */}
      <div>
        <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-2.5">
          Live dataset preview
        </h2>
        <DataTable
          columns={activeDataset.columns}
          rows={activeDataset.rows}
          initialPageSize={10}
          maxHeightClass="max-h-[400px]"
        />
      </div>
    </div>
  );
};

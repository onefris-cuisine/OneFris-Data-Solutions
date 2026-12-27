import React, { useMemo, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { exportRowsToCsv } from '../../services/importExport';
import {
  calculateCrossTabulation,
  calculateDescriptiveStats,
  calculateFrequencyDistribution,
} from '../../utils/statistics';
import { formatNumber, formatPercent } from '../../utils/formatters';
import { EmptyState } from '../layout/EmptyState';

type StatsTab = 'descriptive' | 'frequency' | 'crosstab';

export const StatisticsPage: React.FC = () => {
  const {
    datasets,
    activeDataset,
    setActiveDatasetId,
    setActiveRoute,
    settings,
    loadSampleData,
    recordExport,
    notify,
  } = useApp();

  const [tab, setTab] = useState<StatsTab>('descriptive');
  const [selectedNumericCols, setSelectedNumericCols] = useState<string[]>([]);
  const [freqCol, setFreqCol] = useState('');
  const [rowVar, setRowVar] = useState('');
  const [colVar, setColVar] = useState('');
  const [pctMode, setPctMode] = useState<'count' | 'row' | 'col' | 'total'>('count');

  const numericColumns = useMemo(
    () => activeDataset?.columns.filter((c) => c.type === 'number') ?? [],
    [activeDataset]
  );

  const categoricalColumns = useMemo(
    () =>
      activeDataset?.columns.filter(
        (c) => c.type === 'string' || c.type === 'boolean' || c.uniqueCount <= 25
      ) ?? [],
    [activeDataset]
  );

  const effectiveNumericSelection = useMemo(() => {
    if (!activeDataset) return [];
    const valid = selectedNumericCols.filter((c) => numericColumns.some((nc) => nc.name === c));
    return valid.length > 0 ? valid : numericColumns.map((nc) => nc.name);
  }, [activeDataset, selectedNumericCols, numericColumns]);

  const descriptiveResults = useMemo(() => {
    if (!activeDataset) return [];
    return effectiveNumericSelection
      .map((col) => calculateDescriptiveStats(activeDataset.rows, col))
      .filter((r): r is NonNullable<typeof r> => r !== null);
  }, [activeDataset, effectiveNumericSelection]);

  const activeFreqCol = useMemo(() => {
    if (!activeDataset) return '';
    if (activeDataset.columns.some((c) => c.name === freqCol)) return freqCol;
    return categoricalColumns[0]?.name ?? activeDataset.columns[0]?.name ?? '';
  }, [activeDataset, freqCol, categoricalColumns]);

  const frequencyRows = useMemo(() => {
    if (!activeDataset || !activeFreqCol) return [];
    return calculateFrequencyDistribution(activeDataset.rows, activeFreqCol, true);
  }, [activeDataset, activeFreqCol]);

  const activeRowVar = useMemo(() => {
    if (!activeDataset) return '';
    if (activeDataset.columns.some((c) => c.name === rowVar)) return rowVar;
    return categoricalColumns[0]?.name ?? activeDataset.columns[0]?.name ?? '';
  }, [activeDataset, rowVar, categoricalColumns]);

  const activeColVar = useMemo(() => {
    if (!activeDataset) return '';
    if (activeDataset.columns.some((c) => c.name === colVar)) return colVar;
    return (
      categoricalColumns[1]?.name ??
      categoricalColumns[0]?.name ??
      activeDataset.columns[1]?.name ??
      activeDataset.columns[0]?.name ??
      ''
    );
  }, [activeDataset, colVar, categoricalColumns]);

  const crossTab = useMemo(() => {
    if (!activeDataset || !activeRowVar || !activeColVar) return null;
    return calculateCrossTabulation(activeDataset.rows, activeRowVar, activeColVar);
  }, [activeDataset, activeRowVar, activeColVar]);

  if (!activeDataset) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Statistical Analysis
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Compute descriptive statistics, frequency distributions, percentages, and cross-tabulations from your data.
          </p>
        </div>
        <EmptyState
          icon={BarChart3}
          title="No dataset available for analysis"
          description="Import an Excel or CSV file, or load the sample dataset to generate verified statistical summaries."
          primaryAction={{ label: 'Upload Dataset', onClick: () => setActiveRoute('import') }}
          secondaryAction={{ label: 'Load Sample Dataset', onClick: loadSampleData }}
        />
      </div>
    );
  }

  const dp = settings.decimalPlaces;

  const toggleNumericCol = (name: string) => {
    setSelectedNumericCols((prev) => {
      const current = prev.length > 0 ? prev : numericColumns.map((n) => n.name);
      return current.includes(name) ? current.filter((c) => c !== name) : [...current, name];
    });
  };

  const handleExportDescriptiveCsv = () => {
    const cols = [
      'Variable',
      'N',
      'Missing',
      'Mean',
      'Median',
      'Mode',
      'Min',
      'Max',
      'Range',
      'Std_Dev',
      'Variance',
      'Q1',
      'Q3',
    ];
    const rows = descriptiveResults.map((r) => ({
      Variable: r.column,
      N: r.validCount,
      Missing: r.missingCount,
      Mean: Number(r.mean.toFixed(dp)),
      Median: Number(r.median.toFixed(dp)),
      Mode: r.mode,
      Min: Number(r.min.toFixed(dp)),
      Max: Number(r.max.toFixed(dp)),
      Range: Number(r.range.toFixed(dp)),
      Std_Dev: Number(r.stdDev.toFixed(dp)),
      Variance: Number(r.variance.toFixed(dp)),
      Q1: Number(r.q1.toFixed(dp)),
      Q3: Number(r.q3.toFixed(dp)),
    }));
    exportRowsToCsv(rows, cols, `${activeDataset.name}_descriptive_stats`);
    recordExport(
      `Exported descriptive stats (${activeDataset.name})`,
      `${rows.length} variables analyzed`,
      activeDataset.id
    );
    notify('success', 'Statistics exported', 'Saved descriptive summary as CSV.');
  };

  const handleExportFreqCsv = () => {
    const cols = ['Value', 'Frequency', 'Percentage', 'Cumulative_Percentage'];
    const rows = frequencyRows.map((f) => ({
      Value: f.value,
      Frequency: f.count,
      Percentage: Number(f.percentage.toFixed(2)),
      Cumulative_Percentage: Number(f.cumulativePct.toFixed(2)),
    }));
    exportRowsToCsv(rows, cols, `${activeDataset.name}_freq_${activeFreqCol}`);
    recordExport(
      `Exported frequency table (${activeFreqCol})`,
      `${rows.length} distinct categories`,
      activeDataset.id
    );
    notify('success', 'Frequency table exported', 'Saved distribution as CSV.');
  };

  const handleExportCrossTabCsv = () => {
    if (!crossTab) return;
    const cols = [`${activeRowVar} \\ ${activeColVar}`, ...crossTab.colValues, 'Total'];
    const rows = crossTab.rowValues.map((rv) => {
      const obj: Record<string, string | number> = {
        [`${activeRowVar} \\ ${activeColVar}`]: rv,
      };
      for (const cv of crossTab.colValues) {
        const count = crossTab.matrix[rv]?.[cv] ?? 0;
        if (pctMode === 'row') {
          obj[cv] = `${(((count / (crossTab.rowTotals[rv] || 1)) * 100)).toFixed(1)}%`;
        } else if (pctMode === 'col') {
          obj[cv] = `${(((count / (crossTab.colTotals[cv] || 1)) * 100)).toFixed(1)}%`;
        } else if (pctMode === 'total') {
          obj[cv] = `${(((count / (crossTab.grandTotal || 1)) * 100)).toFixed(1)}%`;
        } else {
          obj[cv] = count;
        }
      }
      obj.Total =
        pctMode === 'row'
          ? '100.0%'
          : pctMode === 'total'
            ? `${((crossTab.rowTotals[rv] / (crossTab.grandTotal || 1)) * 100).toFixed(1)}%`
            : crossTab.rowTotals[rv];
      return obj;
    });
    exportRowsToCsv(rows, cols, `${activeDataset.name}_crosstab_${activeRowVar}_x_${activeColVar}`);
    recordExport(
      `Exported cross-tab (${activeRowVar} × ${activeColVar})`,
      `${crossTab.rowValues.length} × ${crossTab.colValues.length} table`,
      activeDataset.id
    );
    notify('success', 'Cross-tabulation exported', 'Saved cross-tab as CSV.');
  };

  const selectedFreqSchema = activeDataset.columns.find((c) => c.name === activeFreqCol);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Statistical Analysis
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Exact calculations computed directly from {activeDataset.rows.length.toLocaleString()} records in{' '}
            <span className="font-medium text-[#10243A] dark:text-slate-200">{activeDataset.name}</span>.
          </p>
        </div>

        <select
          value={activeDataset.id}
          onChange={(e) => {
            setActiveDatasetId(e.target.value);
            setSelectedNumericCols([]);
          }}
          aria-label="Select dataset"
          className="h-9 self-start sm:self-auto rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 text-xs font-medium text-[#172B3A] dark:text-slate-100"
        >
          {datasets.map((ds) => (
            <option key={ds.id} value={ds.id}>
              {ds.name}
            </option>
          ))}
        </select>
      </div>

      {/* Mode Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-1 w-fit max-w-full">
        {[
          { id: 'descriptive', label: 'Descriptive Statistics' },
          { id: 'frequency', label: 'Frequency Distributions' },
          { id: 'crosstab', label: 'Cross-Tabulation' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as StatsTab)}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              tab === t.id
                ? 'bg-[#10243A] dark:bg-[#16A36A] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* DESCRIPTIVE STATISTICS */}
      {tab === 'descriptive' && (
        <div className="space-y-4">
          {numericColumns.length === 0 ? (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-5 text-sm text-amber-800 dark:text-amber-300">
              No numeric variables were detected in this dataset. Descriptive statistics (mean,
              median, standard deviation, variance) require numeric columns. You can convert a
              column type in Data Cleaning or inspect Frequency Distributions for categorical data.
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                    Numeric variables:
                  </span>
                  {numericColumns.map((col) => {
                    const active = effectiveNumericSelection.includes(col.name);
                    return (
                      <button
                        key={col.name}
                        type="button"
                        onClick={() => toggleNumericCol(col.name)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border-[#16A36A] bg-[#16A36A]/10 text-[#10243A] dark:text-[#6EE7B7]'
                            : 'border-slate-200 dark:border-[#2A4159] text-slate-500 dark:text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        {col.name}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleExportDescriptiveCsv}
                  className="flex items-center gap-1.5 self-start sm:self-auto rounded-md border border-slate-200 dark:border-[#2A4159] px-3 py-1.5 text-xs font-medium text-[#172B3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="bg-[#F4F6F8] dark:bg-[#16273A] border-b border-slate-200 dark:border-[#22364C] text-xs font-semibold text-[#10243A] dark:text-slate-100">
                      <tr>
                        <th className="px-4 py-3 whitespace-nowrap">Variable</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Valid N</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Missing</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Mean</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Median</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Mode</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Min</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Max</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Std Dev</th>
                        <th className="px-3 py-3 text-right whitespace-nowrap">Variance</th>
                        <th className="px-4 py-3 text-right whitespace-nowrap">IQR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                      {descriptiveResults.map((stat) => (
                        <tr
                          key={stat.column}
                          className="hover:bg-[#F4F6F8]/60 dark:hover:bg-white/[0.02]"
                        >
                          <td className="px-4 py-2.5 font-medium text-[#10243A] dark:text-white whitespace-nowrap">
                            {stat.column}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                            {stat.validCount.toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500">
                            {stat.missingCount}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums font-medium text-[#10243A] dark:text-white">
                            {formatNumber(stat.mean, dp)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                            {formatNumber(stat.median, dp)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {stat.mode}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                            {formatNumber(stat.min, dp)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                            {formatNumber(stat.max, dp)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                            {formatNumber(stat.stdDev, dp)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                            {formatNumber(stat.variance, dp)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                            {formatNumber(stat.iqr, dp)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sample variance and standard deviation use Bessel&apos;s correction (n &minus; 1). Non-numeric variables are validated and excluded from parametric summaries.
              </p>
            </>
          )}
        </div>
      )}

      {/* FREQUENCY DISTRIBUTION */}
      {tab === 'frequency' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Variable:
              </label>
              <select
                value={activeFreqCol}
                onChange={(e) => setFreqCol(e.target.value)}
                className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
              >
                {activeDataset.columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.type})
                  </option>
                ))}
              </select>
              {selectedFreqSchema && selectedFreqSchema.uniqueCount > 30 && (
                <span className="text-xs text-amber-600 dark:text-amber-400">
                  High cardinality ({selectedFreqSchema.uniqueCount} unique values) — showing top entries.
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleExportFreqCsv}
              className="flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] px-3 py-1.5 text-xs font-medium text-[#172B3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#F4F6F8] dark:bg-[#16273A] border-b border-slate-200 dark:border-[#22364C] text-xs font-semibold text-[#10243A] dark:text-slate-100">
                <tr>
                  <th className="px-4 py-3">Value</th>
                  <th className="px-4 py-3 text-right">Frequency</th>
                  <th className="px-4 py-3 text-right">Percentage</th>
                  <th className="px-4 py-3 text-right">Cumulative %</th>
                  <th className="px-4 py-3 w-48 hidden sm:table-cell">Distribution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                {frequencyRows.slice(0, 50).map((row) => (
                  <tr key={row.value}>
                    <td className="px-4 py-2.5 font-medium text-[#10243A] dark:text-slate-100">
                      {row.value}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                      {row.count.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                      {formatPercent(row.percentage, 1)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500">
                      {formatPercent(row.cumulativePct, 1)}
                    </td>
                    <td className="px-4 py-2.5 hidden sm:table-cell">
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#1C2F43] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#16A36A]"
                          style={{ width: `${Math.max(2, row.percentage)}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CROSS-TABULATION */}
      {tab === 'crosstab' && crossTab && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Rows:
                </label>
                <select
                  value={activeRowVar}
                  onChange={(e) => setRowVar(e.target.value)}
                  className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                >
                  {activeDataset.columns.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Columns:
                </label>
                <select
                  value={activeColVar}
                  onChange={(e) => setColVar(e.target.value)}
                  className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                >
                  {activeDataset.columns.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1 rounded-md bg-[#F4F6F8] dark:bg-[#0B1520] p-1">
                {(['count', 'row', 'col', 'total'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPctMode(mode)}
                    className={`rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                      pctMode === mode
                        ? 'bg-white dark:bg-[#16273A] text-[#10243A] dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {mode === 'count' ? 'Counts' : `${mode} %`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleExportCrossTabCsv}
                className="flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] px-3 py-1.5 text-xs font-medium text-[#172B3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#F4F6F8] dark:bg-[#16273A] border-b border-slate-200 dark:border-[#22364C] text-xs font-semibold text-[#10243A] dark:text-slate-100">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">
                    {activeRowVar} \ {activeColVar}
                  </th>
                  {crossTab.colValues.slice(0, 14).map((cv) => (
                    <th key={cv} className="px-3 py-3 text-right whitespace-nowrap">
                      {cv}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right whitespace-nowrap bg-slate-100/70 dark:bg-[#1C3047]">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                {crossTab.rowValues.slice(0, 25).map((rv) => (
                  <tr key={rv}>
                    <td className="px-4 py-2.5 font-medium text-[#10243A] dark:text-slate-100 whitespace-nowrap">
                      {rv}
                    </td>
                    {crossTab.colValues.slice(0, 14).map((cv) => {
                      const count = crossTab.matrix[rv]?.[cv] ?? 0;
                      let display = count.toLocaleString();
                      if (pctMode === 'row') {
                        const denom = crossTab.rowTotals[rv] || 1;
                        display = formatPercent((count / denom) * 100, 1);
                      } else if (pctMode === 'col') {
                        const denom = crossTab.colTotals[cv] || 1;
                        display = formatPercent((count / denom) * 100, 1);
                      } else if (pctMode === 'total') {
                        const denom = crossTab.grandTotal || 1;
                        display = formatPercent((count / denom) * 100, 1);
                      }
                      return (
                        <td
                          key={cv}
                          className="px-3 py-2.5 text-right font-mono text-xs tabular-nums"
                        >
                          {display}
                        </td>
                      );
                    })}
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums bg-slate-50/70 dark:bg-[#16273A]/60">
                      {pctMode === 'total' || pctMode === 'row'
                        ? pctMode === 'row'
                          ? '100.0%'
                          : formatPercent(
                              (crossTab.rowTotals[rv] / (crossTab.grandTotal || 1)) * 100,
                              1
                            )
                        : crossTab.rowTotals[rv].toLocaleString()}
                    </td>
                  </tr>
                ))}
                {/* Column Totals */}
                <tr className="bg-slate-50/90 dark:bg-[#16273A] font-semibold">
                  <td className="px-4 py-2.5 text-xs">Total</td>
                  {crossTab.colValues.slice(0, 14).map((cv) => (
                    <td key={cv} className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">
                      {pctMode === 'col'
                        ? '100.0%'
                        : pctMode === 'total'
                          ? formatPercent(
                              (crossTab.colTotals[cv] / (crossTab.grandTotal || 1)) * 100,
                              1
                            )
                          : crossTab.colTotals[cv].toLocaleString()}
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                    {pctMode === 'count' ? crossTab.grandTotal.toLocaleString() : '100.0%'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

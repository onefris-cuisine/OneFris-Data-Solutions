import React, { useMemo, useState } from 'react';
import { AlertTriangle, BookmarkPlus, FlaskConical, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  runDifferenceInDifferences,
  runHeterogeneityAnalysis,
  runPrePostComparison,
  runPsmAndIpw,
  runSharpRdd,
  type EstimateSummary,
} from '../../utils/impact';
import { formatDateTime, formatNumber } from '../../utils/formatters';
import { EmptyState } from '../layout/EmptyState';

type ImpactTab = 'prepost' | 'did' | 'psm' | 'rdd' | 'heterogeneity';

const EstimateCard: React.FC<{ summary: EstimateSummary; decimals: number }> = ({
  summary,
  decimals,
}) => (
  <div className="space-y-4">
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
        <div className="text-xs text-slate-500 dark:text-slate-400">Point Estimate</div>
        <div className="mt-1 font-mono text-xl font-semibold text-[#16A36A] tabular-nums">
          {summary.estimate >= 0 ? '+' : ''}
          {formatNumber(summary.estimate, decimals)}
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
          SE: {formatNumber(summary.stdError, decimals)}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
        <div className="text-xs text-slate-500 dark:text-slate-400">95% Confidence Interval</div>
        <div className="mt-1 font-mono text-sm font-semibold text-[#10243A] dark:text-white tabular-nums">
          [{formatNumber(summary.ciLower, decimals)}, {formatNumber(summary.ciUpper, decimals)}]
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
          t = {formatNumber(summary.tStat, 2)}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
        <div className="text-xs text-slate-500 dark:text-slate-400">Two-sided p-value</div>
        <div className="mt-1 font-mono text-xl font-semibold text-[#10243A] dark:text-white tabular-nums">
          {summary.pValue < 0.001 ? '< 0.001' : formatNumber(summary.pValue, 3)}
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          {summary.pValue < 0.05 ? 'Statistically sig. (α=0.05)' : 'Not sig. at α=0.05'}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
        <div className="text-xs text-slate-500 dark:text-slate-400">Sample Sizes</div>
        <div className="mt-1 font-mono text-lg font-semibold text-[#10243A] dark:text-white tabular-nums">
          {summary.nTreated} / {summary.nControl}
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">Treated / Control</div>
      </div>
    </div>

    {summary.warnings.length > 0 && (
      <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-3.5 flex gap-2.5 text-xs text-amber-900 dark:text-amber-200">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div className="space-y-1">
          {summary.warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
        </div>
      </div>
    )}

    <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-2 text-xs text-slate-600 dark:text-slate-400">
      <div className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
        {summary.method} — Identification Assumptions
      </div>
      <ul className="list-disc pl-4 space-y-1">
        {summary.assumptions.map((a, i) => (
          <li key={i}>{a}</li>
        ))}
      </ul>
      <div className="pt-2 border-t border-slate-200 dark:border-[#22364C] flex flex-wrap gap-x-6 gap-y-1 font-mono">
        {Object.entries(summary.details).map(([k, v]) => (
          <span key={k}>
            <span className="text-slate-500">{k}:</span>{' '}
            <span className="text-[#10243A] dark:text-white">
              {typeof v === 'number' ? formatNumber(v, decimals) : v}
            </span>
          </span>
        ))}
      </div>
    </div>
  </div>
);

export const ImpactEvaluationPage: React.FC = () => {
  const {
    datasets,
    activeDataset,
    setActiveDatasetId,
    setActiveRoute,
    loadSampleData,
    settings,
    modelRecords,
    saveModelRecord,
    deleteModelRecord,
    notify,
  } = useApp();

  const [tab, setTab] = useState<ImpactTab>('did');
  const [outcomeVar, setOutcomeVar] = useState('');
  const [treatmentVar, setTreatmentVar] = useState('');
  const [treatedValue, setTreatedValue] = useState('');
  const [periodVar, setPeriodVar] = useState('');
  const [postValue, setPostValue] = useState('');
  const [covariates, setCovariates] = useState<string[]>([]);
  const [runningVar, setRunningVar] = useState('');
  const [cutoff, setCutoff] = useState('0');
  const [bandwidth, setBandwidth] = useState('10');
  const [subgroupVar, setSubgroupVar] = useState('');

  const numericCols = useMemo(
    () => (activeDataset ? activeDataset.columns.filter((c) => c.type === 'number').map((c) => c.name) : []),
    [activeDataset]
  );
  const allCols = useMemo(
    () => (activeDataset ? activeDataset.columns.map((c) => c.name) : []),
    [activeDataset]
  );

  const effOutcome = numericCols.includes(outcomeVar) ? outcomeVar : numericCols[0] ?? '';
  const effTreatment = allCols.includes(treatmentVar)
    ? treatmentVar
    : allCols.find((c) => c !== effOutcome) ?? '';
  const effPeriod = allCols.includes(periodVar)
    ? periodVar
    : allCols.find((c) => c !== effOutcome && c !== effTreatment) ?? '';
  const effRunning = numericCols.includes(runningVar)
    ? runningVar
    : numericCols.find((c) => c !== effOutcome) ?? numericCols[0] ?? '';
  const effSubgroup = allCols.includes(subgroupVar)
    ? subgroupVar
    : allCols.find((c) => c !== effOutcome && c !== effTreatment) ?? '';

  const getUniqueValues = (col: string) => {
    if (!activeDataset || !col) return [];
    const set = new Set<string>();
    for (const r of activeDataset.rows) {
      const v = r[col];
      if (v !== null && v !== undefined && String(v).trim() !== '') set.add(String(v).trim());
      if (set.size >= 25) break;
    }
    return Array.from(set);
  };

  const treatVals = useMemo(() => getUniqueValues(effTreatment), [activeDataset, effTreatment]);
  const periodVals = useMemo(() => getUniqueValues(effPeriod), [activeDataset, effPeriod]);

  const effTreatedVal = treatVals.includes(treatedValue) ? treatedValue : treatVals[0] ?? '';
  const effPostVal = periodVals.includes(postValue)
    ? postValue
    : periodVals[periodVals.length - 1] ?? '';

  const effCovariates = useMemo(() => {
    const valid = covariates.filter((c) => numericCols.includes(c) && c !== effOutcome);
    if (valid.length > 0) return valid;
    return numericCols.filter((c) => c !== effOutcome).slice(0, 2);
  }, [covariates, numericCols, effOutcome]);

  const prePostResult = useMemo(() => {
    if (!activeDataset || !effOutcome || !effPeriod || !effPostVal) return null;
    return runPrePostComparison(activeDataset.rows, effOutcome, effPeriod, effPostVal);
  }, [activeDataset, effOutcome, effPeriod, effPostVal]);

  const didResult = useMemo(() => {
    if (!activeDataset || !effOutcome || !effTreatment || !effTreatedVal || !effPeriod || !effPostVal)
      return null;
    return runDifferenceInDifferences(
      activeDataset.rows,
      effOutcome,
      effTreatment,
      effTreatedVal,
      effPeriod,
      effPostVal
    );
  }, [activeDataset, effOutcome, effTreatment, effTreatedVal, effPeriod, effPostVal]);

  const psmResult = useMemo(() => {
    if (!activeDataset || !effOutcome || !effTreatment || !effTreatedVal || effCovariates.length === 0)
      return null;
    return runPsmAndIpw(activeDataset.rows, effOutcome, effTreatment, effTreatedVal, effCovariates);
  }, [activeDataset, effOutcome, effTreatment, effTreatedVal, effCovariates]);

  const rddResult = useMemo(() => {
    if (!activeDataset || !effOutcome || !effRunning) return null;
    const c = Number(cutoff);
    const b = Number(bandwidth);
    if (!Number.isFinite(c) || !Number.isFinite(b) || b <= 0) return null;
    return runSharpRdd(activeDataset.rows, effOutcome, effRunning, c, b);
  }, [activeDataset, effOutcome, effRunning, cutoff, bandwidth]);

  const hetRows = useMemo(() => {
    if (!activeDataset || !effOutcome || !effTreatment || !effTreatedVal || !effSubgroup) return [];
    return runHeterogeneityAnalysis(
      activeDataset.rows,
      effOutcome,
      effTreatment,
      effTreatedVal,
      effSubgroup
    );
  }, [activeDataset, effOutcome, effTreatment, effTreatedVal, effSubgroup]);

  const impactRecords = useMemo(() => modelRecords.filter((r) => r.kind === 'impact'), [modelRecords]);

  const toggleCov = (col: string) => {
    if (effCovariates.includes(col)) setCovariates(effCovariates.filter((c) => c !== col));
    else setCovariates([...effCovariates, col]);
  };

  const handleSaveRecord = () => {
    if (!activeDataset) return;
    const activeSummary =
      tab === 'prepost'
        ? prePostResult
        : tab === 'did'
          ? didResult
          : tab === 'psm'
            ? psmResult?.psm ?? null
            : tab === 'rdd'
              ? rddResult
              : null;

    if (!activeSummary) return;
    saveModelRecord({
      kind: 'impact',
      title: `${activeSummary.method} — ${effOutcome}`,
      method: activeSummary.method,
      datasetId: activeDataset.id,
      datasetName: activeDataset.name,
      summary: `Estimate ${formatNumber(activeSummary.estimate, 3)} (SE ${formatNumber(activeSummary.stdError, 3)}, p=${formatNumber(activeSummary.pValue, 3)}, n=${activeSummary.nTreated}/${activeSummary.nControl})`,
      parameters: {
        outcome: effOutcome,
        treatment: effTreatment,
        treatedValue: effTreatedVal,
        period: effPeriod,
        postValue: effPostVal,
      },
    });
    notify('success', 'Evaluation saved', 'Added to reproducible impact evaluation history.');
  };

  if (datasets.length === 0) {
    return (
      <EmptyState
        icon={FlaskConical}
        title="No datasets loaded for impact evaluation"
        description="Import programme evaluation data containing outcome, treatment assignment, period, or running variables."
        primaryAction={{ label: 'Upload Dataset', onClick: () => setActiveRoute('import') }}
        secondaryAction={{ label: 'Load Sample Data', onClick: () => loadSampleData() }}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#10243A] dark:text-white">
            Impact Evaluation Laboratory
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Causal inference estimators with explicit identification assumptions, balance checks, and diagnostic warnings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeDataset?.id ?? ''}
            onChange={(e) => setActiveDatasetId(e.target.value)}
            aria-label="Select dataset"
            className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#101E2E] px-3 text-sm"
          >
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.rows.length} rows)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleSaveRecord}
            disabled={tab === 'heterogeneity'}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-[#16A36A] px-3.5 text-sm font-medium text-white hover:bg-[#128A59] disabled:opacity-50"
          >
            <BookmarkPlus className="h-4 w-4" />
            Save Evaluation
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 dark:border-[#22364C] gap-1">
        {(
          [
            { id: 'prepost', label: 'Pre / Post' },
            { id: 'did', label: 'Difference-in-Differences' },
            { id: 'psm', label: 'PSM & IPW' },
            { id: 'rdd', label: 'Sharp RDD' },
            { id: 'heterogeneity', label: 'Subgroup Heterogeneity' },
          ] as { id: ImpactTab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'border-[#16A36A] text-[#10243A] dark:text-white'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#10243A] dark:hover:text-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Controls */}
        <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3.5">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            Variable Mapping
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Outcome Variable (numeric)
            </label>
            <select
              value={effOutcome}
              onChange={(e) => setOutcomeVar(e.target.value)}
              className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
            >
              {numericCols.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {(tab === 'did' || tab === 'psm' || tab === 'heterogeneity') && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Treatment Group Column
                </label>
                <select
                  value={effTreatment}
                  onChange={(e) => setTreatmentVar(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                >
                  {allCols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Value Indicating Treated (1)
                </label>
                <select
                  value={effTreatedVal}
                  onChange={(e) => setTreatedValue(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                >
                  {treatVals.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {(tab === 'prepost' || tab === 'did') && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Time / Wave Column
                </label>
                <select
                  value={effPeriod}
                  onChange={(e) => setPeriodVar(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                >
                  {allCols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Value Indicating Follow-up / Post (1)
                </label>
                <select
                  value={effPostVal}
                  onChange={(e) => setPostValue(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                >
                  {periodVals.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {tab === 'psm' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Observable Covariates (numeric)
              </label>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {numericCols
                  .filter((c) => c !== effOutcome)
                  .map((col) => (
                    <label key={col} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={effCovariates.includes(col)}
                        onChange={() => toggleCov(col)}
                        className="accent-[#16A36A] rounded"
                      />
                      <span className="truncate">{col}</span>
                    </label>
                  ))}
              </div>
            </div>
          )}

          {tab === 'rdd' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Running / Eligibility Score Variable
                </label>
                <select
                  value={effRunning}
                  onChange={(e) => setRunningVar(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                >
                  {numericCols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Cutoff Threshold
                  </label>
                  <input
                    type="number"
                    value={cutoff}
                    onChange={(e) => setCutoff(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Bandwidth (±)
                  </label>
                  <input
                    type="number"
                    value={bandwidth}
                    onChange={(e) => setBandwidth(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm font-mono"
                  />
                </div>
              </div>
            </>
          )}

          {tab === 'heterogeneity' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Subgroup Column
              </label>
              <select
                value={effSubgroup}
                onChange={(e) => setSubgroupVar(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
              >
                {allCols.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Results */}
        <div className="lg:col-span-8 space-y-5">
          {tab === 'prepost' &&
            (prePostResult ? (
              <EstimateCard summary={prePostResult} decimals={settings.decimalPlaces} />
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-8 text-center text-sm text-slate-500">
                Insufficient observations: require at least 2 baseline and 2 follow-up rows with numeric outcome values.
              </div>
            ))}

          {tab === 'did' &&
            (didResult ? (
              <EstimateCard summary={didResult} decimals={settings.decimalPlaces} />
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-8 text-center text-sm text-slate-500">
                Insufficient cell counts for 2×2 DiD: each of Treated/Control × Pre/Post needs at least 2 valid observations.
              </div>
            ))}

          {tab === 'psm' &&
            (psmResult ? (
              <div className="space-y-5">
                <EstimateCard summary={psmResult.psm} decimals={settings.decimalPlaces} />
                <EstimateCard summary={psmResult.ipw} decimals={settings.decimalPlaces} />

                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
                    Covariate Balance Diagnostics (Standardized Mean Difference)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-medium">Covariate</th>
                          <th className="px-4 py-2.5 text-right font-medium">Treated Mean</th>
                          <th className="px-4 py-2.5 text-right font-medium">Control Mean</th>
                          <th className="px-4 py-2.5 text-right font-medium">SMD Before</th>
                          <th className="px-4 py-2.5 text-right font-medium">SMD After</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#22364C] font-mono tabular-nums">
                        {psmResult.balance.map((row) => (
                          <tr key={row.covariate}>
                            <td className="px-4 py-2 font-sans text-[#10243A] dark:text-white">
                              {row.covariate}
                            </td>
                            <td className="px-4 py-2 text-right">
                              {formatNumber(row.treatedMeanBefore, settings.decimalPlaces)}
                            </td>
                            <td className="px-4 py-2 text-right">
                              {formatNumber(row.controlMeanBefore, settings.decimalPlaces)}
                            </td>
                            <td className="px-4 py-2 text-right text-slate-600 dark:text-slate-400">
                              {formatNumber(row.smdBefore, 3)}
                            </td>
                            <td
                              className={`px-4 py-2 text-right font-semibold ${
                                row.smdAfter <= 0.1
                                  ? 'text-[#16A36A]'
                                  : row.smdAfter <= 0.25
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {formatNumber(row.smdAfter, 3)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-8 text-center text-sm text-slate-500">
                Requires at least 3 treated and 3 control units with complete numeric outcome and covariate data.
              </div>
            ))}

          {tab === 'rdd' &&
            (rddResult ? (
              <EstimateCard summary={rddResult} decimals={settings.decimalPlaces} />
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-8 text-center text-sm text-slate-500">
                Requires at least 4 observations below and 4 above the cutoff inside the chosen bandwidth. Adjust cutoff or widen bandwidth.
              </div>
            ))}

          {tab === 'heterogeneity' && (
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
                Subgroup Treatment-Control Differences
              </div>
              {hetRows.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No subgroup has at least 2 treated and 2 control observations.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-medium">Subgroup</th>
                        <th className="px-4 py-2.5 text-right font-medium">n Treated</th>
                        <th className="px-4 py-2.5 text-right font-medium">n Control</th>
                        <th className="px-4 py-2.5 text-right font-medium">Difference</th>
                        <th className="px-4 py-2.5 text-right font-medium">SE</th>
                        <th className="px-4 py-2.5 text-right font-medium">p-value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#22364C] font-mono tabular-nums">
                      {hetRows.map((row) => (
                        <tr key={row.group}>
                          <td className="px-4 py-2 font-sans font-medium text-[#10243A] dark:text-white">
                            {row.group}
                          </td>
                          <td className="px-4 py-2 text-right">{row.nTreated}</td>
                          <td className="px-4 py-2 text-right">{row.nControl}</td>
                          <td className="px-4 py-2 text-right font-semibold text-[#16A36A]">
                            {row.diff >= 0 ? '+' : ''}
                            {formatNumber(row.diff, settings.decimalPlaces)}
                          </td>
                          <td className="px-4 py-2 text-right text-slate-500">
                            {formatNumber(row.se, settings.decimalPlaces)}
                          </td>
                          <td className="px-4 py-2 text-right">{formatNumber(row.pValue, 3)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Saved Evaluation History */}
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
          Saved Impact Evaluation Records ({impactRecords.length})
        </div>
        {impactRecords.length === 0 ? (
          <div className="p-5 text-sm text-slate-500 dark:text-slate-400">
            No archived evaluations yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#22364C]">
            {impactRecords.map((rec) => (
              <div key={rec.id} className="px-4 py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#10243A] dark:text-white">{rec.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {rec.datasetName} · {formatDateTime(rec.createdAt)}
                  </div>
                  <div className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-1">{rec.summary}</div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteModelRecord(rec.id)}
                  aria-label="Delete evaluation record"
                  className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

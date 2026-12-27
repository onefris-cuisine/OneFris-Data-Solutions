import React, { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BookmarkPlus, Trash2, TrendingUp } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  runClassificationModel,
  runExponentialSmoothingForecast,
  runKMeansClustering,
  runLinearTrendForecast,
  runMovingAverageForecast,
} from '../../utils/predictive';
import { runMultipleLinearRegression } from '../../utils/predictive';
import { parseNumericStrict } from '../../utils/dataProcessing';
import { formatDateTime, formatNumber, formatPercent, generateId } from '../../utils/formatters';
import { EmptyState } from '../layout/EmptyState';

type ModelTab = 'timeseries' | 'regression' | 'clustering' | 'classification';
type TsMethod = 'linear' | 'ma' | 'holt';

const CLUSTER_COLORS = ['#16A36A', '#10243A', '#2B7A9E', '#D97706', '#DC2626', '#6D28D9', '#0D9488', '#475569'];

export const PredictiveAnalyticsPage: React.FC = () => {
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
    addRecommendations,
    notify,
  } = useApp();

  const isDark = settings.theme === 'dark';
  const gridColor = isDark ? '#22364C' : '#E2E8F0';
  const axisColor = isDark ? '#94A3B8' : '#475569';

  const [tab, setTab] = useState<ModelTab>('timeseries');

  // Time Series state
  const [tsMethod, setTsMethod] = useState<TsMethod>('linear');
  const [tsLabelCol, setTsLabelCol] = useState('');
  const [tsValueCol, setTsValueCol] = useState('');
  const [horizon, setHorizon] = useState(4);
  const [maWindow, setMaWindow] = useState(3);
  const [alpha, setAlpha] = useState(0.4);
  const [beta, setBeta] = useState(0.2);
  const [customScenarioPct, setCustomScenarioPct] = useState(10);

  // Regression state
  const [regTarget, setRegTarget] = useState('');
  const [regFeatures, setRegFeatures] = useState<string[]>([]);

  // Clustering state
  const [clusterFeatures, setClusterFeatures] = useState<string[]>([]);
  const [clusterK, setClusterK] = useState(3);

  // Classification state
  const [clsTarget, setClsTarget] = useState('');
  const [clsFeatures, setClsFeatures] = useState<string[]>([]);
  const [clsMethod, setClsMethod] = useState<'decision_tree' | 'knn'>('decision_tree');

  const numericCols = useMemo(
    () => (activeDataset ? activeDataset.columns.filter((c) => c.type === 'number').map((c) => c.name) : []),
    [activeDataset]
  );

  const categoricalCols = useMemo(
    () =>
      activeDataset
        ? activeDataset.columns
            .filter((c) => c.type === 'string' || c.type === 'boolean' || c.type === 'date')
            .map((c) => c.name)
        : [],
    [activeDataset]
  );

  const effTsValue = numericCols.includes(tsValueCol) ? tsValueCol : numericCols[0] ?? '';
  const effTsLabel =
    activeDataset && activeDataset.columns.some((c) => c.name === tsLabelCol)
      ? tsLabelCol
      : activeDataset?.columns.find((c) => c.type === 'date')?.name ??
        categoricalCols[0] ??
        '';

  const effRegTarget = numericCols.includes(regTarget) ? regTarget : numericCols[0] ?? '';
  const effRegFeatures = useMemo(() => {
    const valid = regFeatures.filter((f) => numericCols.includes(f) && f !== effRegTarget);
    if (valid.length > 0) return valid;
    return numericCols.filter((c) => c !== effRegTarget).slice(0, 2);
  }, [regFeatures, numericCols, effRegTarget]);

  const effClusterFeatures = useMemo(() => {
    const valid = clusterFeatures.filter((f) => numericCols.includes(f));
    if (valid.length >= 2) return valid;
    return numericCols.slice(0, 2);
  }, [clusterFeatures, numericCols]);

  const effClsTarget = categoricalCols.includes(clsTarget) ? clsTarget : categoricalCols[0] ?? '';
  const effClsFeatures = useMemo(() => {
    const valid = clsFeatures.filter((f) => numericCols.includes(f));
    if (valid.length > 0) return valid;
    return numericCols.slice(0, 2);
  }, [clsFeatures, numericCols]);

  // Compute Time Series series & forecast
  const tsSeries = useMemo(() => {
    if (!activeDataset || !effTsValue) return [];
    const items: { label: string; value: number }[] = [];
    activeDataset.rows.forEach((row, idx) => {
      const val = parseNumericStrict(row[effTsValue] ?? null);
      if (val === null) return;
      const lbl = effTsLabel ? String(row[effTsLabel] ?? `Obs ${idx + 1}`).trim() : `Obs ${idx + 1}`;
      items.push({ label: lbl || `Obs ${idx + 1}`, value: val });
    });
    return items;
  }, [activeDataset, effTsLabel, effTsValue]);

  const tsResult = useMemo(() => {
    if (tsSeries.length < 6) return null;
    if (tsMethod === 'linear') return runLinearTrendForecast(tsSeries, horizon);
    if (tsMethod === 'ma') return runMovingAverageForecast(tsSeries, horizon, maWindow);
    return runExponentialSmoothingForecast(tsSeries, horizon, alpha, beta);
  }, [tsSeries, tsMethod, horizon, maWindow, alpha, beta]);

  const tsChartData = useMemo(() => {
    if (!tsResult) return [];
    return tsResult.points.map((pt) => ({
      ...pt,
      intervalBand:
        pt.lower95 !== null && pt.upper95 !== null ? [pt.lower95, pt.upper95] : undefined,
    }));
  }, [tsResult]);

  const regResult = useMemo(() => {
    if (!activeDataset || !effRegTarget || effRegFeatures.length === 0) return null;
    return runMultipleLinearRegression(activeDataset.rows, effRegTarget, effRegFeatures);
  }, [activeDataset, effRegTarget, effRegFeatures]);

  const clusterResult = useMemo(() => {
    if (!activeDataset || effClusterFeatures.length < 1) return null;
    return runKMeansClustering(activeDataset.rows, effClusterFeatures, clusterK);
  }, [activeDataset, effClusterFeatures, clusterK]);

  const clsResult = useMemo(() => {
    if (!activeDataset || !effClsTarget || effClsFeatures.length === 0) return null;
    return runClassificationModel(activeDataset.rows, effClsTarget, effClsFeatures, clsMethod);
  }, [activeDataset, effClsTarget, effClsFeatures, clsMethod]);

  const forecastRecords = useMemo(
    () => modelRecords.filter((r) => r.kind === 'forecast'),
    [modelRecords]
  );

  const toggleMulti = (current: string[], value: string, setter: (v: string[]) => void) => {
    if (current.includes(value)) setter(current.filter((c) => c !== value));
    else setter([...current, value]);
  };

  const handleSaveCurrentRecord = () => {
    if (!activeDataset) return;
    if (tab === 'timeseries' && tsResult) {
      saveModelRecord({
        kind: 'forecast',
        title: `${tsResult.method} — ${effTsValue}`,
        method: tsResult.method,
        datasetId: activeDataset.id,
        datasetName: activeDataset.name,
        summary: `Horizon +${tsResult.horizon} | Holdout RMSE ${formatNumber(tsResult.rmse, 2)}, MAE ${formatNumber(tsResult.mae, 2)}, R² ${formatNumber(tsResult.r2, 3)}`,
        parameters: {
          method: tsMethod,
          valueColumn: effTsValue,
          labelColumn: effTsLabel || 'row_order',
          horizon,
          trainSize: tsResult.trainSize,
          testSize: tsResult.testSize,
          equation: tsResult.equations,
        },
      });
      notify('success', 'Forecast record saved', 'Added to reproducible model history.');
    } else if (tab === 'regression' && regResult) {
      saveModelRecord({
        kind: 'forecast',
        title: `Multiple Regression — ${regResult.target}`,
        method: 'Multiple Linear Regression (Ridge 1e-8)',
        datasetId: activeDataset.id,
        datasetName: activeDataset.name,
        summary: `Holdout R² ${formatNumber(regResult.r2, 3)}, RMSE ${formatNumber(regResult.rmse, 2)} (${regResult.features.join(', ')})`,
        parameters: {
          target: regResult.target,
          features: regResult.features.join(', '),
          intercept: Number(regResult.intercept.toFixed(4)),
          trainSize: regResult.trainSize,
          testSize: regResult.testSize,
        },
      });
      notify('success', 'Regression record saved', 'Added to reproducible model history.');
    } else if (tab === 'clustering' && clusterResult) {
      saveModelRecord({
        kind: 'forecast',
        title: `K-Means Clustering (k=${clusterResult.k})`,
        method: 'K-Means (z-score standardized)',
        datasetId: activeDataset.id,
        datasetName: activeDataset.name,
        summary: `${clusterResult.k} clusters across ${clusterResult.features.join(', ')} (inertia ${formatNumber(clusterResult.inertia, 2)})`,
        parameters: {
          k: clusterResult.k,
          features: clusterResult.features.join(', '),
          inertia: Number(clusterResult.inertia.toFixed(3)),
        },
      });
      notify('success', 'Clustering record saved', 'Added to reproducible model history.');
    } else if (tab === 'classification' && clsResult) {
      saveModelRecord({
        kind: 'forecast',
        title: `${clsResult.method} — ${clsResult.target}`,
        method: clsResult.method,
        datasetId: activeDataset.id,
        datasetName: activeDataset.name,
        summary: `Holdout Accuracy ${formatPercent(clsResult.accuracy, 1)} | ${clsResult.splitRule}`,
        parameters: {
          target: clsResult.target,
          features: clsResult.features.join(', '),
          method: clsMethod,
          trainSize: clsResult.trainSize,
          testSize: clsResult.testSize,
        },
      });
      notify('success', 'Classification record saved', 'Added to reproducible model history.');
    }
  };

  if (datasets.length === 0) {
    return (
      <EmptyState
        icon={TrendingUp}
        title="No datasets available for predictive modelling"
        description="Import a spreadsheet or load the sample survey dataset to run time-series forecasting, multiple regression, clustering, and classification."
        primaryAction={{ label: 'Upload Dataset', onClick: () => setActiveRoute('import') }}
        secondaryAction={{ label: 'Load Sample Data', onClick: () => loadSampleData() }}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#10243A] dark:text-white">
            Predictive Analytics & Forecasting
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Client-side econometric forecasting, regression, clustering, and interpretable classification with chronological holdout validation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeDataset?.id ?? ''}
            onChange={(e) => setActiveDatasetId(e.target.value)}
            aria-label="Select dataset"
            className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#101E2E] px-3 text-sm text-[#172B3A] dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#16A36A]"
          >
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.rows.length} rows)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleSaveCurrentRecord}
            disabled={
              (tab === 'timeseries' && !tsResult) ||
              (tab === 'regression' && !regResult) ||
              (tab === 'clustering' && !clusterResult) ||
              (tab === 'classification' && !clsResult)
            }
            className="inline-flex h-9 items-center gap-2 rounded-md bg-[#16A36A] px-3.5 text-sm font-medium text-white hover:bg-[#128A59] disabled:opacity-50 transition-colors"
          >
            <BookmarkPlus className="h-4 w-4" />
            Save Record
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 dark:border-[#22364C] gap-1">
        {(
          [
            { id: 'timeseries', label: 'Time Series Forecast' },
            { id: 'regression', label: 'Multiple Regression' },
            { id: 'clustering', label: 'K-Means Clustering' },
            { id: 'classification', label: 'Classification' },
          ] as { id: ModelTab; label: string }[]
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

      {/* Tab 1: Time Series */}
      {tab === 'timeseries' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-4">
            <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Forecast Configuration
            </h2>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Target Numeric Series
                </label>
                <select
                  value={effTsValue}
                  onChange={(e) => setTsValueCol(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                >
                  {numericCols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Period / Label Column
                </label>
                <select
                  value={effTsLabel}
                  onChange={(e) => setTsLabelCol(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                >
                  <option value="">Row sequence order</option>
                  {activeDataset?.columns.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Model Method
                </label>
                <select
                  value={tsMethod}
                  onChange={(e) => setTsMethod(e.target.value as TsMethod)}
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                >
                  <option value="linear">Linear Trend (OLS)</option>
                  <option value="ma">Moving Average</option>
                  <option value="holt">Holt Exponential Smoothing</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Forecast Horizon (periods ahead): <span className="font-mono">{horizon}</span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={12}
                  value={horizon}
                  onChange={(e) => setHorizon(Number(e.target.value))}
                  className="w-full accent-[#16A36A]"
                />
              </div>

              {tsMethod === 'ma' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Moving Window Size: <span className="font-mono">{maWindow}</span>
                  </label>
                  <input
                    type="range"
                    min={2}
                    max={8}
                    value={maWindow}
                    onChange={(e) => setMaWindow(Number(e.target.value))}
                    className="w-full accent-[#16A36A]"
                  />
                </div>
              )}

              {tsMethod === 'holt' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Level α: <span className="font-mono">{alpha}</span>
                    </label>
                    <input
                      type="range"
                      min={0.1}
                      max={0.9}
                      step={0.1}
                      value={alpha}
                      onChange={(e) => setAlpha(Number(e.target.value))}
                      className="w-full accent-[#16A36A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Trend β: <span className="font-mono">{beta}</span>
                    </label>
                    <input
                      type="range"
                      min={0.1}
                      max={0.9}
                      step={0.1}
                      value={beta}
                      onChange={(e) => setBeta(Number(e.target.value))}
                      className="w-full accent-[#16A36A]"
                    />
                  </div>
                </div>
              )}
            </div>

            {tsResult && (
              <div className="pt-3 border-t border-slate-200 dark:border-[#22364C] space-y-2 text-xs text-slate-600 dark:text-slate-400">
                <div className="font-medium text-[#10243A] dark:text-white">Equation</div>
                <div className="font-mono bg-slate-50 dark:bg-[#16273A] p-2 rounded border border-slate-200 dark:border-[#22364C] break-all">
                  {tsResult.equations}
                </div>
                <div className="font-medium text-[#10243A] dark:text-white pt-1">Assumptions</div>
                <ul className="list-disc pl-4 space-y-1">
                  {tsResult.assumptions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
                <div className="font-medium text-[#10243A] dark:text-white pt-1">Limitations</div>
                <ul className="list-disc pl-4 space-y-1">
                  {tsResult.limitations.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="lg:col-span-8 space-y-5">
            {!tsResult ? (
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Select a numeric column with at least 6 valid observations to compute a chronological train/test forecast.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Holdout Split</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#10243A] dark:text-white tabular-nums">
                      {tsResult.trainSize} / {tsResult.testSize}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Train / Test obs</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Test MAE</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#10243A] dark:text-white tabular-nums">
                      {formatNumber(tsResult.mae, settings.decimalPlaces)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Mean abs error</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Test RMSE</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#10243A] dark:text-white tabular-nums">
                      {formatNumber(tsResult.rmse, settings.decimalPlaces)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Root mean sq error</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Test R² / MAPE</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#16A36A] tabular-nums">
                      {formatNumber(tsResult.r2, 2)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      MAPE: {tsResult.mape !== null ? formatPercent(tsResult.mape, 1) : '—'}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                      Actual vs Fitted & Forward Forecast (95% Prediction Interval)
                    </h3>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Observed series · Projected estimates clearly separated as F+1…F+{horizon}
                    </span>
                  </div>
                  <div className="h-[320px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={tsChartData} margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                        <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} interval="preserveStartEnd" />
                        <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: isDark ? '#101E2E' : '#FFFFFF',
                            borderColor: gridColor,
                            fontSize: 12,
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Area
                          type="monotone"
                          dataKey="intervalBand"
                          name="95% Prediction Interval"
                          fill="#16A36A"
                          fillOpacity={0.14}
                          stroke="none"
                        />
                        <Line
                          type="monotone"
                          dataKey="actual"
                          name="Actual (Observed)"
                          stroke={isDark ? '#E2E8F0' : '#10243A'}
                          strokeWidth={2}
                          dot={{ r: 2.5 }}
                          connectNulls={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="fitted"
                          name="Fitted / Holdout"
                          stroke="#2B7A9E"
                          strokeWidth={1.75}
                          strokeDasharray="4 3"
                          dot={false}
                          connectNulls={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="forecast"
                          name="Forecast (Projected)"
                          stroke="#16A36A"
                          strokeWidth={2.25}
                          strokeDasharray="6 3"
                          dot={{ r: 3 }}
                          connectNulls={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Forward forecast table */}
                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
                    Projected Future Periods (Estimates)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-medium">Horizon Period</th>
                          <th className="px-4 py-2.5 text-right font-medium">Point Forecast</th>
                          <th className="px-4 py-2.5 text-right font-medium">Lower 95% PI</th>
                          <th className="px-4 py-2.5 text-right font-medium">Upper 95% PI</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#22364C] font-mono tabular-nums">
                        {tsResult.points
                          .filter((p) => p.split === 'future')
                          .map((p) => (
                            <tr key={p.label} className="hover:bg-slate-50 dark:hover:bg-white/5">
                              <td className="px-4 py-2 font-sans text-[#10243A] dark:text-white">{p.label}</td>
                              <td className="px-4 py-2 text-right font-semibold text-[#16A36A]">
                                {formatNumber(p.forecast ?? NaN, settings.decimalPlaces)}
                              </td>
                              <td className="px-4 py-2 text-right text-slate-600 dark:text-slate-400">
                                {formatNumber(p.lower95 ?? NaN, settings.decimalPlaces)}
                              </td>
                              <td className="px-4 py-2 text-right text-slate-600 dark:text-slate-400">
                                {formatNumber(p.upper95 ?? NaN, settings.decimalPlaces)}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                {/* Scenario Comparison (Best / Expected / Worst / User-defined) */}
                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                        Scenario Comparison (Final Forecast Period)
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tsSeries.length < 12
                          ? `Limited historical depth (n=${tsSeries.length}). Treat scenario bands as exploratory planning estimates.`
                          : 'Sensitivity multipliers applied strictly to the model-generated expected forecast.'}
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span>Custom %</span>
                      <input
                        type="number"
                        value={customScenarioPct}
                        onChange={(e) => setCustomScenarioPct(Number(e.target.value) || 0)}
                        className="h-8 w-20 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2 font-mono"
                      />
                    </label>
                  </div>
                  {(() => {
                    const lastPt = tsResult.points.filter((p) => p.split === 'future').slice(-1)[0];
                    const baseVal = lastPt?.forecast ?? 0;
                    const scenarios = [
                      { label: 'Best-case (+15%)', val: baseVal * 1.15, tone: 'text-[#16A36A]' },
                      { label: 'Expected-case (0%)', val: baseVal, tone: 'text-[#10243A] dark:text-white' },
                      { label: 'Worst-case (-15%)', val: baseVal * 0.85, tone: 'text-rose-600 dark:text-rose-400' },
                      {
                        label: `User-defined (${customScenarioPct >= 0 ? '+' : ''}${customScenarioPct}%)`,
                        val: baseVal * (1 + customScenarioPct / 100),
                        tone: 'text-sky-700 dark:text-sky-400',
                      },
                    ];
                    return (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                          {scenarios.map((sc) => (
                            <div
                              key={sc.label}
                              className="rounded-md border border-slate-200 dark:border-[#22364C] bg-[#F4F6F8]/60 dark:bg-[#0B1520] p-3"
                            >
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">{sc.label}</div>
                              <div className={`mt-1 font-mono text-lg font-bold tabular-nums ${sc.tone}`}>
                                {formatNumber(sc.val, settings.decimalPlaces)}
                              </div>
                            </div>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (!activeDataset) return;
                            addRecommendations([
                              {
                                id: generateId('rec'),
                                sourceType: 'forecast',
                                problemOrOpportunity: `Prepare contingency plan for projected "${effTsValue}" range (${formatNumber(baseVal * 0.85, 1)} to ${formatNumber(baseVal * 1.15, 1)}).`,
                                evidence: `${tsResult.method} horizon +${horizon} expects ${formatNumber(baseVal, 2)} (Test R²=${formatNumber(tsResult.r2, 3)}, RMSE=${formatNumber(tsResult.rmse, 2)}).`,
                                sourceRef: `Predictive Forecast · ${activeDataset.name}`,
                                intervention: `Align targets and contingency budget around the expected forecast while stress-testing operations under worst-case (-15%).`,
                                expectedOutcome: `Resilient delivery across plausible ${effTsValue} trajectories.`,
                                timeframe: `Next ${horizon} period(s)`,
                                responsibleDepartment: 'Planning & Finance',
                                resourcesRequired: 'Quarterly scenario review and contingency reserve assessment.',
                                suggestedIndicator: effTsValue,
                                risksAndAssumptions: tsResult.limitations.join(' '),
                                confidenceLevel: tsSeries.length >= 12 && tsResult.r2 >= 0.5 ? 'medium' : 'low',
                                evidenceStrength: `Holdout validation on n=${tsResult.testSize} test observations`,
                                decision: 'pending',
                                decisionReason: '',
                                createdAt: new Date().toISOString(),
                              },
                            ]);
                            notify('success', 'Sent to Decision Support', 'Scenario planning item added for management review.');
                          }}
                          className="h-8 rounded border border-[#16A36A] px-3 text-xs font-medium text-[#16A36A] hover:bg-[#16A36A] hover:text-white transition-colors"
                        >
                          Send Scenario to Decision Support
                        </button>
                      </div>
                    );
                  })()}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Multiple Linear Regression */}
      {tab === 'regression' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-4">
            <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Regression Specification
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Dependent Variable (Target Y)
              </label>
              <select
                value={effRegTarget}
                onChange={(e) => setRegTarget(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
              >
                {numericCols.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Independent Predictors (X)
              </label>
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {numericCols
                  .filter((c) => c !== effRegTarget)
                  .map((col) => (
                    <label
                      key={col}
                      className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={effRegFeatures.includes(col)}
                        onChange={() => toggleMulti(effRegFeatures, col, setRegFeatures)}
                        className="accent-[#16A36A] rounded"
                      />
                      <span className="truncate">{col}</span>
                    </label>
                  ))}
              </div>
            </div>
            {regResult && (
              <div className="pt-3 border-t border-slate-200 dark:border-[#22364C] space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                <div className="font-medium text-[#10243A] dark:text-white">Notes & Limitations</div>
                {regResult.limitations.map((l, i) => (
                  <p key={i}>• {l}</p>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-8 space-y-5">
            {!regResult ? (
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Choose a numeric target and at least one numeric predictor with sufficient complete observations (n ≥ predictors + 4).
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Holdout R²</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#16A36A] tabular-nums">
                      {formatNumber(regResult.r2, 3)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Test RMSE</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#10243A] dark:text-white tabular-nums">
                      {formatNumber(regResult.rmse, settings.decimalPlaces)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Train / Test Rows</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#10243A] dark:text-white tabular-nums">
                      {regResult.trainSize} / {regResult.testSize}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
                    Estimated Coefficients
                  </div>
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-medium">Term</th>
                        <th className="px-4 py-2.5 text-right font-medium">Coefficient (β)</th>
                        <th className="px-4 py-2.5 text-right font-medium">Std. Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#22364C] font-mono tabular-nums">
                      <tr>
                        <td className="px-4 py-2 font-sans text-[#10243A] dark:text-white">(Intercept)</td>
                        <td className="px-4 py-2 text-right">{formatNumber(regResult.intercept, 4)}</td>
                        <td className="px-4 py-2 text-right text-slate-400">—</td>
                      </tr>
                      {regResult.coefficients.map((c) => (
                        <tr key={c.feature}>
                          <td className="px-4 py-2 font-sans text-[#10243A] dark:text-white">{c.feature}</td>
                          <td className="px-4 py-2 text-right font-semibold text-[#16A36A]">
                            {formatNumber(c.beta, 4)}
                          </td>
                          <td className="px-4 py-2 text-right text-slate-600 dark:text-slate-400">
                            {formatNumber(c.stdError, 4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
                  <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-3">
                    Holdout Actual vs Predicted Values
                  </h3>
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                        <XAxis type="number" dataKey="actual" name="Actual" tick={{ fill: axisColor, fontSize: 11 }} />
                        <YAxis type="number" dataKey="predicted" name="Predicted" tick={{ fill: axisColor, fontSize: 11 }} />
                        <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                        <Scatter name="Test Observations" data={regResult.predictions} fill="#16A36A" />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: K-Means Clustering */}
      {tab === 'clustering' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-4">
            <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Clustering Parameters
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Clusters (k): <span className="font-mono">{clusterK}</span>
              </label>
              <input
                type="range"
                min={2}
                max={6}
                value={clusterK}
                onChange={(e) => setClusterK(Number(e.target.value))}
                className="w-full accent-[#16A36A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Standardized Features (z-score)
              </label>
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {numericCols.map((col) => (
                  <label key={col} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={effClusterFeatures.includes(col)}
                      onChange={() => toggleMulti(effClusterFeatures, col, setClusterFeatures)}
                      className="accent-[#16A36A] rounded"
                    />
                    <span className="truncate">{col}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 space-y-5">
            {!clusterResult ? (
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Select numeric features with enough complete records to run deterministic K-Means clustering.
              </div>
            ) : (
              <>
                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                      Cluster Projection ({clusterResult.features[0]} vs {clusterResult.features[1] ?? clusterResult.features[0]})
                    </h3>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      Inertia: {formatNumber(clusterResult.inertia, 2)}
                    </span>
                  </div>
                  <div className="h-[290px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                        <XAxis type="number" dataKey="x" name={clusterResult.features[0]} tick={{ fill: axisColor, fontSize: 11 }} />
                        <YAxis type="number" dataKey="y" name={clusterResult.features[1] ?? clusterResult.features[0]} tick={{ fill: axisColor, fontSize: 11 }} />
                        <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        {Array.from({ length: clusterResult.k }, (_, cIdx) => (
                          <Scatter
                            key={cIdx}
                            name={`Cluster ${cIdx + 1} (n=${clusterResult.counts[cIdx]})`}
                            data={clusterResult.assignments.filter((a) => a.cluster === cIdx + 1)}
                            fill={CLUSTER_COLORS[cIdx % CLUSTER_COLORS.length]}
                          />
                        ))}
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
                    Cluster Centroids (Original Units)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-medium">Cluster</th>
                          <th className="px-4 py-2.5 text-right font-medium">Count</th>
                          {clusterResult.features.map((f) => (
                            <th key={f} className="px-4 py-2.5 text-right font-medium">
                              {f}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#22364C] font-mono tabular-nums">
                        {clusterResult.centroids.map((vals, cIdx) => (
                          <tr key={cIdx}>
                            <td className="px-4 py-2 font-sans font-medium text-[#10243A] dark:text-white">
                              Cluster {cIdx + 1}
                            </td>
                            <td className="px-4 py-2 text-right">{clusterResult.counts[cIdx]}</td>
                            {vals.map((v, j) => (
                              <td key={j} className="px-4 py-2 text-right">
                                {formatNumber(v, settings.decimalPlaces)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Classification */}
      {tab === 'classification' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-4">
            <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Classification Settings
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Categorical Target Class
              </label>
              <select
                value={effClsTarget}
                onChange={(e) => setClsTarget(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
              >
                {categoricalCols.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Algorithm
              </label>
              <select
                value={clsMethod}
                onChange={(e) => setClsMethod(e.target.value as 'decision_tree' | 'knn')}
                className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
              >
                <option value="decision_tree">Decision Tree (Gini Stump)</option>
                <option value="knn">K-Nearest Neighbors (k=3)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Numeric Predictors
              </label>
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {numericCols.map((col) => (
                  <label key={col} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={effClsFeatures.includes(col)}
                      onChange={() => toggleMulti(effClsFeatures, col, setClsFeatures)}
                      className="accent-[#16A36A] rounded"
                    />
                    <span className="truncate">{col}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 space-y-5">
            {!clsResult ? (
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Select a categorical target with at least 2 classes and 8 complete rows to train and validate the classifier.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Holdout Accuracy</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#16A36A] tabular-nums">
                      {formatPercent(clsResult.accuracy, 1)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Train / Test Rows</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#10243A] dark:text-white tabular-nums">
                      {clsResult.trainSize} / {clsResult.testSize}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Distinct Classes</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#10243A] dark:text-white tabular-nums">
                      {clsResult.classes.length}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-2">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Learned Decision Rule
                  </div>
                  <div className="font-mono text-sm text-[#10243A] dark:text-white bg-slate-50 dark:bg-[#16273A] p-3 rounded border border-slate-200 dark:border-[#22364C]">
                    {clsResult.splitRule}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
                    Holdout Confusion Matrix (Actual rows × Predicted columns)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-medium">Actual \ Predicted</th>
                          {clsResult.classes.map((c) => (
                            <th key={c} className="px-4 py-2.5 text-right font-medium">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#22364C] font-mono tabular-nums">
                        {clsResult.classes.map((actual) => (
                          <tr key={actual}>
                            <td className="px-4 py-2 font-sans font-medium text-[#10243A] dark:text-white">
                              {actual}
                            </td>
                            {clsResult.classes.map((pred) => {
                              const count = clsResult.confusion[actual]?.[pred] ?? 0;
                              const isDiag = actual === pred;
                              return (
                                <td
                                  key={pred}
                                  className={`px-4 py-2 text-right ${
                                    isDiag && count > 0
                                      ? 'font-semibold text-[#16A36A] bg-[#16A36A]/5'
                                      : 'text-slate-600 dark:text-slate-400'
                                  }`}
                                >
                                  {count}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Reproducible Model Records */}
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            Saved Reproducible Forecast Records ({forecastRecords.length})
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">Stored locally in IndexedDB</span>
        </div>
        {forecastRecords.length === 0 ? (
          <div className="p-5 text-sm text-slate-500 dark:text-slate-400">
            No saved records yet. Click &quot;Save Record&quot; to archive any model specification and holdout metrics.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#22364C]">
            {forecastRecords.map((rec) => (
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
                  aria-label="Delete model record"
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

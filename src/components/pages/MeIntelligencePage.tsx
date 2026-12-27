import React, { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Download,
  Edit3,
  Plus,
  Search,
  SlidersHorizontal,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  MeIndicator,
  MeIndicatorDirection,
  MePerformanceStatus,
  MeThresholds,
} from '../../types';
import { calculateMeMetrics } from '../../utils/intelligence';
import { formatDateTime, generateId } from '../../utils/formatters';

const STATUS_META: Record<MePerformanceStatus, { label: string; textClass: string; barColor: string }> = {
  target_exceeded: { label: 'Exceeded', textClass: 'text-emerald-700 dark:text-emerald-400', barColor: '#059669' },
  target_achieved: { label: 'Achieved', textClass: 'text-[#16A36A]', barColor: '#16A36A' },
  on_track: { label: 'On track', textClass: 'text-sky-700 dark:text-sky-400', barColor: '#0284C7' },
  at_risk: { label: 'At risk', textClass: 'text-amber-700 dark:text-amber-400', barColor: '#D97706' },
  behind_target: { label: 'Behind target', textClass: 'text-rose-700 dark:text-rose-400', barColor: '#DC2626' },
  insufficient_data: { label: 'Insufficient / Undefined', textClass: 'text-slate-500 dark:text-slate-400', barColor: '#94A3B8' },
};

function createEmptyIndicator(): MeIndicator {
  return {
    id: generateId('ind'),
    code: '',
    name: '',
    definition: '',
    baseline: null,
    target: null,
    actual: null,
    unit: '%',
    frequency: 'quarterly',
    reportingPeriod: 'Q1 2026',
    dataSource: '',
    department: '',
    geographicArea: '',
    disaggregation: '',
    direction: 'increase',
    verificationEvidence: '',
    comments: '',
    reportingStatus: 'draft',
    strategicObjective: '',
    datasetId: null,
    history: [],
    updatedAt: new Date().toISOString(),
  };
}

function parseNullableNum(val: string): number | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export const MeIntelligencePage: React.FC = () => {
  const {
    meIndicators,
    meThresholds,
    saveMeIndicator,
    deleteMeIndicator,
    updateMeThresholds,
    datasets,
    settings,
    notify,
  } = useApp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | MePerformanceStatus>('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [editing, setEditing] = useState<MeIndicator | null>(null);
  const [showThresholds, setShowThresholds] = useState(false);
  const [thresholdDraft, setThresholdDraft] = useState<MeThresholds>(meThresholds);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const enriched = useMemo(
    () =>
      meIndicators.map((ind) => ({
        ind,
        metrics: calculateMeMetrics(ind, meThresholds),
      })),
    [meIndicators, meThresholds]
  );

  const departments = useMemo(
    () => Array.from(new Set(meIndicators.map((i) => i.department).filter(Boolean))).sort(),
    [meIndicators]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter(({ ind, metrics }) => {
      if (statusFilter !== 'all' && metrics.status !== statusFilter) return false;
      if (deptFilter !== 'all' && ind.department !== deptFilter) return false;
      if (q) {
        const hay = `${ind.code} ${ind.name} ${ind.department} ${ind.geographicArea} ${ind.reportingPeriod}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enriched, search, statusFilter, deptFilter]);

  const kpis = useMemo(() => {
    const total = enriched.length;
    const rates = enriched
      .map((e) => e.metrics.achievementRate)
      .filter((r): r is number => r !== null && Number.isFinite(r));
    const avgAchievement = rates.length > 0 ? rates.reduce((a, b) => a + b, 0) / rates.length : null;
    const onTrackOrBetter = enriched.filter((e) =>
      ['target_exceeded', 'target_achieved', 'on_track'].includes(e.metrics.status)
    ).length;
    const needingAction = enriched.filter((e) =>
      ['at_risk', 'behind_target'].includes(e.metrics.status)
    ).length;
    return { total, avgAchievement, onTrackOrBetter, needingAction, validCount: rates.length };
  }, [enriched]);

  const deptChartData = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const { ind, metrics } of enriched) {
      if (metrics.achievementRate === null) continue;
      const key = ind.department || 'Unassigned';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(metrics.achievementRate);
    }
    return Array.from(map.entries()).map(([department, vals]) => ({
      department,
      avgRate: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)),
      count: vals.length,
    }));
  }, [enriched]);

  const geoChartData = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const { ind, metrics } of enriched) {
      if (metrics.achievementRate === null) continue;
      const key = ind.geographicArea || 'Unspecified';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(metrics.achievementRate);
    }
    return Array.from(map.entries()).map(([area, vals]) => ({
      area,
      avgRate: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)),
    }));
  }, [enriched]);

  const handleSaveIndicator = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) {
      notify('warning', 'Indicator name required', 'Provide a descriptive indicator title.');
      return;
    }
    const now = new Date().toISOString();
    const existingHistory = editing.history || [];
    const lastPt = existingHistory[existingHistory.length - 1];
    const shouldAppend =
      !lastPt ||
      lastPt.period !== editing.reportingPeriod ||
      lastPt.actual !== editing.actual ||
      lastPt.target !== editing.target;
    const nextHistory = shouldAppend
      ? [
          ...existingHistory,
          {
            period: editing.reportingPeriod,
            actual: editing.actual,
            target: editing.target,
            recordedAt: now,
          },
        ]
      : existingHistory;

    saveMeIndicator({
      ...editing,
      name: editing.name.trim(),
      code: editing.code.trim() || `IND-${meIndicators.length + 1}`,
      history: nextHistory,
      updatedAt: now,
    });
    setEditing(null);
    notify('success', 'Indicator saved', `${editing.name} updated with automatic metrics.`);
  };

  const handleExportCsv = () => {
    if (enriched.length === 0) return;
    const headers = [
      'Code',
      'Name',
      'Department',
      'Geographic Area',
      'Period',
      'Direction',
      'Baseline',
      'Target',
      'Actual',
      'Unit',
      'Achievement %',
      'Progress From Baseline',
      'Variance',
      'Remaining Gap',
      'Status',
      'Reporting Status',
    ];
    const rows = enriched.map(({ ind, metrics }) => [
      ind.code,
      ind.name,
      ind.department,
      ind.geographicArea,
      ind.reportingPeriod,
      ind.direction,
      ind.baseline ?? '',
      ind.target ?? '',
      ind.actual ?? '',
      ind.unit,
      metrics.achievementRate !== null ? metrics.achievementRate.toFixed(2) : '',
      metrics.progressFromBaseline !== null ? metrics.progressFromBaseline.toFixed(2) : '',
      metrics.variance !== null ? metrics.variance.toFixed(2) : '',
      metrics.remainingGap !== null ? metrics.remainingGap.toFixed(2) : '',
      metrics.statusLabel,
      ind.reportingStatus,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `onefris-me-indicators-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) throw new Error('CSV must include a header row and at least one indicator.');
      const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim().toLowerCase());
      const idx = (names: string[]) => headers.findIndex((h) => names.some((n) => h.includes(n)));
      const iCode = idx(['code']);
      const iName = idx(['name', 'indicator']);
      const iBase = idx(['baseline']);
      const iTgt = idx(['target']);
      const iAct = idx(['actual']);
      const iUnit = idx(['unit']);
      const iDir = idx(['direction']);
      const iDept = idx(['dept', 'department']);
      const iGeo = idx(['geo', 'area', 'district', 'region']);
      const iPer = idx(['period']);
      if (iName < 0) throw new Error('CSV requires a "Name" or "Indicator" column.');

      let imported = 0;
      for (let r = 1; r < lines.length; r++) {
        const cols = lines[r].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
        const name = cols[iName];
        if (!name) continue;
        const dirRaw = iDir >= 0 ? cols[iDir].toLowerCase() : '';
        const direction: MeIndicatorDirection = dirRaw.includes('dec') || dirRaw.includes('low') ? 'decrease' : 'increase';
        saveMeIndicator({
          ...createEmptyIndicator(),
          code: iCode >= 0 && cols[iCode] ? cols[iCode] : `IND-${meIndicators.length + imported + 1}`,
          name,
          baseline: iBase >= 0 ? parseNullableNum(cols[iBase]) : null,
          target: iTgt >= 0 ? parseNullableNum(cols[iTgt]) : null,
          actual: iAct >= 0 ? parseNullableNum(cols[iAct]) : null,
          unit: iUnit >= 0 && cols[iUnit] ? cols[iUnit] : '%',
          direction,
          department: iDept >= 0 ? cols[iDept] : '',
          geographicArea: iGeo >= 0 ? cols[iGeo] : '',
          reportingPeriod: iPer >= 0 && cols[iPer] ? cols[iPer] : 'Current',
          reportingStatus: 'submitted',
        });
        imported++;
      }
      notify('success', 'Indicators imported', `Loaded ${imported} indicators from ${file.name}.`);
    } catch (err) {
      notify('error', 'Import failed', err instanceof Error ? err.message : 'Unable to parse CSV.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            M&amp;E Performance Intelligence Centre
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track indicators with safe baseline-to-target formulas, configurable classification thresholds, and departmental breakdowns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setThresholdDraft(meThresholds);
              setShowThresholds(true);
            }}
            className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium text-[#10243A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Thresholds
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void handleImportCsv(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium text-[#10243A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <Upload className="h-3.5 w-3.5" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={enriched.length === 0}
            className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium text-[#10243A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setEditing(createEmptyIndicator())}
            className="flex h-9 items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 text-xs font-medium text-white hover:bg-[#128A59]"
          >
            <Plus className="h-4 w-4" />
            Add Indicator
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total indicators</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#10243A] dark:text-white tabular-nums">
            {kpis.total}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {kpis.validCount} computable
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Average achievement</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#10243A] dark:text-white tabular-nums">
            {kpis.avgAchievement !== null ? `${kpis.avgAchievement.toFixed(1)}%` : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Baseline-to-target scale
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">On track or achieved</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#16A36A] tabular-nums">
            {kpis.onTrackOrBetter}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            ≥ {meThresholds.onTrackMin}% threshold
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">At risk / behind</div>
          <div className="mt-1 font-mono text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
            {kpis.needingAction}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            &lt; {meThresholds.onTrackMin}% achievement
          </div>
        </div>
      </div>

      {/* Charts */}
      {(deptChartData.length > 0 || geoChartData.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {deptChartData.length > 0 && (
            <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-3">
                Average achievement by department (%)
              </h2>
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={deptChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={(settings.theme === 'dark') ? '#22364C' : '#E2E8F0'} />
                    <XAxis dataKey="department" tick={{ fontSize: 11, fill: (settings.theme === 'dark') ? '#94A3B8' : '#475569' }} />
                    <YAxis tick={{ fontSize: 11, fill: (settings.theme === 'dark') ? '#94A3B8' : '#475569' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: (settings.theme === 'dark') ? '#0B1520' : '#FFFFFF',
                        borderColor: (settings.theme === 'dark') ? '#2A4159' : '#E2E8F0',
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="avgRate" name="Avg Achievement %" fill="#16A36A" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}
          {geoChartData.length > 0 && (
            <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-3">
                Average achievement by geographic area (%)
              </h2>
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={geoChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={(settings.theme === 'dark') ? '#22364C' : '#E2E8F0'} />
                    <XAxis dataKey="area" tick={{ fontSize: 11, fill: (settings.theme === 'dark') ? '#94A3B8' : '#475569' }} />
                    <YAxis tick={{ fontSize: 11, fill: (settings.theme === 'dark') ? '#94A3B8' : '#475569' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: (settings.theme === 'dark') ? '#0B1520' : '#FFFFFF',
                        borderColor: (settings.theme === 'dark') ? '#2A4159' : '#E2E8F0',
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="avgRate" name="Avg Achievement %" fill="#10243A" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Filter bar + Indicator table */}
      <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-[#22364C] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, indicator, department, area..."
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] pl-9 pr-3 text-xs text-[#172B3A] dark:text-slate-100"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 text-xs text-[#172B3A] dark:text-slate-100"
            >
              <option value="all">All departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | MePerformanceStatus)}
              className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 text-xs text-[#172B3A] dark:text-slate-100"
            >
              <option value="all">All statuses</option>
              {(Object.keys(STATUS_META) as MePerformanceStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Target className="h-7 w-7 mx-auto text-slate-400" />
            <div className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              {meIndicators.length === 0 ? 'No M&E indicators recorded yet' : 'No matching indicators'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Add indicators manually or import a CSV matrix with columns{' '}
              <span className="font-mono">Code, Name, Baseline, Target, Actual, Unit, Direction, Department, Area, Period</span>.
            </p>
            {meIndicators.length === 0 && (
              <button
                type="button"
                onClick={() => setEditing(createEmptyIndicator())}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#128A59]"
              >
                <Plus className="h-3.5 w-3.5" />
                Create first indicator
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#22364C] bg-[#F4F6F8]/70 dark:bg-[#0B1520] text-left text-slate-600 dark:text-slate-400">
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Code / Indicator</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Dept / Area</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Baseline → Target</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Actual</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Achievement</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Variance / Gap</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Status</th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(({ ind, metrics }) => {
                  const meta = STATUS_META[metrics.status];
                  const barPct =
                    metrics.achievementRate !== null
                      ? Math.max(0, Math.min(100, metrics.achievementRate))
                      : 0;
                  return (
                    <tr
                      key={ind.id}
                      className="border-b last:border-b-0 border-slate-100 dark:border-[#1C2F43] hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                    >
                      <td className="px-4 py-3 min-w-[220px]">
                        <div className="font-semibold text-[#10243A] dark:text-white">
                          <span className="font-mono text-[11px] text-slate-500 mr-1.5">
                            {ind.code}
                          </span>
                          {ind.name}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {ind.reportingPeriod} · {ind.direction === 'increase' ? 'Higher is better' : 'Lower is better'} · {ind.reportingStatus}
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        <div>{ind.department || '—'}</div>
                        <div className="text-[11px] text-slate-400">{ind.geographicArea || '—'}</div>
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {ind.baseline ?? '—'} → {ind.target ?? '—'} {ind.unit}
                      </td>
                      <td className="px-3 py-3 font-mono font-semibold tabular-nums whitespace-nowrap text-[#10243A] dark:text-white">
                        {ind.actual ?? '—'} {ind.actual !== null ? ind.unit : ''}
                      </td>
                      <td className="px-3 py-3 min-w-[140px]">
                        <div className="font-mono font-semibold tabular-nums text-[#10243A] dark:text-white">
                          {metrics.achievementRate !== null
                            ? `${metrics.achievementRate.toFixed(1)}%`
                            : 'N/A'}
                        </div>
                        <div className="mt-1 h-1.5 w-full rounded bg-slate-100 dark:bg-[#1C2F43] overflow-hidden">
                          <div
                            className="h-full transition-all"
                            style={{ width: `${barPct}%`, backgroundColor: meta.barColor }}
                          />
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400 truncate" title={metrics.formulaNote}>
                          {metrics.status === 'insufficient_data' ? metrics.statusLabel : ind.direction === 'increase' ? '(A−B)/(T−B)' : '(B−A)/(B−T)'}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                        <div>var: {metrics.variance !== null ? metrics.variance.toFixed(2) : '—'}</div>
                        <div className="text-[11px] text-slate-400">
                          gap: {metrics.remainingGap !== null ? metrics.remainingGap.toFixed(2) : '—'}
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={`font-semibold ${meta.textClass}`}>
                          {metrics.statusLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditing(ind)}
                          aria-label={`Edit ${ind.name}`}
                          className="p-1.5 text-slate-500 hover:text-[#10243A] dark:hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteMeIndicator(ind.id)}
                          aria-label={`Delete ${ind.name}`}
                          className="p-1.5 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Indicator Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveIndicator}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-lg border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#22364C] pb-3">
              <h2 className="font-display text-lg font-bold text-[#10243A] dark:text-white">
                {meIndicators.some((i) => i.id === editing.id) ? 'Edit Indicator' : 'New M&E Indicator'}
              </h2>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Code</span>
                <input
                  value={editing.code}
                  onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                  placeholder="e.g. IND-01"
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium text-slate-700 dark:text-slate-300">Indicator name *</span>
                <input
                  required
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="e.g. Clean water coverage rate"
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                />
              </label>
              <label className="space-y-1 sm:col-span-3">
                <span className="font-medium text-slate-700 dark:text-slate-300">Definition</span>
                <textarea
                  rows={2}
                  value={editing.definition}
                  onChange={(e) => setEditing({ ...editing, definition: e.target.value })}
                  className="w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Baseline</span>
                <input
                  type="number"
                  step="any"
                  value={editing.baseline ?? ''}
                  onChange={(e) => setEditing({ ...editing, baseline: parseNullableNum(e.target.value) })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Target</span>
                <input
                  type="number"
                  step="any"
                  value={editing.target ?? ''}
                  onChange={(e) => setEditing({ ...editing, target: parseNullableNum(e.target.value) })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Actual</span>
                <input
                  type="number"
                  step="any"
                  value={editing.actual ?? ''}
                  onChange={(e) => setEditing({ ...editing, actual: parseNullableNum(e.target.value) })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Unit</span>
                <input
                  value={editing.unit}
                  onChange={(e) => setEditing({ ...editing, unit: e.target.value })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Direction</span>
                <select
                  value={editing.direction}
                  onChange={(e) => setEditing({ ...editing, direction: e.target.value as MeIndicatorDirection })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                >
                  <option value="increase">Increase (higher is better)</option>
                  <option value="decrease">Decrease (lower is better)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Frequency</span>
                <select
                  value={editing.frequency}
                  onChange={(e) => setEditing({ ...editing, frequency: e.target.value as MeIndicator['frequency'] })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                >
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="semi_annual">Semi-annual</option>
                  <option value="annual">Annual</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Reporting period</span>
                <input
                  value={editing.reportingPeriod}
                  onChange={(e) => setEditing({ ...editing, reportingPeriod: e.target.value })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Department</span>
                <input
                  value={editing.department}
                  onChange={(e) => setEditing({ ...editing, department: e.target.value })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Geographic area</span>
                <input
                  value={editing.geographicArea}
                  onChange={(e) => setEditing({ ...editing, geographicArea: e.target.value })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Data source</span>
                <input
                  value={editing.dataSource}
                  onChange={(e) => setEditing({ ...editing, dataSource: e.target.value })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Reporting status</span>
                <select
                  value={editing.reportingStatus}
                  onChange={(e) => setEditing({ ...editing, reportingStatus: e.target.value as MeIndicator['reportingStatus'] })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                >
                  <option value="draft">Draft</option>
                  <option value="submitted">Submitted</option>
                  <option value="verified">Verified</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Linked dataset</span>
                <select
                  value={editing.datasetId ?? ''}
                  onChange={(e) => setEditing({ ...editing, datasetId: e.target.value || null })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                >
                  <option value="">None</option>
                  {datasets.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 sm:col-span-3">
                <span className="font-medium text-slate-700 dark:text-slate-300">Disaggregation / Verification evidence</span>
                <input
                  value={editing.verificationEvidence}
                  onChange={(e) => setEditing({ ...editing, verificationEvidence: e.target.value })}
                  placeholder="Field verification report, MoV link, disaggregation note..."
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
                />
              </label>
              <label className="space-y-1 sm:col-span-3">
                <span className="font-medium text-slate-700 dark:text-slate-300">Comments</span>
                <textarea
                  rows={2}
                  value={editing.comments}
                  onChange={(e) => setEditing({ ...editing, comments: e.target.value })}
                  className="w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 py-2"
                />
              </label>
            </div>

            {editing.history && editing.history.length > 0 && (
              <div className="border-t border-slate-100 dark:border-[#1C2F43] pt-3 text-[11px] text-slate-500">
                Historical snapshots: {editing.history.slice(-4).map((h) => `${h.period}=${h.actual ?? '—'}`).join(' · ')} · Updated {formatDateTime(editing.updatedAt)}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] px-4 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-md bg-[#16A36A] px-4 text-xs font-medium text-white hover:bg-[#128A59]"
              >
                Save Indicator
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Thresholds Modal */}
      {showThresholds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#10243A] dark:text-white">
                Performance Classification Thresholds (%)
              </h2>
              <button type="button" onClick={() => setShowThresholds(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span>Exceeded (≥)</span>
                <input
                  type="number"
                  value={thresholdDraft.exceededMin}
                  onChange={(e) => setThresholdDraft({ ...thresholdDraft, exceededMin: Number(e.target.value) })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span>Achieved (≥)</span>
                <input
                  type="number"
                  value={thresholdDraft.achievedMin}
                  onChange={(e) => setThresholdDraft({ ...thresholdDraft, achievedMin: Number(e.target.value) })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span>On track (≥)</span>
                <input
                  type="number"
                  value={thresholdDraft.onTrackMin}
                  onChange={(e) => setThresholdDraft({ ...thresholdDraft, onTrackMin: Number(e.target.value) })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span>At risk (≥)</span>
                <input
                  type="number"
                  value={thresholdDraft.atRiskMin}
                  onChange={(e) => setThresholdDraft({ ...thresholdDraft, atRiskMin: Number(e.target.value) })}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 font-mono"
                />
              </label>
            </div>
            <p className="text-[11px] text-slate-500">
              Scores below the &ldquo;At risk&rdquo; minimum are classified as Behind target.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowThresholds(false)}
                className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] px-3 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  updateMeThresholds(thresholdDraft);
                  setShowThresholds(false);
                  notify('success', 'Thresholds updated', 'All indicators reclassified immediately.');
                }}
                className="h-9 rounded-md bg-[#16A36A] px-4 text-xs font-medium text-white"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

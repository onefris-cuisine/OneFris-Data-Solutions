import React, { useMemo, useState } from 'react';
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
  AlertTriangle,
  ArrowRight,
  Compass,
  Lightbulb,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { calculateMeMetrics } from '../../utils/intelligence';
import { getNumericValues } from '../../utils/statistics';

export const ManagementDashboardPage: React.FC = () => {
  const {
    datasets,
    meIndicators,
    meThresholds,
    riskAlerts,
    recommendations,
    savedInsights,
    settings,
    setActiveRoute,
  } = useApp();

  const isDark = settings.theme === 'dark';
  const [deptFilter, setDeptFilter] = useState('all');
  const [areaFilter, setAreaFilter] = useState('all');

  const departments = useMemo(
    () => Array.from(new Set(meIndicators.map((i) => i.department).filter(Boolean))).sort(),
    [meIndicators]
  );
  const areas = useMemo(
    () => Array.from(new Set(meIndicators.map((i) => i.geographicArea).filter(Boolean))).sort(),
    [meIndicators]
  );

  const filteredIndicators = useMemo(
    () =>
      meIndicators.filter((i) => {
        if (deptFilter !== 'all' && i.department !== deptFilter) return false;
        if (areaFilter !== 'all' && i.geographicArea !== areaFilter) return false;
        return true;
      }),
    [meIndicators, deptFilter, areaFilter]
  );

  const meStats = useMemo(() => {
    const calculated = filteredIndicators.map((ind) => ({
      ind,
      m: calculateMeMetrics(ind, meThresholds),
    }));
    const valid = calculated.filter((x) => x.m.achievementRate !== null);
    const avg =
      valid.length > 0
        ? valid.reduce((s, x) => s + (x.m.achievementRate ?? 0), 0) / valid.length
        : null;
    const onTrack = calculated.filter((x) =>
      ['target_exceeded', 'target_achieved', 'on_track'].includes(x.m.status)
    ).length;
    const offTrack = calculated.filter((x) =>
      ['at_risk', 'behind_target'].includes(x.m.status)
    ).length;
    return { calculated, avg, onTrack, offTrack };
  }, [filteredIndicators, meThresholds]);

  // Extract genuine budget/expenditure/revenue aggregates if present in datasets
  const financialTotals = useMemo(() => {
    let budgetSum = 0;
    let actualSum = 0;
    let revenueSum = 0;
    let hasBudget = false;
    let hasRevenue = false;
    for (const ds of datasets) {
      const bCol = ds.columns.find((c) => c.type === 'number' && /budget|alloc|planned/i.test(c.name));
      const sCol = ds.columns.find((c) => c.type === 'number' && /actual|spent|expend/i.test(c.name));
      const rCol = ds.columns.find((c) => c.type === 'number' && /revenue|collection|sales/i.test(c.name));
      if (bCol && sCol) {
        hasBudget = true;
        budgetSum += getNumericValues(ds.rows, bCol.name).reduce((a, b) => a + b, 0);
        actualSum += getNumericValues(ds.rows, sCol.name).reduce((a, b) => a + b, 0);
      }
      if (rCol) {
        hasRevenue = true;
        revenueSum += getNumericValues(ds.rows, rCol.name).reduce((a, b) => a + b, 0);
      }
    }
    return {
      hasBudget,
      budgetSum,
      actualSum,
      utilization: hasBudget && budgetSum > 0 ? (actualSum / budgetSum) * 100 : null,
      hasRevenue,
      revenueSum,
    };
  }, [datasets]);

  const deptBreakdown = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const { ind, m } of meStats.calculated) {
      if (m.achievementRate === null) continue;
      const k = ind.department || 'Unassigned';
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(m.achievementRate);
    }
    return Array.from(map.entries()).map(([department, vals]) => ({
      department,
      achievement: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)),
    }));
  }, [meStats]);

  const openRisks = useMemo(
    () => riskAlerts.filter((a) => a.status !== 'resolved').slice(0, 6),
    [riskAlerts]
  );
  const pendingDecisions = useMemo(
    () => recommendations.filter((r) => r.decision === 'pending').slice(0, 6),
    [recommendations]
  );
  const pinnedInsights = useMemo(
    () => savedInsights.filter((i) => i.pinnedToDashboard).slice(0, 6),
    [savedInsights]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Management Intelligence Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Executive synthesis of live M&amp;E attainment, financial signals, emerging risks, and pending management decisions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5"
          >
            <option value="all">All departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            aria-label="Filter by geographic area"
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5"
          >
            <option value="all">All geographic areas</option>
            {areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Executive KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setActiveRoute('me-intelligence')}
          className="text-left rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 hover:border-[#16A36A] transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>M&amp;E avg achievement</span>
            <Target className="h-4 w-4 text-[#16A36A]" />
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#10243A] dark:text-white tabular-nums">
            {meStats.avg !== null ? `${meStats.avg.toFixed(1)}%` : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {meStats.onTrack} on track · {meStats.offTrack} needing action
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveRoute('financial')}
          className="text-left rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 hover:border-[#16A36A] transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Budget utilization / Revenue</span>
            <TrendingUp className="h-4 w-4 text-[#16A36A]" />
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#10243A] dark:text-white tabular-nums">
            {financialTotals.utilization !== null
              ? `${financialTotals.utilization.toFixed(1)}%`
              : financialTotals.hasRevenue
                ? financialTotals.revenueSum.toLocaleString(undefined, { maximumFractionDigits: 0 })
                : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {financialTotals.hasBudget
              ? `${financialTotals.actualSum.toLocaleString()} / ${financialTotals.budgetSum.toLocaleString()}`
              : financialTotals.hasRevenue
                ? 'Aggregated revenue column'
                : 'No budget/revenue columns detected'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveRoute('alerts')}
          className="text-left rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 hover:border-rose-500 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Open risks &amp; warnings</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
            {openRisks.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {riskAlerts.filter((a) => a.severity === 'critical' || a.severity === 'high').length} critical/high
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveRoute('decision-support')}
          className="text-left rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 hover:border-[#16A36A] transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Pending decisions</span>
            <Compass className="h-4 w-4 text-[#10243A] dark:text-slate-300" />
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#10243A] dark:text-white tabular-nums">
            {pendingDecisions.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {recommendations.filter((r) => r.decision === 'accepted').length} accepted total
          </div>
        </button>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Departmental attainment */}
        <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Departmental M&amp;E attainment (%)
            </h2>
            <button
              type="button"
              onClick={() => setActiveRoute('me-intelligence')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#16A36A] hover:underline"
            >
              Drill down <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {deptBreakdown.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-slate-500">
              Add M&amp;E indicators with baseline, target, and actual values to visualize departmental performance.
            </div>
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#22364C' : '#E2E8F0'} />
                  <XAxis dataKey="department" tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0B1520' : '#FFFFFF',
                      borderColor: isDark ? '#2A4159' : '#E2E8F0',
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="achievement" name="Avg Attainment %" fill="#16A36A" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Emerging Risks */}
        <section className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Emerging Risks
            </h2>
            <button
              type="button"
              onClick={() => setActiveRoute('alerts')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#16A36A] hover:underline"
            >
              View all <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {openRisks.length === 0 ? (
            <p className="text-xs text-slate-500">
              No unresolved risks. Run an Early Warning Scan in Alerts &amp; Notices.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
              {openRisks.map((r) => (
                <div key={r.id} className="py-2 text-xs">
                  <div className="font-medium text-[#10243A] dark:text-white">{r.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {r.severity.toUpperCase()} · {r.evidenceState === 'verified_problem' ? 'Verified' : 'Anomaly'} · {r.assignedTo}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Pending Management Decisions */}
        <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Pending Management Decisions
            </h2>
            <button
              type="button"
              onClick={() => setActiveRoute('decision-support')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#16A36A] hover:underline"
            >
              Review <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {pendingDecisions.length === 0 ? (
            <p className="text-xs text-slate-500">
              All strategic recommendations have been reviewed or none have been generated yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
              {pendingDecisions.map((rec) => (
                <div key={rec.id} className="py-2.5 text-xs space-y-0.5">
                  <div className="font-medium text-[#10243A] dark:text-white">
                    {rec.problemOrOpportunity}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {rec.responsibleDepartment} · {rec.timeframe} · Confidence: {rec.confidenceLevel}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Pinned Automated Insights */}
        <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 font-display text-sm font-semibold text-[#10243A] dark:text-white">
              <Lightbulb className="h-4 w-4 text-[#16A36A]" />
              Pinned Insights
            </h2>
            <button
              type="button"
              onClick={() => setActiveRoute('ai-analyst')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#16A36A] hover:underline"
            >
              Auto Discovery <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          {pinnedInsights.length === 0 ? (
            <p className="text-xs text-slate-500">
              Pin findings from AI Data Analyst → Auto Discovery to surface them here for executives.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
              {pinnedInsights.map((ins) => (
                <div key={ins.id} className="py-2.5 text-xs space-y-0.5">
                  <div className="font-medium text-[#10243A] dark:text-white">{ins.finding}</div>
                  <div className="font-mono text-[11px] text-slate-500">{ins.evidence}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

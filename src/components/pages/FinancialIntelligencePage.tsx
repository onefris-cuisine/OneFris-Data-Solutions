import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, Landmark } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import type { CurrencyCode } from '../../types';
import { parseNumericStrict } from '../../utils/dataProcessing';
import { runLinearTrendForecast } from '../../utils/predictive';
import { exportRowsToCsv } from '../../services/importExport';
import { formatNumber } from '../../utils/formatters';
import { EmptyState } from '../layout/EmptyState';

const CURRENCIES: CurrencyCode[] = ['MWK', 'USD', 'EUR', 'GBP', 'ZAR', 'KES', 'TZS'];
const PALETTE = ['#16A36A', '#10243A', '#2B7A9E', '#D97706', '#64748B', '#0D9488'];

export const FinancialIntelligencePage: React.FC = () => {
  const {
    datasets,
    activeDataset,
    setActiveDatasetId,
    setActiveRoute,
    settings,
    updateSettings,
    recordExport,
    loadSampleData,
    notify,
  } = useApp();

  const [categoryCol, setCategoryCol] = useState('');
  const [budgetCol, setBudgetCol] = useState('');
  const [actualCol, setActualCol] = useState('');
  const [revenueCol, setRevenueCol] = useState('');
  const [periodCol, setPeriodCol] = useState('');

  const currency = settings.currency ?? 'MWK';
  const fyStart = settings.financialYearStartMonth ?? 4;
  const isDark = settings.theme === 'dark';

  const fmtMoney = (v: number) => `${currency} ${formatNumber(v, 0)}`;

  const auto = useMemo(() => {
    if (!activeDataset) return { cat: '', bud: '', act: '', rev: '', per: '' };
    const cols = activeDataset.columns;
    const find = (terms: string[], numOnly = true) =>
      cols.find(
        (c) =>
          (!numOnly || c.type === 'number') &&
          terms.some((t) => c.name.toLowerCase().includes(t))
      )?.name ?? '';

    return {
      cat:
        find(['category', 'department', 'district', 'project', 'source'], false) ||
        cols.find((c) => c.type === 'string' && c.uniqueCount <= 20)?.name ||
        '',
      bud: find(['budget', 'approved', 'target', 'allocation', 'income']) || cols.find((c) => c.type === 'number')?.name || '',
      act: find(['actual', 'spent', 'expenditure', 'expense']) || cols.filter((c) => c.type === 'number')[1]?.name || '',
      rev: find(['revenue', 'collection', 'income']) || '',
      per: find(['date', 'month', 'quarter', 'period', 'year'], false) || '',
    };
  }, [activeDataset]);

  const cCol = categoryCol || auto.cat;
  const bCol = budgetCol || auto.bud;
  const aCol = actualCol || auto.act;
  const rCol = revenueCol || auto.rev;
  const pCol = periodCol || auto.per;

  const summary = useMemo(() => {
    if (!activeDataset) return null;
    let totalBudget = 0;
    let totalActual = 0;
    let totalRevenue = 0;
    const byCat = new Map<string, { name: string; budget: number; actual: number; variance: number; utilization: number }>();

    for (const row of activeDataset.rows) {
      const b = bCol ? parseNumericStrict(row[bCol] ?? null) ?? 0 : 0;
      const a = aCol ? parseNumericStrict(row[aCol] ?? null) ?? 0 : 0;
      const r = rCol ? parseNumericStrict(row[rCol] ?? null) ?? 0 : 0;
      totalBudget += b;
      totalActual += a;
      totalRevenue += r;

      const key = cCol && row[cCol] !== null && row[cCol] !== undefined ? String(row[cCol]) : 'Unassigned';
      if (!byCat.has(key)) byCat.set(key, { name: key, budget: 0, actual: 0, variance: 0, utilization: 0 });
      const entry = byCat.get(key)!;
      entry.budget += b;
      entry.actual += a;
    }

    const categories = Array.from(byCat.values()).map((c) => ({
      ...c,
      variance: c.budget - c.actual,
      utilization: c.budget > 0 ? (c.actual / c.budget) * 100 : 0,
    }));

    const variance = totalBudget - totalActual;
    const utilization = totalBudget > 0 ? (totalActual / totalBudget) * 100 : 0;

    return { totalBudget, totalActual, totalRevenue, variance, utilization, categories };
  }, [activeDataset, cCol, bCol, aCol, rCol]);

  const revenueForecast = useMemo(() => {
    if (!activeDataset || !pCol || !rCol) return null;
    const buckets = new Map<string, number>();
    for (const row of activeDataset.rows) {
      const k = row[pCol];
      const v = parseNumericStrict(row[rCol] ?? null);
      if (k === null || k === undefined || v === null) continue;
      const sk = String(k);
      buckets.set(sk, (buckets.get(sk) ?? 0) + v);
    }
    const series = Array.from(buckets.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([label, value]) => ({ label, value }));
    if (series.length < 5) return null;
    return runLinearTrendForecast(series, 3, 0.2);
  }, [activeDataset, pCol, rCol]);

  if (!activeDataset) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Financial &amp; Budget Intelligence
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Analyze approved budgets, actual expenditure, variance, utilization rates, and revenue trends in MWK or any configured currency.
          </p>
        </div>
        <EmptyState
          icon={Landmark}
          title="No financial dataset loaded"
          description="Import an Excel/CSV budget or revenue ledger, or load the sample survey dataset to map income and expenditure columns."
          primaryAction={{ label: 'Upload Financial Dataset', onClick: () => setActiveRoute('import') }}
          secondaryAction={{ label: 'Load Sample Dataset', onClick: loadSampleData }}
        />
      </div>
    );
  }

  const handleExportPdf = () => {
    if (!summary) return;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(`Financial Intelligence Report — ${activeDataset.name}`, 14, 18);
    doc.setFontSize(10);
    doc.text(`Currency: ${currency} | FY Starts Month ${fyStart} | Generated ${new Date().toLocaleDateString()}`, 14, 26);
    doc.text(`Total Budget / Approved: ${fmtMoney(summary.totalBudget)}`, 14, 38);
    doc.text(`Total Actual Expenditure: ${fmtMoney(summary.totalActual)}`, 14, 45);
    doc.text(`Budget Variance: ${fmtMoney(summary.variance)}`, 14, 52);
    doc.text(`Overall Utilization: ${summary.utilization.toFixed(1)}%`, 14, 59);

    let y = 72;
    doc.setFontSize(11);
    doc.text('Breakdown by Category / Unit', 14, y);
    y += 7;
    doc.setFontSize(9);
    summary.categories.slice(0, 20).forEach((c) => {
      if (y > 275) {
        doc.addPage();
        y = 20;
      }
      doc.text(
        `${c.name}: Budget ${fmtMoney(c.budget)} | Actual ${fmtMoney(c.actual)} | Variance ${fmtMoney(c.variance)} (${c.utilization.toFixed(1)}%)`,
        14,
        y
      );
      y += 6;
    });
    doc.save(`OneFris_Financial_Report_${activeDataset.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`);
    recordExport(`Exported financial PDF (${activeDataset.name})`, `${summary.categories.length} categories`, activeDataset.id);
    notify('success', 'Financial PDF exported');
  };

  const handleExportCsv = () => {
    if (!summary) return;
    exportRowsToCsv(
      summary.categories.map((c) => ({
        Category: c.name,
        Budget: c.budget,
        Actual: c.actual,
        Variance: c.variance,
        Utilization_Pct: Number(c.utilization.toFixed(2)),
      })),
      ['Category', 'Budget', 'Actual', 'Variance', 'Utilization_Pct'],
      `${activeDataset.name}_financial_summary`
    );
    recordExport(`Exported financial CSV (${activeDataset.name})`, 'Budget vs Actual summary', activeDataset.id);
    notify('success', 'Financial summary exported as CSV');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Financial &amp; Budget Intelligence
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Budget versus actual analysis, variance tracking, utilization rates, and revenue trend forecasting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={currency}
            onChange={(e) => updateSettings({ currency: e.target.value as CurrencyCode })}
            aria-label="Currency"
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 text-xs font-medium"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={fyStart}
            onChange={(e) => updateSettings({ financialYearStartMonth: Number(e.target.value) })}
            aria-label="Financial year start month"
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 text-xs"
          >
            <option value={1}>FY: Jan–Dec</option>
            <option value={4}>FY: Apr–Mar</option>
            <option value={7}>FY: Jul–Jun</option>
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="flex h-9 items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 text-xs font-medium text-white hover:bg-[#128A59]"
          >
            <Download className="h-3.5 w-3.5" />
            PDF Report
          </button>
        </div>
      </div>

      {/* Column Mapping */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 text-xs">
        <div>
          <label className="block text-slate-500 mb-1">Dataset</label>
          <select
            value={activeDataset.id}
            onChange={(e) => {
              setActiveDatasetId(e.target.value);
              setCategoryCol('');
              setBudgetCol('');
              setActualCol('');
              setRevenueCol('');
              setPeriodCol('');
            }}
            className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
          >
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-slate-500 mb-1">Category / Dept</label>
          <select
            value={cCol}
            onChange={(e) => setCategoryCol(e.target.value)}
            className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
          >
            <option value="">None</option>
            {activeDataset.columns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-slate-500 mb-1">Budget / Approved</label>
          <select
            value={bCol}
            onChange={(e) => setBudgetCol(e.target.value)}
            className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
          >
            <option value="">Select...</option>
            {activeDataset.columns.filter((c) => c.type === 'number').map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-slate-500 mb-1">Actual Expenditure</label>
          <select
            value={aCol}
            onChange={(e) => setActualCol(e.target.value)}
            className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
          >
            <option value="">Select...</option>
            {activeDataset.columns.filter((c) => c.type === 'number').map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-slate-500 mb-1">Revenue (optional)</label>
          <select
            value={rCol}
            onChange={(e) => setRevenueCol(e.target.value)}
            className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
          >
            <option value="">None</option>
            {activeDataset.columns.filter((c) => c.type === 'number').map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-slate-500 mb-1">Period / Date</label>
          <select
            value={pCol}
            onChange={(e) => setPeriodCol(e.target.value)}
            className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
          >
            <option value="">None</option>
            {activeDataset.columns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPIs */}
      {summary && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Approved budget / allocation</div>
              <div className="mt-1.5 font-mono text-xl font-semibold text-[#10243A] dark:text-white tabular-nums">
                {fmtMoney(summary.totalBudget)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Actual expenditure</div>
              <div className="mt-1.5 font-mono text-xl font-semibold text-[#10243A] dark:text-white tabular-nums">
                {fmtMoney(summary.totalActual)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Budget variance</div>
              <div
                className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
                  summary.variance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-[#16A36A]'
                }`}
              >
                {fmtMoney(summary.variance)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Utilization rate</div>
              <div className="mt-1.5 font-mono text-xl font-semibold text-[#10243A] dark:text-white tabular-nums">
                {summary.utilization.toFixed(1)}%
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-3">
                Budget vs actual by {cCol || 'group'}
              </h2>
              <div className="h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.categories.slice(0, 12)}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#22364C' : '#E2E8F0'} vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }} />
                    <YAxis tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? '#16273A' : '#FFFFFF',
                        borderColor: isDark ? '#2A4159' : '#E2E8F0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="budget" name="Budget" fill="#10243A" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="actual" name="Actual" fill="#16A36A" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-3">
                Expenditure composition
              </h2>
              <div className="h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.categories.slice(0, 6)}
                      dataKey="actual"
                      nameKey="name"
                      innerRadius="50%"
                      outerRadius="78%"
                    >
                      {summary.categories.slice(0, 6).map((_, i) => (
                        <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {revenueForecast && (
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-1">
                Revenue trend &amp; 3-period forecast ({rCol})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                Holdout RMSE: {fmtMoney(revenueForecast.rmse)} · Projections are indicative linear estimates, not guarantees.
              </p>
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={revenueForecast.points}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#22364C' : '#E2E8F0'} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }} />
                    <YAxis tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line dataKey="actual" name="Actual" stroke="#10243A" strokeWidth={2} dot={{ r: 3 }} />
                    <Line dataKey="forecast" name="Forecast" stroke="#16A36A" strokeDasharray="5 4" strokeWidth={2} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Variance Table */}
          <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#F4F6F8] dark:bg-[#16273A] border-b border-slate-200 dark:border-[#22364C] text-xs font-semibold text-[#10243A] dark:text-slate-100">
                <tr>
                  <th className="px-4 py-3">Category / Unit</th>
                  <th className="px-4 py-3 text-right">Budget</th>
                  <th className="px-4 py-3 text-right">Actual</th>
                  <th className="px-4 py-3 text-right">Variance</th>
                  <th className="px-4 py-3 text-right">Utilization %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                {summary.categories.map((c) => (
                  <tr key={c.name}>
                    <td className="px-4 py-2.5 font-medium text-[#10243A] dark:text-slate-100">
                      {c.name}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                      {fmtMoney(c.budget)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                      {fmtMoney(c.actual)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono text-xs tabular-nums ${
                        c.variance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-[#16A36A]'
                      }`}
                    >
                      {fmtMoney(c.variance)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                      {c.utilization.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

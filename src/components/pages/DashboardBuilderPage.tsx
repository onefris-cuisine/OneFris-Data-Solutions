import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { generateDashboardFromNl } from '../../services/intelligenceAiService';
import type {
  AggregationType,
  ChartType,
  CustomDashboard,
  DashboardWidget,
} from '../../types';
import { formatDateTime, generateId } from '../../utils/formatters';
import { ChartRenderer } from '../charts/ChartRenderer';
import { EmptyState } from '../layout/EmptyState';

const CHART_TYPES: ChartType[] = ['bar', 'column', 'line', 'area', 'pie', 'donut', 'scatter', 'histogram'];
const AGG_TYPES: AggregationType[] = ['mean', 'sum', 'count', 'min', 'max'];

export const DashboardBuilderPage: React.FC = () => {
  const {
    datasets,
    savedInsights,
    customDashboards,
    saveCustomDashboard,
    deleteCustomDashboard,
    settings,
    setActiveRoute,
    loadSampleData,
    notify,
  } = useApp();

  const isDark = settings.theme === 'dark';
  const pinnedInsights = useMemo(
    () => savedInsights.filter((i) => i.pinnedToDashboard),
    [savedInsights]
  );

  const [prompt, setPrompt] = useState(
    'Create an executive overview dashboard comparing key numeric indicators across categories and highlighting overall averages.'
  );
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [current, setCurrent] = useState<CustomDashboard>(() => ({
    id: generateId('dash'),
    title: 'Untitled Custom Dashboard',
    description: 'Editable multi-widget intelligence dashboard powered by workspace datasets.',
    widgets: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));

  const [addingWidget, setAddingWidget] = useState(false);
  const [newWidget, setNewWidget] = useState<{
    type: DashboardWidget['type'];
    title: string;
    datasetId: string;
    chartType: ChartType;
    xAxis: string;
    yAxis: string;
    aggregation: AggregationType;
    span: 1 | 2;
  }>({
    type: 'chart',
    title: 'New Chart Widget',
    datasetId: datasets[0]?.id ?? '',
    chartType: 'bar',
    xAxis: datasets[0]?.columns[0]?.name ?? '',
    yAxis: datasets[0]?.columns.find((c) => c.type === 'number')?.name ?? '',
    aggregation: 'mean',
    span: 1,
  });

  const handleGenerateNl = async () => {
    setError(null);
    if (datasets.length === 0) return;
    if (settings.allowExternalAi === false) {
      setError('External AI is disabled in Security & Audit settings. Build widgets manually or use Auto-Build from Dataset.');
      return;
    }
    if (!prompt.trim()) return;
    setGenerating(true);
    try {
      const res = await generateDashboardFromNl(prompt.trim(), datasets);
      const validDsIds = new Set(datasets.map((d) => d.id));
      const fallbackDs = datasets[0];
      const widgets: DashboardWidget[] = (res.dashboard.widgets || []).map((w) => {
        const dsId = validDsIds.has(w.datasetId) ? w.datasetId : fallbackDs.id;
        const ds = datasets.find((d) => d.id === dsId) ?? fallbackDs;
        const xOk = ds.columns.some((c) => c.name === w.xAxis)
          ? w.xAxis
          : ds.columns.find((c) => c.type === 'string')?.name ?? ds.columns[0]?.name ?? '';
        const yOk = ds.columns.some((c) => c.name === w.yAxis)
          ? w.yAxis
          : ds.columns.find((c) => c.type === 'number')?.name ?? '';
        const ct = CHART_TYPES.includes(w.chartType as ChartType) ? (w.chartType as ChartType) : 'bar';
        const agg = AGG_TYPES.includes(w.aggregation as AggregationType)
          ? (w.aggregation as AggregationType)
          : 'mean';
        return {
          id: generateId('wid'),
          type: 'chart',
          title: w.title || `${yOk || 'Count'} by ${xOk}`,
          datasetId: dsId,
          chartType: ct,
          xAxis: xOk,
          yAxis: yOk,
          aggregation: agg,
          palette: 'onefris',
          span: w.span === 2 ? 2 : 1,
        };
      });

      const nextDash: CustomDashboard = {
        id: generateId('dash'),
        title: res.dashboard.title || 'Generated Dashboard',
        description: res.dashboard.description || `Generated from prompt via ${res.model}`,
        promptOrigin: prompt.trim(),
        widgets,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setCurrent(nextDash);
      notify('success', 'Dashboard generated', `Created ${widgets.length} chart widget(s) using real dataset columns.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate dashboard.';
      setError(msg);
      notify('error', 'Generation failed', msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleAutoBuildLocal = () => {
    const ds = datasets[0];
    if (!ds) return;
    const catCol = ds.columns.find((c) => c.type === 'string' && c.uniqueCount >= 2 && c.uniqueCount <= 25);
    const numCols = ds.columns.filter((c) => c.type === 'number').slice(0, 3);
    const widgets: DashboardWidget[] = [];

    widgets.push({
      id: generateId('wid'),
      type: 'kpi',
      title: 'Total Records',
      kpiValue: ds.rows.length.toLocaleString(),
      kpiSubtitle: `${ds.columns.length} variables · ${ds.name}`,
      span: 1,
    });
    widgets.push({
      id: generateId('wid'),
      type: 'kpi',
      title: 'Completeness Rate',
      kpiValue: `${(
        100 -
        (ds.missingTotal / Math.max(1, ds.rows.length * ds.columns.length)) * 100
      ).toFixed(1)}%`,
      kpiSubtitle: `${ds.missingTotal} missing cells · ${ds.duplicateCount} duplicates`,
      span: 1,
    });
    for (const nc of numCols) {
      widgets.push({
        id: generateId('wid'),
        type: 'chart',
        title: catCol ? `Mean ${nc.name} by ${catCol.name}` : `Distribution of ${nc.name}`,
        datasetId: ds.id,
        chartType: catCol ? 'bar' : 'histogram',
        xAxis: catCol ? catCol.name : nc.name,
        yAxis: nc.name,
        aggregation: 'mean',
        palette: 'onefris',
        span: 1,
      });
    }
    setCurrent({
      id: generateId('dash'),
      title: `${ds.name} Quick Dashboard`,
      description: 'Auto-built locally from dataset schema without external AI calls.',
      widgets,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    notify('success', 'Quick dashboard built', `Added ${widgets.length} local widgets.`);
  };

  const handleAddWidget = (e: React.FormEvent) => {
    e.preventDefault();
    const ds = datasets.find((d) => d.id === newWidget.datasetId) ?? datasets[0];
    if (!ds) return;
    const widget: DashboardWidget =
      newWidget.type === 'kpi'
        ? {
            id: generateId('wid'),
            type: 'kpi',
            title: newWidget.title.trim() || 'Records',
            kpiValue: ds.rows.length.toLocaleString(),
            kpiSubtitle: ds.name,
            span: 1,
          }
        : {
            id: generateId('wid'),
            type: 'chart',
            title: newWidget.title.trim() || 'Chart Widget',
            datasetId: ds.id,
            chartType: newWidget.chartType,
            xAxis: newWidget.xAxis || ds.columns[0]?.name || '',
            yAxis: newWidget.yAxis || '',
            aggregation: newWidget.aggregation,
            palette: 'onefris',
            span: newWidget.span,
          };
    setCurrent((prev) => ({
      ...prev,
      widgets: [...prev.widgets, widget],
      updatedAt: new Date().toISOString(),
    }));
    setAddingWidget(false);
  };

  const handleSaveDashboard = () => {
    const saved = { ...current, updatedAt: new Date().toISOString() };
    saveCustomDashboard(saved);
    notify('success', 'Dashboard saved', `"${saved.title}" saved to your workspace.`);
  };

  if (datasets.length === 0) {
    return (
      <EmptyState
        icon={LayoutDashboard}
        title="No datasets available"
        description="Import a dataset or load the sample survey to generate custom multi-widget dashboards with natural language."
        primaryAction={{ label: 'Upload Dataset', onClick: () => setActiveRoute('import') }}
        secondaryAction={{ label: 'Load Sample Data', onClick: () => loadSampleData() }}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Natural-Language Dashboard Builder
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Describe the dashboard you want to create using real dataset columns, customize widgets, and save multiple views.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAutoBuildLocal}
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium text-[#10243A] dark:text-slate-200"
          >
            Auto-Build Locally
          </button>
          <button
            type="button"
            onClick={() => setAddingWidget((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium text-[#10243A] dark:text-slate-200"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Widget
          </button>
          <button
            type="button"
            onClick={handleSaveDashboard}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#10243A] px-3.5 text-xs font-medium text-white"
          >
            <Save className="h-3.5 w-3.5" />
            Save Dashboard
          </button>
        </div>
      </div>

      {/* NL Prompt Bar */}
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Build a dashboard comparing income and access across districts with a distribution chart"
            className="h-10 flex-1 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm"
          />
          <button
            type="button"
            onClick={() => void handleGenerateNl()}
            disabled={generating}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#16A36A] px-4 text-xs font-medium text-white hover:bg-[#128A59] disabled:opacity-50 whitespace-nowrap"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Generate Dashboard
          </button>
        </div>
        {error && (
          <div className="rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-2.5 text-xs text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
          <input
            value={current.title}
            onChange={(e) => setCurrent({ ...current, title: e.target.value })}
            aria-label="Dashboard title"
            className="h-8 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8]/60 dark:bg-[#0B1520] px-2.5 font-semibold"
          />
          <input
            value={current.description}
            onChange={(e) => setCurrent({ ...current, description: e.target.value })}
            aria-label="Dashboard description"
            className="h-8 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8]/60 dark:bg-[#0B1520] px-2.5 text-slate-600 dark:text-slate-300"
          />
        </div>
      </div>

      {/* Add Widget Form */}
      {addingWidget && (
        <form
          onSubmit={handleAddWidget}
          className="rounded-lg border border-[#16A36A]/50 bg-white dark:bg-[#101E2E] p-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs"
        >
          <input
            value={newWidget.title}
            onChange={(e) => setNewWidget({ ...newWidget, title: e.target.value })}
            placeholder="Widget title"
            className="h-9 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 lg:col-span-2"
          />
          <select
            value={newWidget.datasetId}
            onChange={(e) => {
              const ds = datasets.find((d) => d.id === e.target.value);
              setNewWidget({
                ...newWidget,
                datasetId: e.target.value,
                xAxis: ds?.columns[0]?.name ?? '',
                yAxis: ds?.columns.find((c) => c.type === 'number')?.name ?? '',
              });
            }}
            className="h-9 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
          >
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={newWidget.chartType}
            onChange={(e) => setNewWidget({ ...newWidget, chartType: e.target.value as ChartType })}
            className="h-9 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
          >
            {CHART_TYPES.map((ct) => (
              <option key={ct} value={ct}>
                {ct.toUpperCase()}
              </option>
            ))}
          </select>
          <select
            value={newWidget.xAxis}
            onChange={(e) => setNewWidget({ ...newWidget, xAxis: e.target.value })}
            className="h-9 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
          >
            {(datasets.find((d) => d.id === newWidget.datasetId)?.columns ?? []).map((c) => (
              <option key={c.name} value={c.name}>
                X: {c.name}
              </option>
            ))}
          </select>
          <select
            value={newWidget.yAxis}
            onChange={(e) => setNewWidget({ ...newWidget, yAxis: e.target.value })}
            className="h-9 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
          >
            <option value="">Y: Count</option>
            {(datasets.find((d) => d.id === newWidget.datasetId)?.columns ?? [])
              .filter((c) => c.type === 'number')
              .map((c) => (
                <option key={c.name} value={c.name}>
                  Y: {c.name}
                </option>
              ))}
          </select>
          <div className="flex items-center gap-2 sm:col-span-3 lg:col-span-6 justify-end">
            <select
              value={newWidget.aggregation}
              onChange={(e) => setNewWidget({ ...newWidget, aggregation: e.target.value as AggregationType })}
              className="h-8 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
            >
              {AGG_TYPES.map((a) => (
                <option key={a} value={a}>
                  Agg: {a}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setAddingWidget(false)}
              className="h-8 rounded border border-slate-200 dark:border-[#2A4159] px-3"
            >
              Cancel
            </button>
            <button type="submit" className="h-8 rounded bg-[#16A36A] px-3 font-medium text-white">
              Insert Widget
            </button>
          </div>
        </form>
      )}

      {/* Multi-widget Canvas */}
      {current.widgets.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] p-10 text-center text-xs text-slate-500">
          Use the prompt bar above to generate a dashboard with AI, click &ldquo;Auto-Build Locally&rdquo;, or insert widgets manually.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {current.widgets.map((w) => {
            const ds = datasets.find((d) => d.id === w.datasetId);
            return (
              <div
                key={w.id}
                className={`rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-2 ${
                  w.span === 2 ? 'lg:col-span-2' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white truncate">
                      {w.title}
                    </h3>
                    {ds && (
                      <div className="text-[11px] text-slate-500">
                        {ds.name} · {w.chartType?.toUpperCase()} ({w.aggregation})
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCurrent((prev) => ({
                        ...prev,
                        widgets: prev.widgets.filter((x) => x.id !== w.id),
                      }))
                    }
                    aria-label="Remove widget"
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {w.type === 'kpi' ? (
                  <div className="pt-2">
                    <div className="font-mono text-3xl font-bold text-[#10243A] dark:text-white tabular-nums">
                      {w.kpiValue}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">{w.kpiSubtitle}</div>
                  </div>
                ) : ds && w.chartType && w.xAxis ? (
                  <ChartRenderer
                    rows={ds.rows}
                    isDark={isDark}
                    height={240}
                    config={{
                      chartType: w.chartType,
                      xAxis: w.xAxis,
                      yAxis: w.yAxis || '',
                      groupBy: w.groupBy || '',
                      aggregation: w.aggregation || 'mean',
                      palette: w.palette || 'onefris',
                      showLabels: false,
                      showLegend: true,
                      filter: null,
                    }}
                  />
                ) : (
                  <div className="py-8 text-center text-xs text-slate-400">
                    Source dataset unavailable for this widget.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pinned Insights Section */}
      {pinnedInsights.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            Pinned Automated Insights ({pinnedInsights.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {pinnedInsights.map((ins) => (
              <div
                key={ins.id}
                className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-1.5 text-xs"
              >
                <div className="text-[11px] font-semibold uppercase text-[#16A36A]">
                  {ins.category.replace('_', ' ')} · {ins.datasetName}
                </div>
                <div className="font-medium text-[#10243A] dark:text-white">{ins.finding}</div>
                <div className="font-mono text-[11px] text-slate-500">{ins.evidence}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Saved Dashboards List */}
      {customDashboards.length > 0 && (
        <section className="space-y-2.5 border-t border-slate-200 dark:border-[#22364C] pt-4">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            Saved Dashboards ({customDashboards.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {customDashboards.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] px-3.5 py-2.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setCurrent(d)}
                  className="text-left min-w-0 flex-1"
                >
                  <div className="font-semibold text-[#10243A] dark:text-white truncate">{d.title}</div>
                  <div className="text-[11px] text-slate-500">
                    {d.widgets.length} widgets · {formatDateTime(d.updatedAt)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => deleteCustomDashboard(d.id)}
                  aria-label="Delete saved dashboard"
                  className="p-1 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  PieChart,
  Save,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AggregationType, ChartFilter, ChartType } from '../../types';
import { exportChartAsPng, exportChartAsSvg } from '../../utils/chartExport';
import { EmptyState } from '../layout/EmptyState';
import { CHART_PALETTES, ChartRenderer } from '../charts/ChartRenderer';

const CHART_TYPES: { id: ChartType; label: string }[] = [
  { id: 'column', label: 'Column' },
  { id: 'bar', label: 'Bar' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
  { id: 'pie', label: 'Pie' },
  { id: 'donut', label: 'Donut' },
  { id: 'histogram', label: 'Histogram' },
  { id: 'scatter', label: 'Scatter' },
  { id: 'boxplot', label: 'Box Plot' },
];

export const VisualizationStudioPage: React.FC = () => {
  const {
    datasets,
    projects,
    visualizations,
    activeDataset,
    setActiveDatasetId,
    editingVisualizationId,
    setEditingVisualizationId,
    setActiveRoute,
    settings,
    saveVisualization,
    deleteVisualization,
    recordExport,
    loadSampleData,
    notify,
  } = useApp();

  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  const [chartType, setChartType] = useState<ChartType>('column');
  const [title, setTitle] = useState('');
  const [xAxis, setXAxis] = useState('');
  const [yAxis, setYAxis] = useState('');
  const [groupBy, setGroupBy] = useState('');
  const [aggregation, setAggregation] = useState<AggregationType>('mean');
  const [palette, setPalette] = useState('onefris');
  const [showLabels, setShowLabels] = useState(true);
  const [showLegend, setShowLegend] = useState(true);
  const [projectId, setProjectId] = useState('');
  const [filterCol, setFilterCol] = useState('');
  const [filterOp, setFilterOp] = useState<ChartFilter['operator']>('equals');
  const [filterVal, setFilterVal] = useState('');
  const [exportingPng, setExportingPng] = useState(false);

  // Sync defaults when dataset changes
  useEffect(() => {
    if (!activeDataset) return;
    if (editingVisualizationId) {
      const saved = visualizations.find((v) => v.id === editingVisualizationId);
      if (saved && saved.datasetId === activeDataset.id) {
        setChartType(saved.chartType);
        setTitle(saved.title);
        setXAxis(saved.xAxis);
        setYAxis(saved.yAxis);
        setGroupBy(saved.groupBy);
        setAggregation(saved.aggregation);
        setPalette(saved.palette);
        setShowLabels(saved.showLabels);
        setShowLegend(saved.showLegend);
        setProjectId(saved.projectId ?? '');
        setFilterCol(saved.filter?.column ?? '');
        setFilterOp(saved.filter?.operator ?? 'equals');
        setFilterVal(saved.filter?.value ?? '');
        return;
      }
    }

    const catCol =
      activeDataset.columns.find((c) => c.type === 'string' && c.uniqueCount <= 20)?.name ??
      activeDataset.columns[0]?.name ??
      '';
    const numCol =
      activeDataset.columns.find((c) => c.type === 'number')?.name ??
      activeDataset.columns[0]?.name ??
      '';

    setXAxis((prev) =>
      activeDataset.columns.some((c) => c.name === prev) ? prev : catCol
    );
    setYAxis((prev) =>
      activeDataset.columns.some((c) => c.name === prev) ? prev : numCol
    );
    setGroupBy((prev) =>
      activeDataset.columns.some((c) => c.name === prev) ? prev : ''
    );
    setProjectId(activeDataset.projectId ?? '');
  }, [activeDataset, editingVisualizationId, visualizations]);

  const defaultTitle = useMemo(() => {
    if (!activeDataset) return 'Visualization';
    if (chartType === 'histogram') return `Distribution of ${xAxis || yAxis}`;
    if (chartType === 'scatter') return `${yAxis} vs ${xAxis}`;
    if (chartType === 'boxplot') return `Box Plot of ${yAxis || xAxis}${groupBy ? ` by ${groupBy}` : ''}`;
    if (aggregation === 'count' || !yAxis) return `Count by ${xAxis}`;
    const aggLabel =
      aggregation === 'mean'
        ? 'Average'
        : aggregation === 'sum'
          ? 'Total'
          : aggregation === 'min'
            ? 'Minimum'
            : 'Maximum';
    return `${aggLabel} ${yAxis} by ${xAxis}`;
  }, [activeDataset, chartType, xAxis, yAxis, groupBy, aggregation]);

  if (!activeDataset) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Visualization Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Create interactive charts directly from your datasets and export publication-ready PNG and SVG graphics.
          </p>
        </div>
        <EmptyState
          icon={PieChart}
          title="No dataset to visualize"
          description="Import an Excel or CSV file, or load the sample dataset to build interactive charts."
          primaryAction={{ label: 'Upload Dataset', onClick: () => setActiveRoute('import') }}
          secondaryAction={{ label: 'Load Sample Dataset', onClick: loadSampleData }}
        />
      </div>
    );
  }

  const effectiveTitle = title.trim() || defaultTitle;
  const activeFilter: ChartFilter | null =
    filterCol && filterVal.trim() !== ''
      ? { column: filterCol, operator: filterOp, value: filterVal.trim() }
      : null;

  const isDark = settings.theme === 'dark';

  const handleSave = () => {
    const saved = saveVisualization({
      id: editingVisualizationId ?? undefined,
      title: effectiveTitle,
      datasetId: activeDataset.id,
      projectId: projectId || null,
      chartType,
      xAxis,
      yAxis,
      groupBy,
      aggregation,
      palette,
      showLabels,
      showLegend,
      filter: activeFilter,
    });
    setEditingVisualizationId(saved.id);
  };

  const handleExportSvg = () => {
    const ok = exportChartAsSvg(chartContainerRef.current, effectiveTitle, isDark);
    if (ok) {
      recordExport(
        `Exported chart SVG: ${effectiveTitle}`,
        `${chartType.toUpperCase()} visualization`,
        activeDataset.id
      );
      notify('success', 'SVG exported', `${effectiveTitle}.svg downloaded.`);
    } else {
      notify('error', 'Export failed', 'Unable to capture chart SVG.');
    }
  };

  const handleExportPng = async () => {
    setExportingPng(true);
    const ok = await exportChartAsPng(chartContainerRef.current, effectiveTitle, isDark, 2);
    setExportingPng(false);
    if (ok) {
      recordExport(
        `Exported chart PNG: ${effectiveTitle}`,
        `${chartType.toUpperCase()} high-resolution export`,
        activeDataset.id
      );
      notify('success', 'PNG exported', `${effectiveTitle}.png downloaded.`);
    } else {
      notify('error', 'Export failed', 'Unable to render chart PNG.');
    }
  };

  const loadSavedViz = (vizId: string) => {
    const target = visualizations.find((v) => v.id === vizId);
    if (!target) return;
    setActiveDatasetId(target.datasetId);
    setEditingVisualizationId(target.id);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Visualization Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            All charts render live from actual observations in your selected dataset.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportSvg}
            className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium text-[#172B3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export SVG
          </button>
          <button
            type="button"
            disabled={exportingPng}
            onClick={() => void handleExportPng()}
            className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium text-[#172B3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingPng ? 'Rendering...' : 'Export PNG'}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex h-9 items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 text-xs font-medium text-white hover:bg-[#128A59] whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            {editingVisualizationId ? 'Update Chart' : 'Save Chart'}
          </button>
        </div>
      </div>

      {/* Builder Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Controls Panel */}
        <aside className="xl:col-span-4 space-y-4 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Dataset
            </label>
            <select
              value={activeDataset.id}
              onChange={(e) => {
                setEditingVisualizationId(null);
                setActiveDatasetId(e.target.value);
              }}
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
            >
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.name} ({ds.rows.length.toLocaleString()} rows)
                </option>
              ))}
            </select>
          </div>

          {/* Chart Type Grid */}
          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Chart type
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {CHART_TYPES.map((ct) => (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => setChartType(ct.id)}
                  className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    chartType === ct.id
                      ? 'border-[#16A36A] bg-[#16A36A] text-white'
                      : 'border-slate-200 dark:border-[#2A4159] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-500'
                  }`}
                >
                  {ct.label}
                </button>
              ))}
            </div>
          </div>

          {/* Axes & Aggregation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {chartType === 'histogram'
                  ? 'Numeric variable'
                  : chartType === 'boxplot'
                    ? 'Grouping variable (optional)'
                    : 'X-axis / Category'}
              </label>
              <select
                value={xAxis}
                onChange={(e) => setXAxis(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
              >
                {activeDataset.columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.type})
                  </option>
                ))}
              </select>
            </div>

            {chartType !== 'histogram' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Y-axis / Value
                </label>
                <select
                  value={yAxis}
                  onChange={(e) => setYAxis(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm"
                >
                  {activeDataset.columns.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} ({c.type})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {['column', 'bar', 'line', 'area'].includes(chartType) && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Aggregation
                  </label>
                  <select
                    value={aggregation}
                    onChange={(e) => setAggregation(e.target.value as AggregationType)}
                    className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2 text-sm"
                  >
                    <option value="mean">Mean</option>
                    <option value="sum">Sum</option>
                    <option value="count">Count</option>
                    <option value="min">Min</option>
                    <option value="max">Max</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Group by
                  </label>
                  <select
                    value={groupBy}
                    onChange={(e) => setGroupBy(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2 text-sm"
                  >
                    <option value="">None</option>
                    {activeDataset.columns
                      .filter((c) => c.uniqueCount <= 12)
                      .map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Title & Style */}
          <div className="space-y-3 border-t border-slate-100 dark:border-[#1C2F43] pt-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Chart title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={defaultTitle}
                className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Color palette
                </label>
                <select
                  value={palette}
                  onChange={(e) => setPalette(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2 text-xs"
                >
                  {Object.entries(CHART_PALETTES).map(([key, p]) => (
                    <option key={key} value={key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Project
                </label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2 text-xs"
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

            <div className="flex items-center gap-5 pt-1 text-xs text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                  className="accent-[#16A36A]"
                />
                Data labels
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showLegend}
                  onChange={(e) => setShowLegend(e.target.checked)}
                  className="accent-[#16A36A]"
                />
                Show legend
              </label>
            </div>
          </div>

          {/* Inline Data Filter */}
          <div className="space-y-2 border-t border-slate-100 dark:border-[#1C2F43] pt-3.5">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Filter records (optional)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={filterCol}
                onChange={(e) => setFilterCol(e.target.value)}
                aria-label="Chart filter column"
                className="h-8 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2 text-xs"
              >
                <option value="">No filter</option>
                {activeDataset.columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={filterOp}
                onChange={(e) => setFilterOp(e.target.value as ChartFilter['operator'])}
                disabled={!filterCol}
                aria-label="Chart filter operator"
                className="h-8 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2 text-xs disabled:opacity-50"
              >
                <option value="equals">Equals</option>
                <option value="not_equals">Not equals</option>
                <option value="contains">Contains</option>
                <option value="gt">Greater than</option>
                <option value="lt">Less than</option>
              </select>
            </div>
            {filterCol && (
              <input
                type="text"
                value={filterVal}
                onChange={(e) => setFilterVal(e.target.value)}
                placeholder="Filter value..."
                className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-xs"
              />
            )}
          </div>
        </aside>

        {/* Chart Canvas */}
        <section className="xl:col-span-8 flex flex-col rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-[#10243A] dark:text-white truncate">
                {effectiveTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Source: {activeDataset.name} · {chartType.toUpperCase()}
                {activeFilter ? ` · Filtered by ${activeFilter.column}` : ''}
              </p>
            </div>
            {editingVisualizationId && (
              <button
                type="button"
                onClick={() => {
                  setEditingVisualizationId(null);
                  setTitle('');
                }}
                className="text-xs text-slate-500 hover:text-[#10243A] dark:hover:text-white whitespace-nowrap"
              >
                New chart
              </button>
            )}
          </div>

          <div ref={chartContainerRef} className="flex-1 min-h-[380px] flex items-center">
            <ChartRenderer
              rows={activeDataset.rows}
              config={{
                chartType,
                xAxis,
                yAxis,
                groupBy,
                aggregation,
                palette,
                showLabels,
                showLegend,
                filter: activeFilter,
              }}
              isDark={isDark}
              height={390}
            />
          </div>
        </section>
      </div>

      {/* Saved Visualizations Library */}
      <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
        <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white mb-3">
          Saved visualizations ({visualizations.length})
        </h2>
        {visualizations.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Save any chart above to reuse it later, attach it to a project, or export it from the Report Generator.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {visualizations.map((viz) => {
              const ds = datasets.find((d) => d.id === viz.datasetId);
              const proj = projects.find((p) => p.id === viz.projectId);
              return (
                <div
                  key={viz.id}
                  className={`rounded-md border p-3.5 transition-colors ${
                    editingVisualizationId === viz.id
                      ? 'border-[#16A36A] bg-[#16A36A]/[0.04]'
                      : 'border-slate-200 dark:border-[#22364C]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => loadSavedViz(viz.id)}
                      className="text-sm font-semibold text-[#10243A] dark:text-white hover:text-[#16A36A] text-left truncate"
                    >
                      {viz.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteVisualization(viz.id);
                        if (editingVisualizationId === viz.id) setEditingVisualizationId(null);
                      }}
                      aria-label={`Delete ${viz.title}`}
                      className="rounded p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                    {viz.chartType.toUpperCase()} · {ds?.name ?? 'Unknown dataset'}
                    {proj ? ` · ${proj.name}` : ''}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

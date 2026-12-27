import React, { useMemo } from 'react';
import {
  ArrowRight,
  BarChart3,
  FileText,
  FolderKanban,
  PieChart,
  Plug,
  Table2,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { formatDate, formatDateTime, formatInteger } from '../../utils/formatters';

export const OverviewPage: React.FC = () => {
  const {
    datasets,
    projects,
    visualizations,
    activities,
    connections,
    reportsCount,
    settings,
    setActiveRoute,
    setActiveDatasetId,
    loadSampleData,
  } = useApp();

  const totalRecords = useMemo(
    () => datasets.reduce((acc, ds) => acc + ds.rows.length, 0),
    [datasets]
  );

  const connectedSourcesCount = useMemo(
    () => connections.filter((c) => c.status === 'configured_pending_auth').length,
    [connections]
  );

  const chartData = useMemo(
    () =>
      datasets.slice(0, 8).map((ds) => ({
        name: ds.name.length > 18 ? `${ds.name.slice(0, 16)}…` : ds.name,
        records: ds.rows.length,
        variables: ds.columns.length,
      })),
    [datasets]
  );

  const isDark = settings.theme === 'dark';

  const kpis = [
    { label: 'Total datasets', value: formatInteger(datasets.length) },
    { label: 'Records processed', value: formatInteger(totalRecords) },
    { label: 'Active projects', value: formatInteger(projects.length) },
    { label: 'Visualizations created', value: formatInteger(visualizations.length) },
    { label: 'Reports & exports', value: formatInteger(reportsCount) },
    { label: 'Configured sources', value: formatInteger(connectedSourcesCount) },
  ];

  const quickActions = [
    {
      label: 'Upload Dataset',
      description: 'Import Excel or CSV files',
      icon: Upload,
      onClick: () => setActiveRoute('import'),
      primary: true,
    },
    {
      label: 'Start Analysis',
      description: 'Run descriptive statistics',
      icon: BarChart3,
      onClick: () => setActiveRoute('statistics'),
    },
    {
      label: 'Create Visualization',
      description: 'Build interactive charts',
      icon: PieChart,
      onClick: () => setActiveRoute('visualizations'),
    },
    {
      label: 'Generate Report',
      description: 'Export datasets & charts',
      icon: FileText,
      onClick: () => setActiveRoute('reports'),
    },
    {
      label: 'Connect Data Source',
      description: 'Configure APIs & forms',
      icon: Plug,
      onClick: () => setActiveRoute('connections'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Intro */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Analytics Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Transforming Data into Intelligence · Live summary of your OneFris DataLab workspace.
          </p>
        </div>
        {datasets.length === 0 && (
          <button
            type="button"
            onClick={loadSampleData}
            className="self-start sm:self-auto rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3.5 py-2 text-sm font-medium text-[#10243A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            Load Sample Dataset
          </button>
        )}
      </div>

      {/* KPI Strip (6 clean single-elevation cards, tabular nums, zero icon scatter) */}
      <section aria-label="Workspace metrics" className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              {kpi.label}
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold text-[#10243A] dark:text-white tabular-nums">
              {kpi.value}
            </div>
          </div>
        ))}
      </section>

      {/* Quick Actions */}
      <section aria-label="Quick actions">
        <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-3">
          Quick actions
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className={`group flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A36A] ${
                  action.primary
                    ? 'border-[#10243A] bg-[#10243A] text-white hover:bg-[#193452]'
                    : 'border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] text-[#172B3A] dark:text-slate-100 hover:border-[#16A36A]/60 dark:hover:border-[#16A36A]/60'
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
                    action.primary
                      ? 'bg-[#16A36A] text-white'
                      : 'bg-[#F4F6F8] dark:bg-[#16273A] text-[#10243A] dark:text-slate-200 group-hover:text-[#16A36A]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{action.label}</div>
                  <div
                    className={`mt-0.5 text-xs truncate ${
                      action.primary ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {action.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Split: Data Processing Summary + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <section className="lg:col-span-2 flex flex-col rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white">
                Data processing summary
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Record counts across your imported datasets
              </p>
            </div>
            {datasets.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveRoute('workspace')}
                className="flex items-center gap-1 text-xs font-medium text-[#16A36A] hover:underline whitespace-nowrap"
              >
                Open workspace
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {chartData.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-slate-200 dark:border-[#2A4159] py-12 px-4 text-center">
              <Table2 className="h-8 w-8 text-slate-300 dark:text-slate-600 mb-3" />
              <div className="text-sm font-medium text-[#10243A] dark:text-slate-200">
                No datasets imported yet
              </div>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Upload an Excel or CSV file, or load the sample household survey to inspect live
                record volumes here.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveRoute('import')}
                  className="rounded-md bg-[#16A36A] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#128A59] transition-colors"
                >
                  Upload Dataset
                </button>
                <button
                  type="button"
                  onClick={loadSampleData}
                  className="rounded-md border border-slate-200 dark:border-[#2A4159] px-3.5 py-1.5 text-xs font-medium text-[#172B3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
                >
                  Load Sample Dataset
                </button>
              </div>
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? '#22364C' : '#E2E8F0'}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: isDark ? '#94A3B8' : '#475569' }}
                    axisLine={{ stroke: isDark ? '#22364C' : '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: isDark ? '#94A3B8' : '#475569' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#16273A' : '#FFFFFF',
                      borderColor: isDark ? '#2A4159' : '#E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: isDark ? '#F1F5F9' : '#10243A',
                    }}
                  />
                  <Bar
                    dataKey="records"
                    name="Records"
                    fill="#16A36A"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={56}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Recent Activities */}
        <section className="flex flex-col rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
          <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white mb-1">
            Recent activity
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Latest actions in your workspace
          </p>

          {activities.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
              <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
                No activity recorded
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Imports, cleaning operations, charts, and exports will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#1C2F43] overflow-y-auto max-h-[260px] pr-1">
              {activities.slice(0, 10).map((act) => (
                <li key={act.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="text-sm font-medium text-[#10243A] dark:text-slate-100 truncate">
                    {act.title}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="truncate">{act.description}</span>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap shrink-0 tabular-nums">
                      {formatDateTime(act.timestamp)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Bottom Split: Recent Datasets & Recent Projects */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Datasets */}
        <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white">
              Recent datasets
            </h2>
            <button
              type="button"
              onClick={() => setActiveRoute('import')}
              className="text-xs font-medium text-[#16A36A] hover:underline whitespace-nowrap"
            >
              Import new
            </button>
          </div>

          {datasets.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No datasets available yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-[#22364C] text-xs font-medium text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="pb-2 pr-3">Name</th>
                    <th className="pb-2 pr-3 text-right">Rows</th>
                    <th className="pb-2 pr-3 text-right">Vars</th>
                    <th className="pb-2 text-right">Imported</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                  {datasets.slice(0, 5).map((ds) => (
                    <tr
                      key={ds.id}
                      className="hover:bg-[#F4F6F8]/70 dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDatasetId(ds.id);
                            setActiveRoute('workspace');
                          }}
                          className="font-medium text-[#10243A] dark:text-slate-100 hover:text-[#16A36A] text-left truncate max-w-[210px] block"
                        >
                          {ds.name}
                        </button>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {ds.rows.length.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {ds.columns.length}
                      </td>
                      <td className="py-2.5 text-right text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDate(ds.importedAt, settings.dateFormat)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Projects */}
        <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white">
              Recent projects
            </h2>
            <button
              type="button"
              onClick={() => setActiveRoute('projects')}
              className="text-xs font-medium text-[#16A36A] hover:underline whitespace-nowrap"
            >
              Manage projects
            </button>
          </div>

          {projects.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-6 text-center">
              <FolderKanban className="h-6 w-6 text-slate-300 dark:text-slate-600 mb-2" />
              <div className="text-sm text-slate-500 dark:text-slate-400">
                No projects created yet.
              </div>
              <button
                type="button"
                onClick={() => setActiveRoute('projects')}
                className="mt-2.5 text-xs font-medium text-[#16A36A] hover:underline"
              >
                Create your first project
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
              {projects.slice(0, 5).map((proj) => {
                const dsCount = datasets.filter((d) => d.projectId === proj.id).length;
                const vizCount = visualizations.filter((v) => v.projectId === proj.id).length;
                return (
                  <li key={proj.id} className="py-2.5 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => setActiveRoute('projects')}
                      className="w-full text-left group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-sm text-[#10243A] dark:text-slate-100 group-hover:text-[#16A36A] truncate">
                          {proj.name}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                          {dsCount} datasets · {vizCount} charts
                        </span>
                      </div>
                      {proj.description && (
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                          {proj.description}
                        </p>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

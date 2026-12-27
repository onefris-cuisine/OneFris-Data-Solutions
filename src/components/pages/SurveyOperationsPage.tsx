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
import { AlertTriangle, ClipboardList, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { detectLatLonColumns } from '../../utils/geo';
import { formatDateTime, formatInteger, formatPercent } from '../../utils/formatters';
import { EmptyState } from '../layout/EmptyState';

export const SurveyOperationsPage: React.FC = () => {
  const {
    datasets,
    activeDataset,
    setActiveDatasetId,
    setActiveRoute,
    loadSampleData,
    connections,
    surveySyncLogs,
    addSurveySyncLog,
    settings,
    notify,
  } = useApp();

  const isDark = settings.theme === 'dark';
  const gridColor = isDark ? '#22364C' : '#E2E8F0';
  const axisColor = isDark ? '#94A3B8' : '#475569';

  const [dateCol, setDateCol] = useState('');
  const [enumCol, setEnumCol] = useState('');
  const [geoCol, setGeoCol] = useState('');
  const [targetSubmissions, setTargetSubmissions] = useState(100);

  const allCols = useMemo(
    () => (activeDataset ? activeDataset.columns.map((c) => c.name) : []),
    [activeDataset]
  );

  const effDateCol = allCols.includes(dateCol)
    ? dateCol
    : activeDataset?.columns.find((c) => c.type === 'date')?.name ??
      allCols.find((c) => /date|time|submit|created/i.test(c)) ??
      '';

  const effEnumCol = allCols.includes(enumCol)
    ? enumCol
    : allCols.find((c) => /enum|interviewer|agent|officer|user|staff/i.test(c)) ?? '';

  const effGeoCol = allCols.includes(geoCol)
    ? geoCol
    : allCols.find((c) => /district|region|ward|village|area|location|site/i.test(c)) ?? '';

  const monitoring = useMemo(() => {
    if (!activeDataset) return null;
    const rows = activeDataset.rows;
    const total = rows.length;
    const incompleteRows = rows.filter((r) =>
      activeDataset.columns.some(
        (c) => r[c.name] === null || r[c.name] === undefined || String(r[c.name]).trim() === ''
      )
    ).length;

    const gpsPair = detectLatLonColumns(activeDataset.columns.map((c) => c.name));
    let gpsValid = 0;
    if (gpsPair) {
      for (const r of rows) {
        const lat = Number(r[gpsPair.latCol]);
        const lon = Number(r[gpsPair.lonCol]);
        if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
          gpsValid++;
        }
      }
    }

    // Daily / Weekly / Monthly breakdown from selected date column
    const byDay = new Map<string, number>();
    let latestDate: Date | null = null;
    let last7 = 0;
    let last30 = 0;
    const parsedDates: Date[] = [];

    if (effDateCol) {
      for (const r of rows) {
        const raw = r[effDateCol];
        if (!raw) continue;
        const d = new Date(String(raw));
        if (Number.isNaN(d.getTime())) continue;
        parsedDates.push(d);
        if (!latestDate || d > latestDate) latestDate = d;
        const key = d.toISOString().slice(0, 10);
        byDay.set(key, (byDay.get(key) ?? 0) + 1);
      }
      if (latestDate) {
        for (const d of parsedDates) {
          const diffDays = (latestDate.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
          if (diffDays <= 7) last7++;
          if (diffDays <= 30) last30++;
        }
      }
    }

    const daySeries = Array.from(byDay.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([day, count]) => ({ day, count }));

    // Outlier/spike detection: days > mean + 2*SD
    const counts = daySeries.map((d) => d.count);
    const dayMean = counts.length ? counts.reduce((a, b) => a + b, 0) / counts.length : 0;
    const daySd =
      counts.length > 1
        ? Math.sqrt(counts.reduce((a, c) => a + Math.pow(c - dayMean, 2), 0) / (counts.length - 1))
        : 0;
    const spikeThreshold = dayMean + 2 * daySd;
    const spikes = daySeries.filter((d) => daySd > 0 && d.count > spikeThreshold);

    // Enumerator breakdown
    const byEnum = new Map<string, number>();
    if (effEnumCol) {
      for (const r of rows) {
        const key = String(r[effEnumCol] ?? 'Unspecified').trim() || 'Unspecified';
        byEnum.set(key, (byEnum.get(key) ?? 0) + 1);
      }
    }
    const enumData = Array.from(byEnum.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);

    // Geographic coverage
    const byGeo = new Map<string, number>();
    if (effGeoCol) {
      for (const r of rows) {
        const key = String(r[effGeoCol] ?? 'Unspecified').trim() || 'Unspecified';
        byGeo.set(key, (byGeo.get(key) ?? 0) + 1);
      }
    }
    const geoData = Array.from(byGeo.entries())
      .map(([area, count]) => ({ area, count, share: total > 0 ? (count / total) * 100 : 0 }))
      .sort((a, b) => b.count - a.count);

    return {
      total,
      incompleteRows,
      duplicates: activeDataset.duplicateCount,
      gpsFound: Boolean(gpsPair),
      gpsPct: total > 0 ? (gpsValid / total) * 100 : 0,
      last7,
      last30,
      latestDayCount: latestDate ? byDay.get(latestDate.toISOString().slice(0, 10)) ?? 0 : 0,
      daySeries,
      spikes,
      enumData,
      geoData,
    };
  }, [activeDataset, effDateCol, effEnumCol, effGeoCol]);

  const koboConn = connections.find((c) => c.id === 'kobotoolbox');
  const sheetsConn = connections.find((c) => c.id === 'google_sheets');

  const handleManualSyncCheck = (provider: 'kobotoolbox' | 'google_sheets', label: string) => {
    addSurveySyncLog({
      provider,
      status: 'failed_no_auth',
      message: `${label} live sync requires server-side OAuth / API token configuration. No submissions were fetched or simulated.`,
    });
    notify(
      'warning',
      `${label} not authenticated`,
      'Sync attempt logged honestly as failed_no_auth. Configure credentials via a secure backend.'
    );
  };

  if (datasets.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="No survey datasets imported"
        description="Import field survey exports (CSV/Excel from KoboToolbox, ODK, or Google Sheets) to monitor submission completeness, enumerator output, and geographic coverage."
        primaryAction={{ label: 'Upload Dataset', onClick: () => setActiveRoute('import') }}
        secondaryAction={{ label: 'Load Sample Data', onClick: () => loadSampleData() }}
      />
    );
  }

  const progressPct =
    monitoring && targetSubmissions > 0
      ? Math.min(100, (monitoring.total / targetSubmissions) * 100)
      : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#10243A] dark:text-white">
            Live Survey Operations Centre
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Fieldwork monitoring computed strictly from imported survey records alongside honest external connector readiness.
          </p>
        </div>

        <select
          value={activeDataset?.id ?? ''}
          onChange={(e) => setActiveDatasetId(e.target.value)}
          aria-label="Select survey dataset"
          className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#101E2E] px-3 text-sm"
        >
          {datasets.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.rows.length} rows)
            </option>
          ))}
        </select>
      </div>

      {/* Field Mapping Bar */}
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Submission Date Column
          </label>
          <select
            value={effDateCol}
            onChange={(e) => setDateCol(e.target.value)}
            className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
          >
            <option value="">None / Not available</option>
            {allCols.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Enumerator Column
          </label>
          <select
            value={effEnumCol}
            onChange={(e) => setEnumCol(e.target.value)}
            className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
          >
            <option value="">None / Not available</option>
            {allCols.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Geographic Area Column
          </label>
          <select
            value={effGeoCol}
            onChange={(e) => setGeoCol(e.target.value)}
            className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
          >
            <option value="">None / Not available</option>
            {allCols.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Survey Sample Target
          </label>
          <input
            type="number"
            min={1}
            value={targetSubmissions}
            onChange={(e) => setTargetSubmissions(Math.max(1, Number(e.target.value) || 1))}
            className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm font-mono"
          />
        </div>
      </div>

      {/* KPI Strip */}
      {monitoring && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Submissions</div>
              <div className="mt-1 font-mono text-xl font-semibold text-[#10243A] dark:text-white tabular-nums">
                {formatInteger(monitoring.total)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Latest Day / 7d / 30d</div>
              <div className="mt-1 font-mono text-base font-semibold text-[#10243A] dark:text-white tabular-nums">
                {effDateCol ? `${monitoring.latestDayCount} / ${monitoring.last7} / ${monitoring.last30}` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Incomplete Rows</div>
              <div className="mt-1 font-mono text-xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {formatInteger(monitoring.incompleteRows)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Duplicate Records</div>
              <div className="mt-1 font-mono text-xl font-semibold text-red-600 dark:text-red-400 tabular-nums">
                {formatInteger(monitoring.duplicates)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">GPS Availability</div>
              <div className="mt-1 font-mono text-xl font-semibold text-[#16A36A] tabular-nums">
                {monitoring.gpsFound ? formatPercent(monitoring.gpsPct, 0) : 'N/A'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Spike Days (&gt;μ+2σ)</div>
              <div className="mt-1 font-mono text-xl font-semibold text-[#10243A] dark:text-white tabular-nums">
                {effDateCol ? monitoring.spikes.length : '—'}
              </div>
            </div>
          </div>

          {/* Target Progress */}
          <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
            <div className="flex items-center justify-between text-sm mb-2">
              <span className="font-medium text-[#10243A] dark:text-white">Fieldwork Target Progress</span>
              <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                {monitoring.total} / {targetSubmissions} ({formatPercent(progressPct, 1)})
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-[#16273A] overflow-hidden">
              <div
                className="h-full bg-[#16A36A] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {monitoring.spikes.length > 0 && (
              <div className="mt-3 flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Unusual submission volume spikes detected on:{' '}
                  {monitoring.spikes.map((s) => `${s.day} (${s.count})`).join(', ')}.
                </span>
              </div>
            )}
          </div>

          {/* Charts & Geographic Coverage */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-3">
                Submissions by Enumerator
              </h2>
              {monitoring.enumData.length === 0 ? (
                <p className="text-sm text-slate-500 py-10 text-center">
                  Map an enumerator/interviewer column above to inspect submission workload.
                </p>
              ) : (
                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monitoring.enumData} margin={{ top: 8, right: 16, bottom: 10, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                      <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 11 }} />
                      <YAxis tick={{ fill: axisColor, fontSize: 11 }} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" name="Submissions" fill="#16A36A" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
                Geographic Coverage Breakdown
              </div>
              {monitoring.geoData.length === 0 ? (
                <p className="text-sm text-slate-500 p-8 text-center">
                  Map a district/region/ward column above to inspect geographic coverage.
                </p>
              ) : (
                <div className="max-h-[250px] overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500 dark:text-slate-400 sticky top-0">
                      <tr>
                        <th className="px-4 py-2 text-left font-medium">Area</th>
                        <th className="px-4 py-2 text-right font-medium">Submissions</th>
                        <th className="px-4 py-2 text-right font-medium">Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#22364C] font-mono tabular-nums">
                      {monitoring.geoData.map((g) => (
                        <tr key={g.area}>
                          <td className="px-4 py-2 font-sans text-[#10243A] dark:text-white">{g.area}</td>
                          <td className="px-4 py-2 text-right">{g.count}</td>
                          <td className="px-4 py-2 text-right text-slate-500">{formatPercent(g.share, 1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* External API Connector Readiness */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                KoboToolbox API Sync
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Status: {koboConn?.endpointUrl ? 'Endpoint configured · Auth token required' : 'Not configured'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleManualSyncCheck('kobotoolbox', 'KoboToolbox')}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 dark:border-[#22364C] px-2.5 text-xs font-medium text-[#10243A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Run Sync Check
            </button>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Live polling requires a secure server-side API token vault. Export CSV/XLSX from KoboToolbox and upload via Import Data for real-time local analysis today.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                Google Sheets Live Feed
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Status: {sheetsConn?.endpointUrl ? 'Sheet configured · OAuth required' : 'Not configured'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleManualSyncCheck('google_sheets', 'Google Sheets')}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 dark:border-[#22364C] px-2.5 text-xs font-medium text-[#10243A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Run Sync Check
            </button>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Automated background sheet refresh requires Google Workspace OAuth credentials. Configure endpoint notes in Data Connections.
          </p>
        </div>
      </div>

      {/* Sync History / Failed Logs */}
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
          Sync Attempt History & Failure Logs ({surveySyncLogs.length})
        </div>
        {surveySyncLogs.length === 0 ? (
          <div className="p-5 text-sm text-slate-500 dark:text-slate-400">
            No sync checks logged yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Timestamp</th>
                  <th className="px-4 py-2 text-left font-medium">Provider</th>
                  <th className="px-4 py-2 text-left font-medium">Status</th>
                  <th className="px-4 py-2 text-left font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#22364C]">
                {surveySyncLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="px-4 py-2 font-medium text-[#10243A] dark:text-white">{log.provider}</td>
                    <td className="px-4 py-2 font-mono text-xs text-amber-600 dark:text-amber-400">
                      {log.status}
                    </td>
                    <td className="px-4 py-2 text-xs text-slate-600 dark:text-slate-400">{log.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

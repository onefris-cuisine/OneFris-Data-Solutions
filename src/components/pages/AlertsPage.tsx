import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  MessageSquare,
  Play,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AlertMetric, EarlyWarningAlert, RiskSeverity } from '../../types';
import { scanEarlyWarningRisks } from '../../utils/intelligence';
import { formatDateTime } from '../../utils/formatters';

const METRIC_LABELS: Record<AlertMetric, string> = {
  missing_pct: 'Missing Cell % Above',
  duplicate_count: 'Duplicate Rows Above',
  row_count_below: 'Row Count Below',
  numeric_mean_above: 'Column Mean Above',
  numeric_mean_below: 'Column Mean Below',
};

const SEVERITY_STYLE: Record<RiskSeverity, string> = {
  low: 'text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600',
  medium: 'text-amber-700 dark:text-amber-400 border-amber-400/60',
  high: 'text-orange-700 dark:text-orange-400 border-orange-400/70',
  critical: 'text-rose-700 dark:text-rose-400 border-rose-500',
};

export const AlertsPage: React.FC = () => {
  const {
    datasets,
    meIndicators,
    meThresholds,
    syncRunLogs,
    riskAlerts,
    mergeRiskAlerts,
    updateRiskAlert,
    addRiskAlertComment,
    deleteRiskAlert,
    alertRules,
    notifications,
    unreadAlertsCount,
    addAlertRule,
    toggleAlertRule,
    deleteAlertRule,
    evaluateAlertRules,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    settings,
    updateSettings,
    notify,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'early_warning' | 'threshold_rules'>('early_warning');
  const [severityFilter, setSeverityFilter] = useState<'all' | RiskSeverity>('all');
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  // Threshold rules state
  const [name, setName] = useState('');
  const [datasetId, setDatasetId] = useState('');
  const [metric, setMetric] = useState<AlertMetric>('missing_pct');
  const [column, setColumn] = useState('');
  const [threshold, setThreshold] = useState('10');
  const [frequency, setFrequency] = useState<'realtime' | 'daily' | 'weekly'>('daily');
  const [responsiblePerson, setResponsiblePerson] = useState('');
  const [emailInput, setEmailInput] = useState(settings.emailAlertsRecipient ?? '');

  const effDatasetId = datasets.some((d) => d.id === datasetId) ? datasetId : datasets[0]?.id ?? '';
  const selectedDataset = useMemo(
    () => datasets.find((d) => d.id === effDatasetId) ?? null,
    [datasets, effDatasetId]
  );
  const numericCols = useMemo(
    () => (selectedDataset ? selectedDataset.columns.filter((c) => c.type === 'number').map((c) => c.name) : []),
    [selectedDataset]
  );
  const needsColumn = metric === 'numeric_mean_above' || metric === 'numeric_mean_below';

  const filteredRisks = useMemo(() => {
    const rank: Record<RiskSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    return riskAlerts
      .filter((a) => severityFilter === 'all' || a.severity === severityFilter)
      .sort((a, b) => rank[a.severity] - rank[b.severity]);
  }, [riskAlerts, severityFilter]);

  const handleScanRisks = () => {
    const detected = scanEarlyWarningRisks({
      datasets,
      indicators: meIndicators,
      thresholds: meThresholds,
      syncRunLogs,
    });
    const added = mergeRiskAlerts(detected);
    notify(
      added > 0 ? 'warning' : 'success',
      added > 0 ? `${added} new early warning(s) flagged` : 'Early warning scan complete',
      `${detected.length} active signal(s) checked across M&E indicators, datasets, budgets, and sync logs.`
    );
  };

  const handlePostComment = (alertId: string) => {
    const txt = (commentDrafts[alertId] || '').trim();
    if (!txt) return;
    addRiskAlertComment(alertId, 'Management Reviewer', txt);
    setCommentDrafts((prev) => ({ ...prev, [alertId]: '' }));
    notify('success', 'Comment added', 'Audit note attached to alert record.');
  };

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effDatasetId || !name.trim()) {
      notify('error', 'Missing fields', 'Provide a rule name and select a dataset.');
      return;
    }
    const threshNum = Number(threshold);
    if (!Number.isFinite(threshNum)) {
      notify('error', 'Invalid threshold', 'Threshold must be a valid number.');
      return;
    }
    if (needsColumn && !numericCols.includes(column)) {
      notify('error', 'Column required', 'Select a numeric column for mean threshold alerts.');
      return;
    }
    addAlertRule({
      name: name.trim(),
      datasetId: effDatasetId,
      metric,
      column: needsColumn ? column : undefined,
      threshold: threshNum,
      frequency,
      responsiblePerson: responsiblePerson.trim() || 'M&E Lead',
      enabled: true,
    });
    setName('');
    notify('success', 'Alert rule created', 'Run "Evaluate Rules Now" to test against current data.');
  };

  const handleEvaluate = () => {
    const triggered = evaluateAlertRules();
    notify(
      triggered > 0 ? 'warning' : 'success',
      triggered > 0 ? `${triggered} alert(s) triggered` : 'All rules passed',
      triggered > 0
        ? 'New notifications added to the inbox below.'
        : 'No enabled alert rules crossed their configured thresholds.'
    );
  };

  const handleSaveEmailConfig = () => {
    const clean = emailInput.trim();
    updateSettings({
      emailAlertsRecipient: clean,
      emailAlertsConfigured: Boolean(clean),
    });
    notify(
      'info',
      'Email alert preference saved',
      'Actual SMTP delivery requires a configured backend mail service; alerts remain active in-app.'
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Early Warning, Risks &amp; Alerts
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Detect indicator misses, budget/revenue anomalies, data quality drops, and sync failures with human verification workflows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('early_warning')}
              className={`rounded px-3 py-1.5 text-xs font-medium ${
                activeTab === 'early_warning' ? 'bg-[#10243A] text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Early Warning ({riskAlerts.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('threshold_rules')}
              className={`rounded px-3 py-1.5 text-xs font-medium ${
                activeTab === 'threshold_rules' ? 'bg-[#10243A] text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Threshold Rules ({unreadAlertsCount} unread)
            </button>
          </div>
          {activeTab === 'early_warning' ? (
            <button
              type="button"
              onClick={handleScanRisks}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-[#16A36A] px-3.5 text-xs font-medium text-white hover:bg-[#128A59]"
            >
              <ShieldAlert className="h-4 w-4" />
              Run Early Warning Scan
            </button>
          ) : (
            <button
              type="button"
              onClick={handleEvaluate}
              disabled={alertRules.length === 0}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-[#16A36A] px-3.5 text-xs font-medium text-white hover:bg-[#128A59] disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              Evaluate Rules Now
            </button>
          )}
        </div>
      </div>

      {activeTab === 'early_warning' ? (
        <div className="space-y-4">
          {/* Severity summary + filter */}
          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'critical', 'high', 'medium', 'low'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`rounded border px-3 py-1 text-xs font-medium capitalize ${
                  severityFilter === sev
                    ? 'border-[#10243A] bg-[#10243A] text-white'
                    : 'border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] text-slate-600 dark:text-slate-300'
                }`}
              >
                {sev} ({sev === 'all' ? riskAlerts.length : riskAlerts.filter((r) => r.severity === sev).length})
              </button>
            ))}
          </div>

          {filteredRisks.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-10 text-center space-y-2">
              <AlertTriangle className="h-6 w-6 mx-auto text-slate-400" />
              <div className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                No early warning alerts recorded
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Click &ldquo;Run Early Warning Scan&rdquo; to evaluate M&amp;E indicator gaps, budget overruns, revenue drops, missingness, and failed data syncs.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredRisks.map((alert) => (
                <article
                  key={alert.id}
                  className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3"
                >
                  <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wide">
                        <span className={`border rounded px-1.5 py-0.5 ${SEVERITY_STYLE[alert.severity]}`}>
                          {alert.severity}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {alert.category.replace('_', ' ')}
                        </span>
                        <span className={alert.evidenceState === 'verified_problem' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'}>
                          · {alert.evidenceState === 'verified_problem' ? 'Verified problem' : 'Detected anomaly (unverified)'}
                        </span>
                      </div>
                      <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                        {alert.title}
                      </h3>
                      <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {alert.supportingEvidence}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteRiskAlert(alert.id)}
                      aria-label="Delete risk alert"
                      className="self-start p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs border-t border-slate-100 dark:border-[#1C2F43] pt-2.5 text-slate-600 dark:text-slate-300">
                    <div>
                      <span className="font-semibold text-[#10243A] dark:text-slate-200">Recommended investigation: </span>
                      {alert.recommendedInvestigation}
                    </div>
                    <div>
                      <span className="font-semibold text-[#10243A] dark:text-slate-200">Suggested action: </span>
                      {alert.suggestedAction}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-[#1C2F43] text-xs">
                    <label className="space-y-1">
                      <span className="text-slate-500">Verification state</span>
                      <select
                        value={alert.evidenceState}
                        onChange={(e) =>
                          updateRiskAlert(alert.id, {
                            evidenceState: e.target.value as EarlyWarningAlert['evidenceState'],
                          })
                        }
                        className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
                      >
                        <option value="detected_anomaly">Detected anomaly</option>
                        <option value="verified_problem">Verified problem</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Status</span>
                      <select
                        value={alert.status}
                        onChange={(e) =>
                          updateRiskAlert(alert.id, {
                            status: e.target.value as EarlyWarningAlert['status'],
                          })
                        }
                        className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
                      >
                        <option value="open">Open</option>
                        <option value="investigating">Investigating</option>
                        <option value="mitigated">Mitigated</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Assigned officer / dept</span>
                      <input
                        value={alert.assignedTo}
                        onChange={(e) => updateRiskAlert(alert.id, { assignedTo: e.target.value })}
                        className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
                      />
                    </label>
                  </div>

                  {/* Comments thread */}
                  <div className="space-y-2 border-t border-slate-100 dark:border-[#1C2F43] pt-2.5">
                    {alert.comments.length > 0 && (
                      <div className="space-y-1.5">
                        {alert.comments.map((c) => (
                          <div key={c.id} className="rounded bg-[#F4F6F8]/80 dark:bg-[#0B1520] px-2.5 py-1.5 text-xs">
                            <span className="font-semibold text-[#10243A] dark:text-slate-200">{c.author}</span>
                            <span className="text-slate-400 ml-1.5 text-[11px]">{formatDateTime(c.timestamp)}</span>
                            <div className="mt-0.5 text-slate-600 dark:text-slate-300">{c.text}</div>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <MessageSquare className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <input
                        value={commentDrafts[alert.id] || ''}
                        onChange={(e) => setCommentDrafts((p) => ({ ...p, [alert.id]: e.target.value }))}
                        placeholder="Add verification note or follow-up comment..."
                        className="h-8 flex-1 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handlePostComment(alert.id)}
                        className="h-8 rounded border border-slate-200 dark:border-[#2A4159] px-3 text-xs font-medium text-[#10243A] dark:text-slate-200 hover:border-[#16A36A]"
                      >
                        Post
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Existing Threshold Rules & Notification Inbox */
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleCreateRule}
              className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3"
            >
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                New Threshold Rule
              </h2>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Rule Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., High Missingness Warning"
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Dataset</label>
                <select
                  value={effDatasetId}
                  onChange={(e) => setDatasetId(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                >
                  {datasets.length === 0 && <option value="">Import a dataset first</option>}
                  {datasets.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Condition Metric</label>
                <select
                  value={metric}
                  onChange={(e) => setMetric(e.target.value as AlertMetric)}
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                >
                  {Object.entries(METRIC_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              {needsColumn && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Target Numeric Column
                  </label>
                  <select
                    value={column}
                    onChange={(e) => setColumn(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                  >
                    <option value="">Select column...</option>
                    {numericCols.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Threshold</label>
                  <input
                    type="number"
                    step="any"
                    value={threshold}
                    onChange={(e) => setThreshold(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Cadence</label>
                  <select
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as 'realtime' | 'daily' | 'weekly')}
                    className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                  >
                    <option value="realtime">Realtime</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Responsible Officer
                </label>
                <input
                  type="text"
                  value={responsiblePerson}
                  onChange={(e) => setResponsiblePerson(e.target.value)}
                  placeholder="e.g., Data Quality Manager"
                  className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={datasets.length === 0}
                className="w-full h-9 inline-flex items-center justify-center gap-2 rounded-md bg-[#10243A] dark:bg-[#16A36A] text-sm font-medium text-white hover:opacity-95 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                Add Alert Rule
              </button>
            </form>

            <div className="lg:col-span-8 space-y-5">
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
                  Configured Alert Rules ({alertRules.length})
                </div>
                {alertRules.length === 0 ? (
                  <div className="p-5 text-sm text-slate-500 dark:text-slate-400">
                    No threshold rules created yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-[#22364C]">
                    {alertRules.map((rule) => {
                      const ds = datasets.find((d) => d.id === rule.datasetId);
                      return (
                        <div key={rule.id} className="px-4 py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#10243A] dark:text-white">{rule.name}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {ds?.name ?? 'Deleted dataset'} · {METRIC_LABELS[rule.metric]}
                              {rule.column ? ` (${rule.column})` : ''} <span className="font-mono">{rule.threshold}</span> · {rule.frequency} · {rule.responsiblePerson}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleAlertRule(rule.id)}
                              className={`h-7 px-2.5 rounded text-xs font-medium border ${
                                rule.enabled
                                  ? 'border-[#16A36A] text-[#16A36A] bg-[#16A36A]/5'
                                  : 'border-slate-300 dark:border-[#22364C] text-slate-500'
                              }`}
                            >
                              {rule.enabled ? 'Enabled' : 'Paused'}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteAlertRule(rule.id)}
                              aria-label="Delete rule"
                              className="p-1.5 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#10243A] dark:text-white">
                    <Bell className="h-4 w-4 text-[#16A36A]" />
                    Notification History ({notifications.length})
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      disabled={unreadAlertsCount === 0}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#16A36A] hover:underline disabled:opacity-40"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Mark all read
                    </button>
                    <button
                      type="button"
                      onClick={clearNotifications}
                      disabled={notifications.length === 0}
                      className="text-xs text-slate-500 hover:text-red-600 disabled:opacity-40"
                    >
                      Clear all
                    </button>
                  </div>
                </div>
                {notifications.length === 0 ? (
                  <div className="p-5 text-sm text-slate-500 dark:text-slate-400">
                    No notifications triggered yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-[#22364C]">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`px-4 py-3 flex items-start justify-between gap-3 ${
                          n.read ? 'opacity-70' : 'bg-[#16A36A]/[0.03]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#10243A] dark:text-white">
                            {n.title}{' '}
                            <span className="text-xs font-mono font-normal text-slate-500">
                              · {n.severity.toUpperCase()} · {formatDateTime(n.createdAt)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{n.message}</div>
                        </div>
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => markNotificationRead(n.id)}
                            className="text-xs font-medium text-[#16A36A] hover:underline shrink-0"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-2.5">
            <div className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Email Delivery Readiness (Optional Backend Integration)
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Store a target recipient address for future SMTP/webhook dispatch. Outbound emails are NOT sent from the browser in this local workspace.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 max-w-lg">
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="alerts@organization.org"
                className="flex-1 h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-3 text-sm"
              />
              <button
                type="button"
                onClick={handleSaveEmailConfig}
                className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] px-3.5 text-sm font-medium text-[#10243A] dark:text-white hover:bg-slate-50 dark:hover:bg-white/5"
              >
                Save Preference
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

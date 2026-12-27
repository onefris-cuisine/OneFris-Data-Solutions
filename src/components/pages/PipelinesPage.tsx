import React, { useState } from 'react';
import {
  Copy,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Workflow,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { formatDateTime, generateId } from '../../utils/formatters';
import type {
  ConnectionProviderId,
  DataPipeline,
  PipelineStep,
  PipelineStepType,
  SyncJob,
} from '../../types';

const DEFAULT_STEPS: Array<{ type: PipelineStepType; label: string }> = [
  { type: 'validate', label: 'Validate schema & missing counts' },
  { type: 'deduplicate', label: 'Remove duplicate records' },
  { type: 'trim_whitespace', label: 'Trim whitespace on text cells' },
  { type: 'fill_numeric_missing_zero', label: 'Fill missing numeric values with 0' },
  { type: 'compute_stats', label: 'Compute descriptive statistics' },
  { type: 'publish_report_entry', label: 'Record report summary entry' },
];

export const PipelinesPage: React.FC = () => {
  const {
    datasets,
    connections,
    syncJobs,
    syncRunLogs,
    createSyncJob,
    updateSyncJob,
    deleteSyncJob,
    recordSyncRun,
    enqueueOfflineAction,
    pipelines,
    pipelineLogs,
    savePipeline,
    deletePipeline,
    duplicatePipeline,
    executePipeline,
  } = useApp();
  const isOnline = useOnlineStatus();

  const [tab, setTab] = useState<'pipelines' | 'sync'>('pipelines');

  // Sync job form state
  const [jobName, setJobName] = useState('');
  const [jobProvider, setJobProvider] = useState<ConnectionProviderId>('kobotoolbox');
  const [jobExternalId, setJobExternalId] = useState('');
  const [jobSchedule, setJobSchedule] = useState<SyncJob['schedule']>('daily');
  const [jobMode, setJobMode] = useState<SyncJob['mode']>('incremental');
  const [jobIdCol, setJobIdCol] = useState('_id');

  // Pipeline form state
  const [pipeName, setPipeName] = useState('');
  const [pipeDatasetId, setPipeDatasetId] = useState(datasets[0]?.id ?? '');
  const [pipeSchedule, setPipeSchedule] = useState<DataPipeline['schedule']>('manual');
  const [pipeTriggerOnSync, setPipeTriggerOnSync] = useState(true);
  const [selectedStepTypes, setSelectedStepTypes] = useState<PipelineStepType[]>([
    'validate',
    'deduplicate',
    'trim_whitespace',
    'compute_stats',
    'publish_report_entry',
  ]);
  const [lastFeedback, setLastFeedback] = useState<string>('');

  const handleCreateSyncJob = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jobName.trim() || !jobExternalId.trim()) return;
    createSyncJob({
      name: jobName.trim(),
      provider: jobProvider,
      externalId: jobExternalId.trim(),
      targetDatasetId: null,
      schedule: jobSchedule,
      mode: jobMode,
      recordIdColumn: jobIdCol.trim() || '_id',
      responsibleUser: 'Workspace Owner',
      paused: false,
    });
    setJobName('');
    setJobExternalId('');
    setLastFeedback('Sync schedule created.');
  };

  const handleRunSyncJob = (job: SyncJob) => {
    if (!isOnline) {
      enqueueOfflineAction({
        kind: 'sync_job',
        targetId: job.id,
        label: `Sync job: ${job.name}`,
      });
      updateSyncJob(job.id, { lastStatus: 'queued_offline', lastRunAt: new Date().toISOString() });
      recordSyncRun({
        jobId: job.id,
        provider: job.provider,
        targetName: job.name,
        mode: job.mode,
        status: 'queued_offline',
        newRecords: 0,
        updatedRecords: 0,
        skippedDuplicates: 0,
        message: 'Queued offline — will await manual retry after reconnecting.',
      });
      return;
    }

    // Honest manual trigger message: live pulls require opening the provider connector with active auth
    const message =
      'Scheduled sync runs require an active provider session (KoboToolbox vault token or Google sign-in). Open Data Connections to pull live rows.';
    recordSyncRun({
      jobId: job.id,
      provider: job.provider,
      targetName: job.name,
      mode: job.mode,
      status: 'failed',
      newRecords: 0,
      updatedRecords: 0,
      skippedDuplicates: 0,
      message,
    });
    updateSyncJob(job.id, { lastStatus: 'failed', lastRunAt: new Date().toISOString() });
    setLastFeedback(message);
  };

  const toggleStep = (t: PipelineStepType) => {
    setSelectedStepTypes((prev) =>
      prev.includes(t) ? prev.filter((item) => item !== t) : [...prev, t]
    );
  };

  const handleCreatePipeline = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pipeName.trim() || selectedStepTypes.length === 0) return;
    const steps: PipelineStep[] = DEFAULT_STEPS.filter((s) => selectedStepTypes.includes(s.type)).map(
      (s) => ({
        id: generateId('step'),
        type: s.type,
        label: s.label,
        enabled: true,
      })
    );
    savePipeline({
      id: generateId('pipe'),
      name: pipeName.trim(),
      sourceProvider: 'local_dataset',
      datasetId: pipeDatasetId || datasets[0]?.id || null,
      schedule: pipeSchedule,
      triggerOnSync: pipeTriggerOnSync,
      paused: false,
      steps,
      lastRunAt: null,
      lastStatus: 'never',
      createdAt: new Date().toISOString(),
    });
    setPipeName('');
    setLastFeedback('Data pipeline saved.');
  };

  const handleRunPipeline = (pipe: DataPipeline) => {
    const log = executePipeline(pipe.id);
    if (log) {
      setLastFeedback(`Pipeline "${pipe.name}" completed with status: ${log.status}.`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
          Sync &amp; Data Pipelines
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Automate repeatable cleaning, validation, statistical summaries, and scheduled external synchronization rules.
        </p>
      </div>

      {lastFeedback && (
        <div className="rounded-md border border-[#16A36A]/30 bg-[#16A36A]/10 px-3.5 py-2 text-xs text-[#10243A] dark:text-[#34D399]">
          {lastFeedback}
        </div>
      )}

      <div className="flex gap-2 border-b border-slate-200 pb-3 dark:border-[#22364C]">
        <button
          type="button"
          onClick={() => setTab('pipelines')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
            tab === 'pipelines'
              ? 'bg-[#10243A] text-white dark:bg-[#16A36A]'
              : 'text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-[#16273A]'
          }`}
        >
          <Workflow className="h-3.5 w-3.5" />
          Data Pipelines ({pipelines.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('sync')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
            tab === 'sync'
              ? 'bg-[#10243A] text-white dark:bg-[#16A36A]'
              : 'text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-[#16273A]'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          Automated Sync Schedules ({syncJobs.length})
        </button>
      </div>

      {tab === 'pipelines' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleCreatePipeline}
            className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 dark:border-[#22364C] dark:bg-[#101E2E]"
          >
            <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Create Transformation Pipeline
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Pipeline name</label>
                <input
                  type="text"
                  required
                  value={pipeName}
                  onChange={(e) => setPipeName(e.target.value)}
                  placeholder="Monthly Survey Cleaning Flow"
                  className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-3 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Target dataset</label>
                <select
                  value={pipeDatasetId}
                  onChange={(e) => setPipeDatasetId(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-2.5 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
                >
                  {datasets.length === 0 ? (
                    <option value="">No datasets loaded yet</option>
                  ) : (
                    datasets.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.rows.length} rows)
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Run schedule</label>
                <select
                  value={pipeSchedule}
                  onChange={(e) => setPipeSchedule(e.target.value as DataPipeline['schedule'])}
                  className="h-9 w-full rounded-md border border-slate-200 bg-[#F4F6F8] px-2.5 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
                >
                  <option value="manual">Manual</option>
                  <option value="hourly">Hourly</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                Pipeline Steps (executed in order)
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {DEFAULT_STEPS.map((step) => (
                  <label
                    key={step.type}
                    className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-[#F4F6F8]/60 px-3 py-2 text-xs dark:border-[#22364C] dark:bg-[#0B1520]"
                  >
                    <input
                      type="checkbox"
                      checked={selectedStepTypes.includes(step.type)}
                      onChange={() => toggleStep(step.type)}
                      className="rounded border-slate-300 accent-[#16A36A]"
                    />
                    <span>{step.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={pipeTriggerOnSync}
                  onChange={(e) => setPipeTriggerOnSync(e.target.checked)}
                  className="accent-[#16A36A]"
                />
                Flag for execution after source synchronization
              </label>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#16A36A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#128A59]"
              >
                <Plus className="h-3.5 w-3.5" />
                Save Pipeline
              </button>
            </div>
          </form>

          {/* Saved Pipelines */}
          <div className="space-y-3">
            {pipelines.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-[#2A4159]">
                No pipelines created yet. Save a workflow above to automate cleaning and summary stats on your datasets.
              </div>
            ) : (
              pipelines.map((pipe) => (
                <div
                  key={pipe.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-[#22364C] dark:bg-[#101E2E]"
                >
                  <div>
                    <div className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                      {pipe.name}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {pipe.steps.length} step(s) · {pipe.schedule} ·{' '}
                      {pipe.paused ? 'Paused' : pipe.lastStatus === 'never' ? 'Never run' : `Last: ${pipe.lastStatus}`}
                      {pipe.lastRunAt ? ` (${formatDateTime(pipe.lastRunAt)})` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={pipe.paused}
                      onClick={() => handleRunPipeline(pipe)}
                      className="inline-flex items-center gap-1 rounded-md bg-[#10243A] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 dark:bg-[#16A36A]"
                    >
                      <Play className="h-3 w-3" />
                      Run Now
                    </button>
                    <button
                      type="button"
                      onClick={() => savePipeline({ ...pipe, paused: !pipe.paused })}
                      className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-[#2A4159] dark:text-slate-300"
                      title={pipe.paused ? 'Resume pipeline' : 'Pause pipeline'}
                    >
                      <Pause className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicatePipeline(pipe.id)}
                      className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-[#2A4159] dark:text-slate-300"
                      title="Duplicate pipeline"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePipeline(pipe.id)}
                      className="rounded-md border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-800/60 dark:text-rose-400"
                      title="Delete pipeline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Execution Logs */}
          {pipelineLogs.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Recent Pipeline Runs
              </h3>
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white dark:divide-[#1C2F43] dark:border-[#22364C] dark:bg-[#101E2E]">
                {pipelineLogs.slice(0, 8).map((log) => (
                  <div key={log.id} className="space-y-1.5 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#10243A] dark:text-white">
                        {log.status === 'success' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A]" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
                        )}
                        {log.pipelineName}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                        {formatDateTime(log.timestamp)}
                      </span>
                    </div>
                    <ul className="space-y-0.5 pl-5 text-[11px] text-slate-600 dark:text-slate-300">
                      {log.stepResults.map((s, idx) => (
                        <li key={idx}>
                          <strong>{s.step}:</strong> {s.detail}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateSyncJob}
            className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 dark:border-[#22364C] dark:bg-[#101E2E]"
          >
            <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Register Automated Sync Schedule
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <input
                type="text"
                required
                value={jobName}
                onChange={(e) => setJobName(e.target.value)}
                placeholder="Job name (e.g. Daily Kobo Sync)"
                className="h-9 rounded-md border border-slate-200 bg-[#F4F6F8] px-3 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
              />
              <select
                value={jobProvider}
                onChange={(e) => setJobProvider(e.target.value as ConnectionProviderId)}
                className="h-9 rounded-md border border-slate-200 bg-[#F4F6F8] px-2.5 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
              >
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={jobExternalId}
                onChange={(e) => setJobExternalId(e.target.value)}
                placeholder="Form UID / Sheet ID / Endpoint"
                className="h-9 rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
              />
              <select
                value={jobSchedule}
                onChange={(e) => setJobSchedule(e.target.value as SyncJob['schedule'])}
                className="h-9 rounded-md border border-slate-200 bg-[#F4F6F8] px-2.5 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
              >
                <option value="manual">Manual</option>
                <option value="hourly">Hourly</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
              <select
                value={jobMode}
                onChange={(e) => setJobMode(e.target.value as SyncJob['mode'])}
                className="h-9 rounded-md border border-slate-200 bg-[#F4F6F8] px-2.5 text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
              >
                <option value="incremental">Incremental (deduplicated)</option>
                <option value="full_refresh">Full refresh</option>
              </select>
              <input
                type="text"
                value={jobIdCol}
                onChange={(e) => setJobIdCol(e.target.value)}
                placeholder="Unique ID column (_id)"
                className="h-9 rounded-md border border-slate-200 bg-[#F4F6F8] px-3 font-mono text-xs dark:border-[#2A4159] dark:bg-[#0B1520]"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#16A36A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#128A59]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Sync Job
              </button>
            </div>
          </form>

          {syncJobs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-[#2A4159]">
              No sync schedules registered yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white dark:divide-[#1C2F43] dark:border-[#22364C] dark:bg-[#101E2E]">
              {syncJobs.map((job) => (
                <div key={job.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
                  <div>
                    <div className="font-semibold text-[#10243A] dark:text-white">{job.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {job.provider} · {job.schedule} · {job.mode} · ID col: <code>{job.recordIdColumn}</code> ·{' '}
                      {job.paused ? 'Paused' : `Last: ${job.lastStatus}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRunSyncJob(job)}
                      className="inline-flex items-center gap-1 rounded-md bg-[#10243A] px-3 py-1.5 text-xs font-medium text-white dark:bg-[#16A36A]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Run Now
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSyncJob(job.id, { paused: !job.paused })}
                      className="rounded-md border border-slate-200 p-1.5 dark:border-[#2A4159]"
                      title={job.paused ? 'Resume' : 'Pause'}
                    >
                      <Pause className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSyncJob(job.id)}
                      className="rounded-md border border-rose-200 p-1.5 text-rose-600 dark:border-rose-800/60"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {syncRunLogs.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#22364C] dark:bg-[#101E2E]">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-[#1C2F43]">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-[#16273A]">
                  <tr>
                    <th className="px-4 py-2.5">Target</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Counts</th>
                    <th className="px-4 py-2.5">Detail</th>
                    <th className="px-4 py-2.5">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                  {syncRunLogs.slice(0, 12).map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2 font-medium">{l.targetName}</td>
                      <td className="px-4 py-2 font-mono text-[11px]">{l.status}</td>
                      <td className="px-4 py-2 font-mono text-[11px] tabular-nums">
                        +{l.newRecords} / ~{l.updatedRecords} / skip {l.skippedDuplicates}
                      </td>
                      <td className="max-w-xs truncate px-4 py-2 text-slate-500">{l.message}</td>
                      <td className="whitespace-nowrap px-4 py-2 font-mono text-[10px] text-slate-500 tabular-nums">
                        {formatDateTime(l.timestamp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

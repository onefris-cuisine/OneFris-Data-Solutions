import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { runDecisionSupportAi } from '../../services/aiService';
import type { RecommendationDecision, StrategicRecommendation } from '../../types';
import { buildLocalRecommendations } from '../../utils/intelligence';
import { formatDateTime, generateId } from '../../utils/formatters';
import { EmptyState } from '../layout/EmptyState';

const DECISION_STYLE: Record<RecommendationDecision, string> = {
  pending: 'text-slate-600 dark:text-slate-300',
  accepted: 'text-[#16A36A]',
  rejected: 'text-rose-600 dark:text-rose-400',
  modified: 'text-sky-700 dark:text-sky-400',
  deferred: 'text-amber-700 dark:text-amber-400',
};

export const DecisionSupportPage: React.FC = () => {
  const {
    datasets,
    meIndicators,
    meThresholds,
    recommendations,
    addRecommendations,
    decideRecommendation,
    deleteRecommendation,
    setActiveRoute,
    loadSampleData,
    settings,
    logAudit,
    notify,
  } = useApp();
  const allowAi = settings.allowExternalAi !== false;

  const [question, setQuestion] = useState(
    'What are the top data quality risks, M&E performance shortfalls, equity disparities, and strategic priorities?'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [executiveSummary, setExecutiveSummary] = useState<string | null>(null);
  const [decisionFilter, setDecisionFilter] = useState<'all' | RecommendationDecision>('all');

  const [activeDecision, setActiveDecision] = useState<{
    rec: StrategicRecommendation;
    action: Exclude<RecommendationDecision, 'pending'>;
    reason: string;
    modifiedIntervention: string;
  } | null>(null);

  const filteredRecs = useMemo(() => {
    if (decisionFilter === 'all') return recommendations;
    return recommendations.filter((r) => r.decision === decisionFilter);
  }, [recommendations, decisionFilter]);

  const handleGenerateLocal = () => {
    const incoming = buildLocalRecommendations(datasets, meIndicators, meThresholds);
    if (incoming.length === 0) {
      notify(
        'info',
        'No urgent gaps detected',
        'Add M&E indicators or datasets with statistically significant disparities to generate local recommendations.'
      );
      return;
    }
    const existingKeys = new Set(recommendations.map((r) => `${r.sourceRef}|${r.problemOrOpportunity}`));
    const fresh = incoming.filter((r) => !existingKeys.has(`${r.sourceRef}|${r.problemOrOpportunity}`));
    if (fresh.length === 0) {
      notify('info', 'Up to date', 'All currently detected rule-based recommendations are already tracked.');
      return;
    }
    addRecommendations(fresh);
    notify('success', `${fresh.length} recommendation(s) added`, 'Generated locally from M&E targets and statistical tests.');
  };

  const handleRunAdvisory = async () => {
    setError(null);
    if (!allowAi) {
      setError('External AI calls are disabled in Security & Audit settings.');
      return;
    }
    if (!question.trim()) return;

    setLoading(true);
    try {
      const workspaceSnapshot = datasets.map((d) => ({
        name: d.name,
        rows: d.rows.length,
        columns: d.columns.map((c) => ({ name: c.name, type: c.type, missing: c.missingCount })),
        missingTotal: d.missingTotal,
        duplicateCount: d.duplicateCount,
        sampleRows: d.rows.slice(0, 8),
      }));
      const res = await runDecisionSupportAi(question.trim(), workspaceSnapshot);
      setExecutiveSummary(res.executiveSummary);

      const mapped: StrategicRecommendation[] = res.recommendations.map((rec) => ({
        id: generateId('rec'),
        sourceType: 'ai_advisory',
        problemOrOpportunity: rec.issue,
        evidence: rec.evidence,
        sourceRef: rec.source,
        intervention: rec.suggestedInvestigation,
        expectedOutcome: rec.possibleExplanation,
        timeframe: 'To be confirmed by management',
        responsibleDepartment: 'Assign department',
        resourcesRequired: 'Assess during management review',
        suggestedIndicator: 'Define KPI upon approval',
        risksAndAssumptions: rec.confidenceAndLimitations,
        confidenceLevel: 'medium',
        evidenceStrength: `AI-assisted advisory (${res.model})`,
        decision: 'pending',
        decisionReason: '',
        createdAt: res.timestamp,
      }));
      addRecommendations(mapped);
      logAudit({
        category: 'ai',
        action: 'AI Decision Support query',
        actor: 'Local User',
        target: `${datasets.length} dataset(s)`,
        details: `Generated ${mapped.length} traceable recommendation(s) for human review`,
      });
      notify('success', 'Advisory recommendations added', 'All items require explicit management review.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Decision Support AI.';
      setError(msg);
      notify('error', 'Advisory failed', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmDecision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDecision) return;
    if (!activeDecision.reason.trim()) {
      notify('warning', 'Decision reason required', 'Record a brief justification for the governance audit trail.');
      return;
    }
    decideRecommendation(
      activeDecision.rec.id,
      activeDecision.action,
      activeDecision.reason.trim(),
      activeDecision.action === 'modified' ? activeDecision.modifiedIntervention.trim() : undefined
    );
    notify(
      'success',
      `Recommendation ${activeDecision.action}`,
      'Decision and rationale logged in the audit trail.'
    );
    setActiveDecision(null);
  };

  if (datasets.length === 0 && meIndicators.length === 0 && recommendations.length === 0) {
    return (
      <EmptyState
        icon={Compass}
        title="No workspace evidence to evaluate"
        description="Import datasets, add M&E indicators, or load the sample survey dataset to surface traceable strategic recommendations."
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
            Strategic Decision-Support Engine
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Evidence-linked recommendations requiring explicit human approval (accept, modify, defer, or reject) with full audit history.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateLocal}
          className="inline-flex h-9 items-center gap-2 self-start lg:self-auto rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3.5 text-xs font-medium text-[#10243A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#16A36A]" />
          Scan Local M&amp;E &amp; Dataset Gaps
        </button>
      </div>

      {/* Advisory composer */}
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            AI Executive Advisory (Human-in-the-Loop)
          </h2>
          {!allowAi && (
            <button
              type="button"
              onClick={() => setActiveRoute('security')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 hover:underline"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              External AI Disabled
            </button>
          )}
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Describe a strategic decision, budget concern, or coverage question..."
            className="flex-1 h-10 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm"
          />
          <button
            type="button"
            onClick={() => void handleRunAdvisory()}
            disabled={loading || !allowAi || datasets.length === 0}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#16A36A] px-4 text-xs font-medium text-white hover:bg-[#128A59] disabled:opacity-50 whitespace-nowrap"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Generate Recommendations
          </button>
        </div>
        {error && (
          <div className="rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}
        {executiveSummary && (
          <div className="rounded-md border border-slate-200 dark:border-[#22364C] bg-[#F4F6F8]/70 dark:bg-[#0B1520] p-3 text-xs leading-relaxed text-[#172B3A] dark:text-slate-200">
            <span className="font-semibold text-[#10243A] dark:text-white mr-1">Summary:</span>
            {executiveSummary}
          </div>
        )}
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'accepted', 'modified', 'deferred', 'rejected'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setDecisionFilter(st)}
              className={`rounded border px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                decisionFilter === st
                  ? 'border-[#10243A] bg-[#10243A] text-white'
                  : 'border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] text-slate-600 dark:text-slate-300'
              }`}
            >
              {st} ({st === 'all' ? recommendations.length : recommendations.filter((r) => r.decision === st).length})
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          OneFris DataLab never executes decisions autonomously.
        </span>
      </div>

      {/* 10-field traceable recommendation cards */}
      {filteredRecs.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-10 text-center space-y-2">
          <AlertTriangle className="h-6 w-6 mx-auto text-slate-400" />
          <div className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
            No recommendations in this view
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click &ldquo;Scan Local M&amp;E &amp; Dataset Gaps&rdquo; or run AI Executive Advisory above.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRecs.map((rec) => (
            <article
              key={rec.id}
              className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {rec.sourceType.replace('_', ' ')} · Confidence: {rec.confidenceLevel.toUpperCase()} ·{' '}
                    <span className={DECISION_STYLE[rec.decision]}>
                      {rec.decision.toUpperCase()}
                    </span>
                  </div>
                  <h3 className="mt-1 font-display text-base font-semibold text-[#10243A] dark:text-white">
                    {rec.problemOrOpportunity}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => deleteRecommendation(rec.id)}
                  aria-label="Delete recommendation"
                  className="self-start p-1 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <dl className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs border-t border-slate-100 dark:border-[#1C2F43] pt-3">
                <div>
                  <dt className="font-semibold text-[#10243A] dark:text-slate-200">Evidence &amp; source</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300">{rec.evidence}</dd>
                  <dd className="mt-0.5 font-mono text-[11px] text-[#16A36A]">{rec.sourceRef}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#10243A] dark:text-slate-200">Recommended intervention</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300">{rec.intervention}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#10243A] dark:text-slate-200">Expected outcome</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300">{rec.expectedOutcome}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#10243A] dark:text-slate-200">Timeframe &amp; Department</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300">
                    {rec.timeframe} · {rec.responsibleDepartment}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#10243A] dark:text-slate-200">Resources &amp; Indicator</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300">
                    {rec.resourcesRequired} · Track: <span className="font-medium">{rec.suggestedIndicator}</span>
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[#10243A] dark:text-slate-200">Risks, assumptions &amp; strength</dt>
                  <dd className="mt-0.5 text-slate-600 dark:text-slate-300">{rec.risksAndAssumptions}</dd>
                  <dd className="mt-0.5 text-[11px] text-slate-500">{rec.evidenceStrength}</dd>
                </div>
              </dl>

              {rec.decision !== 'pending' && (
                <div className="rounded border border-slate-200 dark:border-[#22364C] bg-[#F4F6F8]/70 dark:bg-[#0B1520] px-3 py-2 text-xs flex items-start gap-2">
                  <CheckCircle2 className={`h-4 w-4 shrink-0 mt-0.5 ${DECISION_STYLE[rec.decision]}`} />
                  <div>
                    <span className="font-semibold capitalize">{rec.decision}</span>
                    {rec.decidedAt ? ` on ${formatDateTime(rec.decidedAt)}` : ''}: {rec.decisionReason}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-[#1C2F43] pt-3">
                {(['accepted', 'modified', 'deferred', 'rejected'] as const).map((action) => (
                  <button
                    key={action}
                    type="button"
                    onClick={() =>
                      setActiveDecision({
                        rec,
                        action,
                        reason: '',
                        modifiedIntervention: rec.intervention,
                      })
                    }
                    className={`rounded border px-3 py-1 text-xs font-medium capitalize transition-colors ${
                      action === 'accepted'
                        ? 'border-[#16A36A] text-[#16A36A] hover:bg-[#16A36A] hover:text-white'
                        : action === 'rejected'
                          ? 'border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white'
                          : 'border-slate-200 dark:border-[#2A4159] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5'
                    }`}
                  >
                    {action === 'accepted'
                      ? 'Accept'
                      : action === 'modified'
                        ? 'Modify'
                        : action === 'deferred'
                          ? 'Defer'
                          : 'Reject'}
                  </button>
                ))}
                <span className="ml-auto text-[11px] text-slate-400 font-mono">
                  Created {formatDateTime(rec.createdAt)}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Decision Reason Modal */}
      {activeDecision && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleConfirmDecision}
            className="w-full max-w-lg rounded-lg border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold capitalize text-[#10243A] dark:text-white">
                {activeDecision.action} Recommendation
              </h2>
              <button type="button" onClick={() => setActiveDecision(null)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {activeDecision.rec.problemOrOpportunity}
            </p>
            {activeDecision.action === 'modified' && (
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-[#10243A] dark:text-slate-200">
                  Modified intervention
                </span>
                <textarea
                  rows={3}
                  value={activeDecision.modifiedIntervention}
                  onChange={(e) =>
                    setActiveDecision({ ...activeDecision, modifiedIntervention: e.target.value })
                  }
                  className="w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] p-2.5"
                />
              </label>
            )}
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-[#10243A] dark:text-slate-200">
                Recorded decision reason (required) *
              </span>
              <textarea
                required
                rows={3}
                value={activeDecision.reason}
                onChange={(e) => setActiveDecision({ ...activeDecision, reason: e.target.value })}
                placeholder="Document management rationale, constraints, or conditions for audit trail..."
                className="w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] p-2.5"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveDecision(null)}
                className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] px-3 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-md bg-[#10243A] dark:bg-[#16A36A] px-4 text-xs font-medium text-white"
              >
                Record Decision
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

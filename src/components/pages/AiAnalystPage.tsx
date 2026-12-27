import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  FileText,
  History,
  LayoutDashboard,
  Lightbulb,
  Loader2,
  MessageSquareText,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { checkAiStatus } from '../../services/aiService';
import { runAnalystV2 } from '../../services/intelligenceAiService';
import type {
  AiAnalysisRecord,
  AiAnalysisSessionMessage,
  AutomatedInsight,
  InsightCategory,
} from '../../types';
import { buildDatasetAiContext } from '../../utils/statistics';
import {
  buildAnalystComputationTables,
  discoverDatasetInsights,
} from '../../utils/intelligence';
import { formatDateTime, generateId } from '../../utils/formatters';
import { EmptyState } from '../layout/EmptyState';
import { ChartRenderer } from '../charts/ChartRenderer';

const SUGGESTED_QUESTIONS = [
  'What are the major findings in this dataset?',
  'Compare performance across groups in this dataset.',
  'What factors are associated with the primary numeric outcome?',
  'Identify unusual observations and outliers.',
  'Highlight missing data, duplicates, and quality limitations.',
  'Recommend appropriate charts and follow-up analyses.',
];

const CATEGORY_LABELS: Record<'all' | InsightCategory, string> = {
  all: 'All findings',
  trend: 'Trends',
  outlier: 'Outliers',
  missing_data: 'Missing data',
  geographic: 'Geographic',
  demographic: 'Demographic',
  correlation: 'Correlations',
  data_quality: 'Data quality',
  anomaly: 'Anomalies',
};

export const AiAnalystPage: React.FC = () => {
  const {
    datasets,
    activeDataset,
    setActiveDatasetId,
    setActiveRoute,
    loadSampleData,
    settings,
    notify,
    meIndicators,
    knowledgeDocs,
    aiHistory,
    saveAiHistoryRecord,
    deleteAiHistoryRecord,
    savedInsights,
    upsertInsight,
    toggleInsightPin,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'analyst' | 'discovery'>('analyst');
  const [sessionId, setSessionId] = useState<string>(() => generateId('aisess'));
  const [sessionTitle, setSessionTitle] = useState<string>('');
  const [messages, setMessages] = useState<AiAnalysisSessionMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [aiStatus, setAiStatus] = useState<{
    checked: boolean;
    configured: boolean;
    model: string;
  }>({ checked: false, configured: false, model: 'gemini-helium' });

  const [categoryFilter, setCategoryFilter] = useState<'all' | InsightCategory>('all');
  const [discoveryVersion, setDiscoveryVersion] = useState(0);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let mounted = true;
    checkAiStatus().then((status) => {
      if (mounted) {
        setAiStatus({
          checked: true,
          configured: status.configured,
          model: status.model,
        });
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const contextPreview = useMemo(() => {
    if (!activeDataset) return null;
    return buildDatasetAiContext(activeDataset);
  }, [activeDataset]);

  const discoveredInsights = useMemo(() => {
    if (!activeDataset) return [] as AutomatedInsight[];
    // discoveryVersion forces re-computation on explicit refresh
    void discoveryVersion;
    const computed = discoverDatasetInsights(activeDataset);
    const savedById = new Map(savedInsights.map((s) => [s.id, s]));
    return computed.map((ins) => {
      const existing = savedById.get(ins.id);
      return existing
        ? {
            ...ins,
            pinnedToDashboard: existing.pinnedToDashboard,
            pinnedToReport: existing.pinnedToReport,
          }
        : ins;
    });
  }, [activeDataset, savedInsights, discoveryVersion]);

  const filteredInsights = useMemo(() => {
    if (categoryFilter === 'all') return discoveredInsights;
    return discoveredInsights.filter((i) => i.category === categoryFilter);
  }, [discoveredInsights, categoryFilter]);

  const persistSession = (nextMessages: AiAnalysisSessionMessage[], titleSeed?: string) => {
    if (!activeDataset || nextMessages.length === 0) return;
    const now = new Date().toISOString();
    const resolvedTitle =
      sessionTitle ||
      (titleSeed ? titleSeed.slice(0, 68) : `${activeDataset.name} analysis`);
    if (!sessionTitle && titleSeed) setSessionTitle(resolvedTitle);
    const record: AiAnalysisRecord = {
      id: sessionId,
      title: resolvedTitle,
      datasetId: activeDataset.id,
      datasetName: activeDataset.name,
      messages: nextMessages,
      createdAt:
        aiHistory.find((h) => h.id === sessionId)?.createdAt || now,
      updatedAt: now,
    };
    saveAiHistoryRecord(record);
  };

  const handleNewSession = () => {
    setSessionId(generateId('aisess'));
    setSessionTitle('');
    setMessages([]);
    setInput('');
  };

  const handleLoadSession = (rec: AiAnalysisRecord) => {
    setSessionId(rec.id);
    setSessionTitle(rec.title);
    setMessages(rec.messages);
    if (rec.datasetId && datasets.some((d) => d.id === rec.datasetId)) {
      setActiveDatasetId(rec.datasetId);
    }
    setActiveTab('analyst');
  };

  const handleSend = async (promptText?: string) => {
    if (!activeDataset || sending) return;
    const question = (promptText ?? input).trim();
    if (!question) return;

    const userMsg: AiAnalysisSessionMessage = {
      id: generateId('msg'),
      role: 'user',
      content: question,
      timestamp: new Date().toISOString(),
    };

    if (settings.allowExternalAi === false) {
      const blockedMsg: AiAnalysisSessionMessage = {
        id: generateId('msg'),
        role: 'error',
        content:
          'External AI processing is currently disabled in Security & Audit settings. Enable it there before querying the AI Data Analyst. Automated Data Discovery continues to run locally without external API calls.',
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg, blockedMsg]);
      notify('warning', 'External AI disabled', 'Update consent in Security & Audit.');
      return;
    }

    const historyTurns = messages
      .filter((m): m is AiAnalysisSessionMessage & { role: 'user' | 'assistant' } => m.role !== 'error')
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    const nextWithUser = [...messages, userMsg];
    setMessages(nextWithUser);
    if (!promptText) setInput('');
    setSending(true);

    try {
      const computed = buildAnalystComputationTables(activeDataset, question);
      const meContext = meIndicators.slice(0, 12).map((i) => ({
        code: i.code,
        name: i.name,
        baseline: i.baseline,
        target: i.target,
        actual: i.actual,
        unit: i.unit,
        period: i.reportingPeriod,
        department: i.department,
      }));
      const knowledgeExcerpts = knowledgeDocs.slice(0, 4).map((d) => ({
        name: d.name,
        category: d.category,
        excerpt: d.extractedText.slice(0, 600),
      }));

      const response = await runAnalystV2({
        dataset: activeDataset,
        question,
        computedTables: computed.tables,
        meContext: meContext.length > 0 ? meContext : undefined,
        knowledgeExcerpts: knowledgeExcerpts.length > 0 ? knowledgeExcerpts : undefined,
        history: historyTurns,
      });

      const assistantMsg: AiAnalysisSessionMessage = {
        id: generateId('msg'),
        role: 'assistant',
        content: response.answer,
        timestamp: response.timestamp,
        model: response.model,
        methodExplanation: response.methodExplanation,
        variablesUsed:
          response.variablesUsed?.length > 0
            ? response.variablesUsed
            : computed.variablesUsed,
        limitations: response.limitations,
        causationNote: response.causationNote,
        computedTables: computed.tables,
        suggestedFollowUps: response.suggestedFollowUps || [],
        recommendedChart: computed.recommendedChart,
      };
      const updated = [...nextWithUser, assistantMsg];
      setMessages(updated);
      persistSession(updated, question);
    } catch (err) {
      const errorText =
        err instanceof Error ? err.message : 'Unable to reach the AI analysis service.';
      const errMsg: AiAnalysisSessionMessage = {
        id: generateId('msg'),
        role: 'error',
        content: errorText,
        timestamp: new Date().toISOString(),
      };
      setMessages([...nextWithUser, errMsg]);
      notify('error', 'AI analysis unavailable', errorText);
    } finally {
      setSending(false);
    }
  };

  const handlePinInsight = (insight: AutomatedInsight, target: 'dashboard' | 'report') => {
    const exists = savedInsights.some((s) => s.id === insight.id);
    if (!exists) {
      upsertInsight({
        ...insight,
        pinnedToDashboard: target === 'dashboard' ? true : insight.pinnedToDashboard,
        pinnedToReport: target === 'report' ? true : insight.pinnedToReport,
      });
    } else {
      toggleInsightPin(insight.id, target);
    }
    notify(
      'success',
      target === 'dashboard' ? 'Dashboard pin updated' : 'Report pin updated',
      insight.finding.slice(0, 80)
    );
  };

  if (!activeDataset) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            AI Data Analyst
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Conversational intelligence and automated statistical discovery grounded in real data.
          </p>
        </div>
        <EmptyState
          icon={MessageSquareText}
          title="Select a dataset to start"
          description="Import an Excel or CSV dataset, or load the sample household survey so the analyst can compute real statistics before answering."
          primaryAction={{ label: 'Upload Dataset', onClick: () => setActiveRoute('import') }}
          secondaryAction={{ label: 'Load Sample Dataset', onClick: loadSampleData }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            AI Data Analyst
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Natural-language Q&amp;A with computed tables, charts, methodology notes, and automated data discovery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('analyst')}
              className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'analyst'
                  ? 'bg-[#10243A] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#10243A] dark:hover:text-white'
              }`}
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              Conversational Analyst
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('discovery')}
              className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'discovery'
                  ? 'bg-[#10243A] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#10243A] dark:hover:text-white'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              Auto Discovery ({discoveredInsights.length})
            </button>
          </div>

          <select
            value={activeDataset.id}
            onChange={(e) => setActiveDatasetId(e.target.value)}
            aria-label="Select dataset for AI analysis"
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 text-xs font-medium text-[#172B3A] dark:text-slate-100"
          >
            {datasets.map((ds) => (
              <option key={ds.id} value={ds.id}>
                {ds.name}
              </option>
            ))}
          </select>

          {activeTab === 'analyst' && (
            <button
              type="button"
              onClick={handleNewSession}
              className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
            >
              <Plus className="h-3.5 w-3.5" />
              New Session
            </button>
          )}
        </div>
      </div>

      {activeTab === 'analyst' && aiStatus.checked && !aiStatus.configured && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Live AI connection not configured.</span> Set{' '}
            <span className="font-mono">GEMINI_API_KEY</span> in the server environment to enable{' '}
            <span className="font-mono">/api/ai/analyst-v2</span>. Automated Data Discovery runs
            locally with zero external API requirement.
          </div>
        </div>
      )}

      {activeTab === 'analyst' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Conversation pane */}
          <section className="xl:col-span-8 flex flex-col rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden min-h-[560px]">
            <div className="flex-1 overflow-y-auto p-5 space-y-4 max-h-[680px]">
              {messages.length === 0 ? (
                <div className="py-6 space-y-5">
                  <div className="text-center max-w-lg mx-auto">
                    <div className="font-display text-base font-semibold text-[#10243A] dark:text-white">
                      Ask a strategic or statistical question about {activeDataset.name}
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Every question attaches verified local tables, descriptive statistics, and
                      correlation/outlier scans. Responses disclose method, variables, limitations,
                      and causation warnings.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-2xl mx-auto">
                    {SUGGESTED_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void handleSend(q)}
                        disabled={sending}
                        className="rounded-md border border-slate-200 dark:border-[#22364C] bg-[#F4F6F8]/70 dark:bg-[#0B1520] px-3.5 py-2.5 text-left text-xs text-[#172B3A] dark:text-slate-200 hover:border-[#16A36A] transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`rounded-lg px-4 py-3 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'max-w-[82%] bg-[#10243A] text-white whitespace-pre-wrap'
                          : msg.role === 'error'
                            ? 'w-full border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                            : 'w-full border border-slate-200 dark:border-[#22364C] bg-[#F4F6F8]/75 dark:bg-[#142436] text-[#172B3A] dark:text-slate-100 space-y-3'
                      }`}
                    >
                      <div className="whitespace-pre-wrap">{msg.content}</div>

                      {msg.role === 'assistant' && msg.computedTables && msg.computedTables.length > 0 && (
                        <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-[#22364C]">
                          {msg.computedTables.map((tbl, idx) => (
                            <div key={idx} className="overflow-x-auto rounded border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#0B1520]">
                              <div className="px-3 py-1.5 text-[11px] font-semibold text-[#10243A] dark:text-slate-200 border-b border-slate-100 dark:border-[#1C2F43]">
                                Computed table: {tbl.title}
                              </div>
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="border-b border-slate-100 dark:border-[#1C2F43] text-left text-slate-500 dark:text-slate-400">
                                    {tbl.headers.map((h) => (
                                      <th key={h} className="px-3 py-1.5 font-medium whitespace-nowrap">
                                        {h}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {tbl.rows.map((row, rIdx) => (
                                    <tr key={rIdx} className="border-b last:border-b-0 border-slate-100 dark:border-[#1C2F43] font-mono tabular-nums">
                                      {row.map((cell, cIdx) => (
                                        <td key={cIdx} className="px-3 py-1.5 whitespace-nowrap">
                                          {cell}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ))}
                        </div>
                      )}

                      {msg.role === 'assistant' && msg.recommendedChart && (
                        <div className="rounded border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] p-3">
                          <div className="text-[11px] font-semibold text-[#10243A] dark:text-slate-200 mb-2">
                            Recommended chart: {msg.recommendedChart.title}
                          </div>
                          <ChartRenderer
                            rows={activeDataset.rows}
                            isDark={settings.theme === 'dark'}
                            height={210}
                            config={{
                              chartType: msg.recommendedChart.chartType,
                              xAxis: msg.recommendedChart.xAxis,
                              yAxis: msg.recommendedChart.yAxis,
                              groupBy: '',
                              aggregation: msg.recommendedChart.aggregation,
                              palette: 'onefris',
                              showLabels: false,
                              showLegend: false,
                              filter: null,
                            }}
                          />
                        </div>
                      )}

                      {msg.role === 'assistant' && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200 dark:border-[#22364C] text-xs">
                          {msg.methodExplanation && (
                            <div className="rounded bg-white dark:bg-[#0B1520] border border-slate-200/80 dark:border-[#1C2F43] p-2.5">
                              <div className="font-semibold text-[#10243A] dark:text-slate-200 mb-0.5">
                                Method
                              </div>
                              <div className="text-slate-600 dark:text-slate-400">
                                {msg.methodExplanation}
                              </div>
                            </div>
                          )}
                          {msg.variablesUsed && msg.variablesUsed.length > 0 && (
                            <div className="rounded bg-white dark:bg-[#0B1520] border border-slate-200/80 dark:border-[#1C2F43] p-2.5">
                              <div className="font-semibold text-[#10243A] dark:text-slate-200 mb-0.5">
                                Variables used
                              </div>
                              <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                                {msg.variablesUsed.join(', ')}
                              </div>
                            </div>
                          )}
                          {msg.limitations && (
                            <div className="rounded bg-white dark:bg-[#0B1520] border border-slate-200/80 dark:border-[#1C2F43] p-2.5">
                              <div className="font-semibold text-[#10243A] dark:text-slate-200 mb-0.5">
                                Data limitations
                              </div>
                              <div className="text-slate-600 dark:text-slate-400">
                                {msg.limitations}
                              </div>
                            </div>
                          )}
                          {msg.causationNote && (
                            <div className="rounded bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/50 p-2.5">
                              <div className="flex items-center gap-1 font-semibold text-amber-900 dark:text-amber-200 mb-0.5">
                                <AlertTriangle className="h-3 w-3" />
                                Causation vs correlation
                              </div>
                              <div className="text-amber-900/85 dark:text-amber-200/85">
                                {msg.causationNote}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {msg.role === 'assistant' &&
                        msg.suggestedFollowUps &&
                        msg.suggestedFollowUps.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {msg.suggestedFollowUps.map((fu) => (
                              <button
                                key={fu}
                                type="button"
                                onClick={() => void handleSend(fu)}
                                disabled={sending}
                                className="rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1 text-[11px] text-[#10243A] dark:text-slate-200 hover:border-[#16A36A] transition-colors"
                              >
                                {fu}
                              </button>
                            ))}
                          </div>
                        )}

                      <div
                        className={`text-[11px] tabular-nums ${
                          msg.role === 'user' ? 'text-slate-300' : 'text-slate-400'
                        }`}
                      >
                        {msg.role === 'assistant' && msg.model ? `${msg.model} · ` : ''}
                        {formatDateTime(msg.timestamp)}
                      </div>
                    </div>
                  </div>
                ))
              )}

              {sending && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-[#22364C] bg-[#F4F6F8] dark:bg-[#16273A] px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#16A36A]" />
                    Computing local tables and requesting grounded analysis...
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="border-t border-slate-200 dark:border-[#22364C] p-3 flex items-center gap-2.5 bg-white dark:bg-[#101E2E]"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending}
                placeholder={`Ask a question about ${activeDataset.name}...`}
                aria-label="Ask AI Data Analyst"
                className="h-10 flex-1 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3.5 text-sm text-[#172B3A] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#16A36A] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="flex h-10 items-center gap-1.5 rounded-md bg-[#16A36A] px-4 text-sm font-medium text-white hover:bg-[#128A59] disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                <Send className="h-4 w-4" />
                Analyze
              </button>
            </form>
          </section>

          {/* Right sidebar: Grounded context + Persisted Analysis History */}
          <aside className="xl:col-span-4 space-y-4">
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                  Grounded context snapshot
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Verified metrics attached to every question.
                </p>
              </div>
              {contextPreview && (
                <div className="grid grid-cols-2 gap-2.5 border-y border-slate-100 dark:border-[#1C2F43] py-2.5 text-xs tabular-nums">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Observations</span>
                    <span className="font-mono font-semibold text-[#10243A] dark:text-white">
                      {contextPreview.totalRows.toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Variables</span>
                    <span className="font-mono font-semibold text-[#10243A] dark:text-white">
                      {contextPreview.totalColumns}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Missing cells</span>
                    <span className="font-mono font-semibold text-[#10243A] dark:text-white">
                      {contextPreview.missingCellsTotal}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">M&amp;E / Docs linked</span>
                    <span className="font-mono font-semibold text-[#10243A] dark:text-white">
                      {meIndicators.length} / {knowledgeDocs.length}
                    </span>
                  </div>
                </div>
              )}
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Endpoint: <span className="font-mono">/api/ai/analyst-v2</span> · Model:{' '}
                <span className="font-mono">{aiStatus.model}</span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 font-display text-sm font-semibold text-[#10243A] dark:text-white">
                  <History className="h-4 w-4 text-[#16A36A]" />
                  Saved analysis history ({aiHistory.length})
                </h2>
              </div>

              {aiHistory.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Completed analyst sessions are automatically saved here for future reference.
                </p>
              ) : (
                <div className="max-h-[300px] overflow-y-auto space-y-2 pr-1">
                  {aiHistory.map((rec) => (
                    <div
                      key={rec.id}
                      className={`flex items-start justify-between gap-2 rounded-md border p-2.5 text-xs ${
                        rec.id === sessionId
                          ? 'border-[#16A36A] bg-[#16A36A]/5'
                          : 'border-slate-100 dark:border-[#1C2F43] bg-[#F4F6F8]/60 dark:bg-[#0B1520]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadSession(rec)}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="font-medium text-[#10243A] dark:text-slate-100 truncate">
                          {rec.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {rec.datasetName} · {rec.messages.length} msgs · {formatDateTime(rec.updatedAt)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteAiHistoryRecord(rec.id);
                          if (rec.id === sessionId) handleNewSession();
                        }}
                        aria-label="Delete saved analysis session"
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      ) : (
        /* Automated Data Discovery & Insights Tab */
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(CATEGORY_LABELS) as Array<'all' | InsightCategory>).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded px-2.5 py-1 text-xs font-medium border transition-colors ${
                    categoryFilter === cat
                      ? 'border-[#10243A] bg-[#10243A] text-white'
                      : 'border-slate-200 dark:border-[#2A4159] text-slate-600 dark:text-slate-300 hover:border-[#16A36A]'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setDiscoveryVersion((v) => v + 1);
                notify('info', 'Discovery refreshed', `Scanned ${activeDataset.rows.length} rows in ${activeDataset.name}.`);
              }}
              className="flex h-8 items-center gap-1.5 self-start sm:self-auto rounded-md border border-slate-200 dark:border-[#2A4159] px-3 text-xs font-medium text-[#10243A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-scan dataset
            </button>
          </div>

          {filteredInsights.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-10 text-center">
              <Sparkles className="h-6 w-6 mx-auto text-slate-400" />
              <div className="mt-2 font-display text-sm font-semibold text-[#10243A] dark:text-white">
                No automated findings in this category
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Try switching to &ldquo;All findings&rdquo; or selecting another dataset with numeric, categorical, or date columns.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredInsights.map((ins) => (
                <article
                  key={ins.id}
                  className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[#16A36A]">
                        {CATEGORY_LABELS[ins.category]} · {ins.severity.toUpperCase()}
                        {ins.statisticallySignificant && ins.pValue !== null && ins.pValue !== undefined
                          ? ` · Significant (p ${ins.pValue < 0.001 ? '< 0.001' : `= ${ins.pValue.toFixed(4)}`})`
                          : ''}
                      </div>
                      <h3 className="mt-1 font-display text-sm font-semibold text-[#10243A] dark:text-white">
                        {ins.finding}
                      </h3>
                    </div>
                  </div>

                  <dl className="space-y-2 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-[#1C2F43] pt-2.5">
                    <div>
                      <dt className="font-semibold text-[#10243A] dark:text-slate-200">Evidence</dt>
                      <dd className="font-mono text-[11px] mt-0.5">{ins.evidence}</dd>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <dt className="font-semibold text-[#10243A] dark:text-slate-200">Variables</dt>
                        <dd className="font-mono text-[11px] mt-0.5">{ins.variables.join(', ') || 'Dataset-level'}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#10243A] dark:text-slate-200">Method</dt>
                        <dd className="mt-0.5">{ins.method}</dd>
                      </div>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#10243A] dark:text-slate-200">Interpretation</dt>
                      <dd className="mt-0.5">{ins.interpretation}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#10243A] dark:text-slate-200">Limitations</dt>
                      <dd className="mt-0.5 text-slate-500 dark:text-slate-400">{ins.limitations}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#10243A] dark:text-slate-200">Suggested follow-up</dt>
                      <dd className="mt-0.5">{ins.followUp}</dd>
                    </div>
                  </dl>

                  <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-[#1C2F43] pt-3">
                    <button
                      type="button"
                      onClick={() => handlePinInsight(ins, 'dashboard')}
                      className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                        ins.pinnedToDashboard
                          ? 'border-[#16A36A] bg-[#16A36A]/10 text-[#16A36A]'
                          : 'border-slate-200 dark:border-[#2A4159] text-slate-600 dark:text-slate-300 hover:border-[#16A36A]'
                      }`}
                    >
                      <LayoutDashboard className="h-3.5 w-3.5" />
                      {ins.pinnedToDashboard ? 'Pinned to Dashboard' : 'Pin to Dashboard'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePinInsight(ins, 'report')}
                      className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                        ins.pinnedToReport
                          ? 'border-[#10243A] dark:border-slate-300 bg-[#10243A]/10 dark:bg-white/10 text-[#10243A] dark:text-white'
                          : 'border-slate-200 dark:border-[#2A4159] text-slate-600 dark:text-slate-300 hover:border-[#10243A]'
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {ins.pinnedToReport ? 'Pinned to Report' : 'Pin to Report'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('analyst');
                        void handleSend(`Investigate this finding in detail: ${ins.finding}`);
                      }}
                      className="ml-auto flex items-center gap-1 text-xs font-medium text-[#16A36A] hover:underline"
                    >
                      <Bookmark className="h-3 w-3" />
                      Ask Analyst
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

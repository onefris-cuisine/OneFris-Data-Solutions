import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Presentation,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { exportRowsToCsv, exportRowsToExcel } from '../../services/importExport';
import { generateExecutiveReportAi } from '../../services/intelligenceAiService';
import { exportChartAsPng, exportChartAsSvg } from '../../utils/chartExport';
import {
  exportReportAsDocx,
  exportReportAsPdf,
  exportReportAsPptx,
  exportReportAsXlsx,
} from '../../utils/reportExports';
import { calculateMeMetrics } from '../../utils/intelligence';
import { buildDatasetAiContext } from '../../utils/statistics';
import { formatDateTime, generateId } from '../../utils/formatters';
import type { ExecutiveReportRecord, ExecutiveReportType } from '../../types';
import { ChartRenderer } from '../charts/ChartRenderer';

const REPORT_TYPES: Array<{ value: ExecutiveReportType; label: string }> = [
  { value: 'executive_summary', label: 'Executive Summary' },
  { value: 'monthly', label: 'Monthly Performance Report' },
  { value: 'quarterly', label: 'Quarterly Review Report' },
  { value: 'annual', label: 'Annual Report' },
  { value: 'project_monitoring', label: 'Project Monitoring Report' },
  { value: 'me_report', label: 'M&E Indicator Report' },
  { value: 'research', label: 'Research Report' },
  { value: 'statistical', label: 'Statistical Analysis Report' },
  { value: 'financial', label: 'Financial & Budget Report' },
  { value: 'strategic_review', label: 'Strategic Review Brief' },
];

const SECTION_FIELDS: Array<{ key: keyof ExecutiveReportRecord['sections']; label: string }> = [
  { key: 'executiveSummary', label: '1. Executive Summary' },
  { key: 'background', label: '2. Background & Context' },
  { key: 'methodology', label: '3. Methodology' },
  { key: 'keyFindings', label: '4. Key Findings' },
  { key: 'performanceAnalysis', label: '5. Performance Analysis' },
  { key: 'emergingRisks', label: '6. Emerging Risks & Early Warnings' },
  { key: 'recommendations', label: '7. Strategic Recommendations' },
  { key: 'limitations', label: '8. Limitations & Assumptions' },
  { key: 'annexes', label: '9. Annexes & Data Sources' },
];

function createEmptyReport(datasetId: string | null): ExecutiveReportRecord {
  const now = new Date().toISOString();
  return {
    id: generateId('rep'),
    title: 'Quarterly Intelligence & Performance Report',
    reportType: 'quarterly',
    reportingPeriod: 'Q1 2026',
    organization: 'OneFris Data Solutions',
    datasetId,
    sections: {
      executiveSummary: '',
      background: '',
      methodology: '',
      keyFindings: '',
      performanceAnalysis: '',
      emergingRisks: '',
      recommendations: '',
      limitations: '',
      annexes: '',
    },
    includedInsightIds: [],
    includedIndicatorIds: [],
    includedAlertIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

export const ReportGeneratorPage: React.FC = () => {
  const {
    datasets,
    visualizations,
    savedInsights,
    meIndicators,
    meThresholds,
    recommendations,
    riskAlerts,
    executiveReports,
    saveExecutiveReport,
    deleteExecutiveReport,
    settings,
    recordExport,
    setActiveRoute,
    notify,
  } = useApp();

  const chartRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [renderingId, setRenderingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExecutiveReportRecord>(() =>
    createEmptyReport(datasets[0]?.id ?? null)
  );
  const [generating, setGenerating] = useState(false);
  const [exportingFmt, setExportingFmt] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const isDark = settings.theme === 'dark';
  const pinnedInsights = useMemo(
    () => savedInsights.filter((i) => i.pinnedToReport),
    [savedInsights]
  );

  const buildEvidenceBundle = () => {
    const ds = datasets.find((d) => d.id === draft.datasetId) ?? datasets[0] ?? null;
    const indicatorMetrics = meIndicators.map((ind) => {
      const m = calculateMeMetrics(ind, meThresholds);
      return {
        code: ind.code,
        name: ind.name,
        baseline: ind.baseline,
        target: ind.target,
        actual: ind.actual,
        unit: ind.unit,
        period: ind.reportingPeriod,
        department: ind.department,
        achievementRate: m.achievementRate !== null ? Number(m.achievementRate.toFixed(1)) : null,
        status: m.statusLabel,
      };
    });
    return {
      datasetContext: ds ? buildDatasetAiContext(ds) : null,
      pinnedInsights: pinnedInsights.map((i) => ({
        category: i.category,
        finding: i.finding,
        evidence: i.evidence,
        interpretation: i.interpretation,
        limitations: i.limitations,
      })),
      meIndicators: indicatorMetrics,
      riskAlerts: riskAlerts.slice(0, 12).map((a) => ({
        severity: a.severity,
        title: a.title,
        evidence: a.supportingEvidence,
        state: a.evidenceState,
        status: a.status,
      })),
      recommendations: recommendations.slice(0, 12).map((r) => ({
        problem: r.problemOrOpportunity,
        intervention: r.intervention,
        decision: r.decision,
        reason: r.decisionReason,
      })),
    };
  };

  const handleCompileLocalDraft = () => {
    const ds = datasets.find((d) => d.id === draft.datasetId) ?? datasets[0] ?? null;
    const indSummary =
      meIndicators.length > 0
        ? meIndicators
            .map((ind) => {
              const m = calculateMeMetrics(ind, meThresholds);
              const rate = m.achievementRate !== null ? `${m.achievementRate.toFixed(1)}%` : 'N/A';
              return `• ${ind.code} ${ind.name}: Actual ${ind.actual ?? '—'} vs Target ${ind.target ?? '—'} ${ind.unit} (${rate}, ${m.statusLabel}).`;
            })
            .join('\n')
        : 'No M&E indicators recorded in the workspace yet.';

    const insightsText =
      pinnedInsights.length > 0
        ? pinnedInsights.map((i) => `• ${i.finding}\n  Evidence: ${i.evidence}`).join('\n')
        : 'No insights have been pinned to reports yet. Pin findings from AI Data Analyst → Auto Discovery.';

    const risksText =
      riskAlerts.length > 0
        ? riskAlerts
            .map((a) => `• [${a.severity.toUpperCase()} / ${a.evidenceState}] ${a.title} — ${a.supportingEvidence}`)
            .join('\n')
        : 'No active early warning alerts logged.';

    const recText =
      recommendations.length > 0
        ? recommendations
            .map((r) => `• ${r.problemOrOpportunity} → ${r.intervention} (Decision: ${r.decision})`)
            .join('\n')
        : 'No strategic recommendations logged.';

    setDraft((prev) => ({
      ...prev,
      sections: {
        executiveSummary: `This ${prev.reportType.replace(/_/g, ' ')} compiles verified records for ${prev.organization} covering ${prev.reportingPeriod}. Workspace evidence includes ${datasets.length} dataset(s), ${meIndicators.length} M&E indicator(s), ${pinnedInsights.length} pinned insight(s), ${riskAlerts.length} risk alert(s), and ${recommendations.length} recommendation(s).`,
        background: ds
          ? `Primary analytical dataset: "${ds.name}" containing ${ds.rows.length.toLocaleString()} records across ${ds.columns.length} variables (missing cells: ${ds.missingTotal}, duplicates: ${ds.duplicateCount}).`
          : 'No primary dataset selected; report summarizes M&E indicators and governance logs.',
        methodology:
          'All descriptive statistics, M&E achievement rates, correlation/ANOVA p-values, and early warnings were calculated deterministically in OneFris DataLab from stored workspace records without fabricated values.',
        keyFindings: insightsText,
        performanceAnalysis: indSummary,
        emergingRisks: risksText,
        recommendations: recText,
        limitations:
          'Observational findings do not establish causation. Small sample sizes, unverified draft indicators, and missing observations should be validated prior to external publication.',
        annexes: datasets.map((d) => `• ${d.name} (${d.fileName}, ${d.rows.length} rows, updated ${d.updatedAt.slice(0, 10)})`).join('\n') || 'No datasets attached.',
      },
      updatedAt: new Date().toISOString(),
    }));
    setAiError(null);
    notify('success', 'Local draft compiled', 'Populated all 9 sections directly from verified workspace records.');
  };

  const handleGenerateAiDraft = async () => {
    setAiError(null);
    if (settings.allowExternalAi === false) {
      setAiError('External AI is disabled in Security & Audit settings. Use "Compile Local Draft" instead.');
      return;
    }
    setGenerating(true);
    try {
      const res = await generateExecutiveReportAi({
        title: draft.title,
        reportType: draft.reportType,
        reportingPeriod: draft.reportingPeriod,
        organization: draft.organization,
        evidenceBundle: buildEvidenceBundle(),
      });
      setDraft((prev) => ({
        ...prev,
        sections: res.sections,
        generatedByModel: res.model,
        updatedAt: res.timestamp,
      }));
      notify('success', 'AI report draft generated', `Review and edit sections before exporting (${res.model}).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate AI report draft.';
      setAiError(msg);
      notify('error', 'AI report failed', msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveReport = () => {
    const saved = { ...draft, updatedAt: new Date().toISOString() };
    saveExecutiveReport(saved);
    recordExport(`Saved report: ${saved.title}`, saved.reportType);
    notify('success', 'Report saved', 'Stored in local workspace history.');
  };

  const handleExportFullReport = async (fmt: 'pdf' | 'docx' | 'xlsx' | 'pptx') => {
    setExportingFmt(fmt);
    try {
      if (fmt === 'pdf') {
        exportReportAsPdf(draft);
      } else if (fmt === 'docx') {
        await exportReportAsDocx(draft);
      } else if (fmt === 'xlsx') {
        exportReportAsXlsx({
          report: draft,
          indicators: meIndicators,
          thresholds: meThresholds,
          insights: pinnedInsights,
          alerts: riskAlerts,
        });
      } else {
        await exportReportAsPptx(draft);
      }
      recordExport(`Exported report ${fmt.toUpperCase()}: ${draft.title}`, draft.reportingPeriod);
      notify('success', `${fmt.toUpperCase()} downloaded`, draft.title);
    } catch (err) {
      notify('error', `${fmt.toUpperCase()} export failed`, err instanceof Error ? err.message : 'Export error');
    } finally {
      setExportingFmt(null);
    }
  };

  const handleExportDataset = (datasetId: string, format: 'csv' | 'xlsx') => {
    const ds = datasets.find((d) => d.id === datasetId);
    if (!ds) return;
    const cols = ds.columns.map((c) => c.name);
    if (format === 'csv') exportRowsToCsv(ds.rows, cols, ds.name);
    else exportRowsToExcel(ds.rows, cols, ds.name, ds.sheetName || 'Data');
    recordExport(`Exported ${ds.name} (${format.toUpperCase()})`, `${ds.rows.length} rows`, ds.id);
    notify('success', `${format.toUpperCase()} downloaded`, ds.name);
  };

  const handleExportChart = async (vizId: string, title: string, format: 'svg' | 'png') => {
    const container = chartRefs.current[vizId] ?? null;
    if (!container) return;
    if (format === 'svg') {
      if (exportChartAsSvg(container, title, isDark)) {
        recordExport(`Exported chart SVG: ${title}`, 'Report Generator export');
        notify('success', 'SVG downloaded', title);
      }
      return;
    }
    setRenderingId(vizId);
    const ok = await exportChartAsPng(container, title, isDark, 2);
    setRenderingId(null);
    if (ok) {
      recordExport(`Exported chart PNG: ${title}`, 'Report Generator export');
      notify('success', 'PNG downloaded', title);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
          AI Report Generator &amp; Export Centre
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Build institutional reports grounded in verified datasets, M&amp;E indicators, insights, and risks. Export genuinely in PDF, Word, Excel, or PowerPoint.
        </p>
      </div>

      {/* Executive Report Builder */}
      <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-slate-200 dark:border-[#22364C] pb-4">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#16A36A]" />
            <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white">
              Executive Report Studio
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCompileLocalDraft}
              className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] px-3 text-xs font-medium text-[#10243A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
            >
              Compile Local Draft
            </button>
            <button
              type="button"
              onClick={() => void handleGenerateAiDraft()}
              disabled={generating}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 text-xs font-medium text-white hover:bg-[#128A59] disabled:opacity-50"
            >
              {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Draft with AI
            </button>
            <button
              type="button"
              onClick={handleSaveReport}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#10243A] px-3.5 text-xs font-medium text-white hover:bg-[#193452]"
            >
              <Save className="h-3.5 w-3.5" />
              Save
            </button>
          </div>
        </div>

        {/* Metadata fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <label className="space-y-1 lg:col-span-2">
            <span className="font-medium text-slate-600 dark:text-slate-300">Report title</span>
            <input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-600 dark:text-slate-300">Report type</span>
            <select
              value={draft.reportType}
              onChange={(e) => setDraft({ ...draft, reportType: e.target.value as ExecutiveReportType })}
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
            >
              {REPORT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-600 dark:text-slate-300">Period</span>
            <input
              value={draft.reportingPeriod}
              onChange={(e) => setDraft({ ...draft, reportingPeriod: e.target.value })}
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-600 dark:text-slate-300">Primary dataset</span>
            <select
              value={draft.datasetId ?? ''}
              onChange={(e) => setDraft({ ...draft, datasetId: e.target.value || null })}
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
            >
              <option value="">All / none</option>
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            Included evidence: {meIndicators.length} M&amp;E indicator(s) · {pinnedInsights.length} pinned insight(s) · {riskAlerts.length} risk alert(s) · {recommendations.length} recommendation(s)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingFmt !== null}
              onClick={() => void handleExportFullReport('pdf')}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-slate-200 dark:border-[#2A4159] px-3 text-xs font-medium text-[#10243A] dark:text-slate-100 hover:border-[#16A36A]"
            >
              <Download className="h-3 w-3" />
              {exportingFmt === 'pdf' ? '...' : 'Export PDF'}
            </button>
            <button
              type="button"
              disabled={exportingFmt !== null}
              onClick={() => void handleExportFullReport('docx')}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-slate-200 dark:border-[#2A4159] px-3 text-xs font-medium text-[#10243A] dark:text-slate-100 hover:border-[#16A36A]"
            >
              <FileText className="h-3 w-3" />
              {exportingFmt === 'docx' ? '...' : 'Export DOCX'}
            </button>
            <button
              type="button"
              disabled={exportingFmt !== null}
              onClick={() => void handleExportFullReport('xlsx')}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-slate-200 dark:border-[#2A4159] px-3 text-xs font-medium text-[#10243A] dark:text-slate-100 hover:border-[#16A36A]"
            >
              <FileSpreadsheet className="h-3 w-3" />
              {exportingFmt === 'xlsx' ? '...' : 'Export XLSX'}
            </button>
            <button
              type="button"
              disabled={exportingFmt !== null}
              onClick={() => void handleExportFullReport('pptx')}
              className="inline-flex h-8 items-center gap-1.5 rounded bg-[#10243A] dark:bg-[#16A36A] px-3 text-xs font-medium text-white"
            >
              <Presentation className="h-3 w-3" />
              {exportingFmt === 'pptx' ? '...' : 'Export PPTX'}
            </button>
          </div>
        </div>

        {aiError && (
          <div className="rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-200">
            {aiError}
          </div>
        )}

        {/* 9 Editable Sections */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SECTION_FIELDS.map((sf) => (
            <label key={sf.key} className={`space-y-1 text-xs ${sf.key === 'executiveSummary' ? 'md:col-span-2' : ''}`}>
              <span className="font-semibold text-[#10243A] dark:text-slate-200">{sf.label}</span>
              <textarea
                rows={sf.key === 'executiveSummary' ? 3 : 4}
                value={draft.sections[sf.key]}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sections: { ...draft.sections, [sf.key]: e.target.value },
                  })
                }
                placeholder={`Write or generate ${sf.label.toLowerCase()}...`}
                className="w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8]/60 dark:bg-[#0B1520] p-2.5 text-xs leading-relaxed text-[#172B3A] dark:text-slate-100"
              />
            </label>
          ))}
        </div>

        {executiveReports.length > 0 && (
          <div className="border-t border-slate-200 dark:border-[#22364C] pt-4 space-y-2">
            <div className="font-display text-xs font-semibold uppercase tracking-wide text-slate-500">
              Saved reports ({executiveReports.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {executiveReports.map((rep) => (
                <div
                  key={rep.id}
                  className="flex items-center justify-between gap-2 rounded border border-slate-200 dark:border-[#22364C] bg-[#F4F6F8]/60 dark:bg-[#0B1520] px-3 py-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => setDraft(rep)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="font-medium text-[#10243A] dark:text-slate-100 truncate">{rep.title}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {rep.reportType.replace(/_/g, ' ')} · {formatDateTime(rep.updatedAt)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteExecutiveReport(rep.id)}
                    aria-label="Delete saved report"
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Quick Dataset Exports */}
      <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-[#16A36A]" />
            <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white">
              Quick dataset exports (CSV &amp; Excel)
            </h2>
          </div>
          {datasets.length === 0 && (
            <button
              type="button"
              onClick={() => setActiveRoute('import')}
              className="text-xs font-medium text-[#16A36A] hover:underline"
            >
              Upload Dataset
            </button>
          )}
        </div>

        {datasets.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Import a dataset to export cleaned or original records as CSV or Excel (.xlsx).
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-[#22364C] text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="pb-2.5 pr-4">Dataset</th>
                  <th className="pb-2.5 pr-4 text-right">Rows</th>
                  <th className="pb-2.5 pr-4 text-right">Variables</th>
                  <th className="pb-2.5 pr-4">State</th>
                  <th className="pb-2.5 text-right">Export</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                {datasets.map((ds) => (
                  <tr key={ds.id}>
                    <td className="py-3 pr-4 font-medium text-[#10243A] dark:text-slate-100">{ds.name}</td>
                    <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums">{ds.rows.length.toLocaleString()}</td>
                    <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums">{ds.columns.length}</td>
                    <td className="py-3 pr-4 text-xs text-slate-500 dark:text-slate-400">{ds.isModified ? 'Modified' : 'Original'}</td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleExportDataset(ds.id, 'csv')}
                          className="flex items-center gap-1 rounded border border-slate-200 dark:border-[#2A4159] px-2.5 py-1 text-xs font-medium"
                        >
                          <Download className="h-3 w-3" />
                          CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportDataset(ds.id, 'xlsx')}
                          className="flex items-center gap-1 rounded bg-[#10243A] dark:bg-[#16A36A] px-2.5 py-1 text-xs font-medium text-white"
                        >
                          <Download className="h-3 w-3" />
                          Excel
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Chart Exports */}
      <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
        <div className="flex items-center gap-2 mb-4">
          <ImageIcon className="h-4 w-4 text-[#16A36A]" />
          <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white">
            Saved chart exports (PNG &amp; SVG)
          </h2>
        </div>

        {visualizations.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No saved charts yet. Create and save charts in Visualization Studio to export them here.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {visualizations.map((viz) => {
              const ds = datasets.find((d) => d.id === viz.datasetId);
              if (!ds) return null;
              return (
                <div key={viz.id} className="rounded-md border border-slate-200 dark:border-[#22364C] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#10243A] dark:text-white truncate">{viz.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {ds.name} · {viz.chartType.toUpperCase()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleExportChart(viz.id, viz.title, 'svg')}
                        className="rounded border border-slate-200 dark:border-[#2A4159] px-2.5 py-1 text-xs font-medium"
                      >
                        SVG
                      </button>
                      <button
                        type="button"
                        disabled={renderingId === viz.id}
                        onClick={() => void handleExportChart(viz.id, viz.title, 'png')}
                        className="rounded bg-[#16A36A] px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                      >
                        {renderingId === viz.id ? '...' : 'PNG'}
                      </button>
                    </div>
                  </div>
                  <div
                    ref={(el) => {
                      chartRefs.current[viz.id] = el;
                    }}
                  >
                    <ChartRenderer
                      rows={ds.rows}
                      config={{
                        chartType: viz.chartType,
                        xAxis: viz.xAxis,
                        yAxis: viz.yAxis,
                        groupBy: viz.groupBy,
                        aggregation: viz.aggregation,
                        palette: viz.palette,
                        showLabels: viz.showLabels,
                        showLegend: viz.showLegend,
                        filter: viz.filter,
                      }}
                      isDark={isDark}
                      height={220}
                    />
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

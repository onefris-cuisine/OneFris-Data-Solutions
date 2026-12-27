import type {
  Dataset,
  ExecutiveReportRecord,
  KnowledgeDocument,
  MeIndicator,
} from '../types';
import { buildDatasetAiContext } from '../utils/statistics';

export async function runAnalystV2(params: {
  dataset: Dataset;
  question: string;
  computedTables: unknown;
  meContext?: unknown;
  knowledgeExcerpts?: unknown;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{
  answer: string;
  methodExplanation: string;
  variablesUsed: string[];
  limitations: string;
  causationNote: string;
  suggestedFollowUps: string[];
  model: string;
  timestamp: string;
}> {
  const res = await fetch('/api/ai/analyst-v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question: params.question,
      datasetContext: buildDatasetAiContext(params.dataset),
      computedTables: params.computedTables,
      meContext: params.meContext,
      knowledgeExcerpts: params.knowledgeExcerpts,
      history: params.history,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `AI Analyst failed (${res.status})`);
  return data as never;
}

export async function generateExecutiveReportAi(params: {
  title: string;
  reportType: string;
  reportingPeriod: string;
  organization: string;
  evidenceBundle: unknown;
}): Promise<{
  sections: ExecutiveReportRecord['sections'];
  model: string;
  timestamp: string;
}> {
  const res = await fetch('/api/ai/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `Report generation failed (${res.status})`);
  return data as never;
}

export async function generateDashboardFromNl(
  prompt: string,
  datasets: Dataset[]
): Promise<{
  dashboard: {
    title: string;
    description: string;
    widgets: Array<{
      title: string;
      datasetId: string;
      chartType: string;
      xAxis: string;
      yAxis: string;
      aggregation: string;
      span?: number;
    }>;
  };
  model: string;
}> {
  const availableDatasets = datasets.map((d) => ({
    id: d.id,
    name: d.name,
    columns: d.columns.map((c) => ({ name: c.name, type: c.type })),
  }));
  const res = await fetch('/api/ai/dashboard-nl', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, availableDatasets }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `Dashboard generation failed (${res.status})`);
  return data as never;
}

export async function queryKnowledgeCentreAi(
  question: string,
  documents: KnowledgeDocument[],
  indicators: MeIndicator[]
): Promise<{
  answer: string;
  documentFindings: string[];
  datasetComparisons: string[];
  citations: string[];
  gapsOrLimitations: string;
  model: string;
  timestamp: string;
}> {
  const res = await fetch('/api/ai/knowledge-query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question,
      documents: documents.map((d) => ({
        name: d.name,
        category: d.category,
        reportingPeriod: d.reportingPeriod,
        text: d.extractedText,
      })),
      indicatorSummary: indicators.map((i) => ({
        code: i.code,
        name: i.name,
        baseline: i.baseline,
        target: i.target,
        actual: i.actual,
        unit: i.unit,
        period: i.reportingPeriod,
        department: i.department,
      })),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `Knowledge query failed (${res.status})`);
  return data as never;
}

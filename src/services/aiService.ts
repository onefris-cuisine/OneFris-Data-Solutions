import type { Dataset } from '../types';
import { buildDatasetAiContext } from '../utils/statistics';

export interface AiStatusResponse {
  configured: boolean;
  model: string;
  provider: string;
}

export interface AiAnalyzeResponse {
  answer: string;
  model: string;
  timestamp: string;
}

export interface AiHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface DecisionRecommendation {
  issue: string;
  evidence: string;
  source: string;
  possibleExplanation: string;
  suggestedInvestigation: string;
  confidenceAndLimitations: string;
}

export interface DecisionSupportResponse {
  executiveSummary: string;
  recommendations: DecisionRecommendation[];
  model: string;
  timestamp: string;
}

export interface DocumentUploadPayload {
  name: string;
  mimeType: string;
  textContent?: string;
  base64Data?: string;
}

export async function checkAiStatus(): Promise<AiStatusResponse> {
  try {
    const res = await fetch('/api/ai/status');
    if (!res.ok) {
      return { configured: false, model: 'gemini-helium', provider: 'Gemini Interactions API' };
    }
    return (await res.json()) as AiStatusResponse;
  } catch {
    return { configured: false, model: 'gemini-helium', provider: 'Gemini Interactions API' };
  }
}

export async function analyzeDatasetWithAi(
  dataset: Dataset,
  question: string,
  history: AiHistoryTurn[] = []
): Promise<AiAnalyzeResponse> {
  const datasetContext = buildDatasetAiContext(dataset);
  const response = await fetch('/api/ai/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, datasetContext, history }),
  });
  const data = (await response.json().catch(() => ({}))) as Partial<AiAnalyzeResponse> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `AI analysis request failed (${response.status}).`);
  }
  if (!data.answer) throw new Error('The AI service returned an empty answer.');
  return {
    answer: data.answer,
    model: data.model || 'gemini-helium',
    timestamp: data.timestamp || new Date().toISOString(),
  };
}

export async function analyzeDocumentsWithAi(
  mode: 'analyze' | 'compare',
  documents: DocumentUploadPayload[],
  task?: string
): Promise<AiAnalyzeResponse> {
  const response = await fetch('/api/ai/document', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, documents, task }),
  });
  const data = (await response.json().catch(() => ({}))) as Partial<AiAnalyzeResponse> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Document analysis request failed (${response.status}).`);
  }
  if (!data.answer) throw new Error('The AI service returned an empty document summary.');
  return {
    answer: data.answer,
    model: data.model || 'gemini-helium',
    timestamp: data.timestamp || new Date().toISOString(),
  };
}

export async function runDecisionSupportAi(
  question: string,
  workspaceSnapshot: unknown
): Promise<DecisionSupportResponse> {
  const response = await fetch('/api/ai/decision-support', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, workspaceSnapshot }),
  });
  const data = (await response.json().catch(() => ({}))) as Partial<DecisionSupportResponse> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Decision support request failed (${response.status}).`);
  }
  return {
    executiveSummary: data.executiveSummary || '',
    recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
    model: data.model || 'gemini-helium',
    timestamp: data.timestamp || new Date().toISOString(),
  };
}

export async function suggestStoryNarrative(
  slideTitle: string,
  dataset: Dataset
): Promise<{ narrative: string; keyFindings: string[] }> {
  const datasetContext = buildDatasetAiContext(dataset);
  const response = await fetch('/api/ai/story', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slideTitle, datasetContext }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    narrative?: string;
    keyFindings?: string[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Narrative request failed (${response.status}).`);
  }
  return {
    narrative: data.narrative || '',
    keyFindings: Array.isArray(data.keyFindings) ? data.keyFindings : [],
  };
}

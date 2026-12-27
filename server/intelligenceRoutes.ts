import type { Express, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function handleAiError(err: unknown, res: Response) {
  const msg = err instanceof Error ? err.message : 'Unexpected server error.';
  const lower = msg.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    res.status(403).json({
      error: 'Gemini API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.',
      code: 'API_KEY_INVALID',
    });
    return;
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    res.status(429).json({
      error: 'API quota reached. Please try again shortly or review your plan in Settings > Secrets.',
      code: 'RATE_LIMITED',
    });
    return;
  }
  res.status(500).json({ error: `AI request failed: ${msg}`, code: 'AI_REQUEST_FAILED' });
}

export function registerIntelligenceRoutes(app: Express): void {
  // 1. Upgraded Conversational AI Data Analyst (structured evidence response)
  app.post('/api/ai/analyst-v2', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        question?: string;
        datasetContext?: unknown;
        computedTables?: unknown;
        meContext?: unknown;
        knowledgeExcerpts?: unknown;
        history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      };
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      if (!question) {
        res.status(400).json({ error: 'Please enter a valid question.' });
        return;
      }
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
          code: 'API_KEY_NOT_CONFIGURED',
        });
        return;
      }

      const historyText = Array.isArray(body.history)
        ? body.history
            .slice(-8)
            .map((h) => `${h.role === 'user' ? 'User' : 'Analyst'}: ${h.content}`)
            .join('\n\n')
        : '';

      const prompt = [
        'Computed dataset statistics:',
        JSON.stringify(body.datasetContext ?? {}, null, 2).slice(0, 35000),
        '\nPre-computed analytical tables (exact local calculations):',
        JSON.stringify(body.computedTables ?? [], null, 2).slice(0, 20000),
        body.meContext ? `\nActive M&E indicators:\n${JSON.stringify(body.meContext).slice(0, 10000)}` : '',
        body.knowledgeExcerpts ? `\nOrganizational documents:\n${JSON.stringify(body.knowledgeExcerpts).slice(0, 12000)}` : '',
        historyText ? `\nPrior conversation:\n${historyText}` : '',
        `\nUser question: ${question}`,
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: [
          'You are the OneFris DataLab Senior AI Data Analyst.',
          'STRICT RULES:',
          '1. Use ONLY the numbers, tables, indicators, and document excerpts provided. NEVER fabricate statistics, p-values, correlations, or citations.',
          '2. Distinguish statistical associations from causal relationships explicitly.',
          '3. State which variables, observations, and missing-data limitations apply.',
          '4. Clearly separate facts calculated from datasets from document text or interpretations.',
          '5. Offer 3 concise, relevant follow-up questions.',
        ].join('\n'),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              answer: { type: 'string' },
              methodExplanation: { type: 'string' },
              variablesUsed: { type: 'array', items: { type: 'string' } },
              limitations: { type: 'string' },
              causationNote: { type: 'string' },
              suggestedFollowUps: { type: 'array', items: { type: 'string' } },
            },
            required: ['answer', 'methodExplanation', 'variablesUsed', 'limitations', 'causationNote', 'suggestedFollowUps'],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
      res.json({ ...parsed, model: 'gemini-helium', timestamp: new Date().toISOString() });
    } catch (err) {
      handleAiError(err, res);
    }
  });

  // 2. AI Executive Report Section Generator
  app.post('/api/ai/report', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        title?: string;
        reportType?: string;
        reportingPeriod?: string;
        organization?: string;
        evidenceBundle?: unknown;
      };
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
          code: 'API_KEY_NOT_CONFIGURED',
        });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          `Draft a ${body.reportType || 'performance'} report titled "${body.title || 'OneFris Intelligence Report'}" for ${body.organization || 'the organization'} covering ${body.reportingPeriod || 'the current period'}.`,
          'Verified evidence bundle (ONLY use figures present below):',
          JSON.stringify(body.evidenceBundle ?? {}, null, 2).slice(0, 50000),
        ].join('\n\n'),
        system_instruction: [
          'You are the OneFris DataLab Executive Report Writer.',
          'NEVER invent statistics, project achievements, citations, or sample sizes.',
          'If a section lacks supporting data, explicitly note "Insufficient source data provided for this section."',
          'Write clear, institutional-grade prose ready for editable management review.',
        ].join('\n'),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              executiveSummary: { type: 'string' },
              background: { type: 'string' },
              methodology: { type: 'string' },
              keyFindings: { type: 'string' },
              performanceAnalysis: { type: 'string' },
              emergingRisks: { type: 'string' },
              recommendations: { type: 'string' },
              limitations: { type: 'string' },
              annexes: { type: 'string' },
            },
            required: [
              'executiveSummary',
              'background',
              'methodology',
              'keyFindings',
              'performanceAnalysis',
              'emergingRisks',
              'recommendations',
              'limitations',
              'annexes',
            ],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
      res.json({ sections: parsed, model: 'gemini-helium', timestamp: new Date().toISOString() });
    } catch (err) {
      handleAiError(err, res);
    }
  });

  // 3. Natural-Language Dashboard Generator
  app.post('/api/ai/dashboard-nl', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        prompt?: string;
        availableDatasets?: Array<{ id: string; name: string; columns: Array<{ name: string; type: string }> }>;
      };
      const userPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!userPrompt) {
        res.status(400).json({ error: 'Describe the dashboard you want to generate.' });
        return;
      }
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
          code: 'API_KEY_NOT_CONFIGURED',
        });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          `User request: "${userPrompt}"`,
          'Available datasets and exact column schemas:',
          JSON.stringify(body.availableDatasets ?? [], null, 2).slice(0, 30000),
          'Return a dashboard specification using ONLY exact datasetId and column names from the list above.',
        ].join('\n\n'),
        system_instruction:
          'You design analytical dashboards for OneFris DataLab. Propose 3 to 5 practical widgets (charts/KPIs) using ONLY existing datasetIds and exact column names provided.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              description: { type: 'string' },
              widgets: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    datasetId: { type: 'string' },
                    chartType: { type: 'string' },
                    xAxis: { type: 'string' },
                    yAxis: { type: 'string' },
                    aggregation: { type: 'string' },
                    span: { type: 'integer' },
                  },
                  required: ['title', 'datasetId', 'chartType', 'xAxis', 'yAxis', 'aggregation'],
                },
              },
            },
            required: ['title', 'description', 'widgets'],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
      res.json({ dashboard: parsed, model: 'gemini-helium', timestamp: new Date().toISOString() });
    } catch (err) {
      handleAiError(err, res);
    }
  });

  // 4. Organizational Knowledge Centre Q&A (strictly citing docs & distinguishing from dataset stats)
  app.post('/api/ai/knowledge-query', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        question?: string;
        documents?: Array<{ name: string; category: string; reportingPeriod: string; text: string }>;
        indicatorSummary?: unknown;
      };
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      if (!question) {
        res.status(400).json({ error: 'Enter a question to query the knowledge library.' });
        return;
      }
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
          code: 'API_KEY_NOT_CONFIGURED',
        });
        return;
      }

      const docText = (Array.isArray(body.documents) ? body.documents : [])
        .slice(0, 6)
        .map((d) => `=== DOCUMENT: "${d.name}" (${d.category}, ${d.reportingPeriod}) ===\n${d.text.slice(0, 12000)}`)
        .join('\n\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          docText || 'No organizational documents matched.',
          body.indicatorSummary ? `\n=== LIVE M&E DATASET INDICATORS ===\n${JSON.stringify(body.indicatorSummary).slice(0, 8000)}` : '',
          `\nQuestion: ${question}`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        system_instruction: [
          'You are the OneFris DataLab Organizational Knowledge Analyst.',
          '1. Always cite source document names and page numbers whenever present in text (e.g., [Page 4]).',
          '2. Explicitly separate information quoted/extracted from DOCUMENTS from metrics calculated from LIVE DATASETS/INDICATORS.',
          '3. Never invent objectives, targets, budgets, or page numbers absent from the text.',
        ].join('\n'),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              answer: { type: 'string' },
              documentFindings: { type: 'array', items: { type: 'string' } },
              datasetComparisons: { type: 'array', items: { type: 'string' } },
              citations: { type: 'array', items: { type: 'string' } },
              gapsOrLimitations: { type: 'string' },
            },
            required: ['answer', 'documentFindings', 'datasetComparisons', 'citations', 'gapsOrLimitations'],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
      res.json({ ...parsed, model: 'gemini-helium', timestamp: new Date().toISOString() });
    } catch (err) {
      handleAiError(err, res);
    }
  });
}

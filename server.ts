import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { registerKoboRoutes } from './server/koboRoutes.ts';
import { registerOAuthRoutes } from './server/oauthRoutes.ts';
import { registerEcosystemRoutes } from './server/ecosystemRoutes.ts';
import { registerIntelligenceRoutes } from './server/intelligenceRoutes.ts';
import { aiMeteringMiddleware, registerPlatformRoutes } from './server/platformRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.set('trust proxy', 1);
app.use(cookieParser());
app.use(express.json({ limit: '16mb' }));
app.use('/api/ai', aiMeteringMiddleware);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function handleGeminiError(err: unknown, res: Response) {
  const message = err instanceof Error ? err.message : 'Unexpected server error.';
  const lower = message.toLowerCase();
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    res.status(403).json({
      error:
        'The configured Gemini API key was rejected. Please check GEMINI_API_KEY in Settings > Secrets.',
      code: 'API_KEY_INVALID',
    });
    return;
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    res.status(429).json({
      error:
        'API quota or rate limit reached. Please try again shortly or review your billing tier in Settings > Secrets.',
      code: 'RATE_LIMITED',
    });
    return;
  }
  res.status(500).json({
    error: `Unable to complete AI analysis: ${message}`,
    code: 'AI_REQUEST_FAILED',
  });
}

app.get('/api/ai/status', (_req: Request, res: Response) => {
  const configured = Boolean(
    process.env.GEMINI_API_KEY?.trim() &&
      process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
  );
  res.json({
    configured,
    model: 'gemini-helium',
    provider: 'Gemini Interactions API',
  });
});

// 1. Dataset AI Analyst endpoint
app.post('/api/ai/analyze', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      question?: unknown;
      datasetContext?: unknown;
      history?: unknown;
    };
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    if (!question) {
      res.status(400).json({ error: 'Please enter a valid analytical question.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in the Secrets panel to enable live AI analysis.',
        code: 'API_KEY_NOT_CONFIGURED',
      });
      return;
    }

    const datasetContext =
      body.datasetContext && typeof body.datasetContext === 'object'
        ? JSON.stringify(body.datasetContext, null, 2)
        : 'No dataset summary was provided.';

    const historyItems = Array.isArray(body.history)
      ? body.history
          .filter(
            (m): m is { role: 'user' | 'assistant'; content: string } =>
              Boolean(m) &&
              typeof m === 'object' &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string'
          )
          .slice(-8)
      : [];

    const historyTranscript =
      historyItems.length > 0
        ? historyItems
            .map((m) => `${m.role === 'user' ? 'User' : 'Analyst'}: ${m.content}`)
            .join('\n\n')
        : '';

    const systemInstruction = [
      'You are the OneFris DataLab AI Data Analyst for researchers, M&E officers, economists, NGOs, government institutions, and businesses.',
      'Rely EXCLUSIVELY on the computed dataset statistics and metadata provided.',
      'NEVER invent numbers, percentages, p-values, correlations, or findings absent from the context.',
      'If a requested calculation is not present in the summary, clearly state what is missing and guide the user to the right OneFris DataLab module.',
      'Keep answers crisp, structured, and factual.',
    ].join('\n');

    const promptParts = [
      'Computed dataset context:',
      '```json',
      datasetContext.slice(0, 60000),
      '```',
    ];
    if (historyTranscript) promptParts.push('', 'Conversation history:', historyTranscript);
    promptParts.push('', `User question: ${question}`);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: promptParts.join('\n'),
      system_instruction: systemInstruction,
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      res.status(502).json({ error: 'The AI service returned an empty response.' });
      return;
    }

    res.json({ answer, model: 'gemini-helium', timestamp: new Date().toISOString() });
  } catch (err) {
    handleGeminiError(err, res);
  }
});

// 2. AI Document Intelligence endpoint (supports single document & comparison mode, PDF base64 or extracted text)
interface DocPayload {
  name: string;
  mimeType: string;
  textContent?: string;
  base64Data?: string;
}

app.post('/api/ai/document', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      mode?: 'analyze' | 'compare';
      task?: string;
      documents?: DocPayload[];
    };
    const docs = Array.isArray(body.documents) ? body.documents.slice(0, 2) : [];
    if (docs.length === 0) {
      res.status(400).json({ error: 'Upload at least one document for analysis.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in the Secrets panel to run AI document extraction and comparison.',
        code: 'API_KEY_NOT_CONFIGURED',
      });
      return;
    }

    const isCompare = body.mode === 'compare' && docs.length === 2;
    const contentBlocks: Array<
      | { type: 'document'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = [];

    for (let i = 0; i < docs.length; i++) {
      const d = docs[i];
      if (!d || typeof d.name !== 'string') continue;
      if (d.base64Data && d.mimeType === 'application/pdf') {
        contentBlocks.push({
          type: 'text',
          text: `Document ${i + 1}: "${d.name}" (PDF attached below):`,
        });
        contentBlocks.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: d.base64Data,
        });
      } else if (typeof d.textContent === 'string' && d.textContent.trim()) {
        contentBlocks.push({
          type: 'text',
          text: `Document ${i + 1}: "${d.name}"\n---\n${d.textContent.slice(0, 45000)}\n---`,
        });
      }
    }

    const taskText =
      typeof body.task === 'string' && body.task.trim()
        ? body.task.trim()
        : isCompare
          ? 'Compare Document 1 and Document 2. Identify strategic objectives, planned targets, reported achievements, indicators with missing data, performance gaps, inconsistencies, and items requiring verification. Cite source document name and page number wherever present.'
          : 'Summarize this document. Extract key tables, indicators, baselines, targets, project activities, reporting periods, and notable gaps. Retain the source document name and page reference for every extracted figure.';

    contentBlocks.push({ type: 'text', text: `\nAnalysis instructions:\n${taskText}` });

    const systemInstruction = [
      'You are the OneFris DataLab Document Intelligence engine.',
      'Strict evidence rules:',
      '1. NEVER invent numbers, targets, dates, or page references absent from the uploaded documents.',
      '2. Every extracted figure or finding MUST cite its source document name (and page number where visible).',
      '3. Clearly mark missing or ambiguous items as "Not reported in source document".',
      '4. Structure output cleanly using concise headings and bullet lists.',
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: contentBlocks,
      system_instruction: systemInstruction,
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      res.status(502).json({ error: 'The AI service returned an empty document analysis.' });
      return;
    }

    res.json({
      answer,
      model: 'gemini-helium',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    handleGeminiError(err, res);
  }
});

// 3. AI Decision Support Centre endpoint (returns structured advisory recommendations)
app.post('/api/ai/decision-support', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      question?: string;
      workspaceSnapshot?: unknown;
    };
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    if (!question) {
      res.status(400).json({ error: 'Please enter a decision support question.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI executive recommendations.',
        code: 'API_KEY_NOT_CONFIGURED',
      });
      return;
    }

    const snapshotStr = JSON.stringify(body.workspaceSnapshot ?? {}, null, 2).slice(0, 60000);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Authorized workspace evidence snapshot:\n\`\`\`json\n${snapshotStr}\n\`\`\`\n\nManagement question: ${question}`,
      system_instruction: [
        'You are the OneFris DataLab AI Decision Support Advisor.',
        'Analyze ONLY the provided workspace evidence snapshot. Never invent figures or claim certainty beyond the evidence.',
        'Clearly distinguish verified evidence from hypotheses and suggested investigations.',
        'Never issue automated organizational decisions; frame outputs as advisory recommendations for human review.',
      ].join('\n'),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            executiveSummary: { type: 'string' },
            recommendations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  issue: { type: 'string' },
                  evidence: { type: 'string' },
                  source: { type: 'string' },
                  possibleExplanation: { type: 'string' },
                  suggestedInvestigation: { type: 'string' },
                  confidenceAndLimitations: { type: 'string' },
                },
                required: [
                  'issue',
                  'evidence',
                  'source',
                  'possibleExplanation',
                  'suggestedInvestigation',
                  'confidenceAndLimitations',
                ],
              },
            },
          },
          required: ['executiveSummary', 'recommendations'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      res.status(502).json({ error: 'The AI service returned an empty advisory response.' });
      return;
    }

    const parsed = JSON.parse(rawJson) as {
      executiveSummary: string;
      recommendations: unknown[];
    };

    res.json({
      ...parsed,
      model: 'gemini-helium',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    handleGeminiError(err, res);
  }
});

// 4. Data Storytelling narrative suggestion endpoint
app.post('/api/ai/story', async (req: Request, res: Response) => {
  try {
    const body = req.body as { slideTitle?: string; datasetContext?: unknown };
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to generate narrative suggestions.',
        code: 'API_KEY_NOT_CONFIGURED',
      });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Draft a crisp executive narrative and 3 factual key findings for a presentation slide titled "${body.slideTitle || 'Key Analytical Findings'}" using ONLY these computed dataset metrics:\n${JSON.stringify(body.datasetContext ?? {}, null, 2).slice(0, 30000)}`,
      system_instruction:
        'Write concise, board-ready prose strictly grounded in the provided numbers. Never invent figures.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            narrative: { type: 'string' },
            keyFindings: { type: 'array', items: { type: 'string' } },
          },
          required: ['narrative', 'keyFindings'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    res.json({
      narrative: typeof parsed.narrative === 'string' ? parsed.narrative : '',
      keyFindings: Array.isArray(parsed.keyFindings) ? parsed.keyFindings : [],
      model: 'gemini-helium',
    });
  } catch (err) {
    handleGeminiError(err, res);
  }
});

// Stage 5 Connected Data Ecosystem routes
registerKoboRoutes(app);
registerOAuthRoutes(app);
registerEcosystemRoutes(app);
// Stage 6 AI Intelligence routes
registerIntelligenceRoutes(app);
// Stage 7 Multi-tenant Platform, Auth, RBAC, Billing, Metering & Support routes
registerPlatformRoutes(app);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OneFris DataLab server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start OneFris DataLab server:', err);
  process.exit(1);
});

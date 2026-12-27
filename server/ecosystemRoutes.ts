import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import {
  type ApiScope,
  createDeveloperApiKey,
  getApiRequestLogs,
  listDeveloperApiKeys,
  recordApiRequestLog,
  revokeDeveloperApiKey,
  rotateDeveloperApiKey,
  storeSecret,
  validateDatabaseHost,
  validateExternalUrl,
  validateReadOnlySql,
  verifyDeveloperApiKey,
  verifyHmacSignature,
} from './security.ts';

interface WebhookEndpoint {
  id: string;
  name: string;
  secretHash: string;
  secretPreview: string;
  createdAt: string;
  events: Array<{
    id: string;
    receivedAt: string;
    payload: unknown;
    verified: boolean;
  }>;
}

interface PublishedSnapshot {
  datasets: Array<{
    id: string;
    name: string;
    rowCount: number;
    columnCount: number;
    updatedAt: string;
    columns: Array<{ name: string; type: string }>;
    sampleRows: Record<string, unknown>[];
  }>;
  indicators: Array<{
    datasetName: string;
    indicator: string;
    value: number;
    type: string;
  }>;
  publishedAt: string;
}

const globalEco = globalThis as typeof globalThis & {
  __onefrisWebhooks?: Map<string, { endpoint: WebhookEndpoint; rawSecret: string }>;
  __onefrisApiSnapshot?: PublishedSnapshot;
};

const webhooks = (globalEco.__onefrisWebhooks ??= new Map());

function getByDotPath(obj: unknown, dotPath: string): unknown {
  if (!dotPath.trim()) return obj;
  return dotPath.split('.').reduce<unknown>((acc, part) => {
    if (acc && typeof acc === 'object' && part in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, obj);
}

export function registerEcosystemRoutes(app: Express): void {
  // =========================================================================
  // 1. REST API Connector Proxy (SSRF-validated)
  // =========================================================================
  app.post('/api/connectors/rest/fetch', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        url?: string;
        method?: 'GET' | 'POST';
        authType?: 'none' | 'bearer' | 'api_key';
        authToken?: string;
        apiKeyHeader?: string;
        jsonPath?: string;
        maxRows?: number;
      };
      const check = await validateExternalUrl(body.url || '');
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }

      const headers: Record<string, string> = { Accept: 'application/json' };
      if (body.authType === 'bearer' && body.authToken?.trim()) {
        headers['Authorization'] = `Bearer ${body.authToken.trim()}`;
      } else if (body.authType === 'api_key' && body.authToken?.trim()) {
        const headerName = (body.apiKeyHeader || 'X-API-Key').replace(/[^a-zA-Z0-9-_]/g, '');
        headers[headerName || 'X-API-Key'] = body.authToken.trim();
      }

      const method = body.method === 'POST' ? 'POST' : 'GET';
      const upstream = await fetch(check.url.toString(), {
        method,
        headers,
        signal: AbortSignal.timeout(15_000),
      });

      if (upstream.status === 429) {
        res.status(429).json({
          error: 'Target API rate limit reached (HTTP 429). Retry after the provider cooldown window.',
          retryAfter: upstream.headers.get('retry-after'),
        });
        return;
      }
      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: `Target REST API returned HTTP ${upstream.status} (${upstream.statusText}).`,
        });
        return;
      }

      const contentType = upstream.headers.get('content-type') || '';
      if (!contentType.includes('json')) {
        const text = (await upstream.text()).slice(0, 5000);
        res.status(415).json({
          error: 'Endpoint did not return JSON content.',
          preview: text.slice(0, 500),
        });
        return;
      }

      const json = await upstream.json();
      const extracted = body.jsonPath ? getByDotPath(json, body.jsonPath) : json;
      const limit = Math.max(1, Math.min(2000, Number(body.maxRows) || 500));
      const rows = Array.isArray(extracted)
        ? extracted.slice(0, limit)
        : extracted && typeof extracted === 'object'
          ? [extracted]
          : [];

      const sampleKeys =
        rows[0] && typeof rows[0] === 'object' ? Object.keys(rows[0] as Record<string, unknown>) : [];

      res.json({
        ok: true,
        status: upstream.status,
        totalExtracted: Array.isArray(extracted) ? extracted.length : rows.length,
        rows,
        detectedFields: sampleKeys,
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'REST API request failed.',
      });
    }
  });

  // =========================================================================
  // 2. Inbound Webhooks (HMAC-SHA256 verified)
  // =========================================================================
  app.get('/api/webhooks', (_req: Request, res: Response) => {
    const list = Array.from(webhooks.values()).map(({ endpoint }) => ({
      id: endpoint.id,
      name: endpoint.name,
      secretPreview: endpoint.secretPreview,
      createdAt: endpoint.createdAt,
      eventCount: endpoint.events.length,
      latestEvents: endpoint.events.slice(0, 10),
    }));
    res.json({ webhooks: list });
  });

  app.post('/api/webhooks', (req: Request, res: Response) => {
    const body = req.body as { name?: string };
    const id = `wh_${crypto.randomBytes(6).toString('hex')}`;
    const rawSecret = `whsec_${crypto.randomBytes(20).toString('base64url')}`;
    const endpoint: WebhookEndpoint = {
      id,
      name: (body.name || 'External Webhook').trim(),
      secretHash: crypto.createHash('sha256').update(rawSecret, 'utf8').digest('hex'),
      secretPreview: `${rawSecret.slice(0, 11)}...`,
      createdAt: new Date().toISOString(),
      events: [],
    };
    webhooks.set(id, { endpoint, rawSecret });
    storeSecret(`webhook:${id}`, rawSecret);
    res.status(201).json({
      id,
      name: endpoint.name,
      signingSecret: rawSecret,
      ingestPath: `/api/webhooks/${id}`,
      createdAt: endpoint.createdAt,
    });
  });

  app.delete('/api/webhooks/:id', (req: Request, res: Response) => {
    webhooks.delete(req.params['id']);
    res.json({ ok: true });
  });

  app.post('/api/webhooks/:id', (req: Request, res: Response) => {
    const found = webhooks.get(req.params['id']);
    if (!found) {
      res.status(404).json({ error: 'Webhook endpoint not found.' });
      return;
    }
    const sig = req.headers['x-onefris-signature'];
    const rawPayload = JSON.stringify(req.body ?? {});
    const verified = verifyHmacSignature(
      rawPayload,
      found.rawSecret,
      typeof sig === 'string' ? sig : undefined
    );
    if (!verified) {
      res.status(401).json({
        error: 'Invalid or missing X-OneFris-Signature (HMAC-SHA256) header.',
      });
      return;
    }
    const ev = {
      id: `evt_${crypto.randomBytes(4).toString('hex')}`,
      receivedAt: new Date().toISOString(),
      payload: req.body,
      verified: true,
    };
    found.endpoint.events.unshift(ev);
    if (found.endpoint.events.length > 50) found.endpoint.events.length = 50;
    res.status(202).json({ accepted: true, eventId: ev.id });
  });

  // =========================================================================
  // 3. Database Connector Validation & Driver Readiness (Read-Only Default)
  // =========================================================================
  app.post('/api/connectors/db/test', (req: Request, res: Response) => {
    const body = req.body as {
      engine?: 'postgresql' | 'mysql' | 'mssql' | 'sqlite';
      host?: string;
      port?: number;
      database?: string;
      username?: string;
      sqlPreview?: string;
    };
    const engine = body.engine || 'postgresql';

    if (body.sqlPreview && body.sqlPreview.trim()) {
      const sqlCheck = validateReadOnlySql(body.sqlPreview);
      if (!sqlCheck.ok) {
        res.status(400).json({ error: sqlCheck.error, code: 'SQL_NOT_READONLY' });
        return;
      }
    }

    if (engine !== 'sqlite') {
      const hostCheck = validateDatabaseHost(body.host || '');
      if (!hostCheck.ok) {
        res.status(400).json({ error: hostCheck.error, code: 'HOST_BLOCKED' });
        return;
      }
    }

    res.status(503).json({
      connected: false,
      engine,
      readOnlyEnforced: true,
      sqlValid: body.sqlPreview ? true : undefined,
      error: `Direct ${engine.toUpperCase()} TCP connections require installing the server database driver and provisioning credentials securely in Settings > Secrets. Connection parameters and read-only SQL syntax were validated safely without storing passwords in the browser.`,
      code: 'DB_DRIVER_NOT_PROVISIONED',
    });
  });

  // =========================================================================
  // 4. Developer API Key Management & Versioned External Access (/api/v1/*)
  // =========================================================================
  app.get('/api/dev-keys', (_req: Request, res: Response) => {
    res.json({ keys: listDeveloperApiKeys(), logs: getApiRequestLogs() });
  });

  app.post('/api/dev-keys', (req: Request, res: Response) => {
    const body = req.body as { name?: string; scopes?: ApiScope[]; rateLimitPerMin?: number };
    const allowed: ApiScope[] = ['datasets:read', 'indicators:read', 'dashboards:read', 'health:read'];
    const scopes: ApiScope[] = Array.isArray(body.scopes)
      ? body.scopes.filter((s): s is ApiScope => allowed.includes(s))
      : ['datasets:read', 'health:read'];
    if (scopes.length === 0) {
      res.status(400).json({ error: 'Select at least one API access scope.' });
      return;
    }
    const created = createDeveloperApiKey(body.name || 'External App', scopes, body.rateLimitPerMin ?? 60);
    res.status(201).json(created);
  });

  app.post('/api/dev-keys/:id/rotate', (req: Request, res: Response) => {
    const rotated = rotateDeveloperApiKey(req.params['id']);
    if (!rotated) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    res.json(rotated);
  });

  app.delete('/api/dev-keys/:id', (req: Request, res: Response) => {
    const ok = revokeDeveloperApiKey(req.params['id']);
    if (!ok) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Publish authorized workspace snapshot for read-only /api/v1/* consumption
  app.post('/api/v1/publish', (req: Request, res: Response) => {
    const body = req.body as Partial<PublishedSnapshot>;
    globalEco.__onefrisApiSnapshot = {
      datasets: Array.isArray(body.datasets) ? body.datasets.slice(0, 25) : [],
      indicators: Array.isArray(body.indicators) ? body.indicators.slice(0, 100) : [],
      publishedAt: new Date().toISOString(),
    };
    res.json({
      ok: true,
      datasetCount: globalEco.__onefrisApiSnapshot.datasets.length,
      publishedAt: globalEco.__onefrisApiSnapshot.publishedAt,
    });
  });

  const extractApiKey = (req: Request): string | undefined => {
    const auth = req.headers.authorization;
    if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
      return auth.slice(7).trim();
    }
    const xKey = req.headers['x-api-key'];
    return typeof xKey === 'string' ? xKey.trim() : undefined;
  };

  app.get('/api/v1/docs', (_req: Request, res: Response) => {
    res.json({
      version: '1.0.0',
      title: 'OneFris DataLab External API',
      auth: 'Bearer <ofd_live_...> or X-API-Key header',
      endpoints: [
        { method: 'GET', path: '/api/v1/health', scope: 'health:read', description: 'Check API availability.' },
        { method: 'GET', path: '/api/v1/datasets', scope: 'datasets:read', description: 'List published datasets.' },
        { method: 'GET', path: '/api/v1/datasets/:id', scope: 'datasets:read', description: 'Retrieve schema and sample rows for a published dataset.' },
        { method: 'GET', path: '/api/v1/indicators', scope: 'indicators:read', description: 'Retrieve computed summary indicator values.' },
      ],
    });
  });

  app.get('/api/v1/health', (req: Request, res: Response) => {
    const check = verifyDeveloperApiKey(extractApiKey(req), 'health:read');
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }
    recordApiRequestLog({ keyId: check.record.id, keyName: check.record.name, method: 'GET', path: '/api/v1/health', status: 200 });
    res.json({ status: 'ok', version: 'v1', timestamp: new Date().toISOString() });
  });

  app.get('/api/v1/datasets', (req: Request, res: Response) => {
    const check = verifyDeveloperApiKey(extractApiKey(req), 'datasets:read');
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }
    recordApiRequestLog({ keyId: check.record.id, keyName: check.record.name, method: 'GET', path: '/api/v1/datasets', status: 200 });
    const snap = globalEco.__onefrisApiSnapshot;
    res.json({
      publishedAt: snap?.publishedAt ?? null,
      datasets: (snap?.datasets ?? []).map(({ sampleRows: _s, ...meta }) => meta),
    });
  });

  app.get('/api/v1/datasets/:id', (req: Request, res: Response) => {
    const check = verifyDeveloperApiKey(extractApiKey(req), 'datasets:read');
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }
    const ds = globalEco.__onefrisApiSnapshot?.datasets.find((d) => d.id === req.params['id']);
    const status = ds ? 200 : 404;
    recordApiRequestLog({ keyId: check.record.id, keyName: check.record.name, method: 'GET', path: `/api/v1/datasets/${req.params['id']}`, status });
    if (!ds) {
      res.status(404).json({ error: 'Published dataset not found.' });
      return;
    }
    res.json(ds);
  });

  app.get('/api/v1/indicators', (req: Request, res: Response) => {
    const check = verifyDeveloperApiKey(extractApiKey(req), 'indicators:read');
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }
    recordApiRequestLog({ keyId: check.record.id, keyName: check.record.name, method: 'GET', path: '/api/v1/indicators', status: 200 });
    res.json({
      publishedAt: globalEco.__onefrisApiSnapshot?.publishedAt ?? null,
      indicators: globalEco.__onefrisApiSnapshot?.indicators ?? [],
    });
  });

  // =========================================================================
  // 5. Integration Health Monitor Endpoint
  // =========================================================================
  app.get('/api/health/integrations', (_req: Request, res: Response) => {
    const geminiConfigured = Boolean(
      process.env['GEMINI_API_KEY']?.trim() &&
        process.env['GEMINI_API_KEY']?.trim() !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      serverOnline: true,
      timestamp: new Date().toISOString(),
      services: {
        geminiAi: { configured: geminiConfigured },
        koboProxy: { available: true },
        restProxy: { available: true },
        webhooks: { activeCount: webhooks.size },
        developerApi: { activeKeys: listDeveloperApiKeys().filter((k) => !k.revoked).length },
        onedriveOAuth: {
          configured: Boolean(process.env['ONEDRIVE_CLIENT_ID'] && process.env['ONEDRIVE_CLIENT_SECRET']),
        },
        dropboxOAuth: {
          configured: Boolean(process.env['DROPBOX_CLIENT_ID'] && process.env['DROPBOX_CLIENT_SECRET']),
        },
      },
    });
  });
}

import type { Express, Request, Response } from 'express';
import {
  deleteSecret,
  getSecretMeta,
  retrieveSecret,
  storeSecret,
  validateExternalUrl,
} from './security.ts';

function normalizeKoboServer(raw: string): string {
  let clean = raw.trim().replace(/\/+$/, '');
  if (clean.endsWith('/api/v2')) clean = clean.slice(0, -7);
  return clean;
}

function resolveToken(body: { apiToken?: string; profileId?: string }): string | null {
  if (typeof body.apiToken === 'string' && body.apiToken.trim()) {
    return body.apiToken.trim();
  }
  const keyId = `kobo:${(body.profileId || 'default').trim()}`;
  return retrieveSecret(keyId);
}

interface KoboSurveyItem {
  name?: string;
  $autoname?: string;
  type?: string;
  label?: string[] | string;
  select_from_list_name?: string;
}

interface KoboChoiceItem {
  list_name?: string;
  name?: string;
  label?: string[] | string;
}

function pickLabel(label: string[] | string | undefined, fallback: string): string {
  if (typeof label === 'string' && label.trim()) return label.trim();
  if (Array.isArray(label) && typeof label[0] === 'string' && label[0].trim()) return label[0].trim();
  return fallback;
}

function flattenKoboRecord(
  record: Record<string, unknown>,
  options: {
    labelMap: Map<string, string>;
    selectMultipleCols: Set<string>;
    useLabels: boolean;
    repeatMode: 'flatten' | 'count' | 'json';
    selectMultiMode: 'space' | 'semicolon' | 'columns';
    includeMetadata: boolean;
  }
): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  const metaAllow = new Set(['_id', '_uuid', '_submission_time', '_submitted_by', '_validation_status', 'start', 'end', 'today']);

  for (const [rawKey, rawVal] of Object.entries(record)) {
    const isMeta = rawKey.startsWith('_');
    if (isMeta && !options.includeMetadata) continue;
    if (isMeta && !metaAllow.has(rawKey)) continue;

    const baseKey = rawKey.split('/').pop() ?? rawKey;
    const colName =
      !isMeta && options.useLabels && options.labelMap.has(baseKey)
        ? options.labelMap.get(baseKey)!
        : rawKey;

    if (rawVal === null || rawVal === undefined) {
      out[colName] = null;
      continue;
    }

    if (Array.isArray(rawVal)) {
      if (options.repeatMode === 'count') {
        out[`${colName}_count`] = rawVal.length;
      } else if (options.repeatMode === 'json') {
        out[colName] = JSON.stringify(rawVal);
      } else {
        // Flatten first summary row & record count
        out[`${colName}_count`] = rawVal.length;
        const first = rawVal[0];
        if (first && typeof first === 'object') {
          for (const [nestedK, nestedV] of Object.entries(first as Record<string, unknown>)) {
            out[`${colName}.${nestedK}`] =
              nestedV === null || nestedV === undefined
                ? null
                : typeof nestedV === 'object'
                  ? JSON.stringify(nestedV)
                  : (nestedV as string | number | boolean);
          }
        } else {
          out[colName] = rawVal.map(String).join('; ');
        }
      }
      continue;
    }

    if (typeof rawVal === 'object') {
      if (rawKey === '_validation_status') {
        const label = (rawVal as { label?: string }).label;
        out[colName] = label ?? null;
      } else {
        out[colName] = JSON.stringify(rawVal);
      }
      continue;
    }

    // Handle select_multiple space-separated tokens
    if (options.selectMultipleCols.has(baseKey) && typeof rawVal === 'string') {
      const tokens = rawVal.trim().split(/\s+/).filter(Boolean);
      if (options.selectMultiMode === 'semicolon') {
        out[colName] = tokens.join('; ');
      } else if (options.selectMultiMode === 'columns') {
        out[colName] = tokens.join(', ');
        for (const tok of tokens) {
          out[`${colName} [${tok}]`] = 1;
        }
      } else {
        out[colName] = tokens.join(' ');
      }
      continue;
    }

    out[colName] = rawVal as string | number | boolean;
  }

  return out;
}

export function registerKoboRoutes(app: Express): void {
  // Vault status check (never exposes token)
  app.get('/api/connectors/kobo/token-status', (req: Request, res: Response) => {
    const profileId = typeof req.query['profileId'] === 'string' ? req.query['profileId'] : 'default';
    res.json(getSecretMeta(`kobo:${profileId}`));
  });

  app.delete('/api/connectors/kobo/token', (req: Request, res: Response) => {
    const profileId = typeof req.query['profileId'] === 'string' ? req.query['profileId'] : 'default';
    deleteSecret(`kobo:${profileId}`);
    res.json({ ok: true });
  });

  // 1. Test KoboToolbox authentication & optionally store token encrypted in server vault
  app.post('/api/connectors/kobo/test', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        serverUrl?: string;
        apiToken?: string;
        saveToken?: boolean;
        profileId?: string;
      };
      const serverUrl = normalizeKoboServer(body.serverUrl || 'https://kf.kobotoolbox.org');
      const check = await validateExternalUrl(serverUrl);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }

      const token = resolveToken(body);
      if (!token) {
        res.status(400).json({ error: 'Provide a KoboToolbox API token to test authentication.' });
        return;
      }

      const target = `${serverUrl}/api/v2/assets/?format=json&limit=1`;
      const upstream = await fetch(target, {
        headers: {
          Authorization: `Token ${token}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12_000),
      });

      if (upstream.status === 401 || upstream.status === 403) {
        res.status(upstream.status).json({
          error: 'KoboToolbox rejected the API token. Verify the token in your KoboToolbox Account Settings.',
          code: 'KOBO_AUTH_FAILED',
        });
        return;
      }
      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: `KoboToolbox returned HTTP ${upstream.status}. Check the server endpoint URL.`,
          code: 'KOBO_HTTP_ERROR',
        });
        return;
      }

      const data = (await upstream.json()) as { count?: number; results?: unknown[] };
      let tokenMeta: { stored: boolean; hint?: string; updatedAt?: string } = { stored: false };
      if (body.saveToken && typeof body.apiToken === 'string' && body.apiToken.trim()) {
        const stored = storeSecret(`kobo:${(body.profileId || 'default').trim()}`, body.apiToken.trim());
        tokenMeta = { stored: true, ...stored };
      }

      res.json({
        connected: true,
        serverUrl,
        totalAssets: typeof data.count === 'number' ? data.count : Array.isArray(data.results) ? data.results.length : 0,
        tokenMeta,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach KoboToolbox server.';
      res.status(500).json({ error: `KoboToolbox connection failed: ${msg}` });
    }
  });

  // 2. Discover projects / deployed forms
  app.post('/api/connectors/kobo/forms', async (req: Request, res: Response) => {
    try {
      const body = req.body as { serverUrl?: string; apiToken?: string; profileId?: string };
      const serverUrl = normalizeKoboServer(body.serverUrl || 'https://kf.kobotoolbox.org');
      const check = await validateExternalUrl(serverUrl);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }

      const token = resolveToken(body);
      if (!token) {
        res.status(401).json({ error: 'No KoboToolbox API token provided or saved in the server vault.' });
        return;
      }

      const upstream = await fetch(`${serverUrl}/api/v2/assets/?format=json&limit=100`, {
        headers: {
          Authorization: `Token ${token}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15_000),
      });

      if (!upstream.ok) {
        res.status(upstream.status).json({
          error:
            upstream.status === 401
              ? 'KoboToolbox authentication failed. Re-enter a valid API token.'
              : `Unable to list forms (HTTP ${upstream.status}).`,
        });
        return;
      }

      const data = (await upstream.json()) as {
        results?: Array<{
          uid?: string;
          name?: string;
          asset_type?: string;
          has_deployment?: boolean;
          deployment__submission_count?: number;
          date_modified?: string;
          date_deployed?: string;
          settings?: { sector?: { label?: string }; country?: Array<{ label?: string }> };
        }>;
      };

      const forms = (data.results ?? [])
        .filter((a) => !a.asset_type || a.asset_type === 'survey')
        .map((a) => ({
          uid: a.uid ?? '',
          name: a.name ?? 'Untitled form',
          deployed: Boolean(a.has_deployment),
          submissionCount:
            typeof a.deployment__submission_count === 'number' ? a.deployment__submission_count : 0,
          dateModified: a.date_modified ?? null,
          dateDeployed: a.date_deployed ?? null,
          sector: a.settings?.sector?.label ?? null,
        }));

      res.json({ forms, fetchedAt: new Date().toISOString() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to retrieve KoboToolbox forms.',
      });
    }
  });

  // 3. Import or incrementally sync submissions with label preservation & repeat handling
  app.post('/api/connectors/kobo/submissions', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        serverUrl?: string;
        apiToken?: string;
        profileId?: string;
        formUid?: string;
        limit?: number;
        sinceSubmissionTime?: string;
        useLabels?: boolean;
        repeatMode?: 'flatten' | 'count' | 'json';
        selectMultiMode?: 'space' | 'semicolon' | 'columns';
        includeMetadata?: boolean;
      };

      const serverUrl = normalizeKoboServer(body.serverUrl || 'https://kf.kobotoolbox.org');
      const check = await validateExternalUrl(serverUrl);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }

      const formUid = (body.formUid || '').trim();
      if (!formUid || !/^[a-zA-Z0-9_-]+$/.test(formUid)) {
        res.status(400).json({ error: 'Valid KoboToolbox form UID is required.' });
        return;
      }

      const token = resolveToken(body);
      if (!token) {
        res.status(401).json({ error: 'No KoboToolbox API token provided or saved.' });
        return;
      }

      // Fetch asset schema for question labels & select_multiple detection
      const labelMap = new Map<string, string>();
      const selectMultipleCols = new Set<string>();
      const schemaResp = await fetch(`${serverUrl}/api/v2/assets/${encodeURIComponent(formUid)}/?format=json`, {
        headers: { Authorization: `Token ${token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });

      let formName = formUid;
      if (schemaResp.ok) {
        const asset = (await schemaResp.json()) as {
          name?: string;
          content?: { survey?: KoboSurveyItem[]; choices?: KoboChoiceItem[] };
        };
        if (asset.name) formName = asset.name;
        const survey = asset.content?.survey ?? [];
        for (const q of survey) {
          const qName = q.name || q.$autoname;
          if (!qName) continue;
          if (q.type && (q.type.startsWith('begin_') || q.type.startsWith('end_'))) continue;
          labelMap.set(qName, pickLabel(q.label, qName));
          if (q.type && q.type.startsWith('select_multiple')) {
            selectMultipleCols.add(qName);
          }
        }
      }

      const limit = Math.max(1, Math.min(2000, Number(body.limit) || 500));
      const params = new URLSearchParams({ format: 'json', limit: String(limit) });
      if (body.sinceSubmissionTime && body.sinceSubmissionTime.trim()) {
        params.set(
          'query',
          JSON.stringify({ _submission_time: { $gt: body.sinceSubmissionTime.trim() } })
        );
      }

      const dataResp = await fetch(
        `${serverUrl}/api/v2/assets/${encodeURIComponent(formUid)}/data/?${params.toString()}`,
        {
          headers: { Authorization: `Token ${token}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(25_000),
        }
      );

      if (!dataResp.ok) {
        res.status(dataResp.status).json({
          error: `KoboToolbox submissions request failed (HTTP ${dataResp.status}).`,
        });
        return;
      }

      const payload = (await dataResp.json()) as {
        count?: number;
        next?: string | null;
        results?: Record<string, unknown>[];
      };
      const rawResults = Array.isArray(payload.results) ? payload.results : [];

      const rows = rawResults.map((rec) =>
        flattenKoboRecord(rec, {
          labelMap,
          selectMultipleCols,
          useLabels: body.useLabels !== false,
          repeatMode: body.repeatMode ?? 'flatten',
          selectMultiMode: body.selectMultiMode ?? 'semicolon',
          includeMetadata: body.includeMetadata !== false,
        })
      );

      const latestTimestamp = rawResults.reduce<string | null>((max, r) => {
        const ts = typeof r['_submission_time'] === 'string' ? r['_submission_time'] : null;
        if (!ts) return max;
        if (!max || ts > max) return ts;
        return max;
      }, body.sinceSubmissionTime ?? null);

      res.json({
        formUid,
        formName,
        totalAvailable: typeof payload.count === 'number' ? payload.count : rawResults.length,
        fetchedCount: rows.length,
        hasMore: Boolean(payload.next),
        latestSubmissionTime: latestTimestamp,
        rows,
        syncedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to import KoboToolbox submissions.',
      });
    }
  });
}

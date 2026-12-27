import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';

// Follow oauth-integration SKILL.md invariants strictly for optional 3P OAuth (OneDrive & Dropbox)
const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 500;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 2000;

export type ThirdPartyOAuthProvider = 'onedrive' | 'dropbox';

interface PendingStateEntry {
  provider: ThirdPartyOAuthProvider;
  nonceHash: string;
  expiresAt: number;
}

interface SessionEntry {
  provider: ThirdPartyOAuthProvider;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

const globalOAuth = globalThis as typeof globalThis & {
  __onefris3pStates?: Map<string, PendingStateEntry>;
  __onefris3pSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalOAuth.__onefris3pStates ??= new Map());
const sessions = (globalOAuth.__onefris3pSessions ??= new Map());

const STATE_COOKIE = 'of_oauth_state_nonce';
const SESSION_COOKIE_PREFIX = 'of_oauth_sid_';

const PROVIDER_CONFIG: Record<
  ThirdPartyOAuthProvider,
  {
    name: string;
    clientIdEnv: string;
    clientSecretEnv: string;
    authorizeUrl: string;
    tokenUrl: string;
    scope: string;
  }
> = {
  onedrive: {
    name: 'Microsoft OneDrive',
    clientIdEnv: 'ONEDRIVE_CLIENT_ID',
    clientSecretEnv: 'ONEDRIVE_CLIENT_SECRET',
    authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scope: 'Files.Read offline_access User.Read',
  },
  dropbox: {
    name: 'Dropbox',
    clientIdEnv: 'DROPBOX_CLIENT_ID',
    clientSecretEnv: 'DROPBOX_CLIENT_SECRET',
    authorizeUrl: 'https://www.dropbox.com/oauth2/authorize',
    tokenUrl: 'https://api.dropboxapi.com/oauth2/token',
    scope: 'files.metadata.read files.content.read',
  },
};

function getAppUrl(): string {
  return (process.env['APP_URL'] || 'http://localhost:3000').replace(/\/+$/, '');
}

function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

function isAllowedOrigin(origin: string | undefined): boolean {
  return Boolean(origin && origin === getExpectedOrigin());
}

function getRedirectUri(): string {
  return `${getAppUrl()}/auth/callback`;
}

function sha256Hex(v: string): string {
  return crypto.createHash('sha256').update(v, 'utf8').digest('hex');
}

function renderCallbackHtml(success: boolean, provider: string, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider }
    : { type: 'OAUTH_AUTH_ERROR', provider, error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>OneFris DataLab — OAuth</title></head>
  <body style="font-family:sans-serif;padding:24px;color:#172B3A;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${success ? 'Authentication successful. You may close this window.' : 'Authentication failed. You may close this window.'}</p>
  </body>
</html>`;
}

const COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function parseProvider(raw: string | undefined): ThirdPartyOAuthProvider | null {
  if (raw === 'onedrive' || raw === 'dropbox') return raw;
  return null;
}

export function registerOAuthRoutes(app: Express): void {
  // Honest readiness check for optional 3P OAuth providers
  app.get('/api/connectors/oauth/status', (req: Request, res: Response) => {
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies ?? {};
    const providers = (Object.keys(PROVIDER_CONFIG) as ThirdPartyOAuthProvider[]).map((id) => {
      const cfg = PROVIDER_CONFIG[id];
      const configured = Boolean(
        process.env[cfg.clientIdEnv]?.trim() && process.env[cfg.clientSecretEnv]?.trim()
      );
      const sid = cookies[`${SESSION_COOKIE_PREFIX}${id}`];
      const sess = sid ? sessions.get(sid) : undefined;
      const connected = Boolean(sess && sess.expiresAt > Date.now());
      return {
        id,
        name: cfg.name,
        configured,
        connected,
        clientIdEnv: cfg.clientIdEnv,
        clientSecretEnv: cfg.clientSecretEnv,
        callbackUrl: getRedirectUri(),
      };
    });
    res.json({ providers });
  });

  // Start popup flow — returns provider authorize URL directly
  app.get('/api/auth/:provider/url', (req: Request, res: Response) => {
    const provider = parseProvider(req.params['provider']);
    if (!provider) {
      res.status(404).json({ error: 'Unknown OAuth provider.' });
      return;
    }
    const cfg = PROVIDER_CONFIG[provider];
    const clientId = process.env[cfg.clientIdEnv]?.trim();
    const clientSecret = process.env[cfg.clientSecretEnv]?.trim();
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error: `${cfg.name} OAuth requires ${cfg.clientIdEnv} and ${cfg.clientSecretEnv} configured in Settings > Secrets.`,
        code: 'OAUTH_NOT_CONFIGURED',
      });
      return;
    }

    const now = Date.now();
    for (const [k, v] of pendingStates.entries()) {
      if (v.expiresAt <= now) pendingStates.delete(k);
    }
    while (pendingStates.size >= MAX_PENDING_STATES) {
      const oldest = pendingStates.keys().next().value;
      if (!oldest) break;
      pendingStates.delete(oldest);
    }

    const state = crypto.randomBytes(32).toString('hex');
    const nonce = crypto.randomBytes(32).toString('hex');
    pendingStates.set(state, {
      provider,
      nonceHash: sha256Hex(nonce),
      expiresAt: now + STATE_TTL_MS,
    });

    res.cookie(STATE_COOKIE, nonce, { ...STATE_COOKIE_BASE, maxAge: STATE_TTL_MS });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri(),
      response_type: 'code',
      scope: cfg.scope,
      state,
    });
    if (provider === 'dropbox') params.set('token_access_type', 'offline');
    res.json({ url: `${cfg.authorizeUrl}?${params.toString()}` });
  });

  // Callback handler — both with and without trailing slash
  app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies ?? {};
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const oauthErr = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const nonce = cookies[STATE_COOKIE];

    res.clearCookie(STATE_COOKIE, STATE_COOKIE_BASE);

    const entry = state ? pendingStates.get(state) : undefined;
    if (state) pendingStates.delete(state);

    if (oauthErr || !code || !entry || !nonce || entry.expiresAt <= Date.now()) {
      res.status(400).type('html').send(renderCallbackHtml(false, entry?.provider ?? 'unknown', oauthErr || 'Invalid OAuth state'));
      return;
    }

    const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
    const actualBuf = Buffer.from(sha256Hex(nonce), 'utf8');
    if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      res.status(400).type('html').send(renderCallbackHtml(false, entry.provider, 'CSRF state mismatch'));
      return;
    }

    const cfg = PROVIDER_CONFIG[entry.provider as ThirdPartyOAuthProvider];
    try {
      const tokenResp = await fetch(cfg.tokenUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: process.env[cfg.clientIdEnv]?.trim() || '',
          client_secret: process.env[cfg.clientSecretEnv]?.trim() || '',
          code,
          redirect_uri: getRedirectUri(),
        }),
      });
      const data = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        error?: string;
      };
      if (!tokenResp.ok || !data.access_token) {
        throw new Error(data.error || 'Token exchange failed');
      }

      const now = Date.now();
      for (const [k, v] of sessions.entries()) {
        if (v.expiresAt <= now) sessions.delete(k);
      }
      while (sessions.size >= MAX_SESSIONS) {
        const oldest = sessions.keys().next().value;
        if (!oldest) break;
        sessions.delete(oldest);
      }

      const sessionId = crypto.randomBytes(32).toString('hex');
      sessions.set(sessionId, {
        provider: entry.provider,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt: now + SESSION_TTL_MS,
      });

      res.cookie(`${SESSION_COOKIE_PREFIX}${entry.provider}`, sessionId, {
        ...COOKIE_BASE,
        maxAge: SESSION_TTL_MS,
      });
      res.type('html').send(renderCallbackHtml(true, entry.provider));
    } catch (err) {
      res
        .status(500)
        .type('html')
        .send(renderCallbackHtml(false, entry.provider, err instanceof Error ? err.message : 'Token exchange error'));
    }
  });

  app.post('/api/auth/:provider/logout', (req: Request, res: Response) => {
    if (!isAllowedOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const provider = parseProvider(req.params['provider']);
    if (!provider) {
      res.status(404).json({ error: 'Unknown provider' });
      return;
    }
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies ?? {};
    const cookieName = `${SESSION_COOKIE_PREFIX}${provider}`;
    const sid = cookies[cookieName];
    if (sid) sessions.delete(sid);
    res.clearCookie(cookieName, COOKIE_BASE);
    res.json({ ok: true });
  });

  // Browse authorized OneDrive files (when connected)
  app.get('/api/connectors/onedrive/files', async (req: Request, res: Response) => {
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies ?? {};
    const sid = cookies[`${SESSION_COOKIE_PREFIX}onedrive`];
    const sess = sid ? sessions.get(sid) : undefined;
    if (!sess || sess.expiresAt <= Date.now()) {
      res.status(401).json({ error: 'Not connected to Microsoft OneDrive.' });
      return;
    }
    try {
      const resp = await fetch(
        'https://graph.microsoft.com/v1.0/me/drive/root/children?$top=50&$select=id,name,size,file,lastModifiedDateTime',
        { headers: { Authorization: `Bearer ${sess.accessToken}` } }
      );
      if (!resp.ok) {
        res.status(resp.status).json({ error: `OneDrive API returned HTTP ${resp.status}.` });
        return;
      }
      res.json(await resp.json());
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'OneDrive request failed.' });
    }
  });

  // Browse authorized Dropbox files (when connected)
  app.get('/api/connectors/dropbox/files', async (req: Request, res: Response) => {
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies ?? {};
    const sid = cookies[`${SESSION_COOKIE_PREFIX}dropbox`];
    const sess = sid ? sessions.get(sid) : undefined;
    if (!sess || sess.expiresAt <= Date.now()) {
      res.status(401).json({ error: 'Not connected to Dropbox.' });
      return;
    }
    try {
      const resp = await fetch('https://api.dropboxapi.com/2/files/list_folder', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sess.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ path: '', limit: 50 }),
      });
      if (!resp.ok) {
        res.status(resp.status).json({ error: `Dropbox API returned HTTP ${resp.status}.` });
        return;
      }
      res.json(await resp.json());
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Dropbox request failed.' });
    }
  });
}

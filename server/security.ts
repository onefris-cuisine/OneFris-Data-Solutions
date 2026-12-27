import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

// =========================================================================
// 1. SSRF Protection for Outbound HTTP Requests (Kobo, REST API, DB host)
// =========================================================================

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // Unique local
  if (lower.startsWith('fe80:') || lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true; // Link-local
  }
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
  }
  return false;
}

export function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return true;
}

export function isDisallowedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return true;
  if (lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.local') || lower.endsWith('.internal')) {
    return true;
  }
  if (lower === 'metadata.google.internal') return true;
  if (net.isIP(lower)) return isPrivateIp(lower);
  return false;
}

export async function validateExternalUrl(rawUrl: string): Promise<{ ok: true; url: URL } | { ok: false; error: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Invalid URL format. Include https:// prefix.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only https:// and http:// URLs are permitted.' };
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (isDisallowedHostname(hostname)) {
    return { ok: false, error: 'Connections to localhost, internal, or private network addresses are blocked for security.' };
  }

  // Verify DNS resolution does not point to a private/metadata address
  if (!net.isIP(hostname)) {
    try {
      const addresses = await dns.lookup(hostname, { all: true });
      if (addresses.length === 0) {
        return { ok: false, error: 'Unable to resolve hostname.' };
      }
      for (const entry of addresses) {
        if (isPrivateIp(entry.address)) {
          return { ok: false, error: 'Resolved host points to a restricted private or loopback IP address.' };
        }
      }
    } catch {
      return { ok: false, error: `Could not resolve hostname "${hostname}". Verify the server address.` };
    }
  }

  return { ok: true, url: parsed };
}

export function validateDatabaseHost(host: string): { ok: true } | { ok: false; error: string } {
  const trimmed = host.trim();
  if (!trimmed) return { ok: false, error: 'Database host is required.' };
  if (isDisallowedHostname(trimmed)) {
    return { ok: false, error: 'Loopback, metadata, and private RFC1918 database addresses cannot be probed from this server environment.' };
  }
  return { ok: true };
}

// =========================================================================
// 2. AES-256-GCM Encrypted Server-Side Credential Vault
// =========================================================================

const globalVault = globalThis as typeof globalThis & {
  __onefrisVaultKey?: Buffer;
  __onefrisSecrets?: Map<string, EncryptedEntry>;
};

interface EncryptedEntry {
  iv: string;
  tag: string;
  ciphertext: string;
  updatedAt: string;
  hint: string;
}

function getVaultKey(): Buffer {
  if (globalVault.__onefrisVaultKey) return globalVault.__onefrisVaultKey;
  const envKey = process.env['VAULT_ENCRYPTION_KEY']?.trim();
  if (envKey && envKey.length >= 16) {
    globalVault.__onefrisVaultKey = crypto.createHash('sha256').update(envKey, 'utf8').digest();
  } else {
    // Ephemeral in-memory key per process (never hardcoded, never written to client)
    globalVault.__onefrisVaultKey = crypto.randomBytes(32);
  }
  return globalVault.__onefrisVaultKey;
}

const secretStore = (globalVault.__onefrisSecrets ??= new Map<string, EncryptedEntry>());

export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 6) return '••••••';
  return `${trimmed.slice(0, 3)}••••${trimmed.slice(-3)}`;
}

export function storeSecret(keyId: string, plaintext: string): { hint: string; updatedAt: string } {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const updatedAt = new Date().toISOString();
  const hint = maskSecret(plaintext);

  secretStore.set(keyId, {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
    updatedAt,
    hint,
  });

  return { hint, updatedAt };
}

export function retrieveSecret(keyId: string): string | null {
  const entry = secretStore.get(keyId);
  if (!entry) return null;
  try {
    const key = getVaultKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(entry.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(entry.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(entry.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function getSecretMeta(keyId: string): { stored: boolean; hint?: string; updatedAt?: string } {
  const entry = secretStore.get(keyId);
  if (!entry) return { stored: false };
  return { stored: true, hint: entry.hint, updatedAt: entry.updatedAt };
}

export function deleteSecret(keyId: string): void {
  secretStore.delete(keyId);
}

// =========================================================================
// 3. Developer API Keys (SHA-256 hashed), Scopes, Rate Limiting & Logs
// =========================================================================

export type ApiScope = 'datasets:read' | 'indicators:read' | 'dashboards:read' | 'health:read';

export interface DeveloperApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  keyHash: string;
  scopes: ApiScope[];
  rateLimitPerMin: number;
  createdAt: string;
  lastUsedAt: string | null;
  requestCount: number;
  revoked: boolean;
}

export interface ApiRequestLogEntry {
  id: string;
  keyId: string;
  keyName: string;
  method: string;
  path: string;
  status: number;
  timestamp: string;
}

const globalApi = globalThis as typeof globalThis & {
  __onefrisApiKeys?: DeveloperApiKeyRecord[];
  __onefrisApiLogs?: ApiRequestLogEntry[];
  __onefrisRateBuckets?: Map<string, number[]>;
};

const apiKeys = (globalApi.__onefrisApiKeys ??= []);
const apiLogs = (globalApi.__onefrisApiLogs ??= []);
const rateBuckets = (globalApi.__onefrisRateBuckets ??= new Map<string, number[]>());

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createDeveloperApiKey(name: string, scopes: ApiScope[], rateLimitPerMin = 60) {
  const rawKey = `ofd_live_${crypto.randomBytes(24).toString('base64url')}`;
  const record: DeveloperApiKeyRecord = {
    id: `key_${crypto.randomBytes(6).toString('hex')}`,
    name: name.trim() || 'API Client',
    prefix: `${rawKey.slice(0, 14)}...`,
    keyHash: sha256(rawKey),
    scopes,
    rateLimitPerMin: Math.max(5, Math.min(600, rateLimitPerMin)),
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    requestCount: 0,
    revoked: false,
  };
  apiKeys.unshift(record);
  const { keyHash: _omit, ...safeRecord } = record;
  return { rawKey, record: safeRecord };
}

export function listDeveloperApiKeys() {
  return apiKeys.map(({ keyHash: _omit, ...rest }) => rest);
}

export function revokeDeveloperApiKey(id: string): boolean {
  const target = apiKeys.find((k) => k.id === id);
  if (!target) return false;
  target.revoked = true;
  return true;
}

export function rotateDeveloperApiKey(id: string) {
  const target = apiKeys.find((k) => k.id === id);
  if (!target) return null;
  const rawKey = `ofd_live_${crypto.randomBytes(24).toString('base64url')}`;
  target.prefix = `${rawKey.slice(0, 14)}...`;
  target.keyHash = sha256(rawKey);
  target.revoked = false;
  const { keyHash: _omit, ...safeRecord } = target;
  return { rawKey, record: safeRecord };
}

export function checkRateLimit(bucketKey: string, limitPerMin: number): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const windowStart = now - 60_000;
  const prev = rateBuckets.get(bucketKey) ?? [];
  const active = prev.filter((ts) => ts > windowStart);
  if (active.length >= limitPerMin) {
    rateBuckets.set(bucketKey, active);
    return { allowed: false, remaining: 0 };
  }
  active.push(now);
  rateBuckets.set(bucketKey, active);
  return { allowed: true, remaining: Math.max(0, limitPerMin - active.length) };
}

export function verifyDeveloperApiKey(
  rawKey: string | undefined,
  requiredScope: ApiScope
): { ok: true; record: DeveloperApiKeyRecord } | { ok: false; status: number; error: string } {
  if (!rawKey) {
    return { ok: false, status: 401, error: 'Missing API key. Provide Authorization: Bearer <key> or X-API-Key header.' };
  }
  const incomingHash = Buffer.from(sha256(rawKey.trim()), 'utf8');
  const match = apiKeys.find((k) => {
    const stored = Buffer.from(k.keyHash, 'utf8');
    return stored.length === incomingHash.length && crypto.timingSafeEqual(stored, incomingHash);
  });
  if (!match || match.revoked) {
    return { ok: false, status: 401, error: 'Invalid or revoked API key.' };
  }
  if (!match.scopes.includes(requiredScope)) {
    return { ok: false, status: 403, error: `API key lacks required scope "${requiredScope}".` };
  }
  const rl = checkRateLimit(match.id, match.rateLimitPerMin);
  if (!rl.allowed) {
    return { ok: false, status: 429, error: 'Rate limit exceeded. Retry after 60 seconds.' };
  }
  match.lastUsedAt = new Date().toISOString();
  match.requestCount += 1;
  return { ok: true, record: match };
}

export function recordApiRequestLog(entry: Omit<ApiRequestLogEntry, 'id' | 'timestamp'>): void {
  apiLogs.unshift({
    ...entry,
    id: `log_${crypto.randomBytes(4).toString('hex')}`,
    timestamp: new Date().toISOString(),
  });
  if (apiLogs.length > 100) apiLogs.length = 100;
}

export function getApiRequestLogs(): ApiRequestLogEntry[] {
  return apiLogs;
}

// =========================================================================
// 4. Webhook HMAC-SHA256 Signature Verification
// =========================================================================

export function verifyHmacSignature(payload: string, secret: string, signatureHeader: string | undefined): boolean {
  if (!signatureHeader || !secret) return false;
  const normalized = signatureHeader.replace(/^sha256=/i, '').trim();
  const expected = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  const a = Buffer.from(normalized, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// =========================================================================
// 5. Read-Only SQL Validation Helper
// =========================================================================

export function validateReadOnlySql(sql: string): { ok: true } | { ok: false; error: string } {
  const cleaned = sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
  if (!cleaned) return { ok: false, error: 'SQL query cannot be empty.' };
  if (cleaned.includes(';') && cleaned.indexOf(';') < cleaned.length - 1) {
    return { ok: false, error: 'Multiple stacked SQL statements are not allowed.' };
  }
  if (!/^(select|with)\b/i.test(cleaned)) {
    return { ok: false, error: 'Only read-only SELECT or WITH queries are permitted.' };
  }
  const forbidden = /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|exec|execute|copy|attach|detach|pragma|merge|replace)\b/i;
  if (forbidden.test(cleaned)) {
    return { ok: false, error: 'Query contains disallowed write or administrative SQL keywords.' };
  }
  return { ok: true };
}

import type { DataRow } from '../types';

export interface KoboFormItem {
  uid: string;
  name: string;
  deployed: boolean;
  submissionCount: number;
  dateModified: string | null;
  dateDeployed: string | null;
  sector: string | null;
}

export interface KoboTokenStatus {
  stored: boolean;
  hint?: string;
  updatedAt?: string;
}

export async function getKoboTokenStatus(profileId = 'default'): Promise<KoboTokenStatus> {
  const res = await fetch(`/api/connectors/kobo/token-status?profileId=${encodeURIComponent(profileId)}`);
  if (!res.ok) return { stored: false };
  return (await res.json()) as KoboTokenStatus;
}

export async function clearKoboToken(profileId = 'default'): Promise<void> {
  await fetch(`/api/connectors/kobo/token?profileId=${encodeURIComponent(profileId)}`, {
    method: 'DELETE',
  });
}

export async function testKoboConnection(payload: {
  serverUrl: string;
  apiToken?: string;
  saveToken?: boolean;
  profileId?: string;
}): Promise<{
  connected: boolean;
  serverUrl: string;
  totalAssets: number;
  tokenMeta: KoboTokenStatus;
  checkedAt: string;
}> {
  const res = await fetch('/api/connectors/kobo/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `KoboToolbox test failed (${res.status}).`);
  return data as never;
}

export async function listKoboForms(payload: {
  serverUrl: string;
  apiToken?: string;
  profileId?: string;
}): Promise<{ forms: KoboFormItem[]; fetchedAt: string }> {
  const res = await fetch('/api/connectors/kobo/forms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; forms?: KoboFormItem[]; fetchedAt?: string };
  if (!res.ok) throw new Error(data.error || `Unable to retrieve KoboToolbox forms (${res.status}).`);
  return { forms: data.forms ?? [], fetchedAt: data.fetchedAt ?? new Date().toISOString() };
}

export async function fetchKoboSubmissions(payload: {
  serverUrl: string;
  apiToken?: string;
  profileId?: string;
  formUid: string;
  limit?: number;
  sinceSubmissionTime?: string;
  useLabels?: boolean;
  repeatMode?: 'flatten' | 'count' | 'json';
  selectMultiMode?: 'space' | 'semicolon' | 'columns';
  includeMetadata?: boolean;
}): Promise<{
  formUid: string;
  formName: string;
  totalAvailable: number;
  fetchedCount: number;
  hasMore: boolean;
  latestSubmissionTime: string | null;
  rows: DataRow[];
  syncedAt: string;
}> {
  const res = await fetch('/api/connectors/kobo/submissions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `KoboToolbox import failed (${res.status}).`);
  return data as never;
}

export async function fetchRestApiData(payload: {
  url: string;
  method?: 'GET' | 'POST';
  authType?: 'none' | 'bearer' | 'api_key';
  authToken?: string;
  apiKeyHeader?: string;
  jsonPath?: string;
  maxRows?: number;
}): Promise<{
  ok: boolean;
  status: number;
  totalExtracted: number;
  rows: Record<string, unknown>[];
  detectedFields: string[];
  fetchedAt: string;
}> {
  const res = await fetch('/api/connectors/rest/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `REST API request failed (${res.status}).`);
  return data as never;
}

export async function testDatabaseConnector(payload: {
  engine: 'postgresql' | 'mysql' | 'mssql' | 'sqlite';
  host: string;
  port: number;
  database: string;
  username: string;
  sqlPreview?: string;
}): Promise<{ connected: boolean; error?: string; sqlValid?: boolean }> {
  const res = await fetch('/api/connectors/db/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return (await res.json().catch(() => ({ connected: false, error: 'Server unreachable.' }))) as {
    connected: boolean;
    error?: string;
    sqlValid?: boolean;
  };
}

export interface ThirdPartyOAuthStatus {
  id: 'onedrive' | 'dropbox';
  name: string;
  configured: boolean;
  connected: boolean;
  clientIdEnv: string;
  clientSecretEnv: string;
  callbackUrl: string;
}

export async function getOAuthProvidersStatus(): Promise<ThirdPartyOAuthStatus[]> {
  try {
    const res = await fetch('/api/connectors/oauth/status', { credentials: 'include' });
    if (!res.ok) return [];
    const data = (await res.json()) as { providers?: ThirdPartyOAuthStatus[] };
    return data.providers ?? [];
  } catch {
    return [];
  }
}

export interface IntegrationHealthSnapshot {
  serverOnline: boolean;
  timestamp: string;
  services: {
    geminiAi: { configured: boolean };
    koboProxy: { available: boolean };
    restProxy: { available: boolean };
    webhooks: { activeCount: number };
    developerApi: { activeKeys: number };
    onedriveOAuth: { configured: boolean };
    dropboxOAuth: { configured: boolean };
  };
}

export async function fetchIntegrationHealth(): Promise<IntegrationHealthSnapshot | null> {
  try {
    const res = await fetch('/api/health/integrations');
    if (!res.ok) return null;
    return (await res.json()) as IntegrationHealthSnapshot;
  } catch {
    return null;
  }
}

import type {
  ActivityEvent,
  AiAnalysisRecord,
  AlertRule,
  AppSettings,
  AuditEvent,
  AutomatedInsight,
  CustomDashboard,
  DataConnection,
  DataPipeline,
  Dataset,
  EarlyWarningAlert,
  ExecutiveReportRecord,
  GeoBoundaryLayer,
  KnowledgeDocument,
  MeIndicator,
  MeThresholds,
  NotificationItem,
  OfflineQueueItem,
  OrgMember,
  OrgTeam,
  PipelineRunLog,
  Project,
  ProjectComment,
  ReproducibleModelRecord,
  ReviewItem,
  SavedVisualization,
  StoryDeck,
  StrategicRecommendation,
  SurveySyncLog,
  SyncJob,
  SyncRunLog,
} from '../types';
import { DEFAULT_ME_THRESHOLDS } from '../utils/intelligence';

const DB_NAME = 'onefris_datalab_db';
const DB_VERSION = 1;
const STORE_KV = 'workspace_store';
const SETTINGS_KEY = 'onefris_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  defaultPageSize: 25,
  decimalPlaces: 2,
  dateFormat: 'short',
  sidebarCollapsed: false,
  organizationName: 'OneFris Data Solutions',
  currency: 'MWK',
  financialYearStartMonth: 4,
  allowExternalAi: true,
  defaultRetentionDays: 365,
  emailAlertsConfigured: false,
  emailAlertsRecipient: '',
};

export const DEFAULT_CONNECTIONS: DataConnection[] = [
  // Survey & Data Collection
  {
    id: 'kobotoolbox',
    name: 'KoboToolbox',
    category: 'survey',
    authMethod: 'API Token (Server Vault)',
    description:
      'Connect humanitarian and field survey projects via KoboToolbox API v2 to discover forms, handle repeat groups, and incrementally sync submissions.',
    endpointUrl: 'https://kf.kobotoolbox.org',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  {
    id: 'google_forms',
    name: 'Google Forms',
    category: 'survey',
    authMethod: 'Google OAuth 2.0 (Read-Only)',
    description:
      'Discover authorized Google Forms, inspect question labels and linked response sheets, and import live questionnaire responses.',
    endpointUrl: 'https://forms.googleapis.com/v1/forms',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  {
    id: 'odk_central',
    name: 'ODK Central',
    category: 'survey',
    authMethod: 'Bearer Token (Backend Vault)',
    description:
      'Connect ODK Central server endpoints for OData survey form discovery and automated field data synchronization.',
    endpointUrl: '',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  // Cloud Storage
  {
    id: 'google_drive',
    name: 'Google Drive',
    category: 'cloud_storage',
    authMethod: 'Google OAuth 2.0 (Read-Only)',
    description:
      'Browse authorized Excel, CSV, and Google Sheet files inside your Google Drive and import datasets directly.',
    endpointUrl: 'https://www.googleapis.com/drive/v3/files',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  {
    id: 'google_sheets',
    name: 'Google Sheets',
    category: 'cloud_storage',
    authMethod: 'Google OAuth 2.0 (Read-Only)',
    description:
      'Select authorized spreadsheets and individual worksheet tabs, preserving headers, dates, types, and spreadsheet identifiers.',
    endpointUrl: 'https://sheets.googleapis.com/v4/spreadsheets',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  {
    id: 'onedrive',
    name: 'Microsoft OneDrive',
    category: 'cloud_storage',
    authMethod: 'Microsoft Graph OAuth 2.0',
    description:
      'Connect authorized OneDrive accounts via Microsoft Graph API to browse folders and import Excel/CSV datasets.',
    endpointUrl: 'https://graph.microsoft.com/v1.0',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  {
    id: 'dropbox',
    name: 'Dropbox',
    category: 'cloud_storage',
    authMethod: 'Dropbox OAuth 2.0',
    description:
      'Browse authorized Dropbox folders and import Excel or CSV research datasets securely.',
    endpointUrl: 'https://api.dropboxapi.com/2',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  // Databases
  {
    id: 'postgresql',
    name: 'PostgreSQL',
    category: 'database',
    authMethod: 'Server Credentials (Read-Only)',
    description:
      'Validate host, schema, and read-only SQL queries for PostgreSQL institutional warehouses (driver provisioned server-side).',
    endpointUrl: '',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  {
    id: 'mysql',
    name: 'MySQL',
    category: 'database',
    authMethod: 'Server Credentials (Read-Only)',
    description:
      'Read-only table discovery and query integration readiness for MySQL and MariaDB reporting databases.',
    endpointUrl: '',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  {
    id: 'mssql',
    name: 'Microsoft SQL Server',
    category: 'database',
    authMethod: 'Server Credentials (Read-Only)',
    description:
      'Enterprise SQL Server connection profile management with enforced read-only SELECT validation.',
    endpointUrl: '',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  {
    id: 'sqlite',
    name: 'SQLite',
    category: 'database',
    authMethod: 'Local / Server File',
    description:
      'Lightweight SQLite database configuration profile for offline field repositories and embedded archives.',
    endpointUrl: '',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  // Business Intelligence
  {
    id: 'power_bi',
    name: 'Microsoft Power BI',
    category: 'bi',
    authMethod: 'Dataset Extracts & Embed URL',
    description:
      'Export analysis-ready Excel/CSV/JSON extracts and schema docs for Power BI Desktop, or embed authorized Power BI dashboards.',
    endpointUrl: 'https://app.powerbi.com',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  // Developer Integrations
  {
    id: 'rest_api',
    name: 'REST APIs',
    category: 'developer',
    authMethod: 'Bearer / API Key (SSRF-Protected)',
    description:
      'Connect external JSON REST endpoints with dot-path extraction, preview, rate-limit handling, and direct dataset import.',
    endpointUrl: '',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
  {
    id: 'webhook',
    name: 'Inbound Webhooks',
    category: 'developer',
    authMethod: 'HMAC-SHA256 Signing Secret',
    description:
      'Receive signed JSON payloads from authorized external systems and inspect/import verified webhook events.',
    endpointUrl: '',
    resourceId: '',
    syncFrequency: 'manual',
    status: 'not_connected',
    syncStatus: 'not_synced',
    notes: '',
  },
];

export interface PersistedWorkspace {
  datasets: Dataset[];
  projects: Project[];
  visualizations: SavedVisualization[];
  activities: ActivityEvent[];
  connections: DataConnection[];
  reportsCount: number;
  // Stage 4 enterprise collections
  geoLayers: GeoBoundaryLayer[];
  teams: OrgTeam[];
  members: OrgMember[];
  comments: ProjectComment[];
  reviews: ReviewItem[];
  alertRules: AlertRule[];
  notifications: NotificationItem[];
  auditLogs: AuditEvent[];
  surveySyncLogs: SurveySyncLog[];
  storyDecks: StoryDeck[];
  modelRecords: ReproducibleModelRecord[];
  // Stage 5 ecosystem collections
  syncJobs: SyncJob[];
  syncRunLogs: SyncRunLog[];
  pipelines: DataPipeline[];
  pipelineLogs: PipelineRunLog[];
  offlineQueue: OfflineQueueItem[];
  // Stage 6 AI intelligence & executive collections
  aiHistory: AiAnalysisRecord[];
  savedInsights: AutomatedInsight[];
  meIndicators: MeIndicator[];
  meThresholds: MeThresholds;
  recommendations: StrategicRecommendation[];
  riskAlerts: EarlyWarningAlert[];
  customDashboards: CustomDashboard[];
  knowledgeDocs: KnowledgeDocument[];
  executiveReports: ExecutiveReportRecord[];
}

const EMPTY_WORKSPACE: PersistedWorkspace = {
  datasets: [],
  projects: [],
  visualizations: [],
  activities: [],
  connections: DEFAULT_CONNECTIONS,
  reportsCount: 0,
  geoLayers: [],
  teams: [],
  members: [],
  comments: [],
  reviews: [],
  alertRules: [],
  notifications: [],
  auditLogs: [],
  surveySyncLogs: [],
  storyDecks: [],
  modelRecords: [],
  syncJobs: [],
  syncRunLogs: [],
  pipelines: [],
  pipelineLogs: [],
  offlineQueue: [],
  aiHistory: [],
  savedInsights: [],
  meIndicators: [],
  meThresholds: { ...DEFAULT_ME_THRESHOLDS },
  recommendations: [],
  riskAlerts: [],
  customDashboards: [],
  knowledgeDocs: [],
  executiveReports: [],
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readonly');
    const store = tx.objectStore(STORE_KV);
    const req = store.get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readwrite');
    const store = tx.objectStore(STORE_KV);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function loadWorkspace(): Promise<PersistedWorkspace> {
  try {
    const keys: (keyof PersistedWorkspace)[] = [
      'datasets',
      'projects',
      'visualizations',
      'activities',
      'connections',
      'reportsCount',
      'geoLayers',
      'teams',
      'members',
      'comments',
      'reviews',
      'alertRules',
      'notifications',
      'auditLogs',
      'surveySyncLogs',
      'storyDecks',
      'modelRecords',
      'syncJobs',
      'syncRunLogs',
      'pipelines',
      'pipelineLogs',
      'offlineQueue',
      'aiHistory',
      'savedInsights',
      'meIndicators',
      'meThresholds',
      'recommendations',
      'riskAlerts',
      'customDashboards',
      'knowledgeDocs',
      'executiveReports',
    ];
    const results = await Promise.all(keys.map((k) => idbGet<unknown>(k)));
    const map: Record<string, unknown> = {};
    keys.forEach((k, i) => {
      map[k] = results[i];
    });

    const asArr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

    // Preserve user-saved connections while merging newly added Stage 5 connectors
    const savedConnections = asArr<DataConnection>(map.connections);
    const mergedConnections = DEFAULT_CONNECTIONS.map((def) => {
      const existing = savedConnections.find((c) => c.id === def.id);
      if (!existing) return def;
      return {
        ...def,
        ...existing,
        category: existing.category ?? def.category,
        authMethod: existing.authMethod ?? def.authMethod,
      };
    });

    return {
      datasets: asArr<Dataset>(map.datasets),
      projects: asArr<Project>(map.projects),
      visualizations: asArr<SavedVisualization>(map.visualizations),
      activities: asArr<ActivityEvent>(map.activities),
      connections: mergedConnections,
      reportsCount: typeof map.reportsCount === 'number' ? map.reportsCount : 0,
      geoLayers: asArr<GeoBoundaryLayer>(map.geoLayers),
      teams: asArr<OrgTeam>(map.teams),
      members: asArr<OrgMember>(map.members),
      comments: asArr<ProjectComment>(map.comments),
      reviews: asArr<ReviewItem>(map.reviews),
      alertRules: asArr<AlertRule>(map.alertRules),
      notifications: asArr<NotificationItem>(map.notifications),
      auditLogs: asArr<AuditEvent>(map.auditLogs),
      surveySyncLogs: asArr<SurveySyncLog>(map.surveySyncLogs),
      storyDecks: asArr<StoryDeck>(map.storyDecks),
      modelRecords: asArr<ReproducibleModelRecord>(map.modelRecords),
      syncJobs: asArr<SyncJob>(map.syncJobs),
      syncRunLogs: asArr<SyncRunLog>(map.syncRunLogs),
      pipelines: asArr<DataPipeline>(map.pipelines),
      pipelineLogs: asArr<PipelineRunLog>(map.pipelineLogs),
      offlineQueue: asArr<OfflineQueueItem>(map.offlineQueue),
      aiHistory: asArr<AiAnalysisRecord>(map.aiHistory),
      savedInsights: asArr<AutomatedInsight>(map.savedInsights),
      meIndicators: asArr<MeIndicator>(map.meIndicators),
      meThresholds:
        map.meThresholds && typeof map.meThresholds === 'object'
          ? { ...DEFAULT_ME_THRESHOLDS, ...(map.meThresholds as Partial<MeThresholds>) }
          : { ...DEFAULT_ME_THRESHOLDS },
      recommendations: asArr<StrategicRecommendation>(map.recommendations),
      riskAlerts: asArr<EarlyWarningAlert>(map.riskAlerts),
      customDashboards: asArr<CustomDashboard>(map.customDashboards),
      knowledgeDocs: asArr<KnowledgeDocument>(map.knowledgeDocs),
      executiveReports: asArr<ExecutiveReportRecord>(map.executiveReports),
    };
  } catch {
    return { ...EMPTY_WORKSPACE };
  }
}

export async function saveWorkspaceKey<K extends keyof PersistedWorkspace>(
  key: K,
  value: PersistedWorkspace[K]
): Promise<void> {
  try {
    await idbSet(key, value);
  } catch {
    // Gracefully fail if quota exceeded or private browsing disables IDB
  }
}

export async function restoreFullWorkspace(data: PersistedWorkspace): Promise<void> {
  const entries = Object.entries(data) as [keyof PersistedWorkspace, PersistedWorkspace[keyof PersistedWorkspace]][];
  for (const [k, v] of entries) {
    await idbSet(k, v);
  }
}

export async function clearAllWorkspaceStorage(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      defaultPageSize:
        typeof parsed.defaultPageSize === 'number' && parsed.defaultPageSize > 0
          ? parsed.defaultPageSize
          : DEFAULT_SETTINGS.defaultPageSize,
      decimalPlaces:
        typeof parsed.decimalPlaces === 'number' &&
        parsed.decimalPlaces >= 0 &&
        parsed.decimalPlaces <= 6
          ? parsed.decimalPlaces
          : DEFAULT_SETTINGS.decimalPlaces,
      dateFormat:
        parsed.dateFormat === 'iso' || parsed.dateFormat === 'long' ? parsed.dateFormat : 'short',
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      allowExternalAi:
        typeof parsed.allowExternalAi === 'boolean' ? parsed.allowExternalAi : true,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export async function estimateStorageBytes(): Promise<number> {
  try {
    const ws = await loadWorkspace();
    return new Blob([JSON.stringify(ws)]).size;
  } catch {
    return 0;
  }
}

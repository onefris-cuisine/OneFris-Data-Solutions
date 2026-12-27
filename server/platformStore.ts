import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DATA_DIR = path.resolve(__dirname, 'data');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const STORE_FILE = path.resolve(DATA_DIR, 'platform-store.json');

export type OrganizationType =
  | 'individual'
  | 'organization'
  | 'ngo'
  | 'government'
  | 'local_council'
  | 'research_institution'
  | 'business'
  | 'education';

export type PlatformRole =
  | 'super_admin'
  | 'org_admin'
  | 'org_manager'
  | 'data_analyst'
  | 'me_officer'
  | 'researcher'
  | 'project_manager'
  | 'report_viewer'
  | 'read_only';

export type PermissionAction =
  | 'org:manage'
  | 'org:billing'
  | 'org:export'
  | 'members:manage'
  | 'teams:manage'
  | 'resources:create'
  | 'resources:edit'
  | 'resources:delete'
  | 'reports:view'
  | 'ai:use'
  | 'platform:admin';

export const ROLE_PERMISSIONS: Record<PlatformRole, PermissionAction[]> = {
  super_admin: [
    'org:manage',
    'org:billing',
    'org:export',
    'members:manage',
    'teams:manage',
    'resources:create',
    'resources:edit',
    'resources:delete',
    'reports:view',
    'ai:use',
    'platform:admin',
  ],
  org_admin: [
    'org:manage',
    'org:billing',
    'org:export',
    'members:manage',
    'teams:manage',
    'resources:create',
    'resources:edit',
    'resources:delete',
    'reports:view',
    'ai:use',
  ],
  org_manager: [
    'org:export',
    'members:manage',
    'teams:manage',
    'resources:create',
    'resources:edit',
    'reports:view',
    'ai:use',
  ],
  data_analyst: ['resources:create', 'resources:edit', 'reports:view', 'ai:use'],
  me_officer: ['resources:create', 'resources:edit', 'reports:view', 'ai:use'],
  researcher: ['resources:create', 'resources:edit', 'reports:view', 'ai:use'],
  project_manager: ['teams:manage', 'resources:create', 'reports:view', 'ai:use'],
  report_viewer: ['reports:view'],
  read_only: ['reports:view'],
};

export interface StoredUser {
  id: string;
  email: string;
  fullName: string;
  passwordHash: string;
  passwordSalt: string;
  isPlatformAdmin: boolean;
  status: 'active' | 'suspended';
  createdAt: string;
  lastLoginAt: string | null;
}

export interface OrganizationMember {
  userId: string;
  email: string;
  fullName: string;
  role: PlatformRole;
  teamIds: string[];
  joinedAt: string;
}

export interface OrganizationTeam {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}

export interface SharedResourceRecord {
  id: string;
  orgId: string;
  type: 'dataset' | 'project' | 'dashboard' | 'report' | 'indicator';
  title: string;
  description: string;
  sizeBytes: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  slug: string;
  type: OrganizationType;
  description: string;
  country: string;
  billingCurrency: string;
  retentionDays: number;
  ssoReady: boolean;
  planId: string;
  subscriptionStatus: 'active' | 'trial' | 'past_due' | 'cancelled';
  trialEndsAt: string | null;
  status: 'active' | 'suspended';
  members: OrganizationMember[];
  teams: OrganizationTeam[];
  resources: SharedResourceRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface PlanLimits {
  maxUsers: number;
  maxDatasets: number;
  maxStorageMb: number;
  maxAiRequestsPerMonth: number;
  maxReportsPerMonth: number;
  maxDashboards: number;
  maxIntegrations: number;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  audience: string;
  active: boolean;
  trialDays: number;
  monthlyPrices: Record<string, number>;
  annualPrices: Record<string, number>;
  limits: PlanLimits;
  features: string[];
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  orgId: string;
  orgName: string;
  planId: string;
  planName: string;
  amount: number;
  currency: string;
  billingCycle: 'monthly' | 'annual';
  provider: 'paychangu' | 'stripe' | 'manual_invoice';
  status: 'paid' | 'pending_gateway' | 'cancelled';
  note: string;
  createdAt: string;
  paidAt: string | null;
}

export interface AiUsageEvent {
  id: string;
  orgId: string | null;
  userId: string | null;
  endpoint: string;
  model: string;
  estimatedTokens: number;
  statusCode: number;
  monthKey: string;
  timestamp: string;
}

export interface SupportTicketReply {
  id: string;
  authorName: string;
  authorRole: 'user' | 'admin';
  message: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  orgId: string | null;
  userId: string | null;
  email: string;
  subject: string;
  category: 'technical' | 'billing' | 'integrations' | 'security' | 'general';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  replies: SupportTicketReply[];
  createdAt: string;
  updatedAt: string;
}

export interface ContactEnquiry {
  id: string;
  name: string;
  email: string;
  organization: string;
  topic: string;
  message: string;
  status: 'new' | 'reviewed' | 'responded';
  createdAt: string;
}

export interface PlatformAnnouncement {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'release';
  active: boolean;
  createdAt: string;
}

export interface PlatformAuditEvent {
  id: string;
  actorId: string | null;
  actorEmail: string;
  orgId: string | null;
  action: string;
  severity: 'info' | 'warning' | 'security';
  details: string;
  timestamp: string;
}

export interface PlatformDatabase {
  version: number;
  superAdminClaimed: boolean;
  settings: {
    supportedCurrencies: string[];
    defaultCurrency: string;
    maintenanceMode: boolean;
  };
  plans: SubscriptionPlan[];
  users: StoredUser[];
  organizations: OrganizationRecord[];
  invoices: InvoiceRecord[];
  aiUsage: AiUsageEvent[];
  tickets: SupportTicket[];
  enquiries: ContactEnquiry[];
  announcements: PlatformAnnouncement[];
  auditLogs: PlatformAuditEvent[];
}

export const DEFAULT_PLANS: SubscriptionPlan[] = [
  {
    id: 'free',
    name: 'Free Starter',
    description: 'Evaluation workspace for individuals exploring structured analytics and M&E.',
    audience: 'Individuals & Students',
    active: true,
    trialDays: 0,
    monthlyPrices: { MWK: 0, USD: 0, EUR: 0, GBP: 0 },
    annualPrices: { MWK: 0, USD: 0, EUR: 0, GBP: 0 },
    limits: {
      maxUsers: 2,
      maxDatasets: 5,
      maxStorageMb: 100,
      maxAiRequestsPerMonth: 25,
      maxReportsPerMonth: 5,
      maxDashboards: 3,
      maxIntegrations: 2,
    },
    features: [
      'CSV & Excel dataset import',
      'Core descriptive statistics & charts',
      'Local browser workspace storage',
      'Basic M&E indicator tracking',
    ],
  },
  {
    id: 'professional',
    name: 'Professional',
    description: 'Full analytical, cleaning, reporting, and AI Analyst toolkit for solo professionals.',
    audience: 'Consultants & Analysts',
    active: true,
    trialDays: 14,
    monthlyPrices: { MWK: 35000, USD: 20, EUR: 19, GBP: 16 },
    annualPrices: { MWK: 350000, USD: 200, EUR: 190, GBP: 160 },
    limits: {
      maxUsers: 3,
      maxDatasets: 50,
      maxStorageMb: 1000,
      maxAiRequestsPerMonth: 250,
      maxReportsPerMonth: 40,
      maxDashboards: 20,
      maxIntegrations: 8,
    },
    features: [
      'Inferential statistics & regression',
      'PDF, DOCX, XLSX & PPTX report exports',
      'KoboToolbox & Google Sheets connectors',
      'Priority AI Data Analyst quota',
    ],
  },
  {
    id: 'research_me',
    name: 'Research & M&E',
    description: 'Built for evaluation teams managing surveys, impact assessments, and donor reporting.',
    audience: 'Research & M&E Teams',
    active: true,
    trialDays: 14,
    monthlyPrices: { MWK: 110000, USD: 65, EUR: 60, GBP: 52 },
    annualPrices: { MWK: 1100000, USD: 650, EUR: 600, GBP: 520 },
    limits: {
      maxUsers: 12,
      maxDatasets: 200,
      maxStorageMb: 5000,
      maxAiRequestsPerMonth: 1000,
      maxReportsPerMonth: 150,
      maxDashboards: 60,
      maxIntegrations: 20,
    },
    features: [
      'Multi-team RBAC (9 granular roles)',
      'Survey operations & impact evaluation',
      'GIS mapping & financial intelligence',
      'Automated pipelines & decision support',
    ],
  },
  {
    id: 'institutional',
    name: 'Institutional',
    description: 'Governance-ready workspace for NGOs, universities, ministries, and local councils.',
    audience: 'NGOs & Public Institutions',
    active: true,
    trialDays: 14,
    monthlyPrices: { MWK: 280000, USD: 165, EUR: 155, GBP: 132 },
    annualPrices: { MWK: 2800000, USD: 1650, EUR: 1550, GBP: 1320 },
    limits: {
      maxUsers: 50,
      maxDatasets: 1000,
      maxStorageMb: 25000,
      maxAiRequestsPerMonth: 4000,
      maxReportsPerMonth: 600,
      maxDashboards: 200,
      maxIntegrations: 50,
    },
    features: [
      'Centralized data catalogue & lineage',
      'Full audit trails & retention policies',
      'Organization JSON data export',
      'Dedicated onboarding support',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    description: 'Custom capacity, SSO readiness, dedicated deployment options, and SLA support.',
    audience: 'Large Enterprises & Networks',
    active: true,
    trialDays: 0,
    monthlyPrices: { MWK: 0, USD: 0, EUR: 0, GBP: 0 },
    annualPrices: { MWK: 0, USD: 0, EUR: 0, GBP: 0 },
    limits: {
      maxUsers: 500,
      maxDatasets: 10000,
      maxStorageMb: 250000,
      maxAiRequestsPerMonth: 25000,
      maxReportsPerMonth: 5000,
      maxDashboards: 1000,
      maxIntegrations: 250,
    },
    features: [
      'Custom database & private deployment',
      'SSO integration readiness',
      'Custom AI & storage allocations',
      'Dedicated account support',
    ],
  },
];

function createEmptyDb(): PlatformDatabase {
  return {
    version: 1,
    superAdminClaimed: false,
    settings: {
      supportedCurrencies: ['MWK', 'USD', 'EUR', 'GBP'],
      defaultCurrency: 'MWK',
      maintenanceMode: false,
    },
    plans: structuredClone(DEFAULT_PLANS),
    users: [],
    organizations: [],
    invoices: [],
    aiUsage: [],
    tickets: [],
    enquiries: [],
    announcements: [],
    auditLogs: [],
  };
}

let cachedDb: PlatformDatabase | null = null;

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

export function getDb(): PlatformDatabase {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (fs.existsSync(STORE_FILE)) {
    try {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PlatformDatabase>;
      cachedDb = {
        ...createEmptyDb(),
        ...parsed,
        plans: Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : structuredClone(DEFAULT_PLANS),
        settings: {
          ...createEmptyDb().settings,
          ...(parsed.settings ?? {}),
        },
      };
      return cachedDb;
    } catch {
      cachedDb = createEmptyDb();
      return cachedDb;
    }
  }
  cachedDb = createEmptyDb();
  return cachedDb;
}

export function saveDb(): void {
  ensureDirs();
  const db = getDb();
  const tmpFile = `${STORE_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, STORE_FILE);
}

// =========================================================================
// Password Hashing (scrypt + timing-safe compare)
// =========================================================================

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

// =========================================================================
// Signed Session Tokens (HMAC-SHA256, held strictly in client memory)
// =========================================================================

const globalAuth = globalThis as typeof globalThis & { __onefrisSessionKey?: Buffer };

function getSessionSecret(): Buffer {
  if (globalAuth.__onefrisSessionKey) return globalAuth.__onefrisSessionKey;
  const envSecret = process.env.SESSION_SECRET?.trim();
  globalAuth.__onefrisSessionKey =
    envSecret && envSecret.length >= 16
      ? crypto.createHash('sha256').update(envSecret, 'utf8').digest()
      : crypto.randomBytes(32);
  return globalAuth.__onefrisSessionKey;
}

export interface SessionPayload {
  sub: string;
  email: string;
  exp: number;
}

export function issueSessionToken(user: StoredUser, ttlHours = 12): string {
  const payload: SessionPayload = {
    sub: user.id,
    email: user.email,
    exp: Date.now() + ttlHours * 3600 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.sub || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function sanitizeUser(user: StoredUser) {
  const { passwordHash: _ph, passwordSalt: _ps, ...safe } = user;
  return safe;
}

export function appendPlatformAudit(entry: Omit<PlatformAuditEvent, 'id' | 'timestamp'>): void {
  const db = getDb();
  db.auditLogs.unshift({
    id: `aud_${crypto.randomBytes(5).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs.length = 500;
  }
}

// =========================================================================
// Backups with Strict Path Confinement
// =========================================================================

export function createBackupSnapshot(reason = 'manual'): {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
} {
  ensureDirs();
  const safeReason = reason.replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'manual';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `onefris-backup-${stamp}-${safeReason}.json`;
  const target = path.resolve(BACKUPS_DIR, fileName);
  if (!target.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Invalid backup target path.');
  }
  const content = JSON.stringify(getDb(), null, 2);
  fs.writeFileSync(target, content, 'utf8');
  const stats = fs.statSync(target);
  return {
    fileName,
    sizeBytes: stats.size,
    createdAt: new Date().toISOString(),
  };
}

export function listBackupSnapshots(): Array<{
  fileName: string;
  sizeBytes: number;
  modifiedAt: string;
}> {
  ensureDirs();
  return fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.endsWith('.json') && !f.includes('..'))
    .map((fileName) => {
      const fullPath = path.resolve(BACKUPS_DIR, fileName);
      if (!fullPath.startsWith(BACKUPS_DIR + path.sep)) return null;
      const st = fs.statSync(fullPath);
      return { fileName, sizeBytes: st.size, modifiedAt: st.mtime.toISOString() };
    })
    .filter((x): x is { fileName: string; sizeBytes: number; modifiedAt: string } => Boolean(x))
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

export function restoreBackupSnapshot(fileName: string): void {
  ensureDirs();
  if (typeof fileName !== 'string' || !fileName.endsWith('.json') || path.basename(fileName) !== fileName) {
    throw new Error('Invalid backup filename.');
  }
  const target = path.resolve(BACKUPS_DIR, fileName);
  if (!target.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Backup path outside allowed directory.');
  }
  if (!fs.existsSync(target)) {
    throw new Error('Backup file not found.');
  }
  const raw = fs.readFileSync(target, 'utf8');
  const parsed = JSON.parse(raw) as PlatformDatabase;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.plans)) {
    throw new Error('Backup archive is corrupted or incompatible.');
  }
  cachedDb = parsed;
  saveDb();
}

function readCleanEnv(name: string): string {
  const raw = process.env[name]?.trim() || '';
  const unquoted = raw.replace(/^["']|["']$/g, '').trim();
  if (!unquoted || unquoted.startsWith('MY_')) return '';
  return unquoted;
}

export function getEnvSuperAdminConfig() {
  const email = readCleanEnv('SUPER_ADMIN_EMAIL').toLowerCase();
  const password = readCleanEnv('SUPER_ADMIN_PASSWORD');
  return { email, password, configured: Boolean(email && password) };
}

export function userHasSuperAdminAccess(user: StoredUser | null): boolean {
  if (!user || user.status !== 'active') return false;
  return user.isPlatformAdmin;
}

export function getMemberRoleInOrg(org: OrganizationRecord, userId: string): PlatformRole | null {
  const member = org.members.find((m) => m.userId === userId);
  return member ? member.role : null;
}

export function hasOrgPermission(
  user: StoredUser,
  org: OrganizationRecord,
  action: PermissionAction
): boolean {
  if (userHasSuperAdminAccess(user)) return true;
  const role = getMemberRoleInOrg(org, user.id);
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(action);
}

export function getAiUsageStats(orgId?: string | null) {
  const db = getDb();
  const events = orgId ? db.aiUsage.filter((e) => e.orgId === orgId) : db.aiUsage;
  const nowMonth = new Date().toISOString().slice(0, 7);
  const currentMonthEvents = events.filter((e) => e.monthKey === nowMonth);
  const byMonthMap = new Map<string, { month: string; requests: number; tokens: number }>();
  for (const e of events) {
    const existing = byMonthMap.get(e.monthKey) || { month: e.monthKey, requests: 0, tokens: 0 };
    existing.requests += 1;
    existing.tokens += e.estimatedTokens;
    byMonthMap.set(e.monthKey, existing);
  }
  return {
    totalRequests: events.length,
    totalEstimatedTokens: events.reduce((acc, e) => acc + e.estimatedTokens, 0),
    currentMonthRequests: currentMonthEvents.length,
    currentMonthTokens: currentMonthEvents.reduce((acc, e) => acc + e.estimatedTokens, 0),
    monthlyTrend: Array.from(byMonthMap.values()).sort((a, b) => a.month.localeCompare(b.month)).slice(-12),
    recentEvents: events.slice(0, 30),
  };
}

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

export const ROLE_LABELS: Record<PlatformRole, string> = {
  super_admin: 'Super Administrator',
  org_admin: 'Organization Admin',
  org_manager: 'Organization Manager',
  data_analyst: 'Data Analyst',
  me_officer: 'M&E Officer',
  researcher: 'Researcher',
  project_manager: 'Project Manager',
  report_viewer: 'Report Viewer',
  read_only: 'Read-Only User',
};

export const ORG_TYPE_LABELS: Record<OrganizationType, string> = {
  individual: 'Individual Account',
  organization: 'General Organization',
  ngo: 'NGO / Non-Profit',
  government: 'Government Institution',
  local_council: 'Local Council',
  research_institution: 'Research Institution',
  business: 'Business / Enterprise',
  education: 'Education / University',
};

export interface PlatformUser {
  id: string;
  email: string;
  fullName: string;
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

export interface AiUsageSummary {
  totalRequests: number;
  totalEstimatedTokens: number;
  currentMonthRequests: number;
  currentMonthTokens: number;
  monthlyTrend: Array<{ month: string; requests: number; tokens: number }>;
  recentEvents: Array<{
    id: string;
    endpoint: string;
    model: string;
    estimatedTokens: number;
    statusCode: number;
    timestamp: string;
  }>;
  planLimit?: number;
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
  replies: Array<{
    id: string;
    authorName: string;
    authorRole: 'user' | 'admin';
    message: string;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformAnnouncement {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'release';
  active: boolean;
  createdAt: string;
}

export interface GatewayStatusMap {
  paychangu: { label: string; configured: boolean };
  stripe: { label: string; configured: boolean };
  smtp: { label: string; configured: boolean };
}

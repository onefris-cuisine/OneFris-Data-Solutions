export type NavRoute =
  | 'overview'
  | 'projects'
  | 'import'
  | 'workspace'
  | 'cleaning'
  | 'catalogue'
  | 'ai-analyst'
  | 'statistics'
  | 'visualizations'
  | 'predictive'
  | 'impact'
  | 'gis'
  | 'financial'
  | 'surveys'
  | 'documents'
  | 'decision-support'
  | 'dashboard-builder'
  | 'storytelling'
  | 'reports'
  | 'connections'
  | 'pipelines'
  | 'developer-api'
  | 'integration-health'
  | 'me-intelligence'
  | 'knowledge-centre'
  | 'management-intelligence'
  | 'collaboration'
  | 'alerts'
  | 'security'
  | 'organizations'
  | 'billing'
  | 'super-admin'
  | 'support'
  | 'public-website'
  | 'settings';

export type ColumnDataType = 'number' | 'string' | 'boolean' | 'date' | 'unknown';

export type DataValue = string | number | boolean | null;

export type DataRow = Record<string, DataValue>;

export interface ColumnSchema {
  name: string;
  originalName: string;
  type: ColumnDataType;
  typeLocked?: boolean;
  missingCount: number;
  uniqueCount: number;
  sampleValues: string[];
  isCalculated?: boolean;
  formula?: string;
  description?: string;
  unit?: string;
}

export interface CleaningOperationLog {
  id: string;
  timestamp: string;
  action: string;
  details: string;
  affectedRecords: number;
  column?: string;
}

export interface DatasetSnapshot {
  columns: ColumnSchema[];
  rows: DataRow[];
}

export type AccessClassification = 'public' | 'internal' | 'confidential' | 'restricted';

export interface DatasetGovernance {
  description: string;
  owner: string;
  source: string;
  collectionDate: string;
  updateFrequency: 'ad_hoc' | 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annually';
  geographicCoverage: string;
  accessClassification: AccessClassification;
  department: string;
  category: string;
  archived: boolean;
  retentionDays: number;
  deletionProtected: boolean;
  allowedRoles: AccessRole[];
}

export interface Dataset {
  id: string;
  name: string;
  fileName: string;
  fileType: 'xlsx' | 'xls' | 'csv' | 'sample';
  fileSize: number;
  sheetName?: string;
  availableSheets?: string[];
  projectId: string | null;
  importedAt: string;
  updatedAt: string;
  isModified: boolean;
  isSample?: boolean;
  // Original preserved dataset
  originalColumns: ColumnSchema[];
  originalRows: DataRow[];
  // Active working dataset
  columns: ColumnSchema[];
  rows: DataRow[];
  // Undo stack stores previous active states
  undoStack: DatasetSnapshot[];
  cleaningLog: CleaningOperationLog[];
  missingTotal: number;
  duplicateCount: number;
  // Stage 4 governance metadata (optional for full backward compatibility)
  governance?: DatasetGovernance;
  // Stage 5 connected source lineage metadata (for incremental sync & duplicate prevention)
  sourceMeta?: DatasetSourceMeta;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export type ChartType =
  | 'bar'
  | 'column'
  | 'line'
  | 'pie'
  | 'donut'
  | 'histogram'
  | 'scatter'
  | 'area'
  | 'boxplot';

export type AggregationType = 'sum' | 'mean' | 'count' | 'min' | 'max';

export interface ChartFilter {
  column: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'gt' | 'lt';
  value: string;
}

export interface SavedVisualization {
  id: string;
  title: string;
  datasetId: string;
  projectId: string | null;
  chartType: ChartType;
  xAxis: string;
  yAxis: string;
  groupBy: string;
  aggregation: AggregationType;
  palette: string;
  showLabels: boolean;
  showLegend: boolean;
  filter: ChartFilter | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityEvent {
  id: string;
  type:
    | 'import'
    | 'clean'
    | 'project'
    | 'visualization'
    | 'export'
    | 'connection'
    | 'ai'
    | 'dataset'
    | 'governance'
    | 'security'
    | 'alert'
    | 'story';
  title: string;
  description: string;
  timestamp: string;
  projectId?: string | null;
  datasetId?: string | null;
}

export type ConnectionCategory = 'survey' | 'cloud_storage' | 'database' | 'bi' | 'developer';

export type ConnectionProviderId =
  | 'kobotoolbox'
  | 'google_forms'
  | 'odk_central'
  | 'google_drive'
  | 'google_sheets'
  | 'onedrive'
  | 'dropbox'
  | 'postgresql'
  | 'mysql'
  | 'mssql'
  | 'sqlite'
  | 'power_bi'
  | 'rest_api'
  | 'webhook';

export interface DataConnection {
  id: ConnectionProviderId;
  name: string;
  category?: ConnectionCategory;
  authMethod?: string;
  description: string;
  endpointUrl: string;
  resourceId: string;
  syncFrequency: 'manual' | 'hourly' | 'daily' | 'weekly' | 'monthly';
  status: 'not_connected' | 'configured_pending_auth' | 'connected' | 'error' | 'paused';
  syncStatus: 'not_synced' | 'synced' | 'failed';
  lastSyncAt?: string | null;
  linkedDatasetsCount?: number;
  notes: string;
  updatedAt?: string;
}

export type CurrencyCode = 'MWK' | 'USD' | 'EUR' | 'GBP' | 'ZAR' | 'KES' | 'TZS';

export interface AppSettings {
  theme: 'light' | 'dark';
  defaultPageSize: number;
  decimalPlaces: number;
  dateFormat: 'iso' | 'short' | 'long';
  sidebarCollapsed: boolean;
  // Stage 4 enterprise settings (all optional with safe defaults)
  organizationName?: string;
  currency?: CurrencyCode;
  financialYearStartMonth?: number;
  allowExternalAi?: boolean;
  defaultRetentionDays?: number;
  emailAlertsConfigured?: boolean;
  emailAlertsRecipient?: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message?: string;
}

export interface AnalystMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: string;
  model?: string;
  datasetName?: string;
}

export interface DescriptiveStatsResult {
  column: string;
  count: number;
  validCount: number;
  missingCount: number;
  missingPct: number;
  mean: number;
  median: number;
  mode: string;
  min: number;
  max: number;
  range: number;
  variance: number;
  stdDev: number;
  q1: number;
  q3: number;
  iqr: number;
  sum: number;
}

export interface FrequencyRow {
  value: string;
  count: number;
  percentage: number;
  cumulativePct: number;
}

export interface CrossTabResult {
  rowVar: string;
  colVar: string;
  rowValues: string[];
  colValues: string[];
  matrix: Record<string, Record<string, number>>;
  rowTotals: Record<string, number>;
  colTotals: Record<string, number>;
  grandTotal: number;
}

// =========================================================================
// STAGE 4 ENTERPRISE TYPES
// =========================================================================

export type AccessRole =
  | 'org_admin'
  | 'project_manager'
  | 'data_analyst'
  | 'data_collector'
  | 'report_reviewer'
  | 'viewer';

export interface OrgMember {
  id: string;
  name: string;
  email: string;
  role: AccessRole;
  teamId: string | null;
  status: 'active_local' | 'pending_invite';
  invitedAt: string;
}

export interface OrgTeam {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}

export interface ProjectComment {
  id: string;
  projectId: string;
  author: string;
  role: AccessRole;
  text: string;
  createdAt: string;
}

export interface ReviewItem {
  id: string;
  title: string;
  itemType: 'dataset' | 'analysis' | 'report' | 'story';
  projectId: string | null;
  status: 'draft' | 'in_review' | 'approved' | 'changes_requested';
  submittedBy: string;
  reviewer: string;
  notes: string;
  updatedAt: string;
}

export type AlertMetric =
  | 'missing_pct'
  | 'duplicate_count'
  | 'row_count_below'
  | 'numeric_mean_above'
  | 'numeric_mean_below';

export interface AlertRule {
  id: string;
  name: string;
  datasetId: string;
  metric: AlertMetric;
  column?: string;
  threshold: number;
  frequency: 'realtime' | 'daily' | 'weekly';
  responsiblePerson: string;
  enabled: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  ruleId?: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  datasetId?: string | null;
  read: boolean;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  category:
    | 'governance'
    | 'security'
    | 'access'
    | 'export'
    | 'deletion'
    | 'backup'
    | 'ai'
    | 'collaboration'
    | 'sync';
  action: string;
  actor: string;
  target: string;
  details: string;
  timestamp: string;
}

export interface SurveySyncLog {
  id: string;
  provider: ConnectionProviderId;
  status: 'failed_no_auth' | 'configured' | 'blocked';
  message: string;
  timestamp: string;
}

export interface GeoBoundaryLayer {
  id: string;
  name: string;
  fileName: string;
  adminLevel: 'country' | 'region' | 'district' | 'ta' | 'ward' | 'village' | 'custom';
  featureCount: number;
  propertyKeys: string[];
  geojson: GeoJsonFeatureCollection;
  uploadedAt: string;
}

export interface GeoJsonGeometry {
  type: 'Point' | 'MultiPoint' | 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon';
  coordinates: unknown;
}

export interface GeoJsonFeature {
  type: 'Feature';
  properties: Record<string, unknown> | null;
  geometry: GeoJsonGeometry | null;
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export interface StorySlide {
  id: string;
  title: string;
  subtitle: string;
  narrative: string;
  keyFindings: string[];
  kpis: { label: string; value: string }[];
  visualizationId: string | null;
}

export interface StoryDeck {
  id: string;
  title: string;
  organization: string;
  author: string;
  projectId: string | null;
  slides: StorySlide[];
  updatedAt: string;
}

export interface ReproducibleModelRecord {
  id: string;
  kind: 'forecast' | 'impact';
  title: string;
  method: string;
  datasetId: string;
  datasetName: string;
  summary: string;
  parameters: Record<string, string | number | boolean>;
  createdAt: string;
}

// =========================================================================
// STAGE 5 CONNECTED ECOSYSTEM, SYNC ENGINE, PIPELINES & OFFLINE TYPES
// =========================================================================

export interface DatasetSourceMeta {
  provider: ConnectionProviderId;
  externalId: string;
  serverUrl?: string;
  sheetTitle?: string;
  recordIdColumn?: string;
  lastCursor?: string | null;
  lastSyncedAt: string;
  supportsIncremental: boolean;
}

export interface SyncJob {
  id: string;
  name: string;
  provider: ConnectionProviderId;
  externalId: string;
  targetDatasetId: string | null;
  schedule: 'manual' | 'hourly' | 'daily' | 'weekly' | 'monthly';
  mode: 'incremental' | 'full_refresh';
  recordIdColumn: string;
  responsibleUser: string;
  paused: boolean;
  lastRunAt: string | null;
  lastStatus: 'never' | 'success' | 'failed' | 'queued_offline';
  createdAt: string;
}

export interface SyncRunLog {
  id: string;
  jobId?: string;
  provider: ConnectionProviderId;
  targetName: string;
  mode: 'incremental' | 'full_refresh';
  status: 'success' | 'failed' | 'queued_offline';
  newRecords: number;
  updatedRecords: number;
  skippedDuplicates: number;
  message: string;
  timestamp: string;
}

export type PipelineStepType =
  | 'validate'
  | 'deduplicate'
  | 'trim_whitespace'
  | 'fill_numeric_missing_zero'
  | 'compute_stats'
  | 'publish_report_entry';

export interface PipelineStep {
  id: string;
  type: PipelineStepType;
  label: string;
  enabled: boolean;
}

export interface DataPipeline {
  id: string;
  name: string;
  sourceProvider: ConnectionProviderId | 'local_dataset';
  datasetId: string | null;
  schedule: 'manual' | 'hourly' | 'daily' | 'weekly';
  triggerOnSync: boolean;
  paused: boolean;
  steps: PipelineStep[];
  lastRunAt: string | null;
  lastStatus: 'never' | 'success' | 'failed';
  createdAt: string;
}

export interface PipelineRunLog {
  id: string;
  pipelineId: string;
  pipelineName: string;
  status: 'success' | 'failed';
  stepResults: Array<{ step: string; status: 'ok' | 'skipped' | 'error'; detail: string }>;
  timestamp: string;
}

export interface OfflineQueueItem {
  id: string;
  kind: 'sync_job' | 'pipeline_run';
  targetId: string;
  label: string;
  queuedAt: string;
  status: 'pending' | 'synced' | 'conflict' | 'failed';
}

// =========================================================================
// STAGE 6 AI INTELLIGENCE, M&E, DECISION SUPPORT, WARNINGS & KNOWLEDGE
// =========================================================================

export interface AiAnalysisSessionMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: string;
  model?: string;
  methodExplanation?: string;
  variablesUsed?: string[];
  limitations?: string;
  causationNote?: string;
  computedTables?: Array<{ title: string; headers: string[]; rows: Array<Array<string | number>> }>;
  suggestedFollowUps?: string[];
  recommendedChart?: {
    chartType: ChartType;
    xAxis: string;
    yAxis: string;
    aggregation: AggregationType;
    title: string;
  } | null;
}

export interface AiAnalysisRecord {
  id: string;
  title: string;
  datasetId: string | null;
  datasetName: string;
  messages: AiAnalysisSessionMessage[];
  createdAt: string;
  updatedAt: string;
}

export type InsightCategory =
  | 'trend'
  | 'outlier'
  | 'missing_data'
  | 'geographic'
  | 'demographic'
  | 'correlation'
  | 'data_quality'
  | 'anomaly';

export interface AutomatedInsight {
  id: string;
  datasetId: string;
  datasetName: string;
  category: InsightCategory;
  severity: 'info' | 'medium' | 'high';
  statisticallySignificant: boolean;
  pValue?: number | null;
  finding: string;
  evidence: string;
  variables: string[];
  method: string;
  interpretation: string;
  limitations: string;
  followUp: string;
  pinnedToDashboard: boolean;
  pinnedToReport: boolean;
  createdAt: string;
}

export type MeIndicatorDirection = 'increase' | 'decrease';

export type MePerformanceStatus =
  | 'target_exceeded'
  | 'target_achieved'
  | 'on_track'
  | 'at_risk'
  | 'behind_target'
  | 'insufficient_data';

export interface MeThresholds {
  exceededMin: number;
  achievedMin: number;
  onTrackMin: number;
  atRiskMin: number;
}

export interface MeHistoryPoint {
  period: string;
  actual: number | null;
  target: number | null;
  recordedAt: string;
}

export interface MeIndicator {
  id: string;
  code: string;
  name: string;
  definition: string;
  baseline: number | null;
  target: number | null;
  actual: number | null;
  unit: string;
  frequency: 'monthly' | 'quarterly' | 'semi_annual' | 'annual';
  reportingPeriod: string;
  dataSource: string;
  department: string;
  geographicArea: string;
  disaggregation: string;
  direction: MeIndicatorDirection;
  verificationEvidence: string;
  comments: string;
  reportingStatus: 'draft' | 'submitted' | 'verified';
  strategicObjective?: string;
  datasetId?: string | null;
  history: MeHistoryPoint[];
  updatedAt: string;
}

export type RecommendationDecision = 'pending' | 'accepted' | 'rejected' | 'modified' | 'deferred';

export interface StrategicRecommendation {
  id: string;
  sourceType: 'local_rule' | 'ai_advisory' | 'forecast';
  problemOrOpportunity: string;
  evidence: string;
  sourceRef: string;
  intervention: string;
  expectedOutcome: string;
  timeframe: string;
  responsibleDepartment: string;
  resourcesRequired: string;
  suggestedIndicator: string;
  risksAndAssumptions: string;
  confidenceLevel: 'low' | 'medium' | 'high';
  evidenceStrength: string;
  decision: RecommendationDecision;
  decisionReason: string;
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
}

export type RiskSeverity = 'low' | 'medium' | 'high' | 'critical';
export type RiskCategory =
  | 'indicator_miss'
  | 'budget_utilization'
  | 'revenue_decline'
  | 'delayed_reporting'
  | 'service_coverage'
  | 'data_quality'
  | 'implementation_delay'
  | 'beneficiary_shift';

export interface EarlyWarningComment {
  id: string;
  author: string;
  text: string;
  timestamp: string;
}

export interface EarlyWarningAlert {
  id: string;
  title: string;
  category: RiskCategory;
  severity: RiskSeverity;
  evidenceState: 'detected_anomaly' | 'verified_problem';
  dateIdentified: string;
  supportingEvidence: string;
  affectedEntity: string;
  recommendedInvestigation: string;
  suggestedAction: string;
  status: 'open' | 'investigating' | 'mitigated' | 'resolved';
  assignedTo: string;
  comments: EarlyWarningComment[];
}

export interface DashboardWidget {
  id: string;
  type: 'chart' | 'kpi' | 'insight';
  title: string;
  datasetId?: string;
  chartType?: ChartType;
  xAxis?: string;
  yAxis?: string;
  groupBy?: string;
  aggregation?: AggregationType;
  palette?: string;
  kpiValue?: string;
  kpiSubtitle?: string;
  insightId?: string;
  insightText?: string;
  span?: 1 | 2;
}

export interface CustomDashboard {
  id: string;
  title: string;
  description: string;
  promptOrigin?: string;
  widgets: DashboardWidget[];
  createdAt: string;
  updatedAt: string;
}

export type KnowledgeDocCategory =
  | 'strategic_plan'
  | 'work_plan'
  | 'budget'
  | 'project_doc'
  | 'me_framework'
  | 'logframe'
  | 'baseline_survey'
  | 'evaluation_report'
  | 'policy'
  | 'annual_report';

export interface KnowledgeDocument {
  id: string;
  name: string;
  category: KnowledgeDocCategory;
  classification: 'public' | 'internal' | 'confidential' | 'restricted';
  reportingPeriod: string;
  department: string;
  size: number;
  mimeType: string;
  pageCount?: number;
  extractedText: string;
  uploadedAt: string;
}

export type ExecutiveReportType =
  | 'monthly'
  | 'quarterly'
  | 'annual'
  | 'project_monitoring'
  | 'me_report'
  | 'research'
  | 'statistical'
  | 'financial'
  | 'executive_summary'
  | 'strategic_review';

export interface ExecutiveReportRecord {
  id: string;
  title: string;
  reportType: ExecutiveReportType;
  reportingPeriod: string;
  organization: string;
  datasetId: string | null;
  sections: {
    executiveSummary: string;
    background: string;
    methodology: string;
    keyFindings: string;
    performanceAnalysis: string;
    emergingRisks: string;
    recommendations: string;
    limitations: string;
    annexes: string;
  };
  includedInsightIds: string[];
  includedIndicatorIds: string[];
  includedAlertIds: string[];
  createdAt: string;
  updatedAt: string;
}




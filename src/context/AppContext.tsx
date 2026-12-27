import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AccessRole,
  ActivityEvent,
  AiAnalysisRecord,
  AlertRule,
  AppSettings,
  AuditEvent,
  AutomatedInsight,
  CleaningOperationLog,
  ColumnSchema,
  CustomDashboard,
  DataConnection,
  DataPipeline,
  DataRow,
  Dataset,
  DatasetGovernance,
  DatasetSourceMeta,
  EarlyWarningAlert,
  ExecutiveReportRecord,
  GeoBoundaryLayer,
  KnowledgeDocument,
  MeIndicator,
  MeThresholds,
  NavRoute,
  NotificationItem,
  OfflineQueueItem,
  OrgMember,
  OrgTeam,
  PipelineRunLog,
  Project,
  ProjectComment,
  RecommendationDecision,
  ReproducibleModelRecord,
  ReviewItem,
  SavedVisualization,
  StoryDeck,
  StrategicRecommendation,
  SurveySyncLog,
  SyncJob,
  SyncRunLog,
  ToastMessage,
} from '../types';
import { DEFAULT_ME_THRESHOLDS } from '../utils/intelligence';
import {
  DEFAULT_CONNECTIONS,
  clearAllWorkspaceStorage,
  loadSettings,
  loadWorkspace,
  restoreFullWorkspace,
  saveSettings,
  saveWorkspaceKey,
  type PersistedWorkspace,
} from '../services/storage';
import {
  buildColumnSchemas,
  countMissingCells,
  findDuplicateRowIndices,
} from '../utils/dataProcessing';
import { calculateDescriptiveStats } from '../utils/statistics';
import { generateId } from '../utils/formatters';
import { createSampleDataset } from '../utils/sampleData';

interface AppContextValue {
  // Navigation & UI
  activeRoute: NavRoute;
  setActiveRoute: (route: NavRoute) => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  toggleTheme: () => void;
  toggleSidebar: () => void;
  // Data state
  isHydrated: boolean;
  datasets: Dataset[];
  projects: Project[];
  visualizations: SavedVisualization[];
  activities: ActivityEvent[];
  connections: DataConnection[];
  reportsCount: number;
  activeDatasetId: string | null;
  setActiveDatasetId: (id: string | null) => void;
  activeDataset: Dataset | null;
  editingVisualizationId: string | null;
  setEditingVisualizationId: (id: string | null) => void;
  // Existing Dataset Actions
  addDataset: (dataset: Dataset) => void;
  loadSampleData: () => Dataset;
  renameDataset: (datasetId: string, name: string) => void;
  assignDatasetProject: (datasetId: string, projectId: string | null) => void;
  deleteDataset: (datasetId: string) => void;
  applyDatasetTransform: (
    datasetId: string,
    nextColumns: ColumnSchema[],
    nextRows: DataRow[],
    logEntry: Omit<CleaningOperationLog, 'id' | 'timestamp'>
  ) => void;
  undoDatasetChange: (datasetId: string) => void;
  resetDatasetToOriginal: (datasetId: string) => void;
  // Stage 4 Governance
  updateDatasetGovernance: (datasetId: string, gov: DatasetGovernance) => void;
  updateColumnDictionary: (datasetId: string, colName: string, description: string, unit: string) => void;
  // Projects
  createProject: (name: string, description: string) => Project;
  updateProject: (id: string, name: string, description: string) => void;
  deleteProject: (id: string) => void;
  // Visualizations
  saveVisualization: (
    viz: Omit<SavedVisualization, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => SavedVisualization;
  deleteVisualization: (id: string) => void;
  // Exports / Reports counter
  recordExport: (title: string, description: string, datasetId?: string | null) => void;
  // Connections & Survey Sync Logs
  updateConnection: (
    id: DataConnection['id'],
    patch: Partial<
      Pick<
        DataConnection,
        'endpointUrl' | 'resourceId' | 'syncFrequency' | 'notes' | 'status' | 'syncStatus' | 'lastSyncAt'
      >
    >
  ) => void;
  surveySyncLogs: SurveySyncLog[];
  addSurveySyncLog: (entry: Omit<SurveySyncLog, 'id' | 'timestamp'>) => void;
  // Stage 5 Connected Ecosystem, Sync Engine & Pipelines
  upsertSyncedDataset: (opts: {
    name: string;
    fileName: string;
    rows: DataRow[];
    sourceMeta: DatasetSourceMeta;
    mode: 'incremental' | 'full_refresh';
    targetDatasetId?: string | null;
  }) => { dataset: Dataset; newRecords: number; updatedRecords: number; skippedDuplicates: number };
  syncJobs: SyncJob[];
  syncRunLogs: SyncRunLog[];
  createSyncJob: (job: Omit<SyncJob, 'id' | 'createdAt' | 'lastRunAt' | 'lastStatus'>) => SyncJob;
  updateSyncJob: (id: string, patch: Partial<SyncJob>) => void;
  deleteSyncJob: (id: string) => void;
  recordSyncRun: (entry: Omit<SyncRunLog, 'id' | 'timestamp'>) => void;
  pipelines: DataPipeline[];
  pipelineLogs: PipelineRunLog[];
  savePipeline: (pipeline: DataPipeline) => void;
  deletePipeline: (id: string) => void;
  duplicatePipeline: (id: string) => void;
  executePipeline: (id: string) => PipelineRunLog | null;
  offlineQueue: OfflineQueueItem[];
  enqueueOfflineAction: (item: Omit<OfflineQueueItem, 'id' | 'queuedAt' | 'status'>) => void;
  markOfflineItemStatus: (id: string, status: OfflineQueueItem['status']) => void;
  clearOfflineQueue: () => void;
  // Stage 4 GIS Layers
  geoLayers: GeoBoundaryLayer[];
  addGeoLayer: (layer: GeoBoundaryLayer) => void;
  deleteGeoLayer: (id: string) => void;
  // Stage 4 Collaboration
  teams: OrgTeam[];
  members: OrgMember[];
  comments: ProjectComment[];
  reviews: ReviewItem[];
  createTeam: (name: string, description: string) => void;
  inviteMember: (name: string, email: string, role: AccessRole, teamId: string | null) => void;
  updateMemberRole: (memberId: string, role: AccessRole) => void;
  removeMember: (memberId: string) => void;
  addProjectComment: (projectId: string, author: string, role: AccessRole, text: string) => void;
  createReviewItem: (item: Omit<ReviewItem, 'id' | 'updatedAt'>) => void;
  updateReviewStatus: (id: string, status: ReviewItem['status'], notes?: string) => void;
  // Stage 4 Alerts & Notifications
  alertRules: AlertRule[];
  notifications: NotificationItem[];
  unreadAlertsCount: number;
  addAlertRule: (rule: Omit<AlertRule, 'id' | 'createdAt'>) => void;
  toggleAlertRule: (id: string) => void;
  deleteAlertRule: (id: string) => void;
  evaluateAlertRules: () => number;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  // Stage 4 Storytelling
  storyDecks: StoryDeck[];
  saveStoryDeck: (deck: StoryDeck) => void;
  deleteStoryDeck: (id: string) => void;
  // Stage 4 Reproducible Models (Forecast & Impact)
  modelRecords: ReproducibleModelRecord[];
  saveModelRecord: (rec: Omit<ReproducibleModelRecord, 'id' | 'createdAt'>) => void;
  deleteModelRecord: (id: string) => void;
  // Stage 6 AI Intelligence, M&E, Decision Support, Warnings & Knowledge
  aiHistory: AiAnalysisRecord[];
  saveAiHistoryRecord: (rec: AiAnalysisRecord) => void;
  deleteAiHistoryRecord: (id: string) => void;
  savedInsights: AutomatedInsight[];
  upsertInsight: (insight: AutomatedInsight) => void;
  toggleInsightPin: (id: string, target: 'dashboard' | 'report') => void;
  deleteInsight: (id: string) => void;
  meIndicators: MeIndicator[];
  meThresholds: MeThresholds;
  saveMeIndicator: (ind: MeIndicator) => void;
  deleteMeIndicator: (id: string) => void;
  updateMeThresholds: (next: MeThresholds) => void;
  recommendations: StrategicRecommendation[];
  addRecommendations: (items: StrategicRecommendation[]) => void;
  decideRecommendation: (id: string, decision: RecommendationDecision, reason: string, modifiedText?: string) => void;
  deleteRecommendation: (id: string) => void;
  riskAlerts: EarlyWarningAlert[];
  mergeRiskAlerts: (incoming: EarlyWarningAlert[]) => number;
  updateRiskAlert: (id: string, patch: Partial<EarlyWarningAlert>) => void;
  addRiskAlertComment: (id: string, author: string, text: string) => void;
  deleteRiskAlert: (id: string) => void;
  customDashboards: CustomDashboard[];
  saveCustomDashboard: (dash: CustomDashboard) => void;
  deleteCustomDashboard: (id: string) => void;
  knowledgeDocs: KnowledgeDocument[];
  addKnowledgeDoc: (doc: KnowledgeDocument) => void;
  deleteKnowledgeDoc: (id: string) => void;
  executiveReports: ExecutiveReportRecord[];
  saveExecutiveReport: (rep: ExecutiveReportRecord) => void;
  deleteExecutiveReport: (id: string) => void;
  // Stage 4 Audit & Backup
  auditLogs: AuditEvent[];
  logAudit: (event: Omit<AuditEvent, 'id' | 'timestamp'>) => void;
  exportBackupJson: () => PersistedWorkspace;
  importBackupJson: (backup: PersistedWorkspace) => Promise<void>;
  // Workspace management
  clearWorkspace: () => Promise<void>;
  // Notifications
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], title: string, message?: string) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeRoute, setActiveRoute] = useState<NavRoute>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [isHydrated, setIsHydrated] = useState(false);

  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [visualizations, setVisualizations] = useState<SavedVisualization[]>([]);
  const [activities, setActivities] = useState<ActivityEvent[]>([]);
  const [connections, setConnections] = useState<DataConnection[]>(DEFAULT_CONNECTIONS);
  const [reportsCount, setReportsCount] = useState(0);
  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);
  const [editingVisualizationId, setEditingVisualizationId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Stage 4 states
  const [geoLayers, setGeoLayers] = useState<GeoBoundaryLayer[]>([]);
  const [teams, setTeams] = useState<OrgTeam[]>([]);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [alertRules, setAlertRules] = useState<AlertRule[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEvent[]>([]);
  const [surveySyncLogs, setSurveySyncLogs] = useState<SurveySyncLog[]>([]);
  const [storyDecks, setStoryDecks] = useState<StoryDeck[]>([]);
  const [modelRecords, setModelRecords] = useState<ReproducibleModelRecord[]>([]);
  // Stage 5 states
  const [syncJobs, setSyncJobs] = useState<SyncJob[]>([]);
  const [syncRunLogs, setSyncRunLogs] = useState<SyncRunLog[]>([]);
  const [pipelines, setPipelines] = useState<DataPipeline[]>([]);
  const [pipelineLogs, setPipelineLogs] = useState<PipelineRunLog[]>([]);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>([]);
  // Stage 6 states
  const [aiHistory, setAiHistory] = useState<AiAnalysisRecord[]>([]);
  const [savedInsights, setSavedInsights] = useState<AutomatedInsight[]>([]);
  const [meIndicators, setMeIndicators] = useState<MeIndicator[]>([]);
  const [meThresholds, setMeThresholds] = useState<MeThresholds>({ ...DEFAULT_ME_THRESHOLDS });
  const [recommendations, setRecommendations] = useState<StrategicRecommendation[]>([]);
  const [riskAlerts, setRiskAlerts] = useState<EarlyWarningAlert[]>([]);
  const [customDashboards, setCustomDashboards] = useState<CustomDashboard[]>([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDocument[]>([]);
  const [executiveReports, setExecutiveReports] = useState<ExecutiveReportRecord[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    let active = true;
    loadWorkspace().then((ws) => {
      if (!active) return;
      setDatasets(ws.datasets);
      setProjects(ws.projects);
      setVisualizations(ws.visualizations);
      setActivities(ws.activities);
      setConnections(ws.connections);
      setReportsCount(ws.reportsCount);
      setGeoLayers(ws.geoLayers);
      setTeams(ws.teams);
      setMembers(ws.members);
      setComments(ws.comments);
      setReviews(ws.reviews);
      setAlertRules(ws.alertRules);
      setNotifications(ws.notifications);
      setAuditLogs(ws.auditLogs);
      setSurveySyncLogs(ws.surveySyncLogs);
      setStoryDecks(ws.storyDecks);
      setModelRecords(ws.modelRecords);
      setSyncJobs(ws.syncJobs);
      setSyncRunLogs(ws.syncRunLogs);
      setPipelines(ws.pipelines);
      setPipelineLogs(ws.pipelineLogs);
      setOfflineQueue(ws.offlineQueue);
      setAiHistory(ws.aiHistory);
      setSavedInsights(ws.savedInsights);
      setMeIndicators(ws.meIndicators);
      setMeThresholds(ws.meThresholds);
      setRecommendations(ws.recommendations);
      setRiskAlerts(ws.riskAlerts);
      setCustomDashboards(ws.customDashboards);
      setKnowledgeDocs(ws.knowledgeDocs);
      setExecutiveReports(ws.executiveReports);
      if (ws.datasets.length > 0) setActiveDatasetId(ws.datasets[0].id);
      setIsHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, message?: string) => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const logActivity = useCallback((event: Omit<ActivityEvent, 'id' | 'timestamp'>) => {
    const next: ActivityEvent = {
      ...event,
      id: generateId('act'),
      timestamp: new Date().toISOString(),
    };
    setActivities((prev) => {
      const updated = [next, ...prev].slice(0, 80);
      void saveWorkspaceKey('activities', updated);
      return updated;
    });
  }, []);

  const logAudit = useCallback((event: Omit<AuditEvent, 'id' | 'timestamp'>) => {
    const next: AuditEvent = {
      ...event,
      id: generateId('aud'),
      timestamp: new Date().toISOString(),
    };
    setAuditLogs((prev) => {
      const updated = [next, ...prev].slice(0, 200);
      void saveWorkspaceKey('auditLogs', updated);
      return updated;
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleTheme = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  }, []);

  const toggleSidebar = useCallback(() => {
    setSettings((prev) => ({ ...prev, sidebarCollapsed: !prev.sidebarCollapsed }));
  }, []);

  const addDataset = useCallback(
    (dataset: Dataset) => {
      setDatasets((prev) => {
        const updated = [dataset, ...prev];
        void saveWorkspaceKey('datasets', updated);
        return updated;
      });
      setActiveDatasetId(dataset.id);
      logActivity({
        type: 'import',
        title: `Imported ${dataset.name}`,
        description: `${dataset.rows.length.toLocaleString()} records · ${dataset.columns.length} variables`,
        datasetId: dataset.id,
        projectId: dataset.projectId,
      });
      logAudit({
        category: 'governance',
        action: 'Dataset imported',
        actor: 'Local Workspace User',
        target: dataset.name,
        details: `File: ${dataset.fileName} (${dataset.rows.length} rows, ${dataset.columns.length} cols)`,
      });
    },
    [logActivity, logAudit]
  );

  const loadSampleData = useCallback(() => {
    const sample = createSampleDataset(projects[0]?.id ?? null);
    addDataset(sample);
    notify(
      'success',
      'Sample dataset loaded',
      `${sample.name} (${sample.rows.length} rows, ${sample.columns.length} columns)`
    );
    return sample;
  }, [addDataset, notify, projects]);

  const renameDataset = useCallback(
    (datasetId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setDatasets((prev) => {
        const updated = prev.map((d) =>
          d.id === datasetId ? { ...d, name: trimmed, updatedAt: new Date().toISOString() } : d
        );
        void saveWorkspaceKey('datasets', updated);
        return updated;
      });
      logActivity({
        type: 'dataset',
        title: `Renamed dataset to ${trimmed}`,
        description: 'Dataset metadata updated',
        datasetId,
      });
      notify('success', 'Dataset renamed', trimmed);
    },
    [logActivity, notify]
  );

  const assignDatasetProject = useCallback(
    (datasetId: string, projectId: string | null) => {
      setDatasets((prev) => {
        const updated = prev.map((d) =>
          d.id === datasetId ? { ...d, projectId, updatedAt: new Date().toISOString() } : d
        );
        void saveWorkspaceKey('datasets', updated);
        return updated;
      });
      const proj = projects.find((p) => p.id === projectId);
      notify(
        'success',
        'Project updated',
        proj ? `Assigned to ${proj.name}` : 'Removed from project'
      );
    },
    [notify, projects]
  );

  const deleteDataset = useCallback(
    (datasetId: string) => {
      const target = datasets.find((d) => d.id === datasetId);
      if (target?.governance?.deletionProtected) {
        notify(
          'warning',
          'Deletion blocked by policy',
          `"${target.name}" is marked as deletion-protected in the Data Catalogue.`
        );
        logAudit({
          category: 'deletion',
          action: 'Blocked deletion attempt',
          actor: 'Local Workspace User',
          target: target.name,
          details: 'Dataset has deletion protection enabled.',
        });
        return;
      }

      setDatasets((prev) => {
        const updated = prev.filter((d) => d.id !== datasetId);
        void saveWorkspaceKey('datasets', updated);
        if (activeDatasetId === datasetId) {
          setActiveDatasetId(updated[0]?.id ?? null);
        }
        return updated;
      });
      setVisualizations((prev) => {
        const updated = prev.filter((v) => v.datasetId !== datasetId);
        void saveWorkspaceKey('visualizations', updated);
        return updated;
      });
      if (target) {
        logActivity({
          type: 'dataset',
          title: `Deleted ${target.name}`,
          description: 'Removed dataset and linked visualizations',
        });
        logAudit({
          category: 'deletion',
          action: 'Dataset deleted',
          actor: 'Local Workspace User',
          target: target.name,
          details: 'Removed dataset and associated visualizations from local storage.',
        });
        notify('info', 'Dataset deleted', target.name);
      }
    },
    [activeDatasetId, datasets, logActivity, logAudit, notify]
  );

  const applyDatasetTransform = useCallback(
    (
      datasetId: string,
      nextColumns: ColumnSchema[],
      nextRows: DataRow[],
      logEntry: Omit<CleaningOperationLog, 'id' | 'timestamp'>
    ) => {
      const now = new Date().toISOString();
      const colNames = nextColumns.map((c) => c.name);
      const recomputedCols = buildColumnSchemas(nextRows, colNames, nextColumns);
      const missingTotal = countMissingCells(nextRows, colNames);
      const duplicateCount = findDuplicateRowIndices(nextRows, colNames).length;

      setDatasets((prev) => {
        const updated = prev.map((d) => {
          if (d.id !== datasetId) return d;
          const snapshot = {
            columns: d.columns.map((c) => ({ ...c })),
            rows: d.rows.map((r) => ({ ...r })),
          };
          const newLog: CleaningOperationLog = {
            ...logEntry,
            id: generateId('clean'),
            timestamp: now,
          };
          return {
            ...d,
            columns: recomputedCols,
            rows: nextRows,
            missingTotal,
            duplicateCount,
            isModified: true,
            updatedAt: now,
            undoStack: [...d.undoStack.slice(-14), snapshot],
            cleaningLog: [newLog, ...d.cleaningLog],
          };
        });
        void saveWorkspaceKey('datasets', updated);
        return updated;
      });

      const ds = datasets.find((d) => d.id === datasetId);
      logActivity({
        type: 'clean',
        title: `${logEntry.action}${ds ? ` · ${ds.name}` : ''}`,
        description: `${logEntry.details} (${logEntry.affectedRecords} affected)`,
        datasetId,
        projectId: ds?.projectId ?? null,
      });
    },
    [datasets, logActivity]
  );

  const undoDatasetChange = useCallback(
    (datasetId: string) => {
      setDatasets((prev) => {
        const updated = prev.map((d) => {
          if (d.id !== datasetId || d.undoStack.length === 0) return d;
          const last = d.undoStack[d.undoStack.length - 1];
          const remainingStack = d.undoStack.slice(0, -1);
          const colNames = last.columns.map((c) => c.name);
          const remainingLog = d.cleaningLog.slice(1);
          return {
            ...d,
            columns: last.columns,
            rows: last.rows,
            missingTotal: countMissingCells(last.rows, colNames),
            duplicateCount: findDuplicateRowIndices(last.rows, colNames).length,
            undoStack: remainingStack,
            cleaningLog: remainingLog,
            isModified: remainingStack.length > 0 || remainingLog.length > 0,
            updatedAt: new Date().toISOString(),
          };
        });
        void saveWorkspaceKey('datasets', updated);
        return updated;
      });
      notify('info', 'Last operation undone', 'Dataset reverted to previous snapshot.');
    },
    [notify]
  );

  const resetDatasetToOriginal = useCallback(
    (datasetId: string) => {
      setDatasets((prev) => {
        const updated = prev.map((d) => {
          if (d.id !== datasetId) return d;
          const colNames = d.originalColumns.map((c) => c.name);
          const restoredRows = d.originalRows.map((r) => ({ ...r }));
          const restoredCols = d.originalColumns.map((c) => ({ ...c }));
          return {
            ...d,
            columns: restoredCols,
            rows: restoredRows,
            missingTotal: countMissingCells(restoredRows, colNames),
            duplicateCount: findDuplicateRowIndices(restoredRows, colNames).length,
            undoStack: [],
            cleaningLog: [],
            isModified: false,
            updatedAt: new Date().toISOString(),
          };
        });
        void saveWorkspaceKey('datasets', updated);
        return updated;
      });
      logActivity({
        type: 'clean',
        title: 'Reset dataset to original',
        description: 'Restored original imported columns and records',
        datasetId,
      });
      notify('success', 'Restored original dataset', 'All cleaning changes have been reset.');
    },
    [logActivity, notify]
  );

  // Stage 4 Governance
  const updateDatasetGovernance = useCallback(
    (datasetId: string, gov: DatasetGovernance) => {
      let targetName = datasetId;
      setDatasets((prev) => {
        const updated = prev.map((d) => {
          if (d.id !== datasetId) return d;
          targetName = d.name;
          return { ...d, governance: gov, updatedAt: new Date().toISOString() };
        });
        void saveWorkspaceKey('datasets', updated);
        return updated;
      });
      logActivity({
        type: 'governance',
        title: `Updated governance for ${targetName}`,
        description: `Classification: ${gov.accessClassification} · Archived: ${gov.archived ? 'Yes' : 'No'}`,
        datasetId,
      });
      logAudit({
        category: 'governance',
        action: 'Governance metadata updated',
        actor: 'Local Workspace User',
        target: targetName,
        details: `Owner: ${gov.owner || 'Unassigned'}, Class: ${gov.accessClassification}, Protected: ${gov.deletionProtected}`,
      });
      notify('success', 'Governance saved', targetName);
    },
    [logActivity, logAudit, notify]
  );

  const updateColumnDictionary = useCallback(
    (datasetId: string, colName: string, description: string, unit: string) => {
      setDatasets((prev) => {
        const updated = prev.map((d) => {
          if (d.id !== datasetId) return d;
          return {
            ...d,
            columns: d.columns.map((c) =>
              c.name === colName ? { ...c, description: description.trim(), unit: unit.trim() } : c
            ),
            updatedAt: new Date().toISOString(),
          };
        });
        void saveWorkspaceKey('datasets', updated);
        return updated;
      });
      notify('success', 'Dictionary updated', `Saved metadata for "${colName}".`);
    },
    [notify]
  );

  // Projects
  const createProject = useCallback(
    (name: string, description: string): Project => {
      const now = new Date().toISOString();
      const proj: Project = {
        id: generateId('proj'),
        name: name.trim(),
        description: description.trim(),
        createdAt: now,
        updatedAt: now,
      };
      setProjects((prev) => {
        const updated = [proj, ...prev];
        void saveWorkspaceKey('projects', updated);
        return updated;
      });
      logActivity({
        type: 'project',
        title: `Created project ${proj.name}`,
        description: proj.description || 'New analytics workspace project',
        projectId: proj.id,
      });
      notify('success', 'Project created', proj.name);
      return proj;
    },
    [logActivity, notify]
  );

  const updateProject = useCallback(
    (id: string, name: string, description: string) => {
      setProjects((prev) => {
        const updated = prev.map((p) =>
          p.id === id
            ? {
                ...p,
                name: name.trim(),
                description: description.trim(),
                updatedAt: new Date().toISOString(),
              }
            : p
        );
        void saveWorkspaceKey('projects', updated);
        return updated;
      });
      notify('success', 'Project updated', name.trim());
    },
    [notify]
  );

  const deleteProject = useCallback(
    (id: string) => {
      const target = projects.find((p) => p.id === id);
      setProjects((prev) => {
        const updated = prev.filter((p) => p.id !== id);
        void saveWorkspaceKey('projects', updated);
        return updated;
      });
      setDatasets((prev) => {
        const updated = prev.map((d) => (d.projectId === id ? { ...d, projectId: null } : d));
        void saveWorkspaceKey('datasets', updated);
        return updated;
      });
      setVisualizations((prev) => {
        const updated = prev.map((v) => (v.projectId === id ? { ...v, projectId: null } : v));
        void saveWorkspaceKey('visualizations', updated);
        return updated;
      });
      if (target) {
        notify('info', 'Project deleted', `${target.name} removed. Linked items were unassigned.`);
      }
    },
    [notify, projects]
  );

  // Visualizations
  const saveVisualization = useCallback(
    (
      viz: Omit<SavedVisualization, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
    ): SavedVisualization => {
      const now = new Date().toISOString();
      const existing = viz.id ? visualizations.find((v) => v.id === viz.id) : undefined;
      const saved: SavedVisualization = {
        ...viz,
        id: existing ? existing.id : generateId('viz'),
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
      };
      setVisualizations((prev) => {
        const updated = existing
          ? prev.map((v) => (v.id === saved.id ? saved : v))
          : [saved, ...prev];
        void saveWorkspaceKey('visualizations', updated);
        return updated;
      });
      logActivity({
        type: 'visualization',
        title: existing ? `Updated chart ${saved.title}` : `Saved chart ${saved.title}`,
        description: `${saved.chartType.toUpperCase()} visualization`,
        datasetId: saved.datasetId,
        projectId: saved.projectId,
      });
      notify('success', existing ? 'Visualization updated' : 'Visualization saved', saved.title);
      return saved;
    },
    [logActivity, notify, visualizations]
  );

  const deleteVisualization = useCallback(
    (id: string) => {
      const target = visualizations.find((v) => v.id === id);
      setVisualizations((prev) => {
        const updated = prev.filter((v) => v.id !== id);
        void saveWorkspaceKey('visualizations', updated);
        return updated;
      });
      if (target) notify('info', 'Visualization removed', target.title);
    },
    [notify, visualizations]
  );

  const recordExport = useCallback(
    (title: string, description: string, datasetId: string | null = null) => {
      setReportsCount((prev) => {
        const next = prev + 1;
        void saveWorkspaceKey('reportsCount', next);
        return next;
      });
      logActivity({ type: 'export', title, description, datasetId });
      logAudit({
        category: 'export',
        action: title,
        actor: 'Local Workspace User',
        target: datasetId ?? 'Workspace',
        details: description,
      });
    },
    [logActivity, logAudit]
  );

  const updateConnection = useCallback(
    (
      id: DataConnection['id'],
      patch: Partial<
        Pick<DataConnection, 'endpointUrl' | 'resourceId' | 'syncFrequency' | 'notes' | 'status'>
      >
    ) => {
      const now = new Date().toISOString();
      let connName = '';
      setConnections((prev) => {
        const updated = prev.map((c) => {
          if (c.id !== id) return c;
          connName = c.name;
          return { ...c, ...patch, updatedAt: now };
        });
        void saveWorkspaceKey('connections', updated);
        return updated;
      });
      logActivity({
        type: 'connection',
        title: `Updated ${connName || id} configuration`,
        description: 'Saved locally (authentication pending backend setup)',
      });
      notify(
        'success',
        'Configuration saved',
        `${connName || id} endpoint settings stored locally.`
      );
    },
    [logActivity, notify]
  );

  const addSurveySyncLog = useCallback(
    (entry: Omit<SurveySyncLog, 'id' | 'timestamp'>) => {
      const next: SurveySyncLog = {
        ...entry,
        id: generateId('sync'),
        timestamp: new Date().toISOString(),
      };
      setSurveySyncLogs((prev) => {
        const updated = [next, ...prev].slice(0, 100);
        void saveWorkspaceKey('surveySyncLogs', updated);
        return updated;
      });
      logAudit({
        category: 'sync',
        action: `Sync attempt: ${entry.provider}`,
        actor: 'Local Workspace User',
        target: entry.provider,
        details: entry.message,
      });
    },
    [logAudit]
  );

  // Stage 4 GIS Layers
  const addGeoLayer = useCallback(
    (layer: GeoBoundaryLayer) => {
      setGeoLayers((prev) => {
        const updated = [layer, ...prev];
        void saveWorkspaceKey('geoLayers', updated);
        return updated;
      });
      logAudit({
        category: 'governance',
        action: 'Uploaded GeoJSON layer',
        actor: 'Local Workspace User',
        target: layer.name,
        details: `${layer.featureCount} features (${layer.adminLevel})`,
      });
      notify('success', 'GeoJSON layer loaded', `${layer.name} (${layer.featureCount} features)`);
    },
    [logAudit, notify]
  );

  const deleteGeoLayer = useCallback(
    (id: string) => {
      setGeoLayers((prev) => {
        const updated = prev.filter((l) => l.id !== id);
        void saveWorkspaceKey('geoLayers', updated);
        return updated;
      });
      notify('info', 'Geographic layer removed');
    },
    [notify]
  );

  // Stage 4 Collaboration
  const createTeam = useCallback(
    (name: string, description: string) => {
      const next: OrgTeam = {
        id: generateId('team'),
        name: name.trim(),
        description: description.trim(),
        createdAt: new Date().toISOString(),
      };
      setTeams((prev) => {
        const updated = [next, ...prev];
        void saveWorkspaceKey('teams', updated);
        return updated;
      });
      notify('success', 'Team created', next.name);
    },
    [notify]
  );

  const inviteMember = useCallback(
    (name: string, email: string, role: AccessRole, teamId: string | null) => {
      const next: OrgMember = {
        id: generateId('mem'),
        name: name.trim(),
        email: email.trim(),
        role,
        teamId,
        status: 'pending_invite',
        invitedAt: new Date().toISOString(),
      };
      setMembers((prev) => {
        const updated = [next, ...prev];
        void saveWorkspaceKey('members', updated);
        return updated;
      });
      logAudit({
        category: 'collaboration',
        action: 'Member invite queued (local)',
        actor: 'Local Workspace User',
        target: next.email,
        details: `Role assigned: ${role}`,
      });
      notify('info', 'Invitation recorded locally', `${next.name} (${role})`);
    },
    [logAudit, notify]
  );

  const updateMemberRole = useCallback(
    (memberId: string, role: AccessRole) => {
      setMembers((prev) => {
        const updated = prev.map((m) => (m.id === memberId ? { ...m, role } : m));
        void saveWorkspaceKey('members', updated);
        return updated;
      });
      logAudit({
        category: 'access',
        action: 'Member role changed',
        actor: 'Local Workspace User',
        target: memberId,
        details: `New role: ${role}`,
      });
      notify('success', 'Role updated');
    },
    [logAudit, notify]
  );

  const removeMember = useCallback(
    (memberId: string) => {
      setMembers((prev) => {
        const updated = prev.filter((m) => m.id !== memberId);
        void saveWorkspaceKey('members', updated);
        return updated;
      });
      notify('info', 'Member removed');
    },
    [notify]
  );

  const addProjectComment = useCallback(
    (projectId: string, author: string, role: AccessRole, text: string) => {
      const next: ProjectComment = {
        id: generateId('cmt'),
        projectId,
        author: author.trim() || 'Workspace User',
        role,
        text: text.trim(),
        createdAt: new Date().toISOString(),
      };
      setComments((prev) => {
        const updated = [next, ...prev];
        void saveWorkspaceKey('comments', updated);
        return updated;
      });
    },
    []
  );

  const createReviewItem = useCallback(
    (item: Omit<ReviewItem, 'id' | 'updatedAt'>) => {
      const next: ReviewItem = {
        ...item,
        id: generateId('rev'),
        updatedAt: new Date().toISOString(),
      };
      setReviews((prev) => {
        const updated = [next, ...prev];
        void saveWorkspaceKey('reviews', updated);
        return updated;
      });
      notify('success', 'Submitted for review', next.title);
    },
    [notify]
  );

  const updateReviewStatus = useCallback(
    (id: string, status: ReviewItem['status'], notes?: string) => {
      setReviews((prev) => {
        const updated = prev.map((r) =>
          r.id === id
            ? {
                ...r,
                status,
                notes: notes !== undefined ? notes : r.notes,
                updatedAt: new Date().toISOString(),
              }
            : r
        );
        void saveWorkspaceKey('reviews', updated);
        return updated;
      });
      logAudit({
        category: 'collaboration',
        action: `Review status updated to ${status}`,
        actor: 'Local Workspace User',
        target: id,
        details: notes || '',
      });
      notify('success', 'Review updated', `Status: ${status.replace('_', ' ')}`);
    },
    [logAudit, notify]
  );

  // Stage 4 Alerts & Notifications
  const addAlertRule = useCallback(
    (rule: Omit<AlertRule, 'id' | 'createdAt'>) => {
      const next: AlertRule = {
        ...rule,
        id: generateId('rule'),
        createdAt: new Date().toISOString(),
      };
      setAlertRules((prev) => {
        const updated = [next, ...prev];
        void saveWorkspaceKey('alertRules', updated);
        return updated;
      });
      notify('success', 'Alert rule created', next.name);
    },
    [notify]
  );

  const toggleAlertRule = useCallback((id: string) => {
    setAlertRules((prev) => {
      const updated = prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
      void saveWorkspaceKey('alertRules', updated);
      return updated;
    });
  }, []);

  const deleteAlertRule = useCallback(
    (id: string) => {
      setAlertRules((prev) => {
        const updated = prev.filter((r) => r.id !== id);
        void saveWorkspaceKey('alertRules', updated);
        return updated;
      });
      notify('info', 'Alert rule removed');
    },
    [notify]
  );

  const evaluateAlertRules = useCallback(() => {
    const newAlerts: NotificationItem[] = [];
    const now = new Date().toISOString();

    for (const rule of alertRules) {
      if (!rule.enabled) continue;
      const ds = datasets.find((d) => d.id === rule.datasetId);
      if (!ds) continue;

      const totalCells = Math.max(1, ds.rows.length * Math.max(1, ds.columns.length));
      if (rule.metric === 'missing_pct') {
        const pct = (ds.missingTotal / totalCells) * 100;
        if (pct >= rule.threshold) {
          newAlerts.push({
            id: generateId('ntf'),
            ruleId: rule.id,
            severity: pct >= rule.threshold * 1.5 ? 'critical' : 'warning',
            title: `Missing data threshold exceeded: ${rule.name}`,
            message: `${ds.name} has ${pct.toFixed(1)}% missing cells (threshold ${rule.threshold}%).`,
            datasetId: ds.id,
            read: false,
            createdAt: now,
          });
        }
      } else if (rule.metric === 'duplicate_count') {
        if (ds.duplicateCount >= rule.threshold) {
          newAlerts.push({
            id: generateId('ntf'),
            ruleId: rule.id,
            severity: 'warning',
            title: `Duplicate rows alert: ${rule.name}`,
            message: `${ds.name} contains ${ds.duplicateCount} duplicate rows (threshold ${rule.threshold}).`,
            datasetId: ds.id,
            read: false,
            createdAt: now,
          });
        }
      } else if (rule.metric === 'row_count_below') {
        if (ds.rows.length < rule.threshold) {
          newAlerts.push({
            id: generateId('ntf'),
            ruleId: rule.id,
            severity: 'warning',
            title: `Low record count: ${rule.name}`,
            message: `${ds.name} has ${ds.rows.length} records (minimum target ${rule.threshold}).`,
            datasetId: ds.id,
            read: false,
            createdAt: now,
          });
        }
      } else if (
        (rule.metric === 'numeric_mean_above' || rule.metric === 'numeric_mean_below') &&
        rule.column
      ) {
        const stats = calculateDescriptiveStats(ds.rows, rule.column);
        if (stats) {
          const hit =
            rule.metric === 'numeric_mean_above'
              ? stats.mean > rule.threshold
              : stats.mean < rule.threshold;
          if (hit) {
            newAlerts.push({
              id: generateId('ntf'),
              ruleId: rule.id,
              severity: 'critical',
              title: `Indicator threshold triggered: ${rule.name}`,
              message: `Mean ${rule.column} in ${ds.name} is ${stats.mean.toFixed(2)} (threshold ${rule.threshold}).`,
              datasetId: ds.id,
              read: false,
              createdAt: now,
            });
          }
        }
      }
    }

    if (newAlerts.length > 0) {
      setNotifications((prev) => {
        const updated = [...newAlerts, ...prev].slice(0, 100);
        void saveWorkspaceKey('notifications', updated);
        return updated;
      });
      notify(
        'warning',
        `${newAlerts.length} alert${newAlerts.length > 1 ? 's' : ''} triggered`,
        'Review them in Notifications & Alerts.'
      );
    } else {
      notify('success', 'All checks nominal', 'No enabled alert rules crossed their thresholds.');
    }
    return newAlerts.length;
  }, [alertRules, datasets, notify]);

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => {
      const updated = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
      void saveWorkspaceKey('notifications', updated);
      return updated;
    });
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      const updated = prev.map((n) => ({ ...n, read: true }));
      void saveWorkspaceKey('notifications', updated);
      return updated;
    });
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
    void saveWorkspaceKey('notifications', []);
  }, []);

  // Stage 4 Storytelling
  const saveStoryDeck = useCallback(
    (deck: StoryDeck) => {
      const stamped = { ...deck, updatedAt: new Date().toISOString() };
      setStoryDecks((prev) => {
        const exists = prev.some((d) => d.id === stamped.id);
        const updated = exists
          ? prev.map((d) => (d.id === stamped.id ? stamped : d))
          : [stamped, ...prev];
        void saveWorkspaceKey('storyDecks', updated);
        return updated;
      });
      logActivity({
        type: 'story',
        title: `Saved presentation: ${stamped.title}`,
        description: `${stamped.slides.length} slide(s)`,
        projectId: stamped.projectId,
      });
      notify('success', 'Presentation saved', stamped.title);
    },
    [logActivity, notify]
  );

  const deleteStoryDeck = useCallback(
    (id: string) => {
      setStoryDecks((prev) => {
        const updated = prev.filter((d) => d.id !== id);
        void saveWorkspaceKey('storyDecks', updated);
        return updated;
      });
      notify('info', 'Presentation deleted');
    },
    [notify]
  );

  // Stage 4 Reproducible Models
  const saveModelRecord = useCallback(
    (rec: Omit<ReproducibleModelRecord, 'id' | 'createdAt'>) => {
      const next: ReproducibleModelRecord = {
        ...rec,
        id: generateId('mdl'),
        createdAt: new Date().toISOString(),
      };
      setModelRecords((prev) => {
        const updated = [next, ...prev].slice(0, 80);
        void saveWorkspaceKey('modelRecords', updated);
        return updated;
      });
      logAudit({
        category: 'governance',
        action: `Saved ${rec.kind} analysis record`,
        actor: 'Local Workspace User',
        target: rec.datasetName,
        details: `${rec.method}: ${rec.summary}`,
      });
      notify('success', 'Reproducible record saved', rec.title);
    },
    [logAudit, notify]
  );

  const deleteModelRecord = useCallback(
    (id: string) => {
      setModelRecords((prev) => {
        const updated = prev.filter((m) => m.id !== id);
        void saveWorkspaceKey('modelRecords', updated);
        return updated;
      });
    },
    []
  );

  // Stage 5: Incremental Sync, Duplicate Prevention, Pipelines & Offline Queue
  const recordSyncRun = useCallback((entry: Omit<SyncRunLog, 'id' | 'timestamp'>) => {
    const next: SyncRunLog = {
      ...entry,
      id: generateId('srun'),
      timestamp: new Date().toISOString(),
    };
    setSyncRunLogs((prev) => {
      const updated = [next, ...prev].slice(0, 120);
      void saveWorkspaceKey('syncRunLogs', updated);
      return updated;
    });
  }, []);

  const upsertSyncedDataset = useCallback(
    (opts: {
      name: string;
      fileName: string;
      rows: DataRow[];
      sourceMeta: DatasetSourceMeta;
      mode: 'incremental' | 'full_refresh';
      targetDatasetId?: string | null;
    }) => {
      const now = new Date().toISOString();
      const incoming = opts.rows;
      const allKeys = Array.from(
        new Set(incoming.flatMap((r) => Object.keys(r)))
      );

      const existingTarget =
        (opts.targetDatasetId ? datasets.find((d) => d.id === opts.targetDatasetId) : undefined) ??
        datasets.find(
          (d) =>
            d.sourceMeta?.provider === opts.sourceMeta.provider &&
            d.sourceMeta?.externalId === opts.sourceMeta.externalId
        );

      let newRecords = incoming.length;
      let updatedRecords = 0;
      let skippedDuplicates = 0;

      if (existingTarget && opts.mode === 'incremental') {
        const idCol = opts.sourceMeta.recordIdColumn || existingTarget.sourceMeta?.recordIdColumn || '';
        const mergedRows: DataRow[] = [...existingTarget.rows];
        const keyToIdx = new Map<string, number>();

        if (idCol) {
          mergedRows.forEach((r, idx) => {
            const v = r[idCol];
            if (v !== null && v !== undefined && String(v).trim() !== '') {
              keyToIdx.set(String(v).trim(), idx);
            }
          });
        } else {
          mergedRows.forEach((r, idx) => keyToIdx.set(JSON.stringify(r), idx));
        }

        newRecords = 0;
        for (const row of incoming) {
          const k = idCol && row[idCol] !== null && row[idCol] !== undefined ? String(row[idCol]).trim() : JSON.stringify(row);
          if (k && keyToIdx.has(k)) {
            const idx = keyToIdx.get(k)!;
            if (JSON.stringify(mergedRows[idx]) !== JSON.stringify(row)) {
              mergedRows[idx] = { ...mergedRows[idx], ...row };
              updatedRecords++;
            } else {
              skippedDuplicates++;
            }
          } else {
            mergedRows.push(row);
            if (k) keyToIdx.set(k, mergedRows.length - 1);
            newRecords++;
          }
        }

        const mergedHeaders = Array.from(
          new Set([...existingTarget.columns.map((c) => c.name), ...allKeys])
        );
        const nextCols = buildColumnSchemas(mergedRows, mergedHeaders, existingTarget.columns);
        const updatedDs: Dataset = {
          ...existingTarget,
          columns: nextCols,
          rows: mergedRows,
          missingTotal: countMissingCells(mergedRows, mergedHeaders),
          duplicateCount: findDuplicateRowIndices(mergedRows, mergedHeaders).length,
          updatedAt: now,
          sourceMeta: { ...opts.sourceMeta, lastSyncedAt: now },
        };

        setDatasets((prev) => {
          const updated = prev.map((d) => (d.id === updatedDs.id ? updatedDs : d));
          void saveWorkspaceKey('datasets', updated);
          return updated;
        });
        setActiveDatasetId(updatedDs.id);
        recordSyncRun({
          provider: opts.sourceMeta.provider,
          targetName: updatedDs.name,
          mode: 'incremental',
          status: 'success',
          newRecords,
          updatedRecords,
          skippedDuplicates,
          message: `Incremental sync merged +${newRecords} new, ${updatedRecords} updated, ${skippedDuplicates} unchanged.`,
        });
        return { dataset: updatedDs, newRecords, updatedRecords, skippedDuplicates };
      }

      // Create new or full refresh
      const headers = allKeys.length > 0 ? allKeys : ['value'];
      const cols = buildColumnSchemas(incoming, headers);
      const nextDs: Dataset = {
        id: existingTarget?.id ?? generateId('ds'),
        name: existingTarget?.name ?? opts.name,
        fileName: opts.fileName,
        fileType: 'csv',
        fileSize: new Blob([JSON.stringify(incoming)]).size,
        sheetName: opts.sourceMeta.sheetTitle,
        projectId: existingTarget?.projectId ?? null,
        importedAt: existingTarget?.importedAt ?? now,
        updatedAt: now,
        isModified: false,
        originalColumns: cols,
        originalRows: incoming,
        columns: cols,
        rows: incoming,
        undoStack: existingTarget ? existingTarget.undoStack : [],
        cleaningLog: existingTarget ? existingTarget.cleaningLog : [],
        missingTotal: countMissingCells(incoming, headers),
        duplicateCount: findDuplicateRowIndices(incoming, headers).length,
        governance: existingTarget?.governance,
        sourceMeta: { ...opts.sourceMeta, lastSyncedAt: now },
      };

      setDatasets((prev) => {
        const exists = prev.some((d) => d.id === nextDs.id);
        const updated = exists ? prev.map((d) => (d.id === nextDs.id ? nextDs : d)) : [nextDs, ...prev];
        void saveWorkspaceKey('datasets', updated);
        return updated;
      });
      setActiveDatasetId(nextDs.id);
      recordSyncRun({
        provider: opts.sourceMeta.provider,
        targetName: nextDs.name,
        mode: existingTarget ? 'full_refresh' : opts.mode,
        status: 'success',
        newRecords: incoming.length,
        updatedRecords: 0,
        skippedDuplicates: 0,
        message: `${existingTarget ? 'Full refresh' : 'Initial import'} loaded ${incoming.length} record(s).`,
      });
      logActivity({
        type: 'connection',
        title: `Synced ${opts.sourceMeta.provider}`,
        description: `Imported ${incoming.length} record(s) into "${nextDs.name}".`,
        datasetId: nextDs.id,
      });
      logAudit({
        category: 'sync',
        action: `Dataset sync (${opts.sourceMeta.provider})`,
        actor: 'Local Workspace User',
        target: nextDs.name,
        details: `${incoming.length} records synced via ${opts.mode}`,
      });
      return { dataset: nextDs, newRecords: incoming.length, updatedRecords: 0, skippedDuplicates: 0 };
    },
    [datasets, logActivity, logAudit, recordSyncRun]
  );

  const createSyncJob = useCallback(
    (job: Omit<SyncJob, 'id' | 'createdAt' | 'lastRunAt' | 'lastStatus'>): SyncJob => {
      const next: SyncJob = {
        ...job,
        id: generateId('sjob'),
        createdAt: new Date().toISOString(),
        lastRunAt: null,
        lastStatus: 'never',
      };
      setSyncJobs((prev) => {
        const updated = [next, ...prev];
        void saveWorkspaceKey('syncJobs', updated);
        return updated;
      });
      return next;
    },
    []
  );

  const updateSyncJob = useCallback((id: string, patch: Partial<SyncJob>) => {
    setSyncJobs((prev) => {
      const updated = prev.map((j) => (j.id === id ? { ...j, ...patch } : j));
      void saveWorkspaceKey('syncJobs', updated);
      return updated;
    });
  }, []);

  const deleteSyncJob = useCallback((id: string) => {
    setSyncJobs((prev) => {
      const updated = prev.filter((j) => j.id !== id);
      void saveWorkspaceKey('syncJobs', updated);
      return updated;
    });
  }, []);

  const savePipeline = useCallback((pipeline: DataPipeline) => {
    setPipelines((prev) => {
      const exists = prev.some((p) => p.id === pipeline.id);
      const updated = exists ? prev.map((p) => (p.id === pipeline.id ? pipeline : p)) : [pipeline, ...prev];
      void saveWorkspaceKey('pipelines', updated);
      return updated;
    });
  }, []);

  const deletePipeline = useCallback((id: string) => {
    setPipelines((prev) => {
      const updated = prev.filter((p) => p.id !== id);
      void saveWorkspaceKey('pipelines', updated);
      return updated;
    });
  }, []);

  const duplicatePipeline = useCallback((id: string) => {
    setPipelines((prev) => {
      const target = prev.find((p) => p.id === id);
      if (!target) return prev;
      const copy: DataPipeline = {
        ...target,
        id: generateId('pipe'),
        name: `${target.name} (Copy)`,
        lastRunAt: null,
        lastStatus: 'never',
        createdAt: new Date().toISOString(),
      };
      const updated = [copy, ...prev];
      void saveWorkspaceKey('pipelines', updated);
      return updated;
    });
  }, []);

  const executePipeline = useCallback(
    (id: string): PipelineRunLog | null => {
      const pipeline = pipelines.find((p) => p.id === id);
      if (!pipeline) return null;
      const targetDs = datasets.find((d) => d.id === pipeline.datasetId);
      const now = new Date().toISOString();

      if (!targetDs) {
        const failLog: PipelineRunLog = {
          id: generateId('plog'),
          pipelineId: pipeline.id,
          pipelineName: pipeline.name,
          status: 'failed',
          stepResults: [{ step: 'Target Dataset', status: 'error', detail: 'Target dataset not found or deleted.' }],
          timestamp: now,
        };
        setPipelineLogs((prev) => {
          const updated = [failLog, ...prev].slice(0, 80);
          void saveWorkspaceKey('pipelineLogs', updated);
          return updated;
        });
        savePipeline({ ...pipeline, lastRunAt: now, lastStatus: 'failed' });
        return failLog;
      }

      let currentRows = [...targetDs.rows];
      let currentCols = [...targetDs.columns];
      let mutated = false;
      const stepResults: PipelineRunLog['stepResults'] = [];

      for (const step of pipeline.steps) {
        if (!step.enabled) {
          stepResults.push({ step: step.label, status: 'skipped', detail: 'Step disabled.' });
          continue;
        }
        if (step.type === 'validate') {
          const colNames = currentCols.map((c) => c.name);
          const miss = countMissingCells(currentRows, colNames);
          const dups = findDuplicateRowIndices(currentRows, colNames).length;
          stepResults.push({
            step: step.label,
            status: 'ok',
            detail: `Checked ${currentRows.length} rows, ${miss} missing cells, ${dups} duplicates.`,
          });
        } else if (step.type === 'deduplicate') {
          const colNames = currentCols.map((c) => c.name);
          const dupSet = new Set(findDuplicateRowIndices(currentRows, colNames));
          if (dupSet.size > 0) {
            currentRows = currentRows.filter((_, i) => !dupSet.has(i));
            currentCols = buildColumnSchemas(currentRows, colNames, currentCols);
            mutated = true;
          }
          stepResults.push({ step: step.label, status: 'ok', detail: `Removed ${dupSet.size} duplicate row(s).` });
        } else if (step.type === 'trim_whitespace') {
          let trimmed = 0;
          currentRows = currentRows.map((row) => {
            const copy = { ...row };
            for (const key of Object.keys(copy)) {
              if (typeof copy[key] === 'string') {
                const t = (copy[key] as string).trim();
                if (t !== copy[key]) {
                  copy[key] = t;
                  trimmed++;
                }
              }
            }
            return copy;
          });
          if (trimmed > 0) mutated = true;
          stepResults.push({ step: step.label, status: 'ok', detail: `Trimmed ${trimmed} cell(s).` });
        } else if (step.type === 'fill_numeric_missing_zero') {
          let filled = 0;
          const numCols = currentCols.filter((c) => c.type === 'number').map((c) => c.name);
          currentRows = currentRows.map((row) => {
            const copy = { ...row };
            for (const c of numCols) {
              if (copy[c] === null || copy[c] === undefined || copy[c] === '') {
                copy[c] = 0;
                filled++;
              }
            }
            return copy;
          });
          if (filled > 0) {
            currentCols = buildColumnSchemas(currentRows, currentCols.map((c) => c.name), currentCols);
            mutated = true;
          }
          stepResults.push({ step: step.label, status: 'ok', detail: `Filled ${filled} numeric blank(s) with 0.` });
        } else if (step.type === 'compute_stats') {
          const numCols = currentCols.filter((c) => c.type === 'number');
          const summary = numCols
            .slice(0, 3)
            .map((c) => {
              const s = calculateDescriptiveStats(currentRows, c.name);
              return `${c.name}: mean=${s && Number.isFinite(s.mean) ? s.mean.toFixed(2) : '—'}`;
            })
            .join(', ');
          stepResults.push({
            step: step.label,
            status: 'ok',
            detail: summary || 'No numeric columns available for descriptive summary.',
          });
        } else if (step.type === 'publish_report_entry') {
          logActivity({
            type: 'visualization',
            title: `Pipeline "${pipeline.name}" output`,
            description: `Ready for report generation (${currentRows.length} rows).`,
            datasetId: targetDs.id,
          });
          stepResults.push({ step: step.label, status: 'ok', detail: 'Logged output summary to workspace activity.' });
        }
      }

      if (mutated) {
        applyDatasetTransform(targetDs.id, currentCols, currentRows, {
          action: `Pipeline: ${pipeline.name}`,
          details: stepResults.filter((s) => s.status === 'ok').map((s) => s.detail).join(' | '),
          affectedRecords: currentRows.length,
        });
      }

      const log: PipelineRunLog = {
        id: generateId('plog'),
        pipelineId: pipeline.id,
        pipelineName: pipeline.name,
        status: 'success',
        stepResults,
        timestamp: now,
      };
      setPipelineLogs((prev) => {
        const updated = [log, ...prev].slice(0, 80);
        void saveWorkspaceKey('pipelineLogs', updated);
        return updated;
      });
      savePipeline({ ...pipeline, lastRunAt: now, lastStatus: 'success' });
      return log;
    },
    [applyDatasetTransform, datasets, logActivity, pipelines, savePipeline]
  );

  const enqueueOfflineAction = useCallback(
    (item: Omit<OfflineQueueItem, 'id' | 'queuedAt' | 'status'>) => {
      const next: OfflineQueueItem = {
        ...item,
        id: generateId('oq'),
        queuedAt: new Date().toISOString(),
        status: 'pending',
      };
      setOfflineQueue((prev) => {
        const updated = [next, ...prev].slice(0, 50);
        void saveWorkspaceKey('offlineQueue', updated);
        return updated;
      });
    },
    []
  );

  const markOfflineItemStatus = useCallback((id: string, status: OfflineQueueItem['status']) => {
    setOfflineQueue((prev) => {
      const updated = prev.map((it) => (it.id === id ? { ...it, status } : it));
      void saveWorkspaceKey('offlineQueue', updated);
      return updated;
    });
  }, []);

  const clearOfflineQueue = useCallback(() => {
    setOfflineQueue([]);
    void saveWorkspaceKey('offlineQueue', []);
  }, []);

  // Stage 4/5 Full Backup & Restore
  const exportBackupJson = useCallback((): PersistedWorkspace => {
    logAudit({
      category: 'backup',
      action: 'Exported workspace backup',
      actor: 'Local Workspace User',
      target: 'Full IndexedDB snapshot',
      details: `${datasets.length} datasets, ${projects.length} projects, ${visualizations.length} charts`,
    });
    return {
      datasets,
      projects,
      visualizations,
      activities,
      connections,
      reportsCount,
      geoLayers,
      teams,
      members,
      comments,
      reviews,
      alertRules,
      notifications,
      auditLogs,
      surveySyncLogs,
      storyDecks,
      modelRecords,
      syncJobs,
      syncRunLogs,
      pipelines,
      pipelineLogs,
      offlineQueue,
      aiHistory,
      savedInsights,
      meIndicators,
      meThresholds,
      recommendations,
      riskAlerts,
      customDashboards,
      knowledgeDocs,
      executiveReports,
    };
  }, [
    activities,
    aiHistory,
    alertRules,
    auditLogs,
    comments,
    connections,
    customDashboards,
    datasets,
    executiveReports,
    geoLayers,
    knowledgeDocs,
    logAudit,
    meIndicators,
    meThresholds,
    members,
    modelRecords,
    notifications,
    offlineQueue,
    pipelineLogs,
    pipelines,
    projects,
    recommendations,
    reportsCount,
    reviews,
    riskAlerts,
    savedInsights,
    storyDecks,
    surveySyncLogs,
    syncJobs,
    syncRunLogs,
    teams,
    visualizations,
  ]);

  const importBackupJson = useCallback(
    async (backup: PersistedWorkspace) => {
      await restoreFullWorkspace(backup);
      setDatasets(backup.datasets ?? []);
      setProjects(backup.projects ?? []);
      setVisualizations(backup.visualizations ?? []);
      setActivities(backup.activities ?? []);
      setConnections(backup.connections?.length ? backup.connections : DEFAULT_CONNECTIONS);
      setReportsCount(backup.reportsCount ?? 0);
      setGeoLayers(backup.geoLayers ?? []);
      setTeams(backup.teams ?? []);
      setMembers(backup.members ?? []);
      setComments(backup.comments ?? []);
      setReviews(backup.reviews ?? []);
      setAlertRules(backup.alertRules ?? []);
      setNotifications(backup.notifications ?? []);
      setAuditLogs(backup.auditLogs ?? []);
      setSurveySyncLogs(backup.surveySyncLogs ?? []);
      setStoryDecks(backup.storyDecks ?? []);
      setModelRecords(backup.modelRecords ?? []);
      setSyncJobs(backup.syncJobs ?? []);
      setSyncRunLogs(backup.syncRunLogs ?? []);
      setPipelines(backup.pipelines ?? []);
      setPipelineLogs(backup.pipelineLogs ?? []);
      setOfflineQueue(backup.offlineQueue ?? []);
      setAiHistory(backup.aiHistory ?? []);
      setSavedInsights(backup.savedInsights ?? []);
      setMeIndicators(backup.meIndicators ?? []);
      setMeThresholds(backup.meThresholds ?? { ...DEFAULT_ME_THRESHOLDS });
      setRecommendations(backup.recommendations ?? []);
      setRiskAlerts(backup.riskAlerts ?? []);
      setCustomDashboards(backup.customDashboards ?? []);
      setKnowledgeDocs(backup.knowledgeDocs ?? []);
      setExecutiveReports(backup.executiveReports ?? []);
      setActiveDatasetId(backup.datasets?.[0]?.id ?? null);
      notify(
        'success',
        'Workspace restored',
        `Loaded ${(backup.datasets ?? []).length} dataset(s) from backup.`
      );
    },
    [notify]
  );

  // Stage 6 action handlers
  const saveAiHistoryRecord = useCallback((rec: AiAnalysisRecord) => {
    setAiHistory((prev) => {
      const idx = prev.findIndex((p) => p.id === rec.id);
      const updated = idx >= 0 ? prev.map((p, i) => (i === idx ? rec : p)) : [rec, ...prev].slice(0, 60);
      void saveWorkspaceKey('aiHistory', updated);
      return updated;
    });
  }, []);

  const deleteAiHistoryRecord = useCallback((id: string) => {
    setAiHistory((prev) => {
      const updated = prev.filter((p) => p.id !== id);
      void saveWorkspaceKey('aiHistory', updated);
      return updated;
    });
  }, []);

  const upsertInsight = useCallback((insight: AutomatedInsight) => {
    setSavedInsights((prev) => {
      const exists = prev.some((i) => i.id === insight.id);
      const updated = exists ? prev.map((i) => (i.id === insight.id ? insight : i)) : [insight, ...prev];
      void saveWorkspaceKey('savedInsights', updated);
      return updated;
    });
  }, []);

  const toggleInsightPin = useCallback((id: string, target: 'dashboard' | 'report') => {
    setSavedInsights((prev) => {
      const updated = prev.map((i) => {
        if (i.id !== id) return i;
        return target === 'dashboard'
          ? { ...i, pinnedToDashboard: !i.pinnedToDashboard }
          : { ...i, pinnedToReport: !i.pinnedToReport };
      });
      void saveWorkspaceKey('savedInsights', updated);
      return updated;
    });
  }, []);

  const deleteInsight = useCallback((id: string) => {
    setSavedInsights((prev) => {
      const updated = prev.filter((i) => i.id !== id);
      void saveWorkspaceKey('savedInsights', updated);
      return updated;
    });
  }, []);

  const saveMeIndicator = useCallback((ind: MeIndicator) => {
    setMeIndicators((prev) => {
      const exists = prev.some((i) => i.id === ind.id);
      const updated = exists ? prev.map((i) => (i.id === ind.id ? ind : i)) : [ind, ...prev];
      void saveWorkspaceKey('meIndicators', updated);
      return updated;
    });
    logAudit({
      category: 'governance',
      action: 'M&E indicator saved',
      actor: 'Local User',
      target: ind.name,
      details: `Period ${ind.reportingPeriod}: actual=${ind.actual ?? 'missing'}, target=${ind.target ?? 'missing'}`,
    });
  }, [logAudit]);

  const deleteMeIndicator = useCallback((id: string) => {
    setMeIndicators((prev) => {
      const updated = prev.filter((i) => i.id !== id);
      void saveWorkspaceKey('meIndicators', updated);
      return updated;
    });
  }, []);

  const updateMeThresholds = useCallback((next: MeThresholds) => {
    setMeThresholds(next);
    void saveWorkspaceKey('meThresholds', next);
    notify('success', 'Thresholds updated', 'M&E performance classifications recalculated.');
  }, [notify]);

  const addRecommendations = useCallback((items: StrategicRecommendation[]) => {
    setRecommendations((prev) => {
      const updated = [...items, ...prev].slice(0, 120);
      void saveWorkspaceKey('recommendations', updated);
      return updated;
    });
  }, []);

  const decideRecommendation = useCallback(
    (id: string, decision: RecommendationDecision, reason: string, modifiedText?: string) => {
      const now = new Date().toISOString();
      setRecommendations((prev) => {
        const updated = prev.map((r) =>
          r.id === id
            ? {
                ...r,
                decision,
                decisionReason: reason,
                intervention: modifiedText ? modifiedText : r.intervention,
                decidedBy: 'Management Reviewer',
                decidedAt: now,
              }
            : r
        );
        void saveWorkspaceKey('recommendations', updated);
        return updated;
      });
      logAudit({
        category: 'ai',
        action: `Recommendation ${decision}`,
        actor: 'Management Reviewer',
        target: id,
        details: reason || 'Decision recorded without additional comment.',
      });
    },
    [logAudit]
  );

  const deleteRecommendation = useCallback((id: string) => {
    setRecommendations((prev) => {
      const updated = prev.filter((r) => r.id !== id);
      void saveWorkspaceKey('recommendations', updated);
      return updated;
    });
  }, []);

  const mergeRiskAlerts = useCallback((incoming: EarlyWarningAlert[]): number => {
    let added = 0;
    setRiskAlerts((prev) => {
      const existingIds = new Set(prev.map((a) => a.id));
      const newItems = incoming.filter((a) => !existingIds.has(a.id));
      added = newItems.length;
      const updated = [...newItems, ...prev];
      void saveWorkspaceKey('riskAlerts', updated);
      return updated;
    });
    return added;
  }, []);

  const updateRiskAlert = useCallback((id: string, patch: Partial<EarlyWarningAlert>) => {
    setRiskAlerts((prev) => {
      const updated = prev.map((a) => (a.id === id ? { ...a, ...patch } : a));
      void saveWorkspaceKey('riskAlerts', updated);
      return updated;
    });
  }, []);

  const addRiskAlertComment = useCallback((id: string, author: string, text: string) => {
    if (!text.trim()) return;
    setRiskAlerts((prev) => {
      const updated = prev.map((a) =>
        a.id === id
          ? {
              ...a,
              comments: [
                ...a.comments,
                { id: generateId('rc'), author, text: text.trim(), timestamp: new Date().toISOString() },
              ],
            }
          : a
      );
      void saveWorkspaceKey('riskAlerts', updated);
      return updated;
    });
  }, []);

  const deleteRiskAlert = useCallback((id: string) => {
    setRiskAlerts((prev) => {
      const updated = prev.filter((a) => a.id !== id);
      void saveWorkspaceKey('riskAlerts', updated);
      return updated;
    });
  }, []);

  const saveCustomDashboard = useCallback((dash: CustomDashboard) => {
    setCustomDashboards((prev) => {
      const exists = prev.some((d) => d.id === dash.id);
      const updated = exists ? prev.map((d) => (d.id === dash.id ? dash : d)) : [dash, ...prev];
      void saveWorkspaceKey('customDashboards', updated);
      return updated;
    });
  }, []);

  const deleteCustomDashboard = useCallback((id: string) => {
    setCustomDashboards((prev) => {
      const updated = prev.filter((d) => d.id !== id);
      void saveWorkspaceKey('customDashboards', updated);
      return updated;
    });
  }, []);

  const addKnowledgeDoc = useCallback((doc: KnowledgeDocument) => {
    setKnowledgeDocs((prev) => {
      const updated = [doc, ...prev];
      void saveWorkspaceKey('knowledgeDocs', updated);
      return updated;
    });
    logAudit({
      category: 'governance',
      action: 'Knowledge document uploaded',
      actor: 'Local User',
      target: doc.name,
      details: `Category: ${doc.category}, Classification: ${doc.classification}`,
    });
  }, [logAudit]);

  const deleteKnowledgeDoc = useCallback((id: string) => {
    setKnowledgeDocs((prev) => {
      const updated = prev.filter((d) => d.id !== id);
      void saveWorkspaceKey('knowledgeDocs', updated);
      return updated;
    });
  }, []);

  const saveExecutiveReport = useCallback((rep: ExecutiveReportRecord) => {
    setExecutiveReports((prev) => {
      const exists = prev.some((r) => r.id === rep.id);
      const updated = exists ? prev.map((r) => (r.id === rep.id ? rep : r)) : [rep, ...prev];
      void saveWorkspaceKey('executiveReports', updated);
      return updated;
    });
  }, []);

  const deleteExecutiveReport = useCallback((id: string) => {
    setExecutiveReports((prev) => {
      const updated = prev.filter((r) => r.id !== id);
      void saveWorkspaceKey('executiveReports', updated);
      return updated;
    });
  }, []);

  const clearWorkspace = useCallback(async () => {
    await clearAllWorkspaceStorage();
    setDatasets([]);
    setProjects([]);
    setVisualizations([]);
    setActivities([]);
    setConnections(DEFAULT_CONNECTIONS);
    setReportsCount(0);
    setGeoLayers([]);
    setTeams([]);
    setMembers([]);
    setComments([]);
    setReviews([]);
    setAlertRules([]);
    setNotifications([]);
    setAuditLogs([]);
    setSurveySyncLogs([]);
    setStoryDecks([]);
    setModelRecords([]);
    setSyncJobs([]);
    setSyncRunLogs([]);
    setPipelines([]);
    setPipelineLogs([]);
    setOfflineQueue([]);
    setAiHistory([]);
    setSavedInsights([]);
    setMeIndicators([]);
    setMeThresholds({ ...DEFAULT_ME_THRESHOLDS });
    setRecommendations([]);
    setRiskAlerts([]);
    setCustomDashboards([]);
    setKnowledgeDocs([]);
    setExecutiveReports([]);
    setActiveDatasetId(null);
    setEditingVisualizationId(null);
    notify('info', 'Workspace cleared', 'All locally stored data has been removed.');
  }, [notify]);

  const activeDataset = datasets.find((d) => d.id === activeDatasetId) ?? datasets[0] ?? null;
  const unreadAlertsCount = notifications.filter((n) => !n.read).length;

  return (
    <AppContext.Provider
      value={{
        activeRoute,
        setActiveRoute,
        mobileNavOpen,
        setMobileNavOpen,
        settings,
        updateSettings,
        toggleTheme,
        toggleSidebar,
        isHydrated,
        datasets,
        projects,
        visualizations,
        activities,
        connections,
        reportsCount,
        activeDatasetId: activeDataset?.id ?? null,
        setActiveDatasetId,
        activeDataset,
        editingVisualizationId,
        setEditingVisualizationId,
        addDataset,
        loadSampleData,
        renameDataset,
        assignDatasetProject,
        deleteDataset,
        applyDatasetTransform,
        undoDatasetChange,
        resetDatasetToOriginal,
        updateDatasetGovernance,
        updateColumnDictionary,
        createProject,
        updateProject,
        deleteProject,
        saveVisualization,
        deleteVisualization,
        recordExport,
        updateConnection,
        surveySyncLogs,
        addSurveySyncLog,
        upsertSyncedDataset,
        syncJobs,
        syncRunLogs,
        createSyncJob,
        updateSyncJob,
        deleteSyncJob,
        recordSyncRun,
        pipelines,
        pipelineLogs,
        savePipeline,
        deletePipeline,
        duplicatePipeline,
        executePipeline,
        offlineQueue,
        enqueueOfflineAction,
        markOfflineItemStatus,
        clearOfflineQueue,
        geoLayers,
        addGeoLayer,
        deleteGeoLayer,
        teams,
        members,
        comments,
        reviews,
        createTeam,
        inviteMember,
        updateMemberRole,
        removeMember,
        addProjectComment,
        createReviewItem,
        updateReviewStatus,
        alertRules,
        notifications,
        unreadAlertsCount,
        addAlertRule,
        toggleAlertRule,
        deleteAlertRule,
        evaluateAlertRules,
        markNotificationRead,
        markAllNotificationsRead,
        clearNotifications,
        storyDecks,
        saveStoryDeck,
        deleteStoryDeck,
        modelRecords,
        saveModelRecord,
        deleteModelRecord,
        aiHistory,
        saveAiHistoryRecord,
        deleteAiHistoryRecord,
        savedInsights,
        upsertInsight,
        toggleInsightPin,
        deleteInsight,
        meIndicators,
        meThresholds,
        saveMeIndicator,
        deleteMeIndicator,
        updateMeThresholds,
        recommendations,
        addRecommendations,
        decideRecommendation,
        deleteRecommendation,
        riskAlerts,
        mergeRiskAlerts,
        updateRiskAlert,
        addRiskAlertComment,
        deleteRiskAlert,
        customDashboards,
        saveCustomDashboard,
        deleteCustomDashboard,
        knowledgeDocs,
        addKnowledgeDoc,
        deleteKnowledgeDoc,
        executiveReports,
        saveExecutiveReport,
        deleteExecutiveReport,
        auditLogs,
        logAudit,
        exportBackupJson,
        importBackupJson,
        clearWorkspace,
        toasts,
        notify,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

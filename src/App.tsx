import React from 'react';
import { Loader2, LayoutDashboard, Table2, Plug, Workflow, Activity } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { PlatformProvider } from './context/PlatformContext';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { OfflineBanner } from './components/layout/OfflineBanner';
import { ToastContainer } from './components/layout/ToastContainer';
import { OverviewPage } from './components/pages/OverviewPage';
import { ProjectsPage } from './components/pages/ProjectsPage';
import { ImportDataPage } from './components/pages/ImportDataPage';
import { DataWorkspacePage } from './components/pages/DataWorkspacePage';
import { DataCleaningPage } from './components/pages/DataCleaningPage';
import { AiAnalystPage } from './components/pages/AiAnalystPage';
import { StatisticsPage } from './components/pages/StatisticsPage';
import { VisualizationStudioPage } from './components/pages/VisualizationStudioPage';
import { DashboardBuilderPage } from './components/pages/DashboardBuilderPage';
import { ReportGeneratorPage } from './components/pages/ReportGeneratorPage';
import { DataConnectionsPage } from './components/pages/DataConnectionsPage';
import { MeIntelligencePage } from './components/pages/MeIntelligencePage';
import { SettingsPage } from './components/pages/SettingsPage';
import { DataCataloguePage } from './components/pages/DataCataloguePage';
import { GisPage } from './components/pages/GisPage';
import { PredictiveAnalyticsPage } from './components/pages/PredictiveAnalyticsPage';
import { ImpactEvaluationPage } from './components/pages/ImpactEvaluationPage';
import { FinancialIntelligencePage } from './components/pages/FinancialIntelligencePage';
import { SurveyOperationsPage } from './components/pages/SurveyOperationsPage';
import { DocumentIntelligencePage } from './components/pages/DocumentIntelligencePage';
import { CollaborationPage } from './components/pages/CollaborationPage';
import { DecisionSupportPage } from './components/pages/DecisionSupportPage';
import { AlertsPage } from './components/pages/AlertsPage';
import { StorytellingPage } from './components/pages/StorytellingPage';
import { SecurityAuditPage } from './components/pages/SecurityAuditPage';
import { PipelinesPage } from './components/pages/PipelinesPage';
import { DeveloperApiPage } from './components/pages/DeveloperApiPage';
import { IntegrationHealthPage } from './components/pages/IntegrationHealthPage';
import { KnowledgeCentrePage } from './components/pages/KnowledgeCentrePage';
import { ManagementDashboardPage } from './components/pages/ManagementDashboardPage';
import { OrganizationHubPage } from './components/pages/OrganizationHubPage';
import { BillingUsagePage } from './components/pages/BillingUsagePage';
import { SuperAdminPage } from './components/pages/SuperAdminPage';
import { SupportCentrePage } from './components/pages/SupportCentrePage';
import { PublicWebsite } from './components/public/PublicWebsite';

const WorkspaceRouter: React.FC = () => {
  const { activeRoute, isHydrated } = useApp();

  if (!isHydrated) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin text-[#16A36A]" />
        <span className="text-sm">Loading OneFris DataLab workspace...</span>
      </div>
    );
  }

  switch (activeRoute) {
    case 'overview':
      return <OverviewPage />;
    case 'projects':
      return <ProjectsPage />;
    case 'import':
      return <ImportDataPage />;
    case 'workspace':
      return <DataWorkspacePage />;
    case 'cleaning':
      return <DataCleaningPage />;
    case 'ai-analyst':
      return <AiAnalystPage />;
    case 'statistics':
      return <StatisticsPage />;
    case 'visualizations':
      return <VisualizationStudioPage />;
    case 'dashboard-builder':
      return <DashboardBuilderPage />;
    case 'reports':
      return <ReportGeneratorPage />;
    case 'connections':
      return <DataConnectionsPage />;
    case 'pipelines':
      return <PipelinesPage />;
    case 'developer-api':
      return <DeveloperApiPage />;
    case 'integration-health':
      return <IntegrationHealthPage />;
    case 'me-intelligence':
      return <MeIntelligencePage />;
    case 'knowledge-centre':
      return <KnowledgeCentrePage />;
    case 'management-intelligence':
      return <ManagementDashboardPage />;
    case 'catalogue':
      return <DataCataloguePage />;
    case 'gis':
      return <GisPage />;
    case 'predictive':
      return <PredictiveAnalyticsPage />;
    case 'impact':
      return <ImpactEvaluationPage />;
    case 'financial':
      return <FinancialIntelligencePage />;
    case 'surveys':
      return <SurveyOperationsPage />;
    case 'documents':
      return <DocumentIntelligencePage />;
    case 'collaboration':
      return <CollaborationPage />;
    case 'decision-support':
      return <DecisionSupportPage />;
    case 'alerts':
      return <AlertsPage />;
    case 'storytelling':
      return <StorytellingPage />;
    case 'security':
      return <SecurityAuditPage />;
    case 'organizations':
      return <OrganizationHubPage />;
    case 'billing':
      return <BillingUsagePage />;
    case 'super-admin':
      return <SuperAdminPage />;
    case 'support':
      return <SupportCentrePage />;
    case 'public-website':
      return <PublicWebsite />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <OverviewPage />;
  }
};

const MOBILE_NAV = [
  { id: 'overview' as const, label: 'Home', icon: LayoutDashboard },
  { id: 'workspace' as const, label: 'Data', icon: Table2 },
  { id: 'connections' as const, label: 'Connect', icon: Plug },
  { id: 'pipelines' as const, label: 'Pipelines', icon: Workflow },
  { id: 'integration-health' as const, label: 'Health', icon: Activity },
];

const AppShell: React.FC = () => {
  const { activeRoute, setActiveRoute } = useApp();
  return (
    <div className="flex min-h-screen bg-[#F4F6F8] dark:bg-[#0B1520] text-[#172B3A] dark:text-[#E8EEF4]">
      <Sidebar />
      <div className="flex flex-1 flex-col min-w-0">
        <TopBar />
        <OfflineBanner />
        <main className="flex-1 p-4 pb-20 sm:p-6 sm:pb-20 lg:p-7 lg:pb-7 max-w-[1600px] w-full mx-auto">
          <WorkspaceRouter />
        </main>
      </div>
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-[#22364C] dark:bg-[#101E2E]/95 lg:hidden"
      >
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveRoute(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors ${
                isActive ? 'text-[#16A36A]' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <PlatformProvider>
        <AppShell />
      </PlatformProvider>
    </AppProvider>
  );
}

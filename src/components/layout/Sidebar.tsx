import React from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Upload,
  Table2,
  Wand2,
  MessageSquareText,
  BarChart3,
  PieChart,
  LayoutGrid,
  FileText,
  Plug,
  ClipboardCheck,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Database,
  TrendingUp,
  FlaskConical,
  MapPin,
  Wallet,
  ClipboardList,
  FileSearch,
  Compass,
  Presentation,
  Users,
  Bell,
  ShieldCheck,
  Workflow,
  KeyRound,
  Activity,
  BookOpen,
  Briefcase,
  Building2,
  CreditCard,
  Shield,
  LifeBuoy,
  Globe,
} from 'lucide-react';
import type { NavRoute } from '../../types';
import { useApp } from '../../context/AppContext';

export interface NavItemConfig {
  id: NavRoute;
  label: string;
  section: string;
  icon: React.ComponentType<{ className?: string }>;
  planned?: boolean;
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'overview', label: 'Overview', section: 'Workspace', icon: LayoutDashboard },
  { id: 'projects', label: 'My Projects', section: 'Workspace', icon: FolderKanban },
  { id: 'import', label: 'Import Data', section: 'Data', icon: Upload },
  { id: 'workspace', label: 'Data Workspace', section: 'Data', icon: Table2 },
  { id: 'cleaning', label: 'Data Cleaning', section: 'Data', icon: Wand2 },
  { id: 'catalogue', label: 'Data Catalogue', section: 'Data', icon: Database },
  { id: 'ai-analyst', label: 'AI Data Analyst', section: 'Analysis', icon: MessageSquareText },
  { id: 'statistics', label: 'Statistical Analysis', section: 'Analysis', icon: BarChart3 },
  { id: 'visualizations', label: 'Visualization Studio', section: 'Analysis', icon: PieChart },
  { id: 'predictive', label: 'Predictive Analytics', section: 'Intelligence', icon: TrendingUp },
  { id: 'impact', label: 'Impact Evaluation', section: 'Intelligence', icon: FlaskConical },
  { id: 'gis', label: 'GIS & Mapping', section: 'Intelligence', icon: MapPin },
  { id: 'financial', label: 'Financial Intelligence', section: 'Intelligence', icon: Wallet },
  { id: 'surveys', label: 'Survey Operations', section: 'Intelligence', icon: ClipboardList },
  { id: 'documents', label: 'Document Intelligence', section: 'Intelligence', icon: FileSearch },
  { id: 'management-intelligence', label: 'Management Intel', section: 'Intelligence', icon: Briefcase },
  { id: 'decision-support', label: 'Decision Support', section: 'Intelligence', icon: Compass },
  { id: 'knowledge-centre', label: 'Knowledge Centre', section: 'Intelligence', icon: BookOpen },
  { id: 'dashboard-builder', label: 'Dashboard Builder', section: 'Reporting', icon: LayoutGrid },
  { id: 'storytelling', label: 'Storytelling Decks', section: 'Reporting', icon: Presentation },
  { id: 'reports', label: 'Report Generator', section: 'Reporting', icon: FileText },
  { id: 'connections', label: 'Data Connections', section: 'Integrations', icon: Plug },
  { id: 'pipelines', label: 'Sync & Pipelines', section: 'Integrations', icon: Workflow },
  { id: 'developer-api', label: 'Developer API', section: 'Integrations', icon: KeyRound },
  { id: 'integration-health', label: 'Integration Health', section: 'Integrations', icon: Activity },
  { id: 'me-intelligence', label: 'M&E Intelligence', section: 'Integrations', icon: ClipboardCheck },
  { id: 'collaboration', label: 'Collaboration', section: 'Governance', icon: Users },
  { id: 'alerts', label: 'Alerts & Notices', section: 'Governance', icon: Bell },
  { id: 'security', label: 'Security & Audit', section: 'Governance', icon: ShieldCheck },
  { id: 'organizations', label: 'Organizations & Access', section: 'Platform', icon: Building2 },
  { id: 'billing', label: 'Billing & AI Usage', section: 'Platform', icon: CreditCard },
  { id: 'super-admin', label: 'Super Admin', section: 'Platform', icon: Shield },
  { id: 'support', label: 'Help & Support', section: 'Platform', icon: LifeBuoy },
  { id: 'public-website', label: 'Product Website', section: 'Platform', icon: Globe },
  { id: 'settings', label: 'Settings', section: 'System', icon: Settings },
];

const SECTIONS = ['Workspace', 'Data', 'Analysis', 'Intelligence', 'Reporting', 'Integrations', 'Governance', 'Platform', 'System'];

const BrandMark: React.FC = () => (
  <svg
    width="28"
    height="28"
    viewBox="0 0 28 28"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className="shrink-0"
  >
    <rect width="28" height="28" rx="7" fill="#16A36A" />
    <rect x="6.5" y="14.5" width="3.5" height="7" rx="1" fill="#FFFFFF" />
    <rect x="12.25" y="10" width="3.5" height="11.5" rx="1" fill="#FFFFFF" />
    <rect x="18" y="6.5" width="3.5" height="15" rx="1" fill="#FFFFFF" />
  </svg>
);

export const Sidebar: React.FC = () => {
  const {
    activeRoute,
    setActiveRoute,
    settings,
    toggleSidebar,
    mobileNavOpen,
    setMobileNavOpen,
  } = useApp();

  const collapsed = settings.sidebarCollapsed;

  const handleSelect = (id: NavRoute) => {
    setActiveRoute(id);
    setMobileNavOpen(false);
  };

  const renderContent = (isMobile = false) => {
    const isNarrow = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col bg-[#10243A] text-white select-none">
        {/* Brand Header */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-white/10 ${
            isNarrow ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A36A] rounded-md"
          >
            <BrandMark />
            {!isNarrow && (
              <div className="leading-tight overflow-hidden">
                <div className="font-display text-[15px] font-semibold tracking-tight text-white whitespace-nowrap">
                  OneFris DataLab
                </div>
                <div className="text-[11px] text-slate-300/80 whitespace-nowrap truncate">
                  OneFris Data Solutions
                </div>
              </div>
            )}
          </button>

          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Main navigation"
          className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4"
        >
          {SECTIONS.map((section) => {
            const items = NAV_ITEMS.filter((item) => item.section === section);
            return (
              <div key={section}>
                {!isNarrow && (
                  <div className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wide text-slate-400">
                    {section}
                  </div>
                )}
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeRoute === item.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => handleSelect(item.id)}
                          title={isNarrow ? item.label : undefined}
                          aria-current={isActive ? 'page' : undefined}
                          className={`group flex w-full items-center rounded-md text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A36A] ${
                            isNarrow ? 'justify-center px-0 py-2.5' : 'gap-2.5 px-2.5 py-2'
                          } ${
                            isActive
                              ? 'bg-[#16A36A] text-white'
                              : 'text-slate-200/90 hover:bg-white/8 hover:text-white'
                          }`}
                        >
                          <Icon
                            className={`h-[17px] w-[17px] shrink-0 ${
                              isActive
                                ? 'text-white'
                                : 'text-slate-300/80 group-hover:text-white'
                            }`}
                          />
                          {!isNarrow && (
                            <span className="flex-1 truncate text-left whitespace-nowrap">
                              {item.label}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* Collapse Control & Tagline */}
        {!isMobile && (
          <div className="shrink-0 border-t border-white/10 p-2.5">
            {!isNarrow && (
              <div className="px-2.5 pb-2 text-[11px] text-slate-400 truncate">
                Transforming Data into Intelligence.
              </div>
            )}
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={isNarrow ? 'Expand sidebar' : 'Collapse sidebar'}
              className={`flex w-full items-center rounded-md py-2 text-[13px] font-medium text-slate-300 hover:bg-white/8 hover:text-white transition-colors ${
                isNarrow ? 'justify-center px-0' : 'gap-2 px-2.5'
              }`}
            >
              {isNarrow ? (
                <PanelLeftOpen className="h-4 w-4 shrink-0" />
              ) : (
                <>
                  <PanelLeftClose className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Collapse sidebar</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ease-out border-r border-[#0D1C2E] ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderContent(false)}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#10243A]/60 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[268px] max-w-[85vw] shadow-xl">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};

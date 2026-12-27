import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  LifeBuoy,
  Scale,
  Search,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { usePlatform } from '../../context/PlatformContext';
import type { NavRoute } from '../../types';
import type { SupportTicket } from '../../types/platform';

const GUIDES = [
  {
    title: 'Getting Started & Importing Data',
    body: 'Upload CSV or Excel files under Import Data, inspect inferred column types in Data Workspace, and standardize missing values or duplicates in Data Cleaning.',
  },
  {
    title: 'Connecting KoboToolbox & Google Sheets',
    body: 'Open Data Connections to link live KoboToolbox assets or authorize read-only Google Drive, Sheets, and Forms feeds using server-validated connections.',
  },
  {
    title: 'Descriptive, Inferential Statistics & ANOVA',
    body: 'Run verified means, medians, correlation matrices, regressions, t-tests, and one-way ANOVA under Statistical Analysis with real computed p-values.',
  },
  {
    title: 'M&E Intelligence Formulas',
    body: 'Track baselines, targets, actuals, achievement percentages, and RAG status inside M&E Intelligence without fabricated benchmarks.',
  },
  {
    title: 'Multi-Tenant Organizations & Roles',
    body: 'Sign in under Organizations & Access to create isolated workspaces, assign any of the 9 roles, register resources, and export workspace JSON.',
  },
  {
    title: 'Developer API Quickstart',
    body: 'Manage SHA-256 scoped API keys, rate limits, and HMAC-signed webhooks from Developer API.',
  },
];

const ONBOARDING_STEPS: Array<{ id: string; title: string; route: NavRoute }> = [
  { id: 'import', title: '1. Import your first CSV or Excel dataset', route: 'import' },
  { id: 'clean', title: '2. Run data cleaning & validation checks', route: 'cleaning' },
  { id: 'stats', title: '3. Execute descriptive or inferential statistics', route: 'statistics' },
  { id: 'viz', title: '4. Build charts in Visualization Studio', route: 'visualizations' },
  { id: 'me', title: '5. Configure an M&E indicator framework', route: 'me-intelligence' },
  { id: 'report', title: '6. Export a PDF, DOCX, XLSX, or PPTX report', route: 'reports' },
  { id: 'connect', title: '7. Review live connectors (Kobo / Google)', route: 'connections' },
  { id: 'org', title: '8. Set up your organization & team roles', route: 'organizations' },
];

export const SupportCentrePage: React.FC = () => {
  const { setActiveRoute, notify } = useApp();
  const { user, activeOrg, authFetch } = usePlatform();

  const [tab, setTab] = useState<'guides' | 'tickets' | 'onboarding' | 'legal'>('guides');
  const [query, setQuery] = useState('');
  const [completed, setCompleted] = useState<string[]>([]);

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [subject, setSubject] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [category, setCategory] = useState<'technical' | 'billing' | 'integrations' | 'security' | 'general'>('technical');
  const [description, setDescription] = useState('');

  const loadTickets = useCallback(async () => {
    if (!user) return;
    const res = await authFetch('/api/platform/tickets');
    if (res.ok) {
      const json = await res.json();
      setTickets(Array.isArray(json.tickets) ? json.tickets : []);
    }
  }, [user, authFetch]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/platform/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orgId: activeOrg?.id,
        email: user?.email || email,
        subject,
        category,
        description,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      notify('error', 'Unable to submit ticket', data.error || 'Verify all fields.');
      return;
    }
    setSubject('');
    setDescription('');
    notify('success', 'Support ticket logged', data.ticket?.ticketNumber);
    if (user) loadTickets();
  };

  const filteredGuides = GUIDES.filter(
    (g) =>
      g.title.toLowerCase().includes(query.toLowerCase()) ||
      g.body.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#10243A] dark:text-white">
          Help Centre, Support &amp; Legal
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Documentation, guided onboarding, support ticket tracking, and transparent privacy &amp; service terms.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-[#22364C] pb-2">
        {[
          { id: 'guides', label: 'Guides & FAQs', icon: BookOpen },
          { id: 'tickets', label: 'Support Tickets', icon: LifeBuoy },
          { id: 'onboarding', label: 'Onboarding Checklist', icon: CheckCircle2 },
          { id: 'legal', label: 'Privacy & Terms', icon: Scale },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === t.id
                  ? 'bg-[#10243A] text-white dark:bg-[#16A36A]'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'guides' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search documentation..."
              className="w-full rounded-md border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredGuides.map((g) => (
              <div
                key={g.title}
                className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-1.5"
              >
                <div className="font-display font-semibold text-sm text-[#10243A] dark:text-white">
                  {g.title}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{g.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'tickets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={submitTicket}
            className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3"
          >
            <h2 className="font-display font-semibold text-base">Submit Support Ticket</h2>
            {!user && (
              <input
                type="email"
                required
                placeholder="Your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-xs"
              />
            )}
            <input
              required
              placeholder="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-xs"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as typeof category)}
              className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-xs"
            >
              <option value="technical">Technical</option>
              <option value="billing">Billing</option>
              <option value="integrations">Integrations</option>
              <option value="security">Security</option>
              <option value="general">General</option>
            </select>
            <textarea
              required
              rows={4}
              minLength={10}
              placeholder="Describe your question or issue..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded bg-[#16A36A] px-4 py-2 text-xs font-medium text-white hover:bg-[#128A59]"
            >
              Submit Ticket
            </button>
          </form>

          <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
            <h2 className="font-display font-semibold text-base">Your Tickets</h2>
            {!user ? (
              <p className="text-xs text-slate-500">Sign in under Organizations &amp; Access to track submitted tickets and replies.</p>
            ) : tickets.length === 0 ? (
              <p className="text-xs text-slate-500">No tickets logged yet.</p>
            ) : (
              <div className="space-y-3">
                {tickets.map((t) => (
                  <div key={t.id} className="rounded border border-slate-200 dark:border-[#22364C] p-3 text-xs space-y-1.5">
                    <div className="flex justify-between font-medium">
                      <span>
                        {t.ticketNumber} · {t.subject}
                      </span>
                      <span className="font-mono text-[10px] uppercase text-[#16A36A]">{t.status}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{t.description}</p>
                    {t.replies.map((r) => (
                      <div key={r.id} className="ml-3 border-l-2 border-[#16A36A] pl-2 text-[11px]">
                        <span className="font-semibold">{r.authorName}</span>: {r.message}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'onboarding' && (
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-base">8-Step Guided Onboarding</h2>
            <span className="font-mono text-xs tabular-nums text-[#16A36A]">
              {completed.length}/{ONBOARDING_STEPS.length} done
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#1C2D40]">
            {ONBOARDING_STEPS.map((s) => {
              const done = completed.includes(s.id);
              return (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setCompleted((prev) =>
                        prev.includes(s.id) ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                      )
                    }
                    className="flex items-center gap-2.5 text-sm text-left"
                  >
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-[#16A36A] shrink-0" />
                    ) : (
                      <Circle className="h-4 w-4 text-slate-400 shrink-0" />
                    )}
                    <span className={done ? 'line-through text-slate-400' : ''}>{s.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveRoute(s.route)}
                    className="text-xs font-medium text-[#16A36A] hover:underline shrink-0"
                  >
                    Open
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'legal' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
          <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-2">
            <h2 className="font-display font-semibold text-base text-[#10243A] dark:text-white">
              Privacy Policy (Draft Template)
            </h2>
            <p className="text-slate-600 dark:text-slate-300">
              OneFris DataLab processes analytical datasets directly inside your browser workspace (IndexedDB) unless you explicitly register resources or invoke server-side AI or connector features.
            </p>
            <p className="text-slate-600 dark:text-slate-300">
              Passwords for organizational accounts are stored as salted cryptographic hashes, and session tokens stay in browser memory. External certifications (e.g., ISO 27001, SOC 2) are not claimed until formally audited.
            </p>
          </section>
          <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-2">
            <h2 className="font-display font-semibold text-base text-[#10243A] dark:text-white">
              Terms of Service (Draft Template)
            </h2>
            <p className="text-slate-600 dark:text-slate-300">
              Users retain ownership of all uploaded datasets and generated reports. AI outputs are strictly advisory and require human verification before policy, academic, or financial decisions.
            </p>
            <p className="text-slate-600 dark:text-slate-300">
              Organizations are responsible for reviewing legal compliance requirements in their operating jurisdictions prior to commercial launch.
            </p>
          </section>
        </div>
      )}
    </div>
  );
};

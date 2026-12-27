import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  ClipboardCheck,
  Database,
  FileText,
  Globe2,
  Plug,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { usePlatform } from '../../context/PlatformContext';

type PublicSection = 'home' | 'features' | 'solutions' | 'pricing' | 'resources' | 'about' | 'contact';

export const PublicWebsite: React.FC = () => {
  const { setActiveRoute, notify } = useApp();
  const { plans, supportedCurrencies } = usePlatform();
  const [section, setSection] = useState<PublicSection>('home');
  const [currency, setCurrency] = useState('MWK');
  const [contact, setContact] = useState({ name: '', email: '', organization: '', topic: 'enterprise', message: '' });
  const [sent, setSent] = useState(false);

  const handleContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/platform/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(contact),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      notify('error', 'Unable to submit enquiry', data.error || 'Verify all fields.');
      return;
    }
    setSent(true);
    setContact({ name: '', email: '', organization: '', topic: 'enterprise', message: '' });
    notify('success', 'Enquiry submitted', 'Saved for OneFris Data Solutions review.');
  };

  return (
    <div className="space-y-8 pb-8">
      <header className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-[#10243A] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded-md bg-[#16A36A] flex items-center justify-center font-display font-bold text-sm">
            O
          </div>
          <div>
            <div className="font-display text-sm font-bold leading-none">OneFris DataLab</div>
            <div className="text-[10px] text-emerald-300 mt-0.5">Transforming Data into Intelligence.</div>
          </div>
        </div>
        <nav className="flex flex-wrap items-center gap-1 text-xs">
          {(['home', 'features', 'solutions', 'pricing', 'resources', 'about', 'contact'] as PublicSection[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSection(s)}
              className={`px-2.5 py-1.5 rounded capitalize ${
                section === s ? 'bg-white/15 text-white font-medium' : 'text-slate-300 hover:text-white'
              }`}
            >
              {s}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveRoute('organizations')}
            className="rounded border border-white/25 px-3 py-1.5 text-xs hover:bg-white/10"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setActiveRoute('overview')}
            className="rounded bg-[#16A36A] px-3 py-1.5 text-xs font-medium hover:bg-[#128A59]"
          >
            Open App
          </button>
        </div>
      </header>

      {(section === 'home' || section === 'features') && (
        <>
          {section === 'home' && (
            <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-8 md:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-8 space-y-4">
                <div className="text-xs font-semibold uppercase tracking-widest text-[#16A36A]">
                  OneFris Data Solutions
                </div>
                <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-[#10243A] dark:text-white">
                  Data Management, Econometrics, M&amp;E Intelligence &amp; AI Reporting in One Platform
                </h1>
                <p className="text-sm md:text-base text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                  Built for researchers, M&amp;E officers, economists, NGOs, government institutions, local councils, universities, and businesses across Malawi, Africa, and globally.
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveRoute('overview')}
                    className="inline-flex h-10 items-center gap-2 rounded-md bg-[#16A36A] px-5 text-sm font-medium text-white hover:bg-[#128A59]"
                  >
                    Launch Workspace <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection('pricing')}
                    className="inline-flex h-10 items-center rounded-md border border-slate-300 dark:border-[#2A4159] px-5 text-sm font-medium text-[#10243A] dark:text-white"
                  >
                    View Pricing
                  </button>
                </div>
              </div>
              <div className="lg:col-span-4 rounded-lg bg-[#10243A] text-white p-5 space-y-3 text-xs">
                <div className="font-display text-sm font-semibold text-emerald-300">Core Platform Pillars</div>
                <ul className="space-y-2 text-slate-200">
                  <li>• Excel, CSV, KoboToolbox &amp; Google Sheets ingestion</li>
                  <li>• Verified descriptive &amp; inferential statistics</li>
                  <li>• Safe M&amp;E baseline-to-target tracking</li>
                  <li>• Evidence-grounded AI Analyst &amp; Decision Support</li>
                  <li>• Real PDF, DOCX, XLSX &amp; PPTX exports</li>
                </ul>
              </div>
            </section>
          )}

          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { icon: Database, title: 'Data Governance & Cleaning', desc: 'Schema profiling, deduplication, imputation, variable dictionaries, and lineage tracking.' },
              { icon: BarChart3, title: 'Statistical & Predictive Analysis', desc: 'Correlations, regressions, hypothesis tests, ANOVA, and scenario forecasting.' },
              { icon: ClipboardCheck, title: 'M&E Intelligence Centre', desc: 'Indicator tracking, baseline-target comparisons, RAG status, and survey operations.' },
              { icon: Plug, title: 'Connected Ecosystem', desc: 'KoboToolbox, Google Drive, Google Sheets, Google Forms, webhooks, and API keys.' },
              { icon: FileText, title: 'Executive Reporting', desc: 'Custom dashboards, storytelling decks, and native PDF, Word, Excel, and PowerPoint exports.' },
              { icon: ShieldCheck, title: 'Multi-Tenant Access Control', desc: 'Isolated workspaces, 9 granular RBAC roles, audit logs, and configurable retention.' },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-2">
                  <Icon className="h-5 w-5 text-[#16A36A]" />
                  <div className="font-display font-semibold text-sm text-[#10243A] dark:text-white">{f.title}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </section>
        </>
      )}

      {section === 'solutions' && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            { title: 'NGOs & Development Programs', body: 'Consolidate field survey feeds, track logframe indicators, and produce donor-ready quarterly reports.' },
            { title: 'Government & Local Councils', body: 'Manage district datasets, monitor service delivery KPIs, and maintain audit-friendly data governance.' },
            { title: 'Universities & Research Institutes', body: 'Run reproducible quantitative analyses, impact evaluations, and collaborative publications.' },
            { title: 'Businesses & Advisory Firms', body: 'Track financial performance, automate reporting decks, and share executive dashboards with clients.' },
          ].map((s) => (
            <div key={s.title} className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-2">
              <Globe2 className="h-5 w-5 text-[#16A36A]" />
              <h2 className="font-display font-semibold text-base">{s.title}</h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{s.body}</p>
            </div>
          ))}
        </section>
      )}

      {section === 'pricing' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">Live Server-Driven Pricing</h2>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-2.5 py-1.5 text-xs"
            >
              {supportedCurrencies.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
            {plans.map((p) => {
              const price = p.monthlyPrices[currency] ?? 0;
              return (
                <div key={p.id} className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
                  <div>
                    <div className="font-display font-semibold text-base">{p.name}</div>
                    <div className="text-[11px] text-slate-500">{p.audience}</div>
                  </div>
                  <div className="font-mono text-xl font-bold tabular-nums">
                    {p.id === 'enterprise' ? 'Custom' : price === 0 ? 'Free' : `${currency} ${price.toLocaleString()}/mo`}
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-1.5">
                        <Check className="h-3.5 w-3.5 text-[#16A36A] shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => setActiveRoute('billing')}
                    className="w-full rounded bg-[#16A36A] py-1.5 text-xs font-medium text-white"
                  >
                    Select Plan
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {section === 'resources' && (
        <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-6 space-y-3">
          <h2 className="font-display text-lg font-bold">Documentation &amp; Support Resources</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Access setup guides, KoboToolbox walkthroughs, statistical method references, and the 8-step onboarding checklist inside Help &amp; Support.
          </p>
          <button
            type="button"
            onClick={() => setActiveRoute('support')}
            className="rounded bg-[#10243A] dark:bg-[#16A36A] px-4 py-2 text-xs font-medium text-white"
          >
            Open Help Centre
          </button>
        </section>
      )}

      {section === 'about' && (
        <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-6 space-y-2 max-w-3xl">
          <h2 className="font-display text-lg font-bold">About OneFris Data Solutions</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            OneFris Data Solutions builds OneFris DataLab to give analysts, evaluation officers, researchers, and public institutions a unified, rigorous, and transparent platform for turning raw datasets into defensible evidence.
          </p>
        </section>
      )}

      {section === 'contact' && (
        <section className="max-w-xl rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-6 space-y-4">
          <h2 className="font-display text-lg font-bold">Contact OneFris Data Solutions</h2>
          {sent && (
            <div className="rounded border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-800 dark:text-emerald-200">
              Your enquiry has been logged for review.
            </div>
          )}
          <form onSubmit={handleContact} className="space-y-3">
            <input required placeholder="Full name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm" />
            <input required type="email" placeholder="Work email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm" />
            <input placeholder="Organization" value={contact.organization} onChange={(e) => setContact({ ...contact, organization: e.target.value })} className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm" />
            <select value={contact.topic} onChange={(e) => setContact({ ...contact, topic: e.target.value })} className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm">
              <option value="enterprise">Enterprise / Institutional Setup</option>
              <option value="training">Training &amp; Onboarding</option>
              <option value="partnership">Partnership</option>
              <option value="general">General Enquiry</option>
            </select>
            <textarea required rows={4} minLength={10} placeholder="How can we help?" value={contact.message} onChange={(e) => setContact({ ...contact, message: e.target.value })} className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm" />
            <button type="submit" className="rounded bg-[#16A36A] px-4 py-2 text-sm font-medium text-white">
              Submit Enquiry
            </button>
          </form>
        </section>
      )}
    </div>
  );
};

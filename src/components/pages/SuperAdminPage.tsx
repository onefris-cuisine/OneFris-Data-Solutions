import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  BellRing,
  Building2,
  DatabaseBackup,
  Mail,
  MessageSquare,
  RefreshCw,
  Shield,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { usePlatform } from '../../context/PlatformContext';
import type { OrganizationRecord, SubscriptionPlan, SupportTicket } from '../../types/platform';

interface AdminOverviewData {
  metrics: {
    users: number;
    organizations: number;
    activeOrganizations: number;
    openTickets: number;
    newEnquiries: number;
    invoicesPending: number;
    storageMb: number;
  };
  organizations: OrganizationRecord[];
  plans: SubscriptionPlan[];
  tickets: SupportTicket[];
  enquiries: Array<{
    id: string;
    name: string;
    email: string;
    organization: string;
    topic: string;
    message: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    actorEmail: string;
    action: string;
    severity: string;
    details: string;
    timestamp: string;
  }>;
  backups: Array<{ fileName: string; sizeBytes: number; modifiedAt: string }>;
}

export const SuperAdminPage: React.FC = () => {
  const { setActiveRoute, notify } = useApp();
  const { user, authFetch, refreshPublic } = usePlatform();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(false);

  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'warning' | 'release'>('info');
  const [replyText, setReplyText] = useState<Record<string, string>>({});

  const loadOverview = useCallback(async () => {
    if (!user?.isPlatformAdmin) return;
    setLoading(true);
    try {
      const res = await authFetch('/api/platform/admin/overview');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        notify('error', 'Admin load failed', err.error || 'Access denied.');
        return;
      }
      setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [user, authFetch, notify]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const toggleOrgStatus = async (org: OrganizationRecord) => {
    const next = org.status === 'active' ? 'suspended' : 'active';
    const res = await authFetch(`/api/platform/admin/orgs/${org.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      notify('error', 'Update failed');
      return;
    }
    notify('success', `Organization ${next}`, org.name);
    loadOverview();
  };

  const updatePlanPrice = async (plan: SubscriptionPlan, currency: string, value: number) => {
    const res = await authFetch(`/api/platform/admin/plans/${plan.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ monthlyPrices: { ...plan.monthlyPrices, [currency]: value } }),
    });
    if (!res.ok) {
      notify('error', 'Plan update failed');
      return;
    }
    notify('success', 'Plan pricing saved', `${plan.name} (${currency})`);
    await refreshPublic();
    loadOverview();
  };

  const publishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/platform/admin/announcements', {
      method: 'POST',
      body: JSON.stringify({ title: annTitle, body: annBody, severity: annSeverity }),
    });
    if (!res.ok) {
      notify('error', 'Unable to publish announcement');
      return;
    }
    setAnnTitle('');
    setAnnBody('');
    notify('success', 'Announcement published');
    await refreshPublic();
    loadOverview();
  };

  const createBackup = async () => {
    const res = await authFetch('/api/platform/admin/backups', { method: 'POST' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      notify('error', 'Backup failed', json.error);
      return;
    }
    notify('success', 'Snapshot created', json.backup?.fileName);
    loadOverview();
  };

  const restoreBackup = async (fileName: string) => {
    const res = await authFetch('/api/platform/admin/backups/restore', {
      method: 'POST',
      body: JSON.stringify({ fileName }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      notify('error', 'Restore failed', json.error);
      return;
    }
    notify('success', 'Snapshot restored', fileName);
    loadOverview();
  };

  const replyTicket = async (ticketId: string, status?: 'resolved' | 'in_progress') => {
    const message = (replyText[ticketId] || '').trim();
    const res = await authFetch(`/api/platform/tickets/${ticketId}/replies`, {
      method: 'POST',
      body: JSON.stringify({ message, status }),
    });
    if (!res.ok) {
      notify('error', 'Reply failed');
      return;
    }
    setReplyText((prev) => ({ ...prev, [ticketId]: '' }));
    notify('success', 'Ticket updated');
    loadOverview();
  };

  if (!user || !user.isPlatformAdmin) {
    return (
      <div className="max-w-lg mx-auto rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-8 text-center space-y-4">
        <Shield className="h-9 w-9 text-[#16A36A] mx-auto" />
        <h1 className="font-display text-xl font-bold text-[#10243A] dark:text-white">
          Super Administrator Console
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          This area is protected for OneFris Data Solutions platform administrators. Sign in with a Super Admin account (or complete First-Run Admin Setup if unconfigured).
        </p>
        <button
          type="button"
          onClick={() => setActiveRoute('organizations')}
          className="rounded-md bg-[#16A36A] px-4 py-2 text-sm font-medium text-white"
        >
          Go to Organizations &amp; Access
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#10243A] dark:text-white">
            Super Admin Platform Control
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Monitor tenants, edit live plan pricing, respond to tickets &amp; enquiries, publish notices, and manage snapshots.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-[#2A4159] px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-white/5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {data && (
        <>
          {/* Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
            {[
              { label: 'Users', value: data.metrics.users, icon: Users },
              { label: 'Organizations', value: data.metrics.organizations, icon: Building2 },
              { label: 'Open Tickets', value: data.metrics.openTickets, icon: MessageSquare },
              { label: 'Enquiries', value: data.metrics.newEnquiries, icon: Mail },
              { label: 'Pending Invoices', value: data.metrics.invoicesPending, icon: Archive },
              { label: 'Registry (MB)', value: data.metrics.storageMb, icon: DatabaseBackup },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <div
                  key={m.label}
                  className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4"
                >
                  <div className="flex items-center justify-between text-slate-500 text-xs">
                    <span>{m.label}</span>
                    <Icon className="h-3.5 w-3.5 text-[#16A36A]" />
                  </div>
                  <div className="font-mono text-2xl font-bold tabular-nums mt-1 text-[#10243A] dark:text-white">
                    {m.value}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Organizations */}
            <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
              <h2 className="font-display font-semibold text-base">Organizations</h2>
              {data.organizations.length === 0 ? (
                <p className="text-xs text-slate-500">No organizations created yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-[#22364C] text-left text-slate-500">
                        <th className="py-2 pr-2">Workspace</th>
                        <th className="py-2 pr-2">Plan</th>
                        <th className="py-2 pr-2">Members</th>
                        <th className="py-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1C2D40]">
                      {data.organizations.map((org) => (
                        <tr key={org.id}>
                          <td className="py-2 pr-2 font-medium">{org.name}</td>
                          <td className="py-2 pr-2 font-mono uppercase">{org.planId}</td>
                          <td className="py-2 pr-2 font-mono tabular-nums">{org.members.length}</td>
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              onClick={() => toggleOrgStatus(org)}
                              className={`rounded px-2 py-0.5 text-[10px] font-mono uppercase ${
                                org.status === 'active'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                              }`}
                            >
                              {org.status === 'active' ? 'Active (Suspend)' : 'Suspended (Restore)'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Announcements */}
            <section className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
              <h2 className="font-display font-semibold text-base flex items-center gap-2">
                <BellRing className="h-4 w-4 text-[#16A36A]" /> Publish Announcement
              </h2>
              <form onSubmit={publishAnnouncement} className="space-y-2">
                <input
                  required
                  placeholder="Announcement title"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1.5 text-xs"
                />
                <textarea
                  required
                  rows={2}
                  placeholder="Message body..."
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1.5 text-xs"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={annSeverity}
                    onChange={(e) => setAnnSeverity(e.target.value as 'info' | 'warning' | 'release')}
                    className="rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2 py-1.5 text-xs"
                  >
                    <option value="info">Info</option>
                    <option value="release">Release</option>
                    <option value="warning">Warning</option>
                  </select>
                  <button
                    type="submit"
                    className="rounded bg-[#16A36A] px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Publish
                  </button>
                </div>
              </form>
            </section>

            {/* Live Pricing Editor */}
            <section className="lg:col-span-12 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
              <h2 className="font-display font-semibold text-base">Live Plan Pricing Editor (Monthly)</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#22364C] text-left text-slate-500">
                      <th className="py-2 pr-3">Plan</th>
                      <th className="py-2 pr-3">MWK</th>
                      <th className="py-2 pr-3">USD</th>
                      <th className="py-2 pr-3">Seats</th>
                      <th className="py-2">AI Req/mo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1C2D40]">
                    {data.plans.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-3 font-medium">{p.name}</td>
                        <td className="py-2 pr-3">
                          <input
                            type="number"
                            defaultValue={p.monthlyPrices.MWK ?? 0}
                            onBlur={(e) => updatePlanPrice(p, 'MWK', Number(e.target.value) || 0)}
                            className="w-28 rounded border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2 py-1 font-mono"
                          />
                        </td>
                        <td className="py-2 pr-3">
                          <input
                            type="number"
                            defaultValue={p.monthlyPrices.USD ?? 0}
                            onBlur={(e) => updatePlanPrice(p, 'USD', Number(e.target.value) || 0)}
                            className="w-24 rounded border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2 py-1 font-mono"
                          />
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums">{p.limits.maxUsers}</td>
                        <td className="py-2 font-mono tabular-nums">{p.limits.maxAiRequestsPerMonth}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Support Tickets */}
            <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
              <h2 className="font-display font-semibold text-base">Support Tickets ({data.tickets.length})</h2>
              {data.tickets.length === 0 ? (
                <p className="text-xs text-slate-500">No support tickets submitted.</p>
              ) : (
                <div className="space-y-3 max-h-80 overflow-y-auto">
                  {data.tickets.map((t) => (
                    <div key={t.id} className="rounded border border-slate-200 dark:border-[#22364C] p-3 text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">
                          {t.ticketNumber} · {t.subject}
                        </span>
                        <span className="font-mono text-[10px] uppercase text-slate-500">{t.status}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{t.description}</p>
                      <div className="flex gap-2">
                        <input
                          placeholder="Write reply..."
                          value={replyText[t.id] || ''}
                          onChange={(e) => setReplyText((prev) => ({ ...prev, [t.id]: e.target.value }))}
                          className="flex-1 rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2 py-1"
                        />
                        <button
                          type="button"
                          onClick={() => replyTicket(t.id, 'in_progress')}
                          className="rounded bg-[#10243A] text-white px-2.5 py-1"
                        >
                          Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => replyTicket(t.id, 'resolved')}
                          className="rounded bg-[#16A36A] text-white px-2.5 py-1"
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Backups */}
            <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-semibold text-base">Backups &amp; Recovery</h2>
                <button
                  type="button"
                  onClick={createBackup}
                  className="rounded bg-[#16A36A] px-3 py-1.5 text-xs font-medium text-white"
                >
                  Create Snapshot
                </button>
              </div>
              {data.backups.length === 0 ? (
                <p className="text-xs text-slate-500">No snapshots created yet.</p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
                  {data.backups.map((b) => (
                    <div
                      key={b.fileName}
                      className="flex items-center justify-between gap-2 rounded border border-slate-200 dark:border-[#22364C] p-2.5"
                    >
                      <div className="min-w-0">
                        <div className="font-mono truncate">{b.fileName}</div>
                        <div className="text-[10px] text-slate-500">
                          {(b.sizeBytes / 1024).toFixed(1)} KB · {new Date(b.modifiedAt).toLocaleString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => restoreBackup(b.fileName)}
                        className="shrink-0 rounded border border-slate-300 dark:border-[#2A4159] px-2 py-1 text-[10px] font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Public Enquiries & Audit Logs */}
            <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
              <h2 className="font-display font-semibold text-base">Public Contact Enquiries</h2>
              {data.enquiries.length === 0 ? (
                <p className="text-xs text-slate-500">No contact enquiries submitted yet.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                  {data.enquiries.map((enq) => (
                    <div key={enq.id} className="rounded border border-slate-200 dark:border-[#22364C] p-3">
                      <div className="font-medium">
                        {enq.name} ({enq.email}) · {enq.topic}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 mt-1">{enq.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
              <h2 className="font-display font-semibold text-base">Platform Audit Log</h2>
              <div className="space-y-1.5 max-h-64 overflow-y-auto text-xs">
                {data.auditLogs.map((log) => (
                  <div key={log.id} className="border-b border-slate-100 dark:border-[#1C2D40] pb-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium">{log.action}</span>
                      <span className="font-mono text-[10px] uppercase text-slate-500">{log.severity}</span>
                    </div>
                    <div className="text-slate-500 text-[11px]">
                      {log.actorEmail} · {log.details}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
};

import React, { useState } from 'react';
import {
  Building2,
  Database,
  Download,
  KeyRound,
  LogOut,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { usePlatform } from '../../context/PlatformContext';
import {
  ORG_TYPE_LABELS,
  ROLE_LABELS,
  type OrganizationType,
  type PlatformRole,
} from '../../types/platform';

const ASSIGNABLE_ROLES: PlatformRole[] = [
  'org_admin',
  'org_manager',
  'data_analyst',
  'me_officer',
  'researcher',
  'project_manager',
  'report_viewer',
  'read_only',
];

export const OrganizationHubPage: React.FC = () => {
  const { datasets, notify } = useApp();
  const {
    user,
    organizations,
    activeOrg,
    setActiveOrgId,
    canClaimFirstAdmin,
    envAdminConfigured,
    supportedCurrencies,
    login,
    register,
    claimFirstAdmin,
    logout,
    authFetch,
    refreshSession,
  } = usePlatform();

  const [authMode, setAuthMode] = useState<'login' | 'register' | 'claim'>(
    canClaimFirstAdmin ? 'claim' : 'login'
  );
  const [busy, setBusy] = useState(false);

  // Auth form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<OrganizationType>('ngo');
  const [currency, setCurrency] = useState('MWK');

  // Create org form
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgType, setNewOrgType] = useState<OrganizationType>('organization');
  const [showCreateOrg, setShowCreateOrg] = useState(false);

  // Org settings edit
  const [retentionDays, setRetentionDays] = useState<string>(
    String(activeOrg?.retentionDays ?? 365)
  );
  const [country, setCountry] = useState(activeOrg?.country ?? 'Malawi');

  // Member & Team forms
  const [memberEmail, setMemberEmail] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<PlatformRole>('data_analyst');
  const [teamName, setTeamName] = useState('');
  const [teamDesc, setTeamDesc] = useState('');

  // Resource registry form
  const [resTitle, setResTitle] = useState('');
  const [resType, setResType] = useState<'dataset' | 'project' | 'dashboard' | 'report' | 'indicator'>('dataset');

  // Password change
  const [currPw, setCurrPw] = useState('');
  const [nextPw, setNextPw] = useState('');

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res =
        authMode === 'login'
          ? await login(email, password)
          : authMode === 'register'
            ? await register({ name, email, password, orgName, orgType, currency })
            : await claimFirstAdmin({ name, email, password });
      if (!res.ok) {
        notify('error', 'Authentication failed', res.error || 'Verify your credentials.');
        return;
      }
      setPassword('');
      notify(
        'success',
        authMode === 'claim' ? 'Super Admin initialized' : 'Signed in',
        authMode === 'claim'
          ? 'Platform administrator account claimed and locked.'
          : 'Workspace session active in browser memory.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/platform/orgs', {
      method: 'POST',
      body: JSON.stringify({ name: newOrgName, type: newOrgType, country, currency }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      notify('error', 'Unable to create workspace', data.error || 'Try again.');
      return;
    }
    setNewOrgName('');
    setShowCreateOrg(false);
    await refreshSession();
    if (data.organization?.id) setActiveOrgId(data.organization.id);
    notify('success', 'Organization created', data.organization?.name);
  };

  const handleSaveOrgSettings = async () => {
    if (!activeOrg) return;
    const res = await authFetch(`/api/platform/orgs/${activeOrg.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ retentionDays: Number(retentionDays) || 365, country }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      notify('error', 'Update denied', data.error || 'Requires organization admin permissions.');
      return;
    }
    await refreshSession();
    notify('success', 'Workspace settings saved', `Retention set to ${data.organization.retentionDays} days.`);
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    const res = await authFetch(`/api/platform/orgs/${activeOrg.id}/members`, {
      method: 'POST',
      body: JSON.stringify({ email: memberEmail, fullName: memberName, role: memberRole }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      notify('error', 'Could not add member', data.error || 'Check seat limit or role permissions.');
      return;
    }
    setMemberEmail('');
    setMemberName('');
    await refreshSession();
    notify('success', 'Member added', `${data.member.email} assigned ${ROLE_LABELS[data.member.role as PlatformRole]}.`);
  };

  const handleRoleChange = async (memberId: string, role: PlatformRole) => {
    if (!activeOrg) return;
    const res = await authFetch(`/api/platform/orgs/${activeOrg.id}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      notify('error', 'Role update denied', data.error || 'Permission denied.');
      return;
    }
    await refreshSession();
    notify('success', 'Member role updated');
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!activeOrg) return;
    const res = await authFetch(`/api/platform/orgs/${activeOrg.id}/members/${memberId}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      notify('error', 'Cannot remove member', data.error || 'Check permissions.');
      return;
    }
    await refreshSession();
    notify('success', 'Member removed');
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    const res = await authFetch(`/api/platform/orgs/${activeOrg.id}/teams`, {
      method: 'POST',
      body: JSON.stringify({ name: teamName, description: teamDesc }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      notify('error', 'Team creation failed', data.error || 'Permission denied.');
      return;
    }
    setTeamName('');
    setTeamDesc('');
    await refreshSession();
    notify('success', 'Team created');
  };

  const handleRegisterResource = async (title: string, type: typeof resType, sizeBytes = 0) => {
    if (!activeOrg) return;
    const res = await authFetch(`/api/platform/orgs/${activeOrg.id}/resources`, {
      method: 'POST',
      body: JSON.stringify({ title, type, sizeBytes }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      notify('error', 'Registration failed', data.error || 'Check plan limits.');
      return;
    }
    setResTitle('');
    await refreshSession();
    notify('success', 'Registered in organization', title);
  };

  const handleExportOrg = async () => {
    if (!activeOrg) return;
    const res = await authFetch(`/api/platform/orgs/${activeOrg.id}/export`);
    if (!res.ok) {
      notify('error', 'Export denied', 'Requires export permission.');
      return;
    }
    const payload = await res.json();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeOrg.slug}-export.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'Organization data exported');
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/platform/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword: currPw, newPassword: nextPw }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      notify('error', 'Password update failed', data.error || 'Verify current password.');
      return;
    }
    setCurrPw('');
    setNextPw('');
    notify('success', 'Password updated');
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-[#10243A] dark:text-white">
            Organizations &amp; Access
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Sign in to manage multi-tenant organizational workspaces, team permissions, and billing. Local datasets remain available without signing in.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-6 space-y-5">
          <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-[#22364C] pb-3">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`px-3 py-1.5 rounded text-xs font-medium ${
                authMode === 'login'
                  ? 'bg-[#10243A] text-white dark:bg-[#16A36A]'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('register')}
              className={`px-3 py-1.5 rounded text-xs font-medium ${
                authMode === 'register'
                  ? 'bg-[#10243A] text-white dark:bg-[#16A36A]'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              Create Account &amp; Workspace
            </button>
            {canClaimFirstAdmin && (
              <button
                type="button"
                onClick={() => setAuthMode('claim')}
                className={`px-3 py-1.5 rounded text-xs font-medium inline-flex items-center gap-1.5 ${
                  authMode === 'claim'
                    ? 'bg-[#16A36A] text-white'
                    : 'text-[#16A36A] hover:bg-emerald-50 dark:hover:bg-emerald-900/20'
                }`}
              >
                <Shield className="h-3.5 w-3.5" /> First-Run Admin Setup
              </button>
            )}
          </div>

          {authMode === 'claim' && (
            <div className="rounded border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/30 p-3 text-xs text-emerald-900 dark:text-emerald-200">
              No platform administrator is configured yet. Create the initial Super Admin account below. This one-time setup locks permanently once submitted (or whenever <code>SUPER_ADMIN_PASSWORD</code> is set in secrets).
            </div>
          )}

          {envAdminConfigured && authMode === 'login' && (
            <div className="rounded border border-slate-200 dark:border-[#2A4159] bg-slate-50 dark:bg-[#0B1520] p-3 text-xs text-slate-600 dark:text-slate-300">
              Super Admin credentials are managed via server environment secrets.
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {authMode !== 'login' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Password {authMode === 'claim' ? '(min 10 characters)' : authMode === 'register' ? '(min 8 characters)' : ''}
              </label>
              <input
                type="password"
                required
                minLength={authMode === 'claim' ? 10 : authMode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm"
              />
            </div>

            {authMode === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Workspace / Organization Name
                  </label>
                  <input
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="e.g., Lilongwe Policy Research Unit"
                    className="w-full rounded-md border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Organization Type
                  </label>
                  <select
                    value={orgType}
                    onChange={(e) => setOrgType(e.target.value as OrganizationType)}
                    className="w-full rounded-md border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm"
                  >
                    {Object.entries(ORG_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Billing Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full rounded-md border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm"
                  >
                    {supportedCurrencies.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-md bg-[#16A36A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#128A59] disabled:opacity-60"
            >
              {busy
                ? 'Processing...'
                : authMode === 'login'
                  ? 'Sign In'
                  : authMode === 'register'
                    ? 'Create Account & Workspace'
                    : 'Claim Super Admin Account'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#10243A] dark:text-white">
            Organizations &amp; Access
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Signed in as <span className="font-medium">{user.fullName}</span> ({user.email})
            {user.isPlatformAdmin && ' · Platform Super Admin'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateOrg((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#16A36A] px-3 py-2 text-xs font-medium text-white hover:bg-[#128A59]"
          >
            <Plus className="h-3.5 w-3.5" /> New Organization
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-[#2A4159] px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </div>

      {showCreateOrg && (
        <form
          onSubmit={handleCreateOrg}
          className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium mb-1">Organization Name</label>
            <input
              type="text"
              required
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Type</label>
            <select
              value={newOrgType}
              onChange={(e) => setNewOrgType(e.target.value as OrganizationType)}
              className="rounded-md border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-2 text-sm"
            >
              {Object.entries(ORG_TYPE_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="rounded-md bg-[#10243A] dark:bg-[#16A36A] px-4 py-2 text-sm font-medium text-white"
          >
            Create
          </button>
        </form>
      )}

      {/* Workspace Switcher */}
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-3 flex items-center gap-1.5">
          <Building2 className="h-3.5 w-3.5" /> Your Organizations ({organizations.length})
        </div>
        {organizations.length === 0 ? (
          <p className="text-sm text-slate-500">Create your first organization workspace to manage members and billing.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {organizations.map((o) => {
              const selected = activeOrg?.id === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    setActiveOrgId(o.id);
                    setRetentionDays(String(o.retentionDays));
                    setCountry(o.country);
                  }}
                  className={`text-left rounded-md border p-3.5 transition-colors ${
                    selected
                      ? 'border-[#16A36A] bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-[#22364C] hover:border-slate-300'
                  }`}
                >
                  <div className="font-display font-semibold text-sm text-[#10243A] dark:text-white truncate">
                    {o.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {ORG_TYPE_LABELS[o.type]} · Plan: <span className="font-mono uppercase">{o.planId}</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1.5 tabular-nums">
                    {o.members.length} members · {o.resources.length} resources · {o.status}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {activeOrg && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Members & RBAC */}
          <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-base flex items-center gap-2">
                <Users className="h-4 w-4 text-[#16A36A]" /> Members &amp; Roles (9-Role RBAC)
              </h2>
              <button
                type="button"
                onClick={handleExportOrg}
                className="inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-[#2A4159] px-2.5 py-1 text-xs hover:bg-slate-50 dark:hover:bg-white/5"
              >
                <Download className="h-3.5 w-3.5" /> Export JSON
              </button>
            </div>

            <form onSubmit={handleAddMember} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="email"
                required
                placeholder="member@org.org"
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                className="sm:col-span-4 rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="Full name"
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                className="sm:col-span-3 rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1.5 text-xs"
              />
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as PlatformRole)}
                className="sm:col-span-3 rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2 py-1.5 text-xs"
              >
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded bg-[#16A36A] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#128A59]"
              >
                <UserPlus className="h-3.5 w-3.5" /> Add
              </button>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#22364C] text-left text-slate-500">
                    <th className="py-2 pr-3">Member</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1C2D40]">
                  {activeOrg.members.map((m) => (
                    <tr key={m.userId}>
                      <td className="py-2 pr-3">
                        <div className="font-medium">{m.fullName}</div>
                        <div className="text-slate-500">{m.email}</div>
                      </td>
                      <td className="py-2 pr-3">
                        <select
                          value={m.role}
                          onChange={(e) => handleRoleChange(m.userId, e.target.value as PlatformRole)}
                          className="rounded border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2 py-1 text-xs"
                        >
                          {ASSIGNABLE_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(m.userId)}
                          className="text-red-600 hover:underline p-1"
                          aria-label={`Remove ${m.email}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Profile, Teams & Password */}
          <div className="lg:col-span-5 space-y-5">
            <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
              <h2 className="font-display font-semibold text-base">Workspace Policy</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Country</label>
                  <input
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Retention (days)</label>
                  <input
                    type="number"
                    min={30}
                    max={3650}
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1.5 font-mono"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={handleSaveOrgSettings}
                className="rounded bg-[#10243A] dark:bg-[#16A36A] px-3 py-1.5 text-xs font-medium text-white"
              >
                Save Policy
              </button>
            </section>

            <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
              <h2 className="font-display font-semibold text-base">Teams ({activeOrg.teams.length})</h2>
              <form onSubmit={handleCreateTeam} className="space-y-2">
                <input
                  required
                  placeholder="Team name (e.g., Field M&E)"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1.5 text-xs"
                />
                <input
                  placeholder="Description (optional)"
                  value={teamDesc}
                  onChange={(e) => setTeamDesc(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="rounded bg-[#16A36A] px-3 py-1.5 text-xs font-medium text-white"
                >
                  Create Team
                </button>
              </form>
              <div className="space-y-1.5 text-xs">
                {activeOrg.teams.map((t) => (
                  <div key={t.id} className="rounded border border-slate-200 dark:border-[#22364C] p-2">
                    <div className="font-medium">{t.name}</div>
                    {t.description && <div className="text-slate-500">{t.description}</div>}
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-3">
              <h2 className="font-display font-semibold text-base flex items-center gap-1.5">
                <KeyRound className="h-4 w-4 text-[#16A36A]" /> Update Password
              </h2>
              <form onSubmit={handlePasswordChange} className="space-y-2">
                <input
                  type="password"
                  required
                  placeholder="Current password"
                  value={currPw}
                  onChange={(e) => setCurrPw(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="New password (min 8 chars)"
                  value={nextPw}
                  onChange={(e) => setNextPw(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="rounded border border-slate-300 dark:border-[#2A4159] px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  Change Password
                </button>
              </form>
            </section>
          </div>

          {/* Resource Registry */}
          <section className="lg:col-span-12 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-semibold text-base flex items-center gap-2">
                <Database className="h-4 w-4 text-[#16A36A]" /> Organization Resource Registry
              </h2>
              {datasets.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    handleRegisterResource(
                      datasets[0].name,
                      'dataset',
                      datasets[0].fileSize || 0
                    )
                  }
                  className="rounded border border-[#16A36A] text-[#16A36A] px-2.5 py-1 text-xs font-medium hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                >
                  Register Active Local Dataset ({datasets[0].name})
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                placeholder="Resource title..."
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                className="flex-1 min-w-[200px] rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-3 py-1.5 text-xs"
              />
              <select
                value={resType}
                onChange={(e) => setResType(e.target.value as typeof resType)}
                className="rounded border border-slate-300 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 py-1.5 text-xs"
              >
                <option value="dataset">Dataset</option>
                <option value="project">Project</option>
                <option value="dashboard">Dashboard</option>
                <option value="report">Report</option>
                <option value="indicator">Indicator</option>
              </select>
              <button
                type="button"
                onClick={() => resTitle.trim() && handleRegisterResource(resTitle.trim(), resType)}
                className="rounded bg-[#16A36A] px-3 py-1.5 text-xs font-medium text-white"
              >
                Register Resource
              </button>
            </div>

            {activeOrg.resources.length === 0 ? (
              <p className="text-xs text-slate-500">No resources registered yet in this organization.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeOrg.resources.map((r) => (
                  <div
                    key={r.id}
                    className="rounded border border-slate-200 dark:border-[#22364C] p-3 text-xs space-y-1"
                  >
                    <div className="font-medium truncate">{r.title}</div>
                    <div className="text-slate-500 uppercase font-mono text-[10px]">
                      {r.type} · {(r.sizeBytes / 1024).toFixed(1)} KB
                    </div>
                    <div className="text-slate-400">Added by {r.createdBy}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

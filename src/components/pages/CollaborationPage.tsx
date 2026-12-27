import React, { useState } from 'react';
import { CheckCircle2, MessageSquare, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AccessRole, ReviewItem } from '../../types';
import { formatDateTime } from '../../utils/formatters';

const ROLE_LABELS: Record<AccessRole, string> = {
  org_admin: 'Org Admin',
  project_manager: 'Project Manager',
  data_analyst: 'Data Analyst',
  data_collector: 'Data Collector',
  report_reviewer: 'Report Reviewer',
  viewer: 'Viewer',
};

const ROLE_PERMISSIONS: Record<AccessRole, { import: boolean; clean: boolean; analyze: boolean; govern: boolean; export: boolean; admin: boolean }> = {
  org_admin: { import: true, clean: true, analyze: true, govern: true, export: true, admin: true },
  project_manager: { import: true, clean: true, analyze: true, govern: true, export: true, admin: false },
  data_analyst: { import: true, clean: true, analyze: true, govern: false, export: true, admin: false },
  data_collector: { import: true, clean: false, analyze: false, govern: false, export: false, admin: false },
  report_reviewer: { import: false, clean: false, analyze: true, govern: false, export: true, admin: false },
  viewer: { import: false, clean: false, analyze: false, govern: false, export: false, admin: false },
};

export const CollaborationPage: React.FC = () => {
  const {
    settings,
    updateSettings,
    projects,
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
    notify,
  } = useApp();

  const [tab, setTab] = useState<'teams' | 'rbac' | 'comments' | 'reviews'>('teams');
  const [orgName, setOrgName] = useState(settings.organizationName ?? 'OneFris Data Solutions');

  // Team form
  const [teamName, setTeamName] = useState('');
  const [teamDesc, setTeamDesc] = useState('');

  // Invite form
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<AccessRole>('data_analyst');
  const [invTeamId, setInvTeamId] = useState<string>('');

  // Comment form
  const [commentProjectId, setCommentProjectId] = useState(projects[0]?.id ?? '');
  const [commentAuthor, setCommentAuthor] = useState('Local Analyst');
  const [commentRole, setCommentRole] = useState<AccessRole>('data_analyst');
  const [commentText, setCommentText] = useState('');

  // Review form
  const [revTitle, setRevTitle] = useState('');
  const [revType, setRevType] = useState<ReviewItem['itemType']>('report');
  const [revReviewer, setRevReviewer] = useState('');
  const [revNotes, setRevNotes] = useState('');

  const handleSaveOrg = () => {
    updateSettings({ organizationName: orgName.trim() || 'OneFris Data Solutions' });
    notify('success', 'Organization updated', 'Workspace branding updated.');
  };

  const handleAddTeam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) return;
    createTeam(teamName.trim(), teamDesc.trim());
    setTeamName('');
    setTeamDesc('');
    notify('success', 'Team created', 'Added to local institutional directory.');
  };

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!invName.trim() || !invEmail.trim()) return;
    inviteMember(invName.trim(), invEmail.trim(), invRole, invTeamId || null);
    setInvName('');
    setInvEmail('');
    notify(
      'info',
      'Invitation recorded locally',
      'Stored as pending_invite. Automated email invites require an authenticated backend.'
    );
  };

  const handlePostComment = (e: React.FormEvent) => {
    e.preventDefault();
    const targetProject = commentProjectId || projects[0]?.id || 'workspace_general';
    if (!commentText.trim()) return;
    addProjectComment(targetProject, commentAuthor.trim() || 'Analyst', commentRole, commentText.trim());
    setCommentText('');
  };

  const handleCreateReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!revTitle.trim()) return;
    createReviewItem({
      title: revTitle.trim(),
      itemType: revType,
      projectId: projects[0]?.id ?? null,
      status: 'in_review',
      submittedBy: 'Local User',
      reviewer: revReviewer.trim() || 'Lead Reviewer',
      notes: revNotes.trim(),
    });
    setRevTitle('');
    setRevNotes('');
    notify('success', 'Review item submitted', 'Added to approval workflow queue.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#10243A] dark:text-white">
            Institutional Collaboration
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Local directory for teams, role definitions, project discussion threads, and report approval workflows.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
            aria-label="Organization name"
            className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#101E2E] px-3 text-sm"
          />
          <button
            type="button"
            onClick={handleSaveOrg}
            className="h-9 rounded-md bg-[#16A36A] px-3.5 text-sm font-medium text-white hover:bg-[#128A59]"
          >
            Save Org
          </button>
        </div>
      </div>

      {/* Honest Local Notice */}
      <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
        Directory records, invitations, comments, and approvals persist locally in this browser workspace. Multi-user SSO and real-time sync require a connected server auth backend.
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 dark:border-[#22364C] gap-1">
        {(
          [
            { id: 'teams', label: `Teams & Members (${members.length})` },
            { id: 'rbac', label: 'Role Permission Matrix' },
            { id: 'comments', label: `Project Comments (${comments.length})` },
            { id: 'reviews', label: `Approval Queue (${reviews.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'border-[#16A36A] text-[#10243A] dark:text-white'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#10243A] dark:hover:text-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Teams & Members */}
      {tab === 'teams' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handleAddTeam}
              className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3"
            >
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white flex items-center gap-2">
                <Users className="h-4 w-4 text-[#16A36A]" />
                Create Team
              </h2>
              <input
                type="text"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="e.g., National M&E Unit"
                className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
              />
              <input
                type="text"
                value={teamDesc}
                onChange={(e) => setTeamDesc(e.target.value)}
                placeholder="Focus or department description"
                className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
              />
              <button
                type="submit"
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#10243A] dark:bg-[#16A36A] px-3.5 text-sm font-medium text-white"
              >
                <Plus className="h-4 w-4" />
                Add Team
              </button>
            </form>

            <form
              onSubmit={handleInvite}
              className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3"
            >
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[#16A36A]" />
                Invite Member (Pending Local Record)
              </h2>
              <input
                type="text"
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                placeholder="Full name"
                className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
              />
              <input
                type="email"
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="name@institution.org"
                className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={invRole}
                  onChange={(e) => setInvRole(e.target.value as AccessRole)}
                  className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2 text-sm"
                >
                  {(Object.keys(ROLE_LABELS) as AccessRole[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <select
                  value={invTeamId}
                  onChange={(e) => setInvTeamId(e.target.value)}
                  className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2 text-sm"
                >
                  <option value="">No team</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 text-sm font-medium text-white hover:bg-[#128A59]"
              >
                Record Invitation
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
                Teams ({teams.length})
              </div>
              {teams.length === 0 ? (
                <div className="p-5 text-sm text-slate-500">No teams created yet.</div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#22364C]">
                  {teams.map((t) => (
                    <div key={t.id} className="px-4 py-3">
                      <div className="text-sm font-medium text-[#10243A] dark:text-white">{t.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {t.description || 'No description'} · Created {formatDateTime(t.createdAt)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
                Members ({members.length})
              </div>
              {members.length === 0 ? (
                <div className="p-5 text-sm text-slate-500">No members invited yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500">
                      <tr>
                        <th className="px-4 py-2 text-left font-medium">Member</th>
                        <th className="px-4 py-2 text-left font-medium">Role</th>
                        <th className="px-4 py-2 text-left font-medium">Status</th>
                        <th className="px-4 py-2 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#22364C]">
                      {members.map((m) => (
                        <tr key={m.id}>
                          <td className="px-4 py-2">
                            <div className="font-medium text-[#10243A] dark:text-white">{m.name}</div>
                            <div className="text-xs text-slate-500">{m.email}</div>
                          </td>
                          <td className="px-4 py-2">
                            <select
                              value={m.role}
                              onChange={(e) => updateMemberRole(m.id, e.target.value as AccessRole)}
                              className="h-8 rounded border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2 text-xs"
                            >
                              {(Object.keys(ROLE_LABELS) as AccessRole[]).map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_LABELS[r]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2 font-mono text-xs text-amber-600 dark:text-amber-400">
                            {m.status}
                          </td>
                          <td className="px-4 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeMember(m.id)}
                              aria-label="Remove member"
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* RBAC Matrix */}
      {tab === 'rbac' && (
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
            Institutional Role-Based Access Control (RBAC) Matrix
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-[#16273A] text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Role</th>
                  <th className="px-4 py-2.5 text-center font-medium">Import Data</th>
                  <th className="px-4 py-2.5 text-center font-medium">Clean / Transform</th>
                  <th className="px-4 py-2.5 text-center font-medium">Analyze / Model</th>
                  <th className="px-4 py-2.5 text-center font-medium">Govern Catalogue</th>
                  <th className="px-4 py-2.5 text-center font-medium">Export Reports</th>
                  <th className="px-4 py-2.5 text-center font-medium">Security Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#22364C]">
                {(Object.keys(ROLE_LABELS) as AccessRole[]).map((role) => {
                  const p = ROLE_PERMISSIONS[role];
                  const cell = (v: boolean) => (
                    <td className="px-4 py-2.5 text-center font-mono text-xs">
                      {v ? (
                        <span className="text-[#16A36A] font-semibold">Yes</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  );
                  return (
                    <tr key={role}>
                      <td className="px-4 py-2.5 font-medium text-[#10243A] dark:text-white">
                        {ROLE_LABELS[role]}
                      </td>
                      {cell(p.import)}
                      {cell(p.clean)}
                      {cell(p.analyze)}
                      {cell(p.govern)}
                      {cell(p.export)}
                      {cell(p.admin)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Comments */}
      {tab === 'comments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handlePostComment}
            className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3"
          >
            <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#16A36A]" />
              Add Comment
            </h2>
            <select
              value={commentProjectId}
              onChange={(e) => setCommentProjectId(e.target.value)}
              className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
            >
              <option value="workspace_general">General Workspace</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={commentAuthor}
                onChange={(e) => setCommentAuthor(e.target.value)}
                placeholder="Author name"
                className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
              />
              <select
                value={commentRole}
                onChange={(e) => setCommentRole(e.target.value as AccessRole)}
                className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2 text-xs"
              >
                {(Object.keys(ROLE_LABELS) as AccessRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={3}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Write analytical note or reviewer feedback..."
              className="w-full rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] p-2.5 text-sm"
            />
            <button
              type="submit"
              className="h-9 rounded-md bg-[#16A36A] px-4 text-sm font-medium text-white hover:bg-[#128A59]"
            >
              Post Note
            </button>
          </form>

          <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Discussion Feed
            </div>
            {comments.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">No comments posted yet.</div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#22364C]">
                {comments.map((c) => {
                  const proj = projects.find((p) => p.id === c.projectId);
                  return (
                    <div key={c.id} className="p-4 space-y-1">
                      <div className="text-xs text-slate-500">
                        <span className="font-medium text-[#10243A] dark:text-white">{c.author}</span> ·{' '}
                        {ROLE_LABELS[c.role]} · {proj?.name ?? 'General Workspace'} ·{' '}
                        {formatDateTime(c.createdAt)}
                      </div>
                      <p className="text-sm text-[#172B3A] dark:text-slate-200">{c.text}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Approval Workflow Queue */}
      {tab === 'reviews' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleCreateReview}
            className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3"
          >
            <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
              Submit Item for Review
            </h2>
            <input
              type="text"
              value={revTitle}
              onChange={(e) => setRevTitle(e.target.value)}
              placeholder="e.g., Q4 Household Survey Brief"
              className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={revType}
                onChange={(e) => setRevType(e.target.value as ReviewItem['itemType'])}
                className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2 text-sm"
              >
                <option value="dataset">Dataset</option>
                <option value="analysis">Analysis</option>
                <option value="report">Report</option>
                <option value="story">Story Deck</option>
              </select>
              <input
                type="text"
                value={revReviewer}
                onChange={(e) => setRevReviewer(e.target.value)}
                placeholder="Reviewer name"
                className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
              />
            </div>
            <textarea
              rows={2}
              value={revNotes}
              onChange={(e) => setRevNotes(e.target.value)}
              placeholder="Scope or verification checklist notes"
              className="w-full rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] p-2.5 text-sm"
            />
            <button
              type="submit"
              className="h-9 rounded-md bg-[#16A36A] px-4 text-sm font-medium text-white hover:bg-[#128A59]"
            >
              Submit for Approval
            </button>
          </form>

          <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] font-display text-sm font-semibold text-[#10243A] dark:text-white">
              Review & Approval Queue
            </div>
            {reviews.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">No items awaiting review.</div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#22364C]">
                {reviews.map((item) => (
                  <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-[#10243A] dark:text-white">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.itemType} · Reviewer: {item.reviewer} · Updated {formatDateTime(item.updatedAt)}
                      </div>
                      {item.notes && (
                        <div className="text-xs text-slate-600 dark:text-slate-400 mt-1">{item.notes}</div>
                      )}
                    </div>
                    <select
                      value={item.status}
                      onChange={(e) =>
                        updateReviewStatus(item.id, e.target.value as ReviewItem['status'])
                      }
                      className="h-8 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-xs font-medium shrink-0"
                    >
                      <option value="draft">Draft</option>
                      <option value="in_review">In Review</option>
                      <option value="approved">Approved</option>
                      <option value="changes_requested">Changes Requested</option>
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

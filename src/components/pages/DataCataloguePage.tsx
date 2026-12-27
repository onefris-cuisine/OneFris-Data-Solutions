import React, { useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  History,
  Lock,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AccessClassification, AccessRole, Dataset, DatasetGovernance } from '../../types';
import { formatDate, formatDateTime } from '../../utils/formatters';
import { EmptyState } from '../layout/EmptyState';

const DEFAULT_GOVERNANCE = (ds: Dataset): DatasetGovernance => ({
  description: ds.governance?.description ?? '',
  owner: ds.governance?.owner ?? '',
  source: ds.governance?.source ?? ds.fileName,
  collectionDate: ds.governance?.collectionDate ?? ds.importedAt.slice(0, 10),
  updateFrequency: ds.governance?.updateFrequency ?? 'ad_hoc',
  geographicCoverage: ds.governance?.geographicCoverage ?? '',
  accessClassification: ds.governance?.accessClassification ?? 'internal',
  department: ds.governance?.department ?? '',
  category: ds.governance?.category ?? 'General',
  archived: ds.governance?.archived ?? false,
  retentionDays: ds.governance?.retentionDays ?? 365,
  deletionProtected: ds.governance?.deletionProtected ?? false,
  allowedRoles: ds.governance?.allowedRoles ?? [
    'org_admin',
    'project_manager',
    'data_analyst',
  ],
});

const ROLE_LABELS: Record<AccessRole, string> = {
  org_admin: 'Organization Admin',
  project_manager: 'Project Manager',
  data_analyst: 'Data Analyst',
  data_collector: 'Data Collector',
  report_reviewer: 'Report Reviewer',
  viewer: 'Read-only Viewer',
};

function computeQualityRating(ds: Dataset): { score: number; label: string; missingPct: number } {
  const totalCells = Math.max(1, ds.rows.length * Math.max(1, ds.columns.length));
  const missingPct = (ds.missingTotal / totalCells) * 100;
  const dupPct = (ds.duplicateCount / Math.max(1, ds.rows.length)) * 100;
  const completeness = Math.max(0, 100 - missingPct * 1.5 - dupPct * 2);
  const documentedBonus =
    ds.columns.filter((c) => Boolean(c.description?.trim())).length / Math.max(1, ds.columns.length);
  const score = Math.min(100, Math.round(completeness * 0.9 + documentedBonus * 10));
  const label = score >= 90 ? 'High' : score >= 75 ? 'Good' : score >= 55 ? 'Moderate' : 'Needs Review';
  return { score, label, missingPct };
}

export const DataCataloguePage: React.FC = () => {
  const {
    datasets,
    projects,
    settings,
    updateDatasetGovernance,
    updateColumnDictionary,
    setActiveDatasetId,
    setActiveRoute,
    loadSampleData,
  } = useApp();

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<'all' | AccessClassification>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(datasets[0]?.id ?? null);
  const [subTab, setSubTab] = useState<'metadata' | 'dictionary' | 'lineage'>('metadata');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return datasets.filter((ds) => {
      const gov = DEFAULT_GOVERNANCE(ds);
      if (!showArchived && gov.archived) return false;
      if (classFilter !== 'all' && gov.accessClassification !== classFilter) return false;
      if (!q) return true;
      return (
        ds.name.toLowerCase().includes(q) ||
        gov.description.toLowerCase().includes(q) ||
        gov.owner.toLowerCase().includes(q) ||
        gov.department.toLowerCase().includes(q) ||
        gov.category.toLowerCase().includes(q) ||
        gov.geographicCoverage.toLowerCase().includes(q)
      );
    });
  }, [datasets, search, classFilter, showArchived]);

  const selectedDataset =
    datasets.find((d) => d.id === selectedId) ?? filtered[0] ?? datasets[0] ?? null;

  const [draft, setDraft] = useState<DatasetGovernance | null>(
    selectedDataset ? DEFAULT_GOVERNANCE(selectedDataset) : null
  );

  const selectDataset = (ds: Dataset) => {
    setSelectedId(ds.id);
    setDraft(DEFAULT_GOVERNANCE(ds));
  };

  if (datasets.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Data Governance &amp; Catalogue
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Centralized metadata profiles, variable dictionaries, data lineage, access classification, and quality ratings.
          </p>
        </div>
        <EmptyState
          icon={BookOpen}
          title="Catalogue is empty"
          description="Import an Excel or CSV file, or load the sample dataset to manage ownership, variable dictionaries, retention policies, and lineage."
          primaryAction={{ label: 'Upload Dataset', onClick: () => setActiveRoute('import') }}
          secondaryAction={{ label: 'Load Sample Dataset', onClick: loadSampleData }}
        />
      </div>
    );
  }

  const currentGov = draft && selectedDataset ? draft : selectedDataset ? DEFAULT_GOVERNANCE(selectedDataset) : null;
  const quality = selectedDataset ? computeQualityRating(selectedDataset) : null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
          Data Governance &amp; Catalogue
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Searchable dataset registry with ownership, variable dictionaries, lineage tracking, archival, retention policies, and real completeness quality scores.
        </p>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, owner, department, geography..."
            className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] pl-8 pr-3 text-sm focus:border-[#16A36A] focus:outline-none"
          />
        </div>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value as typeof classFilter)}
          aria-label="Filter by classification"
          className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-xs"
        >
          <option value="all">All classifications</option>
          <option value="public">Public</option>
          <option value="internal">Internal</option>
          <option value="confidential">Confidential</option>
          <option value="restricted">Restricted</option>
        </select>
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="accent-[#16A36A]"
          />
          Show archived
        </label>
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Catalogue List */}
        <div className="xl:col-span-4 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-6 text-center text-xs text-slate-500">
              No datasets match your catalogue filter.
            </div>
          ) : (
            filtered.map((ds) => {
              const gov = DEFAULT_GOVERNANCE(ds);
              const q = computeQualityRating(ds);
              const proj = projects.find((p) => p.id === ds.projectId);
              const active = selectedDataset?.id === ds.id;
              return (
                <button
                  key={ds.id}
                  type="button"
                  onClick={() => selectDataset(ds)}
                  className={`w-full rounded-lg border p-4 text-left transition-colors ${
                    active
                      ? 'border-[#16A36A] bg-white dark:bg-[#101E2E] ring-1 ring-[#16A36A]/30'
                      : 'border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] hover:border-slate-300 dark:hover:border-[#2F4863]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-[#10243A] dark:text-white truncate">
                      {ds.name}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[#16A36A] tabular-nums shrink-0">
                      {q.score}%
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="capitalize">{gov.accessClassification}</span>
                    <span aria-hidden="true">·</span>
                    <span>{gov.category}</span>
                    {proj && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[140px]">{proj.name}</span>
                      </>
                    )}
                    {gov.archived && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-600 dark:text-amber-400">Archived</span>
                      </>
                    )}
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-400 tabular-nums">
                    {ds.rows.length.toLocaleString()} rows · {ds.columns.length} vars ·{' '}
                    {gov.owner ? `Owner: ${gov.owner}` : 'Owner unassigned'}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Selected Dataset Profile */}
        {selectedDataset && currentGov && quality && (
          <div className="xl:col-span-8 space-y-4">
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-[#1C2F43] pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#10243A] dark:text-white">
                    {selectedDataset.name}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>Quality: {quality.label} ({quality.score}/100)</span>
                    <span aria-hidden="true">·</span>
                    <span>{quality.missingPct.toFixed(1)}% missing</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedDataset.duplicateCount} duplicates</span>
                    <span aria-hidden="true">·</span>
                    <span>Imported {formatDate(selectedDataset.importedAt, settings.dateFormat)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveDatasetId(selectedDataset.id);
                    setActiveRoute('workspace');
                  }}
                  className="rounded-md border border-slate-200 dark:border-[#2A4159] px-3 py-1.5 text-xs font-medium text-[#10243A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  Open Workspace
                </button>
              </div>

              {/* Sub-navigation */}
              <div className="mt-4 flex items-center gap-1 rounded-md bg-[#F4F6F8] dark:bg-[#0B1520] p-1 w-fit">
                {[
                  { id: 'metadata', label: 'Metadata & Governance' },
                  { id: 'dictionary', label: 'Variable Dictionary' },
                  { id: 'lineage', label: 'Lineage & Versions' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSubTab(t.id as typeof subTab)}
                    className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      subTab === t.id
                        ? 'bg-white dark:bg-[#16273A] text-[#10243A] dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {subTab === 'metadata' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateDatasetGovernance(selectedDataset.id, currentGov);
                  }}
                  className="mt-5 space-y-4"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Description
                    </label>
                    <textarea
                      rows={2}
                      value={currentGov.description}
                      onChange={(e) => setDraft({ ...currentGov, description: e.target.value })}
                      placeholder="Purpose, methodology, and intended analytical use..."
                      className="w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 py-2 text-sm resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Data owner
                      </label>
                      <input
                        type="text"
                        value={currentGov.owner}
                        onChange={(e) => setDraft({ ...currentGov, owner: e.target.value })}
                        placeholder="Name or unit"
                        className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Responsible department
                      </label>
                      <input
                        type="text"
                        value={currentGov.department}
                        onChange={(e) => setDraft({ ...currentGov, department: e.target.value })}
                        placeholder="e.g. M&E Unit"
                        className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Category
                      </label>
                      <input
                        type="text"
                        value={currentGov.category}
                        onChange={(e) => setDraft({ ...currentGov, category: e.target.value })}
                        placeholder="e.g. Survey, Finance, Health"
                        className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Data source
                      </label>
                      <input
                        type="text"
                        value={currentGov.source}
                        onChange={(e) => setDraft({ ...currentGov, source: e.target.value })}
                        className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Collection date
                      </label>
                      <input
                        type="date"
                        value={currentGov.collectionDate}
                        onChange={(e) => setDraft({ ...currentGov, collectionDate: e.target.value })}
                        className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Geographic coverage
                      </label>
                      <input
                        type="text"
                        value={currentGov.geographicCoverage}
                        onChange={(e) =>
                          setDraft({ ...currentGov, geographicCoverage: e.target.value })
                        }
                        placeholder="e.g. Malawi — 4 Districts"
                        className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Update frequency
                      </label>
                      <select
                        value={currentGov.updateFrequency}
                        onChange={(e) =>
                          setDraft({
                            ...currentGov,
                            updateFrequency: e.target.value as DatasetGovernance['updateFrequency'],
                          })
                        }
                        className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2 text-xs"
                      >
                        <option value="ad_hoc">Ad hoc</option>
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                        <option value="quarterly">Quarterly</option>
                        <option value="annually">Annually</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Access classification
                      </label>
                      <select
                        value={currentGov.accessClassification}
                        onChange={(e) =>
                          setDraft({
                            ...currentGov,
                            accessClassification: e.target.value as AccessClassification,
                          })
                        }
                        className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2 text-xs"
                      >
                        <option value="public">Public</option>
                        <option value="internal">Internal</option>
                        <option value="confidential">Confidential</option>
                        <option value="restricted">Restricted</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Retention policy (days)
                      </label>
                      <input
                        type="number"
                        min={30}
                        value={currentGov.retentionDays}
                        onChange={(e) =>
                          setDraft({ ...currentGov, retentionDays: Number(e.target.value) || 365 })
                        }
                        className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 font-mono text-xs"
                      />
                    </div>
                  </div>

                  {/* Role Access Matrix */}
                  <div className="border-t border-slate-100 dark:border-[#1C2F43] pt-3.5">
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                      Authorized roles
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(Object.keys(ROLE_LABELS) as AccessRole[]).map((role) => {
                        const checked = currentGov.allowedRoles.includes(role);
                        return (
                          <label
                            key={role}
                            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs cursor-pointer ${
                              checked
                                ? 'border-[#16A36A] bg-[#16A36A]/10 text-[#10243A] dark:text-[#6EE7B7]'
                                : 'border-slate-200 dark:border-[#2A4159] text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setDraft({
                                  ...currentGov,
                                  allowedRoles: checked
                                    ? currentGov.allowedRoles.filter((r) => r !== role)
                                    : [...currentGov.allowedRoles, role],
                                })
                              }
                              className="accent-[#16A36A]"
                            />
                            {ROLE_LABELS[role]}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Protection & Archival */}
                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 dark:border-[#1C2F43] pt-4">
                    <div className="flex flex-wrap items-center gap-5 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={currentGov.deletionProtected}
                          onChange={(e) =>
                            setDraft({ ...currentGov, deletionProtected: e.target.checked })
                          }
                          className="accent-[#16A36A]"
                        />
                        <Lock className="h-3.5 w-3.5 text-slate-400" />
                        Deletion protected
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={currentGov.archived}
                          onChange={(e) =>
                            setDraft({ ...currentGov, archived: e.target.checked })
                          }
                          className="accent-[#16A36A]"
                        />
                        <Archive className="h-3.5 w-3.5 text-slate-400" />
                        Archive dataset
                      </label>
                    </div>
                    <button
                      type="submit"
                      className="flex items-center gap-1.5 rounded-md bg-[#16A36A] px-4 py-2 text-xs font-medium text-white hover:bg-[#128A59]"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Save Governance Profile
                    </button>
                  </div>
                </form>
              )}

              {subTab === 'dictionary' && (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-[#22364C] text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="pb-2 pr-3 font-medium">Variable</th>
                        <th className="pb-2 pr-3 font-medium">Type</th>
                        <th className="pb-2 pr-3 font-medium">Unit</th>
                        <th className="pb-2 font-medium">Definition / Coding Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                      {selectedDataset.columns.map((col) => (
                        <tr key={col.name}>
                          <td className="py-2.5 pr-3 font-medium text-[#10243A] dark:text-slate-100 whitespace-nowrap">
                            {col.name}
                            {col.isCalculated && (
                              <span className="ml-1.5 font-mono text-[10px] text-[#16A36A]">
                                calc
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-slate-500">{col.type}</td>
                          <td className="py-2.5 pr-3">
                            <input
                              type="text"
                              defaultValue={col.unit ?? ''}
                              placeholder="e.g. MWK"
                              onBlur={(e) =>
                                updateColumnDictionary(
                                  selectedDataset.id,
                                  col.name,
                                  col.description ?? '',
                                  e.target.value
                                )
                              }
                              className="h-7 w-24 rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2 text-xs"
                            />
                          </td>
                          <td className="py-2.5">
                            <input
                              type="text"
                              defaultValue={col.description ?? ''}
                              placeholder="Describe meaning, valid codes, or formula..."
                              onBlur={(e) =>
                                updateColumnDictionary(
                                  selectedDataset.id,
                                  col.name,
                                  e.target.value,
                                  col.unit ?? ''
                                )
                              }
                              className="h-7 w-full min-w-[220px] rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2 text-xs"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] text-slate-400">
                    Edits save automatically when you leave an input field.
                  </p>
                </div>
              )}

              {subTab === 'lineage' && (
                <div className="mt-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <History className="h-4 w-4 text-[#16A36A]" />
                    <span>
                      Source file <span className="font-mono">{selectedDataset.fileName}</span> ({selectedDataset.originalRows.length.toLocaleString()} original rows → {selectedDataset.rows.length.toLocaleString()} active rows)
                    </span>
                  </div>

                  {selectedDataset.cleaningLog.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      Version 1.0 (Original): No transformations applied yet.
                    </p>
                  ) : (
                    <ol className="space-y-2 border-t border-slate-100 dark:border-[#1C2F43] pt-3">
                      {selectedDataset.cleaningLog.map((op, i) => (
                        <li
                          key={op.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 dark:border-[#1C2F43] bg-[#F4F6F8]/60 dark:bg-[#0B1520] px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-mono text-[#16A36A] mr-2">
                              v{selectedDataset.cleaningLog.length - i + 1}.0
                            </span>
                            <span className="font-semibold text-[#10243A] dark:text-slate-100">
                              {op.action}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400 ml-2">
                              {op.details}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {op.affectedRecords} affected · {formatDateTime(op.timestamp)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

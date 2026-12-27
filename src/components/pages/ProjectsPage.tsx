import React, { useState } from 'react';
import {
  FolderKanban,
  Pencil,
  Plus,
  Table2,
  Trash2,
  PieChart,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatDate, formatDateTime } from '../../utils/formatters';
import { EmptyState } from '../layout/EmptyState';

export const ProjectsPage: React.FC = () => {
  const {
    projects,
    datasets,
    visualizations,
    activities,
    settings,
    createProject,
    updateProject,
    deleteProject,
    setActiveDatasetId,
    setActiveRoute,
    setEditingVisualizationId,
    assignDatasetProject,
  } = useApp();

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    projects[0]?.id ?? null
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const selectedProject =
    projects.find((p) => p.id === selectedProjectId) ?? projects[0] ?? null;

  const openCreateModal = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (id: string, currentName: string, currentDesc: string) => {
    setEditingId(id);
    setName(currentName);
    setDescription(currentDesc);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Please provide a project name.');
      return;
    }
    if (editingId) {
      updateProject(editingId, name, description);
    } else {
      const created = createProject(name, description);
      setSelectedProjectId(created.id);
    }
    setModalOpen(false);
  };

  const projectDatasets = selectedProject
    ? datasets.filter((d) => d.projectId === selectedProject.id)
    : [];
  const unassignedDatasets = datasets.filter((d) => !d.projectId);
  const projectVisualizations = selectedProject
    ? visualizations.filter((v) => v.projectId === selectedProject.id)
    : [];
  const projectActivities = selectedProject
    ? activities.filter((a) => a.projectId === selectedProject.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            My Projects
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Organize datasets, saved visualizations, and analytical activity into structured research projects.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="flex items-center gap-2 self-start sm:self-auto rounded-md bg-[#16A36A] px-4 py-2 text-sm font-medium text-white hover:bg-[#128A59] transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          New Project
        </button>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description="Create a project to group related Excel or CSV datasets, saved charts, and monitoring evaluations in one place."
          primaryAction={{ label: 'Create Project', onClick: openCreateModal }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Project List */}
          <div className="space-y-2.5">
            {projects.map((proj) => {
              const dsCount = datasets.filter((d) => d.projectId === proj.id).length;
              const vizCount = visualizations.filter((v) => v.projectId === proj.id).length;
              const isSelected = selectedProject?.id === proj.id;
              return (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => setSelectedProjectId(proj.id)}
                  className={`w-full rounded-lg border p-4 text-left transition-colors ${
                    isSelected
                      ? 'border-[#16A36A] bg-white dark:bg-[#101E2E] ring-1 ring-[#16A36A]/30'
                      : 'border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] hover:border-slate-300 dark:hover:border-[#2F4863]'
                  }`}
                >
                  <div className="font-display text-sm font-semibold text-[#10243A] dark:text-white truncate">
                    {proj.name}
                  </div>
                  {proj.description && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {proj.description}
                    </p>
                  )}
                  <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{dsCount} datasets</span>
                    <span aria-hidden="true">·</span>
                    <span>{vizCount} charts</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDate(proj.updatedAt, settings.dateFormat)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Project Details */}
          {selectedProject && (
            <div className="lg:col-span-2 space-y-5">
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-bold text-[#10243A] dark:text-white">
                      {selectedProject.name}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      {selectedProject.description || 'No description provided.'}
                    </p>
                    <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Created {formatDate(selectedProject.createdAt, settings.dateFormat)} · Last
                      updated {formatDate(selectedProject.updatedAt, settings.dateFormat)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        openEditModal(
                          selectedProject.id,
                          selectedProject.name,
                          selectedProject.description
                        )
                      }
                      className="flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] px-3 py-1.5 text-xs font-medium text-[#172B3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedProject.id)}
                      className="flex items-center gap-1.5 rounded-md border border-rose-200 dark:border-rose-900/60 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                {/* Inline delete confirmation */}
                {confirmDeleteId === selectedProject.id && (
                  <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-3 text-xs">
                    <span className="text-rose-800 dark:text-rose-300">
                      Delete this project? Assigned datasets and charts will remain in your workspace as unassigned.
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteProject(selectedProject.id);
                          setConfirmDeleteId(null);
                          setSelectedProjectId(null);
                        }}
                        className="rounded bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-700"
                      >
                        Confirm Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Project Datasets */}
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white flex items-center gap-2">
                    <Table2 className="h-4 w-4 text-[#16A36A]" />
                    Datasets ({projectDatasets.length})
                  </h3>
                  {unassignedDatasets.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          assignDatasetProject(e.target.value, selectedProject.id);
                          e.target.value = '';
                        }
                      }}
                      aria-label="Assign existing dataset to project"
                      className="rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 py-1.5 text-xs text-[#172B3A] dark:text-slate-100"
                    >
                      <option value="">Assign existing dataset...</option>
                      {unassignedDatasets.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {projectDatasets.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No datasets assigned to this project yet. Import a dataset or assign one above.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                    {projectDatasets.map((ds) => (
                      <li
                        key={ds.id}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveDatasetId(ds.id);
                              setActiveRoute('workspace');
                            }}
                            className="text-sm font-medium text-[#10243A] dark:text-slate-100 hover:text-[#16A36A] truncate block"
                          >
                            {ds.name}
                          </button>
                          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {ds.rows.length.toLocaleString()} rows · {ds.columns.length} variables ·{' '}
                            {ds.isModified ? 'Modified' : 'Original'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => assignDatasetProject(ds.id, null)}
                          className="text-xs text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Project Visualizations */}
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
                <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white flex items-center gap-2 mb-4">
                  <PieChart className="h-4 w-4 text-[#16A36A]" />
                  Saved charts ({projectVisualizations.length})
                </h3>
                {projectVisualizations.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No visualizations saved under this project yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                    {projectVisualizations.map((viz) => (
                      <li
                        key={viz.id}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#10243A] dark:text-slate-100 truncate">
                            {viz.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {viz.chartType.toUpperCase()} · {viz.xAxis}
                            {viz.yAxis ? ` vs ${viz.yAxis}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDatasetId(viz.datasetId);
                            setEditingVisualizationId(viz.id);
                            setActiveRoute('visualizations');
                          }}
                          className="text-xs font-medium text-[#16A36A] hover:underline whitespace-nowrap"
                        >
                          Open
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Project Activity */}
              <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-5">
                <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-3">
                  Project activity
                </h3>
                {projectActivities.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No recorded activity for this project yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                    {projectActivities.slice(0, 8).map((act) => (
                      <li key={act.id} className="py-2 text-xs flex justify-between gap-3">
                        <span className="text-[#172B3A] dark:text-slate-200 truncate">
                          {act.title}
                        </span>
                        <span className="text-slate-400 whitespace-nowrap tabular-nums">
                          {formatDateTime(act.timestamp)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10243A]/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-modal-title"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2
                id="project-modal-title"
                className="font-display text-lg font-semibold text-[#10243A] dark:text-white"
              >
                {editingId ? 'Edit Project' : 'Create New Project'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close dialog"
                className="rounded p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="project-name-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Project name
                </label>
                <input
                  id="project-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setFormError('');
                  }}
                  placeholder="e.g. National Household Survey 2026"
                  className="w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 py-2 text-sm text-[#172B3A] dark:text-slate-100 focus:border-[#16A36A] focus:outline-none"
                  autoFocus
                />
                {formError && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{formError}</p>}
              </div>

              <div>
                <label
                  htmlFor="project-desc-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Description (optional)
                </label>
                <textarea
                  id="project-desc-input"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Scope, research objective, or monitoring indicators..."
                  className="w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 py-2 text-sm text-[#172B3A] dark:text-slate-100 focus:border-[#16A36A] focus:outline-none resize-none"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-slate-200 dark:border-[#2A4159] px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#16A36A] px-4 py-2 text-sm font-medium text-white hover:bg-[#128A59]"
                >
                  {editingId ? 'Save Changes' : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

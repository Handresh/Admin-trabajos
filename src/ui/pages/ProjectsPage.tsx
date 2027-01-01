import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  Eye,
  FileText,
  FolderKanban,
  MapPin,
  MessageSquare,
  Pencil,
  Plus,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import { getClientDisplayName } from '@/domain/clientHelpers';
import { formatCLP, formatDateCL, formatDateTimeCL, getTodayISO } from '@/domain/currency';
import {
  canCreateDirectProject,
  canDeleteProject,
  canEditProjectDetails,
  canUpdateProjectWork,
  canViewProjectBudget,
} from '@/domain/permissions';
import { calculateProjectSupplies } from '@/domain/projectSupplies';
import type { Project, ProjectInput, ProjectPriority, ProjectStatus } from '@/domain/types';
import {
  PROJECT_PRIORITY_META,
  PROJECT_STATUS_META,
  PROJECT_STATUS_ORDER,
  QUOTE_STATUS_META,
} from '@/domain/workflows';
import { useApp } from '@/state/AppContext';
import { CurrencyInput } from '@/ui/components/CurrencyInput';
import { DocumentAttachmentsSection } from '@/ui/components/DocumentAttachmentsSection';
import { EmptyState } from '@/ui/components/EmptyState';
import { MacSelect } from '@/ui/components/MacSelect';
import { Modal } from '@/ui/components/Modal';
import { ProjectEconomyPanel } from '@/ui/components/ProjectEconomyPanel';
import { ProjectSuppliesPanel } from '@/ui/components/ProjectSuppliesPanel';
import { QuotePreviewModal } from '@/ui/components/QuotePreviewModal';
import { SegmentedControl } from '@/ui/components/SegmentedControl';
import { StatusBadge } from '@/ui/components/StatusBadge';

type ViewMode = 'board' | 'list';
type ProjectDetailTab = 'progress' | 'economy' | 'supplies';

export const ProjectsPage: React.FC = () => {
  const {
    currentUser,
    workspace,
    createDirectProject,
    updateProjectDetails,
    updateProjectStatus,
    toggleProjectTask,
    addProjectTask,
    deleteProjectTask,
    addProjectNote,
    updateProjectEconomy,
    addProjectExpense,
    deleteProjectExpense,
    deleteProjectAdvance,
    deleteProject,
    notify,
  } = useApp();

  const [viewMode, setViewMode] = useState<ViewMode>('board');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<ProjectDetailTab>('progress');
  const [previewQuoteId, setPreviewQuoteId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newNoteText, setNewNoteText] = useState('');
  const [saving, setSaving] = useState(false);

  const [createForm, setCreateForm] = useState<ProjectInput>({
    clientId: '',
    title: '',
    description: '',
    address: '',
    status: 'pendiente',
    priority: 'media',
    startDate: getTodayISO(),
    dueDate: '',
    budgetAmount: null,
    assignedUserIds: [],
    tasks: [],
  });

  const [editForm, setEditForm] = useState<ProjectInput>({
    clientId: '',
    title: '',
    description: '',
    address: '',
    status: 'pendiente',
    priority: 'media',
    startDate: null,
    dueDate: null,
    budgetAmount: null,
    assignedUserIds: [],
    tasks: [],
  });

  const selectedProject: Project | null = useMemo(() => {
    if (!workspace || !selectedProjectId) return null;
    return workspace.projects.find((p) => p.id === selectedProjectId) ?? null;
  }, [selectedProjectId, workspace]);

  const projectSupplies = useMemo(() => {
    if (!workspace || !selectedProject) return null;
    return calculateProjectSupplies({
      project: selectedProject,
      quotes: workspace.quotes,
      apus: workspace.apus,
      materials: workspace.materials,
      equipmentItems: workspace.equipmentItems ?? [],
    });
  }, [selectedProject, workspace]);

  if (!currentUser || !workspace) return null;

  const canSeeBudget = canViewProjectBudget(currentUser);
  const canEditMeta = canEditProjectDetails(currentUser);
  const clientById = new Map(workspace.clients.map((c) => [c.id, c]));
  const profileById = new Map(workspace.profiles.map((p) => [p.id, p]));
  const quoteById = new Map(workspace.quotes.map((q) => [q.id, q]));
  const linkedQuote = selectedProject?.quoteId
    ? quoteById.get(selectedProject.quoteId) ?? null
    : null;
  const projectAttachments = selectedProject?.attachments ?? [];
  const previewQuote =
    canSeeBudget && previewQuoteId ? quoteById.get(previewQuoteId) ?? null : null;

  const openCreateModal = () => {
    setCreateForm({
      clientId: workspace.clients[0]?.id ?? '',
      title: '',
      description: '',
      address: '',
      status: 'pendiente',
      priority: 'media',
      startDate: getTodayISO(),
      dueDate: getTodayISO(14),
      budgetAmount: null,
      assignedUserIds: [],
      tasks: [],
    });
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createDirectProject(createForm);
      setCreateOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (project: Project) => {
    setEditForm({
      clientId: project.clientId,
      title: project.title,
      description: project.description,
      address: project.address,
      status: project.status,
      priority: project.priority,
      startDate: project.startDate,
      dueDate: project.dueDate,
      budgetAmount: project.budgetAmount,
      assignedUserIds: [...project.assignedUserIds],
      tasks: [],
    });
    setEditOpen(true);
  };

  const toggleEditAssignee = (userId: string) => {
    setEditForm((prev) => ({
      ...prev,
      assignedUserIds: prev.assignedUserIds.includes(userId)
        ? prev.assignedUserIds.filter((id) => id !== userId)
        : [...prev.assignedUserIds, userId],
    }));
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject) return;
    setSaving(true);
    try {
      await updateProjectDetails(selectedProject.id, {
        clientId: editForm.clientId,
        title: editForm.title,
        description: editForm.description,
        address: editForm.address,
        priority: editForm.priority,
        startDate: editForm.startDate,
        dueDate: editForm.dueDate,
        budgetAmount: editForm.budgetAmount,
        assignedUserIds: editForm.assignedUserIds,
      });
      setEditOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleProjectAssignee = async (project: Project, userId: string) => {
    const next = project.assignedUserIds.includes(userId)
      ? project.assignedUserIds.filter((id) => id !== userId)
      : [...project.assignedUserIds, userId];
    await updateProjectDetails(project.id, { assignedUserIds: next });
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !newTaskTitle.trim()) return;
    await addProjectTask(selectedProject.id, newTaskTitle);
    setNewTaskTitle('');
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !newNoteText.trim()) return;
    await addProjectNote(selectedProject.id, newNoteText);
    setNewNoteText('');
  };

  const toggleCreateAssignee = (userId: string) => {
    setCreateForm((prev) => ({
      ...prev,
      assignedUserIds: prev.assignedUserIds.includes(userId)
        ? prev.assignedUserIds.filter((id) => id !== userId)
        : [...prev.assignedUserIds, userId],
    }));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          value={viewMode}
          onChange={setViewMode}
          options={[
            { value: 'board', label: 'Tablero Kanban' },
            { value: 'list', label: 'Lista', count: workspace.projects.length },
          ]}
        />

        {canCreateDirectProject(currentUser) && (
          <button type="button" onClick={openCreateModal} className="mac-btn-primary">
            <Plus className="h-4 w-4" />
            <span>Nuevo Proyecto</span>
          </button>
        )}
      </div>

      {workspace.projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-6 w-6" />}
          title="No hay proyectos visibles"
          description={
            canCreateDirectProject(currentUser)
              ? 'Crea un proyecto directo o convierte un presupuesto aprobado con 1 clic.'
              : 'Cuando el Administrador te asigne a un proyecto aparecerá aquí automáticamente.'
          }
          action={
            canCreateDirectProject(currentUser) ? (
              <button type="button" onClick={openCreateModal} className="mac-btn-primary">
                <Plus className="h-4 w-4" />
                <span>Crear Proyecto</span>
              </button>
            ) : undefined
          }
        />
      ) : viewMode === 'board' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          {PROJECT_STATUS_ORDER.map((statusKey) => {
            const meta = PROJECT_STATUS_META[statusKey];
            const columnProjects = workspace.projects.filter((p) => p.status === statusKey);

            return (
              <div
                key={statusKey}
                className="flex flex-col rounded-2xl border border-black/[0.06] bg-black/[0.025] p-3"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <StatusBadge label={meta.label} tone={meta.tone} />
                  <span className="text-xs font-semibold text-[#6E6E73]">
                    {columnProjects.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {columnProjects.map((project) => {
                    const client = clientById.get(project.clientId);
                    const prio = PROJECT_PRIORITY_META[project.priority];
                    return (
                      <div
                        key={project.id}
                        onClick={() => {
                          setDetailTab('progress');
                          setSelectedProjectId(project.id);
                        }}
                        className="mac-surface cursor-pointer p-3.5 transition hover:border-[#007AFF]/50 hover:shadow-md"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#007AFF]">
                            {project.projectNumber}
                          </span>
                          <StatusBadge label={prio.label} tone={prio.tone} />
                        </div>

                        <h4 className="mt-1.5 text-sm font-semibold leading-snug text-[#1D1D1F]">
                          {project.title}
                        </h4>
                        <p className="mt-0.5 truncate text-[11px] text-[#6E6E73]">
                          {getClientDisplayName(client)}
                        </p>

                        <div className="mt-3 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.07]">
                            <div
                              className="h-full rounded-full bg-[#007AFF]"
                              style={{ width: `${project.progress}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-semibold text-[#48484A]">
                            {project.progress}%
                          </span>
                        </div>

                        <div className="mt-3 flex items-center justify-between text-[11px] text-[#6E6E73]">
                          <span>{project.assignedUserIds.length} asignado(s)</span>
                          <span>{formatDateCL(project.dueDate)}</span>
                        </div>
                      </div>
                    );
                  })}
                  {columnProjects.length === 0 && (
                    <p className="py-6 text-center text-[11px] text-[#8E8E93]">Sin trabajos</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mac-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-black/[0.07] bg-[#FAFAFC] text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                  <th className="px-4 py-3">Folio</th>
                  <th className="px-4 py-3">Proyecto / Cliente</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Prioridad</th>
                  <th className="px-4 py-3">Avance</th>
                  <th className="px-4 py-3">Entrega</th>
                  {canSeeBudget && <th className="px-4 py-3 text-right">Presupuesto</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {workspace.projects.map((project) => {
                  const client = clientById.get(project.clientId);
                  const statusMeta = PROJECT_STATUS_META[project.status];
                  const prioMeta = PROJECT_PRIORITY_META[project.priority];
                  return (
                    <tr
                      key={project.id}
                      onClick={() => {
                        setDetailTab('progress');
                        setSelectedProjectId(project.id);
                      }}
                      className="cursor-pointer transition hover:bg-[#007AFF]/[0.03]"
                    >
                      <td className="px-4 py-3.5 font-semibold text-[#007AFF]">
                        {project.projectNumber}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[#1D1D1F]">{project.title}</p>
                        <p className="text-[11px] text-[#6E6E73]">
                          {getClientDisplayName(client)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge label={prioMeta.label} tone={prioMeta.tone} />
                      </td>
                      <td className="px-4 py-3.5 font-medium text-[#1D1D1F]">
                        {project.progress}%
                      </td>
                      <td className="px-4 py-3.5 text-[#48484A]">
                        {formatDateCL(project.dueDate)}
                      </td>
                      {canSeeBudget && (
                        <td className="px-4 py-3.5 text-right font-semibold text-[#1D1D1F]">
                          {project.budgetAmount !== null ? formatCLP(project.budgetAmount) : '—'}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Detalle de Proyecto en Tiempo Real */}
      <Modal
        open={Boolean(selectedProject)}
        onClose={() => setSelectedProjectId(null)}
        title={selectedProject ? `${selectedProject.projectNumber} — ${selectedProject.title}` : ''}
        subtitle={
          selectedProject
            ? `Cliente: ${getClientDisplayName(clientById.get(selectedProject.clientId))}`
            : undefined
        }
        maxWidthClass="max-w-4xl"
      >
        {selectedProject && (
          <div className="space-y-5">
            {canSeeBudget && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SegmentedControl
                  value={detailTab}
                  onChange={setDetailTab}
                  options={[
                    { value: 'progress', label: 'Avance de obra' },
                    {
                      value: 'economy',
                      label: 'Economía del proyecto',
                      count: selectedProject.expenses.length,
                    },
                    {
                      value: 'supplies',
                      label: 'Insumos',
                      count: projectSupplies?.items.length ?? 0,
                    },
                  ]}
                />
              </div>
            )}

            {canSeeBudget && detailTab === 'economy' ? (
              <ProjectEconomyPanel
                project={selectedProject}
                linkedQuote={linkedQuote}
                apus={workspace.apus}
                financeTransactions={workspace.financeTransactions}
                canEdit={canEditMeta}
                onUpdateEconomy={updateProjectEconomy}
                onAddExpense={addProjectExpense}
                onDeleteExpense={deleteProjectExpense}
                onDeleteAdvance={deleteProjectAdvance}
              />
            ) : canSeeBudget && detailTab === 'supplies' && projectSupplies ? (
              <ProjectSuppliesPanel
                project={selectedProject}
                result={projectSupplies}
                client={clientById.get(selectedProject.clientId)}
                company={workspace.company}
                onPreviewQuote={(quoteId) => setPreviewQuoteId(quoteId)}
                onNotify={notify}
              />
            ) : (
              <>
                {/* Barra superior de estado y acciones */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F5F5F7] p-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <span className="block text-[10px] font-semibold uppercase text-[#6E6E73]">
                    Estado de avance
                  </span>
                  <MacSelect
                    size="sm"
                    disabled={!canUpdateProjectWork(currentUser, selectedProject)}
                    value={selectedProject.status}
                    onChange={(val) =>
                      void updateProjectStatus(
                        selectedProject.id,
                        val as ProjectStatus,
                      )
                    }
                    className="mt-1 !w-auto min-w-[160px] font-medium"
                    options={PROJECT_STATUS_ORDER.map((statusKey) => ({
                      value: statusKey,
                      label: PROJECT_STATUS_META[statusKey].label,
                    }))}
                  />
                </div>

                <div className="border-l border-black/10 pl-3">
                  <span className="block text-[10px] font-semibold uppercase text-[#6E6E73]">
                    Prioridad
                  </span>
                  <div className="mt-1">
                    <StatusBadge
                      label={PROJECT_PRIORITY_META[selectedProject.priority].label}
                      tone={PROJECT_PRIORITY_META[selectedProject.priority].tone}
                    />
                  </div>
                </div>

                {canSeeBudget && selectedProject.budgetAmount !== null && (
                  <div className="border-l border-black/10 pl-3">
                    <span className="block text-[10px] font-semibold uppercase text-[#6E6E73]">
                      Presupuesto CLP
                    </span>
                    <span className="text-sm font-bold text-[#007AFF]">
                      {formatCLP(selectedProject.budgetAmount)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canEditMeta && (
                  <button
                    type="button"
                    onClick={() => openEditModal(selectedProject)}
                    className="mac-btn-secondary !px-3 !py-1.5 text-xs"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Editar proyecto</span>
                  </button>
                )}

                {canDeleteProject(currentUser) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(`¿Eliminar el proyecto ${selectedProject.projectNumber}?`)
                      ) {
                        void deleteProject(selectedProject.id).then(() =>
                          setSelectedProjectId(null),
                        );
                      }
                    }}
                    className="mac-btn-secondary !px-3 !py-1.5 text-xs text-[#FF3B30]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Eliminar proyecto</span>
                  </button>
                )}
              </div>
            </div>

            {/* Cotización de origen vinculada */}
            {linkedQuote && canSeeBudget ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#007AFF]/20 bg-[#007AFF]/[0.05] px-4 py-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#007AFF]" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#007AFF]">
                        Cotización de origen
                      </span>
                      <span className="text-xs font-bold text-[#1D1D1F]">
                        {linkedQuote.quoteNumber}
                      </span>
                      <StatusBadge
                        label={QUOTE_STATUS_META[linkedQuote.status].label}
                        tone={QUOTE_STATUS_META[linkedQuote.status].tone}
                      />
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#48484A]">
                      {linkedQuote.title}
                      {canSeeBudget ? ` • ${formatCLP(linkedQuote.total)}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewQuoteId(linkedQuote.id)}
                  className="mac-btn-primary !px-3 !py-1.5 text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Revisar cotización</span>
                </button>
              </div>
            ) : selectedProject.quoteId ? (
              <div className="flex items-center gap-2 rounded-xl border border-black/[0.07] bg-[#FAFAFC] px-3.5 py-2.5 text-xs text-[#6E6E73]">
                <FileText className="h-3.5 w-3.5 shrink-0 text-[#8E8E93]" />
                <span>
                  Origen: Cotización aprobada (detalle económico reservado al Administrador).
                </span>
              </div>
            ) : null}

            {/* Documentos asociados al proyecto y heredados de la cotización */}
            <DocumentAttachmentsSection
              attachments={projectAttachments}
              folder="projects"
              editable={canEditMeta}
              uploadedBy={currentUser.id}
              title="Documentos y planos del proyecto"
              subtitle="Archivos heredados de la cotización aprobada y documentos técnicos del proyecto."
              emptyText="Este proyecto no tiene documentos adjuntos."
              onChange={(next) =>
                updateProjectDetails(selectedProject.id, { attachments: next })
              }
              onError={(msg) => notify(msg, 'error')}
            />

            {/* Información y equipo asignado */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-black/[0.07] p-4 text-xs">
                <h4 className="mb-2 font-semibold text-[#1D1D1F]">Detalle del trabajo</h4>
                <p className="text-[#48484A]">
                  {selectedProject.description || 'Sin descripción adicional.'}
                </p>
                <div className="mt-3 space-y-1.5 text-[#6E6E73]">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{selectedProject.address || 'Sin dirección especificada'}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>
                      Inicio: {formatDateCL(selectedProject.startDate)} • Entrega:{' '}
                      {formatDateCL(selectedProject.dueDate)}
                    </span>
                  </p>
                  {!selectedProject.quoteId && (
                    <p className="flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5" />
                      <span>Origen: Proyecto directo (sin cotización previa)</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-black/[0.07] p-4 text-xs">
                <div className="mb-2 flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-[#007AFF]" />
                  <h4 className="font-semibold text-[#1D1D1F]">Equipo asignado</h4>
                </div>
                {canEditMeta ? (
                  <div className="flex flex-wrap gap-2">
                    {workspace.profiles
                      .filter((p) => p.active)
                      .map((member) => {
                        const assigned = selectedProject.assignedUserIds.includes(member.id);
                        return (
                          <button
                            key={member.id}
                            type="button"
                            onClick={() =>
                              void handleToggleProjectAssignee(selectedProject, member.id)
                            }
                            className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                              assigned
                                ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF]'
                                : 'border-black/10 bg-white text-[#48484A] hover:bg-black/5'
                            }`}
                          >
                            {member.fullName}
                          </button>
                        );
                      })}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {selectedProject.assignedUserIds.map((uid) => (
                      <span
                        key={uid}
                        className="rounded-xl bg-[#F5F5F7] px-3 py-1.5 font-medium text-[#1D1D1F]"
                      >
                        {profileById.get(uid)?.fullName ?? 'Usuario'}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Checklist de tareas y bitácora */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Tareas */}
              <div className="rounded-xl border border-black/[0.07] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-[#1D1D1F]">
                    Checklist de tareas ({selectedProject.progress}%)
                  </h4>
                </div>

                <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07]">
                  <div
                    className="h-full rounded-full bg-[#34C759] transition-all"
                    style={{ width: `${selectedProject.progress}%` }}
                  />
                </div>

                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {selectedProject.tasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[#FAFAFC] px-2.5 py-2 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => void toggleProjectTask(selectedProject.id, task.id)}
                        className="flex flex-1 items-center gap-2 text-left"
                      >
                        {task.completed ? (
                          <CheckSquare className="h-4 w-4 shrink-0 text-[#34C759]" />
                        ) : (
                          <Square className="h-4 w-4 shrink-0 text-[#8E8E93]" />
                        )}
                        <span
                          className={
                            task.completed
                              ? 'text-[#8E8E93] line-through'
                              : 'text-[#1D1D1F]'
                          }
                        >
                          {task.title}
                        </span>
                      </button>
                      {canEditMeta && (
                        <button
                          type="button"
                          onClick={() => void deleteProjectTask(selectedProject.id, task.id)}
                          className="rounded p-1 text-[#8E8E93] hover:text-[#FF3B30]"
                          title="Eliminar tarea"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {selectedProject.tasks.length === 0 && (
                    <p className="py-3 text-center text-xs text-[#8E8E93]">
                      Sin tareas registradas.
                    </p>
                  )}
                </div>

                {canUpdateProjectWork(currentUser, selectedProject) && (
                  <form onSubmit={(e) => void handleAddTask(e)} className="mt-3 flex gap-2">
                    <input
                      className="mac-input !py-1.5 text-xs"
                      placeholder="Nueva tarea o etapa…"
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                    />
                    <button type="submit" className="mac-btn-secondary !px-3 !py-1.5 text-xs">
                      Agregar
                    </button>
                  </form>
                )}
              </div>

              {/* Notas en tiempo real */}
              <div className="rounded-xl border border-black/[0.07] p-4">
                <div className="mb-3 flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-[#007AFF]" />
                  <h4 className="text-xs font-semibold text-[#1D1D1F]">
                    Bitácora de avance en vivo
                  </h4>
                </div>

                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {selectedProject.notes.map((note) => (
                    <div key={note.id} className="rounded-xl bg-[#F5F5F7] p-2.5 text-xs">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#1D1D1F]">{note.authorName}</span>
                        <span className="text-[#8E8E93]">
                          {formatDateTimeCL(note.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-[#48484A]">{note.content}</p>
                    </div>
                  ))}
                  {selectedProject.notes.length === 0 && (
                    <p className="py-3 text-center text-xs text-[#8E8E93]">
                      Aún no hay comentarios en este proyecto.
                    </p>
                  )}
                </div>

                {canUpdateProjectWork(currentUser, selectedProject) && (
                  <form onSubmit={(e) => void handleAddNote(e)} className="mt-3 flex gap-2">
                    <input
                      className="mac-input !py-1.5 text-xs"
                      placeholder="Escribir avance o novedad…"
                      value={newNoteText}
                      onChange={(e) => setNewNoteText(e.target.value)}
                    />
                    <button type="submit" className="mac-btn-primary !px-3 !py-1.5 text-xs">
                      Enviar
                    </button>
                  </form>
                )}
              </div>
            </div>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Modal Crear Proyecto Directo (Solo Admin) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nuevo Proyecto Directo"
        subtitle="Crea un trabajo sin presupuesto previo y asígnalo al equipo."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Nombre del proyecto *
              </label>
              <input
                required
                className="mac-input"
                value={createForm.title}
                onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Cliente *</label>
              <MacSelect
                required
                value={createForm.clientId}
                onChange={(val) => setCreateForm({ ...createForm, clientId: val })}
                options={[
                  { value: '', label: 'Seleccionar cliente…' },
                  ...workspace.clients.map((c) => ({
                    value: c.id,
                    label: getClientDisplayName(c),
                  })),
                ]}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Dirección de obra
            </label>
            <input
              className="mac-input"
              placeholder="Ej. Av. Providencia 1234, Santiago"
              value={createForm.address}
              onChange={(e) => setCreateForm({ ...createForm, address: e.target.value })}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Descripción</label>
            <textarea
              rows={2}
              className="mac-input"
              value={createForm.description}
              onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Fecha de inicio
              </label>
              <input
                type="date"
                className="mac-input"
                value={createForm.startDate ?? ''}
                onChange={(e) =>
                  setCreateForm({ ...createForm, startDate: e.target.value || null })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Fecha de entrega
              </label>
              <input
                type="date"
                className="mac-input"
                value={createForm.dueDate ?? ''}
                onChange={(e) =>
                  setCreateForm({ ...createForm, dueDate: e.target.value || null })
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Prioridad</label>
              <MacSelect
                value={createForm.priority}
                onChange={(val) =>
                  setCreateForm({
                    ...createForm,
                    priority: val as ProjectPriority,
                  })
                }
                options={[
                  { value: 'baja', label: 'Baja' },
                  { value: 'media', label: 'Media' },
                  { value: 'alta', label: 'Alta' },
                  { value: 'urgente', label: 'Urgente' },
                ]}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Presupuesto CLP
              </label>
              <CurrencyInput
                min={0}
                className="mac-input text-right"
                placeholder="Opcional"
                value={createForm.budgetAmount}
                onValueChange={(num) =>
                  setCreateForm({
                    ...createForm,
                    budgetAmount: num,
                  })
                }
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#48484A]">
              Asignar responsables
            </label>
            <div className="flex flex-wrap gap-2">
              {workspace.profiles
                .filter((p) => p.active)
                .map((member) => {
                  const selected = createForm.assignedUserIds.includes(member.id);
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => toggleCreateAssignee(member.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                        selected
                          ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF]'
                          : 'border-black/10 bg-white text-[#48484A] hover:bg-black/5'
                      }`}
                    >
                      {member.fullName}
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="mac-btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="mac-btn-primary">
              {saving ? 'Creando…' : 'Crear Proyecto'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Editar Proyecto (Solo Admin) */}
      <Modal
        open={editOpen && Boolean(selectedProject)}
        onClose={() => setEditOpen(false)}
        title="Editar proyecto"
        subtitle={
          selectedProject
            ? `${selectedProject.projectNumber} — Modifica los datos generales del trabajo.`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={(e) => void handleEditSubmit(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Nombre del proyecto *
              </label>
              <input
                required
                className="mac-input"
                value={editForm.title}
                onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Cliente *</label>
              <MacSelect
                required
                value={editForm.clientId}
                onChange={(val) => setEditForm({ ...editForm, clientId: val })}
                options={[
                  { value: '', label: 'Seleccionar cliente…' },
                  ...workspace.clients.map((c) => ({
                    value: c.id,
                    label: getClientDisplayName(c),
                  })),
                ]}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Dirección de obra
            </label>
            <input
              className="mac-input"
              placeholder="Ej. Av. Providencia 1234, Santiago"
              value={editForm.address}
              onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Descripción</label>
            <textarea
              rows={2}
              className="mac-input"
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Fecha de inicio
              </label>
              <input
                type="date"
                className="mac-input"
                value={editForm.startDate ?? ''}
                onChange={(e) =>
                  setEditForm({ ...editForm, startDate: e.target.value || null })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Fecha de entrega
              </label>
              <input
                type="date"
                className="mac-input"
                value={editForm.dueDate ?? ''}
                onChange={(e) =>
                  setEditForm({ ...editForm, dueDate: e.target.value || null })
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Prioridad</label>
              <MacSelect
                value={editForm.priority}
                onChange={(val) =>
                  setEditForm({
                    ...editForm,
                    priority: val as ProjectPriority,
                  })
                }
                options={[
                  { value: 'baja', label: 'Baja' },
                  { value: 'media', label: 'Media' },
                  { value: 'alta', label: 'Alta' },
                  { value: 'urgente', label: 'Urgente' },
                ]}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Presupuesto CLP
              </label>
              <CurrencyInput
                min={0}
                className="mac-input text-right"
                placeholder="Opcional"
                value={editForm.budgetAmount}
                onValueChange={(num) =>
                  setEditForm({
                    ...editForm,
                    budgetAmount: num,
                  })
                }
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#48484A]">
              Responsables asignados
            </label>
            <div className="flex flex-wrap gap-2">
              {workspace.profiles
                .filter((p) => p.active || editForm.assignedUserIds.includes(p.id))
                .map((member) => {
                  const selected = editForm.assignedUserIds.includes(member.id);
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => toggleEditAssignee(member.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                        selected
                          ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF]'
                          : 'border-black/10 bg-white text-[#48484A] hover:bg-black/5'
                      }`}
                    >
                      {member.fullName}
                      {member.active ? '' : ' (Inactivo)'}
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="mac-btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="mac-btn-primary">
              {saving ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      </Modal>

      <QuotePreviewModal
        quote={previewQuote}
        client={previewQuote ? clientById.get(previewQuote.clientId) : undefined}
        company={workspace.company}
        creatorName={
          previewQuote ? profileById.get(previewQuote.createdBy)?.fullName : undefined
        }
        onClose={() => setPreviewQuoteId(null)}
      />
    </div>
  );
};

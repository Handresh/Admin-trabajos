import { DEFAULT_TAX_PERCENT, roundCLP } from '@/domain/currency';
import {
  calculateApuTotals,
  generateNextApuCode,
  normalizeApuCategoryPrefix,
  validateApuInput,
} from '@/domain/apuCalculator';
import {
  getClientDisplayName,
  normalizeClientFields,
  validateClientInput,
} from '@/domain/clientHelpers';
import {
  generateNextLaborCode,
  getLaborCodePrefix,
  normalizeLaborFields,
  validateLaborInput,
} from '@/domain/laborHelpers';
import {
  generateNextMaterialCode,
  normalizeMaterialFields,
  validateMaterialInput,
} from '@/domain/materialHelpers';
import {
  canConvertQuoteToProject,
  canCreateClient,
  canCreateDirectProject,
  canCreateQuote,
  canDeleteClient,
  canDeleteProject,
  canDeleteQuote,
  canEditClient,
  canEditCompanySettings,
  canEditProjectDetails,
  canEditQuote,
  canManageApus,
  canManageLaborItems,
  canManageMaterials,
  canManageTeam,
  canUpdateProjectWork,
  canViewProject,
  canViewProjectBudget,
  canViewQuote,
  isAdmin,
} from '@/domain/permissions';
import {
  createEmptyProjectEstimates,
  deriveEstimatesFromQuote,
  normalizeProjectEstimates,
  resolveProjectEstimates,
  validateProjectAdvanceInput,
  validateProjectExpenseInput,
} from '@/domain/projectEconomy';
import { calculateProjectProgress, calculateQuoteTotals } from '@/domain/quoteCalculator';
import type {
  Apu,
  ApuInput,
  Client,
  ClientInput,
  CompanySettings,
  ConvertQuoteToProjectInput,
  CreateProfileInput,
  LaborItem,
  LaborItemInput,
  Material,
  MaterialInput,
  Profile,
  Project,
  ProjectAdvance,
  ProjectAdvanceInput,
  ProjectEconomyEstimates,
  ProjectExpense,
  ProjectExpenseInput,
  ProjectInput,
  ProjectNote,
  ProjectStatus,
  ProjectTask,
  Quote,
  QuoteInput,
  QuoteStatus,
  UserRole,
  WorkspaceSnapshot,
} from '@/domain/types';
import { canTransitionQuoteStatus, QUOTE_STATUS_META } from '@/domain/workflows';
import type { DataRepository } from '@/application/ports/DataRepository';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function nextCorrelativeNumber(prefix: string, existingNumbers: string[]): string {
  const year = new Date().getFullYear();
  const pattern = new RegExp(`^${prefix}-${year}-(\\d+)$`);
  let maxSeq = 0;

  for (const code of existingNumbers) {
    const match = pattern.exec(code);
    if (match) {
      const seq = Number.parseInt(match[1], 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }

  const next = String(maxSeq + 1).padStart(3, '0');
  return `${prefix}-${year}-${next}`;
}

export class AppUseCases {
  constructor(private readonly repo: DataRepository) {}

  async getVisibleWorkspace(user: Profile): Promise<WorkspaceSnapshot> {
    const snapshot = await this.repo.getSnapshot();
    const canSeeBudgets = canViewProjectBudget(user);

    const visibleQuotes = snapshot.quotes.filter((quote) => canViewQuote(user, quote));
    const visibleProjects = snapshot.projects
      .filter((project) => canViewProject(user, project))
      .map((project) =>
        canSeeBudgets
          ? project
          : {
              ...project,
              budgetAmount: null,
              budgetEstimates: createEmptyProjectEstimates(),
              expenses: [],
              advances: [],
            },
      );

    return {
      company: snapshot.company,
      profiles: snapshot.profiles,
      clients: snapshot.clients,
      quotes: visibleQuotes,
      projects: visibleProjects,
      apus: snapshot.apus,
      materials: snapshot.materials,
      laborItems: snapshot.laborItems,
    };
  }

  async createClient(user: Profile, input: ClientInput): Promise<Client> {
    if (!canCreateClient(user)) {
      throw new Error('No tienes permisos para crear clientes.');
    }
    const validationError = validateClientInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const clean = normalizeClientFields(input);
    const timestamp = nowIso();
    const client: Client = {
      id: createId(),
      ...clean,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    return this.repo.saveClient(client, `Nuevo cliente: ${getClientDisplayName(client)}`);
  }

  async updateClient(user: Profile, clientId: string, input: ClientInput): Promise<Client> {
    if (!canEditClient(user)) {
      throw new Error('Solo el Administrador puede editar clientes.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.clients.find((c) => c.id === clientId);
    if (!existing) {
      throw new Error('Cliente no encontrado.');
    }

    const validationError = validateClientInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const clean = normalizeClientFields(input);
    const updated: Client = {
      ...existing,
      ...clean,
      updatedAt: nowIso(),
    };

    return this.repo.saveClient(updated, `Cliente actualizado: ${getClientDisplayName(updated)}`);
  }

  async deleteClient(user: Profile, clientId: string): Promise<void> {
    if (!canDeleteClient(user)) {
      throw new Error('Solo el Administrador puede eliminar clientes.');
    }
    const snapshot = await this.repo.getSnapshot();
    const hasQuotes = snapshot.quotes.some((q) => q.clientId === clientId);
    const hasProjects = snapshot.projects.some((p) => p.clientId === clientId);
    if (hasQuotes || hasProjects) {
      throw new Error(
        'No se puede eliminar un cliente que tiene presupuestos o proyectos asociados.',
      );
    }
    await this.repo.deleteClient(clientId, 'Cliente eliminado');
  }

  async createQuote(
    user: Profile,
    input: QuoteInput,
    submitForReview = false,
  ): Promise<Quote> {
    if (!canCreateQuote(user)) {
      throw new Error('No tienes permisos para crear presupuestos.');
    }
    const title = input.title.trim();
    if (!title) {
      throw new Error('El título del presupuesto es obligatorio.');
    }
    if (!input.clientId) {
      throw new Error('Debes seleccionar un cliente.');
    }

    const snapshot = await this.repo.getSnapshot();
    const taxPercent = isAdmin(user)
      ? input.taxPercent ?? snapshot.company.defaultTaxPercent ?? DEFAULT_TAX_PERCENT
      : snapshot.company.defaultTaxPercent ?? DEFAULT_TAX_PERCENT;
    const profitMarginPercent = isAdmin(user) ? (input.profitMarginPercent ?? 0) : 0;

    const totals = calculateQuoteTotals(
      input.items,
      input.discountPercent,
      taxPercent,
      profitMarginPercent,
    );
    if (totals.itemsWithSubtotal.length === 0) {
      throw new Error('Agrega al menos un ítem al presupuesto.');
    }

    const timestamp = nowIso();
    const status: QuoteStatus = submitForReview ? 'en_revision' : 'borrador';
    const quoteNumber = nextCorrelativeNumber(
      'COT',
      snapshot.quotes.map((q) => q.quoteNumber),
    );

    const quote: Quote = {
      id: createId(),
      quoteNumber,
      clientId: input.clientId,
      title,
      description: input.description.trim(),
      status,
      validUntil: input.validUntil,
      currency: 'CLP',
      items: totals.itemsWithSubtotal.map((item) => ({ ...item, id: createId() })),
      subtotal: totals.subtotal,
      profitMarginPercent: totals.profitMarginPercent,
      profitAmount: totals.profitAmount,
      discountPercent: totals.discountPercent,
      discountAmount: totals.discountAmount,
      netTotal: totals.netTotal,
      taxPercent: totals.taxPercent,
      taxAmount: totals.taxAmount,
      total: totals.total,
      notes: input.notes.trim(),
      createdBy: user.id,
      approvedBy: null,
      convertedProjectId: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    const actionText = submitForReview
      ? `Presupuesto ${quote.quoteNumber} enviado a revisión`
      : `Nuevo borrador ${quote.quoteNumber}`;
    return this.repo.saveQuote(quote, actionText);
  }

  async updateQuote(user: Profile, quoteId: string, input: QuoteInput): Promise<Quote> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.quotes.find((q) => q.id === quoteId);
    if (!existing) {
      throw new Error('Presupuesto no encontrado.');
    }
    if (!canEditQuote(user, existing)) {
      throw new Error('No tienes permisos para editar este presupuesto en su estado actual.');
    }

    const title = input.title.trim();
    if (!title) {
      throw new Error('El título del presupuesto es obligatorio.');
    }

    const taxPercent = isAdmin(user)
      ? input.taxPercent ?? existing.taxPercent
      : existing.taxPercent;
    const profitMarginPercent = isAdmin(user)
      ? input.profitMarginPercent ?? existing.profitMarginPercent ?? 0
      : existing.profitMarginPercent ?? 0;

    const totals = calculateQuoteTotals(
      input.items,
      input.discountPercent,
      taxPercent,
      profitMarginPercent,
    );
    if (totals.itemsWithSubtotal.length === 0) {
      throw new Error('El presupuesto debe tener al menos un ítem.');
    }

    const updated: Quote = {
      ...existing,
      clientId: input.clientId,
      title,
      description: input.description.trim(),
      validUntil: input.validUntil,
      items: totals.itemsWithSubtotal.map((item) => ({
        ...item,
        id: item.id.startsWith('item-') ? createId() : item.id,
      })),
      subtotal: totals.subtotal,
      profitMarginPercent: totals.profitMarginPercent,
      profitAmount: totals.profitAmount,
      discountPercent: totals.discountPercent,
      discountAmount: totals.discountAmount,
      netTotal: totals.netTotal,
      taxPercent: totals.taxPercent,
      taxAmount: totals.taxAmount,
      total: totals.total,
      notes: input.notes.trim(),
      updatedAt: nowIso(),
    };

    const savedQuote = await this.repo.saveQuote(
      updated,
      `Presupuesto ${updated.quoteNumber} actualizado`,
    );

    if (savedQuote.convertedProjectId) {
      const linkedProject = snapshot.projects.find(
        (p) => p.id === savedQuote.convertedProjectId,
      );
      if (linkedProject) {
        const resolved = resolveProjectEstimates(linkedProject, savedQuote, snapshot.apus);
        if (resolved.source === 'quote_apus') {
          await this.repo.saveProject(
            {
              ...linkedProject,
              budgetAmount: savedQuote.total,
              budgetEstimates: resolved.estimates,
              updatedAt: nowIso(),
            },
            `Economía de ${linkedProject.projectNumber} sincronizada desde ${savedQuote.quoteNumber}`,
          );
        }
      }
    }

    return savedQuote;
  }

  async changeQuoteStatus(
    user: Profile,
    quoteId: string,
    nextStatus: QuoteStatus,
  ): Promise<Quote> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.quotes.find((q) => q.id === quoteId);
    if (!existing) {
      throw new Error('Presupuesto no encontrado.');
    }
    if (!canTransitionQuoteStatus(user, existing, nextStatus)) {
      throw new Error('Transición de estado no permitida para tu rol.');
    }

    const updated: Quote = {
      ...existing,
      status: nextStatus,
      approvedBy: nextStatus === 'aprobado' ? user.id : existing.approvedBy,
      updatedAt: nowIso(),
    };

    const label = QUOTE_STATUS_META[nextStatus].label;
    return this.repo.saveQuote(updated, `Presupuesto ${updated.quoteNumber} → ${label}`);
  }

  async deleteQuote(user: Profile, quoteId: string): Promise<void> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.quotes.find((q) => q.id === quoteId);
    if (!existing) {
      throw new Error('Presupuesto no encontrado.');
    }
    if (!canDeleteQuote(user, existing)) {
      throw new Error('No puedes eliminar este presupuesto (solo Admin y sin proyecto asociado).');
    }
    await this.repo.deleteQuote(quoteId, `Presupuesto ${existing.quoteNumber} eliminado`);
  }

  async convertQuoteToProject(
    user: Profile,
    quoteId: string,
    input: ConvertQuoteToProjectInput,
  ): Promise<Project> {
    const snapshot = await this.repo.getSnapshot();
    const quote = snapshot.quotes.find((q) => q.id === quoteId);
    if (!quote) {
      throw new Error('Presupuesto no encontrado.');
    }
    if (!canConvertQuoteToProject(user, quote)) {
      throw new Error('Solo un Administrador puede convertir un presupuesto aprobado sin proyecto.');
    }

    const timestamp = nowIso();
    const projectNumber = nextCorrelativeNumber(
      'PROY',
      snapshot.projects.map((p) => p.projectNumber),
    );

    const tasks: ProjectTask[] = input.importItemsAsTasks
      ? quote.items.map((item) => ({
          id: createId(),
          title: item.description,
          completed: false,
          createdAt: timestamp,
        }))
      : [];

    const initialNote: ProjectNote = {
      id: createId(),
      authorId: user.id,
      authorName: user.fullName,
      content: `Proyecto generado desde el presupuesto ${quote.quoteNumber}.`,
      createdAt: timestamp,
    };

    const project: Project = {
      id: createId(),
      projectNumber,
      clientId: quote.clientId,
      quoteId: quote.id,
      title: input.title.trim() || quote.title,
      description: input.description.trim() || quote.description,
      address: input.address.trim(),
      status: 'pendiente',
      priority: input.priority,
      startDate: input.startDate,
      dueDate: input.dueDate,
      budgetAmount: quote.total,
      budgetEstimates: deriveEstimatesFromQuote(quote, snapshot.apus),
      expenses: [],
      advances: [],
      progress: 0,
      assignedUserIds: [...new Set(input.assignedUserIds)],
      tasks,
      notes: [initialNote],
      createdBy: user.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    const savedProject = await this.repo.saveProject(
      project,
      `Nuevo proyecto ${project.projectNumber} creado desde ${quote.quoteNumber}`,
    );

    const updatedQuote: Quote = {
      ...quote,
      convertedProjectId: savedProject.id,
      updatedAt: nowIso(),
    };
    await this.repo.saveQuote(
      updatedQuote,
      `Presupuesto ${quote.quoteNumber} vinculado a ${savedProject.projectNumber}`,
    );

    return savedProject;
  }

  async createDirectProject(user: Profile, input: ProjectInput): Promise<Project> {
    if (!canCreateDirectProject(user)) {
      throw new Error('Solo el Administrador puede crear proyectos directos.');
    }
    const title = input.title.trim();
    if (!title) {
      throw new Error('El título del proyecto es obligatorio.');
    }
    if (!input.clientId) {
      throw new Error('Debes seleccionar un cliente.');
    }

    const snapshot = await this.repo.getSnapshot();
    const timestamp = nowIso();
    const tasks: ProjectTask[] = (input.tasks ?? [])
      .filter((t) => t.title.trim().length > 0)
      .map((t) => ({
        id: createId(),
        title: t.title.trim(),
        completed: Boolean(t.completed),
        createdAt: timestamp,
      }));

    const project: Project = {
      id: createId(),
      projectNumber: nextCorrelativeNumber(
        'PROY',
        snapshot.projects.map((p) => p.projectNumber),
      ),
      clientId: input.clientId,
      quoteId: null,
      title,
      description: input.description.trim(),
      address: input.address.trim(),
      status: input.status,
      priority: input.priority,
      startDate: input.startDate,
      dueDate: input.dueDate,
      budgetAmount: input.budgetAmount,
      budgetEstimates: normalizeProjectEstimates(input.budgetEstimates),
      expenses: [],
      advances: [],
      progress: calculateProjectProgress(tasks, 0),
      assignedUserIds: [...new Set(input.assignedUserIds)],
      tasks,
      notes: [],
      createdBy: user.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    return this.repo.saveProject(project, `Nuevo proyecto: ${project.projectNumber}`);
  }

  async updateProjectDetails(
    user: Profile,
    projectId: string,
    input: Partial<ProjectInput>,
  ): Promise<Project> {
    if (!canEditProjectDetails(user)) {
      throw new Error('Solo el Administrador puede editar los detalles generales del proyecto.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }

    const updated: Project = {
      ...existing,
      clientId: input.clientId ?? existing.clientId,
      title: input.title !== undefined ? input.title.trim() : existing.title,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      address: input.address !== undefined ? input.address.trim() : existing.address,
      status: input.status ?? existing.status,
      priority: input.priority ?? existing.priority,
      startDate: input.startDate !== undefined ? input.startDate : existing.startDate,
      dueDate: input.dueDate !== undefined ? input.dueDate : existing.dueDate,
      budgetAmount: input.budgetAmount !== undefined ? input.budgetAmount : existing.budgetAmount,
      assignedUserIds:
        input.assignedUserIds !== undefined
          ? [...new Set(input.assignedUserIds)]
          : existing.assignedUserIds,
      updatedAt: nowIso(),
    };

    return this.repo.saveProject(updated, `Proyecto ${updated.projectNumber} actualizado`);
  }

  async updateProjectEconomy(
    user: Profile,
    projectId: string,
    budgetAmount: number | null,
    estimates: ProjectEconomyEstimates,
  ): Promise<Project> {
    if (!canEditProjectDetails(user)) {
      throw new Error('Solo el Administrador puede editar el presupuesto y estimados.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }

    const updated: Project = {
      ...existing,
      budgetAmount:
        budgetAmount !== null && Number.isFinite(budgetAmount)
          ? roundCLP(Math.max(0, budgetAmount))
          : null,
      budgetEstimates: normalizeProjectEstimates(estimates),
      updatedAt: nowIso(),
    };

    return this.repo.saveProject(
      updated,
      `Economía actualizada en ${updated.projectNumber}`,
    );
  }

  async addProjectExpense(
    user: Profile,
    projectId: string,
    input: ProjectExpenseInput,
  ): Promise<Project> {
    if (!canEditProjectDetails(user)) {
      throw new Error('Solo el Administrador puede registrar gastos en el proyecto.');
    }
    const validationError = validateProjectExpenseInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }

    const timestamp = nowIso();
    const expense: ProjectExpense = {
      id: createId(),
      category: input.category,
      description: input.description.trim(),
      amount: roundCLP(input.amount),
      date: input.date || timestamp.slice(0, 10),
      documentRef: input.documentRef.trim(),
      createdBy: user.id,
      createdAt: timestamp,
    };

    const updated: Project = {
      ...existing,
      expenses: [expense, ...(existing.expenses ?? [])],
      updatedAt: timestamp,
    };

    return this.repo.saveProject(
      updated,
      `Gasto registrado en ${updated.projectNumber}: ${expense.description}`,
    );
  }

  async deleteProjectExpense(
    user: Profile,
    projectId: string,
    expenseId: string,
  ): Promise<Project> {
    if (!canEditProjectDetails(user)) {
      throw new Error('Solo el Administrador puede eliminar gastos del proyecto.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }

    const updated: Project = {
      ...existing,
      expenses: (existing.expenses ?? []).filter((e) => e.id !== expenseId),
      updatedAt: nowIso(),
    };

    return this.repo.saveProject(
      updated,
      `Gasto eliminado en ${updated.projectNumber}`,
    );
  }

  async addProjectAdvance(
    user: Profile,
    projectId: string,
    input: ProjectAdvanceInput,
  ): Promise<Project> {
    if (!canEditProjectDetails(user)) {
      throw new Error('Solo el Administrador puede registrar abonos en el proyecto.');
    }
    const validationError = validateProjectAdvanceInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }

    const timestamp = nowIso();
    const advance: ProjectAdvance = {
      id: createId(),
      amount: roundCLP(input.amount),
      date: input.date || timestamp.slice(0, 10),
      description: input.description.trim(),
      method: input.method,
      bank: input.bank.trim(),
      senderName: input.senderName.trim(),
      operationNumber: input.operationNumber.trim(),
      receiptPath: '',
      createdBy: user.id,
      createdAt: timestamp,
    };

    const updated: Project = {
      ...existing,
      advances: [advance, ...(existing.advances ?? [])],
      updatedAt: timestamp,
    };

    return this.repo.saveProject(
      updated,
      `Abono registrado en ${updated.projectNumber}: ${advance.description}`,
    );
  }

  async deleteProjectAdvance(
    user: Profile,
    projectId: string,
    advanceId: string,
  ): Promise<Project> {
    if (!canEditProjectDetails(user)) {
      throw new Error('Solo el Administrador puede eliminar abonos del proyecto.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }

    const updated: Project = {
      ...existing,
      advances: (existing.advances ?? []).filter((a) => a.id !== advanceId),
      updatedAt: nowIso(),
    };

    return this.repo.saveProject(
      updated,
      `Abono eliminado en ${updated.projectNumber}`,
    );
  }

  async updateProjectStatus(
    user: Profile,
    projectId: string,
    status: ProjectStatus,
  ): Promise<Project> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }
    if (!canUpdateProjectWork(user, existing)) {
      throw new Error('No estás asignado a este proyecto.');
    }

    const updated: Project = {
      ...existing,
      status,
      progress: status === 'completado' && existing.tasks.length === 0 ? 100 : existing.progress,
      updatedAt: nowIso(),
    };

    return this.repo.saveProject(
      updated,
      `${user.fullName} actualizó estado de ${updated.projectNumber}`,
    );
  }

  async toggleProjectTask(user: Profile, projectId: string, taskId: string): Promise<Project> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }
    if (!canUpdateProjectWork(user, existing)) {
      throw new Error('No tienes permisos para actualizar tareas en este proyecto.');
    }

    const tasks = existing.tasks.map((task) =>
      task.id === taskId ? { ...task, completed: !task.completed } : task,
    );
    const updated: Project = {
      ...existing,
      tasks,
      progress: calculateProjectProgress(tasks, existing.progress),
      updatedAt: nowIso(),
    };

    return this.repo.saveProject(
      updated,
      `${user.fullName} actualizó tareas en ${updated.projectNumber}`,
    );
  }

  async addProjectTask(user: Profile, projectId: string, title: string): Promise<Project> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }
    if (!canUpdateProjectWork(user, existing)) {
      throw new Error('No tienes permisos para agregar tareas en este proyecto.');
    }

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      throw new Error('La descripción de la tarea no puede estar vacía.');
    }

    const tasks: ProjectTask[] = [
      ...existing.tasks,
      {
        id: createId(),
        title: cleanTitle,
        completed: false,
        createdAt: nowIso(),
      },
    ];

    const updated: Project = {
      ...existing,
      tasks,
      progress: calculateProjectProgress(tasks, existing.progress),
      updatedAt: nowIso(),
    };

    return this.repo.saveProject(
      updated,
      `Nueva tarea en ${updated.projectNumber}: ${cleanTitle}`,
    );
  }

  async deleteProjectTask(user: Profile, projectId: string, taskId: string): Promise<Project> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }
    if (!canEditProjectDetails(user)) {
      throw new Error('Solo el Administrador puede eliminar tareas.');
    }

    const tasks = existing.tasks.filter((task) => task.id !== taskId);
    const updated: Project = {
      ...existing,
      tasks,
      progress: calculateProjectProgress(tasks, existing.progress),
      updatedAt: nowIso(),
    };

    return this.repo.saveProject(updated, `Tarea eliminada en ${updated.projectNumber}`);
  }

  async addProjectNote(user: Profile, projectId: string, content: string): Promise<Project> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }
    if (!canUpdateProjectWork(user, existing)) {
      throw new Error('No tienes permisos para comentar en este proyecto.');
    }

    const cleanContent = content.trim();
    if (!cleanContent) {
      throw new Error('Escribe un comentario antes de enviar.');
    }

    const note: ProjectNote = {
      id: createId(),
      authorId: user.id,
      authorName: user.fullName,
      content: cleanContent,
      createdAt: nowIso(),
    };

    const updated: Project = {
      ...existing,
      notes: [note, ...existing.notes],
      updatedAt: nowIso(),
    };

    return this.repo.saveProject(
      updated,
      `${user.fullName} comentó en ${updated.projectNumber}`,
    );
  }

  async deleteProject(user: Profile, projectId: string): Promise<void> {
    if (!canDeleteProject(user)) {
      throw new Error('Solo el Administrador puede eliminar proyectos.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }

    if (existing.quoteId) {
      const linkedQuote = snapshot.quotes.find((q) => q.id === existing.quoteId);
      if (linkedQuote) {
        await this.repo.saveQuote(
          { ...linkedQuote, convertedProjectId: null, updatedAt: nowIso() },
          `Presupuesto ${linkedQuote.quoteNumber} desvinculado`,
        );
      }
    }

    await this.repo.deleteProject(projectId, `Proyecto ${existing.projectNumber} eliminado`);
  }

  async createTeamMember(user: Profile, input: CreateProfileInput): Promise<Profile> {
    if (!canManageTeam(user)) {
      throw new Error('Solo el Administrador puede agregar usuarios.');
    }
    if (!this.repo.createProfile) {
      throw new Error(
        'En modo Supabase, invita nuevos usuarios desde Authentication → Users en tu panel.',
      );
    }

    const fullName = input.fullName.trim();
    const email = input.email.trim().toLowerCase();
    if (!fullName) {
      throw new Error('El nombre completo es obligatorio.');
    }
    if (!email || !email.includes('@')) {
      throw new Error('Ingresa un correo electrónico válido.');
    }

    const newProfile: Profile = {
      id: createId(),
      fullName,
      email,
      role: input.role,
      jobTitle: input.jobTitle.trim() || (input.role === 'admin' ? 'Administrador' : 'Técnico'),
      active: true,
      createdAt: nowIso(),
    };

    return this.repo.createProfile(newProfile, `Nuevo usuario: ${newProfile.fullName}`);
  }

  async updateTeamMemberRole(
    user: Profile,
    targetUserId: string,
    role: UserRole,
  ): Promise<Profile> {
    if (!canManageTeam(user)) {
      throw new Error('Solo el Administrador puede cambiar roles.');
    }
    if (user.id === targetUserId && role !== 'admin') {
      throw new Error('No puedes quitar tu propio rol de Administrador.');
    }
    const snapshot = await this.repo.getSnapshot();
    const target = snapshot.profiles.find((p) => p.id === targetUserId);
    if (!target) {
      throw new Error('Usuario no encontrado.');
    }

    return this.repo.updateProfile(
      { ...target, role },
      `Rol actualizado para ${target.fullName}`,
    );
  }

  async toggleTeamMemberActive(user: Profile, targetUserId: string): Promise<Profile> {
    if (!canManageTeam(user)) {
      throw new Error('Solo el Administrador puede activar o desactivar cuentas.');
    }
    if (user.id === targetUserId) {
      throw new Error('No puedes desactivar tu propia cuenta.');
    }
    const snapshot = await this.repo.getSnapshot();
    const target = snapshot.profiles.find((p) => p.id === targetUserId);
    if (!target) {
      throw new Error('Usuario no encontrado.');
    }

    return this.repo.updateProfile(
      { ...target, active: !target.active },
      `Estado de ${target.fullName} actualizado`,
    );
  }

  async updateCompanySettings(
    user: Profile,
    settings: Omit<CompanySettings, 'id' | 'updatedAt'>,
  ): Promise<CompanySettings> {
    if (!canEditCompanySettings(user)) {
      throw new Error('Solo el Administrador puede editar los datos de la empresa.');
    }
    const snapshot = await this.repo.getSnapshot();
    const updated: CompanySettings = {
      ...snapshot.company,
      ...settings,
      updatedAt: nowIso(),
    };
    return this.repo.saveCompanySettings(updated, 'Datos de la empresa actualizados');
  }

  async createApu(user: Profile, input: ApuInput): Promise<Apu> {
    if (!canManageApus(user)) {
      throw new Error('Solo el Administrador puede crear APUs.');
    }
    const validationError = validateApuInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const snapshot = await this.repo.getSnapshot();
    const cleanResources = input.resources.filter((r) => r.description.trim().length > 0);
    const totals = calculateApuTotals(cleanResources);

    const category = input.category.trim() || 'General';
    const code = generateNextApuCode(
      category,
      snapshot.apus.map((a) => a.code),
    );

    const timestamp = nowIso();
    const apu: Apu = {
      id: createId(),
      code,
      name: input.name.trim(),
      unit: input.unit.trim(),
      category,
      description: input.description.trim(),
      resources: totals.resourcesWithSubtotal.map((r) => ({ ...r, id: createId() })),
      materialsTotal: totals.materialsTotal,
      laborTotal: totals.laborTotal,
      equipmentTotal: totals.equipmentTotal,
      otherTotal: totals.otherTotal,
      unitPrice: totals.unitPrice,
      createdBy: user.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    return this.repo.saveApu(apu, `Nuevo APU guardado: ${apu.code} — ${apu.name}`);
  }

  async updateApu(user: Profile, apuId: string, input: ApuInput): Promise<Apu> {
    if (!canManageApus(user)) {
      throw new Error('Solo el Administrador puede editar APUs.');
    }
    const validationError = validateApuInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.apus.find((a) => a.id === apuId);
    if (!existing) {
      throw new Error('APU no encontrado.');
    }

    const cleanResources = input.resources.filter((r) => r.description.trim().length > 0);
    const totals = calculateApuTotals(cleanResources);

    const category = input.category.trim() || 'General';
    const nextPrefix = normalizeApuCategoryPrefix(category);
    const keepsSamePrefix = existing.code.toUpperCase().startsWith(`APU-${nextPrefix}-`);
    const code = keepsSamePrefix
      ? existing.code
      : generateNextApuCode(
          category,
          snapshot.apus.filter((a) => a.id !== existing.id).map((a) => a.code),
        );

    const updated: Apu = {
      ...existing,
      code,
      name: input.name.trim(),
      unit: input.unit.trim(),
      category,
      description: input.description.trim(),
      resources: totals.resourcesWithSubtotal.map((r) => ({
        ...r,
        id: r.id.startsWith('res-') ? createId() : r.id,
      })),
      materialsTotal: totals.materialsTotal,
      laborTotal: totals.laborTotal,
      equipmentTotal: totals.equipmentTotal,
      otherTotal: totals.otherTotal,
      unitPrice: totals.unitPrice,
      updatedAt: nowIso(),
    };

    const savedApu = await this.repo.saveApu(updated, `APU actualizado: ${updated.code}`);
    const nextApus = snapshot.apus.map((a) => (a.id === savedApu.id ? savedApu : a));
    const quoteById = new Map(snapshot.quotes.map((q) => [q.id, q]));

    for (const project of snapshot.projects) {
      if (!project.quoteId) continue;
      const linkedQuote = quoteById.get(project.quoteId);
      if (!linkedQuote) continue;

      const usesApu = linkedQuote.items.some(
        (item) =>
          item.apuId === savedApu.id ||
          (item.apuCode &&
            (item.apuCode.toLowerCase() === savedApu.code.toLowerCase() ||
              item.apuCode.toLowerCase() === existing.code.toLowerCase())),
      );
      if (!usesApu) continue;

      await this.repo.saveProject(
        {
          ...project,
          budgetEstimates: deriveEstimatesFromQuote(linkedQuote, nextApus),
          updatedAt: nowIso(),
        },
        `Estimados de ${project.projectNumber} actualizados desde ${savedApu.code}`,
      );
    }

    return savedApu;
  }

  async deleteApu(user: Profile, apuId: string): Promise<void> {
    if (!canManageApus(user)) {
      throw new Error('Solo el Administrador puede eliminar APUs.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.apus.find((a) => a.id === apuId);
    if (!existing) {
      throw new Error('APU no encontrado.');
    }
    await this.repo.deleteApu(apuId, `APU ${existing.code} eliminado`);
  }

  async createMaterial(user: Profile, input: MaterialInput): Promise<Material> {
    if (!canManageMaterials(user)) {
      throw new Error('Solo el Administrador puede crear materiales.');
    }
    const validationError = validateMaterialInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const clean = normalizeMaterialFields(input);
    const snapshot = await this.repo.getSnapshot();
    const code = generateNextMaterialCode(
      clean.category,
      snapshot.materials.map((m) => m.code),
    );

    const timestamp = nowIso();
    const material: Material = {
      id: createId(),
      code,
      name: clean.name,
      unit: clean.unit,
      defaultYield: clean.defaultYield,
      unitPrice: clean.unitPrice,
      category: clean.category,
      supplier: clean.supplier,
      notes: clean.notes,
      createdBy: user.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    return this.repo.saveMaterial(
      material,
      `Nuevo material guardado: ${material.code} — ${material.name}`,
    );
  }

  async updateMaterial(
    user: Profile,
    materialId: string,
    input: MaterialInput,
  ): Promise<Material> {
    if (!canManageMaterials(user)) {
      throw new Error('Solo el Administrador puede editar materiales.');
    }
    const validationError = validateMaterialInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.materials.find((m) => m.id === materialId);
    if (!existing) {
      throw new Error('Material no encontrado.');
    }

    const clean = normalizeMaterialFields(input);
    const nextPrefix = normalizeApuCategoryPrefix(clean.category);
    const keepsSamePrefix = existing.code.toUpperCase().startsWith(`MAT-${nextPrefix}-`);
    const code = keepsSamePrefix
      ? existing.code
      : generateNextMaterialCode(
          clean.category,
          snapshot.materials.filter((m) => m.id !== existing.id).map((m) => m.code),
        );

    const updated: Material = {
      ...existing,
      code,
      name: clean.name,
      unit: clean.unit,
      defaultYield: clean.defaultYield,
      unitPrice: clean.unitPrice,
      category: clean.category,
      supplier: clean.supplier,
      notes: clean.notes,
      updatedAt: nowIso(),
    };

    return this.repo.saveMaterial(updated, `Material actualizado: ${updated.code}`);
  }

  async deleteMaterial(user: Profile, materialId: string): Promise<void> {
    if (!canManageMaterials(user)) {
      throw new Error('Solo el Administrador puede eliminar materiales.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.materials.find((m) => m.id === materialId);
    if (!existing) {
      throw new Error('Material no encontrado.');
    }
    await this.repo.deleteMaterial(materialId, `Material ${existing.code} eliminado`);
  }

  async createLaborItem(user: Profile, input: LaborItemInput): Promise<LaborItem> {
    if (!canManageLaborItems(user)) {
      throw new Error('Solo el Administrador puede crear mano de obra o servicios.');
    }
    const validationError = validateLaborInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const clean = normalizeLaborFields(input);
    const snapshot = await this.repo.getSnapshot();
    const code = generateNextLaborCode(
      clean.category,
      snapshot.laborItems.map((item) => item.code),
    );

    const timestamp = nowIso();
    const laborItem: LaborItem = {
      id: createId(),
      code,
      name: clean.name,
      unit: clean.unit,
      category: clean.category,
      defaultYield: clean.defaultYield,
      unitPrice: clean.unitPrice,
      notes: clean.notes,
      createdBy: user.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    return this.repo.saveLaborItem(
      laborItem,
      `Nuevo registro en Mano de Obra: ${laborItem.code} — ${laborItem.name}`,
    );
  }

  async updateLaborItem(
    user: Profile,
    laborItemId: string,
    input: LaborItemInput,
  ): Promise<LaborItem> {
    if (!canManageLaborItems(user)) {
      throw new Error('Solo el Administrador puede editar mano de obra o servicios.');
    }
    const validationError = validateLaborInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.laborItems.find((item) => item.id === laborItemId);
    if (!existing) {
      throw new Error('Registro de mano de obra o servicio no encontrado.');
    }

    const clean = normalizeLaborFields(input);
    const nextPrefix = getLaborCodePrefix(clean.category);
    const keepsSamePrefix = existing.code.toUpperCase().startsWith(`${nextPrefix}-`);
    const code = keepsSamePrefix
      ? existing.code
      : generateNextLaborCode(
          clean.category,
          snapshot.laborItems.filter((item) => item.id !== existing.id).map((item) => item.code),
        );

    const updated: LaborItem = {
      ...existing,
      code,
      name: clean.name,
      unit: clean.unit,
      category: clean.category,
      defaultYield: clean.defaultYield,
      unitPrice: clean.unitPrice,
      notes: clean.notes,
      updatedAt: nowIso(),
    };

    return this.repo.saveLaborItem(updated, `Mano de obra actualizada: ${updated.code}`);
  }

  async deleteLaborItem(user: Profile, laborItemId: string): Promise<void> {
    if (!canManageLaborItems(user)) {
      throw new Error('Solo el Administrador puede eliminar mano de obra o servicios.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.laborItems.find((item) => item.id === laborItemId);
    if (!existing) {
      throw new Error('Registro de mano de obra o servicio no encontrado.');
    }
    await this.repo.deleteLaborItem(laborItemId, `Registro ${existing.code} eliminado`);
  }
}

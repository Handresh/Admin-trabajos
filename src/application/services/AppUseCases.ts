import { DEFAULT_TAX_PERCENT, getTodayISO, roundCLP } from '@/domain/currency';
import {
  calculateApuTotals,
  generateNextApuCode,
  normalizeApuCategoryPrefix,
  sortApusByCodeDesc,
  validateApuInput,
} from '@/domain/apuCalculator';
import {
  planApusImport,
  planEquipmentImport,
  planLaborImport,
  planMaterialsImport,
  type ApuImportRow,
  type EquipmentImportRow,
  type LaborImportRow,
  type MaterialImportRow,
} from '@/domain/catalogExcelHelpers';
import {
  getClientDisplayName,
  normalizeClientFields,
  validateClientInput,
} from '@/domain/clientHelpers';
import {
  collectUnreferencedPaths,
  mergeUniqueAttachments,
  normalizeAttachments,
} from '@/domain/documentHelpers';
import {
  calculateTaxBreakdown,
  validateFinanceObligationInput,
  validateFinanceRecurringInput,
  validateFinanceTransactionInput,
} from '@/domain/financeHelpers';
import {
  generateNextLaborCode,
  getLaborCodePrefix,
  normalizeLaborFields,
  validateLaborInput,
} from '@/domain/laborHelpers';
import {
  computeNextStockQuantity,
  computeRevertedStockQuantity,
  generateNextStockCode,
  getStockCodePrefix,
  normalizeStockItemFields,
  STOCK_MOVEMENT_TYPE_LABELS,
  validateStockItemInput,
  validateStockMovementInput,
} from '@/domain/logisticsHelpers';
import {
  generateNextEquipmentCode,
  normalizeEquipmentFields,
  validateEquipmentInput,
} from '@/domain/equipmentHelpers';
import {
  generateNextMaterialCode,
  normalizeMaterialFields,
  validateMaterialInput,
} from '@/domain/materialHelpers';
import { isRemoteSessionExpired } from '@/domain/sessionHelpers';
import { compareDescDate, sortMostRecentFirst } from '@/domain/sorting';
import {
  canConvertQuoteToProject,
  canCreateClient,
  canCreateDirectProject,
  canCreateQuote,
  canCreateQuoteVersion,
  canDeleteClient,
  canDeleteProject,
  canDeleteQuote,
  canDeleteStockMovement,
  canEditClient,
  canEditCompanySettings,
  canEditProjectDetails,
  canEditQuote,
  canManageApus,
  canManageEquipmentItems,
  canManageLaborItems,
  canManageMaterials,
  canManageFinance,
  canManageStock,
  canManageTeam,
  canRecordStockEntry,
  canRecordStockMovement,
  canUpdateProjectWork,
  canViewFinance,
  canViewProject,
  canViewProjectBudget,
  canViewQuote,
  canViewStockMovement,
  isAdmin,
} from '@/domain/permissions';
import {
  createEmptyProjectEstimates,
  deriveEstimatesFromQuote,
  normalizeInvoiceRef,
  normalizeProjectEstimates,
  resolveProjectEstimates,
  validateProjectExpenseInput,
} from '@/domain/projectEconomy';
import {
  calculateProjectProgress,
  calculateQuoteTotals,
  getTaskPlannedQuantity,
  getTaskUnit,
  roundTaskQuantity,
  sortProjectTasks,
} from '@/domain/quoteCalculator';
import {
  generateNextNewQuoteNumber,
  generateNextQuoteVersion,
  getQuoteFamilyKey,
} from '@/domain/quoteVersioning';
import type {
  Apu,
  ApuInput,
  Client,
  ClientInput,
  CompanySettings,
  ConvertQuoteToProjectInput,
  CreateProfileInput,
  EquipmentItem,
  EquipmentItemInput,
  FinanceObligation,
  FinanceObligationInput,
  FinanceObligationPaymentInput,
  FinanceObligationStatus,
  FinanceRecurringExpense,
  FinanceRecurringExpenseInput,
  FinanceTransaction,
  FinanceTransactionInput,
  LaborItem,
  LaborItemInput,
  Material,
  MaterialInput,
  Profile,
  Project,
  ProjectEconomyEstimates,
  ProjectExpense,
  ProjectExpenseInput,
  ProjectInput,
  ProjectNote,
  ProjectStatus,
  ProjectTask,
  ProjectTaskInput,
  Quote,
  QuoteInput,
  QuoteStatus,
  SessionAppName,
  StockItem,
  StockItemInput,
  StockMovement,
  StockMovementInput,
  UpdateProjectTaskProgressInput,
  UserRole,
  WorkspaceSnapshot,
  WorkspaceSyncScope,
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

  private collectRemainingDocumentPaths(
    snapshot: WorkspaceSnapshot,
    opts?: {
      excludeQuoteIds?: Set<string>;
      excludeProjectIds?: Set<string>;
      extraPaths?: string[];
    },
  ): string[] {
    const paths: string[] = [];
    for (const q of snapshot.quotes) {
      if (opts?.excludeQuoteIds?.has(q.id)) continue;
      for (const a of q.attachments ?? []) {
        if (a.storagePath) paths.push(a.storagePath);
      }
    }
    for (const p of snapshot.projects) {
      if (opts?.excludeProjectIds?.has(p.id)) continue;
      for (const a of p.attachments ?? []) {
        if (a.storagePath) paths.push(a.storagePath);
      }
    }
    if (opts?.extraPaths) {
      paths.push(...opts.extraPaths);
    }
    return paths;
  }

  private collectRemainingReceiptPaths(
    snapshot: WorkspaceSnapshot,
    opts?: {
      excludeProjectIds?: Set<string>;
      excludeExpenseIds?: Set<string>;
      excludeAdvanceIds?: Set<string>;
      excludeFinanceTxIds?: Set<string>;
      extraPaths?: string[];
    },
  ): string[] {
    const paths: string[] = [];
    for (const p of snapshot.projects) {
      if (opts?.excludeProjectIds?.has(p.id)) continue;
      for (const exp of p.expenses ?? []) {
        if (opts?.excludeExpenseIds?.has(exp.id)) continue;
        if (exp.receiptPath) paths.push(exp.receiptPath);
      }
      for (const adv of p.advances ?? []) {
        if (opts?.excludeAdvanceIds?.has(adv.id)) continue;
        if (adv.receiptPath) paths.push(adv.receiptPath);
      }
    }
    for (const lp of snapshot.logisticsPurchases ?? []) {
      if (lp.receiptPath) paths.push(lp.receiptPath);
    }
    for (const tx of snapshot.financeTransactions ?? []) {
      if (opts?.excludeFinanceTxIds?.has(tx.id)) continue;
      if (tx.receiptPath) paths.push(tx.receiptPath);
    }
    if (opts?.extraPaths) {
      paths.push(...opts.extraPaths);
    }
    return paths;
  }

  private async cleanupOrphanedStorageFiles(
    bucket: 'documents' | 'receipts',
    candidatePaths: string[],
    remainingPaths: string[],
  ): Promise<void> {
    if (!this.repo.deleteStorageFiles || candidatePaths.length === 0) return;
    const toRemove = collectUnreferencedPaths(candidatePaths, remainingPaths);
    if (toRemove.length === 0) return;
    try {
      await this.repo.deleteStorageFiles(bucket, toRemove);
    } catch {
      // Limpieza best-effort para no afectar el flujo principal
    }
  }

  private projectVisibleWorkspace(user: Profile, snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
    const canSeeBudgets = canViewProjectBudget(user);

    const visibleQuotes = sortMostRecentFirst(
      snapshot.quotes.filter((quote) => canViewQuote(user, quote)),
    ).map((quote) => {
      if (canSeeBudgets) return quote;
      const cleanTotals = calculateQuoteTotals(
        quote.items,
        quote.discountPercent,
        quote.taxPercent,
        0,
      );
      return {
        ...quote,
        subtotal: cleanTotals.subtotal,
        profitMarginPercent: 0,
        profitAmount: 0,
        discountAmount: cleanTotals.discountAmount,
        netTotal: cleanTotals.netTotal,
        taxAmount: cleanTotals.taxAmount,
        total: cleanTotals.total,
      };
    });
    const visibleProjects = sortMostRecentFirst(
      snapshot.projects.filter((project) => canViewProject(user, project)),
    ).map((project) => {
      const orderedBase: Project = {
        ...project,
        tasks: sortProjectTasks(project.tasks),
        notes: sortMostRecentFirst(project.notes),
        expenses: sortMostRecentFirst(project.expenses, (e) => e.date),
        advances: sortMostRecentFirst(project.advances, (a) => a.date),
        attachments: [...(project.attachments ?? [])].sort((a, b) =>
          compareDescDate(a.uploadedAt, b.uploadedAt),
        ),
      };
      return canSeeBudgets
        ? orderedBase
        : {
            ...orderedBase,
            budgetAmount: null,
            budgetEstimates: createEmptyProjectEstimates(),
            expenses: [],
            advances: [],
          };
    });

    const visibleProjectIds = new Set(visibleProjects.map((project) => project.id));
    const visibleStockMovements = sortMostRecentFirst(
      snapshot.stockMovements.filter((movement) =>
        canViewStockMovement(user, movement, visibleProjectIds),
      ),
      (m) => m.movementDate,
    );

    const canSeeFinance = canViewFinance(user);

    return {
      company: snapshot.company,
      profiles: sortMostRecentFirst(snapshot.profiles),
      clients: sortMostRecentFirst(snapshot.clients),
      quotes: visibleQuotes,
      projects: visibleProjects,
      apus: sortApusByCodeDesc(snapshot.apus),
      materials: sortMostRecentFirst(snapshot.materials),
      equipmentItems: sortMostRecentFirst(snapshot.equipmentItems ?? []),
      laborItems: sortMostRecentFirst(snapshot.laborItems),
      stockItems: sortMostRecentFirst(snapshot.stockItems),
      stockMovements: visibleStockMovements,
      logisticsPurchases: canSeeFinance
        ? sortMostRecentFirst(snapshot.logisticsPurchases, (lp) => lp.date)
        : [],
      financeTransactions: canSeeFinance
        ? sortMostRecentFirst(snapshot.financeTransactions, (tx) => tx.txDate)
        : [],
      financeObligations: canSeeFinance
        ? sortMostRecentFirst(snapshot.financeObligations, (o) => o.issueDate)
        : [],
      financeRecurringExpenses: canSeeFinance
        ? sortMostRecentFirst(snapshot.financeRecurringExpenses)
        : [],
      activeSessions: canManageTeam(user)
        ? [...(snapshot.activeSessions ?? [])]
            .filter((s) => !isRemoteSessionExpired(s.lastSeenAt))
            .sort((a, b) => compareDescDate(a.startedAt, b.startedAt))
        : [],
    };
  }

  async getVisibleWorkspace(user: Profile): Promise<WorkspaceSnapshot> {
    const snapshot = await this.repo.getSnapshot();
    return this.projectVisibleWorkspace(user, snapshot);
  }

  async getVisibleWorkspaceForScopes(
    user: Profile,
    scopes: WorkspaceSyncScope[],
  ): Promise<WorkspaceSnapshot> {
    const snapshot =
      scopes.length > 0 && this.repo.getPartialSnapshot
        ? await this.repo.getPartialSnapshot(scopes)
        : await this.repo.getSnapshot();
    return this.projectVisibleWorkspace(user, snapshot);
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
    const clientId = input.clientId.trim();
    if (!clientId) {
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
    const quoteId = createId();
    const quoteNumber =
      this.repo.mode === 'supabase'
        ? 'AUTO'
        : generateNextNewQuoteNumber(snapshot.quotes.map((q) => q.quoteNumber));

    const quote: Quote = {
      id: quoteId,
      quoteNumber,
      clientId,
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
      advancePercent: Math.min(
        100,
        Math.max(
          0,
          input.advancePercent !== undefined && Number.isFinite(Number(input.advancePercent))
            ? Number(input.advancePercent)
            : snapshot.company.defaultAdvancePercent ?? 40,
        ),
      ),
      estimatedDuration: (
        input.estimatedDuration ?? snapshot.company.defaultEstimatedDuration ?? ''
      ).trim(),
      notes: input.notes.trim(),
      createdBy: user.id,
      approvedBy: null,
      convertedProjectId: null,
      versionGroupId: quoteId,
      versionNumber: 1,
      parentQuoteId: null,
      attachments: normalizeAttachments(input.attachments),
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    const actionText = submitForReview
      ? `Presupuesto ${quote.quoteNumber} enviado a revisión`
      : `Nuevo borrador ${quote.quoteNumber}`;
    return this.repo.saveQuote(quote, actionText);
  }

  async createQuoteVersion(
    user: Profile,
    sourceQuoteId: string,
    input: QuoteInput,
    submitForReview = false,
  ): Promise<Quote> {
    if (!canCreateQuote(user)) {
      throw new Error('No tienes permisos para crear nuevas versiones de cotizaciones.');
    }
    const snapshot = await this.repo.getSnapshot();
    const sourceQuote = snapshot.quotes.find((q) => q.id === sourceQuoteId);
    if (!sourceQuote) {
      throw new Error('Cotización de origen no encontrada.');
    }
    if (!canViewQuote(user, sourceQuote)) {
      throw new Error('No tienes permisos para versionar esta cotización.');
    }
    if (!canCreateQuoteVersion(user, sourceQuote)) {
      throw new Error(
        'Solo se puede crear una nueva versión a partir de una cotización rechazada.',
      );
    }

    const title = input.title.trim();
    if (!title) {
      throw new Error('El título del presupuesto es obligatorio.');
    }
    const clientId = input.clientId.trim();
    if (!clientId) {
      throw new Error('Debes seleccionar un cliente.');
    }

    const taxPercent = isAdmin(user)
      ? input.taxPercent ?? sourceQuote.taxPercent ?? DEFAULT_TAX_PERCENT
      : sourceQuote.taxPercent ?? DEFAULT_TAX_PERCENT;
    const profitMarginPercent = isAdmin(user)
      ? input.profitMarginPercent ?? 0
      : 0;

    const totals = calculateQuoteTotals(
      input.items,
      input.discountPercent,
      taxPercent,
      profitMarginPercent,
    );
    if (totals.itemsWithSubtotal.length === 0) {
      throw new Error('Agrega al menos un ítem al presupuesto.');
    }

    const { versionGroupId, versionNumber, quoteNumber } =
      this.repo.mode === 'supabase'
        ? {
            versionGroupId: getQuoteFamilyKey(sourceQuote),
            versionNumber: Math.max(1, (sourceQuote.versionNumber || 1) + 1),
            quoteNumber: 'AUTO',
          }
        : generateNextQuoteVersion(sourceQuote, snapshot.quotes);
    const timestamp = nowIso();
    const status: QuoteStatus = submitForReview ? 'en_revision' : 'borrador';

    const newVersion: Quote = {
      id: createId(),
      quoteNumber,
      clientId,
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
      advancePercent: Math.min(
        100,
        Math.max(
          0,
          input.advancePercent !== undefined && Number.isFinite(Number(input.advancePercent))
            ? Number(input.advancePercent)
            : sourceQuote.advancePercent ?? snapshot.company.defaultAdvancePercent ?? 40,
        ),
      ),
      estimatedDuration: (
        input.estimatedDuration ?? sourceQuote.estimatedDuration ?? snapshot.company.defaultEstimatedDuration ?? ''
      ).trim(),
      notes: input.notes.trim(),
      createdBy: user.id,
      approvedBy: null,
      convertedProjectId: null,
      versionGroupId,
      versionNumber,
      parentQuoteId: sourceQuote.id,
      attachments: normalizeAttachments(input.attachments ?? sourceQuote.attachments),
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    const actionText = submitForReview
      ? `Nueva versión ${newVersion.quoteNumber} enviada a revisión`
      : `Nueva versión ${newVersion.quoteNumber} creada`;
    return this.repo.saveQuote(newVersion, actionText);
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
    const clientId = input.clientId.trim();
    if (!clientId) {
      throw new Error('Debes seleccionar un cliente.');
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
      clientId,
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
      advancePercent: Math.min(
        100,
        Math.max(
          0,
          input.advancePercent !== undefined && Number.isFinite(Number(input.advancePercent))
            ? Number(input.advancePercent)
            : existing.advancePercent ?? 40,
        ),
      ),
      estimatedDuration: (input.estimatedDuration ?? existing.estimatedDuration ?? '').trim(),
      notes: input.notes.trim(),
      attachments:
        input.attachments !== undefined
          ? normalizeAttachments(input.attachments)
          : existing.attachments ?? [],
      updatedAt: nowIso(),
    };

    const savedQuote = await this.repo.saveQuote(
      updated,
      `Presupuesto ${updated.quoteNumber} actualizado`,
    );

    const extraDocPaths: string[] = (savedQuote.attachments ?? [])
      .map((a) => a.storagePath)
      .filter(Boolean);
    let linkedProjectIdToExclude: string | undefined;

    if (savedQuote.convertedProjectId) {
      const linkedProject = snapshot.projects.find(
        (p) => p.id === savedQuote.convertedProjectId,
      );
      if (linkedProject) {
        linkedProjectIdToExclude = linkedProject.id;
        const resolved = resolveProjectEstimates(linkedProject, savedQuote, snapshot.apus);
        const previousQuoteKeys = new Set(
          (existing.attachments ?? []).map((a) => a.storagePath || a.id),
        );
        const newlyAddedQuoteAttachments = (savedQuote.attachments ?? []).filter(
          (a) => !previousQuoteKeys.has(a.storagePath || a.id),
        );
        const mergedAttachments =
          newlyAddedQuoteAttachments.length > 0
            ? mergeUniqueAttachments(
                linkedProject.attachments ?? [],
                newlyAddedQuoteAttachments,
              )
            : linkedProject.attachments ?? [];
        const attachmentsChanged =
          mergedAttachments.length !== (linkedProject.attachments ?? []).length;
        for (const a of mergedAttachments) {
          if (a.storagePath) extraDocPaths.push(a.storagePath);
        }
        if (resolved.source === 'quote_apus' || attachmentsChanged) {
          await this.repo.saveProject(
            {
              ...linkedProject,
              ...(resolved.source === 'quote_apus'
                ? {
                    budgetAmount: savedQuote.total,
                    budgetEstimates: resolved.estimates,
                  }
                : {}),
              attachments: mergedAttachments,
              updatedAt: nowIso(),
            },
            `Economía y documentos de ${linkedProject.projectNumber} sincronizados desde ${savedQuote.quoteNumber}`,
          );
        }
      }
    }

    if (input.attachments !== undefined) {
      const oldDocPaths = (existing.attachments ?? []).map((a) => a.storagePath);
      const excludeProjectIds = linkedProjectIdToExclude
        ? new Set([linkedProjectIdToExclude])
        : undefined;
      await this.cleanupOrphanedStorageFiles(
        'documents',
        oldDocPaths,
        this.collectRemainingDocumentPaths(snapshot, {
          excludeQuoteIds: new Set([quoteId]),
          excludeProjectIds,
          extraPaths: extraDocPaths,
        }),
      );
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
    const isDemo = this.repo.environment === 'demo';
    if (!canDeleteQuote(user, existing, this.repo.environment)) {
      throw new Error(
        isDemo
          ? 'Solo el Administrador puede eliminar presupuestos.'
          : 'No puedes eliminar este presupuesto (solo Admin y sin proyecto asociado).',
      );
    }

    const linkedProjects = snapshot.projects.filter(
      (p) => p.id === existing.convertedProjectId || p.quoteId === existing.id,
    );

    if (!isDemo) {
      if (linkedProjects.length > 0) {
        throw new Error('No puedes eliminar un presupuesto con proyecto asociado.');
      }
      await this.repo.deleteQuote(quoteId, `Presupuesto ${existing.quoteNumber} eliminado`);
      await this.cleanupOrphanedStorageFiles(
        'documents',
        (existing.attachments ?? []).map((a) => a.storagePath),
        this.collectRemainingDocumentPaths(snapshot, {
          excludeQuoteIds: new Set([quoteId]),
        }),
      );
      return;
    }

    let deletedTxCount = 0;
    let deletedOblCount = 0;
    const deletedProjectIds = new Set<string>();
    const deletedFinanceTxIds = new Set<string>();
    const candidateDocPaths: string[] = (existing.attachments ?? []).map((a) => a.storagePath);
    const candidateReceiptPaths: string[] = [];

    for (const project of linkedProjects) {
      deletedProjectIds.add(project.id);
      for (const a of project.attachments ?? []) {
        if (a.storagePath) candidateDocPaths.push(a.storagePath);
      }
      for (const exp of project.expenses ?? []) {
        if (exp.receiptPath) candidateReceiptPaths.push(exp.receiptPath);
      }
      for (const adv of project.advances ?? []) {
        if (adv.receiptPath) candidateReceiptPaths.push(adv.receiptPath);
      }

      const projectObligations = (snapshot.financeObligations ?? []).filter(
        (o) => o.projectId === project.id,
      );
      const obligationIds = new Set(projectObligations.map((o) => o.id));
      const projectTransactions = (snapshot.financeTransactions ?? []).filter(
        (tx) =>
          tx.projectId === project.id ||
          (tx.obligationId !== null && obligationIds.has(tx.obligationId)),
      );

      for (const tx of projectTransactions) {
        deletedFinanceTxIds.add(tx.id);
        if (tx.receiptPath) candidateReceiptPaths.push(tx.receiptPath);
        await this.repo.deleteFinanceTransaction(
          tx.id,
          `Movimiento financiero eliminado junto a ${project.projectNumber}`,
        );
        deletedTxCount += 1;
      }

      for (const obl of projectObligations) {
        await this.repo.deleteFinanceObligation(
          obl.id,
          `Obligación financiera eliminada junto a ${project.projectNumber}`,
        );
        deletedOblCount += 1;
      }

      await this.repo.deleteProject(
        project.id,
        `Proyecto ${project.projectNumber} eliminado junto a ${existing.quoteNumber}`,
      );
    }

    const summaryParts: string[] = [];
    if (linkedProjects.length > 0) {
      summaryParts.push(`${linkedProjects.length} proyecto(s)`);
    }
    if (deletedTxCount > 0) {
      summaryParts.push(`${deletedTxCount} movimiento(s) de Finanzas`);
    }
    if (deletedOblCount > 0) {
      summaryParts.push(`${deletedOblCount} cobro(s)/pago(s) de Finanzas`);
    }
    const summary =
      summaryParts.length > 0
        ? `Presupuesto ${existing.quoteNumber} eliminado junto con ${summaryParts.join(', ')}`
        : `Presupuesto ${existing.quoteNumber} eliminado`;

    await this.repo.deleteQuote(quoteId, summary);

    await this.cleanupOrphanedStorageFiles(
      'documents',
      candidateDocPaths,
      this.collectRemainingDocumentPaths(snapshot, {
        excludeQuoteIds: new Set([quoteId]),
        excludeProjectIds: deletedProjectIds,
      }),
    );
    await this.cleanupOrphanedStorageFiles(
      'receipts',
      candidateReceiptPaths,
      this.collectRemainingReceiptPaths(snapshot, {
        excludeProjectIds: deletedProjectIds,
        excludeFinanceTxIds: deletedFinanceTxIds,
      }),
    );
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
    const projectNumber =
      this.repo.mode === 'supabase'
        ? 'AUTO'
        : nextCorrelativeNumber(
            'PROY',
            snapshot.projects.map((p) => p.projectNumber),
          );

    const tasks: ProjectTask[] = input.importItemsAsTasks
      ? quote.items.map((item, index) => {
          const plannedQuantity =
            Number.isFinite(item.quantity) && item.quantity > 0
              ? roundTaskQuantity(item.quantity)
              : 1;
          return {
            id: createId(),
            title: item.description,
            unit: item.unit?.trim() || 'Unid',
            plannedQuantity,
            executedQuantity: 0,
            position: index,
            completed: false,
            createdAt: timestamp,
          };
        })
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
      attachments: normalizeAttachments(quote.attachments),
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
      .map((t, index) => {
        const plannedQuantity =
          t.plannedQuantity !== undefined &&
          Number.isFinite(t.plannedQuantity) &&
          t.plannedQuantity > 0
            ? roundTaskQuantity(t.plannedQuantity)
            : 1;
        const executedQuantity =
          t.executedQuantity !== undefined &&
          Number.isFinite(t.executedQuantity) &&
          t.executedQuantity >= 0
            ? roundTaskQuantity(Math.min(plannedQuantity, t.executedQuantity))
            : Boolean(t.completed)
              ? plannedQuantity
              : 0;
        const completed = executedQuantity >= plannedQuantity - 1e-6;
        return {
          id: createId(),
          title: t.title.trim(),
          unit: t.unit?.trim() || 'Unid',
          plannedQuantity,
          executedQuantity,
          position: t.position ?? index,
          completed,
          createdAt: timestamp,
        };
      });

    const project: Project = {
      id: createId(),
      projectNumber:
        this.repo.mode === 'supabase'
          ? 'AUTO'
          : nextCorrelativeNumber(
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
      budgetAmount:
        input.budgetAmount !== null && Number.isFinite(input.budgetAmount)
          ? roundCLP(Math.max(0, input.budgetAmount))
          : null,
      budgetEstimates: normalizeProjectEstimates(input.budgetEstimates),
      expenses: [],
      advances: [],
      progress: calculateProjectProgress(tasks, 0),
      assignedUserIds: [...new Set(input.assignedUserIds)],
      tasks,
      notes: [],
      attachments: normalizeAttachments(input.attachments),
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

    if (input.title !== undefined && !input.title.trim()) {
      throw new Error('El título del proyecto es obligatorio.');
    }
    if (input.clientId !== undefined && !input.clientId) {
      throw new Error('Debes seleccionar un cliente.');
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
      budgetAmount:
        input.budgetAmount !== undefined
          ? input.budgetAmount !== null && Number.isFinite(input.budgetAmount)
            ? roundCLP(Math.max(0, input.budgetAmount))
            : null
          : existing.budgetAmount,
      assignedUserIds:
        input.assignedUserIds !== undefined
          ? [...new Set(input.assignedUserIds)]
          : existing.assignedUserIds,
      attachments:
        input.attachments !== undefined
          ? normalizeAttachments(input.attachments)
          : existing.attachments ?? [],
      updatedAt: nowIso(),
    };

    const savedProject = await this.repo.saveProject(
      updated,
      `Proyecto ${updated.projectNumber} actualizado`,
    );

    if (input.attachments !== undefined) {
      await this.cleanupOrphanedStorageFiles(
        'documents',
        (existing.attachments ?? []).map((a) => a.storagePath),
        this.collectRemainingDocumentPaths(snapshot, {
          excludeProjectIds: new Set([projectId]),
          extraPaths: (savedProject.attachments ?? []).map((a) => a.storagePath),
        }),
      );
    }

    return savedProject;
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
      date: input.date || getTodayISO(),
      documentRef: input.documentRef.trim(),
      createdBy: user.id,
      createdAt: timestamp,
    };

    const updated: Project = {
      ...existing,
      expenses: [expense, ...(existing.expenses ?? [])],
      updatedAt: timestamp,
    };

    if (this.repo.addProjectExpense) {
      await this.repo.addProjectExpense(projectId, expense, timestamp);
      return updated;
    }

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

    const targetExpense = (existing.expenses ?? []).find((e) => e.id === expenseId);
    const updatedAt = nowIso();
    const updated: Project = {
      ...existing,
      expenses: (existing.expenses ?? []).filter((e) => e.id !== expenseId),
      updatedAt,
    };

    const result = this.repo.deleteProjectExpense
      ? (await this.repo.deleteProjectExpense(projectId, expenseId, updatedAt), updated)
      : await this.repo.saveProject(updated, `Gasto eliminado en ${updated.projectNumber}`);

    if (targetExpense?.receiptPath) {
      await this.cleanupOrphanedStorageFiles(
        'receipts',
        [targetExpense.receiptPath],
        this.collectRemainingReceiptPaths(snapshot, {
          excludeExpenseIds: new Set([expenseId]),
        }),
      );
    }

    return result;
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

    const targetAdvance = (existing.advances ?? []).find((a) => a.id === advanceId);
    const updatedAt = nowIso();
    const updated: Project = {
      ...existing,
      advances: (existing.advances ?? []).filter((a) => a.id !== advanceId),
      updatedAt,
    };

    const result = this.repo.deleteProjectAdvance
      ? (await this.repo.deleteProjectAdvance(projectId, advanceId, updatedAt), updated)
      : await this.repo.saveProject(updated, `Abono eliminado en ${updated.projectNumber}`);

    if (targetAdvance?.receiptPath) {
      await this.cleanupOrphanedStorageFiles(
        'receipts',
        [targetAdvance.receiptPath],
        this.collectRemainingReceiptPaths(snapshot, {
          excludeAdvanceIds: new Set([advanceId]),
        }),
      );
    }

    return result;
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

    if (this.repo.updateProjectStatus) {
      await this.repo.updateProjectStatus(
        projectId,
        status,
        updated.progress,
        updated.updatedAt,
      );
      return updated;
    }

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

    const targetTask = existing.tasks.find((task) => task.id === taskId);
    if (!targetTask) {
      throw new Error('Tarea no encontrada.');
    }

    const nextCompleted = !targetTask.completed;
    const planned = getTaskPlannedQuantity(targetTask);
    const tasks = existing.tasks.map((task) =>
      task.id === taskId
        ? {
            ...task,
            completed: nextCompleted,
            executedQuantity: nextCompleted ? planned : 0,
          }
        : task,
    );
    const nextProgress = calculateProjectProgress(tasks, existing.progress);
    const updatedAt = nowIso();
    const updated: Project = {
      ...existing,
      tasks,
      progress: nextProgress,
      updatedAt,
    };

    if (this.repo.toggleProjectTask) {
      await this.repo.toggleProjectTask(projectId, taskId, nextCompleted, nextProgress, updatedAt);
      return updated;
    }

    return this.repo.saveProject(
      updated,
      `${user.fullName} actualizó tareas en ${updated.projectNumber}`,
    );
  }

  async addProjectTask(
    user: Profile,
    projectId: string,
    input: string | ProjectTaskInput,
  ): Promise<Project> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }
    if (!canUpdateProjectWork(user, existing)) {
      throw new Error('No tienes permisos para agregar partidas en este proyecto.');
    }

    const rawTitle = typeof input === 'string' ? input : input.title;
    const cleanTitle = rawTitle.trim();
    if (!cleanTitle) {
      throw new Error('La descripción de la partida no puede estar vacía.');
    }

    const rawUnit = typeof input === 'string' ? 'Unid' : input.unit ?? 'Unid';
    const cleanUnit = rawUnit.trim() || 'Unid';

    let plannedQuantity = 1;
    if (typeof input !== 'string' && input.plannedQuantity !== undefined) {
      if (!Number.isFinite(input.plannedQuantity) || input.plannedQuantity <= 0) {
        throw new Error('La cubicación debe ser un número mayor a 0.');
      }
      plannedQuantity = roundTaskQuantity(input.plannedQuantity);
      if (plannedQuantity <= 0) {
        throw new Error('La cubicación debe ser un número mayor a 0.');
      }
    }

    const nextPosition =
      existing.tasks.reduce(
        (max, task, idx) =>
          Math.max(
            max,
            task.position !== undefined && Number.isFinite(task.position)
              ? task.position
              : idx,
          ),
        -1,
      ) + 1;

    const updatedAt = nowIso();
    const newTask: ProjectTask = {
      id: createId(),
      title: cleanTitle,
      unit: cleanUnit,
      plannedQuantity,
      executedQuantity: 0,
      position: nextPosition,
      completed: false,
      createdAt: updatedAt,
    };
    const tasks: ProjectTask[] = sortProjectTasks([...existing.tasks, newTask]);
    const nextProgress = calculateProjectProgress(tasks, existing.progress);

    const updated: Project = {
      ...existing,
      tasks,
      progress: nextProgress,
      updatedAt,
    };

    if (this.repo.addProjectTask) {
      await this.repo.addProjectTask(projectId, newTask, nextProgress, updatedAt);
      return updated;
    }

    return this.repo.saveProject(
      updated,
      `Nueva partida en ${updated.projectNumber}: ${cleanTitle}`,
    );
  }

  async updateProjectTaskProgress(
    user: Profile,
    projectId: string,
    taskId: string,
    input: UpdateProjectTaskProgressInput,
  ): Promise<Project> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.projects.find((p) => p.id === projectId);
    if (!existing) {
      throw new Error('Proyecto no encontrado.');
    }
    if (!canUpdateProjectWork(user, existing)) {
      throw new Error('No tienes permisos para actualizar partidas en este proyecto.');
    }

    const targetTask = existing.tasks.find((task) => task.id === taskId);
    if (!targetTask) {
      throw new Error('Partida no encontrada.');
    }

    const currentPlanned = getTaskPlannedQuantity(targetTask);
    const currentUnit = getTaskUnit(targetTask);
    const currentTitle = targetTask.title;

    const nextTitle = input.title !== undefined ? input.title.trim() : currentTitle;
    const nextUnit = input.unit !== undefined ? input.unit.trim() || 'Unid' : currentUnit;
    const nextPlannedRaw =
      input.plannedQuantity !== undefined ? input.plannedQuantity : currentPlanned;

    const metadataChanged =
      nextTitle !== currentTitle ||
      nextUnit !== currentUnit ||
      Math.abs(roundTaskQuantity(nextPlannedRaw) - currentPlanned) > 1e-6;

    if (metadataChanged && !canEditProjectDetails(user)) {
      throw new Error('Solo el Administrador puede modificar la cubicación o datos de la partida.');
    }

    if (!nextTitle) {
      throw new Error('La descripción de la partida no puede estar vacía.');
    }
    if (!Number.isFinite(nextPlannedRaw) || nextPlannedRaw <= 0) {
      throw new Error('La cubicación total debe ser un número mayor a 0.');
    }
    if (!Number.isFinite(input.executedQuantity) || input.executedQuantity < 0) {
      throw new Error('La cantidad ejecutada debe ser un número mayor o igual a 0.');
    }

    const cleanPlanned = roundTaskQuantity(nextPlannedRaw);
    if (cleanPlanned <= 0) {
      throw new Error('La cubicación total debe ser un número mayor a 0.');
    }
    const cleanExecuted = roundTaskQuantity(
      Math.min(cleanPlanned, Math.max(0, input.executedQuantity)),
    );
    const nextCompleted = cleanExecuted >= cleanPlanned - 1e-6;

    const updatedTask: ProjectTask = {
      ...targetTask,
      title: nextTitle,
      unit: nextUnit,
      plannedQuantity: cleanPlanned,
      executedQuantity: cleanExecuted,
      completed: nextCompleted,
    };

    const tasks = sortProjectTasks(
      existing.tasks.map((task) => (task.id === taskId ? updatedTask : task)),
    );
    const nextProgress = calculateProjectProgress(tasks, existing.progress);
    const updatedAt = nowIso();
    const updated: Project = {
      ...existing,
      tasks,
      progress: nextProgress,
      updatedAt,
    };

    if (this.repo.updateProjectTaskProgress) {
      await this.repo.updateProjectTaskProgress(projectId, updatedTask, nextProgress, updatedAt);
      return updated;
    }

    return this.repo.saveProject(
      updated,
      `${user.fullName} actualizó avance de partida en ${updated.projectNumber}`,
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
    const nextProgress = calculateProjectProgress(tasks, existing.progress);
    const updatedAt = nowIso();
    const updated: Project = {
      ...existing,
      tasks,
      progress: nextProgress,
      updatedAt,
    };

    if (this.repo.deleteProjectTask) {
      await this.repo.deleteProjectTask(projectId, taskId, nextProgress, updatedAt);
      return updated;
    }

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

    const updatedAt = nowIso();
    const note: ProjectNote = {
      id: createId(),
      authorId: user.id,
      authorName: user.fullName,
      content: cleanContent,
      createdAt: updatedAt,
    };

    const updated: Project = {
      ...existing,
      notes: [note, ...existing.notes],
      updatedAt,
    };

    if (this.repo.addProjectNote) {
      await this.repo.addProjectNote(projectId, note, updatedAt);
      return updated;
    }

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

    await this.cleanupOrphanedStorageFiles(
      'documents',
      (existing.attachments ?? []).map((a) => a.storagePath),
      this.collectRemainingDocumentPaths(snapshot, {
        excludeProjectIds: new Set([projectId]),
      }),
    );
    await this.cleanupOrphanedStorageFiles(
      'receipts',
      [
        ...(existing.expenses ?? []).map((e) => e.receiptPath ?? ''),
        ...(existing.advances ?? []).map((a) => a.receiptPath ?? ''),
      ],
      this.collectRemainingReceiptPaths(snapshot, {
        excludeProjectIds: new Set([projectId]),
      }),
    );
  }

  async createTeamMember(user: Profile, input: CreateProfileInput): Promise<Profile> {
    if (!canManageTeam(user)) {
      throw new Error('Solo el Administrador puede agregar usuarios.');
    }
    if (!this.repo.createProfile) {
      throw new Error('No se encontró soporte para crear usuarios en este entorno.');
    }

    const fullName = input.fullName.trim();
    const email = input.email.trim().toLowerCase();
    const password = input.password ?? '';
    if (!fullName) {
      throw new Error('El nombre completo es obligatorio.');
    }
    if (!email || !email.includes('@')) {
      throw new Error('Ingresa un correo electrónico válido.');
    }
    if (this.repo.mode === 'supabase' && password.length < 6) {
      throw new Error('La contraseña inicial debe tener al menos 6 caracteres.');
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

    return this.repo.createProfile(
      newProfile,
      `Nuevo usuario: ${newProfile.fullName}`,
      password,
    );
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

    const updated = await this.repo.updateProfile(
      { ...target, active: !target.active },
      `Estado de ${target.fullName} actualizado`,
    );

    if (target.active) {
      await this.repo.forceReleaseUserSession?.(targetUserId);
    }

    return updated;
  }

  async forceReleaseUserSession(
    user: Profile,
    targetUserId: string,
    appName?: SessionAppName,
  ): Promise<void> {
    if (!canManageTeam(user)) {
      throw new Error('Solo el Administrador puede cerrar sesiones remotas.');
    }
    const snapshot = await this.repo.getSnapshot();
    const target = snapshot.profiles.find((p) => p.id === targetUserId);
    if (!target) {
      throw new Error('Usuario no encontrado.');
    }
    await this.repo.forceReleaseUserSession?.(targetUserId, appName);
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

    const quoteById = new Map(snapshot.quotes.map((q) => [q.id, q]));
    for (const project of snapshot.projects) {
      if (!project.quoteId) continue;
      const linkedQuote = quoteById.get(project.quoteId);
      if (!linkedQuote) continue;
      const usesApu = linkedQuote.items.some(
        (item) =>
          item.apuId === existing.id ||
          (item.apuCode && item.apuCode.trim().toLowerCase() === existing.code.trim().toLowerCase()),
      );
      if (!usesApu) continue;
      const est = project.budgetEstimates;
      const allZero =
        est.mano_obra === 0 &&
        est.materiales === 0 &&
        est.maquinarias_herramientas === 0 &&
        est.servicios === 0;
      if (allZero) {
        const frozenEstimates = deriveEstimatesFromQuote(linkedQuote, snapshot.apus);
        await this.repo.saveProject(
          {
            ...project,
            budgetEstimates: frozenEstimates,
            updatedAt: nowIso(),
          },
          `Estimados históricos congelados en ${project.projectNumber} antes de eliminar ${existing.code}`,
        );
      }
    }

    await this.repo.deleteApu(apuId, `APU ${existing.code} eliminado`);
  }

  async importApus(
    user: Profile,
    rows: ApuImportRow[],
  ): Promise<{ updated: number; created: number; total: number }> {
    if (!canManageApus(user)) {
      throw new Error('Solo el Administrador puede importar APUs desde Excel.');
    }
    const snapshot = await this.repo.getSnapshot();
    const plan = planApusImport(
      rows,
      snapshot.apus,
      {
        materials: snapshot.materials,
        equipmentItems: snapshot.equipmentItems ?? [],
        laborItems: snapshot.laborItems,
      },
      user.id,
      nowIso(),
      createId,
    );
    if (plan.items.length === 0) {
      throw new Error('No hay APUs válidos para importar.');
    }

    const summary = `Excel APUs: ${plan.toUpdateCount} actualizado(s), ${plan.toCreateCount} nuevo(s)`;
    const updatedApuCodes = new Set<string>();
    const updatedApuIds = new Set<string>();
    const nextApusMap = new Map(snapshot.apus.map((a) => [a.id, a]));

    for (const item of plan.items) {
      const saved = await this.repo.saveApu(item.entity, summary);
      nextApusMap.set(saved.id, saved);
      if (item.action === 'update') {
        updatedApuIds.add(saved.id);
        updatedApuCodes.add(saved.code.trim().toLowerCase());
        if (item.previousCode) {
          updatedApuCodes.add(item.previousCode.trim().toLowerCase());
        }
      }
    }

    if (updatedApuIds.size > 0) {
      const nextApus = Array.from(nextApusMap.values());
      const quoteById = new Map(snapshot.quotes.map((q) => [q.id, q]));

      for (const project of snapshot.projects) {
        if (!project.quoteId) continue;
        const linkedQuote = quoteById.get(project.quoteId);
        if (!linkedQuote) continue;

        const usesUpdatedApu = linkedQuote.items.some(
          (item) =>
            (item.apuId && updatedApuIds.has(item.apuId)) ||
            (item.apuCode && updatedApuCodes.has(item.apuCode.trim().toLowerCase())),
        );
        if (!usesUpdatedApu) continue;

        await this.repo.saveProject(
          {
            ...project,
            budgetEstimates: deriveEstimatesFromQuote(linkedQuote, nextApus),
            updatedAt: nowIso(),
          },
          `Estimados de ${project.projectNumber} actualizados por importación Excel de APUs`,
        );
      }
    }

    return {
      updated: plan.toUpdateCount,
      created: plan.toCreateCount,
      total: plan.items.length,
    };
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

  async createEquipmentItem(
    user: Profile,
    input: EquipmentItemInput,
  ): Promise<EquipmentItem> {
    if (!canManageEquipmentItems(user)) {
      throw new Error('Solo el Administrador puede crear equipos o herramientas.');
    }
    const validationError = validateEquipmentInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const clean = normalizeEquipmentFields(input);
    const snapshot = await this.repo.getSnapshot();
    const code = generateNextEquipmentCode(
      clean.category,
      (snapshot.equipmentItems ?? []).map((item) => item.code),
    );

    const timestamp = nowIso();
    const item: EquipmentItem = {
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

    return this.repo.saveEquipmentItem(
      item,
      `Nuevo equipo guardado: ${item.code} — ${item.name}`,
    );
  }

  async updateEquipmentItem(
    user: Profile,
    equipmentItemId: string,
    input: EquipmentItemInput,
  ): Promise<EquipmentItem> {
    if (!canManageEquipmentItems(user)) {
      throw new Error('Solo el Administrador puede editar equipos o herramientas.');
    }
    const validationError = validateEquipmentInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const snapshot = await this.repo.getSnapshot();
    const existingItems = snapshot.equipmentItems ?? [];
    const existing = existingItems.find((item) => item.id === equipmentItemId);
    if (!existing) {
      throw new Error('Equipo o herramienta no encontrado.');
    }

    const clean = normalizeEquipmentFields(input);
    const nextPrefix = normalizeApuCategoryPrefix(clean.category);
    const keepsSamePrefix = existing.code.toUpperCase().startsWith(`EQP-${nextPrefix}-`);
    const code = keepsSamePrefix
      ? existing.code
      : generateNextEquipmentCode(
          clean.category,
          existingItems.filter((item) => item.id !== existing.id).map((item) => item.code),
        );

    const updated: EquipmentItem = {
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

    return this.repo.saveEquipmentItem(updated, `Equipo actualizado: ${updated.code}`);
  }

  async deleteEquipmentItem(user: Profile, equipmentItemId: string): Promise<void> {
    if (!canManageEquipmentItems(user)) {
      throw new Error('Solo el Administrador puede eliminar equipos o herramientas.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = (snapshot.equipmentItems ?? []).find(
      (item) => item.id === equipmentItemId,
    );
    if (!existing) {
      throw new Error('Equipo o herramienta no encontrado.');
    }
    await this.repo.deleteEquipmentItem(
      equipmentItemId,
      `Equipo ${existing.code} eliminado`,
    );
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

  async importMaterials(
    user: Profile,
    rows: MaterialImportRow[],
  ): Promise<{ updated: number; created: number; total: number }> {
    if (!canManageMaterials(user)) {
      throw new Error('Solo el Administrador puede importar materiales desde Excel.');
    }
    const snapshot = await this.repo.getSnapshot();
    const plan = planMaterialsImport(rows, snapshot.materials, user.id, nowIso(), createId);
    if (plan.items.length === 0) {
      throw new Error('No hay registros válidos para importar.');
    }
    const entities = plan.items.map((item) => item.entity);
    const summary = `Excel materiales: ${plan.toUpdateCount} actualizado(s), ${plan.toCreateCount} nuevo(s)`;
    if (this.repo.saveMaterialsBatch) {
      await this.repo.saveMaterialsBatch(entities, summary);
    } else {
      for (const entity of entities) {
        await this.repo.saveMaterial(entity, summary);
      }
    }
    return {
      updated: plan.toUpdateCount,
      created: plan.toCreateCount,
      total: plan.items.length,
    };
  }

  async importEquipmentItems(
    user: Profile,
    rows: EquipmentImportRow[],
  ): Promise<{ updated: number; created: number; total: number }> {
    if (!canManageEquipmentItems(user)) {
      throw new Error('Solo el Administrador puede importar equipos desde Excel.');
    }
    const snapshot = await this.repo.getSnapshot();
    const plan = planEquipmentImport(
      rows,
      snapshot.equipmentItems ?? [],
      user.id,
      nowIso(),
      createId,
    );
    if (plan.items.length === 0) {
      throw new Error('No hay registros válidos para importar.');
    }
    const entities = plan.items.map((item) => item.entity);
    const summary = `Excel equipos: ${plan.toUpdateCount} actualizado(s), ${plan.toCreateCount} nuevo(s)`;
    if (this.repo.saveEquipmentItemsBatch) {
      await this.repo.saveEquipmentItemsBatch(entities, summary);
    } else {
      for (const entity of entities) {
        await this.repo.saveEquipmentItem(entity, summary);
      }
    }
    return {
      updated: plan.toUpdateCount,
      created: plan.toCreateCount,
      total: plan.items.length,
    };
  }

  async importLaborItems(
    user: Profile,
    rows: LaborImportRow[],
  ): Promise<{ updated: number; created: number; total: number }> {
    if (!canManageLaborItems(user)) {
      throw new Error('Solo el Administrador puede importar mano de obra desde Excel.');
    }
    const snapshot = await this.repo.getSnapshot();
    const plan = planLaborImport(rows, snapshot.laborItems, user.id, nowIso(), createId);
    if (plan.items.length === 0) {
      throw new Error('No hay registros válidos para importar.');
    }
    const entities = plan.items.map((item) => item.entity);
    const summary = `Excel mano de obra: ${plan.toUpdateCount} actualizado(s), ${plan.toCreateCount} nuevo(s)`;
    if (this.repo.saveLaborItemsBatch) {
      await this.repo.saveLaborItemsBatch(entities, summary);
    } else {
      for (const entity of entities) {
        await this.repo.saveLaborItem(entity, summary);
      }
    }
    return {
      updated: plan.toUpdateCount,
      created: plan.toCreateCount,
      total: plan.items.length,
    };
  }

  async createStockItem(user: Profile, input: StockItemInput): Promise<StockItem> {
    if (!canManageStock(user)) {
      throw new Error('Solo el Administrador puede agregar insumos al stock.');
    }
    const validationError = validateStockItemInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const clean = normalizeStockItemFields(input);
    const snapshot = await this.repo.getSnapshot();
    const code = generateNextStockCode(
      clean.category,
      snapshot.stockItems.map((item) => item.code),
    );

    const timestamp = nowIso();
    const item: StockItem = {
      id: createId(),
      code,
      name: clean.name,
      category: clean.category,
      unit: clean.unit,
      quantity: clean.quantity,
      minStock: clean.minStock,
      location: clean.location,
      notes: clean.notes,
      createdBy: user.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    return this.repo.saveStockItem(item, `Nuevo ítem en stock: ${item.code} — ${item.name}`);
  }

  async updateStockItem(
    user: Profile,
    stockItemId: string,
    input: StockItemInput,
  ): Promise<StockItem> {
    if (!canManageStock(user)) {
      throw new Error('Solo el Administrador puede editar insumos del stock.');
    }
    const validationError = validateStockItemInput(input);
    if (validationError) {
      throw new Error(validationError);
    }

    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.stockItems.find((item) => item.id === stockItemId);
    if (!existing) {
      throw new Error('Insumo no encontrado en el stock.');
    }

    const clean = normalizeStockItemFields(input);
    const nextPrefix = getStockCodePrefix(clean.category);
    const keepsSamePrefix = existing.code.toUpperCase().startsWith(`${nextPrefix}-`);
    const code = keepsSamePrefix
      ? existing.code
      : generateNextStockCode(
          clean.category,
          snapshot.stockItems.filter((item) => item.id !== existing.id).map((item) => item.code),
        );

    const updated: StockItem = {
      ...existing,
      code,
      name: clean.name,
      category: clean.category,
      unit: clean.unit,
      quantity: clean.quantity,
      minStock: clean.minStock,
      location: clean.location,
      notes: clean.notes,
      updatedAt: nowIso(),
    };

    return this.repo.saveStockItem(updated, `Stock actualizado: ${updated.code} — ${updated.name}`);
  }

  async deleteStockItem(user: Profile, stockItemId: string): Promise<void> {
    if (!canManageStock(user)) {
      throw new Error('Solo el Administrador puede eliminar insumos del stock.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.stockItems.find((item) => item.id === stockItemId);
    if (!existing) {
      throw new Error('Insumo no encontrado en el stock.');
    }
    const hasMovements = snapshot.stockMovements.some((m) => m.stockItemId === stockItemId);
    if (hasMovements) {
      throw new Error(
        'No se puede eliminar un insumo que ya tiene movimientos registrados. Anula sus movimientos primero.',
      );
    }
    await this.repo.deleteStockItem(stockItemId, `Insumo ${existing.code} eliminado del stock`);
  }

  async recordStockMovement(
    user: Profile,
    input: StockMovementInput,
  ): Promise<StockMovement> {
    if (!canRecordStockMovement(user)) {
      throw new Error('No tienes permisos para registrar movimientos de stock.');
    }
    if (input.movementType === 'ingreso' && !canRecordStockEntry(user)) {
      throw new Error('Solo el Administrador puede registrar ingresos directos a bodega.');
    }

    const snapshot = await this.repo.getSnapshot();
    const existingItem = snapshot.stockItems.find((item) => item.id === input.stockItemId);

    const effectiveWithdrawnByUserId = isAdmin(user) ? input.withdrawnByUserId : user.id;
    const normalizedInput: StockMovementInput = {
      ...input,
      projectId: input.movementType === 'ingreso' ? null : input.projectId || null,
      withdrawnByUserId: effectiveWithdrawnByUserId,
      movementDate: input.movementDate.trim(),
      notes: input.notes.trim(),
      quantity: Number.isFinite(input.quantity) ? Number(input.quantity.toFixed(3)) : 0,
    };

    const validationError = validateStockMovementInput(normalizedInput, existingItem);
    if (validationError) {
      throw new Error(validationError);
    }
    if (!existingItem) {
      throw new Error('Insumo no encontrado en el stock.');
    }

    const targetUser = snapshot.profiles.find(
      (profile) => profile.id === normalizedInput.withdrawnByUserId && profile.active,
    );
    if (!targetUser) {
      throw new Error('El usuario responsable seleccionado no existe o está inactivo.');
    }

    let projectLabel = '';
    if (normalizedInput.projectId) {
      const project = snapshot.projects.find((p) => p.id === normalizedInput.projectId);
      if (!project) {
        throw new Error('El proyecto seleccionado no existe.');
      }
      if (!isAdmin(user) && !canViewProject(user, project)) {
        throw new Error('No tienes permisos para registrar movimientos en este proyecto.');
      }
      projectLabel = ` → ${project.projectNumber}`;
    }

    const timestamp = nowIso();
    const nextQuantity = computeNextStockQuantity(
      existingItem.quantity,
      normalizedInput.movementType,
      normalizedInput.quantity,
    );

    const updatedItem: StockItem = {
      ...existingItem,
      quantity: nextQuantity,
      updatedAt: timestamp,
    };

    const movement: StockMovement = {
      id: createId(),
      stockItemId: existingItem.id,
      movementType: normalizedInput.movementType,
      quantity: normalizedInput.quantity,
      projectId: normalizedInput.projectId,
      withdrawnByUserId: targetUser.id,
      movementDate: normalizedInput.movementDate,
      notes: normalizedInput.notes,
      createdBy: user.id,
      createdAt: timestamp,
    };

    const typeLabel = STOCK_MOVEMENT_TYPE_LABELS[movement.movementType];
    return this.repo.recordStockMovement(
      movement,
      updatedItem,
      `${typeLabel}: ${movement.quantity} ${existingItem.unit} de ${existingItem.name} (${targetUser.fullName}${projectLabel})`,
    );
  }

  async deleteStockMovement(user: Profile, movementId: string): Promise<void> {
    if (!canDeleteStockMovement(user)) {
      throw new Error('Solo el Administrador puede anular movimientos de stock.');
    }
    const snapshot = await this.repo.getSnapshot();
    const movement = snapshot.stockMovements.find((m) => m.id === movementId);
    if (!movement) {
      throw new Error('Movimiento no encontrado.');
    }
    const stockItem = snapshot.stockItems.find((item) => item.id === movement.stockItemId);
    if (!stockItem) {
      throw new Error('Insumo asociado al movimiento no encontrado.');
    }

    const revertedItem: StockItem = {
      ...stockItem,
      quantity: computeRevertedStockQuantity(
        stockItem.quantity,
        movement.movementType,
        movement.quantity,
      ),
      updatedAt: nowIso(),
    };

    await this.repo.deleteStockMovement(
      movementId,
      revertedItem,
      `Movimiento anulado: ${stockItem.code} (${movement.quantity} ${stockItem.unit})`,
    );
  }

  async createFinanceTransaction(
    user: Profile,
    input: FinanceTransactionInput,
  ): Promise<FinanceTransaction> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede registrar movimientos financieros.');
    }
    const validationError = validateFinanceTransactionInput(input);
    if (validationError) throw new Error(validationError);

    const tax = calculateTaxBreakdown(input.amount, input.documentType, DEFAULT_TAX_PERCENT, false);
    const timestamp = nowIso();
    const tx: FinanceTransaction = {
      id: createId(),
      txType: input.txType,
      category: input.category,
      description: input.description.trim(),
      amount: tax.totalAmount,
      txDate: input.txDate,
      paymentMethod: input.paymentMethod,
      documentType: input.documentType,
      documentRef: input.documentRef.trim(),
      netAmount: input.netAmount !== undefined && input.netAmount > 0 ? roundCLP(input.netAmount) : tax.netAmount,
      taxAmount: input.taxAmount !== undefined && input.taxAmount > 0 ? roundCLP(input.taxAmount) : tax.taxAmount,
      counterparty: input.counterparty.trim(),
      projectId: input.projectId || null,
      obligationId: null,
      recurringId: null,
      receiptPath: input.receiptPath ?? '',
      notes: input.notes.trim(),
      createdBy: user.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    return this.repo.saveFinanceTransaction(tx, `Movimiento financiero: ${tx.description}`);
  }

  async updateFinanceTransaction(
    user: Profile,
    txId: string,
    input: FinanceTransactionInput,
  ): Promise<FinanceTransaction> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede editar movimientos financieros.');
    }
    const validationError = validateFinanceTransactionInput(input);
    if (validationError) throw new Error(validationError);

    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.financeTransactions.find((t) => t.id === txId);
    if (!existing) throw new Error('Movimiento financiero no encontrado.');

    const tax = calculateTaxBreakdown(input.amount, input.documentType, DEFAULT_TAX_PERCENT, false);
    let nextNetAmount = tax.netAmount;
    let nextTaxAmount = tax.taxAmount;
    if (input.documentType === 'factura') {
      if (input.netAmount !== undefined || input.taxAmount !== undefined) {
        nextNetAmount =
          input.netAmount !== undefined && input.netAmount >= 0
            ? roundCLP(input.netAmount)
            : tax.netAmount;
        nextTaxAmount =
          input.taxAmount !== undefined && input.taxAmount >= 0
            ? roundCLP(input.taxAmount)
            : tax.taxAmount;
      } else if (
        existing.documentType === 'factura' &&
        existing.amount === tax.totalAmount &&
        (existing.netAmount > 0 || existing.taxAmount > 0)
      ) {
        nextNetAmount = existing.netAmount;
        nextTaxAmount = existing.taxAmount;
      }
    }

    const updatedAt = nowIso();
    const updated: FinanceTransaction = {
      ...existing,
      txType: input.txType,
      category: input.category,
      description: input.description.trim(),
      amount: tax.totalAmount,
      txDate: input.txDate,
      paymentMethod: input.paymentMethod,
      documentType: input.documentType,
      documentRef: input.documentRef.trim(),
      netAmount: nextNetAmount,
      taxAmount: nextTaxAmount,
      counterparty: input.counterparty.trim(),
      projectId: input.projectId || null,
      receiptPath: input.receiptPath ?? existing.receiptPath ?? '',
      notes: input.notes.trim(),
      updatedAt,
    };

    const linkedObligation = existing.obligationId
      ? snapshot.financeObligations.find((o) => o.id === existing.obligationId)
      : undefined;
    if (linkedObligation && updated.amount !== existing.amount) {
      const nextPaid = Math.max(
        0,
        roundCLP(linkedObligation.paidAmount + (updated.amount - existing.amount)),
      );
      if (nextPaid > linkedObligation.totalAmount) {
        throw new Error(
          `El monto editado supera el total de la obligación asociada ($${linkedObligation.totalAmount.toLocaleString('es-CL')}).`,
        );
      }
      const nextStatus: FinanceObligationStatus =
        linkedObligation.status === 'anulada'
          ? 'anulada'
          : nextPaid >= linkedObligation.totalAmount
            ? 'pagada'
            : nextPaid > 0
              ? 'parcial'
              : 'pendiente';
      const savedTx = await this.repo.saveFinanceTransaction(
        updated,
        `Movimiento actualizado: ${updated.description}`,
      );
      await this.repo.saveFinanceObligation(
        {
          ...linkedObligation,
          paidAmount: nextPaid,
          status: nextStatus,
          updatedAt,
        },
        `Saldo recalculado en ${linkedObligation.title}`,
      );
      if (existing.receiptPath && existing.receiptPath !== savedTx.receiptPath) {
        await this.cleanupOrphanedStorageFiles(
          'receipts',
          [existing.receiptPath],
          this.collectRemainingReceiptPaths(snapshot, {
            excludeFinanceTxIds: new Set([txId]),
            extraPaths: savedTx.receiptPath ? [savedTx.receiptPath] : [],
          }),
        );
      }
      return savedTx;
    }

    const savedTx = await this.repo.saveFinanceTransaction(
      updated,
      `Movimiento actualizado: ${updated.description}`,
    );
    if (existing.receiptPath && existing.receiptPath !== savedTx.receiptPath) {
      await this.cleanupOrphanedStorageFiles(
        'receipts',
        [existing.receiptPath],
        this.collectRemainingReceiptPaths(snapshot, {
          excludeFinanceTxIds: new Set([txId]),
          extraPaths: savedTx.receiptPath ? [savedTx.receiptPath] : [],
        }),
      );
    }
    return savedTx;
  }

  async deleteFinanceTransaction(user: Profile, txId: string): Promise<void> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede eliminar movimientos financieros.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.financeTransactions.find((t) => t.id === txId);
    await this.repo.deleteFinanceTransaction(txId, 'Movimiento financiero eliminado');

    if (existing?.receiptPath) {
      await this.cleanupOrphanedStorageFiles(
        'receipts',
        [existing.receiptPath],
        this.collectRemainingReceiptPaths(snapshot, {
          excludeFinanceTxIds: new Set([txId]),
        }),
      );
    }

    if (existing?.obligationId) {
      const linkedObligation = snapshot.financeObligations.find(
        (o) => o.id === existing.obligationId,
      );
      if (linkedObligation) {
        const nextPaid = Math.max(0, roundCLP(linkedObligation.paidAmount - existing.amount));
        const nextStatus: FinanceObligationStatus =
          linkedObligation.status === 'anulada'
            ? 'anulada'
            : nextPaid >= linkedObligation.totalAmount
              ? 'pagada'
              : nextPaid > 0
                ? 'parcial'
                : 'pendiente';
        await this.repo.saveFinanceObligation(
          {
            ...linkedObligation,
            paidAmount: nextPaid,
            status: nextStatus,
            updatedAt: nowIso(),
          },
          `Saldo recalculado tras eliminar pago en ${linkedObligation.title}`,
        );
      }
    }
  }

  async createFinanceObligation(
    user: Profile,
    input: FinanceObligationInput,
  ): Promise<FinanceObligation> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede registrar cobros o pagos pendientes.');
    }
    const validationError = validateFinanceObligationInput(input);
    if (validationError) throw new Error(validationError);

    if (input.direction === 'por_pagar' && input.documentType === 'factura') {
      const normRef = normalizeInvoiceRef(input.documentRef);
      if (normRef) {
        const snapshot = await this.repo.getSnapshot();
        const normCounterparty = input.counterparty.trim().toLowerCase();
        const duplicate = snapshot.financeObligations.find((o) => {
          if (o.direction !== 'por_pagar' || o.status === 'anulada') return false;
          if (o.documentType !== 'factura') return false;
          if (normalizeInvoiceRef(o.documentRef) !== normRef) return false;
          const existingCp = o.counterparty.trim().toLowerCase();
          if (!normCounterparty || !existingCp) return true;
          return existingCp === normCounterparty;
        });
        if (duplicate) {
          throw new Error(
            `Ya existe una cuenta por pagar activa para la factura ${input.documentRef.trim()}.`,
          );
        }
      }
    }

    const tax = calculateTaxBreakdown(
      input.totalAmount,
      input.documentType,
      DEFAULT_TAX_PERCENT,
      false,
    );
    const timestamp = nowIso();
    const obligation: FinanceObligation = {
      id: createId(),
      direction: input.direction,
      title: input.title.trim(),
      counterparty: input.counterparty.trim(),
      clientId: input.clientId || null,
      projectId: input.projectId || null,
      category: input.category,
      documentType: input.documentType,
      documentRef: input.documentRef.trim(),
      totalAmount: tax.totalAmount,
      paidAmount: 0,
      netAmount: tax.netAmount,
      taxAmount: tax.taxAmount,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      status: 'pendiente',
      notes: input.notes.trim(),
      createdBy: user.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    return this.repo.saveFinanceObligation(
      obligation,
      `${obligation.direction === 'por_cobrar' ? 'Cuenta por cobrar' : 'Cuenta por pagar'}: ${obligation.title}`,
    );
  }

  async updateFinanceObligation(
    user: Profile,
    obligationId: string,
    input: FinanceObligationInput,
  ): Promise<FinanceObligation> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede editar cobros o pagos.');
    }
    const validationError = validateFinanceObligationInput(input);
    if (validationError) throw new Error(validationError);

    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.financeObligations.find((o) => o.id === obligationId);
    if (!existing) throw new Error('Registro no encontrado.');

    const tax = calculateTaxBreakdown(
      input.totalAmount,
      input.documentType,
      DEFAULT_TAX_PERCENT,
      false,
    );
    if (tax.totalAmount < existing.paidAmount) {
      throw new Error(
        `El monto total no puede ser menor al monto ya pagado ($${roundCLP(existing.paidAmount).toLocaleString('es-CL')}).`,
      );
    }
    const nextStatus: FinanceObligationStatus =
      existing.status === 'anulada'
        ? 'anulada'
        : existing.paidAmount >= tax.totalAmount
          ? 'pagada'
          : existing.paidAmount > 0
            ? 'parcial'
            : 'pendiente';

    const updated: FinanceObligation = {
      ...existing,
      direction: input.direction,
      title: input.title.trim(),
      counterparty: input.counterparty.trim(),
      clientId: input.clientId || null,
      projectId: input.projectId || null,
      category: input.category,
      documentType: input.documentType,
      documentRef: input.documentRef.trim(),
      totalAmount: tax.totalAmount,
      netAmount: tax.netAmount,
      taxAmount: tax.taxAmount,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      status: nextStatus,
      notes: input.notes.trim(),
      updatedAt: nowIso(),
    };

    return this.repo.saveFinanceObligation(updated, `Registro actualizado: ${updated.title}`);
  }

  async registerObligationPayment(
    user: Profile,
    obligationId: string,
    input: FinanceObligationPaymentInput,
  ): Promise<FinanceObligation> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede registrar pagos.');
    }
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.financeObligations.find((o) => o.id === obligationId);
    if (!existing) throw new Error('Registro no encontrado.');
    if (existing.status === 'pagada' || existing.status === 'anulada') {
      throw new Error('Este registro ya no tiene saldo pendiente.');
    }

    const pending = Math.max(0, roundCLP(existing.totalAmount - existing.paidAmount));
    const payAmount = roundCLP(input.amount);
    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      throw new Error('El monto del pago debe ser mayor a 0.');
    }
    if (payAmount > pending) {
      throw new Error(`El monto supera el saldo pendiente ($${pending.toLocaleString('es-CL')}).`);
    }

    const timestamp = nowIso();
    const nextPaid = existing.paidAmount + payAmount;
    const nextStatus: FinanceObligationStatus =
      nextPaid >= existing.totalAmount ? 'pagada' : 'parcial';

    const updatedObl: FinanceObligation = {
      ...existing,
      paidAmount: nextPaid,
      status: nextStatus,
      updatedAt: timestamp,
    };

    const tx: FinanceTransaction = {
      id: createId(),
      txType: existing.direction === 'por_cobrar' ? 'ingreso' : 'egreso',
      category: existing.direction === 'por_cobrar' ? 'pago_cliente' : 'pago_proveedor',
      description: `${nextStatus === 'pagada' ? 'Pago total' : 'Abono parcial'}: ${existing.title}`,
      amount: payAmount,
      txDate: input.paymentDate || getTodayISO(),
      paymentMethod: input.paymentMethod,
      documentType: existing.documentType,
      documentRef: existing.documentRef,
      netAmount: 0,
      taxAmount: 0,
      counterparty: existing.counterparty,
      projectId: existing.projectId,
      obligationId: existing.id,
      recurringId: null,
      receiptPath: '',
      notes: input.notes.trim(),
      createdBy: user.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    await this.repo.saveFinanceTransaction(tx, `Movimiento generado por pago: ${existing.title}`);
    return this.repo.saveFinanceObligation(
      updatedObl,
      `Pago registrado en ${existing.title}`,
    );
  }

  async deleteFinanceObligation(user: Profile, obligationId: string): Promise<void> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede eliminar cobros o pagos.');
    }
    const snapshot = await this.repo.getSnapshot();
    await this.repo.deleteFinanceObligation(obligationId, 'Registro de cobro/pago eliminado');

    if (this.repo.mode === 'local') {
      const linkedTransactions = snapshot.financeTransactions.filter(
        (tx) => tx.obligationId === obligationId,
      );
      const updatedAt = nowIso();
      for (const tx of linkedTransactions) {
        await this.repo.saveFinanceTransaction(
          { ...tx, obligationId: null, updatedAt },
          `Movimiento desvinculado de obligación eliminada`,
        );
      }
    }
  }

  async createFinanceRecurringExpense(
    user: Profile,
    input: FinanceRecurringExpenseInput,
  ): Promise<FinanceRecurringExpense> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede gestionar gastos fijos.');
    }
    const validationError = validateFinanceRecurringInput(input);
    if (validationError) throw new Error(validationError);

    const timestamp = nowIso();
    const item: FinanceRecurringExpense = {
      id: createId(),
      name: input.name.trim(),
      category: input.category,
      amount: roundCLP(input.amount),
      dayOfMonth: input.dayOfMonth,
      paymentMethod: input.paymentMethod,
      documentType: input.documentType,
      counterparty: input.counterparty.trim(),
      active: input.active,
      notes: input.notes.trim(),
      createdBy: user.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    return this.repo.saveFinanceRecurringExpense(item, `Gasto fijo creado: ${item.name}`);
  }

  async updateFinanceRecurringExpense(
    user: Profile,
    itemId: string,
    input: FinanceRecurringExpenseInput,
  ): Promise<FinanceRecurringExpense> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede editar gastos fijos.');
    }
    const validationError = validateFinanceRecurringInput(input);
    if (validationError) throw new Error(validationError);

    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.financeRecurringExpenses.find((r) => r.id === itemId);
    if (!existing) throw new Error('Gasto fijo no encontrado.');

    const updated: FinanceRecurringExpense = {
      ...existing,
      name: input.name.trim(),
      category: input.category,
      amount: roundCLP(input.amount),
      dayOfMonth: input.dayOfMonth,
      paymentMethod: input.paymentMethod,
      documentType: input.documentType,
      counterparty: input.counterparty.trim(),
      active: input.active,
      notes: input.notes.trim(),
      updatedAt: nowIso(),
    };

    return this.repo.saveFinanceRecurringExpense(updated, `Gasto fijo actualizado: ${updated.name}`);
  }

  async deleteFinanceRecurringExpense(user: Profile, itemId: string): Promise<void> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede eliminar gastos fijos.');
    }
    await this.repo.deleteFinanceRecurringExpense(itemId, 'Gasto fijo eliminado');
  }

  async applyMonthlyRecurringExpenses(user: Profile, monthKey: string): Promise<number> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede cargar gastos fijos del mes.');
    }
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      throw new Error('Selecciona un mes válido.');
    }

    const snapshot = await this.repo.getSnapshot();
    const activeItems = snapshot.financeRecurringExpenses.filter((item) => item.active);
    let createdCount = 0;

    for (const item of activeItems) {
      const alreadyLoaded = snapshot.financeTransactions.some(
        (tx) => tx.recurringId === item.id && tx.txDate.startsWith(monthKey),
      );
      if (alreadyLoaded) continue;

      const day = String(Math.min(28, Math.max(1, item.dayOfMonth))).padStart(2, '0');
      const tax = calculateTaxBreakdown(item.amount, item.documentType, DEFAULT_TAX_PERCENT, false);
      const timestamp = nowIso();
      const tx: FinanceTransaction = {
        id: createId(),
        txType: 'egreso',
        category: item.category,
        description: `${item.name} (${monthKey})`,
        amount: tax.totalAmount,
        txDate: `${monthKey}-${day}`,
        paymentMethod: item.paymentMethod,
        documentType: item.documentType,
        documentRef: '',
        netAmount: tax.netAmount,
        taxAmount: tax.taxAmount,
        counterparty: item.counterparty,
        projectId: null,
        obligationId: null,
        recurringId: item.id,
        receiptPath: '',
        notes: item.notes,
        createdBy: user.id,
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      await this.repo.saveFinanceTransaction(tx, `Gasto fijo pagado: ${item.name}`);
      createdCount += 1;
    }

    return createdCount;
  }

  async paySingleRecurringExpense(
    user: Profile,
    recurringId: string,
    monthKey: string,
    receiptPath = '',
  ): Promise<FinanceTransaction> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede pagar gastos fijos.');
    }
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      throw new Error('Selecciona un mes válido.');
    }

    const snapshot = await this.repo.getSnapshot();
    const item = snapshot.financeRecurringExpenses.find((r) => r.id === recurringId);
    if (!item) {
      throw new Error('Gasto fijo no encontrado.');
    }

    const cleanReceipt = receiptPath.trim();
    const existingTx = snapshot.financeTransactions.find(
      (tx) => tx.recurringId === recurringId && tx.txDate.startsWith(monthKey),
    );

    if (existingTx) {
      if (cleanReceipt) {
        const updated: FinanceTransaction = {
          ...existingTx,
          receiptPath: cleanReceipt,
          updatedAt: nowIso(),
        };
        return this.repo.saveFinanceTransaction(
          updated,
          `Comprobante adjuntado: ${item.name}`,
        );
      }
      throw new Error('Este gasto fijo ya fue pagado en este mes.');
    }

    const day = String(Math.min(28, Math.max(1, item.dayOfMonth))).padStart(2, '0');
    const tax = calculateTaxBreakdown(item.amount, item.documentType, DEFAULT_TAX_PERCENT, false);
    const timestamp = nowIso();
    const tx: FinanceTransaction = {
      id: createId(),
      txType: 'egreso',
      category: item.category,
      description: `${item.name} (${monthKey})`,
      amount: tax.totalAmount,
      txDate: `${monthKey}-${day}`,
      paymentMethod: item.paymentMethod,
      documentType: item.documentType,
      documentRef: '',
      netAmount: tax.netAmount,
      taxAmount: tax.taxAmount,
      counterparty: item.counterparty,
      projectId: null,
      obligationId: null,
      recurringId: item.id,
      receiptPath: cleanReceipt,
      notes: item.notes,
      createdBy: user.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    return this.repo.saveFinanceTransaction(tx, `Gasto fijo pagado: ${item.name}`);
  }

  async attachFinanceTransactionReceipt(
    user: Profile,
    txId: string,
    receiptPath: string,
  ): Promise<FinanceTransaction> {
    if (!canManageFinance(user)) {
      throw new Error('Solo el Administrador puede adjuntar comprobantes.');
    }
    const cleanReceipt = receiptPath.trim();
    if (!cleanReceipt) {
      throw new Error('No se recibió una ruta de comprobante válida.');
    }

    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.financeTransactions.find((tx) => tx.id === txId);
    if (!existing) {
      throw new Error('Movimiento financiero no encontrado.');
    }

    const updated: FinanceTransaction = {
      ...existing,
      receiptPath: cleanReceipt,
      updatedAt: nowIso(),
    };

    const savedTx = await this.repo.saveFinanceTransaction(
      updated,
      `Comprobante adjuntado: ${existing.description}`,
    );

    if (existing.receiptPath && existing.receiptPath !== cleanReceipt) {
      await this.cleanupOrphanedStorageFiles(
        'receipts',
        [existing.receiptPath],
        this.collectRemainingReceiptPaths(snapshot, {
          excludeFinanceTxIds: new Set([txId]),
          extraPaths: [cleanReceipt],
        }),
      );
    }

    return savedTx;
  }
}

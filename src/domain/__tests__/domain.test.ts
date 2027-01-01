import { describe, expect, it } from 'vitest';
import {
  parseApusExcelRows,
  parseEquipmentExcelRows,
  parseLaborExcelRows,
  parseMaterialsExcelRows,
  planApusImport,
  planEquipmentImport,
  planLaborImport,
  planMaterialsImport,
} from '../catalogExcelHelpers';
import { compareDescDate, sortMostRecentFirst } from '../sorting';
import {
  buildQuotePdfDocument,
  needsPageBreak,
  paginateTextLines,
} from '../../infrastructure/pdf/quotePdfGenerator';
import {
  buildProjectSuppliesPdfDocument,
  buildProjectSuppliesPdfFilename,
} from '../../infrastructure/pdf/projectSuppliesPdfGenerator';
import {
  generateNextEquipmentCode,
  normalizeEquipmentFields,
  searchEquipmentItems,
  validateEquipmentInput,
} from '../equipmentHelpers';
import {
  calculateProjectSupplies,
  ceilSupplyQuantity,
  findLatestApprovedProjectQuote,
  formatProjectSuppliesPlainText,
} from '../projectSupplies';
import {
  buildQuoteTableRows,
  DEFAULT_QUOTE_TERMS_TEMPLATE,
  DEFAULT_TRANSFER_INFO,
  formatPdfCLP,
  formatPdfDate,
  formatPdfQuantity,
  parseQuoteTerms,
} from '../quotePdfHelpers';
import {
  doesTableChangeRequireAuthCheck,
  MUTATION_SYNC_SCOPES,
  tablesToWorkspaceScopes,
} from '../realtimeScopes';
import {
  formatActiveSessionConflictMessage,
  isRemoteSessionExpired,
  isSessionConflictMessage,
  isSessionInactiveExpired,
  parseDeviceLabel,
  SESSION_EXPIRED_MESSAGE,
  SESSION_INACTIVITY_TIMEOUT_MS,
  SESSION_REVOKED_MESSAGE,
} from '../sessionHelpers';
import {
  DEFAULT_TAX_PERCENT,
  formatCLP,
  formatCLPInput,
  formatLocalDateISO,
  getCurrentMonthISO,
  getTodayISO,
  isoTimestampToLocalDate,
  parseCLPInput,
  roundCLP,
  stripCLPDigits,
} from '../currency';
import {
  canApproveOrRejectQuote,
  canConvertQuoteToProject,
  canCreateQuoteVersion,
  canDeleteQuote,
  canDeleteStockMovement,
  canEditClient,
  canEditQuote,
  canManageApus,
  canManageFinance,
  canManageLaborItems,
  canManageMaterials,
  canManageStock,
  canRecordStockEntry,
  canRecordStockMovement,
  canViewApus,
  canViewFinance,
  canViewLaborItems,
  canViewLogistics,
  canViewMaterials,
  canViewProject,
  canViewProjectBudget,
  canViewQuote,
  canViewStockMovement,
} from '../permissions';
import {
  generateNextNewQuoteNumber,
  generateNextQuoteVersion,
  getQuoteVersions,
  groupQuotesByLatestVersion,
  parseQuoteNumber,
} from '../quoteVersioning';
import {
  collectUnreferencedPaths,
  formatFileSize,
  getDocumentKind,
  isSafeLocalDataUrl,
  isSafeStoragePath,
  mergeUniqueAttachments,
  validateDocumentFile,
} from '../documentHelpers';
import {
  buildCashReceiptFolio,
  buildFinanceLedgerCsv,
  buildUnifiedLedger,
  calculateBreakEvenRevenue,
  calculateFinanceSummary,
  calculateMonthlyIvaReport,
  calculateProjectsProfitability,
  calculateTaxBreakdown,
  doesIncomeRequireReceiptUpload,
  doesIncomeUseCashPdfReceipt,
  FINANCE_INCOME_CATEGORIES,
  getEffectiveObligationStatus,
  getFinanceCategoryLabel,
  validateFinanceTransactionInput,
  validateIncomeReceiptRequirement,
} from '../financeHelpers';
import { buildCashIncomeReceiptDocument } from '../../infrastructure/pdf/cashReceiptPdfGenerator';
import {
  computeNextStockQuantity,
  computeRevertedStockQuantity,
  generateNextStockCode,
  getStockStatus,
  normalizeStockItemFields,
  searchStockItems,
  validateStockItemInput,
  validateStockMovementInput,
} from '../logisticsHelpers';
import {
  generateNextLaborCode,
  normalizeLaborFields,
  searchLaborItems,
  validateLaborInput,
} from '../laborHelpers';
import {
  generateNextMaterialCode,
  normalizeMaterialFields,
  searchMaterials,
  validateMaterialInput,
} from '../materialHelpers';
import {
  APU_COMMON_UNITS,
  buildDuplicatedApuInput,
  buildDuplicateApuName,
  calculateApuQuantityFromYield,
  APU_COMMON_CATEGORIES,
  calculateApuTotals,
  parseDecimalInput,
  reorderItems,
  sanitizeDecimalInput,
  searchApus,
  sortApusByCodeDesc,
  generateNextApuCode,
  normalizeApuCategoryPrefix,
} from '../apuCalculator';
import {
  calculateProjectProgress,
  calculateQuoteTotals,
  calculateTaskProgressPercent,
  getClientFacingQuoteItems,
  getTaskExecutedQuantity,
  getTaskPlannedQuantity,
  sortProjectTasks,
} from '../quoteCalculator';
import {
  calculateProjectEconomySummary,
  calculateProjectFinanceIncome,
  createEmptyProjectEstimates,
  deriveEstimatesFromQuote,
  resolveProjectEstimates,
  validateProjectExpenseInput,
} from '../projectEconomy';
import type { Apu, Profile, Project, Quote } from '../types';
import { canTransitionQuoteStatus, getAllowedQuoteTransitions } from '../workflows';
import { AppUseCases } from '../../application/services/AppUseCases';
import type { DataRepository } from '../../application/ports/DataRepository';
import {
  getStoredTheme,
  normalizeThemeMode,
  THEME_COLORS,
  THEME_STORAGE_KEY,
  toggleThemeMode,
} from '../theme';
import { createCleanProductionSnapshot } from '../../infrastructure/local/cleanData';
import {
  formatChileanRut,
  getClientDisplayName,
  migrateLegacyClient,
  normalizeClientFields,
  validateClientInput,
} from '../clientHelpers';

const adminUser: Profile = {
  id: 'u-admin',
  fullName: 'Camila Rojas',
  email: 'admin@empresa.cl',
  role: 'admin',
  jobTitle: 'Gerente',
  active: true,
  createdAt: '2026-01-01T00:00:00Z',
};

const employeeA: Profile = {
  id: 'u-emp-a',
  fullName: 'Matías Silva',
  email: 'matias@empresa.cl',
  role: 'employee',
  jobTitle: 'Técnico',
  active: true,
  createdAt: '2026-01-01T00:00:00Z',
};

const employeeB: Profile = {
  id: 'u-emp-b',
  fullName: 'Valentina Muñoz',
  email: 'valentina@empresa.cl',
  role: 'employee',
  jobTitle: 'Especialista',
  active: true,
  createdAt: '2026-01-01T00:00:00Z',
};

function makeQuote(overrides: Partial<Quote> = {}): Quote {
  return {
    id: 'q-1',
    quoteNumber: 'COT-2026-001-V01',
    clientId: 'c-1',
    title: 'Instalación eléctrica',
    description: 'Trabajo general',
    status: 'borrador',
    validUntil: '2026-12-31',
    currency: 'CLP',
    items: [],
    subtotal: 100000,
    profitMarginPercent: 0,
    profitAmount: 0,
    discountPercent: 0,
    discountAmount: 0,
    netTotal: 100000,
    taxPercent: 19,
    taxAmount: 19000,
    total: 119000,
    notes: '',
    createdBy: employeeA.id,
    approvedBy: null,
    convertedProjectId: null,
    versionGroupId: overrides.id ?? 'q-1',
    versionNumber: 1,
    parentQuoteId: null,
    attachments: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p-1',
    projectNumber: 'PROY-2026-001',
    clientId: 'c-1',
    quoteId: null,
    title: 'Proyecto Alpha',
    description: 'Descripción',
    address: 'Santiago',
    status: 'en_curso',
    priority: 'alta',
    startDate: '2026-01-05',
    dueDate: '2026-02-05',
    budgetAmount: 1190000,
    budgetEstimates: createEmptyProjectEstimates(),
    expenses: [],
    advances: [],
    progress: 50,
    assignedUserIds: [employeeA.id],
    tasks: [],
    notes: [],
    attachments: [],
    createdBy: adminUser.id,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('Formateo CLP en campos numéricos', () => {
  it('limpia dígitos, formatea separadores de miles y parsea montos CLP', () => {
    expect(stripCLPDigits('')).toBe('');
    expect(stripCLPDigits('000')).toBe('0');
    expect(stripCLPDigits('00250')).toBe('250');
    expect(stripCLPDigits('$ 1.250.000')).toBe('1250000');

    expect(formatCLPInput('')).toBe('');
    expect(formatCLPInput(null)).toBe('');
    expect(formatCLPInput(undefined)).toBe('');
    expect(formatCLPInput(0)).toBe('0');
    expect(formatCLPInput(950)).toBe('950');
    expect(formatCLPInput(1250)).toBe('1.250');
    expect(formatCLPInput(1250000)).toBe('1.250.000');
    expect(formatCLPInput('001250000')).toBe('1.250.000');
    expect(formatCLPInput('$ 45.990')).toBe('45.990');

    expect(parseCLPInput('')).toBeNull();
    expect(parseCLPInput(null)).toBeNull();
    expect(parseCLPInput(undefined)).toBeNull();
    expect(parseCLPInput('0')).toBe(0);
    expect(parseCLPInput('1.250.000')).toBe(1250000);
    expect(parseCLPInput('$ 45.990')).toBe(45990);
    expect(parseCLPInput(1500.4)).toBe(1500);
  });
});

describe('Moneda CLP y cálculos de presupuesto', () => {
  it('usa IVA 19% por defecto y redondea a enteros CLP', () => {
    expect(DEFAULT_TAX_PERCENT).toBe(19);
    expect(roundCLP(1234.6)).toBe(1235);
    expect(formatCLP(1250000)).toBe('$1.250.000');

    const result = calculateQuoteTotals(
      [
        { description: 'Servicio A', quantity: 2, unitPrice: 250000 },
        { description: 'Material B', quantity: 3, unitPrice: 100000 },
      ],
      10,
    );

    expect(result.subtotal).toBe(800000);
    expect(result.discountAmount).toBe(80000);
    expect(result.netTotal).toBe(720000);
    expect(result.taxPercent).toBe(19);
    expect(result.taxAmount).toBe(136800);
    expect(result.total).toBe(856800);
  });

  it('integra utilidades (%) en los ítems del PDF para que cuadre al peso con la app', () => {
    const result = calculateQuoteTotals(
      [
        { description: 'Servicio A', quantity: 2, unitPrice: 100000 },
        { description: 'Material B', quantity: 3, unitPrice: 50000 },
      ],
      10,
      19,
      20,
    );

    expect(result.subtotal).toBe(350000);
    expect(result.profitMarginPercent).toBe(20);
    expect(result.profitAmount).toBe(70000);
    expect(result.subtotalWithProfit).toBe(420000);
    expect(result.discountAmount).toBe(42000);
    expect(result.netTotal).toBe(378000);
    expect(result.taxAmount).toBe(71820);
    expect(result.total).toBe(449820);

    const pdfItems = getClientFacingQuoteItems(result.itemsWithSubtotal, 20);
    const pdfSubtotal = pdfItems.reduce((acc, item) => acc + item.subtotal, 0);
    expect(pdfItems[0].unitPrice).toBe(120000);
    expect(pdfItems[1].unitPrice).toBe(60000);
    expect(pdfSubtotal).toBe(result.subtotal + result.profitAmount);
  });

  it('calcula el progreso de un proyecto según tareas completadas', () => {
    const progress = calculateProjectProgress([
      { id: 't1', title: 'T1', completed: true, createdAt: '' },
      { id: 't2', title: 'T2', completed: false, createdAt: '' },
      { id: 't3', title: 'T3', completed: true, createdAt: '' },
    ]);
    expect(progress).toBe(67);
  });

  it('calcula el progreso por cubicación de partidas y acota al 100%', () => {
    const paving = {
      id: 't1',
      title: 'Pavimentación radier',
      unit: 'm²',
      plannedQuantity: 100,
      executedQuantity: 25,
      completed: false,
      createdAt: '',
    };
    const gasLine = {
      id: 't2',
      title: 'Red de gas cobre 3/4',
      unit: 'ml',
      plannedQuantity: 20,
      executedQuantity: 10,
      completed: false,
      createdAt: '',
    };
    const overflow = {
      id: 't3',
      title: 'Sellado',
      unit: 'Unid',
      plannedQuantity: 5,
      executedQuantity: 8,
      completed: true,
      createdAt: '',
    };

    expect(calculateTaskProgressPercent(paving)).toBe(25);
    expect(calculateTaskProgressPercent(gasLine)).toBe(50);
    expect(getTaskExecutedQuantity(overflow)).toBe(5);
    expect(calculateTaskProgressPercent(overflow)).toBe(100);
    expect(calculateProjectProgress([paving, gasLine])).toBe(38);
    expect(calculateProjectProgress([paving, gasLine, overflow])).toBe(58);
  });

  it('importa cubicación y unidad al convertir presupuesto y restringe edición de metas a Admin', async () => {
    const state = createCleanProductionSnapshot();
    const approvedQuote = makeQuote({
      id: 'q-cub',
      status: 'aprobado',
      convertedProjectId: null,
      items: [
        {
          id: 'qi-1',
          description: 'Pavimentación',
          unit: 'm²',
          quantity: 100,
          unitPrice: 15000,
          subtotal: 1500000,
        },
        {
          id: 'qi-2',
          description: 'Red de gas',
          unit: 'ml',
          quantity: 20,
          unitPrice: 20000,
          subtotal: 400000,
        },
      ],
    });
    state.quotes = [approvedQuote];

    const updatedTasksLog: string[] = [];
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveProject: async (project: Project) => {
        const idx = state.projects.findIndex((p) => p.id === project.id);
        if (idx >= 0) state.projects[idx] = project;
        else state.projects.push(project);
        return project;
      },
      saveQuote: async (quote: Quote) => {
        const idx = state.quotes.findIndex((q) => q.id === quote.id);
        if (idx >= 0) state.quotes[idx] = quote;
        return quote;
      },
      updateProjectTaskProgress: async (
        _projectId: string,
        task: Project['tasks'][number],
        progress: number,
      ) => {
        updatedTasksLog.push(`${task.id}:${task.executedQuantity}/${task.plannedQuantity}:${progress}`);
        const proj = state.projects[0];
        proj.tasks = proj.tasks.map((t) => (t.id === task.id ? task : t));
        proj.progress = progress;
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);
    const project = await useCases.convertQuoteToProject(adminUser, approvedQuote.id, {
      title: 'Obra cubicada',
      description: '',
      address: '',
      priority: 'media',
      startDate: '2027-01-01',
      dueDate: null,
      assignedUserIds: [employeeA.id],
      importItemsAsTasks: true,
    });

    expect(project.tasks).toHaveLength(2);
    expect(getTaskPlannedQuantity(project.tasks[0])).toBe(100);
    expect(project.tasks[0].unit).toBe('m²');
    expect(project.tasks[0].executedQuantity).toBe(0);
    expect(project.tasks[0].position).toBe(0);
    expect(getTaskPlannedQuantity(project.tasks[1])).toBe(20);
    expect(project.tasks[1].unit).toBe('ml');
    expect(project.tasks[1].position).toBe(1);

    // Empleado asignado puede registrar avance ejecutado
    const afterEmp = await useCases.updateProjectTaskProgress(
      employeeA,
      project.id,
      project.tasks[0].id,
      { executedQuantity: 25 },
    );
    expect(afterEmp.tasks[0].executedQuantity).toBe(25);
    expect(afterEmp.tasks[0].completed).toBe(false);
    expect(afterEmp.progress).toBe(13);

    // Empleado asignado NO puede alterar cubicación total ni título ni unidad
    await expect(
      useCases.updateProjectTaskProgress(employeeA, project.id, project.tasks[0].id, {
        executedQuantity: 25,
        plannedQuantity: 50,
      }),
    ).rejects.toThrow(/Administrador/);

    // Admin sí puede reducir cubicación total y se acota executedQuantity + marca completed
    const afterAdmin = await useCases.updateProjectTaskProgress(
      adminUser,
      project.id,
      project.tasks[0].id,
      {
        title: 'Pavimentación acceso',
        unit: 'm²',
        plannedQuantity: 20,
        executedQuantity: 25,
      },
    );
    expect(afterAdmin.tasks[0].title).toBe('Pavimentación acceso');
    expect(afterAdmin.tasks[0].plannedQuantity).toBe(20);
    expect(afterAdmin.tasks[0].executedQuantity).toBe(20);
    expect(afterAdmin.tasks[0].completed).toBe(true);
    expect(afterAdmin.progress).toBe(50);
    expect(afterAdmin.tasks[0].position).toBe(0);
    expect(afterAdmin.tasks[1].position).toBe(1);
    expect(updatedTasksLog).toHaveLength(2);

    // Al agregar una nueva partida, queda al final manteniendo el orden de la cotización
    const afterAdd = await useCases.addProjectTask(adminUser, project.id, {
      title: 'Limpieza final',
      unit: 'GL',
      plannedQuantity: 1,
    });
    expect(afterAdd.tasks.map((t) => t.position)).toEqual([0, 1, 2]);
    expect(afterAdd.tasks[2].title).toBe('Limpieza final');

    // sortProjectTasks preserva la posición exacta aunque lleguen desordenadas con igual createdAt
    const shuffled = [afterAdd.tasks[2], afterAdd.tasks[0], afterAdd.tasks[1]];
    expect(sortProjectTasks(shuffled).map((t) => t.title)).toEqual([
      'Pavimentación acceso',
      'Red de gas',
      'Limpieza final',
    ]);
  });
});

describe('Permisos y flujos por rol', () => {
  it('restringe edición/eliminación de clientes a administradores', () => {
    expect(canEditClient(adminUser)).toBe(true);
    expect(canEditClient(employeeA)).toBe(false);
  });

  it('permite a empleados crear y editar solo sus borradores y enviarlos a revisión', () => {
    const draftOwn = makeQuote({ status: 'borrador', createdBy: employeeA.id });
    const inReviewOwn = makeQuote({ status: 'en_revision', createdBy: employeeA.id });
    const draftOther = makeQuote({ status: 'borrador', createdBy: employeeB.id });

    expect(canViewQuote(employeeA, draftOwn)).toBe(true);
    expect(canViewQuote(employeeA, draftOther)).toBe(false);
    expect(canEditQuote(employeeA, draftOwn)).toBe(true);
    expect(canEditQuote(employeeA, inReviewOwn)).toBe(false);

    expect(getAllowedQuoteTransitions(employeeA, draftOwn)).toEqual(['en_revision']);
    expect(canTransitionQuoteStatus(employeeA, draftOwn, 'aprobado')).toBe(false);
    expect(canApproveOrRejectQuote(employeeA, inReviewOwn)).toBe(false);
    expect(getAllowedQuoteTransitions(adminUser, makeQuote({ status: 'rechazado' }))).toEqual([]);
    expect(getAllowedQuoteTransitions(adminUser, makeQuote({ status: 'aprobado' }))).toEqual([]);
  });

  it('permite al administrador aprobar y convertir presupuesto a proyecto una sola vez', () => {
    const inReview = makeQuote({ status: 'en_revision' });
    const approved = makeQuote({ status: 'aprobado', convertedProjectId: null });
    const converted = makeQuote({ status: 'aprobado', convertedProjectId: 'p-1' });

    expect(canApproveOrRejectQuote(adminUser, inReview)).toBe(true);
    expect(canConvertQuoteToProject(adminUser, approved)).toBe(true);
    expect(canConvertQuoteToProject(adminUser, converted)).toBe(false);
    expect(canEditQuote(adminUser, converted)).toBe(false);
  });

  it('limita visibilidad de proyectos y presupuesto CLP a empleados asignados', () => {
    const project = makeProject({ assignedUserIds: [employeeA.id] });

    expect(canViewProject(adminUser, project)).toBe(true);
    expect(canViewProject(employeeA, project)).toBe(true);
    expect(canViewProject(employeeB, project)).toBe(false);

    expect(canViewProjectBudget(adminUser)).toBe(true);
    expect(canViewProjectBudget(employeeA)).toBe(false);
  });
});

describe('Entorno de Producción limpia', () => {
  it('inicia sin clientes, presupuestos ni proyectos de prueba y con IVA 19%', () => {
    const clean = createCleanProductionSnapshot();
    expect(clean.clients).toHaveLength(0);
    expect(clean.quotes).toHaveLength(0);
    expect(clean.projects).toHaveLength(0);
    expect(clean.company.defaultTaxPercent).toBe(19);
    expect(clean.profiles).toHaveLength(1);
    expect(clean.profiles[0].role).toBe('admin');
    expect(clean.apus).toHaveLength(0);
    expect(clean.materials).toHaveLength(0);
    expect(clean.stockItems).toHaveLength(0);
    expect(clean.stockMovements).toHaveLength(0);
    expect(clean.logisticsPurchases).toHaveLength(0);
    expect(clean.financeTransactions).toHaveLength(0);
    expect(clean.financeObligations).toHaveLength(0);
    expect(clean.financeRecurringExpenses).toHaveLength(0);
    expect(clean.activeSessions).toHaveLength(0);
  });
});

describe('APUs (Análisis de Precios Unitarios)', () => {
  it('calcula totales por categoría y precio unitario entero CLP', () => {
    const res = calculateApuTotals([
      { category: 'materiales', description: 'Cable EVA 2.5mm', unit: 'ml', quantity: 12.5, unitPrice: 890 },
      { category: 'mano_obra', description: 'Maestro eléctrico', unit: 'hr', quantity: 1.5, unitPrice: 12000 },
      { category: 'equipos', description: 'Taladro percutor', unit: 'hr', quantity: 0.5, unitPrice: 4500 },
      { category: 'otros', description: 'Fijaciones y cintas', unit: 'gl', quantity: 1, unitPrice: 2500 },
    ]);

    expect(res.materialsTotal).toBe(11125);
    expect(res.laborTotal).toBe(18000);
    expect(res.equipmentTotal).toBe(2250);
    expect(res.otherTotal).toBe(2500);
    expect(res.unitPrice).toBe(33875);
  });

  it('permite ver APUs a ambos roles pero gestionarlos solo al Administrador', () => {
    expect(canViewApus(adminUser)).toBe(true);
    expect(canViewApus(employeeA)).toBe(true);
    expect(canManageApus(adminUser)).toBe(true);
    expect(canManageApus(employeeA)).toBe(false);
  });

  it('genera código automático APU-<CATEGORIA>-<NNN> y soporta unidades requeridas', () => {
    expect(normalizeApuCategoryPrefix('Gasfitería')).toBe('GAS');
    expect(normalizeApuCategoryPrefix('Eléctrico')).toBe('ELE');
    expect(normalizeApuCategoryPrefix('')).toBe('GEN');

    const nextGas = generateNextApuCode('Gasfitería', ['APU-GAS-001', 'APU-ELE-004']);
    expect(nextGas).toBe('APU-GAS-002');

    for (const unit of ['Unid', 'ml', 'm²', 'm³', 'Kg', 'Lt', 'GL']) {
      expect(APU_COMMON_UNITS).toContain(unit);
    }
    expect(APU_COMMON_UNITS).not.toContain('UN');
  });
});

describe('Clientes: Persona Natural vs Empresa', () => {
  it('valida y normaliza campos para Persona Natural', () => {
    const invalid = validateClientInput({
      clientType: 'persona_natural',
      name: '  ',
      company: '',
      rut: '',
      email: '',
      phone: '',
      address: '',
      branchAddress: '',
      contactName: '',
      contactRut: '',
      contactEmail: '',
      contactPhone: '',
      notes: '',
    });
    expect(invalid).toBe('El nombre es obligatorio.');

    const normalized = normalizeClientFields({
      clientType: 'persona_natural',
      name: ' Juan Pérez ',
      company: 'Ignorado',
      rut: ' 12.345.678-9 ',
      email: ' juan@correo.cl ',
      phone: ' +56 9 1234 5678 ',
      address: ' Los Alerces 123 ',
      branchAddress: 'Ignorado',
      contactName: 'Ignorado',
      contactRut: 'Ignorado',
      contactEmail: 'Ignorado',
      contactPhone: 'Ignorado',
      notes: ' Cliente particular ',
    });
    expect(normalized.company).toBe('');
    expect(normalized.branchAddress).toBe('');
    expect(normalized.contactName).toBe('');
    expect(normalized.notes).toBe('Cliente particular');
  });

  it('valida y normaliza campos para Empresa', () => {
    const invalid = validateClientInput({
      clientType: 'empresa',
      name: '',
      company: '',
      rut: '',
      email: '',
      phone: '',
      address: '',
      branchAddress: '',
      contactName: '',
      contactRut: '',
      contactEmail: '',
      contactPhone: '',
      notes: '',
    });
    expect(invalid).toBe('La razón social es obligatoria.');

    const normalized = normalizeClientFields({
      clientType: 'empresa',
      name: '',
      company: ' Comercial Sur SpA ',
      rut: ' 76.111.222-3 ',
      email: ' contacto@sur.cl ',
      phone: ' +56 2 2222 3333 ',
      address: ' Casa Matriz 100 ',
      branchAddress: ' Sucursal 200 ',
      contactName: ' Ana Gómez ',
      contactRut: ' 15.222.333-4 ',
      contactEmail: ' ana@sur.cl ',
      contactPhone: ' +56 9 8888 7777 ',
      notes: '  Requiere orden de compra  ',
    });
    expect(normalized.name).toBe('Ana Gómez');
    expect(normalized.branchAddress).toBe('Sucursal 200');
    expect(normalized.contactRut).toBe('15.222.333-4');
    expect(normalized.notes).toBe('Requiere orden de compra');

    const migrated = migrateLegacyClient({
      id: 'c-old',
      name: 'Pedro',
      company: 'Antigua Ltda.',
    });
    expect(migrated.clientType).toBe('empresa');
    expect(migrated.contactName).toBe('Pedro');
    expect(getClientDisplayName(migrated)).toBe('Antigua Ltda.');
  });

  it('formatea automáticamente el RUT chileno con puntos y guión', () => {
    expect(formatChileanRut('')).toBe('');
    expect(formatChileanRut('k')).toBe('');
    expect(formatChileanRut('1')).toBe('1');
    expect(formatChileanRut('12')).toBe('1-2');
    expect(formatChileanRut('12345678')).toBe('1.234.567-8');
    expect(formatChileanRut('123456789')).toBe('12.345.678-9');
    expect(formatChileanRut('76123456k')).toBe('76.123.456-K');
    expect(formatChileanRut('76.123.456-k')).toBe('76.123.456-K');
    expect(formatChileanRut('123456789012')).toBe('12.345.678-9');
  });
});

describe('Catálogo de Materiales para APUs', () => {
  it('genera códigos correlativos MAT-<CAT>-<NNN> y valida/normaliza entradas', () => {
    expect(generateNextMaterialCode('Gasfitería', ['MAT-GAS-001', 'MAT-ELE-003'])).toBe(
      'MAT-GAS-002',
    );
    expect(generateNextMaterialCode('', [])).toBe('MAT-GEN-001');
    expect(APU_COMMON_CATEGORIES).toContain('Elemento de Protección Personal (EPP)');
    expect(
      generateNextMaterialCode('Elemento de Protección Personal (EPP)', ['MAT-ELE-001']),
    ).toBe('MAT-EPP-001');
    expect(
      generateNextMaterialCode('Elemento de Protección Personal (EPP)', ['MAT-EPP-001']),
    ).toBe('MAT-EPP-002');

    expect(
      validateMaterialInput({
        name: '  ',
        unit: 'Unid',
        defaultYield: 1,
        unitPrice: 1000,
        category: 'General',
        supplier: '',
        notes: '',
      }),
    ).toBe('El nombre del material es obligatorio.');

    expect(
      validateMaterialInput({
        name: 'Cable',
        unit: 'ml',
        defaultYield: -1,
        unitPrice: 1000,
        category: 'Eléctrico',
        supplier: '',
        notes: '',
      }),
    ).toBe('El rendimiento debe ser mayor o igual a 0.');

    const normalized = normalizeMaterialFields({
      name: ' Tubería cobre 1/2" ',
      unit: '',
      defaultYield: 1.23456,
      unitPrice: 6490.7,
      category: '',
      supplier: ' Nibsa ',
      notes: ' Tira 3m ',
    });
    expect(normalized.name).toBe('Tubería cobre 1/2"');
    expect(normalized.unit).toBe('Unid');
    expect(normalized.defaultYield).toBe(1.235);
    expect(normalized.unitPrice).toBe(6491);
    expect(normalized.category).toBe('General');
    expect(normalized.supplier).toBe('Nibsa');
  });

  it('filtra materiales sin tildes ni mayúsculas priorizando coincidencia por prefijo', () => {
    const sample = [
      {
        id: 'm1',
        code: 'MAT-ELE-001',
        name: 'Tubo conduit PVC 20mm',
        unit: 'Unid',
        defaultYield: 1,
        unitPrice: 1800,
        category: 'Eléctrico',
        supplier: 'Sodimac',
        notes: '',
        createdBy: 'u-admin',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'm2',
        code: 'MAT-GAS-001',
        name: 'Tubería cobre tipo L',
        unit: 'ml',
        defaultYield: 3,
        unitPrice: 6490,
        category: 'Gasfitería',
        supplier: 'Nibsa',
        notes: '',
        createdBy: 'u-admin',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'm3',
        code: 'MAT-ELE-002',
        name: 'Cable EVA 2.5mm libre halógeno',
        unit: 'ml',
        defaultYield: 10,
        unitPrice: 950,
        category: 'Eléctrico',
        supplier: 'Dartel',
        notes: '',
        createdBy: 'u-admin',
        createdAt: '',
        updatedAt: '',
      },
    ];

    const byTuberia = searchMaterials(sample, 'tuberia');
    expect(byTuberia.map((m) => m.id)).toEqual(['m2']);

    const byElectrico = searchMaterials(sample, 'electrico');
    expect(byElectrico.map((m) => m.id)).toEqual(['m3', 'm1']);
  });

  it('permite ver materiales a ambos roles, gestionarlos solo al Admin y preserva materialId en APU', () => {
    expect(canViewMaterials(adminUser)).toBe(true);
    expect(canViewMaterials(employeeA)).toBe(true);
    expect(canManageMaterials(adminUser)).toBe(true);
    expect(canManageMaterials(employeeA)).toBe(false);

    const apuTotals = calculateApuTotals([
      {
        category: 'materiales',
        description: 'Cable EVA 2.5mm',
        unit: 'ml',
        quantity: 10,
        unitPrice: 950,
        materialId: 'm3',
      },
      {
        category: 'mano_obra',
        description: 'Maestro eléctrico',
        unit: 'hr',
        quantity: 2,
        unitPrice: 12000,
        laborItemId: 'lab-1',
      },
      {
        category: 'otros',
        description: 'Fijaciones',
        unit: 'GL',
        quantity: 1,
        unitPrice: 2500,
      },
    ]);
    expect(apuTotals.resourcesWithSubtotal[0].materialId).toBe('m3');
    expect(apuTotals.resourcesWithSubtotal[0].laborItemId).toBeNull();
    expect(apuTotals.resourcesWithSubtotal[1].laborItemId).toBe('lab-1');
    expect(apuTotals.resourcesWithSubtotal[1].materialId).toBeNull();
    expect(apuTotals.resourcesWithSubtotal[2].materialId).toBeNull();
    expect(apuTotals.resourcesWithSubtotal[2].laborItemId).toBeNull();
  });
});

describe('Economía del proyecto', () => {
  it('calcula totales, saldo disponible y gastos por cada una de las 4 categorías', () => {
    const summary = calculateProjectEconomySummary(
      1000000,
      {
        mano_obra: 350000,
        materiales: 400000,
        maquinarias_herramientas: 100000,
        servicios: 150000,
      },
      [
        {
          id: 'e1',
          category: 'mano_obra',
          description: 'Jornada técnico',
          amount: 120000,
          date: '2026-02-01',
          documentRef: 'BH-1',
          createdBy: adminUser.id,
          createdAt: '',
        },
        {
          id: 'e2',
          category: 'materiales',
          description: 'Cableado',
          amount: 450000,
          date: '2026-02-02',
          documentRef: 'FAC-10',
          createdBy: adminUser.id,
          createdAt: '',
        },
        {
          id: 'e3',
          category: 'maquinarias_herramientas',
          description: 'Arriendo taladro',
          amount: 40000,
          date: '2026-02-03',
          documentRef: '',
          createdBy: adminUser.id,
          createdAt: '',
        },
        {
          id: 'e4',
          category: 'servicios',
          description: 'Certificación',
          amount: 80000,
          date: '2026-02-04',
          documentRef: 'BOL-5',
          createdBy: adminUser.id,
          createdAt: '',
        },
      ],
    );

    expect(summary.totalBudget).toBe(1000000);
    expect(summary.totalEstimated).toBe(1000000);
    expect(summary.totalSpent).toBe(690000);
    expect(summary.remainingBudget).toBe(310000);
    expect(summary.budgetUsagePercent).toBe(69);
    expect(summary.totalPaidByClient).toBe(0);
    expect(summary.clientPaidPercent).toBe(0);
    expect(summary.availableBalance).toBe(-690000);

    expect(summary.byCategory.mano_obra.spent).toBe(120000);
    expect(summary.byCategory.mano_obra.remaining).toBe(230000);
    expect(summary.byCategory.materiales.spent).toBe(450000);
    expect(summary.byCategory.materiales.remaining).toBe(-50000);
    expect(summary.byCategory.maquinarias_herramientas.spent).toBe(40000);
    expect(summary.byCategory.servicios.spent).toBe(80000);
  });

  it('deriva estimados desde APUs de una cotización y valida gastos', () => {
    const apuSample: Apu = {
      id: 'apu-x',
      code: 'APU-ELE-001',
      name: 'Punto eléctrico',
      unit: 'Unid',
      category: 'Eléctrico',
      description: '',
      resources: [],
      materialsTotal: 15000,
      laborTotal: 20000,
      equipmentTotal: 3000,
      otherTotal: 2000,
      unitPrice: 40000,
      createdBy: adminUser.id,
      createdAt: '',
      updatedAt: '',
    };

    const quote = makeQuote({
      items: [
        {
          id: 'qi-1',
          description: 'Punto eléctrico',
          quantity: 3,
          unitPrice: 40000,
          subtotal: 120000,
          apuId: 'apu-x',
          apuCode: 'APU-ELE-001',
          unit: 'Unid',
        },
      ],
    });

    const estimates = deriveEstimatesFromQuote(quote, [apuSample]);
    expect(estimates).toEqual({
      mano_obra: 60000,
      materiales: 45000,
      maquinarias_herramientas: 9000,
      servicios: 6000,
    });

    expect(
      validateProjectExpenseInput({
        category: 'materiales',
        description: '  ',
        amount: 5000,
        date: '2026-02-01',
        documentRef: '',
      }),
    ).toBe('La descripción del gasto es obligatoria.');

    expect(
      validateProjectExpenseInput({
        category: 'servicios',
        description: 'Flete',
        amount: 0,
        date: '2026-02-01',
        documentRef: '',
      }),
    ).toBe('El monto del gasto debe ser mayor a 0.');

    const projectWithZeroManual = makeProject({
      quoteId: quote.id,
      budgetEstimates: createEmptyProjectEstimates(),
    });
    const resolvedFromApus = resolveProjectEstimates(
      projectWithZeroManual,
      quote,
      [apuSample],
    );
    expect(resolvedFromApus.source).toBe('quote_apus');
    expect(resolvedFromApus.matchedApuItems).toBe(1);
    expect(resolvedFromApus.estimates).toEqual({
      mano_obra: 60000,
      materiales: 45000,
      maquinarias_herramientas: 9000,
      servicios: 6000,
    });

    const quoteByCodeOnly = makeQuote({
      items: [
        {
          id: 'qi-2',
          description: 'Punto eléctrico',
          quantity: 2,
          unitPrice: 40000,
          subtotal: 80000,
          apuId: null,
          apuCode: 'apu-ele-001',
          unit: 'Unid',
        },
      ],
    });
    const resolvedByCode = resolveProjectEstimates(
      projectWithZeroManual,
      quoteByCodeOnly,
      [apuSample],
    );
    expect(resolvedByCode.source).toBe('quote_apus');
    expect(resolvedByCode.estimates.mano_obra).toBe(40000);

    const directProject = makeProject({
      quoteId: null,
      budgetEstimates: {
        mano_obra: 100000,
        materiales: 50000,
        maquinarias_herramientas: 0,
        servicios: 25000,
      },
    });
    const resolvedManual = resolveProjectEstimates(directProject, null, [apuSample]);
    expect(resolvedManual.source).toBe('manual');
    expect(resolvedManual.estimates.mano_obra).toBe(100000);

    const summaryWithAdvances = calculateProjectEconomySummary(
      1000000,
      {
        mano_obra: 200000,
        materiales: 500000,
        maquinarias_herramientas: 100000,
        servicios: 50000,
      },
      [
        {
          id: 'e-mat',
          category: 'materiales',
          description: 'Cemento',
          amount: 180000,
          date: '2026-02-01',
          documentRef: '',
          createdBy: adminUser.id,
          createdAt: '',
        },
        {
          id: 'e-mo',
          category: 'mano_obra',
          description: 'Maestro',
          amount: 100000,
          date: '2026-02-01',
          documentRef: '',
          createdBy: adminUser.id,
          createdAt: '',
        },
      ],
      [
        {
          id: 'a-1',
          amount: 300000,
          date: '2026-02-01',
          description: 'Anticipo materiales',
          method: 'transferencia',
          bank: 'BancoEstado',
          senderName: 'Admin',
          operationNumber: '123',
          receiptPath: '',
          createdBy: adminUser.id,
          createdAt: '',
        },
      ],
    );
    expect(summaryWithAdvances.totalAdvances).toBe(300000);
    expect(summaryWithAdvances.projectFinanceIncome).toBe(0);
    expect(summaryWithAdvances.totalPaidByClient).toBe(300000);
    expect(summaryWithAdvances.clientPaidPercent).toBe(30);
    expect(summaryWithAdvances.availableBalance).toBe(20000);
    expect(summaryWithAdvances.fieldSpent).toBe(180000);

    const financeTxs = [
      {
        id: 'ftx-in-p1',
        txType: 'ingreso' as const,
        category: 'pago_cliente',
        description: 'Estado de pago #1',
        amount: 250000,
        txDate: '2026-02-05',
        paymentMethod: 'transferencia' as const,
        documentType: 'factura' as const,
        documentRef: 'FE-100',
        netAmount: 210084,
        taxAmount: 39916,
        counterparty: 'Cliente A',
        projectId: 'p-1',
        obligationId: 'obl-1',
        recurringId: null,
        notes: '',
        createdBy: adminUser.id,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'ftx-cap-p1',
        txType: 'ingreso' as const,
        category: 'aporte_capital',
        description: 'Aporte socio',
        amount: 500000,
        txDate: '2026-02-05',
        paymentMethod: 'transferencia' as const,
        documentType: 'sin_documento' as const,
        documentRef: '',
        netAmount: 0,
        taxAmount: 0,
        counterparty: 'Socio',
        projectId: 'p-1',
        obligationId: null,
        recurringId: null,
        notes: '',
        createdBy: adminUser.id,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'ftx-out-p1',
        txType: 'egreso' as const,
        category: 'otros_gastos',
        description: 'Gasto general',
        amount: 90000,
        txDate: '2026-02-05',
        paymentMethod: 'transferencia' as const,
        documentType: 'boleta' as const,
        documentRef: '',
        netAmount: 0,
        taxAmount: 0,
        counterparty: 'Proveedor',
        projectId: 'p-1',
        obligationId: null,
        recurringId: null,
        notes: '',
        createdBy: adminUser.id,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'ftx-in-p2',
        txType: 'ingreso' as const,
        category: 'pago_cliente',
        description: 'Pago otro proyecto',
        amount: 400000,
        txDate: '2026-02-05',
        paymentMethod: 'transferencia' as const,
        documentType: 'factura' as const,
        documentRef: 'FE-101',
        netAmount: 336134,
        taxAmount: 63866,
        counterparty: 'Cliente B',
        projectId: 'p-2',
        obligationId: null,
        recurringId: null,
        notes: '',
        createdBy: adminUser.id,
        createdAt: '',
        updatedAt: '',
      },
    ];

    const financeIncomeP1 = calculateProjectFinanceIncome('p-1', financeTxs);
    expect(financeIncomeP1).toBe(250000);

    const summaryWithFinance = calculateProjectEconomySummary(
      1000000,
      {
        mano_obra: 200000,
        materiales: 500000,
        maquinarias_herramientas: 100000,
        servicios: 50000,
      },
      [
        {
          id: 'e-mat',
          category: 'materiales',
          description: 'Cemento',
          amount: 180000,
          date: '2026-02-01',
          documentRef: '',
          createdBy: adminUser.id,
          createdAt: '',
        },
        {
          id: 'e-mo',
          category: 'mano_obra',
          description: 'Maestro',
          amount: 100000,
          date: '2026-02-01',
          documentRef: '',
          createdBy: adminUser.id,
          createdAt: '',
        },
      ],
      [
        {
          id: 'a-1',
          amount: 300000,
          date: '2026-02-01',
          description: 'Anticipo materiales',
          method: 'transferencia',
          bank: 'BancoEstado',
          senderName: 'Admin',
          operationNumber: '123',
          receiptPath: '',
          createdBy: adminUser.id,
          createdAt: '',
        },
      ],
      financeIncomeP1,
    );
    expect(summaryWithFinance.projectFinanceIncome).toBe(250000);
    expect(summaryWithFinance.totalPaidByClient).toBe(550000);
    expect(summaryWithFinance.clientPaidPercent).toBe(55);
    expect(summaryWithFinance.availableBalance).toBe(270000);

    const profitabilityRows = calculateProjectsProfitability(
      [
        makeProject({
          id: 'p-1',
          expenses: [
            {
              id: 'e-1',
              category: 'materiales',
              description: 'Cemento',
              amount: 200000,
              date: '2026-02-01',
              documentRef: '',
              createdBy: adminUser.id,
              createdAt: '',
            },
          ],
          advances: [
            {
              id: 'a-1',
              amount: 300000,
              date: '2026-02-01',
              description: 'Anticipo',
              method: 'transferencia',
              bank: 'BancoEstado',
              senderName: 'Cliente',
              operationNumber: '123',
              receiptPath: '',
              createdBy: adminUser.id,
              createdAt: '',
            },
          ],
        }),
      ],
      [],
      financeTxs,
    );
    expect(profitabilityRows[0].collected).toBe(550000);
    expect(profitabilityRows[0].spent).toBe(290000);
    expect(profitabilityRows[0].profit).toBe(260000);
    expect(
      validateFinanceTransactionInput({
        txType: 'ingreso',
        category: 'abono_proyecto',
        description: 'Abono inicial',
        amount: 200000,
        txDate: '2026-02-01',
        paymentMethod: 'transferencia',
        documentType: 'sin_documento',
        documentRef: '',
        counterparty: 'Cliente A',
        projectId: null,
        notes: '',
      }),
    ).toBe('Selecciona el proyecto al que corresponde el abono.');

    expect(
      validateFinanceTransactionInput({
        txType: 'ingreso',
        category: 'abono_proyecto',
        description: 'Abono inicial',
        amount: 200000,
        txDate: '2026-02-01',
        paymentMethod: 'transferencia',
        documentType: 'sin_documento',
        documentRef: '',
        counterparty: 'Cliente A',
        projectId: 'p-1',
        notes: '',
      }),
    ).toBeNull();

    expect(
      FINANCE_INCOME_CATEGORIES.some(
        (cat) => cat.value === 'anticipo' && cat.label === 'Anticipo',
      ),
    ).toBe(true);
    expect(getFinanceCategoryLabel('anticipo')).toBe('Anticipo');
    expect(
      validateFinanceTransactionInput({
        txType: 'ingreso',
        category: 'anticipo',
        description: 'Anticipo obra',
        amount: 150000,
        txDate: '2026-02-01',
        paymentMethod: 'transferencia',
        documentType: 'sin_documento',
        documentRef: '',
        counterparty: 'Cliente A',
        projectId: null,
        notes: '',
      }),
    ).toBeNull();
    expect(
      validateFinanceTransactionInput({
        txType: 'ingreso',
        category: 'anticipo',
        description: 'Anticipo obra',
        amount: 150000,
        txDate: '2026-02-01',
        paymentMethod: 'transferencia',
        documentType: 'sin_documento',
        documentRef: '',
        counterparty: 'Cliente A',
        projectId: 'p-1',
        notes: '',
      }),
    ).toBeNull();
    expect(
      calculateProjectFinanceIncome('p-1', [
        ...financeTxs,
        {
          id: 'ft-anticipo',
          txType: 'ingreso',
          category: 'anticipo',
          description: 'Anticipo inicial',
          amount: 150000,
          txDate: '2026-02-01',
          paymentMethod: 'transferencia',
          documentType: 'sin_documento',
          documentRef: '',
          netAmount: 0,
          taxAmount: 0,
          counterparty: 'Cliente A',
          projectId: 'p-1',
          obligationId: null,
          recurringId: null,
          notes: '',
          createdBy: adminUser.id,
          createdAt: '',
          updatedAt: '',
        },
      ]),
    ).toBe(financeIncomeP1 + 150000);
  });
});

describe('Catálogo de Mano de Obra y Servicios', () => {
  it('genera códigos correlativos MO/SER, valida, normaliza, filtra y respeta permisos', () => {
    expect(generateNextLaborCode('mano_obra', ['MO-001', 'SER-002'])).toBe('MO-002');
    expect(generateNextLaborCode('servicios', ['MO-003', 'SER-001'])).toBe('SER-002');
    expect(generateNextLaborCode('mano_obra', [])).toBe('MO-001');
    expect(generateNextLaborCode('servicios', [])).toBe('SER-001');

    expect(
      validateLaborInput({
        name: '   ',
        unit: 'hr',
        category: 'mano_obra',
        defaultYield: 1,
        unitPrice: 0,
        notes: '',
      }),
    ).toBe('El nombre de la mano de obra o servicio es obligatorio.');

    expect(
      validateLaborInput({
        name: 'Gasfiter',
        unit: ' ',
        category: 'mano_obra',
        defaultYield: 1,
        unitPrice: 0,
        notes: '',
      }),
    ).toBe('La unidad de medida es obligatoria.');

    const normalized = normalizeLaborFields({
      name: '  Maestro Eléctrico  ',
      unit: '',
      category: 'mano_obra',
      defaultYield: 1.23456,
      unitPrice: 12000.6,
      notes: '  SEC  ',
    });
    expect(normalized).toEqual({
      name: 'Maestro Eléctrico',
      unit: 'hr',
      category: 'mano_obra',
      defaultYield: 1.235,
      unitPrice: 12001,
      notes: 'SEC',
    });

    const items = [
      {
        id: 'l1',
        code: 'MO-001',
        name: 'Maestro Eléctrico SEC',
        unit: 'hr',
        category: 'mano_obra' as const,
        defaultYield: 1,
        unitPrice: 12000,
        notes: '',
        createdBy: adminUser.id,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'l2',
        code: 'SER-001',
        name: 'Certificación SEC TE1',
        unit: 'GL',
        category: 'servicios' as const,
        defaultYield: 1,
        unitPrice: 180000,
        notes: 'Tramitación',
        createdBy: adminUser.id,
        createdAt: '',
        updatedAt: '',
      },
    ];

    expect(searchLaborItems(items, 'electrico', 'all')).toHaveLength(1);
    expect(searchLaborItems(items, '', 'servicios')).toEqual([items[1]]);
    expect(searchLaborItems(items, 'sec', 'mano_obra')).toEqual([items[0]]);

    expect(canViewLaborItems(adminUser)).toBe(true);
    expect(canViewLaborItems(employeeA)).toBe(true);
    expect(canManageLaborItems(adminUser)).toBe(true);
    expect(canManageLaborItems(employeeA)).toBe(false);
  });
});

describe('Módulo de Logística (Stock y Movimientos)', () => {
  it('genera códigos correlativos por categoría y normaliza/valida ítems', () => {
    expect(generateNextStockCode('materiales', ['STK-MAT-001', 'STK-EPP-004'])).toBe('STK-MAT-002');
    expect(generateNextStockCode('epp', [])).toBe('STK-EPP-001');
    expect(generateNextStockCode('herramientas', ['STK-HER-009'])).toBe('STK-HER-010');

    expect(
      validateStockItemInput({
        name: ' ',
        category: 'epp',
        unit: 'par',
        quantity: 2,
        minStock: 1,
        location: '',
        notes: '',
      }),
    ).toBe('El nombre del insumo es obligatorio.');

    expect(
      validateStockItemInput({
        name: 'Casco',
        category: 'epp',
        unit: 'Unid',
        quantity: -1,
        minStock: 0,
        location: '',
        notes: '',
      }),
    ).toBe('La cantidad debe ser mayor o igual a 0.');

    const normalized = normalizeStockItemFields({
      name: '  Guantes cabritilla  ',
      category: 'epp',
      unit: '',
      quantity: 4.5678,
      minStock: 2.3456,
      location: '  Casillero 2 ',
      notes: '  Talla L ',
    });
    expect(normalized).toEqual({
      name: 'Guantes cabritilla',
      category: 'epp',
      unit: 'Unid',
      quantity: 4.568,
      minStock: 2.346,
      location: 'Casillero 2',
      notes: 'Talla L',
    });
  });

  it('determina estado de stock, valida movimientos y calcula saldos/reversiones', () => {
    expect(getStockStatus({ quantity: 0, minStock: 5 })).toBe('sin_stock');
    expect(getStockStatus({ quantity: 3, minStock: 5 })).toBe('stock_bajo');
    expect(getStockStatus({ quantity: 5, minStock: 5 })).toBe('stock_bajo');
    expect(getStockStatus({ quantity: 6, minStock: 5 })).toBe('disponible');
    expect(getStockStatus({ quantity: 2, minStock: 0 })).toBe('disponible');

    const item = {
      id: 'stk-1',
      code: 'STK-MAT-001',
      name: 'Cable EVA 2.5mm',
      category: 'materiales' as const,
      unit: 'rollo',
      quantity: 5,
      minStock: 2,
      location: 'Bodega A',
      notes: 'Libre de halógeno',
      createdBy: adminUser.id,
      createdAt: '',
      updatedAt: '',
    };

    expect(
      validateStockMovementInput(
        {
          stockItemId: item.id,
          movementType: 'retiro',
          quantity: 2,
          projectId: null,
          withdrawnByUserId: employeeA.id,
          movementDate: '2026-12-20',
          notes: '',
        },
        item,
      ),
    ).toBe('Debes seleccionar el proyecto de destino.');

    expect(
      validateStockMovementInput(
        {
          stockItemId: item.id,
          movementType: 'retiro',
          quantity: 6,
          projectId: 'proj-1',
          withdrawnByUserId: employeeA.id,
          movementDate: '2026-12-20',
          notes: '',
        },
        item,
      ),
    ).toBe('Stock insuficiente. Disponible: 5 rollo.');

    expect(
      validateStockMovementInput(
        {
          stockItemId: item.id,
          movementType: 'retiro',
          quantity: 2,
          projectId: 'proj-1',
          withdrawnByUserId: '',
          movementDate: '2026-12-20',
          notes: '',
        },
        item,
      ),
    ).toBe('Debes seleccionar el usuario responsable.');

    expect(
      validateStockMovementInput(
        {
          stockItemId: item.id,
          movementType: 'ingreso',
          quantity: 3,
          projectId: null,
          withdrawnByUserId: adminUser.id,
          movementDate: '2026-12-20',
          notes: 'Compra proveedor',
        },
        item,
      ),
    ).toBeNull();

    expect(computeNextStockQuantity(5, 'retiro', 2.5)).toBe(2.5);
    expect(computeNextStockQuantity(5, 'devolucion', 2.5)).toBe(7.5);
    expect(computeNextStockQuantity(5, 'ingreso', 3)).toBe(8);
    expect(computeRevertedStockQuantity(2.5, 'retiro', 2.5)).toBe(5);
    expect(computeRevertedStockQuantity(7.5, 'devolucion', 2.5)).toBe(5);
    expect(computeRevertedStockQuantity(1, 'ingreso', 3)).toBe(0);
  });

  it('filtra stock por categoría/texto sin acentos y aplica permisos de logística', () => {
    const items = [
      {
        id: 's1',
        code: 'STK-MAT-001',
        name: 'Tubería PVC 20mm',
        category: 'materiales' as const,
        unit: 'Unid',
        quantity: 10,
        minStock: 2,
        location: 'Estante B',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 's2',
        code: 'STK-EPP-001',
        name: 'Casco Dieléctrico',
        category: 'epp' as const,
        unit: 'Unid',
        quantity: 5,
        minStock: 2,
        location: 'Casillero 1',
        notes: 'ANSI',
        createdBy: adminUser.id,
        createdAt: '',
        updatedAt: '',
      },
    ];

    expect(searchStockItems(items, 'dielectrico', 'all')).toEqual([items[1]]);
    expect(searchStockItems(items, 'tuberia', 'materiales')).toEqual([items[0]]);
    expect(searchStockItems(items, 'tuberia', 'epp')).toHaveLength(0);

    expect(canViewLogistics(adminUser)).toBe(true);
    expect(canViewLogistics(employeeA)).toBe(true);
    expect(canManageStock(adminUser)).toBe(true);
    expect(canManageStock(employeeA)).toBe(false);
    expect(canRecordStockMovement(employeeA)).toBe(true);
    expect(canRecordStockEntry(adminUser)).toBe(true);
    expect(canRecordStockEntry(employeeA)).toBe(false);
    expect(canDeleteStockMovement(adminUser)).toBe(true);
    expect(canDeleteStockMovement(employeeA)).toBe(false);

    const movOwn = {
      id: 'm1',
      stockItemId: 's1',
      movementType: 'retiro' as const,
      quantity: 1,
      projectId: 'proj-other',
      withdrawnByUserId: employeeA.id,
      movementDate: '2026-12-20',
      notes: '',
      createdBy: adminUser.id,
      createdAt: '',
    };
    const movAssignedProject = { ...movOwn, id: 'm2', withdrawnByUserId: 'other-user', projectId: 'proj-1' };
    const movUnrelated = { ...movOwn, id: 'm3', withdrawnByUserId: 'other-user', projectId: 'proj-2' };

    expect(canViewStockMovement(adminUser, movUnrelated, new Set())).toBe(true);
    expect(canViewStockMovement(employeeA, movOwn, new Set())).toBe(true);
    expect(canViewStockMovement(employeeA, movAssignedProject, new Set(['proj-1']))).toBe(true);
    expect(canViewStockMovement(employeeA, movUnrelated, new Set(['proj-1']))).toBe(false);
  });
});

describe('Módulo de Finanzas (Caja, Rentabilidad, Cobros/Pagos, IVA 19% y Fijos)', () => {
  it('restringe acceso exclusivamente a Administrador', () => {
    expect(canViewFinance(adminUser)).toBe(true);
    expect(canManageFinance(adminUser)).toBe(true);
    expect(canViewFinance(employeeA)).toBe(false);
    expect(canManageFinance(employeeA)).toBe(false);
  });

  it('calcula desglose Neto + IVA 19% para facturas y 0 para boletas', () => {
    expect(calculateTaxBreakdown(119000, 'factura', 19, false)).toEqual({
      netAmount: 100000,
      taxAmount: 19000,
      totalAmount: 119000,
    });
    expect(calculateTaxBreakdown(100000, 'factura', 19, true)).toEqual({
      netAmount: 100000,
      taxAmount: 19000,
      totalAmount: 119000,
    });
    expect(calculateTaxBreakdown(50000, 'boleta', 19, false)).toEqual({
      netAmount: 0,
      taxAmount: 0,
      totalAmount: 50000,
    });
  });

  it('unifica caja de Proyectos, Logística y Empresa, separa retiros y calcula IVA/punto de equilibrio', () => {
    const projects: Project[] = [
      {
        id: 'p1',
        projectNumber: 'PROY-2026-001',
        clientId: 'c1',
        quoteId: null,
        title: 'Tablero general',
        description: '',
        address: '',
        status: 'en_curso',
        priority: 'media',
        startDate: '2026-12-01',
        dueDate: '2026-12-30',
        budgetAmount: 1500000,
        budgetEstimates: createEmptyProjectEstimates(),
        expenses: [
          {
            id: 'pe1',
            category: 'materiales',
            description: 'Cableado proyecto',
            amount: 119000,
            date: '2026-12-10',
            documentRef: 'FC-1',
            documentType: 'factura',
            netAmount: 100000,
            taxAmount: 19000,
            createdBy: adminUser.id,
            createdAt: '2026-12-10T10:00:00Z',
          },
        ],
        advances: [
          {
            id: 'pa1',
            amount: 1000000,
            date: '2026-12-05',
            description: 'Abono inicial',
            method: 'transferencia',
            bank: 'BancoEstado',
            senderName: 'Cliente Uno',
            operationNumber: 'OP-1',
            receiptPath: '',
            createdBy: adminUser.id,
            createdAt: '2026-12-05T10:00:00Z',
          },
        ],
        progress: 50,
        assignedUserIds: [],
        tasks: [],
        notes: [],
        attachments: [],
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-10T10:00:00Z',
      },
    ];

    const logisticsPurchases = [
      {
        id: 'lp1',
        stockItemId: 's1',
        stockMovementId: null,
        category: 'materiales' as const,
        description: 'Stock cables',
        amount: 238000,
        date: '2026-12-12',
        documentRef: 'FC-2',
        documentType: 'factura' as const,
        vendor: 'Dartel',
        quantity: 2,
        unit: 'rollo',
        unitPrice: 100000,
        discountPercent: 0,
        netAmount: 200000,
        taxAmount: 38000,
        receiptPath: '',
        sourceApp: 'workdesk_gastos',
        createdBy: adminUser.id,
        createdAt: '2026-12-12T10:00:00Z',
      },
    ];

    const financeTransactions = [
      {
        id: 'ft1',
        txType: 'egreso' as const,
        category: 'arriendo',
        description: 'Arriendo bodega',
        amount: 119000,
        txDate: '2026-12-05',
        paymentMethod: 'transferencia' as const,
        documentType: 'factura' as const,
        documentRef: 'FA-9',
        netAmount: 100000,
        taxAmount: 19000,
        counterparty: 'Inmobiliaria',
        projectId: null,
        obligationId: null,
        recurringId: null,
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-05T11:00:00Z',
        updatedAt: '2026-12-05T11:00:00Z',
      },
      {
        id: 'ft2',
        txType: 'retiro_socio' as const,
        category: 'retiro_utilidades',
        description: 'Retiro socio',
        amount: 200000,
        txDate: '2026-12-15',
        paymentMethod: 'transferencia' as const,
        documentType: 'sin_documento' as const,
        documentRef: '',
        netAmount: 0,
        taxAmount: 0,
        counterparty: 'Socio 1',
        projectId: null,
        obligationId: null,
        recurringId: null,
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-15T11:00:00Z',
        updatedAt: '2026-12-15T11:00:00Z',
      },
      {
        id: 'ft3',
        txType: 'ingreso' as const,
        category: 'pago_cliente',
        description: 'Pago parcial factura venta',
        amount: 50000,
        txDate: '2026-12-18',
        paymentMethod: 'transferencia' as const,
        documentType: 'factura' as const,
        documentRef: 'FE-1',
        netAmount: 42017,
        taxAmount: 7983,
        counterparty: 'Cliente Uno',
        projectId: 'p1',
        obligationId: 'ob1', // debe excluirse del IVA para no duplicar la obligación
        recurringId: null,
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-18T11:00:00Z',
        updatedAt: '2026-12-18T11:00:00Z',
      },
    ];

    const obligations = [
      {
        id: 'ob1',
        direction: 'por_cobrar' as const,
        title: 'Factura venta #1',
        counterparty: 'Cliente Uno',
        clientId: 'c1',
        projectId: 'p1',
        category: 'pago_cliente',
        documentType: 'factura' as const,
        documentRef: 'FE-1',
        totalAmount: 595000,
        paidAmount: 50000,
        netAmount: 500000,
        taxAmount: 95000,
        issueDate: '2026-12-08',
        dueDate: '2026-12-10',
        status: 'parcial' as const,
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-08T10:00:00Z',
        updatedAt: '2026-12-18T10:00:00Z',
      },
    ];

    expect(getEffectiveObligationStatus(obligations[0], '2026-12-21')).toBe('vencida');
    expect(getEffectiveObligationStatus(obligations[0], '2026-12-09')).toBe('parcial');

    const ledger = buildUnifiedLedger(projects, logisticsPurchases, financeTransactions, []);
    const summary = calculateFinanceSummary(ledger, obligations, '2026-12', '2026-12-21');
    expect(summary.totalIncome).toBe(1050000);
    expect(summary.projectExpenses).toBe(119000);
    expect(summary.logisticsExpenses).toBe(238000);
    expect(summary.companyExpenses).toBe(119000);
    expect(summary.totalOperatingExpenses).toBe(476000);
    expect(summary.operatingProfit).toBe(574000);
    expect(summary.partnerWithdrawals).toBe(200000);
    expect(summary.netCashFlow).toBe(374000);
    expect(summary.pendingReceivables).toBe(545000);
    expect(summary.overdueReceivables).toBe(545000);

    const iva = calculateMonthlyIvaReport(
      '2026-12',
      projects,
      logisticsPurchases,
      financeTransactions,
      obligations,
    );
    expect(iva.totalDebitIva).toBe(95000); // no duplica ft3 con obligationId
    expect(iva.totalCreditIva).toBe(19000 + 38000 + 19000);
    expect(iva.ivaBalance).toBe(19000);

    expect(calculateBreakEvenRevenue(600000, 30)).toBe(2000000);

    const csv = buildFinanceLedgerCsv(ledger, '2026-12');
    expect(csv).toContain('WorkDesk — Reporte Financiero');
    expect(csv).toContain('Stock cables');
    expect(csv).toContain('Arriendo bodega');
  });

  it('agrupa múltiples ítems de una misma factura de compra en una sola fila en IVA Crédito', () => {
    const projects: Project[] = [
      {
        id: 'p1',
        projectNumber: 'PROY-2026-001',
        clientId: 'c1',
        quoteId: null,
        title: 'Obra',
        description: '',
        address: '',
        status: 'en_curso',
        priority: 'media',
        startDate: '2026-12-01',
        dueDate: null,
        budgetAmount: 500000,
        budgetEstimates: createEmptyProjectEstimates(),
        expenses: [
          {
            id: 'e1',
            category: 'materiales',
            description: 'Flapper cadena',
            amount: 6815,
            date: '2026-12-10',
            documentRef: '',
            documentType: 'factura',
            vendor: 'HIDROCENTRO LTDA',
            netAmount: 5727,
            taxAmount: 1088,
            receiptPath: 'u1/fac-1.jpg',
            createdBy: adminUser.id,
            createdAt: '2026-12-10T10:00:00Z',
          },
          {
            id: 'e2',
            category: 'materiales',
            description: 'Copla soldar 32mm',
            amount: 259,
            date: '2026-12-10',
            documentRef: '',
            documentType: 'factura',
            vendor: 'HIDROCENTRO LTDA',
            netAmount: 218,
            taxAmount: 41,
            receiptPath: 'u1/fac-1.jpg',
            createdBy: adminUser.id,
            createdAt: '2026-12-10T10:00:00Z',
          },
        ],
        advances: [],
        progress: 0,
        assignedUserIds: [],
        tasks: [],
        notes: [],
        attachments: [],
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-10T10:00:00Z',
      },
    ];

    const logisticsPurchases = [
      {
        id: 'lp1',
        stockItemId: 's1',
        stockMovementId: null,
        category: 'materiales' as const,
        description: 'Codo 32mm',
        amount: 11900,
        date: '2026-12-11',
        documentRef: 'FC-900',
        documentType: 'factura' as const,
        vendor: 'Dartel',
        quantity: 1,
        unit: 'Unid',
        unitPrice: 10000,
        discountPercent: 0,
        netAmount: 10000,
        taxAmount: 1900,
        receiptPath: '',
        sourceApp: 'workdesk_gastos',
        createdBy: adminUser.id,
        createdAt: '2026-12-11T10:00:00Z',
      },
      {
        id: 'lp2',
        stockItemId: 's2',
        stockMovementId: null,
        category: 'materiales' as const,
        description: 'Tee 32mm',
        amount: 23800,
        date: '2026-12-11',
        documentRef: 'FC-900',
        documentType: 'factura' as const,
        vendor: 'Dartel',
        quantity: 2,
        unit: 'Unid',
        unitPrice: 10000,
        discountPercent: 0,
        netAmount: 20000,
        taxAmount: 3800,
        receiptPath: '',
        sourceApp: 'workdesk_gastos',
        createdBy: adminUser.id,
        createdAt: '2026-12-11T10:00:00Z',
      },
    ];

    const iva = calculateMonthlyIvaReport('2026-12', projects, logisticsPurchases, [], []);
    expect(iva.creditItems).toHaveLength(2);

    const logRow = iva.creditItems.find((r) => r.sourceLabel === 'Logística')!;
    expect(logRow.counterparty).toBe('Dartel');
    expect(logRow.documentRef).toBe('FC-900');
    expect(logRow.description).toBe('Factura FC-900');
    expect(logRow.netAmount).toBe(30000);
    expect(logRow.taxAmount).toBe(5700);
    expect(logRow.itemCount).toBe(2);

    const projRow = iva.creditItems.find((r) => r.sourceLabel === 'PROY-2026-001')!;
    expect(projRow.counterparty).toBe('HIDROCENTRO LTDA');
    expect(projRow.description).toBe('Factura de compra');
    expect(projRow.netAmount).toBe(5945);
    expect(projRow.taxAmount).toBe(1129);
    expect(projRow.itemCount).toBe(2);
  });

  it('paga un gasto fijo individual y permite adjuntar comprobante sin duplicar el mes', async () => {
    const state = createCleanProductionSnapshot();
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveFinanceRecurringExpense: async (item: (typeof state.financeRecurringExpenses)[number]) => {
        state.financeRecurringExpenses.push(item);
        return item;
      },
      saveFinanceTransaction: async (tx: (typeof state.financeTransactions)[number]) => {
        const idx = state.financeTransactions.findIndex((t) => t.id === tx.id);
        if (idx >= 0) {
          state.financeTransactions[idx] = tx;
        } else {
          state.financeTransactions.push(tx);
        }
        return tx;
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);
    const rec = await useCases.createFinanceRecurringExpense(adminUser, {
      name: 'Arriendo bodega',
      category: 'arriendo',
      amount: 500000,
      dayOfMonth: 5,
      paymentMethod: 'transferencia',
      documentType: 'factura',
      counterparty: 'Inmobiliaria Sur',
      active: true,
      notes: '',
    });

    const paid = await useCases.paySingleRecurringExpense(adminUser, rec.id, '2026-12');
    expect(paid.recurringId).toBe(rec.id);
    expect(paid.txDate).toBe('2026-12-05');
    expect(paid.receiptPath).toBe('');

    await expect(
      useCases.paySingleRecurringExpense(adminUser, rec.id, '2026-12'),
    ).rejects.toThrow('Este gasto fijo ya fue pagado en este mes.');

    const attached = await useCases.attachFinanceTransactionReceipt(
      adminUser,
      paid.id,
      'u-admin/fin-fijo-123.pdf',
    );
    expect(attached.receiptPath).toBe('u-admin/fin-fijo-123.pdf');

    const paidOtherMonth = await useCases.paySingleRecurringExpense(
      adminUser,
      rec.id,
      '2027-01',
      'u-admin/fin-fijo-enero.jpg',
    );
    expect(paidOtherMonth.txDate).toBe('2027-01-05');
    expect(paidOtherMonth.receiptPath).toBe('u-admin/fin-fijo-enero.jpg');
  });
});

describe('Documentos adjuntos en Cotizaciones y Proyectos', () => {
  it('clasifica, valida formatos/tamaño y deduplica adjuntos', () => {
    expect(getDocumentKind('plano_electrico.dwg')).toBe('cad');
    expect(getDocumentKind('especificacion.docx')).toBe('word');
    expect(getDocumentKind('cotizacion.pdf')).toBe('pdf');
    expect(getDocumentKind('presupuesto.xlsx')).toBe('spreadsheet');
    expect(getDocumentKind('notas.txt')).toBe('text');
    expect(getDocumentKind('foto.png')).toBe('image');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2.00 MB');

    expect(validateDocumentFile({ name: 'plano.dwg', size: 1024 })).toBeNull();
    expect(validateDocumentFile({ name: 'memoria.docx', size: 2048 })).toBeNull();
    expect(validateDocumentFile({ name: 'virus.exe', size: 1024 })).toContain('.exe');
    expect(validateDocumentFile({ name: 'gigante.pdf', size: 30 * 1024 * 1024 })).toContain(
      '25 MB',
    );

    const a = {
      id: '1',
      name: 'plano.dwg',
      storagePath: 'u1/quotes/plano.dwg',
      mimeType: 'application/octet-stream',
      sizeBytes: 100,
      uploadedBy: adminUser.id,
      uploadedAt: '2026-12-21T00:00:00Z',
    };
    const b = { ...a, id: '2', name: 'plano-dup.dwg' };
    expect(mergeUniqueAttachments([a], [b])).toHaveLength(1);
  });

  it('hereda los adjuntos de una cotización aprobada al proyecto y los mantiene visibles para empleados asignados', async () => {
    const state = createCleanProductionSnapshot();
    const doc = {
      id: 'doc-1',
      name: 'Plano_Tablero.dwg',
      storagePath: 'u-admin/quotes/plano.dwg',
      mimeType: 'application/octet-stream',
      sizeBytes: 42000,
      uploadedBy: adminUser.id,
      uploadedAt: '2026-12-21T00:00:00Z',
    };
    const quote = makeQuote({
      id: 'q-doc',
      status: 'aprobado',
      attachments: [doc],
    });
    state.quotes.push(quote);

    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveQuote: async (q: Quote) => {
        const idx = state.quotes.findIndex((item) => item.id === q.id);
        if (idx >= 0) state.quotes[idx] = q;
        else state.quotes.push(q);
        return q;
      },
      saveProject: async (p: Project) => {
        const idx = state.projects.findIndex((item) => item.id === p.id);
        if (idx >= 0) state.projects[idx] = p;
        else state.projects.push(p);
        return p;
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);
    const createdProject = await useCases.convertQuoteToProject(adminUser, quote.id, {
      title: 'Proyecto con planos',
      description: 'Obra',
      address: 'Santiago',
      priority: 'alta',
      startDate: '2026-12-21',
      dueDate: '2027-01-10',
      assignedUserIds: [employeeA.id],
      importItemsAsTasks: false,
    });

    expect(createdProject.attachments).toHaveLength(1);
    expect(createdProject.attachments[0].name).toBe('Plano_Tablero.dwg');

    const employeeWorkspace = await useCases.getVisibleWorkspace(employeeA);
    expect(employeeWorkspace.projects).toHaveLength(1);
    expect(employeeWorkspace.projects[0].attachments).toHaveLength(1);
    expect(employeeWorkspace.projects[0].attachments[0].storagePath).toBe(
      'u-admin/quotes/plano.dwg',
    );
  });
});

describe('Versionado de cotizaciones', () => {
  it('parsea folios, genera COT-YYYY-NNN-V01 y crea versiones correlativas agrupadas', () => {
    expect(parseQuoteNumber('COT-2026-001-V02')).toEqual({
      baseNumber: 'COT-2026-001',
      year: 2026,
      sequence: 1,
      version: 2,
      hasVersionSuffix: true,
    });
    expect(parseQuoteNumber('PRES-2026-003')).toEqual({
      baseNumber: 'COT-2026-003',
      year: 2026,
      sequence: 3,
      version: 1,
      hasVersionSuffix: false,
    });

    const nextNew = generateNextNewQuoteNumber(
      ['COT-2026-001-V01', 'COT-2026-001-V02', 'COT-2026-004'],
      2026,
    );
    expect(nextNew).toBe('COT-2026-005-V01');

    const v1 = makeQuote({
      id: 'q-v1',
      quoteNumber: 'COT-2026-002-V01',
      versionGroupId: 'q-v1',
      versionNumber: 1,
      updatedAt: '2026-12-01T10:00:00Z',
    });
    const v2 = makeQuote({
      id: 'q-v2',
      quoteNumber: 'COT-2026-002-V02',
      versionGroupId: 'q-v1',
      versionNumber: 2,
      parentQuoteId: 'q-v1',
      updatedAt: '2026-12-02T10:00:00Z',
    });
    const other = makeQuote({
      id: 'q-o',
      quoteNumber: 'COT-2026-003-V01',
      versionGroupId: 'q-o',
      versionNumber: 1,
      updatedAt: '2026-12-01T12:00:00Z',
    });

    expect(generateNextQuoteVersion(v1, [v1, v2, other])).toEqual({
      versionGroupId: 'q-v1',
      versionNumber: 3,
      quoteNumber: 'COT-2026-002-V03',
    });

    const versions = getQuoteVersions(v2, [v2, v1, other]);
    expect(versions.map((q) => q.quoteNumber)).toEqual([
      'COT-2026-002-V01',
      'COT-2026-002-V02',
    ]);

    const grouped = groupQuotesByLatestVersion([v1, v2, other]);
    expect(grouped).toHaveLength(2);
    expect(grouped[0].latest.quoteNumber).toBe('COT-2026-002-V02');
    expect(grouped[0].versionCount).toBe(2);
  });

  it('solo permite crear nuevas versiones a partir de cotizaciones rechazadas', () => {
    const statuses: Quote['status'][] = [
      'borrador',
      'en_revision',
      'enviado',
      'aprobado',
      'rechazado',
    ];
    for (const status of statuses) {
      const q = makeQuote({ status, createdBy: employeeA.id });
      const expected = status === 'rechazado';
      expect(canCreateQuoteVersion(adminUser, q)).toBe(expected);
      expect(canCreateQuoteVersion(employeeA, q)).toBe(expected);
      expect(canCreateQuoteVersion(employeeB, q)).toBe(false);
    }
  });

  it('crea nueva versión desde AppUseCases conservando grupo y adjuntos sin modificar V01', async () => {
    const state = createCleanProductionSnapshot();
    const doc = {
      id: 'd1',
      name: 'Especificacion.pdf',
      storagePath: 'u-admin/quotes/spec.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 12000,
      uploadedBy: adminUser.id,
      uploadedAt: '2026-12-21T00:00:00Z',
    };
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveQuote: async (q: Quote) => {
        const idx = state.quotes.findIndex((item) => item.id === q.id);
        if (idx >= 0) state.quotes[idx] = q;
        else state.quotes.push(q);
        return q;
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);
    const v1 = await useCases.createQuote(adminUser, {
      clientId: 'c-1',
      title: 'Trabajo base',
      description: 'Versión inicial',
      validUntil: '2026-12-31',
      items: [{ description: 'Ítem A', quantity: 1, unitPrice: 100000 }],
      discountPercent: 0,
      notes: '',
      attachments: [doc],
    });
    expect(v1.quoteNumber.endsWith('-V01')).toBe(true);
    expect(v1.versionGroupId).toBe(v1.id);
    expect(v1.versionNumber).toBe(1);

    await expect(
      useCases.createQuoteVersion(adminUser, v1.id, {
        clientId: 'c-1',
        title: 'Trabajo base',
        description: 'Intento inválido desde borrador',
        validUntil: '2027-01-15',
        items: [{ description: 'Ítem A', quantity: 1, unitPrice: 100000 }],
        discountPercent: 0,
        notes: '',
        attachments: [doc],
      }),
    ).rejects.toThrow(/rechazada/i);

    await useCases.changeQuoteStatus(adminUser, v1.id, 'rechazado');

    const v2 = await useCases.createQuoteVersion(adminUser, v1.id, {
      clientId: 'c-1',
      title: 'Trabajo base',
      description: 'Versión ajustada',
      validUntil: '2027-01-15',
      items: [
        { description: 'Ítem A', quantity: 1, unitPrice: 100000 },
        { description: 'Ítem B', quantity: 2, unitPrice: 50000 },
      ],
      discountPercent: 5,
      notes: 'Incluye cambios solicitados',
      attachments: [doc],
    });
    expect(v2.quoteNumber).toBe(v1.quoteNumber.replace('-V01', '-V02'));
    expect(v2.versionGroupId).toBe(v1.id);
    expect(v2.versionNumber).toBe(2);
    expect(v2.parentQuoteId).toBe(v1.id);
    expect(v2.attachments).toHaveLength(1);
    expect(state.quotes.find((q) => q.id === v1.id)?.items).toHaveLength(1);
  });
});

describe('Ordenamiento del más reciente al más antiguo', () => {
  it('compara fechas descendentes y ordena por fecha principal, createdAt y updatedAt', () => {
    expect(compareDescDate('2026-12-20', '2026-12-22')).toBeGreaterThan(0);
    expect(compareDescDate('2026-12-22', '2026-12-20')).toBeLessThan(0);
    expect(compareDescDate('', '2026-12-20')).toBeGreaterThan(0);
    expect(compareDescDate('2026-12-20', '')).toBeLessThan(0);

    const rows = [
      { id: 'old', date: '2026-01-10', createdAt: '2026-01-10T09:00:00Z', updatedAt: '' },
      { id: 'mid', date: '2026-06-15', createdAt: '2026-06-15T09:00:00Z', updatedAt: '' },
      { id: 'mid-new', date: '2026-06-15', createdAt: '2026-06-15T12:00:00Z', updatedAt: '' },
      { id: 'newest', date: '2026-12-20', createdAt: '2026-12-20T09:00:00Z', updatedAt: '' },
    ];
    expect(sortMostRecentFirst(rows, (r) => r.date).map((r) => r.id)).toEqual([
      'newest',
      'mid-new',
      'mid',
      'old',
    ]);
    // No muta el arreglo original
    expect(rows.map((r) => r.id)).toEqual(['old', 'mid', 'mid-new', 'newest']);
  });

  it('ordena materiales, mano de obra y stock del más reciente al más antiguo sin búsqueda', () => {
    const mats = [
      {
        id: 'm-old',
        code: 'MAT-GEN-001',
        name: 'Alambre',
        unit: 'ml',
        defaultYield: 1,
        unitPrice: 100,
        category: 'General',
        supplier: '',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-01-01T10:00:00Z',
        updatedAt: '2026-01-01T10:00:00Z',
      },
      {
        id: 'm-new',
        code: 'MAT-GEN-002',
        name: 'Zinc',
        unit: 'Unid',
        defaultYield: 1,
        unitPrice: 500,
        category: 'General',
        supplier: '',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
    ];
    expect(searchMaterials(mats, '').map((m) => m.id)).toEqual(['m-new', 'm-old']);

    const labor = [
      {
        id: 'l-old',
        code: 'MO-001',
        name: 'Ayudante',
        unit: 'hr',
        category: 'mano_obra' as const,
        defaultYield: 1,
        unitPrice: 10000,
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-01-01T10:00:00Z',
        updatedAt: '2026-01-01T10:00:00Z',
      },
      {
        id: 'l-new',
        code: 'MO-002',
        name: 'Soldador',
        unit: 'hr',
        category: 'mano_obra' as const,
        defaultYield: 1,
        unitPrice: 20000,
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
    ];
    expect(searchLaborItems(labor, '').map((l) => l.id)).toEqual(['l-new', 'l-old']);

    const stock = [
      {
        id: 's-old',
        code: 'STK-MAT-001',
        name: 'Abrazadera',
        category: 'materiales' as const,
        unit: 'Unid',
        quantity: 5,
        minStock: 1,
        location: '',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-01-01T10:00:00Z',
        updatedAt: '2026-01-01T10:00:00Z',
      },
      {
        id: 's-new',
        code: 'STK-MAT-002',
        name: 'Válvula',
        category: 'materiales' as const,
        unit: 'Unid',
        quantity: 2,
        minStock: 1,
        location: '',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
    ];
    expect(searchStockItems(stock, '').map((s) => s.id)).toEqual(['s-new', 's-old']);
  });

  it('AppUseCases.getVisibleWorkspace retorna listados del más reciente al más antiguo', async () => {
    const state = createCleanProductionSnapshot();
    state.clients = [
      {
        id: 'c-old',
        clientType: 'persona_natural',
        name: 'Antiguo',
        company: '',
        rut: '',
        email: '',
        phone: '',
        address: '',
        branchAddress: '',
        contactName: '',
        contactRut: '',
        contactEmail: '',
        contactPhone: '',
        notes: '',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'c-new',
        clientType: 'persona_natural',
        name: 'Reciente',
        company: '',
        rut: '',
        email: '',
        phone: '',
        address: '',
        branchAddress: '',
        contactName: '',
        contactRut: '',
        contactEmail: '',
        contactPhone: '',
        notes: '',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];
    state.quotes = [
      makeQuote({ id: 'q-old', createdAt: '2026-01-01T00:00:00Z' }),
      makeQuote({ id: 'q-new', createdAt: '2026-12-01T00:00:00Z' }),
    ];
    state.projects = [
      makeProject({
        id: 'p-old',
        createdAt: '2026-01-01T00:00:00Z',
        tasks: [
          {
            id: 't-old',
            title: 'T1',
            completed: false,
            createdAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 't-new',
            title: 'T2',
            completed: false,
            createdAt: '2026-12-01T00:00:00Z',
          },
        ],
        notes: [
          {
            id: 'n-old',
            authorId: adminUser.id,
            authorName: adminUser.fullName,
            content: 'N1',
            createdAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 'n-new',
            authorId: adminUser.id,
            authorName: adminUser.fullName,
            content: 'N2',
            createdAt: '2026-12-01T00:00:00Z',
          },
        ],
        expenses: [
          {
            id: 'e-old',
            category: 'materiales',
            description: 'G1',
            amount: 1000,
            date: '2026-01-05',
            documentRef: '',
            createdBy: adminUser.id,
            createdAt: '2026-01-05T00:00:00Z',
          },
          {
            id: 'e-new',
            category: 'materiales',
            description: 'G2',
            amount: 2000,
            date: '2026-12-05',
            documentRef: '',
            createdBy: adminUser.id,
            createdAt: '2026-12-05T00:00:00Z',
          },
        ],
      }),
      makeProject({ id: 'p-new', createdAt: '2026-12-01T00:00:00Z' }),
    ];

    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);
    const visible = await useCases.getVisibleWorkspace(adminUser);
    expect(visible.clients.map((c) => c.id)).toEqual(['c-new', 'c-old']);
    expect(visible.quotes.map((q) => q.id)).toEqual(['q-new', 'q-old']);
    expect(visible.projects.map((p) => p.id)).toEqual(['p-new', 'p-old']);
    const pOld = visible.projects.find((p) => p.id === 'p-old')!;
    expect(pOld.tasks.map((t) => t.id)).toEqual(['t-old', 't-new']);
    expect(pOld.notes.map((n) => n.id)).toEqual(['n-new', 'n-old']);
    expect(pOld.expenses.map((e) => e.id)).toEqual(['e-new', 'e-old']);
  });
});

describe('Eliminación de cotizaciones en modo Prueba vs Producción', () => {
  it('canDeleteQuote solo permite eliminar cotizaciones convertidas al Admin en demo', () => {
    const converted = makeQuote({ status: 'aprobado', convertedProjectId: 'p-1' });
    const draft = makeQuote({ status: 'borrador', convertedProjectId: null });

    expect(canDeleteQuote(adminUser, draft)).toBe(true);
    expect(canDeleteQuote(adminUser, draft, 'production')).toBe(true);
    expect(canDeleteQuote(adminUser, converted)).toBe(false);
    expect(canDeleteQuote(adminUser, converted, 'production')).toBe(false);
    expect(canDeleteQuote(adminUser, converted, 'demo')).toBe(true);
    expect(canDeleteQuote(employeeA, converted, 'demo')).toBe(false);
    expect(canDeleteQuote(employeeA, draft, 'demo')).toBe(false);
  });

  it('AppUseCases.deleteQuote bloquea en producción y elimina en cascada en demo', async () => {
    const buildState = () => {
      const state = createCleanProductionSnapshot();
      state.quotes = [
        makeQuote({ id: 'q-target', convertedProjectId: 'p-target', status: 'aprobado' }),
        makeQuote({ id: 'q-other', convertedProjectId: 'p-other', status: 'aprobado' }),
      ];
      state.projects = [
        makeProject({ id: 'p-target', quoteId: 'q-target' }),
        makeProject({ id: 'p-other', quoteId: 'q-other' }),
      ];
      state.financeObligations = [
        {
          id: 'obl-target',
          direction: 'por_cobrar',
          title: 'Cobro target',
          counterparty: 'Cliente A',
          clientId: null,
          projectId: 'p-target',
          category: 'pago_cliente',
          documentType: 'factura',
          documentRef: 'FE-1',
          totalAmount: 100000,
          paidAmount: 50000,
          netAmount: 0,
          taxAmount: 0,
          issueDate: '2026-12-01',
          dueDate: '2026-12-30',
          status: 'parcial',
          notes: '',
          createdBy: adminUser.id,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
        {
          id: 'obl-other',
          direction: 'por_cobrar',
          title: 'Cobro otro',
          counterparty: 'Cliente B',
          clientId: null,
          projectId: 'p-other',
          category: 'pago_cliente',
          documentType: 'factura',
          documentRef: 'FE-2',
          totalAmount: 200000,
          paidAmount: 0,
          netAmount: 0,
          taxAmount: 0,
          issueDate: '2026-12-01',
          dueDate: '2026-12-30',
          status: 'pendiente',
          notes: '',
          createdBy: adminUser.id,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ];
      state.financeTransactions = [
        {
          id: 'tx-direct',
          txType: 'ingreso',
          category: 'abono_proyecto',
          description: 'Abono directo',
          amount: 80000,
          txDate: '2026-12-05',
          paymentMethod: 'transferencia',
          documentType: 'sin_documento',
          documentRef: '',
          netAmount: 0,
          taxAmount: 0,
          counterparty: 'Cliente A',
          projectId: 'p-target',
          obligationId: null,
          recurringId: null,
          notes: '',
          createdBy: adminUser.id,
          createdAt: '2026-12-05T00:00:00Z',
          updatedAt: '2026-12-05T00:00:00Z',
        },
        {
          id: 'tx-via-obl',
          txType: 'ingreso',
          category: 'pago_cliente',
          description: 'Pago obligación target',
          amount: 50000,
          txDate: '2026-12-06',
          paymentMethod: 'transferencia',
          documentType: 'factura',
          documentRef: 'FE-1',
          netAmount: 0,
          taxAmount: 0,
          counterparty: 'Cliente A',
          projectId: null,
          obligationId: 'obl-target',
          recurringId: null,
          notes: '',
          createdBy: adminUser.id,
          createdAt: '2026-12-06T00:00:00Z',
          updatedAt: '2026-12-06T00:00:00Z',
        },
        {
          id: 'tx-other',
          txType: 'ingreso',
          category: 'abono_proyecto',
          description: 'Abono otro proyecto',
          amount: 120000,
          txDate: '2026-12-07',
          paymentMethod: 'transferencia',
          documentType: 'sin_documento',
          documentRef: '',
          netAmount: 0,
          taxAmount: 0,
          counterparty: 'Cliente B',
          projectId: 'p-other',
          obligationId: null,
          recurringId: null,
          notes: '',
          createdBy: adminUser.id,
          createdAt: '2026-12-07T00:00:00Z',
          updatedAt: '2026-12-07T00:00:00Z',
        },
      ];
      return state;
    };

    const prodState = buildState();
    const prodRepo = {
      environment: 'production' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(prodState),
      deleteQuote: async (id: string) => {
        prodState.quotes = prodState.quotes.filter((q) => q.id !== id);
      },
      deleteProject: async (id: string) => {
        prodState.projects = prodState.projects.filter((p) => p.id !== id);
      },
      deleteFinanceTransaction: async (id: string) => {
        prodState.financeTransactions = prodState.financeTransactions.filter((t) => t.id !== id);
      },
      deleteFinanceObligation: async (id: string) => {
        prodState.financeObligations = prodState.financeObligations.filter((o) => o.id !== id);
      },
    } as unknown as DataRepository;

    await expect(new AppUseCases(prodRepo).deleteQuote(adminUser, 'q-target')).rejects.toThrow();
    expect(prodState.quotes).toHaveLength(2);
    expect(prodState.projects).toHaveLength(2);
    expect(prodState.financeTransactions).toHaveLength(3);
    expect(prodState.financeObligations).toHaveLength(2);

    const demoState = buildState();
    const demoRepo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(demoState),
      deleteQuote: async (id: string) => {
        demoState.quotes = demoState.quotes.filter((q) => q.id !== id);
      },
      deleteProject: async (id: string) => {
        demoState.projects = demoState.projects.filter((p) => p.id !== id);
      },
      deleteFinanceTransaction: async (id: string) => {
        demoState.financeTransactions = demoState.financeTransactions.filter((t) => t.id !== id);
      },
      deleteFinanceObligation: async (id: string) => {
        demoState.financeObligations = demoState.financeObligations.filter((o) => o.id !== id);
      },
    } as unknown as DataRepository;

    await new AppUseCases(demoRepo).deleteQuote(adminUser, 'q-target');
    expect(demoState.quotes.map((q) => q.id)).toEqual(['q-other']);
    expect(demoState.projects.map((p) => p.id)).toEqual(['p-other']);
    expect(demoState.financeObligations.map((o) => o.id)).toEqual(['obl-other']);
    expect(demoState.financeTransactions.map((t) => t.id)).toEqual(['tx-other']);
  });
});

describe('Control de sesión única por aplicación', () => {
  it('identifica navegador y sistema operativo con parseDeviceLabel', () => {
    expect(
      parseDeviceLabel(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      ),
    ).toBe('Chrome en Windows');
    expect(
      parseDeviceLabel(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
      ),
    ).toBe('Edge en Windows');
    expect(
      parseDeviceLabel(
        'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Safari/604.1',
      ),
    ).toBe('Safari en iPad');
    expect(
      parseDeviceLabel(
        'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe('Chrome en Android');
    expect(
      parseDeviceLabel(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
      ),
    ).toBe('Safari en Mac');
    expect(parseDeviceLabel('')).toBe('Navegador web');
  });

  it('construye y detecta mensajes de conflicto de sesión activa y cierre remoto', () => {
    const withDevice = formatActiveSessionConflictMessage('workdesk', 'Chrome en Windows');
    expect(withDevice).toContain('WorkDesk');
    expect(withDevice).toContain('Chrome en Windows');
    expect(isSessionConflictMessage(withDevice)).toBe(true);

    const withoutDevice = formatActiveSessionConflictMessage('workdesk_gastos');
    expect(withoutDevice).toContain('WorkDesk Gastos');
    expect(isSessionConflictMessage(withoutDevice)).toBe(true);

    expect(isSessionConflictMessage(SESSION_REVOKED_MESSAGE)).toBe(true);
    expect(isSessionConflictMessage('Invalid login credentials')).toBe(false);
  });

  it('permite solo al Administrador cerrar sesiones remotas y libera sesiones al desactivar usuario', async () => {
    const state = createCleanProductionSnapshot();
    state.profiles = [adminUser, employeeA];
    const releasedCalls: Array<{ targetUserId: string; appName?: string }> = [];

    const repo = {
      environment: 'production' as const,
      mode: 'supabase' as const,
      getSnapshot: async () => structuredClone(state),
      updateProfile: async (profile: typeof adminUser) => {
        const idx = state.profiles.findIndex((p) => p.id === profile.id);
        if (idx >= 0) state.profiles[idx] = profile;
        return profile;
      },
      forceReleaseUserSession: async (targetUserId: string, appName?: string) => {
        releasedCalls.push({ targetUserId, appName });
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    await expect(
      useCases.forceReleaseUserSession(employeeA, adminUser.id, 'workdesk'),
    ).rejects.toThrow();
    expect(releasedCalls).toHaveLength(0);

    await useCases.forceReleaseUserSession(adminUser, employeeA.id, 'workdesk_gastos');
    expect(releasedCalls).toEqual([
      { targetUserId: employeeA.id, appName: 'workdesk_gastos' },
    ]);

    await useCases.toggleTeamMemberActive(adminUser, employeeA.id);
    expect(releasedCalls).toHaveLength(2);
    expect(releasedCalls[1]).toEqual({ targetUserId: employeeA.id, appName: undefined });
  });
});

describe('Scopes de sincronización en tiempo real', () => {
  it('mapea tablas a scopes deduplicados y detecta si requiere validar sesión', () => {
    expect(tablesToWorkspaceScopes(['project_expenses', 'projects', 'quote_items'])).toEqual([
      'projects',
      'quotes',
    ]);
    expect(tablesToWorkspaceScopes(['finance_transactions', 'stock_movements'])).toEqual([
      'finance',
      'logistics',
    ]);
    expect(doesTableChangeRequireAuthCheck(['project_expenses', 'quotes'])).toBe(false);
    expect(doesTableChangeRequireAuthCheck(['user_active_sessions'])).toBe(true);
    expect(doesTableChangeRequireAuthCheck(['profiles'])).toBe(true);
  });

  it('getVisibleWorkspaceForScopes usa getPartialSnapshot y mantiene permisos/ordenamiento', async () => {
    const state = createCleanProductionSnapshot();
    let partialCalls: string[][] = [];
    let fullCalls = 0;

    const repo = {
      environment: 'production' as const,
      mode: 'supabase' as const,
      getSnapshot: async () => {
        fullCalls += 1;
        return structuredClone(state);
      },
      getPartialSnapshot: async (scopes: string[]) => {
        partialCalls.push(scopes);
        return structuredClone(state);
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);
    const visible = await useCases.getVisibleWorkspaceForScopes(employeeA, ['projects']);
    expect(fullCalls).toBe(0);
    expect(partialCalls).toEqual([['projects']]);
    expect(visible.financeTransactions).toEqual([]);
    expect(visible.activeSessions).toEqual([]);
  });
});

describe('Creación de usuarios exclusiva para Administrador (S-01)', () => {
  it('rechaza creación por empleado y exige contraseña mínima de 6 caracteres en Supabase', async () => {
    const createdCalls: Array<{ email: string; role: string; password?: string }> = [];
    const supaRepo = {
      environment: 'production' as const,
      mode: 'supabase' as const,
      createProfile: async (profile: typeof adminUser, _summary?: string, password?: string) => {
        createdCalls.push({ email: profile.email, role: profile.role, password });
        return profile;
      },
    } as unknown as DataRepository;

    const supaUseCases = new AppUseCases(supaRepo);
    await expect(
      supaUseCases.createTeamMember(employeeA, {
        fullName: 'Intruso',
        email: 'intruso@empresa.cl',
        password: 'password123',
        role: 'employee',
        jobTitle: 'Técnico',
      }),
    ).rejects.toThrow(/Administrador/);

    await expect(
      supaUseCases.createTeamMember(adminUser, {
        fullName: 'Nuevo Técnico',
        email: 'nuevo@empresa.cl',
        password: '123',
        role: 'employee',
        jobTitle: 'Técnico',
      }),
    ).rejects.toThrow(/6 caracteres/);

    const created = await supaUseCases.createTeamMember(adminUser, {
      fullName: 'Nuevo Técnico',
      email: 'NUEVO@empresa.cl',
      password: 'password123',
      role: 'employee',
      jobTitle: 'Técnico',
    });
    expect(created.email).toBe('nuevo@empresa.cl');
    expect(created.active).toBe(true);
    expect(createdCalls).toEqual([
      { email: 'nuevo@empresa.cl', role: 'employee', password: 'password123' },
    ]);

    const localCalls: string[] = [];
    const localRepo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      createProfile: async (profile: typeof adminUser) => {
        localCalls.push(profile.email);
        return profile;
      },
    } as unknown as DataRepository;
    await new AppUseCases(localRepo).createTeamMember(adminUser, {
      fullName: 'Demo Local',
      email: 'local@empresa.cl',
      role: 'employee',
      jobTitle: 'Técnico',
    });
    expect(localCalls).toEqual(['local@empresa.cl']);
  });
});

describe('Cuentas desactivadas (S-04)', () => {
  it('bloquea todos los permisos para empleado y administrador con active = false', () => {
    const inactiveEmployee: Profile = {
      ...employeeA,
      active: false,
    };
    const inactiveAdmin: Profile = {
      ...adminUser,
      active: false,
    };
    const quote = makeQuote({ createdBy: inactiveEmployee.id, status: 'borrador' });
    const project = makeProject({ assignedUserIds: [inactiveEmployee.id] });
    const movement = {
      id: 'm-1',
      stockItemId: 's-1',
      movementType: 'retiro' as const,
      quantity: 1,
      projectId: project.id,
      withdrawnByUserId: inactiveEmployee.id,
      movementDate: '2026-01-01',
      notes: '',
      createdBy: inactiveEmployee.id,
      createdAt: '2026-01-01T00:00:00Z',
    };
    const visibleProjects = new Set<string>([project.id]);

    for (const user of [inactiveEmployee, inactiveAdmin]) {
      expect(canEditClient(user)).toBe(false);
      expect(canViewQuote(user, quote)).toBe(false);
      expect(canEditQuote(user, quote)).toBe(false);
      expect(canCreateQuoteVersion(user, { ...quote, status: 'rechazado' })).toBe(false);
      expect(canApproveOrRejectQuote(user, quote)).toBe(false);
      expect(canConvertQuoteToProject(user, { ...quote, status: 'aprobado' })).toBe(false);
      expect(canDeleteQuote(user, quote, 'demo')).toBe(false);
      expect(canViewProject(user, project)).toBe(false);
      expect(canViewProjectBudget(user)).toBe(false);
      expect(canViewApus(user)).toBe(false);
      expect(canManageApus(user)).toBe(false);
      expect(canViewMaterials(user)).toBe(false);
      expect(canManageMaterials(user)).toBe(false);
      expect(canViewLaborItems(user)).toBe(false);
      expect(canManageLaborItems(user)).toBe(false);
      expect(canViewLogistics(user)).toBe(false);
      expect(canManageStock(user)).toBe(false);
      expect(canRecordStockMovement(user)).toBe(false);
      expect(canRecordStockEntry(user)).toBe(false);
      expect(canDeleteStockMovement(user)).toBe(false);
      expect(canViewStockMovement(user, movement, visibleProjects)).toBe(false);
      expect(canViewFinance(user)).toBe(false);
      expect(canManageFinance(user)).toBe(false);
    }
  });
});

describe('Ocultamiento financiero a empleados (S-05)', () => {
  it('sanitiza utilidades de cotizaciones, presupuestos de proyectos y finanzas para empleados', async () => {
    const baseItems = [
      {
        id: 'qi-1',
        description: 'Instalación tablero',
        quantity: 1,
        unitPrice: 100000,
        subtotal: 100000,
      },
    ];
    const totalsWithProfit = calculateQuoteTotals(baseItems, 0, 19, 25);
    const quoteWithProfit = makeQuote({
      id: 'q-profit',
      createdBy: employeeA.id,
      items: baseItems,
      subtotal: totalsWithProfit.subtotal,
      profitMarginPercent: totalsWithProfit.profitMarginPercent,
      profitAmount: totalsWithProfit.profitAmount,
      discountPercent: 0,
      discountAmount: totalsWithProfit.discountAmount,
      netTotal: totalsWithProfit.netTotal,
      taxPercent: 19,
      taxAmount: totalsWithProfit.taxAmount,
      total: totalsWithProfit.total,
    });
    const projectWithBudget = makeProject({
      id: 'p-budget',
      assignedUserIds: [employeeA.id],
      budgetAmount: 500000,
      budgetEstimates: {
        mano_obra: 100000,
        materiales: 200000,
        maquinarias_herramientas: 50000,
        servicios: 50000,
      },
      expenses: [
        {
          id: 'e-1',
          category: 'materiales',
          description: 'Cables',
          amount: 25000,
          date: '2026-01-01',
          documentRef: '123',
          createdBy: employeeA.id,
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
      advances: [
        {
          id: 'a-1',
          amount: 100000,
          date: '2026-01-01',
          description: 'Abono inicial',
          method: 'transferencia',
          bank: '',
          senderName: '',
          operationNumber: '',
          receiptPath: '',
          createdBy: adminUser.id,
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    const snapshot = createCleanProductionSnapshot();
    snapshot.quotes = [quoteWithProfit];
    snapshot.projects = [projectWithBudget];
    snapshot.financeTransactions = [
      {
        id: 'ft-1',
        txType: 'ingreso',
        category: 'pago_cliente',
        description: 'Factura cliente',
        amount: 500000,
        txDate: '2026-01-01',
        paymentMethod: 'transferencia',
        documentType: 'factura',
        documentRef: 'F-1',
        netAmount: 420168,
        taxAmount: 79832,
        counterparty: 'Cliente SpA',
        projectId: projectWithBudget.id,
        obligationId: null,
        recurringId: null,
        receiptPath: '',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];

    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => snapshot,
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    const empView = await useCases.getVisibleWorkspace(employeeA);
    expect(empView.quotes).toHaveLength(1);
    expect(empView.quotes[0].profitMarginPercent).toBe(0);
    expect(empView.quotes[0].profitAmount).toBe(0);
    expect(empView.quotes[0].netTotal).toBe(100000);
    expect(empView.quotes[0].taxAmount).toBe(19000);
    expect(empView.quotes[0].total).toBe(119000);
    expect(empView.projects[0].budgetAmount).toBeNull();
    expect(empView.projects[0].budgetEstimates.materiales).toBe(0);
    expect(empView.projects[0].expenses).toEqual([]);
    expect(empView.projects[0].advances).toEqual([]);
    expect(empView.financeTransactions).toEqual([]);

    const adminView = await useCases.getVisibleWorkspace(adminUser);
    expect(adminView.quotes[0].profitMarginPercent).toBe(25);
    expect(adminView.quotes[0].profitAmount).toBe(25000);
    expect(adminView.quotes[0].total).toBe(totalsWithProfit.total);
    expect(adminView.projects[0].budgetAmount).toBe(500000);
    expect(adminView.financeTransactions).toHaveLength(1);
  });
});

describe('Seguridad de adjuntos y CSV (S-07)', () => {
  it('bloquea extensiones y MIME peligrosos y solo acepta extensiones en lista blanca', () => {
    for (const bad of [
      { name: 'evil.html', size: 100, type: 'text/html' },
      { name: 'evil.htm', size: 100, type: 'text/html' },
      { name: 'vector.svg', size: 100, type: 'image/svg+xml' },
      { name: 'doc.xhtml', size: 100, type: 'application/xhtml+xml' },
      { name: 'run.js', size: 100, type: 'text/javascript' },
      { name: 'disguised.pdf', size: 100, type: 'text/html' },
      { name: 'unknown.bin', size: 100, type: 'application/octet-stream' },
    ]) {
      expect(validateDocumentFile(bad)).not.toBeNull();
    }

    for (const ok of [
      { name: 'presupuesto.pdf', size: 1024, type: 'application/pdf' },
      { name: 'plano.dwg', size: 2048, type: 'application/octet-stream' },
      { name: 'especificaciones.docx', size: 2048 },
      { name: 'cubicación.xlsx', size: 2048 },
      { name: 'foto.jpg', size: 2048, type: 'image/jpeg' },
    ]) {
      expect(validateDocumentFile(ok)).toBeNull();
    }

    expect(getDocumentKind('evil.svg', 'image/svg+xml')).toBe('other');
    expect(getDocumentKind('page.html', 'text/html')).toBe('other');
    expect(getDocumentKind('plano.pdf', 'text/html')).toBe('other');
  });

  it('valida rutas de Storage y data URLs locales', () => {
    expect(isSafeStoragePath('user-1/quotes/123-plano.dwg')).toBe(true);
    expect(isSafeStoragePath('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
    expect(isSafeStoragePath('https://evil.com/a.pdf')).toBe(false);
    expect(isSafeStoragePath('../escape.pdf')).toBe(false);
    expect(isSafeStoragePath('/abs/file.pdf')).toBe(false);

    expect(isSafeLocalDataUrl('data:application/pdf;base64,JVBERi0=')).toBe(true);
    expect(isSafeLocalDataUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
    expect(isSafeLocalDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
  });

  it('neutraliza CSV Formula Injection conservando montos numéricos negativos', () => {
    const csv = buildFinanceLedgerCsv(
      [
        {
          id: 'mov-1',
          source: 'empresa',
          sourceId: 'src-1',
          txType: 'egreso',
          category: 'otros_gastos',
          description: '=CMD|"/C calc"!A0',
          amount: 50000,
          date: '2026-01-01',
          paymentMethod: 'transferencia',
          documentType: 'boleta',
          documentRef: '@SUM(A1)',
          counterparty: '+56912345678',
          projectLabel: '- Obra Norte',
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
      'Enero 2026',
    );

    expect(csv).toContain(`"'=CMD|""/C calc""!A0"`);
    expect(csv).toContain(`'+56912345678`);
    expect(csv).toContain(`'- Obra Norte`);
    expect(csv).toContain(`'@SUM(A1)`);
    expect(csv).toContain(';-50000');
  });
});

describe('Correlativos de cotizaciones y proyectos en Supabase (F-01)', () => {
  it('envía AUTO y retorna el folio definitivo del servidor en createQuote, createQuoteVersion, createDirectProject y convertQuoteToProject', async () => {
    const state = createCleanProductionSnapshot();
    const approvedQuote = makeQuote({
      id: 'q-approved',
      quoteNumber: 'COT-2026-001-V01',
      status: 'aprobado',
      createdBy: employeeA.id,
      items: [
        {
          id: 'qi-1',
          description: 'Instalación eléctrica',
          quantity: 1,
          unitPrice: 100000,
          subtotal: 100000,
        },
      ],
    });
    const rejectedQuote = makeQuote({
      id: 'q-rejected',
      quoteNumber: 'COT-2026-002-V01',
      versionGroupId: 'q-rejected',
      versionNumber: 1,
      status: 'rechazado',
      createdBy: employeeA.id,
    });

    const savedQuotes: Quote[] = [];
    const savedProjects: Project[] = [];

    const repo = {
      environment: 'production' as const,
      mode: 'supabase' as const,
      getSnapshot: async () => ({
        ...structuredClone(state),
        quotes: [approvedQuote, rejectedQuote],
      }),
      saveQuote: async (q: Quote) => {
        savedQuotes.push(q);
        if (q.parentQuoteId) {
          return {
            ...q,
            quoteNumber: 'COT-2026-002-V03',
            versionGroupId: q.parentQuoteId,
            versionNumber: 3,
          };
        }
        return {
          ...q,
          quoteNumber: q.quoteNumber === 'AUTO' ? 'COT-2026-004-V01' : q.quoteNumber,
        };
      },
      saveProject: async (p: Project) => {
        savedProjects.push(p);
        return {
          ...p,
          projectNumber: 'PROY-2026-002',
        };
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    // Empleado sin ver cotizaciones ajenas
    const emptySnapshotRepo = {
      ...repo,
      getSnapshot: async () => structuredClone(state),
    } as unknown as DataRepository;
    const empUseCases = new AppUseCases(emptySnapshotRepo);

    const createdQuote = await empUseCases.createQuote(employeeA, {
      clientId: 'c-1',
      title: 'Cotización de empleado',
      description: 'Prueba F-01',
      validUntil: '2026-12-31',
      items: [{ description: 'Cableado', quantity: 1, unitPrice: 50000 }],
      discountPercent: 0,
      notes: '',
    });
    expect(savedQuotes[0].quoteNumber).toBe('AUTO');
    expect(createdQuote.quoteNumber).toBe('COT-2026-004-V01');

    const createdVersion = await useCases.createQuoteVersion(employeeA, rejectedQuote.id, {
      clientId: 'c-1',
      title: 'Cotización ajustada',
      description: 'Versión 3',
      validUntil: '2026-12-31',
      items: [{ description: 'Cableado', quantity: 2, unitPrice: 50000 }],
      discountPercent: 0,
      notes: '',
    });
    expect(savedQuotes[1].quoteNumber).toBe('AUTO');
    expect(savedQuotes[1].parentQuoteId).toBe(rejectedQuote.id);
    expect(createdVersion.quoteNumber).toBe('COT-2026-002-V03');
    expect(createdVersion.versionNumber).toBe(3);

    const directProject = await useCases.createDirectProject(adminUser, {
      clientId: 'c-1',
      title: 'Proyecto directo',
      description: '',
      address: 'Santiago',
      status: 'pendiente',
      priority: 'media',
      startDate: '2026-12-26',
      dueDate: '2027-01-10',
      budgetAmount: 500000,
      budgetEstimates: createEmptyProjectEstimates(),
      assignedUserIds: [employeeA.id],
    });
    expect(savedProjects[0].projectNumber).toBe('AUTO');
    expect(directProject.projectNumber).toBe('PROY-2026-002');

    const convertedProject = await useCases.convertQuoteToProject(adminUser, approvedQuote.id, {
      title: 'Proyecto desde cotización',
      description: '',
      address: 'Santiago',
      priority: 'media',
      startDate: '2026-12-26',
      dueDate: '2027-01-10',
      assignedUserIds: [employeeA.id],
      importItemsAsTasks: true,
    });
    expect(savedProjects[1].projectNumber).toBe('AUTO');
    expect(convertedProject.projectNumber).toBe('PROY-2026-002');
  });
});

describe('Guardado atómico de cotizaciones al enviar a revisión (F-02)', () => {
  it('envía cabecera e ítems en una sola llamada saveQuote en createQuote, createQuoteVersion y changeQuoteStatus', async () => {
    const state = createCleanProductionSnapshot();
    const draftQuote = makeQuote({
      id: 'q-draft',
      quoteNumber: 'COT-2026-003-V01',
      status: 'borrador',
      createdBy: employeeA.id,
      items: [
        {
          id: 'qi-draft-1',
          description: 'Mantención tablero',
          quantity: 1,
          unitPrice: 80000,
          subtotal: 80000,
        },
        {
          id: 'qi-draft-2',
          description: 'Reapriete bornes',
          quantity: 2,
          unitPrice: 15000,
          subtotal: 30000,
        },
      ],
    });
    const rejectedQuote = makeQuote({
      id: 'q-rej',
      quoteNumber: 'COT-2026-002-V01',
      versionGroupId: 'q-rej',
      versionNumber: 1,
      status: 'rechazado',
      createdBy: employeeA.id,
    });

    const saveCalls: Quote[] = [];
    const repo = {
      environment: 'production' as const,
      mode: 'supabase' as const,
      getSnapshot: async () => ({
        ...structuredClone(state),
        quotes: [draftQuote, rejectedQuote],
      }),
      saveQuote: async (q: Quote) => {
        saveCalls.push(q);
        return {
          ...q,
          quoteNumber: q.parentQuoteId
            ? 'COT-2026-002-V02'
            : q.quoteNumber === 'AUTO'
              ? 'COT-2026-004-V01'
              : q.quoteNumber,
          versionNumber: q.parentQuoteId ? 2 : q.versionNumber,
        };
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    // 1. Crear y enviar a revisión directamente (una sola llamada atómica)
    const created = await useCases.createQuote(
      employeeA,
      {
        clientId: 'c-1',
        title: 'Nueva cotización en revisión',
        description: 'Prueba F-02',
        validUntil: '2026-12-31',
        items: [
          { description: 'Canalización', quantity: 2, unitPrice: 10000 },
          { description: 'Cableado', quantity: 1, unitPrice: 25000 },
        ],
        discountPercent: 0,
        notes: '',
      },
      true,
    );
    expect(saveCalls).toHaveLength(1);
    expect(saveCalls[0].status).toBe('en_revision');
    expect(saveCalls[0].items).toHaveLength(2);
    expect(created.quoteNumber).toBe('COT-2026-004-V01');

    // 2. Nueva versión de cotización rechazada enviada a revisión
    const version = await useCases.createQuoteVersion(
      employeeA,
      rejectedQuote.id,
      {
        clientId: 'c-1',
        title: 'Cotización V2 en revisión',
        description: 'Ajuste',
        validUntil: '2026-12-31',
        items: [{ description: 'Ítem ajustado', quantity: 3, unitPrice: 15000 }],
        discountPercent: 0,
        notes: '',
      },
      true,
    );
    expect(saveCalls).toHaveLength(2);
    expect(saveCalls[1].status).toBe('en_revision');
    expect(saveCalls[1].parentQuoteId).toBe(rejectedQuote.id);
    expect(saveCalls[1].items).toHaveLength(1);
    expect(version.quoteNumber).toBe('COT-2026-002-V02');
    expect(version.versionNumber).toBe(2);

    // 3. Enviar borrador existente a revisión conserva sus ítems
    const submitted = await useCases.changeQuoteStatus(employeeA, draftQuote.id, 'en_revision');
    expect(saveCalls).toHaveLength(3);
    expect(saveCalls[2].status).toBe('en_revision');
    expect(saveCalls[2].items).toHaveLength(2);
    expect(submitted.items.map((i) => i.id)).toEqual(['qi-draft-1', 'qi-draft-2']);
  });
});

describe('Operaciones quirúrgicas de proyectos sin borrado masivo (F-03)', () => {
  it('usa métodos quirúrgicos y nunca llama a saveProject cuando el repositorio los provee', async () => {
    const project = makeProject({
      id: 'p-f03',
      tasks: [
        {
          id: 't-1',
          title: 'Revisar tablero',
          completed: false,
          createdAt: '2026-12-26T10:00:00Z',
        },
      ],
      expenses: [
        {
          id: 'exp-1',
          category: 'materiales',
          description: 'Cables',
          amount: 10000,
          date: '2026-12-26',
          documentRef: 'B-1',
          createdBy: adminUser.id,
          createdAt: '2026-12-26T10:00:00Z',
        },
      ],
      advances: [
        {
          id: 'adv-1',
          amount: 50000,
          date: '2026-12-26',
          description: 'Abono inicial',
          method: 'transferencia',
          bank: '',
          senderName: '',
          operationNumber: '',
          receiptPath: '',
          createdBy: adminUser.id,
          createdAt: '2026-12-26T10:00:00Z',
        },
      ],
    });
    const state = createCleanProductionSnapshot();
    state.projects = [project];

    let saveProjectCalls = 0;
    const ops: string[] = [];

    const repo = {
      environment: 'production' as const,
      mode: 'supabase' as const,
      getSnapshot: async () => structuredClone(state),
      saveProject: async (p: Project) => {
        saveProjectCalls += 1;
        return p;
      },
      addProjectExpense: async (_projectId: string, exp: { description: string }) => {
        ops.push(`addExpense:${exp.description}`);
      },
      deleteProjectExpense: async (_projectId: string, expId: string) => {
        ops.push(`deleteExpense:${expId}`);
      },
      deleteProjectAdvance: async (_projectId: string, advId: string) => {
        ops.push(`deleteAdvance:${advId}`);
      },
      addProjectTask: async (_projectId: string, task: { title: string }) => {
        ops.push(`addTask:${task.title}`);
      },
      toggleProjectTask: async (_projectId: string, taskId: string, completed: boolean) => {
        ops.push(`toggleTask:${taskId}:${completed}`);
      },
      deleteProjectTask: async (_projectId: string, taskId: string) => {
        ops.push(`deleteTask:${taskId}`);
      },
      addProjectNote: async (_projectId: string, note: { content: string }) => {
        ops.push(`addNote:${note.content}`);
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    await useCases.addProjectExpense(adminUser, project.id, {
      category: 'materiales',
      description: 'Tornillos',
      amount: 5000,
      date: '2026-12-26',
      documentRef: 'B-2',
    });
    await useCases.deleteProjectExpense(adminUser, project.id, 'exp-1');
    await useCases.deleteProjectAdvance(adminUser, project.id, 'adv-1');
    await useCases.addProjectTask(adminUser, project.id, 'Probar circuito');
    await useCases.toggleProjectTask(adminUser, project.id, 't-1');
    await expect(
      useCases.toggleProjectTask(adminUser, project.id, 't-missing'),
    ).rejects.toThrow(/no encontrada/i);
    await useCases.deleteProjectTask(adminUser, project.id, 't-1');
    await useCases.addProjectNote(adminUser, project.id, 'Sin novedades');

    expect(saveProjectCalls).toBe(0);
    expect(ops).toEqual([
      'addExpense:Tornillos',
      'deleteExpense:exp-1',
      'deleteAdvance:adv-1',
      'addTask:Probar circuito',
      'toggleTask:t-1:true',
      'deleteTask:t-1',
      'addNote:Sin novedades',
    ]);
  });

  it('mantiene fallback a saveProject cuando el repositorio es local', async () => {
    const project = makeProject({ id: 'p-local-fallback', tasks: [] });
    const state = createCleanProductionSnapshot();
    state.projects = [project];

    let saveProjectCalls = 0;
    const localRepo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveProject: async (p: Project) => {
        saveProjectCalls += 1;
        state.projects = [p];
        return p;
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(localRepo);
    const updated = await useCases.addProjectTask(adminUser, project.id, 'Tarea local');
    expect(saveProjectCalls).toBe(1);
    expect(updated.tasks).toHaveLength(1);
  });
});

describe('Integridad contable en Finanzas, IVA y Economía (F-07)', () => {
  it('sincroniza paidAmount y status en obligaciones al editar/borrar pagos y preserva IVA ante obligationId huérfano', async () => {
    const state = createCleanProductionSnapshot();
    const obl = {
      id: 'obl-sync',
      direction: 'por_cobrar' as const,
      title: 'Factura cliente #50',
      counterparty: 'Constructora Norte',
      clientId: 'c-1',
      projectId: 'p-1',
      category: 'pago_cliente',
      documentType: 'factura' as const,
      documentRef: 'FE-50',
      totalAmount: 500000,
      paidAmount: 200000,
      netAmount: 420168,
      taxAmount: 79832,
      issueDate: '2026-12-01',
      dueDate: '2026-12-30',
      status: 'parcial' as const,
      notes: '',
      createdBy: adminUser.id,
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    };
    const payTx = {
      id: 'tx-pay-1',
      txType: 'ingreso' as const,
      category: 'pago_cliente',
      description: 'Abono parcial FE-50',
      amount: 200000,
      txDate: '2026-12-10',
      paymentMethod: 'transferencia' as const,
      documentType: 'factura' as const,
      documentRef: 'FE-50',
      netAmount: 168067,
      taxAmount: 31933,
      counterparty: 'Constructora Norte',
      projectId: 'p-1',
      obligationId: 'obl-sync',
      recurringId: null,
      receiptPath: '',
      notes: '',
      createdBy: adminUser.id,
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    };
    state.financeObligations = [obl];
    state.financeTransactions = [payTx];

    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveFinanceTransaction: async (tx: typeof payTx) => {
        const idx = state.financeTransactions.findIndex((t) => t.id === tx.id);
        if (idx >= 0) state.financeTransactions[idx] = tx;
        else state.financeTransactions.push(tx);
        return tx;
      },
      deleteFinanceTransaction: async (id: string) => {
        state.financeTransactions = state.financeTransactions.filter((t) => t.id !== id);
      },
      saveFinanceObligation: async (o: typeof obl) => {
        const idx = state.financeObligations.findIndex((item) => item.id === o.id);
        if (idx >= 0) state.financeObligations[idx] = o;
        else state.financeObligations.push(o);
        return o;
      },
      deleteFinanceObligation: async (id: string) => {
        state.financeObligations = state.financeObligations.filter((o) => o.id !== id);
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    // Editar monto del pago a 500.000 -> obligación pasa a 'pagada'
    await useCases.updateFinanceTransaction(adminUser, payTx.id, {
      txType: 'ingreso',
      category: 'pago_cliente',
      description: 'Pago total FE-50',
      amount: 500000,
      txDate: '2026-12-10',
      paymentMethod: 'transferencia',
      documentType: 'factura',
      documentRef: 'FE-50',
      netAmount: 420000,
      taxAmount: 80000,
      counterparty: 'Constructora Norte',
      projectId: 'p-1',
      notes: '',
    });
    expect(state.financeObligations[0].paidAmount).toBe(500000);
    expect(state.financeObligations[0].status).toBe('pagada');
    expect(state.financeTransactions[0].netAmount).toBe(420000);
    expect(state.financeTransactions[0].taxAmount).toBe(80000);

    // Editar descripción sin cambiar monto -> preserva netAmount/taxAmount personalizados
    await useCases.updateFinanceTransaction(adminUser, payTx.id, {
      txType: 'ingreso',
      category: 'pago_cliente',
      description: 'Pago total FE-50 corregido',
      amount: 500000,
      txDate: '2026-12-10',
      paymentMethod: 'transferencia',
      documentType: 'factura',
      documentRef: 'FE-50',
      counterparty: 'Constructora Norte',
      projectId: 'p-1',
      notes: '',
    });
    expect(state.financeTransactions[0].netAmount).toBe(420000);
    expect(state.financeTransactions[0].taxAmount).toBe(80000);

    // Borrar el pago -> obligación vuelve a 'pendiente' con paidAmount 0
    await useCases.deleteFinanceTransaction(adminUser, payTx.id);
    expect(state.financeObligations[0].paidAmount).toBe(0);
    expect(state.financeObligations[0].status).toBe('pendiente');

    // Si existe un obligationId huérfano, el IVA de la transacción NO se pierde
    const orphanIva = calculateMonthlyIvaReport(
      '2026-12',
      [],
      [],
      [{ ...payTx, obligationId: 'obl-inexistente', netAmount: 100000, taxAmount: 19000, amount: 119000 }],
      [],
    );
    expect(orphanIva.totalDebitIva).toBe(19000);

    // En modo local, deleteFinanceObligation desvincula obligationId en transacciones
    state.financeTransactions = [payTx];
    await useCases.deleteFinanceObligation(adminUser, obl.id);
    expect(state.financeTransactions[0].obligationId).toBeNull();
  });

  it('separa aporte_capital de ingresos operativos y evita doble conteo de facturas a crédito', async () => {
    const project = makeProject({
      id: 'p-dup',
      expenses: [
        {
          id: 'exp-fc-1',
          category: 'materiales',
          description: 'Materiales eléctricos',
          amount: 119000,
          date: '2026-12-10',
          documentRef: 'FC-1234',
          documentType: 'factura',
          vendor: 'Dartel',
          netAmount: 100000,
          taxAmount: 19000,
          createdBy: adminUser.id,
          createdAt: '2026-12-10T10:00:00Z',
        },
      ],
    });
    const payableObl = {
      id: 'obl-pay-1',
      direction: 'por_pagar' as const,
      title: 'Factura Dartel crédito',
      counterparty: 'Dartel',
      clientId: null,
      projectId: 'p-dup',
      category: 'pago_proveedor',
      documentType: 'factura' as const,
      documentRef: 'FC-1234',
      totalAmount: 119000,
      paidAmount: 119000,
      netAmount: 100000,
      taxAmount: 19000,
      issueDate: '2026-12-10',
      dueDate: '2027-01-10',
      status: 'pagada' as const,
      notes: '',
      createdBy: adminUser.id,
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    };
    const financeTransactions = [
      {
        id: 'tx-cap',
        txType: 'ingreso' as const,
        category: 'aporte_capital',
        description: 'Aporte socio inicial',
        amount: 500000,
        txDate: '2026-12-05',
        paymentMethod: 'transferencia' as const,
        documentType: 'sin_documento' as const,
        documentRef: '',
        netAmount: 0,
        taxAmount: 0,
        counterparty: 'Socio',
        projectId: null,
        obligationId: null,
        recurringId: null,
        receiptPath: '',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-05T10:00:00Z',
        updatedAt: '2026-12-05T10:00:00Z',
      },
      {
        id: 'tx-pay-dup',
        txType: 'egreso' as const,
        category: 'pago_proveedor',
        description: 'Pago factura FC-1234',
        amount: 119000,
        txDate: '2026-12-15',
        paymentMethod: 'transferencia' as const,
        documentType: 'factura' as const,
        documentRef: 'FC-1234',
        netAmount: 100000,
        taxAmount: 19000,
        counterparty: 'Dartel',
        projectId: 'p-dup',
        obligationId: 'obl-pay-1',
        recurringId: null,
        receiptPath: '',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-15T10:00:00Z',
        updatedAt: '2026-12-15T10:00:00Z',
      },
    ];

    const ledger = buildUnifiedLedger([project], [], financeTransactions, []);
    const summary = calculateFinanceSummary(ledger, [payableObl], '2026-12', '2026-12-26');
    expect(summary.totalIncome).toBe(0);
    expect(summary.capitalContributions).toBe(500000);
    expect(summary.projectExpenses).toBe(119000);
    expect(summary.companyExpenses).toBe(0); // tx-pay-dup no se duplica
    expect(summary.operatingProfit).toBe(-119000);
    expect(summary.netCashFlow).toBe(381000); // -119000 + 500000

    const iva = calculateMonthlyIvaReport('2026-12', [project], [], financeTransactions, [payableObl]);
    expect(iva.creditItems).toHaveLength(1);
    expect(iva.totalCreditIva).toBe(19000);
    expect(iva.deduplicatedCreditCount).toBe(1);

    // createFinanceObligation rechaza factura por pagar duplicada
    const state = createCleanProductionSnapshot();
    state.financeObligations = [payableObl];
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveFinanceObligation: async (o: typeof payableObl) => o,
    } as unknown as DataRepository;
    await expect(
      new AppUseCases(repo).createFinanceObligation(adminUser, {
        direction: 'por_pagar',
        title: 'Duplicada',
        counterparty: 'Dartel',
        clientId: null,
        projectId: 'p-dup',
        category: 'pago_proveedor',
        documentType: 'factura',
        documentRef: 'fc 1234',
        totalAmount: 119000,
        issueDate: '2026-12-10',
        dueDate: '2027-01-10',
        notes: '',
      }),
    ).rejects.toThrow(/ya existe/i);
  });

  it('conserva ítems manuales en cotizaciones mixtas con APUs', () => {
    const apuSample: Apu = {
      id: 'apu-mix',
      code: 'APU-ELE-010',
      name: 'Punto eléctrico',
      unit: 'Unid',
      category: 'Eléctrico',
      description: '',
      resources: [],
      materialsTotal: 10000,
      laborTotal: 15000,
      equipmentTotal: 2000,
      otherTotal: 3000,
      unitPrice: 30000,
      createdBy: adminUser.id,
      createdAt: '',
      updatedAt: '',
    };
    const mixedQuote = makeQuote({
      items: [
        {
          id: 'qi-apu',
          description: 'Punto eléctrico',
          quantity: 2,
          unitPrice: 30000,
          subtotal: 60000,
          apuId: 'apu-mix',
          apuCode: 'APU-ELE-010',
          unit: 'Unid',
        },
        {
          id: 'qi-manual',
          description: 'Flete especial',
          quantity: 1,
          unitPrice: 45000,
          subtotal: 45000,
          apuId: null,
          apuCode: null,
          unit: 'GL',
        },
      ],
    });
    const project = makeProject({ quoteId: mixedQuote.id });
    const resolved = resolveProjectEstimates(project, mixedQuote, [apuSample]);
    expect(resolved.source).toBe('quote_apus');
    expect(resolved.matchedApuItems).toBe(1);
    expect(resolved.unmatchedItemsCount).toBe(1);
    expect(resolved.unmatchedItemsTotal).toBe(45000);
    expect(resolved.estimates).toEqual({
      mano_obra: 30000,
      materiales: 20000,
      maquinarias_herramientas: 4000,
      servicios: 51000, // 6000 del APU + 45000 manual
    });
  });
});

describe('Fechas locales sin desfase UTC (F-09)', () => {
  it('mantiene la fecha y el mes local cerca de medianoche', () => {
    const lateLocalNight = new Date(2026, 11, 31, 23, 45, 0);
    expect(formatLocalDateISO(lateLocalNight)).toBe('2026-12-31');
    expect(getTodayISO(0, lateLocalNight)).toBe('2026-12-31');
    expect(getTodayISO(1, lateLocalNight)).toBe('2027-01-01');
    expect(getTodayISO(-1, lateLocalNight)).toBe('2026-12-30');
    expect(getCurrentMonthISO(lateLocalNight)).toBe('2026-12');
    expect(isoTimestampToLocalDate('2026-12-15')).toBe('2026-12-15');
    expect(isoTimestampToLocalDate(lateLocalNight.toISOString())).toBe('2026-12-31');
    expect(isoTimestampToLocalDate('')).toBe('');
  });
});

describe('Creación directa y edición de detalles de proyecto (M-01)', () => {
  it('guarda dirección, fechas, prioridad y presupuesto redondeado al crear proyecto directo', async () => {
    const state = createCleanProductionSnapshot();
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveProject: async (p: Project) => {
        state.projects.push(p);
        return p;
      },
    } as unknown as DataRepository;

    const created = await new AppUseCases(repo).createDirectProject(adminUser, {
      clientId: 'client-1',
      title: '  Remodelación Oficina  ',
      description: '  Instalación eléctrica y pintura  ',
      address: '  Av. Providencia 1234  ',
      status: 'pendiente',
      priority: 'alta',
      startDate: '2026-12-26',
      dueDate: '2027-01-15',
      budgetAmount: 150000.6,
      assignedUserIds: [employeeA.id, employeeA.id],
      tasks: [],
    });

    expect(created.title).toBe('Remodelación Oficina');
    expect(created.description).toBe('Instalación eléctrica y pintura');
    expect(created.address).toBe('Av. Providencia 1234');
    expect(created.startDate).toBe('2026-12-26');
    expect(created.dueDate).toBe('2027-01-15');
    expect(created.priority).toBe('alta');
    expect(created.budgetAmount).toBe(150001);
    expect(created.assignedUserIds).toEqual([employeeA.id]);
  });

  it('edita detalles del proyecto preservando tareas, notas, gastos y adjuntos', async () => {
    const existing = makeProject({
      id: 'p-edit-1',
      clientId: 'client-1',
      title: 'Título original',
      address: 'Calle Vieja 10',
      startDate: '2026-12-01',
      dueDate: '2026-12-20',
      priority: 'media',
      budgetAmount: 500000,
      tasks: [{ id: 't-1', title: 'Mantener tarea', completed: true, createdAt: '' }],
      notes: [
        {
          id: 'n-1',
          authorId: adminUser.id,
          authorName: adminUser.fullName,
          content: 'Mantener nota',
          createdAt: '',
        },
      ],
      expenses: [
        {
          id: 'exp-1',
          category: 'materiales',
          description: 'Mantener gasto',
          amount: 25000,
          date: '2026-12-05',
          documentRef: 'B-1',
          createdBy: adminUser.id,
          createdAt: '',
        },
      ],
      attachments: [
        {
          id: 'att-1',
          name: 'plano.pdf',
          storagePath: 'projects/p-edit-1/plano.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1234,
          uploadedBy: adminUser.id,
          uploadedAt: '2026-12-01T10:00:00Z',
        },
      ],
    });
    const state = createCleanProductionSnapshot();
    state.projects = [existing];
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveProject: async (p: Project) => {
        state.projects = state.projects.map((item) => (item.id === p.id ? p : item));
        return p;
      },
    } as unknown as DataRepository;

    const updated = await new AppUseCases(repo).updateProjectDetails(adminUser, 'p-edit-1', {
      clientId: 'client-2',
      title: '  Título actualizado  ',
      description: '  Nueva descripción  ',
      address: '  Av. Apoquindo 999  ',
      priority: 'urgente',
      startDate: '2026-12-10',
      dueDate: '2027-01-30',
      budgetAmount: 750000.4,
      assignedUserIds: [employeeA.id],
    });

    expect(updated.clientId).toBe('client-2');
    expect(updated.title).toBe('Título actualizado');
    expect(updated.description).toBe('Nueva descripción');
    expect(updated.address).toBe('Av. Apoquindo 999');
    expect(updated.priority).toBe('urgente');
    expect(updated.startDate).toBe('2026-12-10');
    expect(updated.dueDate).toBe('2027-01-30');
    expect(updated.budgetAmount).toBe(750000);
    expect(updated.assignedUserIds).toEqual([employeeA.id]);
    expect(updated.tasks).toEqual(existing.tasks);
    expect(updated.notes).toEqual(existing.notes);
    expect(updated.expenses).toEqual(existing.expenses);
    expect(updated.attachments).toEqual(existing.attachments);
  });

  it('rechaza título vacío, cliente vacío y edición por no Administrador', async () => {
    const existing = makeProject({ id: 'p-edit-2' });
    const state = createCleanProductionSnapshot();
    state.projects = [existing];
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveProject: async (p: Project) => p,
    } as unknown as DataRepository;
    const useCases = new AppUseCases(repo);

    await expect(
      useCases.updateProjectDetails(adminUser, 'p-edit-2', { title: '   ' }),
    ).rejects.toThrow(/título del proyecto es obligatorio/i);

    await expect(
      useCases.updateProjectDetails(adminUser, 'p-edit-2', { clientId: '' }),
    ).rejects.toThrow(/seleccionar un cliente/i);

    await expect(
      useCases.updateProjectDetails(employeeA, 'p-edit-2', { title: 'No permitido' }),
    ).rejects.toThrow(/solo el administrador/i);
  });
});

describe('Gestión de adjuntos heredados en proyectos (M-02)', () => {
  it('copia adjuntos al convertir cotización y permite eliminarlos sin reinyectarlos al editar la cotización', async () => {
    const docA = {
      id: 'doc-a',
      name: 'plano-a.pdf',
      storagePath: 'quotes/q-m02/plano-a.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      uploadedBy: adminUser.id,
      uploadedAt: '2026-12-20T10:00:00Z',
    };
    const docB = {
      id: 'doc-b',
      name: 'plano-b.pdf',
      storagePath: 'quotes/q-m02/plano-b.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      uploadedBy: adminUser.id,
      uploadedAt: '2026-12-21T10:00:00Z',
    };
    const docC = {
      id: 'doc-c',
      name: 'anexo-c.pdf',
      storagePath: 'quotes/q-m02/anexo-c.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 4096,
      uploadedBy: adminUser.id,
      uploadedAt: '2026-12-22T10:00:00Z',
    };

    const approvedQuote = makeQuote({
      id: 'q-m02',
      status: 'aprobado',
      convertedProjectId: null,
      items: [
        {
          id: 'item-m02-1',
          description: 'Instalación prueba',
          quantity: 1,
          unitPrice: 100000,
          subtotal: 100000,
        },
      ],
      attachments: [docA, docB],
    });

    const state = createCleanProductionSnapshot();
    state.quotes = [approvedQuote];
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveQuote: async (q: Quote) => {
        const idx = state.quotes.findIndex((item) => item.id === q.id);
        if (idx >= 0) state.quotes[idx] = q;
        else state.quotes.push(q);
        return q;
      },
      saveProject: async (p: Project) => {
        const idx = state.projects.findIndex((item) => item.id === p.id);
        if (idx >= 0) state.projects[idx] = p;
        else state.projects.push(p);
        return p;
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    // 1. Al convertir cotización, copia los adjuntos al proyecto
    const createdProject = await useCases.convertQuoteToProject(adminUser, approvedQuote.id, {
      title: 'Proyecto con adjuntos',
      description: 'Desc',
      address: 'Av. Test 1',
      priority: 'media',
      startDate: '2026-12-26',
      dueDate: '2027-01-10',
      assignedUserIds: [employeeA.id],
      importItemsAsTasks: false,
    });
    expect(createdProject.attachments.map((a) => a.storagePath)).toEqual([
      docA.storagePath,
      docB.storagePath,
    ]);

    // 2. Eliminar docA del proyecto no afecta la cotización original
    const afterRemove = await useCases.updateProjectDetails(adminUser, createdProject.id, {
      attachments: createdProject.attachments.filter((a) => a.id !== docA.id),
    });
    expect(afterRemove.attachments.map((a) => a.storagePath)).toEqual([docB.storagePath]);
    expect(state.quotes[0].attachments.map((a) => a.storagePath)).toEqual([
      docA.storagePath,
      docB.storagePath,
    ]);

    // 3. Editar la cotización vinculada (estado editable) sin añadir nuevos docs no reinyecta docA
    state.quotes[0] = { ...state.quotes[0], status: 'enviado' };
    await useCases.updateQuote(adminUser, approvedQuote.id, {
      clientId: approvedQuote.clientId,
      title: 'Título editado sin nuevos adjuntos',
      description: approvedQuote.description,
      validUntil: approvedQuote.validUntil,
      items: approvedQuote.items,
      profitMarginPercent: approvedQuote.profitMarginPercent,
      discountPercent: approvedQuote.discountPercent,
      taxPercent: approvedQuote.taxPercent,
      notes: approvedQuote.notes,
      attachments: [docA, docB],
    });
    expect(state.projects[0].attachments.map((a) => a.storagePath)).toEqual([docB.storagePath]);

    // 4. Si se añade un adjunto NUEVO (docC) a la cotización, sí se propaga sin reinyectar docA
    await useCases.updateQuote(adminUser, approvedQuote.id, {
      clientId: approvedQuote.clientId,
      title: 'Título editado con nuevo adjunto',
      description: approvedQuote.description,
      validUntil: approvedQuote.validUntil,
      items: approvedQuote.items,
      profitMarginPercent: approvedQuote.profitMarginPercent,
      discountPercent: approvedQuote.discountPercent,
      taxPercent: approvedQuote.taxPercent,
      notes: approvedQuote.notes,
      attachments: [docA, docB, docC],
    });
    expect(state.projects[0].attachments.map((a) => a.storagePath)).toEqual([
      docB.storagePath,
      docC.storagePath,
    ]);
  });
});

describe('Validación de cliente obligatorio al editar cotización (M-04)', () => {
  it('rechaza clientId vacío o con solo espacios en updateQuote sin invocar saveQuote', async () => {
    const existing = makeQuote({
      id: 'q-m04',
      status: 'borrador',
      items: [
        {
          id: 'item-m04-1',
          description: 'Servicio prueba',
          quantity: 1,
          unitPrice: 50000,
          subtotal: 50000,
        },
      ],
    });
    const state = createCleanProductionSnapshot();
    state.quotes = [existing];
    let saveCalls = 0;
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveQuote: async (q: Quote) => {
        saveCalls += 1;
        return q;
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    await expect(
      useCases.updateQuote(adminUser, existing.id, {
        clientId: '',
        title: 'Título válido',
        description: '',
        validUntil: null,
        items: existing.items,
        discountPercent: 0,
        notes: '',
      }),
    ).rejects.toThrow(/seleccionar un cliente/i);

    await expect(
      useCases.updateQuote(adminUser, existing.id, {
        clientId: '   ',
        title: 'Título válido',
        description: '',
        validUntil: null,
        items: existing.items,
        discountPercent: 0,
        notes: '',
      }),
    ).rejects.toThrow(/seleccionar un cliente/i);

    expect(saveCalls).toBe(0);
  });
});

describe('Alcances completos en refresco de caché parcial (M-05)', () => {
  it('incluye todas las entidades afectadas en MUTATION_SYNC_SCOPES y los solicita en getVisibleWorkspaceForScopes', async () => {
    expect(MUTATION_SYNC_SCOPES.updateQuote).toEqual(expect.arrayContaining(['quotes', 'projects']));
    expect(MUTATION_SYNC_SCOPES.updateApu).toEqual(expect.arrayContaining(['apus', 'projects']));
    expect(MUTATION_SYNC_SCOPES.deleteApu).toEqual(
      expect.arrayContaining(['apus', 'projects', 'quotes']),
    );
    expect(MUTATION_SYNC_SCOPES.deleteProject).toEqual(
      expect.arrayContaining(['projects', 'quotes', 'finance', 'logistics']),
    );
    expect(MUTATION_SYNC_SCOPES.deleteQuote).toEqual(
      expect.arrayContaining(['quotes', 'projects', 'finance', 'logistics']),
    );
    expect(MUTATION_SYNC_SCOPES.deleteClient).toEqual(
      expect.arrayContaining(['clients', 'finance']),
    );
    expect(MUTATION_SYNC_SCOPES.deleteMaterial).toEqual(
      expect.arrayContaining(['materials', 'apus']),
    );
    expect(MUTATION_SYNC_SCOPES.deleteLaborItem).toEqual(
      expect.arrayContaining(['labor', 'apus']),
    );

    const state = createCleanProductionSnapshot();
    let requestedScopes: string[] = [];
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      getPartialSnapshot: async (scopes: string[]) => {
        requestedScopes = scopes;
        return structuredClone(state);
      },
    } as unknown as DataRepository;

    await new AppUseCases(repo).getVisibleWorkspaceForScopes(
      adminUser,
      MUTATION_SYNC_SCOPES.deleteProject,
    );
    expect(requestedScopes).toEqual(['projects', 'quotes', 'finance', 'logistics']);
  });
});

describe('Maquetación y paginación de PDF de cotización (M-06)', () => {
  it('mantiene observaciones en la misma página cuando caben antes del límite seguro', () => {
    const chunks = paginateTextLines(['Línea 1', 'Línea 2'], 180, 4.2, 261.4, 20, 6);
    expect(chunks).toEqual([
      {
        pageOffset: 0,
        startY: 180,
        lines: ['Línea 1', 'Línea 2'],
        isContinuation: false,
      },
    ]);
    expect(needsPageBreak(200, 31, 261.4)).toBe(false);
    expect(needsPageBreak(240, 31, 261.4)).toBe(true);
  });

  it('salta a la siguiente página cuando los totales terminan en zona crítica cerca del pie', () => {
    const notes = ['Condición 1', 'Condición 2', 'Condición 3', 'Condición 4'];
    const chunks = paginateTextLines(notes, 250, 4.2, 261.4, 20, 6);
    expect(chunks).toEqual([
      {
        pageOffset: 1,
        startY: 20,
        lines: notes,
        isContinuation: false,
      },
    ]);
  });

  it('divide observaciones muy extensas en múltiples páginas con isContinuation', () => {
    const manyLines = Array.from({ length: 80 }, (_, idx) => `Observación línea ${idx + 1}`);
    const chunks = paginateTextLines(manyLines, 240, 4.2, 261.4, 20, 6);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].isContinuation).toBe(false);
    expect(chunks[1].isContinuation).toBe(true);
    expect(chunks.reduce((acc, c) => acc + c.lines.length, 0)).toBe(80);
  });

  it('genera un PDF multipágina sin errores con textos largos y muchos ítems', () => {
    const longCompany = {
      id: 'c-1',
      companyName: 'Constructora e Ingeniería Eléctrica Integral del Pacífico Sur Limitada',
      rut: '76.123.456-7',
      address: 'Av. Libertador General Bernardo O’Higgins 1234, Piso 12, Oficina 1205, Santiago',
      phone: '+56 2 2345 6789',
      email: 'presupuestos@ingenieriapacificosur.cl',
      defaultTaxPercent: 19,
      defaultQuoteNotes: '',
      updatedAt: '2026-12-26T12:00:00Z',
    };
    const longClient = {
      id: 'cli-1',
      clientType: 'empresa' as const,
      name: 'Juan Carlos',
      company: 'Comercializadora y Distribuidora Industrial de Materiales del Sur SpA',
      rut: '77.987.654-3',
      email: 'abastecimiento@materialesdelsur.cl',
      phone: '+56 9 9988 7766',
      address: 'Camino Melipilla Km 18, Parque Industrial Poniente, Bodega 42, Maipú',
      branchAddress: 'Sucursal Norte, Av. Américo Vespucio 1500, Quilicura',
      contactName: 'María Fernanda González Sepúlveda',
      contactRut: '15.432.198-7',
      contactEmail: 'mgonzalez@materialesdelsur.cl',
      contactPhone: '+56 9 8877 6655',
      notes: '',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    };
    const quote = makeQuote({
      title:
        'Normalización eléctrica completa, canalización subterránea en media tensión y certificación SEC para nave industrial',
      description:
        'Incluye ingeniería de detalle, provisión de materiales certificados, tableros generales y pruebas de aislación.',
      items: Array.from({ length: 18 }, (_, i) => ({
        id: `it-${i + 1}`,
        description: `Partida técnica ${i + 1}: suministro e instalación de componente certificado`,
        quantity: 2,
        unitPrice: 15000,
        subtotal: 30000,
      })),
      notes: Array.from(
        { length: 12 },
        (_, i) => `Condición ${i + 1}: Los trabajos se ejecutan en horario hábil con acceso garantizado a tableros.`,
      ).join('\n'),
    });

    const doc = buildQuotePdfDocument(quote, longClient, longCompany, 'Camila Rojas Valdivia');
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
  });
});

describe('Expiración automática de sesión por 10 horas de inactividad (M-09)', () => {
  it('evalúa correctamente el límite de 10 horas en cliente y servidor', () => {
    expect(SESSION_INACTIVITY_TIMEOUT_MS).toBe(10 * 60 * 60 * 1000);
    const now = Date.parse('2026-12-26T18:00:00Z');
    const nineHours59 = now - (10 * 60 * 60 * 1000 - 60_000);
    const tenHours = now - 10 * 60 * 60 * 1000;

    expect(isSessionInactiveExpired(nineHours59, now)).toBe(false);
    expect(isSessionInactiveExpired(tenHours, now)).toBe(true);
    expect(isSessionInactiveExpired(null, now)).toBe(false);

    expect(isRemoteSessionExpired(new Date(nineHours59).toISOString(), now)).toBe(false);
    expect(isRemoteSessionExpired(new Date(tenHours).toISOString(), now)).toBe(true);
    expect(isRemoteSessionExpired('', now)).toBe(false);

    expect(isSessionConflictMessage(SESSION_EXPIRED_MESSAGE)).toBe(true);
  });

  it('oculta sesiones activas expiradas en getVisibleWorkspace', async () => {
    const state = createCleanProductionSnapshot();
    const now = Date.now();
    state.activeSessions = [
      {
        userId: adminUser.id,
        appName: 'workdesk',
        deviceId: 'd-live',
        deviceLabel: 'Chrome en Windows',
        startedAt: new Date(now - 60 * 60 * 1000).toISOString(),
        lastSeenAt: new Date(now - 5 * 60 * 1000).toISOString(),
      },
      {
        userId: employeeA.id,
        appName: 'workdesk',
        deviceId: 'd-expired',
        deviceLabel: 'Safari en iPhone',
        startedAt: new Date(now - 12 * 60 * 60 * 1000).toISOString(),
        lastSeenAt: new Date(now - 11 * 60 * 60 * 1000).toISOString(),
      },
    ];
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
    } as unknown as DataRepository;

    const visible = await new AppUseCases(repo).getVisibleWorkspace(adminUser);
    expect(visible.activeSessions.map((s) => s.deviceId)).toEqual(['d-live']);
  });
});

describe('Limpieza segura de archivos huérfanos en Storage (M-11)', () => {
  it('collectUnreferencedPaths filtra rutas inseguras, deduplica y omite rutas aún referenciadas', () => {
    const result = collectUnreferencedPaths(
      [
        'u1/quotes/shared.pdf',
        'u1/quotes/only-old.pdf',
        'u1/quotes/only-old.pdf',
        'data:application/pdf;base64,AAAA',
        '../escape.pdf',
        '',
      ],
      ['u1/quotes/shared.pdf'],
    );
    expect(result).toEqual(['u1/quotes/only-old.pdf']);
  });

  it('elimina documentos solo cuando no quedan referenciados en otras cotizaciones o proyectos', async () => {
    const sharedDoc = {
      id: 'd-shared',
      name: 'shared.pdf',
      storagePath: 'u1/quotes/shared.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 100,
      uploadedBy: adminUser.id,
      uploadedAt: '2026-12-20T10:00:00Z',
    };
    const exclusiveDoc = {
      id: 'd-excl',
      name: 'excl.pdf',
      storagePath: 'u1/projects/excl.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 200,
      uploadedBy: adminUser.id,
      uploadedAt: '2026-12-21T10:00:00Z',
    };
    const state = createCleanProductionSnapshot();
    state.quotes = [makeQuote({ id: 'q-keep', attachments: [sharedDoc] })];
    state.projects = [makeProject({ id: 'p-clean', attachments: [sharedDoc, exclusiveDoc] })];

    const removed: Array<{ bucket: string; paths: string[] }> = [];
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveProject: async (p: Project) => {
        state.projects = state.projects.map((item) => (item.id === p.id ? p : item));
        return p;
      },
      deleteQuote: async (id: string) => {
        state.quotes = state.quotes.filter((q) => q.id !== id);
      },
      deleteStorageFiles: async (bucket: 'documents' | 'receipts', paths: string[]) => {
        removed.push({ bucket, paths });
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);
    await useCases.updateProjectDetails(adminUser, 'p-clean', { attachments: [] });
    expect(removed).toEqual([{ bucket: 'documents', paths: ['u1/projects/excl.pdf'] }]);

    removed.length = 0;
    await useCases.deleteQuote(adminUser, 'q-keep');
    expect(removed).toEqual([{ bucket: 'documents', paths: ['u1/quotes/shared.pdf'] }]);
  });

  it('elimina comprobantes de receipts solo cuando ningún otro gasto o movimiento los comparte', async () => {
    const sharedReceipt = 'u1/exp-shared-boleta.jpg';
    const state = createCleanProductionSnapshot();
    state.projects = [
      makeProject({
        id: 'p-rcpt',
        expenses: [
          {
            id: 'exp-1',
            category: 'materiales',
            description: 'Ítem 1',
            amount: 5000,
            date: '2026-12-26',
            documentRef: 'B-1',
            receiptPath: sharedReceipt,
            createdBy: adminUser.id,
            createdAt: '',
          },
          {
            id: 'exp-2',
            category: 'materiales',
            description: 'Ítem 2',
            amount: 7000,
            date: '2026-12-26',
            documentRef: 'B-1',
            receiptPath: sharedReceipt,
            createdBy: adminUser.id,
            createdAt: '',
          },
        ],
      }),
    ];

    const removed: Array<{ bucket: string; paths: string[] }> = [];
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      deleteProjectExpense: async (projectId: string, expenseId: string) => {
        state.projects = state.projects.map((p) =>
          p.id === projectId
            ? { ...p, expenses: p.expenses.filter((e) => e.id !== expenseId) }
            : p,
        );
      },
      deleteStorageFiles: async (bucket: 'documents' | 'receipts', paths: string[]) => {
        removed.push({ bucket, paths });
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);
    await useCases.deleteProjectExpense(adminUser, 'p-rcpt', 'exp-1');
    expect(removed).toEqual([]);

    await useCases.deleteProjectExpense(adminUser, 'p-rcpt', 'exp-2');
    expect(removed).toEqual([{ bucket: 'receipts', paths: [sharedReceipt] }]);
  });

  it('recalcula siempre los totales sin utilidad para empleados incluso si profitMarginPercent viene en 0 (R-02)', async () => {
    const state = createCleanProductionSnapshot();
    const quote = makeQuote({
      id: 'q-r02',
      createdBy: employeeA.id,
      items: [
        {
          id: 'qi-1',
          description: 'Instalación tablero',
          quantity: 1,
          unitPrice: 100000,
          subtotal: 100000,
          apuId: null,
          apuCode: null,
        },
      ],
      subtotal: 100000,
      // Simula payload Supabase de empleado donde se omitió la utilidad pero quedaron totales inflados (30%)
      profitMarginPercent: 0,
      profitAmount: 0,
      discountPercent: 10,
      discountAmount: 13000,
      netTotal: 117000,
      taxPercent: 19,
      taxAmount: 22230,
      total: 139230,
    });
    state.quotes = [quote];

    const repo = {
      environment: 'production' as const,
      mode: 'supabase' as const,
      getSnapshot: async () => structuredClone(state),
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    const employeeWorkspace = await useCases.getVisibleWorkspace(employeeA);
    expect(employeeWorkspace.quotes[0]).toMatchObject({
      subtotal: 100000,
      profitMarginPercent: 0,
      profitAmount: 0,
      discountAmount: 10000,
      netTotal: 90000,
      taxAmount: 17100,
      total: 107100,
    });

    const adminWorkspace = await useCases.getVisibleWorkspace(adminUser);
    expect(adminWorkspace.quotes[0]).toMatchObject({
      discountAmount: 13000,
      netTotal: 117000,
      taxAmount: 22230,
      total: 139230,
    });
  });

  it('usa updateProjectStatus quirúrgico sin invocar saveProject para admin y empleado asignado (P-01)', async () => {
    const state = createCleanProductionSnapshot();
    const project = makeProject({
      id: 'p-p01',
      status: 'pendiente',
      progress: 0,
      tasks: [],
      assignedUserIds: [employeeA.id],
    });
    state.projects = [project];

    let saveProjectCalls = 0;
    const updates: Array<{ projectId: string; status: string; progress: number }> = [];

    const repo = {
      environment: 'production' as const,
      mode: 'supabase' as const,
      getSnapshot: async () => structuredClone(state),
      saveProject: async (p: Project) => {
        saveProjectCalls += 1;
        return p;
      },
      updateProjectStatus: async (projectId: string, status: string, progress: number) => {
        updates.push({ projectId, status, progress });
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    await useCases.updateProjectStatus(adminUser, project.id, 'en_curso');
    await useCases.updateProjectStatus(employeeA, project.id, 'completado');

    expect(saveProjectCalls).toBe(0);
    expect(updates).toEqual([
      { projectId: project.id, status: 'en_curso', progress: 0 },
      { projectId: project.id, status: 'completado', progress: 100 },
    ]);
  });

  it('impide rebajar totalAmount bajo paidAmount y mantiene deduplicación de facturas sin obligationId (P-03)', async () => {
    const state = createCleanProductionSnapshot();
    const existingObl = {
      id: 'obl-p03',
      direction: 'por_pagar' as const,
      title: 'Factura proveedor acero',
      counterparty: 'Aceros Chile',
      clientId: null,
      projectId: 'p-p03',
      category: 'materiales',
      documentType: 'factura' as const,
      documentRef: 'FE-900',
      totalAmount: 119000,
      paidAmount: 60000,
      netAmount: 100000,
      taxAmount: 19000,
      issueDate: '2026-12-10',
      dueDate: '2026-12-30',
      status: 'parcial' as const,
      notes: '',
      createdBy: adminUser.id,
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    };
    state.financeObligations = [existingObl];

    const repo = {
      environment: 'production' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveFinanceObligation: async (obl: typeof existingObl) => {
        state.financeObligations = state.financeObligations.map((o) =>
          o.id === obl.id ? obl : o,
        );
        return obl;
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    await expect(
      useCases.updateFinanceObligation(adminUser, existingObl.id, {
        direction: 'por_pagar',
        title: existingObl.title,
        counterparty: existingObl.counterparty,
        clientId: '',
        projectId: 'p-p03',
        category: 'materiales',
        documentType: 'factura',
        documentRef: 'FE-900',
        totalAmount: 50000,
        issueDate: '2026-12-10',
        dueDate: '2026-12-30',
        notes: '',
      }),
    ).rejects.toThrow(/menor al monto ya pagado/i);

    const updated = await useCases.updateFinanceObligation(adminUser, existingObl.id, {
      direction: 'por_pagar',
      title: existingObl.title,
      counterparty: existingObl.counterparty,
      clientId: '',
      projectId: 'p-p03',
      category: 'materiales',
      documentType: 'factura',
      documentRef: 'FE-900',
      totalAmount: 119000,
      issueDate: '2026-12-10',
      dueDate: '2026-12-30',
      notes: 'OK',
    });
    expect(updated.totalAmount).toBe(119000);
    expect(updated.status).toBe('parcial');

    const project = makeProject({
      id: 'p-p03',
      expenses: [
        {
          id: 'exp-p03',
          category: 'materiales',
          description: 'Acero factura FE-900',
          amount: 119000,
          date: '2026-12-10',
          documentRef: 'FE-900',
          documentType: 'factura',
          vendor: 'Aceros Chile',
          netAmount: 100000,
          taxAmount: 19000,
          createdBy: adminUser.id,
          createdAt: '2026-12-10T10:00:00Z',
        },
      ],
    });
    const orphanTx = {
      id: 'tx-p03',
      txType: 'egreso' as const,
      category: 'pago_proveedor',
      description: 'Pago total factura FE-900',
      amount: 119000,
      txDate: '2026-12-12',
      paymentMethod: 'transferencia' as const,
      documentType: 'factura' as const,
      documentRef: 'FE-900',
      netAmount: 100000,
      taxAmount: 19000,
      counterparty: 'Aceros Chile',
      projectId: 'p-p03',
      obligationId: null,
      recurringId: null,
      receiptPath: '',
      notes: '',
      createdBy: adminUser.id,
      createdAt: '2026-12-12T10:00:00Z',
      updatedAt: '2026-12-12T10:00:00Z',
    };

    const ledger = buildUnifiedLedger([project], [], [orphanTx], []);
    const txEntry = ledger.find((m) => m.id === 'ftx-tx-p03');
    expect(txEntry?.duplicateOfExpenseInvoice).toBe(true);

    const summary = calculateFinanceSummary(ledger, [], '2026-12');
    expect(summary.totalOperatingExpenses).toBe(119000);

    const iva = calculateMonthlyIvaReport('2026-12', [project], [], [orphanTx], []);
    expect(iva.deduplicatedCreditCount).toBe(1);
    expect(iva.totalCreditIva).toBe(19000);
  });

  it('normaliza, alterna y lee el tema claro/oscuro de forma segura', () => {
    expect(normalizeThemeMode(null)).toBe('light');
    expect(normalizeThemeMode(undefined)).toBe('light');
    expect(normalizeThemeMode('unknown')).toBe('light');
    expect(normalizeThemeMode('light')).toBe('light');
    expect(normalizeThemeMode('dark')).toBe('dark');

    expect(toggleThemeMode('light')).toBe('dark');
    expect(toggleThemeMode('dark')).toBe('light');
    expect(THEME_COLORS.light).toBe('#F5F5F7');
    expect(THEME_COLORS.dark).toBe('#141416');

    expect(getStoredTheme()).toBe('light');
    const store = new Map<string, string>([[THEME_STORAGE_KEY, 'dark']]);
    const original = (globalThis as { localStorage?: unknown }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
      },
    });
    try {
      expect(getStoredTheme()).toBe('dark');
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: original,
      });
    }
  });
});

describe('Maquetación PDF estilo MAELSTROM', () => {
  it('formatea montos CLP, cantidades y fechas para el PDF', () => {
    expect(formatPdfCLP(1322480)).toBe('$ 1.322.480');
    expect(formatPdfCLP(-10000)).toBe('- $ 10.000');
    expect(formatPdfQuantity(48.8)).toBe('48,8');
    expect(formatPdfQuantity(1)).toBe('1');
    expect(formatPdfDate('2026-11-19')).toBe('19-11-2026');
    expect(formatPdfDate('2026-11-19T14:30:00Z')).toBe('19-11-2026');
    expect(formatPdfDate(null)).toBe('Sin fecha');
  });

  it('agrupa partidas y subpartidas consecutivas y respeta listas planas', () => {
    const flat = buildQuoteTableRows([
      { id: '1', description: 'A', quantity: 1, unitPrice: 1000, subtotal: 1000, unit: 'GL' },
      { id: '2', description: 'B', quantity: 2, unitPrice: 500, subtotal: 1000, unit: 'm2' },
    ]);
    expect(flat.map((r) => `${r.kind}:${r.code}`)).toEqual(['item:1', 'item:2']);

    const grouped = buildQuoteTableRows([
      {
        id: '1',
        description: 'Retiro cubierta',
        quantity: 48.8,
        unitPrice: 10000,
        subtotal: 488000,
        unit: 'm2',
        sectionTitle: 'Retiro y preparación de base',
      },
      {
        id: '2',
        description: 'Control de caídas',
        quantity: 1,
        unitPrice: 60000,
        subtotal: 60000,
        unit: 'GL',
        sectionTitle: 'Retiro y preparación de base',
      },
      {
        id: '3',
        description: 'Aseo final',
        quantity: 1,
        unitPrice: 33600,
        subtotal: 33600,
        unit: 'GL',
        sectionTitle: 'Limpieza',
      },
    ]);
    expect(grouped.map((r) => `${r.kind}:${r.code}`)).toEqual([
      'section:1',
      'item:1.1',
      'item:1.2',
      'section:2',
      'item:2.1',
    ]);
  });

  it('parsea las 14 cláusulas estándar numeradas con título y cuerpo', () => {
    const clauses = parseQuoteTerms(DEFAULT_QUOTE_TERMS_TEMPLATE);
    expect(clauses).toHaveLength(14);
    expect(clauses[0].index).toBe(1);
    expect(clauses[0].title).toBe('Validez de la cotización:');
    expect(clauses[13].index).toBe(14);
    expect(clauses[13].title).toBe('Trabajo en altura:');

    const unnumbered = parseQuoteTerms('Entrega: En 5 días.\nGarantía: 6 meses.');
    expect(unnumbered).toEqual([
      { index: 1, title: 'Entrega:', body: 'En 5 días.' },
      { index: 2, title: 'Garantía:', body: '6 meses.' },
    ]);
  });

  it('genera PDF de 3 páginas con partidas, anticipo, plazo, transferencia y 14 cláusulas', () => {
    const doc = buildQuotePdfDocument(
      {
        id: 'q-maelstrom',
        quoteNumber: 'COT-2026-0011-V02',
        clientId: 'c-1',
        title: 'Cambio de revestimiento de techumbre',
        description: '',
        status: 'enviado',
        validUntil: '2026-12-04',
        currency: 'CLP',
        items: [
          {
            id: 'i1',
            sectionTitle: 'Retiro y preparación de base',
            description: 'Retiro de cubierta de techumbre en teja asfáltica',
            quantity: 48.8,
            unit: 'm2',
            unitPrice: 10000,
            subtotal: 488000,
          },
          {
            id: 'i2',
            sectionTitle: 'Retiro y preparación de base',
            description: 'Instalación provisoria de sistema de control de caídas',
            quantity: 1,
            unit: 'GL',
            unitPrice: 60000,
            subtotal: 60000,
          },
          {
            id: 'i3',
            sectionTitle: 'Colocación de cubierta de techumbre en zinc',
            description: 'Instalación de membrana hidrófuga + zinc acanalado',
            quantity: 48.8,
            unit: 'm2',
            unitPrice: 27100,
            subtotal: 1322480,
          },
        ],
        subtotal: 1870480,
        profitMarginPercent: 0,
        profitAmount: 0,
        discountPercent: 0,
        discountAmount: 0,
        netTotal: 1870480,
        taxPercent: 19,
        taxAmount: 355391,
        total: 2225871,
        advancePercent: 40,
        estimatedDuration: '2 días hábiles',
        notes: DEFAULT_QUOTE_TERMS_TEMPLATE,
        createdBy: 'u-1',
        approvedBy: null,
        convertedProjectId: null,
        versionGroupId: 'q-maelstrom',
        versionNumber: 2,
        parentQuoteId: null,
        attachments: [],
        createdAt: '2026-11-19T12:00:00Z',
        updatedAt: '2026-11-19T12:00:00Z',
      },
      {
        id: 'c-1',
        clientType: 'persona_natural',
        name: 'Jessica Delgado Anabalón',
        company: '',
        rut: '13.041.416-8',
        email: 'jessikadelgado@gmail.com',
        phone: '+56 9 4566 7898',
        address: 'Balmaceda #235, casa 1',
        branchAddress: '',
        contactName: '',
        contactRut: '',
        contactEmail: '',
        contactPhone: '',
        notes: '',
        createdAt: '2026-11-19T12:00:00Z',
        updatedAt: '2026-11-19T12:00:00Z',
      },
      {
        id: 'co-1',
        companyName: 'MAELSTROM Ingeniería y Construcción',
        rut: '76.647.608-2',
        address: 'Valdivia #300, oficina 1003, Los Ángeles, Chile',
        phone: '+56 43 263 8191',
        email: 'contacto@maelstrom.cl',
        logoDataUrl: '',
        ...DEFAULT_TRANSFER_INFO,
        defaultAdvancePercent: 40,
        defaultEstimatedDuration: '2 días hábiles',
        defaultTaxPercent: 19,
        defaultQuoteNotes: DEFAULT_QUOTE_TERMS_TEMPLATE,
        updatedAt: '2026-11-19T12:00:00Z',
      },
    );
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
    const pdfRaw = doc.output('datauristring');
    expect(pdfRaw.length).toBeGreaterThan(2000);
    // Verificar que el texto de encabezado y pie esté presente en el contenido del PDF
    const page1Content = (doc.internal as unknown as { pages: string[][] }).pages[1].join('\n');
    expect(page1Content).toContain('MAELSTROM');
    expect(page1Content).toContain('RUT: 76.647.608-2');
    expect(page1Content).toContain('contacto@maelstrom.cl');
    expect(page1Content).toContain('Valdivia #300, oficina 1003');
    expect(page1Content).toContain('+56 43 263 8191');
    // También comprobar dirección larga en el pie sin errores
    const longFooterDoc = buildQuotePdfDocument(
      {
        id: 'q-long-footer',
        quoteNumber: 'COT-2026-0099',
        clientId: 'c-1',
        title: 'Prueba pie largo',
        description: '',
        status: 'borrador',
        validUntil: '2026-12-30',
        currency: 'CLP',
        items: [
          {
            id: 'i1',
            description: 'Servicio general',
            quantity: 1,
            unit: 'GL',
            unitPrice: 50000,
            subtotal: 50000,
          },
        ],
        subtotal: 50000,
        profitMarginPercent: 0,
        profitAmount: 0,
        discountPercent: 0,
        discountAmount: 0,
        netTotal: 50000,
        taxPercent: 19,
        taxAmount: 9500,
        total: 59500,
        notes: '',
        attachments: [],
        createdBy: 'u-admin',
        approvedBy: null,
        convertedProjectId: null,
        versionGroupId: 'q-long-footer',
        versionNumber: 1,
        parentQuoteId: null,
        createdAt: '2026-11-19T12:00:00Z',
        updatedAt: '2026-11-19T12:00:00Z',
      },
      undefined,
      {
        id: 'co-2',
        companyName: 'ERICK ORTIZ INGENIERIA E.I.R.L.',
        rut: '76.647.608-2',
        address:
          'Avenida Libertador Bernardo O Higgins #1234, Edificio Corporativo Torre Norte, Oficina 1003, Los Ángeles, Región del Biobío, Chile',
        phone: '+56 43 263 8191',
        email: 'contacto@mstm.cl',
        defaultTaxPercent: 19,
        defaultQuoteNotes: '',
        updatedAt: '2026-11-19T12:00:00Z',
      },
    );
    expect(longFooterDoc.getNumberOfPages()).toBe(1);
    const longPage1 = (longFooterDoc.internal as unknown as { pages: string[][] }).pages[1].join('\n');
    expect(longPage1).toContain('ERICK ORTIZ INGENIERIA E.I.R.L.');
    expect(longPage1).toContain('RUT: 76.647.608-2');
    expect(longPage1).toContain('contacto@mstm.cl');
    expect(longPage1).toContain('+56 43 263 8191');
  });
});

describe('Catálogo de Equipos y herramientas', () => {
  it('genera códigos EQP-<PREFIJO>-001, valida, normaliza y busca correctamente', () => {
    expect(generateNextEquipmentCode('Eléctrico', ['EQP-ELE-001', 'EQP-ELE-004'])).toBe(
      'EQP-ELE-005',
    );
    expect(generateNextEquipmentCode('General', [])).toBe('EQP-GEN-001');

    expect(
      validateEquipmentInput({
        name: '',
        unit: 'hr',
        defaultYield: 1,
        unitPrice: 1000,
        category: 'General',
        supplier: '',
        notes: '',
      }),
    ).toBe('El nombre del equipo o herramienta es obligatorio.');

    const normalized = normalizeEquipmentFields({
      name: '  Esmeril angular 4.5"  ',
      unit: '  hr ',
      defaultYield: 1.5678,
      unitPrice: 12500.4,
      category: '',
      supplier: '  Makita  ',
      notes: '  Inalámbrico ',
    });
    expect(normalized).toEqual({
      name: 'Esmeril angular 4.5"',
      unit: 'hr',
      defaultYield: 1.568,
      unitPrice: 12500,
      category: 'General',
      supplier: 'Makita',
      notes: 'Inalámbrico',
    });

    const items = [
      {
        id: 'eqp-a',
        code: 'EQP-ELE-001',
        name: 'Taladro percutor',
        unit: 'hr',
        defaultYield: 1,
        unitPrice: 3000,
        category: 'Eléctrico',
        supplier: 'Bosch',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-20T10:00:00Z',
        updatedAt: '2026-12-20T10:00:00Z',
      },
      {
        id: 'eqp-b',
        code: 'EQP-GEN-001',
        name: 'Andamio tubular',
        unit: 'día',
        defaultYield: 1,
        unitPrice: 8000,
        category: 'General',
        supplier: 'Arriendo Sur',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-21T10:00:00Z',
        updatedAt: '2026-12-21T10:00:00Z',
      },
    ];
    expect(searchEquipmentItems(items, 'taladro').map((i) => i.id)).toEqual(['eqp-a']);
    expect(searchEquipmentItems(items, 'EQP-GEN').map((i) => i.id)).toEqual(['eqp-b']);
    expect(searchEquipmentItems(items, 'bosch').map((i) => i.id)).toEqual(['eqp-a']);
    expect(tablesToWorkspaceScopes(['equipment_items'])).toEqual(['equipment']);
  });

  it('aplica permisos de Admin/Empleado en CRUD de equipos', async () => {
    const state = createCleanProductionSnapshot();
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveEquipmentItem: async (item: (typeof state.equipmentItems)[number]) => {
        const idx = state.equipmentItems.findIndex((i) => i.id === item.id);
        if (idx >= 0) state.equipmentItems[idx] = item;
        else state.equipmentItems.unshift(item);
        return item;
      },
      deleteEquipmentItem: async (id: string) => {
        state.equipmentItems = state.equipmentItems.filter((i) => i.id !== id);
      },
    } as unknown as DataRepository;
    const useCases = new AppUseCases(repo);

    await expect(
      useCases.createEquipmentItem(employeeA, {
        name: 'Generador 5kW',
        unit: 'día',
        defaultYield: 1,
        unitPrice: 25000,
        category: 'Eléctrico',
        supplier: '',
        notes: '',
      }),
    ).rejects.toThrow(/Administrador/);

    const created = await useCases.createEquipmentItem(adminUser, {
      name: 'Generador 5kW',
      unit: 'día',
      defaultYield: 1,
      unitPrice: 25000,
      category: 'Eléctrico',
      supplier: 'Honda',
      notes: '',
    });
    expect(created.code).toBe('EQP-ELE-001');

    const updatedSamePrefix = await useCases.updateEquipmentItem(adminUser, created.id, {
      name: 'Generador inverter 5kW',
      unit: 'día',
      defaultYield: 1,
      unitPrice: 28000,
      category: 'Eléctrico',
      supplier: 'Honda',
      notes: 'Silencioso',
    });
    expect(updatedSamePrefix.code).toBe('EQP-ELE-001');
    expect(updatedSamePrefix.unitPrice).toBe(28000);

    const updatedNewPrefix = await useCases.updateEquipmentItem(adminUser, created.id, {
      name: 'Generador inverter 5kW',
      unit: 'día',
      defaultYield: 1,
      unitPrice: 28000,
      category: 'Obras civiles',
      supplier: 'Honda',
      notes: 'Silencioso',
    });
    expect(updatedNewPrefix.code).toBe('EQP-OBR-001');

    await useCases.deleteEquipmentItem(adminUser, created.id);
    expect(state.equipmentItems).toHaveLength(0);
  });
});

describe('Cálculo de Cantidad en APU desde Rendimiento', () => {
  it('calcula Cantidad = 1 / Rendimiento y deja manual cuando es 0 o ausente', () => {
    expect(calculateApuQuantityFromYield(10)).toBe(0.1);
    expect(calculateApuQuantityFromYield(3)).toBe(0.333);
    expect(calculateApuQuantityFromYield(0.25)).toBe(4);
    expect(calculateApuQuantityFromYield(0)).toBeNull();
    expect(calculateApuQuantityFromYield(-2)).toBeNull();
    expect(calculateApuQuantityFromYield(undefined)).toBeNull();
    expect(calculateApuQuantityFromYield(null)).toBeNull();

    expect(
      normalizeMaterialFields({
        name: 'Tornillo',
        unit: 'Unid',
        defaultYield: Number.NaN,
        unitPrice: 50,
        category: 'General',
        supplier: '',
        notes: '',
      }).defaultYield,
    ).toBe(0);
    expect(
      normalizeEquipmentFields({
        name: 'Taladro',
        unit: 'hr',
        defaultYield: 0,
        unitPrice: 3000,
        category: 'General',
        supplier: '',
        notes: '',
      }).defaultYield,
    ).toBe(0);
  });

  it('suma el porcentaje de desperdicio al subtotal de cada recurso en calculateApuTotals', () => {
    const totals = calculateApuTotals([
      {
        category: 'materiales',
        description: 'Zinc acanalado',
        unit: 'm²',
        quantity: 10,
        wastePercent: 10,
        unitPrice: 1000,
      },
      {
        category: 'mano_obra',
        description: 'Instalador',
        unit: 'hr',
        quantity: 2,
        wastePercent: 0,
        unitPrice: 5000,
      },
      {
        category: 'equipos',
        description: 'Taladro',
        unit: 'hr',
        quantity: 1,
        wastePercent: -5,
        unitPrice: 2000,
      },
    ]);

    expect(totals.resourcesWithSubtotal[0].subtotal).toBe(11000);
    expect(totals.resourcesWithSubtotal[0].wastePercent).toBe(10);
    expect(totals.resourcesWithSubtotal[1].subtotal).toBe(10000);
    expect(totals.resourcesWithSubtotal[2].subtotal).toBe(2000);
    expect(totals.resourcesWithSubtotal[2].wastePercent).toBe(0);
    expect(totals.materialsTotal).toBe(11000);
    expect(totals.laborTotal).toBe(10000);
    expect(totals.equipmentTotal).toBe(2000);
    expect(totals.unitPrice).toBe(23000);
  });

  it('permite ingresar decimales menores a 1 hasta 3 decimales en Cantidad', () => {
    expect(sanitizeDecimalInput('', 3)).toBe('');
    expect(sanitizeDecimalInput('0', 3)).toBe('0');
    expect(sanitizeDecimalInput('0,', 3)).toBe('0,');
    expect(sanitizeDecimalInput('0,0', 3)).toBe('0,0');
    expect(sanitizeDecimalInput('0,02', 3)).toBe('0,02');
    expect(sanitizeDecimalInput('0.025', 3)).toBe('0.025');
    expect(sanitizeDecimalInput('0,0256', 3)).toBeNull();
    expect(sanitizeDecimalInput('1.2.3', 3)).toBeNull();
    expect(sanitizeDecimalInput('abc', 3)).toBeNull();

    expect(parseDecimalInput('', 3)).toBe(0);
    expect(parseDecimalInput('0,', 3)).toBe(0);
    expect(parseDecimalInput('0,02', 3)).toBe(0.02);
    expect(parseDecimalInput('0.025', 3)).toBe(0.025);
    expect(parseDecimalInput('1,5', 2)).toBe(1.5);

    const totals = calculateApuTotals([
      {
        category: 'materiales',
        description: 'Tornillo drywall',
        unit: 'Caja',
        quantity: 0.02,
        wastePercent: 0,
        unitPrice: 10000,
      },
    ]);
    expect(totals.resourcesWithSubtotal[0].quantity).toBe(0.02);
    expect(totals.resourcesWithSubtotal[0].subtotal).toBe(200);
  });
});

describe('Duplicación de APUs', () => {
  it('genera nombres de copia correlativos sin acumular sufijos repetidos', () => {
    expect(buildDuplicateApuName('Punto eléctrico', ['Punto eléctrico'])).toBe(
      'Punto eléctrico (Copia)',
    );
    expect(
      buildDuplicateApuName('Punto eléctrico', [
        'Punto eléctrico',
        'punto eléctrico (copia)',
      ]),
    ).toBe('Punto eléctrico (Copia 2)');
    expect(
      buildDuplicateApuName('Punto eléctrico (Copia)', [
        'Punto eléctrico',
        'Punto eléctrico (Copia)',
        'Punto eléctrico (Copia 2)',
      ]),
    ).toBe('Punto eléctrico (Copia 3)');
  });

  it('clona un APU con código nuevo y recursos independientes sin modificar el original', async () => {
    const sourceApu: Apu = {
      id: 'apu-src-1',
      code: 'APU-ELE-001',
      name: 'Instalación enchufe doble',
      unit: 'Unid',
      category: 'Eléctrico',
      description: 'Incluye canalización y cableado',
      resources: [
        {
          id: 'res-src-1',
          category: 'materiales',
          description: 'Cable EVA 2.5mm',
          unit: 'ml',
          quantity: 0.025,
          wastePercent: 5,
          unitPrice: 1200,
          subtotal: 32,
          materialId: 'mat-1',
          equipmentItemId: null,
          laborItemId: null,
        },
        {
          id: 'res-src-2',
          category: 'equipos',
          description: 'Taladro percutor',
          unit: 'hr',
          quantity: 0.5,
          wastePercent: 0,
          unitPrice: 4000,
          subtotal: 2000,
          materialId: null,
          equipmentItemId: 'eqp-1',
          laborItemId: null,
        },
        {
          id: 'res-src-3',
          category: 'mano_obra',
          description: 'Maestro eléctrico',
          unit: 'hr',
          quantity: 1,
          wastePercent: 0,
          unitPrice: 12000,
          subtotal: 12000,
          materialId: null,
          equipmentItemId: null,
          laborItemId: 'lab-1',
        },
      ],
      materialsTotal: 32,
      laborTotal: 12000,
      equipmentTotal: 2000,
      otherTotal: 0,
      unitPrice: 14032,
      createdBy: adminUser.id,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const draft = buildDuplicatedApuInput(sourceApu, [sourceApu]);
    expect(draft.code).toBe('APU-ELE-002');
    expect(draft.name).toBe('Instalación enchufe doble (Copia)');
    expect(draft.unit).toBe('Unid');
    expect(draft.category).toBe('Eléctrico');
    expect(draft.description).toBe('Incluye canalización y cableado');
    expect(draft.resources).toHaveLength(3);
    expect(draft.resources[0].id).toBeUndefined();
    expect(draft.resources[0]).toMatchObject({
      category: 'materiales',
      quantity: 0.025,
      wastePercent: 5,
      unitPrice: 1200,
      materialId: 'mat-1',
    });
    expect(draft.resources[1].equipmentItemId).toBe('eqp-1');
    expect(draft.resources[2].laborItemId).toBe('lab-1');

    const state = { apus: [sourceApu] };
    const repo = {
      mode: 'local',
      getSnapshot: async () => state,
      saveApu: async (apu: Apu) => {
        state.apus.push(apu);
        return apu;
      },
    } as unknown as DataRepository;
    const useCases = new AppUseCases(repo);

    const created = await useCases.createApu(adminUser, {
      ...draft,
      name: 'Instalación enchufe triple',
    });

    expect(state.apus).toHaveLength(2);
    expect(created.id).not.toBe(sourceApu.id);
    expect(created.code).toBe('APU-ELE-002');
    expect(created.name).toBe('Instalación enchufe triple');
    expect(created.resources[0].id).not.toBe(sourceApu.resources[0].id);
    expect(sourceApu.name).toBe('Instalación enchufe doble');
    expect(sourceApu.code).toBe('APU-ELE-001');
  });

  it('reordena recursos de APU de forma inmutable hacia arriba y hacia abajo', () => {
    const original = ['A', 'B', 'C', 'D'];
    expect(reorderItems(original, 0, 2)).toEqual(['B', 'C', 'A', 'D']);
    expect(reorderItems(original, 3, 1)).toEqual(['A', 'D', 'B', 'C']);
    expect(reorderItems(original, 1, 1)).toEqual(original);
    expect(reorderItems(original, -1, 2)).toEqual(original);
    expect(reorderItems(original, 1, 99)).toEqual(original);
    expect(original).toEqual(['A', 'B', 'C', 'D']);
  });
});

describe('Comprobantes obligatorios y PDF firmado para ingresos en Finanzas', () => {
  it('clasifica correctamente qué movimientos exigen carga de comprobante o PDF en efectivo', () => {
    expect(doesIncomeRequireReceiptUpload('ingreso', 'transferencia')).toBe(true);
    expect(doesIncomeRequireReceiptUpload('ingreso', 'tarjeta')).toBe(true);
    expect(doesIncomeRequireReceiptUpload('ingreso', 'efectivo')).toBe(false);
    expect(doesIncomeRequireReceiptUpload('egreso', 'transferencia')).toBe(false);
    expect(doesIncomeRequireReceiptUpload('retiro_socio', 'tarjeta')).toBe(false);

    expect(doesIncomeUseCashPdfReceipt('ingreso', 'efectivo')).toBe(true);
    expect(doesIncomeUseCashPdfReceipt('ingreso', 'transferencia')).toBe(false);
    expect(doesIncomeUseCashPdfReceipt('ingreso', 'tarjeta')).toBe(false);
    expect(doesIncomeUseCashPdfReceipt('egreso', 'efectivo')).toBe(false);
  });

  it('valida comprobante obligatorio en transferencia/tarjeta y nombre + firma en efectivo', () => {
    expect(
      validateIncomeReceiptRequirement({
        txType: 'ingreso',
        paymentMethod: 'transferencia',
        hasReceiptFile: false,
        hasExistingReceipt: false,
        payerName: '',
        hasSignature: false,
      }),
    ).toBe('Debes subir el comprobante para ingresos por transferencia o pago con tarjeta.');

    expect(
      validateIncomeReceiptRequirement({
        txType: 'ingreso',
        paymentMethod: 'tarjeta',
        hasReceiptFile: true,
        hasExistingReceipt: false,
        payerName: '',
        hasSignature: false,
      }),
    ).toBeNull();

    expect(
      validateIncomeReceiptRequirement({
        txType: 'ingreso',
        paymentMethod: 'transferencia',
        hasReceiptFile: false,
        hasExistingReceipt: true,
        payerName: '',
        hasSignature: false,
      }),
    ).toBeNull();

    expect(
      validateIncomeReceiptRequirement({
        txType: 'ingreso',
        paymentMethod: 'efectivo',
        hasReceiptFile: false,
        hasExistingReceipt: false,
        payerName: '  ',
        hasSignature: true,
      }),
    ).toBe('Ingresa el nombre de quien realiza el ingreso en efectivo.');

    expect(
      validateIncomeReceiptRequirement({
        txType: 'ingreso',
        paymentMethod: 'efectivo',
        hasReceiptFile: false,
        hasExistingReceipt: false,
        payerName: 'Juan Pérez',
        hasSignature: false,
      }),
    ).toBe('Debes firmar digitalmente el comprobante de ingreso en efectivo.');

    expect(
      validateIncomeReceiptRequirement({
        txType: 'ingreso',
        paymentMethod: 'efectivo',
        hasReceiptFile: false,
        hasExistingReceipt: false,
        payerName: 'Juan Pérez',
        hasSignature: true,
      }),
    ).toBeNull();

    expect(
      validateIncomeReceiptRequirement({
        txType: 'ingreso',
        paymentMethod: 'efectivo',
        hasReceiptFile: false,
        hasExistingReceipt: true,
        payerName: '',
        hasSignature: false,
        regenerateCashReceipt: false,
      }),
    ).toBeNull();

    expect(
      validateIncomeReceiptRequirement({
        txType: 'egreso',
        paymentMethod: 'transferencia',
        hasReceiptFile: false,
        hasExistingReceipt: false,
        payerName: '',
        hasSignature: false,
      }),
    ).toBeNull();
  });

  it('genera folio y documento PDF válido para ingreso en efectivo con firma digital', () => {
    expect(buildCashReceiptFolio('2026-12-28', '  REC-42  ')).toBe('REC-42');
    expect(buildCashReceiptFolio('2026-12-28', '')).toBe('ING-EF-20261228');

    const onePixelPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const doc = buildCashIncomeReceiptDocument({
      company: {
        id: 'comp-1',
        companyName: 'MAELSTROM Ingeniería',
        rut: '76.123.456-7',
        email: 'contacto@maelstrom.cl',
        phone: '+56 9 1234 5678',
        address: 'Santiago',
        defaultTaxPercent: 19,
        defaultQuoteNotes: '',
        updatedAt: '2026-12-28T00:00:00.000Z',
      },
      folio: 'ING-EF-20261228',
      amount: 150000,
      txDate: '2026-12-28',
      payerName: 'Carlos Muñoz',
      description: 'Abono en efectivo obra eléctrica',
      categoryLabel: 'Abono de proyecto',
      projectLabel: 'PROY-001 — Tablero general',
      recordedBy: 'Admin WorkDesk',
      notes: 'Entregado en oficina',
      signatureDataUrl: onePixelPng,
      signedAt: '2026-12-28T15:10:00.000Z',
    });

    expect(doc.getNumberOfPages()).toBe(1);
    const buffer = doc.output('arraybuffer');
    expect(buffer.byteLength).toBeGreaterThan(1000);
  });
});

describe('Búsqueda multi-palabra independiente del orden en insumos y APUs', () => {
  it('encuentra materiales con palabras en cualquier orden, sin tildes/ñ y con campos secundarios', () => {
    const materials = [
      {
        id: 'm-can-34',
        code: 'MAT-GAS-001',
        name: 'Cañería Cobre T-L Gas/Agua 3/4"x1 m',
        unit: 'Tira',
        defaultYield: 1,
        unitPrice: 8900,
        category: 'Gasfitería',
        supplier: 'Sodimac',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-20T10:00:00Z',
        updatedAt: '2026-12-20T10:00:00Z',
      },
      {
        id: 'm-can-12',
        code: 'MAT-GAS-002',
        name: 'Cañería Cobre T-L Gas/Agua 1/2"x1 m',
        unit: 'Tira',
        defaultYield: 1,
        unitPrice: 6500,
        category: 'Gasfitería',
        supplier: 'Easy',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-21T10:00:00Z',
        updatedAt: '2026-12-21T10:00:00Z',
      },
      {
        id: 'm-cobre-exact',
        code: 'MAT-GAS-003',
        name: 'Cobre 3/4 codo',
        unit: 'Unid',
        defaultYield: 1,
        unitPrice: 1200,
        category: 'Gasfitería',
        supplier: 'Construmart',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-19T10:00:00Z',
        updatedAt: '2026-12-19T10:00:00Z',
      },
    ];

    expect(searchMaterials(materials, 'cobre cañería 3/4').map((m) => m.id)).toEqual([
      'm-can-34',
    ]);
    expect(searchMaterials(materials, 'cobre caneria 3/4').map((m) => m.id)).toEqual([
      'm-can-34',
    ]);
    expect(searchMaterials(materials, '3/4 gas cobre').map((m) => m.id)).toEqual([
      'm-can-34',
      'm-cobre-exact',
    ]);
    expect(searchMaterials(materials, 'sodimac cobre 3/4').map((m) => m.id)).toEqual([
      'm-can-34',
    ]);
    expect(searchMaterials(materials, 'cobre 3/4').map((m) => m.id)).toEqual([
      'm-cobre-exact',
      'm-can-34',
    ]);
    expect(searchMaterials(materials, 'cobre 1/2').map((m) => m.id)).toEqual(['m-can-12']);
    expect(searchMaterials(materials, 'cobre 5/8')).toEqual([]);
  });

  it('funciona en equipos, mano de obra, stock y APUs con palabras fuera de orden', () => {
    const equipment = [
      {
        id: 'e-1',
        code: 'EQP-GEN-001',
        name: 'Taladro Percutor Inalámbrico 18V Bosch',
        unit: 'día',
        defaultYield: 0,
        unitPrice: 12000,
        category: 'Herramientas',
        supplier: 'Sodimac',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-20T10:00:00Z',
        updatedAt: '2026-12-20T10:00:00Z',
      },
    ];
    expect(searchEquipmentItems(equipment, 'bosch 18v taladro').map((i) => i.id)).toEqual([
      'e-1',
    ]);
    expect(searchEquipmentItems(equipment, 'bosch makita')).toEqual([]);

    const labor = [
      {
        id: 'l-1',
        code: 'MO-001',
        name: 'Maestro Gasfiter Certificado SEC',
        unit: 'hr',
        category: 'mano_obra' as const,
        defaultYield: 1,
        unitPrice: 18000,
        notes: 'Instalaciones de gas',
        createdBy: adminUser.id,
        createdAt: '2026-12-20T10:00:00Z',
        updatedAt: '2026-12-20T10:00:00Z',
      },
    ];
    expect(searchLaborItems(labor, 'sec maestro', 'mano_obra').map((i) => i.id)).toEqual(['l-1']);
    expect(searchLaborItems(labor, 'sec electrico', 'mano_obra')).toEqual([]);

    const stock = [
      {
        id: 's-1',
        code: 'STK-MAT-001',
        name: 'Cañería Cobre T-L 3/4"x1 m',
        category: 'materiales' as const,
        unit: 'Tira',
        quantity: 10,
        minStock: 2,
        location: 'Bodega Central',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-20T10:00:00Z',
        updatedAt: '2026-12-20T10:00:00Z',
      },
    ];
    expect(searchStockItems(stock, 'bodega 3/4 cobre').map((i) => i.id)).toEqual(['s-1']);

    const apus: Apu[] = [
      {
        id: 'apu-1',
        code: 'APU-GAS-001',
        name: 'Tendido cañería cobre 3/4 embutida',
        unit: 'ml',
        category: 'Gasfitería',
        description: 'Incluye fijaciones y soldadura',
        resources: [],
        materialsTotal: 0,
        laborTotal: 0,
        equipmentTotal: 0,
        otherTotal: 0,
        unitPrice: 0,
        createdBy: adminUser.id,
        createdAt: '2026-12-20T10:00:00Z',
        updatedAt: '2026-12-20T10:00:00Z',
      },
    ];
    expect(searchApus(apus, 'cobre 3/4 gasfiteria').map((a) => a.id)).toEqual(['apu-1']);
    expect(searchApus(apus, '3/4 pvc')).toEqual([]);
  });

  it('ordena APUs siempre de mayor a menor según su código numérico', () => {
    const mkApu = (code: string): Apu => ({
      id: code,
      code,
      name: `Partida ${code}`,
      unit: 'Unid',
      category: 'Gasfitería',
      description: '',
      resources: [],
      materialsTotal: 0,
      laborTotal: 0,
      equipmentTotal: 0,
      otherTotal: 0,
      unitPrice: 0,
      createdBy: adminUser.id,
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    });

    const list = [
      mkApu('APU-GAS-002'),
      mkApu('APU-GAS-006'),
      mkApu('APU-GAS-001'),
      mkApu('APU-GAS-010'),
      mkApu('APU-GAS-003'),
    ];

    expect(sortApusByCodeDesc(list).map((a) => a.code)).toEqual([
      'APU-GAS-010',
      'APU-GAS-006',
      'APU-GAS-003',
      'APU-GAS-002',
      'APU-GAS-001',
    ]);
    expect(searchApus(list, '').map((a) => a.code)).toEqual([
      'APU-GAS-010',
      'APU-GAS-006',
      'APU-GAS-003',
      'APU-GAS-002',
      'APU-GAS-001',
    ]);
  });
});

describe('Insumos a comprar del proyecto desde última cotización aprobada', () => {
  const baseProject: Project = {
    id: 'proj-sup-1',
    projectNumber: 'PROY-2026-010',
    clientId: 'cli-1',
    quoteId: 'q-v1',
    title: 'Red de gas departamento',
    description: '',
    address: 'Providencia 123',
    status: 'pendiente',
    priority: 'media',
    startDate: '2026-12-20',
    dueDate: '2026-12-30',
    budgetAmount: 500000,
    budgetEstimates: {
      mano_obra: 0,
      materiales: 0,
      maquinarias_herramientas: 0,
      servicios: 0,
    },
    expenses: [],
    advances: [],
    progress: 0,
    assignedUserIds: [],
    tasks: [],
    notes: [],
    attachments: [],
    createdBy: adminUser.id,
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
  };

  const makeQuote = (overrides: Partial<Quote>): Quote => ({
    id: 'q-base',
    quoteNumber: 'COT-2026-010-V01',
    clientId: 'cli-1',
    title: 'Red de gas',
    description: '',
    status: 'aprobado',
    validUntil: null,
    currency: 'CLP',
    items: [],
    subtotal: 0,
    profitMarginPercent: 0,
    profitAmount: 0,
    discountPercent: 0,
    discountAmount: 0,
    netTotal: 0,
    taxPercent: 19,
    taxAmount: 0,
    total: 0,
    notes: '',
    createdBy: adminUser.id,
    approvedBy: adminUser.id,
    convertedProjectId: null,
    versionGroupId: 'grp-010',
    versionNumber: 1,
    parentQuoteId: null,
    attachments: [],
    createdAt: '2026-12-10T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
    ...overrides,
  });

  it('aproxima cantidades siempre al entero superior limpiando ruido decimal IEEE 754', () => {
    expect(ceilSupplyQuantity(0.02)).toBe(1);
    expect(ceilSupplyQuantity(1.001)).toBe(2);
    expect(ceilSupplyQuantity(2.5)).toBe(3);
    expect(ceilSupplyQuantity(4)).toBe(4);
    expect(ceilSupplyQuantity(0)).toBe(0);
    expect(ceilSupplyQuantity(-1)).toBe(0);
    expect(ceilSupplyQuantity(10 * 1.1)).toBe(11);
  });

  it('selecciona siempre la última cotización aprobada vinculada al proyecto', () => {
    const q1 = makeQuote({
      id: 'q-v1',
      quoteNumber: 'COT-2026-010-V01',
      versionNumber: 1,
      status: 'aprobado',
      convertedProjectId: baseProject.id,
    });
    const q2 = makeQuote({
      id: 'q-v2',
      quoteNumber: 'COT-2026-010-V02',
      versionNumber: 2,
      status: 'aprobado',
      updatedAt: '2026-12-12T10:00:00Z',
    });
    const q3 = makeQuote({
      id: 'q-v3',
      quoteNumber: 'COT-2026-010-V03',
      versionNumber: 3,
      status: 'borrador',
      updatedAt: '2026-12-15T10:00:00Z',
    });

    expect(findLatestApprovedProjectQuote(baseProject, [q1, q2, q3])?.id).toBe('q-v2');

    const onlyDraft = makeQuote({ id: 'q-v1', status: 'borrador' });
    expect(findLatestApprovedProjectQuote(baseProject, [onlyDraft])).toBeNull();
  });

  it('consolida materiales y equipos entre APUs, aplica desperdicio, redondea al alza y genera texto', () => {
    const materials = [
      {
        id: 'mat-cobre',
        code: 'MAT-GAS-001',
        name: 'Cañería Cobre T-L 3/4"x1 m',
        unit: 'Tira',
        defaultYield: 1,
        unitPrice: 9000,
        category: 'Gasfitería',
        supplier: 'Sodimac',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
    ];
    const equipmentItems = [
      {
        id: 'eqp-soplete',
        code: 'EQP-GAS-001',
        name: 'Soplete soldadura gas',
        unit: 'día',
        defaultYield: 0,
        unitPrice: 12000,
        category: 'Herramientas',
        supplier: 'Arriendo Pro',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
    ];

    const apus: Apu[] = [
      {
        id: 'apu-a',
        code: 'APU-GAS-001',
        name: 'Tendido línea A',
        unit: 'ml',
        category: 'Gasfitería',
        description: '',
        resources: [
          {
            id: 'r1',
            category: 'materiales',
            description: 'Cañería Cobre T-L 3/4"x1 m',
            unit: 'Tira',
            quantity: 0.4,
            wastePercent: 0,
            unitPrice: 9000,
            subtotal: 3600,
            materialId: 'mat-cobre',
            equipmentItemId: null,
            laborItemId: null,
          },
          {
            id: 'r2',
            category: 'materiales',
            description: 'Pasta soldar',
            unit: 'Unid',
            quantity: 0.6,
            wastePercent: 10,
            unitPrice: 2500,
            subtotal: 1650,
            materialId: null,
            equipmentItemId: null,
            laborItemId: null,
          },
          {
            id: 'r3',
            category: 'mano_obra',
            description: 'Maestro gasfiter',
            unit: 'hr',
            quantity: 1,
            wastePercent: 0,
            unitPrice: 18000,
            subtotal: 18000,
            materialId: null,
            equipmentItemId: null,
            laborItemId: 'mo-1',
          },
        ],
        materialsTotal: 5250,
        laborTotal: 18000,
        equipmentTotal: 0,
        otherTotal: 0,
        unitPrice: 23250,
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
      {
        id: 'apu-b',
        code: 'APU-GAS-002',
        name: 'Tendido línea B',
        unit: 'ml',
        category: 'Gasfitería',
        description: '',
        resources: [
          {
            id: 'r4',
            category: 'materiales',
            description: 'Cañería Cobre T-L 3/4"x1 m',
            unit: 'Tira',
            quantity: 0.4,
            wastePercent: 0,
            unitPrice: 9000,
            subtotal: 3600,
            materialId: 'mat-cobre',
            equipmentItemId: null,
            laborItemId: null,
          },
          {
            id: 'r5',
            category: 'equipos',
            description: 'Soplete soldadura gas',
            unit: 'día',
            quantity: 0.5,
            wastePercent: 0,
            unitPrice: 12000,
            subtotal: 6000,
            materialId: null,
            equipmentItemId: 'eqp-soplete',
            laborItemId: null,
          },
          {
            id: 'r6',
            category: 'otros',
            description: 'Flete menor',
            unit: 'GL',
            quantity: 1,
            wastePercent: 0,
            unitPrice: 10000,
            subtotal: 10000,
            materialId: null,
            equipmentItemId: null,
            laborItemId: null,
          },
        ],
        materialsTotal: 3600,
        laborTotal: 0,
        equipmentTotal: 6000,
        otherTotal: 10000,
        unitPrice: 19600,
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
    ];

    const approvedQuote = makeQuote({
      id: 'q-v1',
      quoteNumber: 'COT-2026-010-V01',
      items: [
        {
          id: 'qi-1',
          description: 'Tendido línea A',
          unit: 'ml',
          quantity: 1,
          unitPrice: 23250,
          subtotal: 23250,
          apuId: 'apu-a',
          apuCode: 'APU-GAS-001',
        },
        {
          id: 'qi-2',
          description: 'Tendido línea B',
          unit: 'ml',
          quantity: 1,
          unitPrice: 19600,
          subtotal: 19600,
          apuId: 'apu-b',
          apuCode: 'APU-GAS-002',
        },
        {
          id: 'qi-3',
          description: 'Trámite SEC manual',
          unit: 'GL',
          quantity: 1,
          unitPrice: 50000,
          subtotal: 50000,
          apuId: null,
          apuCode: null,
        },
      ],
    });

    const result = calculateProjectSupplies({
      project: baseProject,
      quotes: [approvedQuote],
      apus,
      materials,
      equipmentItems,
    });

    expect(result.quote?.id).toBe('q-v1');
    expect(result.matchedApuItems).toBe(2);
    expect(result.unlinkedQuoteItemsCount).toBe(1);
    expect(result.materialsCount).toBe(2);
    expect(result.equipmentCount).toBe(1);

    const cobre = result.items.find((i) => i.materialId === 'mat-cobre');
    expect(cobre).toBeDefined();
    expect(cobre?.rawQuantity).toBe(0.8);
    expect(cobre?.quantityToBuy).toBe(1);
    expect(cobre?.wasRoundedUp).toBe(true);
    expect(cobre?.catalogCode).toBe('MAT-GAS-001');
    expect(cobre?.supplier).toBe('Sodimac');
    expect(cobre?.apuCodes).toEqual(['APU-GAS-001', 'APU-GAS-002']);
    expect(cobre?.estimatedTotal).toBe(9000);

    const pasta = result.items.find((i) => i.name === 'Pasta soldar');
    expect(pasta?.rawQuantity).toBe(0.66);
    expect(pasta?.quantityToBuy).toBe(1);
    expect(pasta?.hasWaste).toBe(true);
    expect(pasta?.estimatedTotal).toBe(2500);

    const soplete = result.items.find((i) => i.equipmentItemId === 'eqp-soplete');
    expect(soplete?.rawQuantity).toBe(0.5);
    expect(soplete?.quantityToBuy).toBe(1);
    expect(soplete?.catalogCode).toBe('EQP-GAS-001');
    expect(soplete?.estimatedTotal).toBe(12000);

    expect(result.totalUnitsToBuy).toBe(3);
    expect(result.totalEstimatedCost).toBe(23500);

    const plain = formatProjectSuppliesPlainText(baseProject, result);
    expect(plain).toContain('PROY-2026-010');
    expect(plain).toContain('COT-2026-010-V01');
    expect(plain).toContain('- 1 Tira · Cañería Cobre T-L 3/4"x1 m (Sodimac)');
  });

  it('genera PDF del listado de insumos sin referencias a códigos de APU', () => {
    expect(buildProjectSuppliesPdfFilename('PROY-2026/010')).toBe('Insumos-PROY-2026-010.pdf');

    const quote = makeQuote({
      id: 'q-pdf',
      quoteNumber: 'COT-2026-010-V01',
      title: 'Red de gas domicilio',
      convertedProjectId: baseProject.id,
      items: [
        {
          id: 'qi-1',
          description: 'Tendido línea A',
          unit: 'ml',
          quantity: 1,
          unitPrice: 20000,
          subtotal: 20000,
          apuId: 'apu-pdf',
          apuCode: 'APU-GAS-099',
        },
      ],
    });

    const result = calculateProjectSupplies({
      project: baseProject,
      quotes: [quote],
      apus: [
        {
          id: 'apu-pdf',
          code: 'APU-GAS-099',
          name: 'APU confidencial de prueba',
          unit: 'ml',
          category: 'Gasfitería',
          description: '',
          resources: [
            {
              id: 'res-1',
              category: 'materiales',
              description: 'Caneria cobre 3/4',
              unit: 'Tira',
              quantity: 1.2,
              wastePercent: 0,
              unitPrice: 9000,
              subtotal: 10800,
              materialId: 'mat-1',
              equipmentItemId: null,
              laborItemId: null,
            },
          ],
          materialsTotal: 10800,
          laborTotal: 0,
          equipmentTotal: 0,
          otherTotal: 0,
          unitPrice: 10800,
          createdBy: adminUser.id,
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-01T10:00:00Z',
        },
      ],
      materials: [
        {
          id: 'mat-1',
          code: 'MAT-GAS-001',
          name: 'Caneria cobre 3/4',
          unit: 'Tira',
          defaultYield: 1,
          unitPrice: 9000,
          category: 'Gasfitería',
          supplier: 'Sodimac',
          notes: '',
          createdBy: adminUser.id,
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-01T10:00:00Z',
        },
      ],
      equipmentItems: [],
    });

    const doc = buildProjectSuppliesPdfDocument({
      project: baseProject,
      result,
      company: {
        id: 'default',
        companyName: 'MAELSTROM SpA',
        rut: '77.123.456-7',
        email: 'contacto@maelstrom.cl',
        phone: '+56 9 1234 5678',
        address: 'Santiago, Chile',
        logoDataUrl: '',
        defaultTaxPercent: 19,
        defaultQuoteNotes: '',
        defaultAdvancePercent: 40,
        defaultEstimatedDuration: '5 días',
        transferHolder: '',
        transferRut: '',
        transferBank: '',
        transferAccountType: '',
        transferAccountNumber: '',
        transferEmail: '',
        updatedAt: '2026-12-01T10:00:00Z',
      },
    });

    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    const rawPages = (doc.internal as unknown as { pages: Array<string[] | undefined> }).pages
      .filter(Boolean)
      .map((p) => (p ?? []).join('\n'))
      .join('\n');

    expect(rawPages).toContain('PROY-2026-010');
    expect(rawPages).toContain('Caneria cobre 3/4');
    expect(rawPages).toContain('MAT-GAS-001');
    expect(rawPages).not.toContain('APU-GAS-099');
    expect(rawPages).not.toContain('APU confidencial');
  });
});

describe('Respaldo e importación Excel de catálogos (solo Admin)', () => {
  it('parsea encabezados en español, precios chilenos, rendimientos decimales y reporta errores', () => {
    const matParsed = parseMaterialsExcelRows([
      ['Codigo', 'Nombre', 'Categoria', 'Unidad', 'Rendimiento', 'Precio Unitario (CLP)', 'Proveedor', 'Notas'],
      ['MAT-GAS-001', 'Cañería cobre 3/4', 'Gasfitería', 'Tira', '0,5', '$12.500', 'Sodimac', 'T-L'],
      ['', '', '', '', '', '', '', ''],
      ['', 'Material precio malo', 'General', 'Unid', '1', 'abc', '', ''],
      ['', 'Material nuevo', 'Eléctrico', 'Rollo', 2.5, 4500, 'Easy', ''],
    ]);

    expect(matParsed.skippedEmptyRows).toBe(1);
    expect(matParsed.errors).toHaveLength(1);
    expect(matParsed.errors[0].rowNumber).toBe(4);
    expect(matParsed.rows).toHaveLength(2);
    expect(matParsed.rows[0].code).toBe('MAT-GAS-001');
    expect(matParsed.rows[0].input.defaultYield).toBe(0.5);
    expect(matParsed.rows[0].input.unitPrice).toBe(12500);
    expect(matParsed.rows[1].input.defaultYield).toBe(2.5);
    expect(matParsed.rows[1].input.unitPrice).toBe(4500);

    const eqParsed = parseEquipmentExcelRows([
      ['Código', 'Nombre', 'Categoría', 'Unidad', 'Rendimiento', 'Precio Unitario (CLP)', 'Proveedor'],
      ['EQP-GEN-001', 'Taladro percutor', 'General', 'día', 0, '$15.000', 'Arriendo Pro'],
    ]);
    expect(eqParsed.errors).toHaveLength(0);
    expect(eqParsed.rows).toHaveLength(1);
    expect(eqParsed.rows[0].input.unitPrice).toBe(15000);

    const labParsed = parseLaborExcelRows([
      ['Código', 'Nombre', 'Tipo', 'Unidad', 'Rendimiento', 'Precio Unitario (CLP)', 'Notas'],
      ['MO-001', 'Maestro gasfiter', 'MO', 'hr', 1, 18000, 'SEC'],
      ['', 'Certificación TC6', 'Servicios', 'GL', 1, '$45.000', ''],
      ['', 'Tipo inválido', 'Otro', 'hr', 1, 10000, ''],
    ]);
    expect(labParsed.errors).toHaveLength(1);
    expect(labParsed.errors[0].rowNumber).toBe(4);
    expect(labParsed.rows).toHaveLength(2);
    expect(labParsed.rows[0].input.category).toBe('mano_obra');
    expect(labParsed.rows[1].input.category).toBe('servicios');
    expect(labParsed.rows[1].input.unitPrice).toBe(45000);
  });

  it('reconcilia actualizaciones por código/nombre y crea códigos correlativos sin colisiones', () => {
    let seq = 0;
    const nextId = () => `new-${++seq}`;
    const existingMaterials = [
      {
        id: 'm-1',
        code: 'MAT-GAS-001',
        name: 'Cañería cobre 3/4',
        unit: 'Tira',
        defaultYield: 1,
        unitPrice: 9000,
        category: 'Gasfitería',
        supplier: 'Sodimac',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
      {
        id: 'm-2',
        code: 'MAT-GEN-001',
        name: 'Cinta teflón',
        unit: 'Unid',
        defaultYield: 1,
        unitPrice: 800,
        category: 'General',
        supplier: 'Easy',
        notes: '',
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
    ];

    const parsed = parseMaterialsExcelRows([
      ['Código', 'Nombre', 'Categoría', 'Unidad', 'Rendimiento', 'Precio Unitario (CLP)', 'Proveedor'],
      ['MAT-GAS-001', 'Cañería cobre 3/4', 'Gasfitería', 'Tira', 1, 10500, 'Sodimac'],
      ['', 'Cinta teflón', 'General', 'Unid', 2, 950, 'Easy'],
      ['', 'Llave paso 3/4', 'Gasfitería', 'Unid', 1, 7500, 'Sodimac'],
      ['', 'Llave paso 1/2', 'Gasfitería', 'Unid', 1, 6200, 'Sodimac'],
      ['', 'Llave paso 3/4', 'Gasfitería', 'Unid', 1, 7900, 'Sodimac'],
    ]);

    const plan = planMaterialsImport(
      parsed.rows,
      existingMaterials,
      adminUser.id,
      '2027-01-01T12:00:00Z',
      nextId,
    );
    expect(plan.toUpdateCount).toBe(2);
    expect(plan.toCreateCount).toBe(2);
    const updated1 = plan.items.find((i) => i.entity.id === 'm-1');
    expect(updated1?.entity.unitPrice).toBe(10500);
    const updated2 = plan.items.find((i) => i.entity.id === 'm-2');
    expect(updated2?.entity.unitPrice).toBe(950);
    const createdCodes = plan.items
      .filter((i) => i.action === 'create')
      .map((i) => i.entity.code);
    expect(createdCodes).toEqual(['MAT-GAS-002', 'MAT-GAS-003']);
    const llave34 = plan.items.find((i) => i.entity.name === 'Llave paso 3/4');
    expect(llave34?.entity.unitPrice).toBe(7900);

    const eqPlan = planEquipmentImport(
      parseEquipmentExcelRows([
        ['Nombre', 'Categoría', 'Unidad', 'Rendimiento', 'Precio Unitario (CLP)'],
        ['Generador eléctrico', 'General', 'día', 0, 35000],
      ]).rows,
      [],
      adminUser.id,
      '2027-01-01T12:00:00Z',
      nextId,
    );
    expect(eqPlan.toCreateCount).toBe(1);
    expect(eqPlan.items[0].entity.code).toBe('EQP-GEN-001');

    const labPlan = planLaborImport(
      parseLaborExcelRows([
        ['Nombre', 'Tipo', 'Unidad', 'Rendimiento', 'Precio Unitario (CLP)'],
        ['Instalador SEC', 'Mano de Obra', 'hr', 1, 20000],
      ]).rows,
      [],
      adminUser.id,
      '2027-01-01T12:00:00Z',
      nextId,
    );
    expect(labPlan.toCreateCount).toBe(1);
    expect(labPlan.items[0].entity.code).toBe('MO-001');
  });

  it('restringe importación Excel exclusivamente a Administrador y preserva registros existentes', async () => {
    const state = createCleanProductionSnapshot();
    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveMaterial: async (m: (typeof state.materials)[number]) => {
        const idx = state.materials.findIndex((x) => x.id === m.id);
        if (idx >= 0) state.materials[idx] = m;
        else state.materials.push(m);
        return m;
      },
      saveMaterialsBatch: async (items: (typeof state.materials)[number][]) => {
        for (const m of items) {
          const idx = state.materials.findIndex((x) => x.id === m.id);
          if (idx >= 0) state.materials[idx] = m;
          else state.materials.push(m);
        }
        return items;
      },
      saveEquipmentItem: async (e: (typeof state.equipmentItems)[number]) => e,
      saveEquipmentItemsBatch: async (items: (typeof state.equipmentItems)[number][]) => {
        for (const e of items) {
          const idx = state.equipmentItems.findIndex((x) => x.id === e.id);
          if (idx >= 0) state.equipmentItems[idx] = e;
          else state.equipmentItems.push(e);
        }
        return items;
      },
      saveLaborItem: async (l: (typeof state.laborItems)[number]) => l,
      saveLaborItemsBatch: async (items: (typeof state.laborItems)[number][]) => {
        for (const l of items) {
          const idx = state.laborItems.findIndex((x) => x.id === l.id);
          if (idx >= 0) state.laborItems[idx] = l;
          else state.laborItems.push(l);
        }
        return items;
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);

    state.materials.push({
      id: 'mat-keep',
      code: 'MAT-GEN-001',
      name: 'Material existente',
      unit: 'Unid',
      defaultYield: 1,
      unitPrice: 1000,
      category: 'General',
      supplier: '',
      notes: '',
      createdBy: adminUser.id,
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    });

    const matRows = parseMaterialsExcelRows([
      ['Nombre', 'Categoría', 'Unidad', 'Rendimiento', 'Precio Unitario (CLP)'],
      ['Nuevo cable EVA', 'Eléctrico', 'ml', 1, 1200],
    ]).rows;
    const eqRows = parseEquipmentExcelRows([
      ['Nombre', 'Categoría', 'Unidad', 'Rendimiento', 'Precio Unitario (CLP)'],
      ['Rotomartillo', 'Herramientas', 'día', 0, 18000],
    ]).rows;
    const labRows = parseLaborExcelRows([
      ['Nombre', 'Tipo', 'Unidad', 'Rendimiento', 'Precio Unitario (CLP)'],
      ['Ayudante eléctrico', 'Mano de Obra', 'hr', 1, 9000],
    ]).rows;

    await expect(useCases.importMaterials(employeeA, matRows)).rejects.toThrow(/Administrador/);
    await expect(useCases.importEquipmentItems(employeeA, eqRows)).rejects.toThrow(/Administrador/);
    await expect(useCases.importLaborItems(employeeA, labRows)).rejects.toThrow(/Administrador/);

    const matRes = await useCases.importMaterials(adminUser, matRows);
    expect(matRes).toEqual({ updated: 0, created: 1, total: 1 });
    expect(state.materials.some((m) => m.id === 'mat-keep')).toBe(true);
    expect(state.materials).toHaveLength(2);

    const eqRes = await useCases.importEquipmentItems(adminUser, eqRows);
    expect(eqRes).toEqual({ updated: 0, created: 1, total: 1 });

    const labRes = await useCases.importLaborItems(adminUser, labRows);
    expect(labRes).toEqual({ updated: 0, created: 1, total: 1 });
  });

  it('parsea, reconcilia con re-vinculación de catálogos y restringe importApus a Administrador', async () => {
    const parsed = parseApusExcelRows([
      [
        'Código APU',
        'Nombre APU',
        'Categoría APU',
        'Unidad APU',
        'Descripción APU',
        'Tipo Recurso',
        'Código Catálogo',
        'Recurso',
        'Unidad Recurso',
        'Cantidad',
        'Desperdicio (%)',
        'Precio Unitario (CLP)',
      ],
      ['APU-GAS-001', 'Tendido cañería cobre 3/4', 'Gasfitería', 'ml', 'Red gas', 'Materiales', 'MAT-GAS-001', 'Cañería cobre 3/4', 'Tira', '1', '10%', ''],
      ['', '', '', '', '', 'Equipos', 'EQP-GAS-001', 'Soplete soldadura', 'día', '0,5', '0', '$12.000'],
      ['', '', '', '', '', 'Mano de obra', 'MO-001', 'Maestro gasfiter', 'hr', 0.5, 0, ''],
      ['', 'Arreglo llave paso', 'Gasfitería', 'Unid', '', 'Materiales', '', 'Llave paso 3/4', 'Unid', 1, 0, 7500],
      ['', 'Arreglo llave paso', 'Gasfitería', 'Unid', '', 'Otros', '', 'Sellante', 'Unid', 1, 0, 2000],
      ['', 'APU con recurso malo', 'Gasfitería', 'Unid', '', 'TipoInvalido', '', 'Algo', 'Unid', 1, 0, 1000],
    ]);

    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0].rowNumber).toBe(7);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].resources).toHaveLength(3);
    expect(parsed.rows[1].resources).toHaveLength(2);

    const catalogs = {
      materials: [
        {
          id: 'mat-c1',
          code: 'MAT-GAS-001',
          name: 'Cañería cobre 3/4',
          unit: 'Tira',
          defaultYield: 1,
          unitPrice: 9000,
          category: 'Gasfitería',
          supplier: 'Sodimac',
          notes: '',
          createdBy: adminUser.id,
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-01T10:00:00Z',
        },
      ],
      equipmentItems: [
        {
          id: 'eqp-s1',
          code: 'EQP-GAS-001',
          name: 'Soplete soldadura',
          unit: 'día',
          defaultYield: 0,
          unitPrice: 10000,
          category: 'Herramientas',
          supplier: '',
          notes: '',
          createdBy: adminUser.id,
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-01T10:00:00Z',
        },
      ],
      laborItems: [
        {
          id: 'mo-1',
          code: 'MO-001',
          name: 'Maestro gasfiter',
          unit: 'hr',
          category: 'mano_obra' as const,
          defaultYield: 1,
          unitPrice: 18000,
          notes: '',
          createdBy: adminUser.id,
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-01T10:00:00Z',
        },
      ],
    };

    const existingApus: Apu[] = [
      {
        id: 'apu-existing-1',
        code: 'APU-GAS-001',
        name: 'Tendido cañería cobre 3/4',
        unit: 'ml',
        category: 'Gasfitería',
        description: 'Anterior',
        resources: [],
        materialsTotal: 0,
        laborTotal: 0,
        equipmentTotal: 0,
        otherTotal: 0,
        unitPrice: 0,
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
      {
        id: 'apu-keep',
        code: 'APU-ELE-001',
        name: 'Punto enchufe',
        unit: 'Unid',
        category: 'Eléctrico',
        description: '',
        resources: [],
        materialsTotal: 0,
        laborTotal: 0,
        equipmentTotal: 0,
        otherTotal: 0,
        unitPrice: 0,
        createdBy: adminUser.id,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
    ];

    let seq = 0;
    const plan = planApusImport(
      parsed.rows,
      existingApus,
      catalogs,
      adminUser.id,
      '2027-01-01T15:00:00Z',
      () => `apu-gen-${++seq}`,
    );

    expect(plan.errors).toHaveLength(0);
    expect(plan.toUpdateCount).toBe(1);
    expect(plan.toCreateCount).toBe(1);

    const updated = plan.items.find((i) => i.entity.id === 'apu-existing-1')?.entity;
    expect(updated).toBeDefined();
    expect(updated?.code).toBe('APU-GAS-001');
    expect(updated?.resources[0].materialId).toBe('mat-c1');
    expect(updated?.resources[0].unitPrice).toBe(9000);
    expect(updated?.materialsTotal).toBe(9900);
    expect(updated?.resources[1].equipmentItemId).toBe('eqp-s1');
    expect(updated?.resources[1].unitPrice).toBe(12000);
    expect(updated?.equipmentTotal).toBe(6000);
    expect(updated?.resources[2].laborItemId).toBe('mo-1');
    expect(updated?.resources[2].unitPrice).toBe(18000);
    expect(updated?.laborTotal).toBe(9000);
    expect(updated?.unitPrice).toBe(24900);

    const created = plan.items.find((i) => i.action === 'create')?.entity;
    expect(created?.code).toBe('APU-GAS-002');
    expect(created?.unitPrice).toBe(9500);

    const state = createCleanProductionSnapshot();
    state.materials = catalogs.materials;
    state.equipmentItems = catalogs.equipmentItems;
    state.laborItems = catalogs.laborItems;
    state.apus = structuredClone(existingApus);

    const repo = {
      environment: 'demo' as const,
      mode: 'local' as const,
      getSnapshot: async () => structuredClone(state),
      saveApu: async (apu: Apu) => {
        const idx = state.apus.findIndex((a) => a.id === apu.id);
        if (idx >= 0) state.apus[idx] = apu;
        else state.apus.push(apu);
        return apu;
      },
      saveProject: async (project: Project) => {
        const idx = state.projects.findIndex((p) => p.id === project.id);
        if (idx >= 0) state.projects[idx] = project;
        else state.projects.push(project);
        return project;
      },
    } as unknown as DataRepository;

    const useCases = new AppUseCases(repo);
    await expect(useCases.importApus(employeeA, parsed.rows)).rejects.toThrow(/Administrador/);

    const importRes = await useCases.importApus(adminUser, parsed.rows);
    expect(importRes).toEqual({ updated: 1, created: 1, total: 2 });
    expect(state.apus.some((a) => a.id === 'apu-keep')).toBe(true);
    expect(state.apus).toHaveLength(3);
  });
});

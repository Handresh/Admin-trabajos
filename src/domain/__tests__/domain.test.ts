import { describe, expect, it } from 'vitest';
import { DEFAULT_TAX_PERCENT, formatCLP, roundCLP } from '../currency';
import {
  canApproveOrRejectQuote,
  canConvertQuoteToProject,
  canEditClient,
  canEditQuote,
  canManageApus,
  canManageMaterials,
  canViewApus,
  canViewMaterials,
  canViewProject,
  canViewProjectBudget,
  canViewQuote,
} from '../permissions';
import {
  generateNextMaterialCode,
  normalizeMaterialFields,
  searchMaterials,
  validateMaterialInput,
} from '../materialHelpers';
import {
  APU_COMMON_UNITS,
  calculateApuTotals,
  generateNextApuCode,
  normalizeApuCategoryPrefix,
} from '../apuCalculator';
import {
  calculateProjectProgress,
  calculateQuoteTotals,
  getClientFacingQuoteItems,
} from '../quoteCalculator';
import type { Profile, Project, Quote } from '../types';
import { canTransitionQuoteStatus, getAllowedQuoteTransitions } from '../workflows';
import { createCleanProductionSnapshot } from '../../infrastructure/local/cleanData';
import {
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
    quoteNumber: 'PRES-2026-001',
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
    progress: 50,
    assignedUserIds: [employeeA.id],
    tasks: [],
    notes: [],
    createdBy: adminUser.id,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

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
      notes: 'Ignorado',
    });
    expect(normalized.name).toBe('Ana Gómez');
    expect(normalized.branchAddress).toBe('Sucursal 200');
    expect(normalized.contactRut).toBe('15.222.333-4');
    expect(normalized.notes).toBe('');

    const migrated = migrateLegacyClient({
      id: 'c-old',
      name: 'Pedro',
      company: 'Antigua Ltda.',
    });
    expect(migrated.clientType).toBe('empresa');
    expect(migrated.contactName).toBe('Pedro');
    expect(getClientDisplayName(migrated)).toBe('Antigua Ltda.');
  });
});

describe('Catálogo de Materiales para APUs', () => {
  it('genera códigos correlativos MAT-<CAT>-<NNN> y valida/normaliza entradas', () => {
    expect(generateNextMaterialCode('Gasfitería', ['MAT-GAS-001', 'MAT-ELE-003'])).toBe(
      'MAT-GAS-002',
    );
    expect(generateNextMaterialCode('', [])).toBe('MAT-GEN-001');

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
    ]);
    expect(apuTotals.resourcesWithSubtotal[0].materialId).toBe('m3');
  });
});

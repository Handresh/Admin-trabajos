import { calculateApuTotals } from './apuCalculator';
import { roundCLP } from './currency';
import type {
  Apu,
  FinanceTransaction,
  Project,
  ProjectAdvance,
  ProjectAdvanceInput,
  ProjectEconomyCategory,
  ProjectEconomyEstimates,
  ProjectExpense,
  ProjectExpenseInput,
  Quote,
} from './types';

export const PROJECT_ECONOMY_CATEGORY_ORDER: ProjectEconomyCategory[] = [
  'mano_obra',
  'materiales',
  'maquinarias_herramientas',
  'servicios',
];

export const PROJECT_ECONOMY_CATEGORY_META: Record<
  ProjectEconomyCategory,
  { label: string; shortLabel: string; accent: string; softBg: string }
> = {
  mano_obra: {
    label: 'Mano de obra',
    shortLabel: 'Mano de obra',
    accent: '#007AFF',
    softBg: 'rgba(0, 122, 255, 0.1)',
  },
  materiales: {
    label: 'Materiales',
    shortLabel: 'Materiales',
    accent: '#0D9488',
    softBg: 'rgba(13, 148, 136, 0.1)',
  },
  maquinarias_herramientas: {
    label: 'Maquinarias y herramientas',
    shortLabel: 'Maq. y herram.',
    accent: '#FF9500',
    softBg: 'rgba(255, 149, 0, 0.12)',
  },
  servicios: {
    label: 'Servicios',
    shortLabel: 'Servicios',
    accent: '#5856D6',
    softBg: 'rgba(88, 86, 214, 0.1)',
  },
};

export function createEmptyProjectEstimates(): ProjectEconomyEstimates {
  return {
    mano_obra: 0,
    materiales: 0,
    maquinarias_herramientas: 0,
    servicios: 0,
  };
}

export function normalizeProjectEstimates(
  raw?: Partial<ProjectEconomyEstimates> | null,
): ProjectEconomyEstimates {
  const safe = (val: unknown) => {
    const n = Number(val);
    return Number.isFinite(n) ? roundCLP(Math.max(0, n)) : 0;
  };
  return {
    mano_obra: safe(raw?.mano_obra),
    materiales: safe(raw?.materiales),
    maquinarias_herramientas: safe(raw?.maquinarias_herramientas),
    servicios: safe(raw?.servicios),
  };
}

function findMatchingApu(
  apuId: string | null | undefined,
  apuCode: string | null | undefined,
  apuById: Map<string, Apu>,
  apuByCode: Map<string, Apu>,
): Apu | undefined {
  if (apuId) {
    const byId = apuById.get(apuId);
    if (byId) return byId;
  }
  if (apuCode) {
    return apuByCode.get(apuCode.trim().toLowerCase());
  }
  return undefined;
}

export function normalizeInvoiceRef(ref: string | null | undefined): string {
  return (ref ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function deriveEstimatesFromQuote(quote: Quote, apus: Apu[]): ProjectEconomyEstimates {
  const apuById = new Map(apus.map((a) => [a.id, a]));
  const apuByCode = new Map(apus.map((a) => [a.code.trim().toLowerCase(), a]));
  let manoObra = 0;
  let materiales = 0;
  let maquinarias = 0;
  let servicios = 0;

  for (const item of quote.items) {
    const qty = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0;
    const apu = findMatchingApu(item.apuId, item.apuCode, apuById, apuByCode);
    if (!apu) {
      const fallbackSubtotal =
        Number.isFinite(item.subtotal) && item.subtotal > 0
          ? item.subtotal
          : qty * (Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0);
      servicios += roundCLP(Math.max(0, fallbackSubtotal));
      continue;
    }
    const totals =
      apu.resources && apu.resources.length > 0
        ? calculateApuTotals(apu.resources)
        : {
            laborTotal: apu.laborTotal,
            materialsTotal: apu.materialsTotal,
            equipmentTotal: apu.equipmentTotal,
            otherTotal: apu.otherTotal,
          };

    manoObra += totals.laborTotal * qty;
    materiales += totals.materialsTotal * qty;
    maquinarias += totals.equipmentTotal * qty;
    servicios += totals.otherTotal * qty;
  }

  return {
    mano_obra: roundCLP(manoObra),
    materiales: roundCLP(materiales),
    maquinarias_herramientas: roundCLP(maquinarias),
    servicios: roundCLP(servicios),
  };
}

export interface ResolvedProjectEstimates {
  estimates: ProjectEconomyEstimates;
  source: 'quote_apus' | 'manual';
  matchedApuItems: number;
  unmatchedItemsCount: number;
  unmatchedItemsTotal: number;
}

export function resolveProjectEstimates(
  project: Project,
  linkedQuote: Quote | null | undefined,
  apus: Apu[],
): ResolvedProjectEstimates {
  if (linkedQuote) {
    const apuById = new Map(apus.map((a) => [a.id, a]));
    const apuByCode = new Map(apus.map((a) => [a.code.trim().toLowerCase(), a]));
    let matchedApuItems = 0;
    let unmatchedItemsCount = 0;
    let unmatchedItemsTotal = 0;

    for (const item of linkedQuote.items) {
      if (findMatchingApu(item.apuId, item.apuCode, apuById, apuByCode)) {
        matchedApuItems += 1;
      } else {
        unmatchedItemsCount += 1;
        const qty = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0;
        const fallbackSubtotal =
          Number.isFinite(item.subtotal) && item.subtotal > 0
            ? item.subtotal
            : qty * (Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0);
        unmatchedItemsTotal += roundCLP(Math.max(0, fallbackSubtotal));
      }
    }

    if (matchedApuItems > 0) {
      return {
        estimates: deriveEstimatesFromQuote(linkedQuote, apus),
        source: 'quote_apus',
        matchedApuItems,
        unmatchedItemsCount,
        unmatchedItemsTotal,
      };
    }

    return {
      estimates: normalizeProjectEstimates(project.budgetEstimates),
      source: 'manual',
      matchedApuItems: 0,
      unmatchedItemsCount,
      unmatchedItemsTotal,
    };
  }

  return {
    estimates: normalizeProjectEstimates(project.budgetEstimates),
    source: 'manual',
    matchedApuItems: 0,
    unmatchedItemsCount: 0,
    unmatchedItemsTotal: 0,
  };
}

export function validateProjectExpenseInput(input: ProjectExpenseInput): string | null {
  if (!PROJECT_ECONOMY_CATEGORY_ORDER.includes(input.category)) {
    return 'Selecciona una categoría de gasto válida.';
  }
  if (!input.description.trim()) {
    return 'La descripción del gasto es obligatoria.';
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return 'El monto del gasto debe ser mayor a 0.';
  }
  return null;
}

export function validateProjectAdvanceInput(input: ProjectAdvanceInput): string | null {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return 'El monto del abono debe ser mayor a 0.';
  }
  if (!input.description.trim()) {
    return 'La descripción del abono es obligatoria.';
  }
  return null;
}

export interface ProjectEconomyCategorySummary {
  estimated: number;
  spent: number;
  remaining: number;
  usagePercent: number;
  count: number;
}

export function calculateProjectFinanceIncome(
  projectId: string,
  financeTransactions: FinanceTransaction[] = [],
): number {
  return financeTransactions.reduce((acc, tx) => {
    if (
      tx.projectId === projectId &&
      tx.txType === 'ingreso' &&
      tx.category !== 'aporte_capital'
    ) {
      return acc + roundCLP(Math.max(0, tx.amount));
    }
    return acc;
  }, 0);
}

export function calculateProjectFinanceExpenses(
  projectId: string,
  financeTransactions: FinanceTransaction[] = [],
  projectExpenses: ProjectExpense[] = [],
): number {
  const existingInvoiceRefs = new Set<string>();
  for (const exp of projectExpenses) {
    if (exp.documentType === 'factura') {
      const norm = normalizeInvoiceRef(exp.documentRef);
      if (norm) existingInvoiceRefs.add(norm);
    }
  }

  return financeTransactions.reduce((acc, tx) => {
    if (tx.projectId !== projectId || tx.txType !== 'egreso') return acc;
    if (tx.documentType === 'factura') {
      const norm = normalizeInvoiceRef(tx.documentRef);
      if (norm && existingInvoiceRefs.has(norm)) return acc;
    }
    return acc + roundCLP(Math.max(0, tx.amount));
  }, 0);
}

export interface ProjectEconomySummary {
  totalBudget: number;
  totalEstimated: number;
  projectFinanceExpenses: number;
  totalSpent: number;
  remainingBudget: number;
  budgetUsagePercent: number;
  totalAdvances: number;
  projectFinanceIncome: number;
  totalPaidByClient: number;
  clientPaidPercent: number;
  availableBalance: number;
  fieldSpent: number;
  advanceBalance: number;
  byCategory: Record<ProjectEconomyCategory, ProjectEconomyCategorySummary>;
}

export function calculateProjectEconomySummary(
  budgetAmount: number | null,
  estimates: ProjectEconomyEstimates,
  expenses: ProjectExpense[],
  advances: ProjectAdvance[] = [],
  extraClientPayments = 0,
  extraFinanceExpenses = 0,
): ProjectEconomySummary {
  const norm = normalizeProjectEstimates(estimates);
  const totalBudget =
    budgetAmount !== null && Number.isFinite(budgetAmount)
      ? roundCLP(Math.max(0, budgetAmount))
      : 0;
  const totalEstimated =
    norm.mano_obra + norm.materiales + norm.maquinarias_herramientas + norm.servicios;

  const spentMap: Record<ProjectEconomyCategory, { spent: number; count: number }> = {
    mano_obra: { spent: 0, count: 0 },
    materiales: { spent: 0, count: 0 },
    maquinarias_herramientas: { spent: 0, count: 0 },
    servicios: { spent: 0, count: 0 },
  };

  for (const exp of expenses) {
    if (!spentMap[exp.category]) continue;
    spentMap[exp.category].spent += roundCLP(Math.max(0, exp.amount));
    spentMap[exp.category].count += 1;
  }

  const directSpent =
    spentMap.mano_obra.spent +
    spentMap.materiales.spent +
    spentMap.maquinarias_herramientas.spent +
    spentMap.servicios.spent;
  const projectFinanceExpenses = Number.isFinite(extraFinanceExpenses)
    ? roundCLP(Math.max(0, extraFinanceExpenses))
    : 0;
  const totalSpent = directSpent + projectFinanceExpenses;

  const byCategory = {} as Record<ProjectEconomyCategory, ProjectEconomyCategorySummary>;
  for (const cat of PROJECT_ECONOMY_CATEGORY_ORDER) {
    const estimated = norm[cat];
    const spent = spentMap[cat].spent;
    const remaining = estimated - spent;
    const usagePercent =
      estimated > 0 ? Math.round((spent / estimated) * 100) : spent > 0 ? 100 : 0;
    byCategory[cat] = {
      estimated,
      spent,
      remaining,
      usagePercent,
      count: spentMap[cat].count,
    };
  }

  const remainingBudget = totalBudget - totalSpent;
  const budgetUsagePercent =
    totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : totalSpent > 0 ? 100 : 0;

  const totalAdvances = advances.reduce(
    (acc, adv) => acc + roundCLP(Math.max(0, adv.amount)),
    0,
  );
  const projectFinanceIncome = Number.isFinite(extraClientPayments)
    ? roundCLP(Math.max(0, extraClientPayments))
    : 0;
  const totalPaidByClient = totalAdvances + projectFinanceIncome;
  const clientPaidPercent =
    totalBudget > 0
      ? Math.round((totalPaidByClient / totalBudget) * 100)
      : totalPaidByClient > 0
        ? 100
        : 0;
  const availableBalance = totalPaidByClient - totalSpent;
  const fieldSpent =
    spentMap.materiales.spent + spentMap.maquinarias_herramientas.spent;
  const advanceBalance = totalAdvances - fieldSpent;

  return {
    totalBudget,
    totalEstimated,
    projectFinanceExpenses,
    totalSpent,
    remainingBudget,
    budgetUsagePercent,
    totalAdvances,
    projectFinanceIncome,
    totalPaidByClient,
    clientPaidPercent,
    availableBalance,
    fieldSpent,
    advanceBalance,
    byCategory,
  };
}

import { DEFAULT_TAX_PERCENT, roundCLP } from './currency';
import type { ProjectTask, QuoteItem, QuoteItemInput } from './types';

export interface QuoteTotalsResult {
  itemsWithSubtotal: QuoteItem[];
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  netTotal: number;
  taxPercent: number;
  taxAmount: number;
  total: number;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/**
 * Calcula los totales de un presupuesto en CLP con IVA por defecto del 19%.
 * Todos los montos resultantes se redondean a pesos chilenos enteros.
 */
export function calculateQuoteTotals(
  items: QuoteItemInput[],
  discountPercent: number,
  taxPercent: number = DEFAULT_TAX_PERCENT,
): QuoteTotalsResult {
  const safeDiscount = clampPercent(discountPercent);
  const safeTax = clampPercent(taxPercent);

  const itemsWithSubtotal: QuoteItem[] = items.map((item, index) => {
    const quantity = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0;
    const unitPrice = roundCLP(Math.max(0, item.unitPrice));
    const subtotal = roundCLP(quantity * unitPrice);

    return {
      id: item.id || `item-${index + 1}`,
      description: item.description.trim(),
      quantity,
      unitPrice,
      subtotal,
    };
  });

  const subtotal = itemsWithSubtotal.reduce((acc, item) => acc + item.subtotal, 0);
  const discountAmount = roundCLP(subtotal * (safeDiscount / 100));
  const netTotal = Math.max(0, subtotal - discountAmount);
  const taxAmount = roundCLP(netTotal * (safeTax / 100));
  const total = netTotal + taxAmount;

  return {
    itemsWithSubtotal,
    subtotal,
    discountPercent: safeDiscount,
    discountAmount,
    netTotal,
    taxPercent: safeTax,
    taxAmount,
    total,
  };
}

/**
 * Calcula el avance porcentual de un proyecto según su checklist de tareas.
 */
export function calculateProjectProgress(tasks: ProjectTask[], fallbackProgress = 0): number {
  if (tasks.length === 0) {
    return Math.min(100, Math.max(0, Math.round(fallbackProgress)));
  }
  const completedCount = tasks.filter((task) => task.completed).length;
  return Math.round((completedCount / tasks.length) * 100);
}

import { DEFAULT_TAX_PERCENT, roundCLP } from './currency';
import type { ProjectTask, QuoteItem, QuoteItemInput } from './types';

export interface QuoteTotalsResult {
  itemsWithSubtotal: QuoteItem[];
  subtotal: number;
  profitMarginPercent: number;
  profitAmount: number;
  subtotalWithProfit: number;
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

function sanitizeProfitPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, value);
}

/**
 * Calcula los totales de un presupuesto en CLP con IVA por defecto del 19%.
 * El porcentaje de Utilidades se suma al subtotal interno mediante el ajuste
 * de cada ítem, de modo que el PDF para el cliente cuadre al peso exacto.
 */
export function calculateQuoteTotals(
  items: QuoteItemInput[],
  discountPercent: number,
  taxPercent: number = DEFAULT_TAX_PERCENT,
  profitMarginPercent = 0,
): QuoteTotalsResult {
  const safeDiscount = clampPercent(discountPercent);
  const safeTax = clampPercent(taxPercent);
  const safeProfit = sanitizeProfitPercent(profitMarginPercent);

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
      apuId: item.apuId ?? null,
      apuCode: item.apuCode ?? null,
      unit: item.unit?.trim() || undefined,
      sectionTitle: item.sectionTitle?.trim() || undefined,
    };
  });

  const subtotal = itemsWithSubtotal.reduce((acc, item) => acc + item.subtotal, 0);
  const clientItems = getClientFacingQuoteItems(itemsWithSubtotal, safeProfit);
  const subtotalWithProfit = clientItems.reduce((acc, item) => acc + item.subtotal, 0);
  const profitAmount = Math.max(0, subtotalWithProfit - subtotal);

  const discountAmount = roundCLP(subtotalWithProfit * (safeDiscount / 100));
  const netTotal = Math.max(0, subtotalWithProfit - discountAmount);
  const taxAmount = roundCLP(netTotal * (safeTax / 100));
  const total = netTotal + taxAmount;

  return {
    itemsWithSubtotal,
    subtotal,
    profitMarginPercent: safeProfit,
    profitAmount,
    subtotalWithProfit,
    discountPercent: safeDiscount,
    discountAmount,
    netTotal,
    taxPercent: safeTax,
    taxAmount,
    total,
  };
}

/**
 * Devuelve los ítems listos para el PDF del cliente, integrando el porcentaje
 * de utilidades en el precio unitario de cada ítem sin mostrar una línea separada.
 */
export function getClientFacingQuoteItems(
  items: QuoteItem[],
  profitMarginPercent = 0,
): QuoteItem[] {
  const safeProfit = sanitizeProfitPercent(profitMarginPercent);
  if (safeProfit === 0) {
    return items.map((item) => ({ ...item }));
  }

  const multiplier = 1 + safeProfit / 100;
  return items.map((item) => {
    const unitPrice = roundCLP(item.unitPrice * multiplier);
    const subtotal = roundCLP(item.quantity * unitPrice);
    return {
      ...item,
      unitPrice,
      subtotal,
      unit: item.unit?.trim() || undefined,
      sectionTitle: item.sectionTitle?.trim() || undefined,
    };
  });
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

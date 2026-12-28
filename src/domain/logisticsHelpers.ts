import { compareDescDate, sortMostRecentFirst } from './sorting';
import type {
  StockCategory,
  StockItem,
  StockItemInput,
  StockMovementInput,
  StockMovementType,
} from './types';

export const STOCK_CATEGORY_LABELS: Record<StockCategory, string> = {
  materiales: 'Materiales',
  epp: 'EPP',
  herramientas: 'Herramientas',
};

export const STOCK_CATEGORY_ORDER: StockCategory[] = ['materiales', 'epp', 'herramientas'];

export const STOCK_MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  retiro: 'Retiro a proyecto',
  devolucion: 'Devolución a bodega',
  ingreso: 'Ingreso a bodega',
};

export const STOCK_COMMON_UNITS = [
  'Unid',
  'Tira',
  'Plancha',
  'par',
  'caja',
  'rollo',
  'ml',
  'm²',
  'm³',
  'Kg',
  'Lt',
  'GL',
  'set',
] as const;

export type StockStatus = 'disponible' | 'stock_bajo' | 'sin_stock';

export function getStockCodePrefix(category: StockCategory): string {
  switch (category) {
    case 'materiales':
      return 'STK-MAT';
    case 'epp':
      return 'STK-EPP';
    case 'herramientas':
      return 'STK-HER';
  }
}

export function generateNextStockCode(category: StockCategory, existingCodes: string[]): string {
  const prefix = getStockCodePrefix(category);
  const pattern = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  let maxSeq = 0;

  for (const code of existingCodes) {
    const match = pattern.exec(code.trim());
    if (match) {
      const seq = Number.parseInt(match[1], 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }

  return `${prefix}-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function validateStockItemInput(input: StockItemInput): string | null {
  if (!input.name.trim()) {
    return 'El nombre del insumo es obligatorio.';
  }
  if (!STOCK_CATEGORY_ORDER.includes(input.category)) {
    return 'La categoría seleccionada no es válida.';
  }
  if (!input.unit.trim()) {
    return 'La unidad de medida es obligatoria.';
  }
  if (!Number.isFinite(input.quantity) || input.quantity < 0) {
    return 'La cantidad debe ser mayor o igual a 0.';
  }
  if (!Number.isFinite(input.minStock) || input.minStock < 0) {
    return 'El stock mínimo debe ser mayor o igual a 0.';
  }
  return null;
}

export function normalizeStockItemFields(input: StockItemInput): StockItemInput {
  return {
    name: input.name.trim(),
    category: input.category,
    unit: input.unit.trim() || 'Unid',
    quantity: Number.isFinite(input.quantity)
      ? Math.max(0, Number(input.quantity.toFixed(3)))
      : 0,
    minStock: Number.isFinite(input.minStock)
      ? Math.max(0, Number(input.minStock.toFixed(3)))
      : 0,
    location: input.location.trim(),
    notes: input.notes.trim(),
  };
}

export function getStockStatus(item: Pick<StockItem, 'quantity' | 'minStock'>): StockStatus {
  if (item.quantity <= 0) return 'sin_stock';
  if (item.minStock > 0 && item.quantity <= item.minStock) return 'stock_bajo';
  return 'disponible';
}

export function validateStockMovementInput(
  input: StockMovementInput,
  stockItem: StockItem | undefined,
): string | null {
  if (!stockItem) {
    return 'Debes seleccionar un insumo del stock.';
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    return 'La cantidad debe ser mayor a 0.';
  }
  if (input.movementType === 'retiro') {
    if (!input.projectId) {
      return 'Debes seleccionar el proyecto de destino.';
    }
    if (input.quantity > stockItem.quantity) {
      return `Stock insuficiente. Disponible: ${stockItem.quantity} ${stockItem.unit}.`;
    }
  }
  if (input.movementType === 'devolucion' && !input.projectId) {
    return 'Debes seleccionar el proyecto de origen.';
  }
  if (!input.withdrawnByUserId) {
    return 'Debes seleccionar el usuario responsable.';
  }
  if (!input.movementDate.trim()) {
    return 'La fecha del movimiento es obligatoria.';
  }
  return null;
}

export function computeNextStockQuantity(
  currentQty: number,
  movementType: StockMovementType,
  qty: number,
): number {
  if (movementType === 'retiro') {
    return Math.max(0, Number((currentQty - qty).toFixed(3)));
  }
  return Number((currentQty + qty).toFixed(3));
}

export function computeRevertedStockQuantity(
  currentQty: number,
  movementType: StockMovementType,
  qty: number,
): number {
  if (movementType === 'retiro') {
    return Number((currentQty + qty).toFixed(3));
  }
  return Math.max(0, Number((currentQty - qty).toFixed(3)));
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function searchStockItems(
  items: StockItem[],
  query: string,
  category: 'all' | StockCategory = 'all',
): StockItem[] {
  const byCategory =
    category === 'all' ? items : items.filter((item) => item.category === category);

  const term = normalizeSearchText(query);
  if (!term) {
    return sortMostRecentFirst(byCategory);
  }

  const scored: { item: StockItem; rank: number }[] = [];

  for (const item of byCategory) {
    const normName = normalizeSearchText(item.name);
    const normCode = normalizeSearchText(item.code);
    const normLocation = normalizeSearchText(item.location);
    const normNotes = normalizeSearchText(item.notes);

    if (normName.startsWith(term)) {
      scored.push({ item, rank: 0 });
    } else if (normName.includes(term)) {
      scored.push({ item, rank: 1 });
    } else if (
      normCode.includes(term) ||
      normLocation.includes(term) ||
      normNotes.includes(term)
    ) {
      scored.push({ item, rank: 2 });
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const dateCmp = compareDescDate(a.item.createdAt, b.item.createdAt);
    if (dateCmp !== 0) return dateCmp;
    return a.item.name.localeCompare(b.item.name, 'es');
  });

  return scored.map((entry) => entry.item);
}

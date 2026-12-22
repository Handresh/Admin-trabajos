import { roundCLP } from './currency';
import { compareDescDate, sortMostRecentFirst } from './sorting';
import type { LaborCategory, LaborItem, LaborItemInput } from './types';

export const LABOR_CATEGORY_LABELS: Record<LaborCategory, string> = {
  mano_obra: 'Mano de Obra',
  servicios: 'Servicios',
};

export const LABOR_CATEGORY_ORDER: LaborCategory[] = ['mano_obra', 'servicios'];

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function getLaborCodePrefix(category: LaborCategory): string {
  return category === 'servicios' ? 'SER' : 'MO';
}

export function generateNextLaborCode(category: LaborCategory, existingCodes: string[]): string {
  const prefix = getLaborCodePrefix(category);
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

export function validateLaborInput(input: LaborItemInput): string | null {
  if (!input.name.trim()) {
    return 'El nombre de la mano de obra o servicio es obligatorio.';
  }
  if (!input.unit.trim()) {
    return 'La unidad de medida es obligatoria.';
  }
  if (input.category !== 'mano_obra' && input.category !== 'servicios') {
    return 'La categoría seleccionada no es válida.';
  }
  if (!Number.isFinite(input.defaultYield) || input.defaultYield < 0) {
    return 'El rendimiento debe ser mayor o igual a 0.';
  }
  if (!Number.isFinite(input.unitPrice) || input.unitPrice < 0) {
    return 'El precio unitario debe ser mayor o igual a 0.';
  }
  return null;
}

export function normalizeLaborFields(input: LaborItemInput): LaborItemInput {
  return {
    name: input.name.trim(),
    unit: input.unit.trim() || 'hr',
    category: input.category === 'servicios' ? 'servicios' : 'mano_obra',
    defaultYield: Number.isFinite(input.defaultYield)
      ? Math.max(0, Number(input.defaultYield.toFixed(3)))
      : 1,
    unitPrice: roundCLP(Math.max(0, input.unitPrice)),
    notes: input.notes.trim(),
  };
}

export function searchLaborItems(
  items: LaborItem[],
  query: string,
  categoryFilter: LaborCategory | 'all' = 'all',
): LaborItem[] {
  const pool =
    categoryFilter === 'all' ? items : items.filter((item) => item.category === categoryFilter);
  const term = normalizeSearchText(query);

  if (!term) {
    return sortMostRecentFirst(pool);
  }

  const scored: { item: LaborItem; rank: number }[] = [];

  for (const item of pool) {
    const normName = normalizeSearchText(item.name);
    const normCode = normalizeSearchText(item.code);
    const normCategory = normalizeSearchText(LABOR_CATEGORY_LABELS[item.category]);
    const normNotes = normalizeSearchText(item.notes);

    if (normName.startsWith(term)) {
      scored.push({ item, rank: 0 });
    } else if (normName.includes(term)) {
      scored.push({ item, rank: 1 });
    } else if (
      normCode.includes(term) ||
      normCategory.includes(term) ||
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

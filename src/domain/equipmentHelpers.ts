import { normalizeApuCategoryPrefix } from './apuCalculator';
import { roundCLP } from './currency';
import { compareDescDate, sortMostRecentFirst } from './sorting';
import type { EquipmentItem, EquipmentItemInput } from './types';

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function generateNextEquipmentCode(category: string, existingCodes: string[]): string {
  const prefix = normalizeApuCategoryPrefix(category);
  const pattern = new RegExp(`^EQP-${prefix}-(\\d+)$`, 'i');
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

  return `EQP-${prefix}-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function validateEquipmentInput(input: EquipmentItemInput): string | null {
  if (!input.name.trim()) {
    return 'El nombre del equipo o herramienta es obligatorio.';
  }
  if (!input.unit.trim()) {
    return 'La unidad de medida es obligatoria.';
  }
  if (!Number.isFinite(input.defaultYield) || input.defaultYield < 0) {
    return 'El rendimiento debe ser mayor o igual a 0.';
  }
  if (!Number.isFinite(input.unitPrice) || input.unitPrice < 0) {
    return 'El precio unitario debe ser mayor o igual a 0.';
  }
  return null;
}

export function normalizeEquipmentFields(input: EquipmentItemInput): EquipmentItemInput {
  return {
    name: input.name.trim(),
    unit: input.unit.trim() || 'Unid',
    defaultYield: Number.isFinite(input.defaultYield)
      ? Math.max(0, Number(input.defaultYield.toFixed(3)))
      : 0,
    unitPrice: roundCLP(Math.max(0, input.unitPrice)),
    category: input.category.trim() || 'General',
    supplier: input.supplier.trim(),
    notes: input.notes.trim(),
  };
}

export function searchEquipmentItems(items: EquipmentItem[], query: string): EquipmentItem[] {
  const term = normalizeSearchText(query);
  if (!term) {
    return sortMostRecentFirst(items);
  }

  const scored: { item: EquipmentItem; rank: number }[] = [];

  for (const item of items) {
    const normName = normalizeSearchText(item.name);
    const normCode = normalizeSearchText(item.code);
    const normCategory = normalizeSearchText(item.category);
    const normSupplier = normalizeSearchText(item.supplier);

    if (normName.startsWith(term)) {
      scored.push({ item, rank: 0 });
    } else if (normName.includes(term)) {
      scored.push({ item, rank: 1 });
    } else if (
      normCode.includes(term) ||
      normCategory.includes(term) ||
      normSupplier.includes(term)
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

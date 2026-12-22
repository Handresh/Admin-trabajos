import { normalizeApuCategoryPrefix } from './apuCalculator';
import { roundCLP } from './currency';
import { compareDescDate, sortMostRecentFirst } from './sorting';
import type { Material, MaterialInput } from './types';

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function generateNextMaterialCode(category: string, existingCodes: string[]): string {
  const prefix = normalizeApuCategoryPrefix(category);
  const pattern = new RegExp(`^MAT-${prefix}-(\\d+)$`, 'i');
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

  return `MAT-${prefix}-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function validateMaterialInput(input: MaterialInput): string | null {
  if (!input.name.trim()) {
    return 'El nombre del material es obligatorio.';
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

export function normalizeMaterialFields(input: MaterialInput): MaterialInput {
  return {
    name: input.name.trim(),
    unit: input.unit.trim() || 'Unid',
    defaultYield: Number.isFinite(input.defaultYield)
      ? Math.max(0, Number(input.defaultYield.toFixed(3)))
      : 1,
    unitPrice: roundCLP(Math.max(0, input.unitPrice)),
    category: input.category.trim() || 'General',
    supplier: input.supplier.trim(),
    notes: input.notes.trim(),
  };
}

export function searchMaterials(materials: Material[], query: string): Material[] {
  const term = normalizeSearchText(query);
  if (!term) {
    return sortMostRecentFirst(materials);
  }

  const scored: { material: Material; rank: number }[] = [];

  for (const material of materials) {
    const normName = normalizeSearchText(material.name);
    const normCode = normalizeSearchText(material.code);
    const normCategory = normalizeSearchText(material.category);
    const normSupplier = normalizeSearchText(material.supplier);

    if (normName.startsWith(term)) {
      scored.push({ material, rank: 0 });
    } else if (normName.includes(term)) {
      scored.push({ material, rank: 1 });
    } else if (
      normCode.includes(term) ||
      normCategory.includes(term) ||
      normSupplier.includes(term)
    ) {
      scored.push({ material, rank: 2 });
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const dateCmp = compareDescDate(a.material.createdAt, b.material.createdAt);
    if (dateCmp !== 0) return dateCmp;
    return a.material.name.localeCompare(b.material.name, 'es');
  });

  return scored.map((entry) => entry.material);
}

import { roundCLP } from './currency';
import { normalizeSearchText, scoreMultiTokenMatch } from './searchHelpers';
import type { Apu, ApuInput, ApuResource, ApuResourceCategory, ApuResourceInput } from './types';

export const APU_RESOURCE_CATEGORY_LABELS: Record<ApuResourceCategory, string> = {
  materiales: 'Materiales',
  mano_obra: 'Mano de obra',
  equipos: 'Equipos',
  otros: 'Otros',
};

export const APU_RESOURCE_CATEGORY_ORDER: ApuResourceCategory[] = [
  'materiales',
  'mano_obra',
  'equipos',
  'otros',
];

export const APU_COMMON_UNITS = [
  'Unid',
  'Tira',
  'Caja',
  'Rollo',
  'Plancha',
  'ml',
  'm²',
  'm³',
  'Kg',
  'Lt',
  'GL',
  'hr',
  'día',
] as const;

export const APU_COMMON_CATEGORIES = [
  'General',
  'Eléctrico',
  'Gasfitería',
  'Climatización',
  'Iluminación',
  'Obras civiles',
  'Pintura',
  'Terminaciones',
  'Elemento de Protección Personal (EPP)',
] as const;

export function normalizeApuCategoryPrefix(category: string): string {
  const normalized = category
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const acronymMatch = /\(([a-zA-Z0-9]{2,4})\)/.exec(normalized);
  if (acronymMatch) {
    return acronymMatch[1].toUpperCase().slice(0, 3);
  }

  const cleaned = normalized
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();

  if (!cleaned) return 'GEN';
  return cleaned.slice(0, 3);
}

export function generateNextApuCode(category: string, existingCodes: string[]): string {
  const prefix = normalizeApuCategoryPrefix(category);
  const pattern = new RegExp(`^APU-${prefix}-(\\d+)$`, 'i');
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

  return `APU-${prefix}-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function reorderItems<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function buildDuplicateApuName(sourceName: string, existingNames: string[]): string {
  const cleaned = sourceName.trim().replace(/\s*\(Copia(?:\s+\d+)?\)\s*$/i, '').trim();
  const baseName = cleaned || sourceName.trim() || 'APU';
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));

  const firstCandidate = `${baseName} (Copia)`;
  if (!taken.has(firstCandidate.toLowerCase())) {
    return firstCandidate;
  }

  let index = 2;
  while (taken.has(`${baseName} (Copia ${index})`.toLowerCase())) {
    index += 1;
  }
  return `${baseName} (Copia ${index})`;
}

export function buildDuplicatedApuInput(source: Apu, existingApus: Apu[]): ApuInput {
  return {
    code: generateNextApuCode(
      source.category,
      existingApus.map((a) => a.code),
    ),
    name: buildDuplicateApuName(
      source.name,
      existingApus.map((a) => a.name),
    ),
    unit: source.unit,
    category: source.category,
    description: source.description,
    resources: source.resources.map((r) => ({
      category: r.category,
      description: r.description,
      unit: r.unit,
      quantity: r.quantity,
      wastePercent: r.wastePercent ?? 0,
      unitPrice: r.unitPrice,
      materialId: r.materialId ?? null,
      laborItemId: r.laborItemId ?? null,
      equipmentItemId: r.equipmentItemId ?? null,
    })),
  };
}

export interface ApuTotalsResult {
  resourcesWithSubtotal: ApuResource[];
  materialsTotal: number;
  laborTotal: number;
  equipmentTotal: number;
  otherTotal: number;
  unitPrice: number;
}

/**
 * Calcula la cantidad de un recurso en un APU a partir de su rendimiento:
 * Cantidad = 1 / Rendimiento (redondeada a 3 decimales para compatibilidad con numeric(12,3)).
 * Si no tiene rendimiento o su rendimiento es <= 0, devuelve null para permitir edición manual.
 */
export function calculateApuQuantityFromYield(
  yieldValue: number | null | undefined,
): number | null {
  if (yieldValue === null || yieldValue === undefined || !Number.isFinite(yieldValue)) {
    return null;
  }
  if (yieldValue <= 0) {
    return null;
  }
  return Number((1 / yieldValue).toFixed(3));
}

/**
 * Valida una entrada decimal controlada permitiendo coma o punto y estados
 * intermedios mientras el usuario escribe (ej: "0", "0,", "0,0", "0,02").
 * Retorna null si el texto es inválido o excede maxDecimals.
 */
export function sanitizeDecimalInput(raw: string, maxDecimals = 3): string | null {
  const safeDecimals = Math.max(0, Math.floor(maxDecimals));
  const pattern =
    safeDecimals > 0 ? new RegExp(`^\\d*([.,]\\d{0,${safeDecimals}})?$`) : /^\d*$/;
  if (!pattern.test(raw)) return null;
  return raw;
}

/**
 * Convierte un texto decimal (con coma o punto) a número >= 0 redondeado a maxDecimals.
 */
export function parseDecimalInput(raw: string, maxDecimals = 3): number {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '.' || trimmed === ',') return 0;
  const normalized = trimmed.replace(',', '.');
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  const safeDecimals = Math.max(0, Math.floor(maxDecimals));
  return Number(parsed.toFixed(safeDecimals));
}

export function calculateApuTotals(resources: ApuResourceInput[]): ApuTotalsResult {
  const resourcesWithSubtotal: ApuResource[] = resources.map((res, index) => {
    const quantity = Number.isFinite(res.quantity)
      ? Number(Math.max(0, res.quantity).toFixed(3))
      : 0;
    const wastePercent =
      res.wastePercent !== undefined && Number.isFinite(res.wastePercent)
        ? Math.max(0, Number(res.wastePercent.toFixed(2)))
        : 0;
    const unitPrice = roundCLP(Math.max(0, res.unitPrice));
    const subtotal = roundCLP(quantity * unitPrice * (1 + wastePercent / 100));

    return {
      id: res.id || `res-${index + 1}`,
      category: res.category,
      description: res.description.trim(),
      unit: res.unit.trim() || 'Unid',
      quantity,
      wastePercent,
      unitPrice,
      subtotal,
      materialId: res.materialId ?? null,
      laborItemId: res.laborItemId ?? null,
      equipmentItemId: res.equipmentItemId ?? null,
    };
  });

  let materialsTotal = 0;
  let laborTotal = 0;
  let equipmentTotal = 0;
  let otherTotal = 0;

  for (const res of resourcesWithSubtotal) {
    switch (res.category) {
      case 'materiales':
        materialsTotal += res.subtotal;
        break;
      case 'mano_obra':
        laborTotal += res.subtotal;
        break;
      case 'equipos':
        equipmentTotal += res.subtotal;
        break;
      case 'otros':
        otherTotal += res.subtotal;
        break;
    }
  }

  const unitPrice = materialsTotal + laborTotal + equipmentTotal + otherTotal;

  return {
    resourcesWithSubtotal,
    materialsTotal,
    laborTotal,
    equipmentTotal,
    otherTotal,
    unitPrice,
  };
}

export function validateApuInput(input: ApuInput): string | null {
  if (!input.name.trim()) {
    return 'El nombre del APU es obligatorio.';
  }
  if (!input.unit.trim()) {
    return 'La unidad del APU es obligatoria.';
  }
  const validResources = input.resources.filter((r) => r.description.trim().length > 0);
  if (validResources.length === 0) {
    return 'Agrega al menos un recurso al desglose del APU.';
  }
  return null;
}

export function sortApusByCodeDesc(apus: Apu[]): Apu[] {
  return [...apus].sort((a, b) => {
    const codeCmp = b.code.localeCompare(a.code, 'es', {
      numeric: true,
      sensitivity: 'base',
    });
    if (codeCmp !== 0) return codeCmp;
    return a.name.localeCompare(b.name, 'es');
  });
}

export function searchApus(apus: Apu[], query: string): Apu[] {
  const term = normalizeSearchText(query);
  if (!term) {
    return sortApusByCodeDesc(apus);
  }

  const scored: { apu: Apu; rank: number }[] = [];

  for (const apu of apus) {
    const rank = scoreMultiTokenMatch(query, apu.name, [
      apu.code,
      apu.category,
      apu.description,
      apu.unit,
    ]);
    if (rank !== null) {
      scored.push({ apu, rank });
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const codeCmp = b.apu.code.localeCompare(a.apu.code, 'es', {
      numeric: true,
      sensitivity: 'base',
    });
    if (codeCmp !== 0) return codeCmp;
    return a.apu.name.localeCompare(b.apu.name, 'es');
  });

  return scored.map((entry) => entry.apu);
}

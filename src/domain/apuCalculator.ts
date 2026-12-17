import { roundCLP } from './currency';
import type { ApuInput, ApuResource, ApuResourceCategory, ApuResourceInput } from './types';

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

export const APU_COMMON_UNITS = ['UN', 'm²', 'm³', 'ml', 'gl', 'hr', 'día', 'kg'] as const;

export interface ApuTotalsResult {
  resourcesWithSubtotal: ApuResource[];
  materialsTotal: number;
  laborTotal: number;
  equipmentTotal: number;
  otherTotal: number;
  unitPrice: number;
}

export function calculateApuTotals(resources: ApuResourceInput[]): ApuTotalsResult {
  const resourcesWithSubtotal: ApuResource[] = resources.map((res, index) => {
    const quantity = Number.isFinite(res.quantity) ? Math.max(0, res.quantity) : 0;
    const unitPrice = roundCLP(Math.max(0, res.unitPrice));
    const subtotal = roundCLP(quantity * unitPrice);

    return {
      id: res.id || `res-${index + 1}`,
      category: res.category,
      description: res.description.trim(),
      unit: res.unit.trim() || 'UN',
      quantity,
      unitPrice,
      subtotal,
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

import { roundCLP } from './currency';
import {
  getQuoteVersions,
  parseQuoteNumber,
} from './quoteVersioning';
import { normalizeSearchText } from './searchHelpers';
import { compareDescDate } from './sorting';
import type {
  Apu,
  EquipmentItem,
  Material,
  Project,
  Quote,
} from './types';

export type ProjectSupplyCategory = 'materiales' | 'equipos';

export interface ProjectSupplyItem {
  key: string;
  category: ProjectSupplyCategory;
  name: string;
  unit: string;
  catalogCode: string;
  catalogCategory: string;
  supplier: string;
  rawQuantity: number;
  baseQuantity: number;
  quantityToBuy: number;
  wasRoundedUp: boolean;
  hasWaste: boolean;
  unitPrice: number;
  estimatedTotal: number;
  apuCodes: string[];
  apuNames: string[];
  materialId: string | null;
  equipmentItemId: string | null;
}

export interface ProjectSuppliesResult {
  quote: Quote | null;
  items: ProjectSupplyItem[];
  totalEstimatedCost: number;
  materialsCount: number;
  equipmentCount: number;
  totalUnitsToBuy: number;
  matchedApuItems: number;
  unlinkedQuoteItemsCount: number;
}

interface SupplyAccumulator {
  key: string;
  category: ProjectSupplyCategory;
  name: string;
  unit: string;
  catalogCode: string;
  catalogCategory: string;
  supplier: string;
  rawQuantity: number;
  baseQuantity: number;
  hasWaste: boolean;
  unitPrice: number;
  apuCodes: Set<string>;
  apuNames: Set<string>;
  materialId: string | null;
  equipmentItemId: string | null;
}

/**
 * Redondea siempre hacia el entero superior, limpiando primero ruido
 * binario de punto flotante (p. ej. 10 * 1.1 = 11.000000000000002 -> 11).
 */
export function ceilSupplyQuantity(rawQty: number): number {
  if (!Number.isFinite(rawQty) || rawQty <= 0) return 0;
  const cleaned = Number(rawQty.toFixed(6));
  return Math.ceil(cleaned);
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

/**
 * Obtiene la última cotización aprobada vinculada a un proyecto,
 * considerando tanto project.quoteId como quote.convertedProjectId
 * y todas las versiones pertenecientes a la misma familia.
 */
export function findLatestApprovedProjectQuote(
  project: Project,
  quotes: Quote[],
): Quote | null {
  const candidates = new Map<string, Quote>();

  const addFamily = (source: Quote) => {
    candidates.set(source.id, source);
    for (const version of getQuoteVersions(source, quotes)) {
      candidates.set(version.id, version);
    }
  };

  if (project.quoteId) {
    const direct = quotes.find((q) => q.id === project.quoteId);
    if (direct) addFamily(direct);
  }

  for (const quote of quotes) {
    if (quote.convertedProjectId === project.id) {
      addFamily(quote);
    }
  }

  const approved = Array.from(candidates.values()).filter(
    (q) => q.status === 'aprobado',
  );

  if (approved.length === 0) return null;

  approved.sort((a, b) => {
    const va = a.versionNumber || parseQuoteNumber(a.quoteNumber).version;
    const vb = b.versionNumber || parseQuoteNumber(b.quoteNumber).version;
    if (va !== vb) return vb - va;
    const updatedCmp = compareDescDate(a.updatedAt, b.updatedAt);
    if (updatedCmp !== 0) return updatedCmp;
    return compareDescDate(a.createdAt, b.createdAt);
  });

  return approved[0];
}

export function calculateProjectSupplies(params: {
  project: Project;
  quotes: Quote[];
  apus: Apu[];
  materials?: Material[];
  equipmentItems?: EquipmentItem[];
}): ProjectSuppliesResult {
  const {
    project,
    quotes,
    apus,
    materials = [],
    equipmentItems = [],
  } = params;

  const approvedQuote = findLatestApprovedProjectQuote(project, quotes);
  if (!approvedQuote) {
    return {
      quote: null,
      items: [],
      totalEstimatedCost: 0,
      materialsCount: 0,
      equipmentCount: 0,
      totalUnitsToBuy: 0,
      matchedApuItems: 0,
      unlinkedQuoteItemsCount: 0,
    };
  }

  const apuById = new Map(apus.map((a) => [a.id, a]));
  const apuByCode = new Map(apus.map((a) => [a.code.trim().toLowerCase(), a]));
  const materialById = new Map(materials.map((m) => [m.id, m]));
  const equipmentById = new Map(equipmentItems.map((e) => [e.id, e]));

  const accumulators = new Map<string, SupplyAccumulator>();
  let matchedApuItems = 0;
  let unlinkedQuoteItemsCount = 0;

  for (const item of approvedQuote.items) {
    const itemQty = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0;
    if (itemQty <= 0) continue;

    const apu = findMatchingApu(item.apuId, item.apuCode, apuById, apuByCode);
    if (!apu) {
      unlinkedQuoteItemsCount += 1;
      continue;
    }

    matchedApuItems += 1;

    for (const res of apu.resources ?? []) {
      if (res.category !== 'materiales' && res.category !== 'equipos') {
        continue;
      }

      const resQty = Number.isFinite(res.quantity) ? Math.max(0, res.quantity) : 0;
      if (resQty <= 0) continue;

      const waste =
        res.wastePercent !== undefined && Number.isFinite(res.wastePercent)
          ? Math.max(0, res.wastePercent)
          : 0;

      const baseContribution = itemQty * resQty;
      const exactContribution = baseContribution * (1 + waste / 100);

      const linkedMaterial =
        res.category === 'materiales' && res.materialId
          ? materialById.get(res.materialId)
          : undefined;
      const linkedEquipment =
        res.category === 'equipos' && res.equipmentItemId
          ? equipmentById.get(res.equipmentItemId)
          : undefined;

      const key =
        res.category === 'materiales' && res.materialId
          ? `mat:${res.materialId}`
          : res.category === 'equipos' && res.equipmentItemId
            ? `eqp:${res.equipmentItemId}`
            : `${res.category}|${normalizeSearchText(res.description)}|${normalizeSearchText(res.unit || 'Unid')}`;

      const resolvedUnitPrice =
        res.unitPrice > 0
          ? roundCLP(res.unitPrice)
          : roundCLP(
              Math.max(0, linkedMaterial?.unitPrice ?? linkedEquipment?.unitPrice ?? 0),
            );

      const existing = accumulators.get(key);
      if (existing) {
        existing.rawQuantity += exactContribution;
        existing.baseQuantity += baseContribution;
        existing.hasWaste = existing.hasWaste || waste > 0;
        if (existing.unitPrice === 0 && resolvedUnitPrice > 0) {
          existing.unitPrice = resolvedUnitPrice;
        }
        if (apu.code) existing.apuCodes.add(apu.code);
        if (apu.name) existing.apuNames.add(apu.name);
        continue;
      }

      accumulators.set(key, {
        key,
        category: res.category,
        name:
          res.description.trim() ||
          linkedMaterial?.name ||
          linkedEquipment?.name ||
          'Insumo sin nombre',
        unit:
          res.unit.trim() ||
          linkedMaterial?.unit ||
          linkedEquipment?.unit ||
          'Unid',
        catalogCode: linkedMaterial?.code ?? linkedEquipment?.code ?? '',
        catalogCategory: linkedMaterial?.category ?? linkedEquipment?.category ?? '',
        supplier: linkedMaterial?.supplier ?? linkedEquipment?.supplier ?? '',
        rawQuantity: exactContribution,
        baseQuantity: baseContribution,
        hasWaste: waste > 0,
        unitPrice: resolvedUnitPrice,
        apuCodes: new Set(apu.code ? [apu.code] : []),
        apuNames: new Set(apu.name ? [apu.name] : []),
        materialId: res.category === 'materiales' ? res.materialId ?? null : null,
        equipmentItemId: res.category === 'equipos' ? res.equipmentItemId ?? null : null,
      });
    }
  }

  const items: ProjectSupplyItem[] = Array.from(accumulators.values()).map((acc) => {
    const cleanedExact = Number(acc.rawQuantity.toFixed(6));
    const quantityToBuy = ceilSupplyQuantity(acc.rawQuantity);
    return {
      key: acc.key,
      category: acc.category,
      name: acc.name,
      unit: acc.unit,
      catalogCode: acc.catalogCode,
      catalogCategory: acc.catalogCategory,
      supplier: acc.supplier,
      rawQuantity: Number(acc.rawQuantity.toFixed(4)),
      baseQuantity: Number(acc.baseQuantity.toFixed(4)),
      quantityToBuy,
      wasRoundedUp: quantityToBuy > cleanedExact,
      hasWaste: acc.hasWaste,
      unitPrice: acc.unitPrice,
      estimatedTotal: roundCLP(quantityToBuy * acc.unitPrice),
      apuCodes: Array.from(acc.apuCodes).sort(),
      apuNames: Array.from(acc.apuNames),
      materialId: acc.materialId,
      equipmentItemId: acc.equipmentItemId,
    };
  });

  items.sort((a, b) => {
    if (a.category !== b.category) {
      return a.category === 'materiales' ? -1 : 1;
    }
    return a.name.localeCompare(b.name, 'es');
  });

  const materialsCount = items.filter((i) => i.category === 'materiales').length;
  const equipmentCount = items.filter((i) => i.category === 'equipos').length;
  const totalUnitsToBuy = items.reduce((acc, i) => acc + i.quantityToBuy, 0);
  const totalEstimatedCost = items.reduce((acc, i) => acc + i.estimatedTotal, 0);

  return {
    quote: approvedQuote,
    items,
    totalEstimatedCost,
    materialsCount,
    equipmentCount,
    totalUnitsToBuy,
    matchedApuItems,
    unlinkedQuoteItemsCount,
  };
}

export function formatProjectSuppliesPlainText(
  project: Project,
  result: ProjectSuppliesResult,
): string {
  const lines: string[] = [
    `Lista de insumos — ${project.projectNumber}: ${project.title}`,
  ];
  if (result.quote) {
    lines.push(`Cotización aprobada: ${result.quote.quoteNumber}`);
  }
  lines.push('');

  for (const item of result.items) {
    const supplierSuffix = item.supplier ? ` (${item.supplier})` : '';
    lines.push(`- ${item.quantityToBuy} ${item.unit} · ${item.name}${supplierSuffix}`);
  }

  return lines.join('\n');
}

import {
  calculateApuTotals,
  generateNextApuCode,
  normalizeApuCategoryPrefix,
  parseDecimalInput,
} from './apuCalculator';
import { parseCLPInput, roundCLP } from './currency';
import {
  generateNextEquipmentCode,
  normalizeEquipmentFields,
  validateEquipmentInput,
} from './equipmentHelpers';
import {
  generateNextLaborCode,
  getLaborCodePrefix,
  normalizeLaborFields,
  validateLaborInput,
} from './laborHelpers';
import {
  generateNextMaterialCode,
  normalizeMaterialFields,
  validateMaterialInput,
} from './materialHelpers';
import { normalizeSearchText } from './searchHelpers';
import type {
  Apu,
  ApuResourceCategory,
  ApuResourceInput,
  EquipmentItem,
  EquipmentItemInput,
  LaborCategory,
  LaborItem,
  LaborItemInput,
  Material,
  MaterialInput,
} from './types';

export type CatalogExcelKind = 'materials' | 'equipment' | 'labor' | 'apus';

export interface CatalogExcelRowError {
  rowNumber: number;
  message: string;
}

export interface MaterialImportRow {
  rowNumber: number;
  code: string;
  input: MaterialInput;
}

export interface EquipmentImportRow {
  rowNumber: number;
  code: string;
  input: EquipmentItemInput;
}

export interface LaborImportRow {
  rowNumber: number;
  code: string;
  input: LaborItemInput;
}

export interface CatalogImportPlanItem<T> {
  rowNumber: number;
  action: 'update' | 'create';
  entity: T;
  previousCode?: string;
}

export interface CatalogImportPlan<T> {
  items: CatalogImportPlanItem<T>[];
  toUpdateCount: number;
  toCreateCount: number;
  errors: CatalogExcelRowError[];
  skippedEmptyRows: number;
}

export interface ParsedCatalogRows<TRow> {
  rows: TRow[];
  errors: CatalogExcelRowError[];
  skippedEmptyRows: number;
}

type ColumnKey =
  | 'code'
  | 'name'
  | 'category'
  | 'unit'
  | 'defaultYield'
  | 'unitPrice'
  | 'supplier'
  | 'notes';

const COLUMN_ALIASES: Record<ColumnKey, string[]> = {
  code: ['codigo', 'code', 'cod', 'sku'],
  name: [
    'nombre',
    'descripcion',
    'material',
    'equipo',
    'herramienta',
    'especialidad',
    'servicio',
    'insumo',
    'item',
  ],
  category: ['categoria', 'tipo', 'rubro'],
  unit: ['unidad', 'unid', 'unidad de medida', 'ud'],
  defaultYield: ['rendimiento', 'rend', 'rend.'],
  unitPrice: [
    'precio unitario (clp)',
    'precio unitario',
    'precio clp',
    'precio',
    'valor unitario',
    'valor',
    'tarifa',
  ],
  supplier: ['proveedor', 'tienda', 'marca'],
  notes: ['notas', 'observaciones', 'detalle', 'comentarios'],
};

function cellToTrimmedString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return String(value).trim();
}

function isRowEmpty(row: unknown[] | undefined): boolean {
  if (!row || row.length === 0) return true;
  return row.every((cell) => cellToTrimmedString(cell) === '');
}

function matchColumnKey(headerCell: unknown): ColumnKey | null {
  const norm = normalizeSearchText(cellToTrimmedString(headerCell));
  if (!norm) return null;

  for (const key of Object.keys(COLUMN_ALIASES) as ColumnKey[]) {
    if (COLUMN_ALIASES[key].includes(norm)) {
      return key;
    }
  }
  return null;
}

function detectHeaderRow(
  rows: unknown[][],
): { headerIndex: number; columns: Partial<Record<ColumnKey, number>> } | null {
  let scannedNonEmpty = 0;

  for (let i = 0; i < rows.length && scannedNonEmpty < 5; i += 1) {
    const row = rows[i];
    if (isRowEmpty(row)) continue;
    scannedNonEmpty += 1;

    const columns: Partial<Record<ColumnKey, number>> = {};
    for (let c = 0; c < row.length; c += 1) {
      const matched = matchColumnKey(row[c]);
      if (matched && columns[matched] === undefined) {
        columns[matched] = c;
      }
    }

    if (columns.name !== undefined) {
      return { headerIndex: i, columns };
    }
  }

  return null;
}

function parseExcelPrice(raw: unknown): { value: number; error?: string } {
  if (raw === null || raw === undefined || cellToTrimmedString(raw) === '') {
    return { value: 0 };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      return { value: 0, error: 'El precio unitario debe ser un número mayor o igual a 0.' };
    }
    return { value: roundCLP(raw) };
  }
  const text = cellToTrimmedString(raw);
  if (/^-/.test(text.replace(/[$CLP\s]/gi, ''))) {
    return { value: 0, error: `Precio inválido "${text}". Debe ser mayor o igual a 0.` };
  }
  const digitsCheck = text.replace(/[$CLP.\s,]/gi, '');
  if (!digitsCheck || !/^\d+$/.test(digitsCheck)) {
    return { value: 0, error: `Precio inválido "${text}". Usa solo números.` };
  }
  const parsed = parseCLPInput(text);
  return { value: parsed ?? 0 };
}

function parseExcelYield(raw: unknown, fallback = 0): { value: number; error?: string } {
  if (raw === null || raw === undefined || cellToTrimmedString(raw) === '') {
    return { value: fallback };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      return { value: fallback, error: 'El rendimiento debe ser un número mayor o igual a 0.' };
    }
    return { value: Number(raw.toFixed(3)) };
  }
  const text = cellToTrimmedString(raw).replace(/\s+/g, '');
  if (!/^\d+([.,]\d+)?$/.test(text)) {
    return { value: fallback, error: `Rendimiento inválido "${text}". Usa un número ≥ 0.` };
  }
  return { value: parseDecimalInput(text, 3) };
}

function parseExcelLaborCategory(raw: unknown): { value: LaborCategory; error?: string } {
  const norm = normalizeSearchText(cellToTrimmedString(raw));
  if (!norm || norm === 'mano de obra' || norm === 'mano_obra' || norm === 'mo') {
    return { value: 'mano_obra' };
  }
  if (norm === 'servicios' || norm === 'servicio' || norm === 'ser') {
    return { value: 'servicios' };
  }
  return {
    value: 'mano_obra',
    error: `Tipo inválido "${cellToTrimmedString(raw)}". Usa "Mano de Obra" o "Servicios".`,
  };
}

function getCell(
  row: unknown[],
  columns: Partial<Record<ColumnKey, number>>,
  key: ColumnKey,
): unknown {
  const idx = columns[key];
  if (idx === undefined) return undefined;
  return row[idx];
}

export function parseMaterialsExcelRows(
  rawRows: unknown[][],
): ParsedCatalogRows<MaterialImportRow> {
  const header = detectHeaderRow(rawRows);
  if (!header) {
    return {
      rows: [],
      errors: [
        {
          rowNumber: 1,
          message:
            'No se encontró una fila de encabezados válida. Debe incluir al menos la columna "Nombre".',
        },
      ],
      skippedEmptyRows: 0,
    };
  }

  const rows: MaterialImportRow[] = [];
  const errors: CatalogExcelRowError[] = [];
  let skippedEmptyRows = 0;

  for (let i = header.headerIndex + 1; i < rawRows.length; i += 1) {
    const rawRow = rawRows[i];
    if (isRowEmpty(rawRow)) {
      skippedEmptyRows += 1;
      continue;
    }
    const rowNumber = i + 1;
    const code = cellToTrimmedString(getCell(rawRow, header.columns, 'code')).toUpperCase();
    const name = cellToTrimmedString(getCell(rawRow, header.columns, 'name'));
    const category = cellToTrimmedString(getCell(rawRow, header.columns, 'category')) || 'General';
    const unit = cellToTrimmedString(getCell(rawRow, header.columns, 'unit')) || 'Unid';
    const supplier = cellToTrimmedString(getCell(rawRow, header.columns, 'supplier'));
    const notes = cellToTrimmedString(getCell(rawRow, header.columns, 'notes'));

    const priceResult = parseExcelPrice(getCell(rawRow, header.columns, 'unitPrice'));
    if (priceResult.error) {
      errors.push({ rowNumber, message: priceResult.error });
      continue;
    }

    const yieldResult = parseExcelYield(getCell(rawRow, header.columns, 'defaultYield'), 0);
    if (yieldResult.error) {
      errors.push({ rowNumber, message: yieldResult.error });
      continue;
    }

    const input: MaterialInput = {
      name,
      unit,
      defaultYield: yieldResult.value,
      unitPrice: priceResult.value,
      category,
      supplier,
      notes,
    };

    const validationError = validateMaterialInput(input);
    if (validationError) {
      errors.push({ rowNumber, message: validationError });
      continue;
    }

    rows.push({
      rowNumber,
      code,
      input: normalizeMaterialFields(input),
    });
  }

  return { rows, errors, skippedEmptyRows };
}

export function parseEquipmentExcelRows(
  rawRows: unknown[][],
): ParsedCatalogRows<EquipmentImportRow> {
  const header = detectHeaderRow(rawRows);
  if (!header) {
    return {
      rows: [],
      errors: [
        {
          rowNumber: 1,
          message:
            'No se encontró una fila de encabezados válida. Debe incluir al menos la columna "Nombre".',
        },
      ],
      skippedEmptyRows: 0,
    };
  }

  const rows: EquipmentImportRow[] = [];
  const errors: CatalogExcelRowError[] = [];
  let skippedEmptyRows = 0;

  for (let i = header.headerIndex + 1; i < rawRows.length; i += 1) {
    const rawRow = rawRows[i];
    if (isRowEmpty(rawRow)) {
      skippedEmptyRows += 1;
      continue;
    }
    const rowNumber = i + 1;
    const code = cellToTrimmedString(getCell(rawRow, header.columns, 'code')).toUpperCase();
    const name = cellToTrimmedString(getCell(rawRow, header.columns, 'name'));
    const category = cellToTrimmedString(getCell(rawRow, header.columns, 'category')) || 'General';
    const unit = cellToTrimmedString(getCell(rawRow, header.columns, 'unit')) || 'Unid';
    const supplier = cellToTrimmedString(getCell(rawRow, header.columns, 'supplier'));
    const notes = cellToTrimmedString(getCell(rawRow, header.columns, 'notes'));

    const priceResult = parseExcelPrice(getCell(rawRow, header.columns, 'unitPrice'));
    if (priceResult.error) {
      errors.push({ rowNumber, message: priceResult.error });
      continue;
    }

    const yieldResult = parseExcelYield(getCell(rawRow, header.columns, 'defaultYield'), 0);
    if (yieldResult.error) {
      errors.push({ rowNumber, message: yieldResult.error });
      continue;
    }

    const input: EquipmentItemInput = {
      name,
      unit,
      defaultYield: yieldResult.value,
      unitPrice: priceResult.value,
      category,
      supplier,
      notes,
    };

    const validationError = validateEquipmentInput(input);
    if (validationError) {
      errors.push({ rowNumber, message: validationError });
      continue;
    }

    rows.push({
      rowNumber,
      code,
      input: normalizeEquipmentFields(input),
    });
  }

  return { rows, errors, skippedEmptyRows };
}

export function parseLaborExcelRows(
  rawRows: unknown[][],
): ParsedCatalogRows<LaborImportRow> {
  const header = detectHeaderRow(rawRows);
  if (!header) {
    return {
      rows: [],
      errors: [
        {
          rowNumber: 1,
          message:
            'No se encontró una fila de encabezados válida. Debe incluir al menos la columna "Nombre".',
        },
      ],
      skippedEmptyRows: 0,
    };
  }

  const rows: LaborImportRow[] = [];
  const errors: CatalogExcelRowError[] = [];
  let skippedEmptyRows = 0;

  for (let i = header.headerIndex + 1; i < rawRows.length; i += 1) {
    const rawRow = rawRows[i];
    if (isRowEmpty(rawRow)) {
      skippedEmptyRows += 1;
      continue;
    }
    const rowNumber = i + 1;
    const code = cellToTrimmedString(getCell(rawRow, header.columns, 'code')).toUpperCase();
    const name = cellToTrimmedString(getCell(rawRow, header.columns, 'name'));
    const unit = cellToTrimmedString(getCell(rawRow, header.columns, 'unit')) || 'hr';
    const notes = cellToTrimmedString(getCell(rawRow, header.columns, 'notes'));

    const categoryResult = parseExcelLaborCategory(getCell(rawRow, header.columns, 'category'));
    if (categoryResult.error) {
      errors.push({ rowNumber, message: categoryResult.error });
      continue;
    }

    const priceResult = parseExcelPrice(getCell(rawRow, header.columns, 'unitPrice'));
    if (priceResult.error) {
      errors.push({ rowNumber, message: priceResult.error });
      continue;
    }

    const yieldResult = parseExcelYield(getCell(rawRow, header.columns, 'defaultYield'), 1);
    if (yieldResult.error) {
      errors.push({ rowNumber, message: yieldResult.error });
      continue;
    }

    const input: LaborItemInput = {
      name,
      unit,
      category: categoryResult.value,
      defaultYield: yieldResult.value,
      unitPrice: priceResult.value,
      notes,
    };

    const validationError = validateLaborInput(input);
    if (validationError) {
      errors.push({ rowNumber, message: validationError });
      continue;
    }

    rows.push({
      rowNumber,
      code,
      input: normalizeLaborFields(input),
    });
  }

  return { rows, errors, skippedEmptyRows };
}

export function planMaterialsImport(
  parsedRows: MaterialImportRow[],
  existingMaterials: Material[],
  userId: string,
  nowIsoStr: string,
  createIdFn: () => string,
): CatalogImportPlan<Material> {
  const existingByCode = new Map(
    existingMaterials.map((m) => [m.code.trim().toUpperCase(), m]),
  );
  const existingByName = new Map<string, Material>();
  for (const m of existingMaterials) {
    const norm = normalizeSearchText(m.name);
    if (norm && !existingByName.has(norm)) {
      existingByName.set(norm, m);
    }
  }

  const usedCodes = new Set(existingMaterials.map((m) => m.code.trim().toUpperCase()));
  const plannedById = new Map<string, CatalogImportPlanItem<Material>>();
  const pendingCreateIdByName = new Map<string, string>();
  const claimedExistingIds = new Set<string>();

  for (const row of parsedRows) {
    const clean = normalizeMaterialFields(row.input);
    const normCode = row.code.trim().toUpperCase();
    const normName = normalizeSearchText(clean.name);

    let matchedExisting: Material | undefined;
    if (normCode) {
      matchedExisting = existingByCode.get(normCode);
    }
    if (!matchedExisting && normName) {
      const byName = existingByName.get(normName);
      if (byName && (!claimedExistingIds.has(byName.id) || plannedById.has(byName.id))) {
        matchedExisting = byName;
      }
    }

    if (matchedExisting) {
      const currentPlanned = plannedById.get(matchedExisting.id)?.entity ?? matchedExisting;
      const nextPrefix = normalizeApuCategoryPrefix(clean.category);
      const keepsSamePrefix = currentPlanned.code
        .toUpperCase()
        .startsWith(`MAT-${nextPrefix}-`);
      const nextCode = keepsSamePrefix
        ? currentPlanned.code
        : generateNextMaterialCode(clean.category, Array.from(usedCodes));
      usedCodes.add(nextCode.toUpperCase());
      claimedExistingIds.add(matchedExisting.id);

      plannedById.set(matchedExisting.id, {
        rowNumber: row.rowNumber,
        action: 'update',
        previousCode: matchedExisting.code,
        entity: {
          ...matchedExisting,
          code: nextCode,
          name: clean.name,
          unit: clean.unit,
          defaultYield: clean.defaultYield,
          unitPrice: clean.unitPrice,
          category: clean.category,
          supplier: clean.supplier,
          notes: clean.notes,
          updatedAt: nowIsoStr,
        },
      });
      continue;
    }

    const pendingId = !normCode ? pendingCreateIdByName.get(normName) : undefined;
    if (pendingId && plannedById.has(pendingId)) {
      const prev = plannedById.get(pendingId)!.entity;
      const nextPrefix = normalizeApuCategoryPrefix(clean.category);
      const keepsSamePrefix = prev.code.toUpperCase().startsWith(`MAT-${nextPrefix}-`);
      const nextCode = keepsSamePrefix
        ? prev.code
        : generateNextMaterialCode(clean.category, Array.from(usedCodes));
      usedCodes.add(nextCode.toUpperCase());
      plannedById.set(pendingId, {
        rowNumber: row.rowNumber,
        action: 'create',
        entity: {
          ...prev,
          code: nextCode,
          name: clean.name,
          unit: clean.unit,
          defaultYield: clean.defaultYield,
          unitPrice: clean.unitPrice,
          category: clean.category,
          supplier: clean.supplier,
          notes: clean.notes,
          updatedAt: nowIsoStr,
        },
      });
      continue;
    }

    const assignedCode =
      normCode && !usedCodes.has(normCode)
        ? normCode
        : generateNextMaterialCode(clean.category, Array.from(usedCodes));
    usedCodes.add(assignedCode.toUpperCase());

    const id = createIdFn();
    if (normName && !normCode) {
      pendingCreateIdByName.set(normName, id);
    }
    plannedById.set(id, {
      rowNumber: row.rowNumber,
      action: 'create',
      entity: {
        id,
        code: assignedCode,
        name: clean.name,
        unit: clean.unit,
        defaultYield: clean.defaultYield,
        unitPrice: clean.unitPrice,
        category: clean.category,
        supplier: clean.supplier,
        notes: clean.notes,
        createdBy: userId,
        createdAt: nowIsoStr,
        updatedAt: nowIsoStr,
      },
    });
  }

  const items = Array.from(plannedById.values());
  const toUpdateCount = items.filter((item) => item.action === 'update').length;
  const toCreateCount = items.filter((item) => item.action === 'create').length;

  return {
    items,
    toUpdateCount,
    toCreateCount,
    errors: [],
    skippedEmptyRows: 0,
  };
}

export function planEquipmentImport(
  parsedRows: EquipmentImportRow[],
  existingItems: EquipmentItem[],
  userId: string,
  nowIsoStr: string,
  createIdFn: () => string,
): CatalogImportPlan<EquipmentItem> {
  const existingByCode = new Map(
    existingItems.map((m) => [m.code.trim().toUpperCase(), m]),
  );
  const existingByName = new Map<string, EquipmentItem>();
  for (const m of existingItems) {
    const norm = normalizeSearchText(m.name);
    if (norm && !existingByName.has(norm)) {
      existingByName.set(norm, m);
    }
  }

  const usedCodes = new Set(existingItems.map((m) => m.code.trim().toUpperCase()));
  const plannedById = new Map<string, CatalogImportPlanItem<EquipmentItem>>();
  const pendingCreateIdByName = new Map<string, string>();
  const claimedExistingIds = new Set<string>();

  for (const row of parsedRows) {
    const clean = normalizeEquipmentFields(row.input);
    const normCode = row.code.trim().toUpperCase();
    const normName = normalizeSearchText(clean.name);

    let matchedExisting: EquipmentItem | undefined;
    if (normCode) {
      matchedExisting = existingByCode.get(normCode);
    }
    if (!matchedExisting && normName) {
      const byName = existingByName.get(normName);
      if (byName && (!claimedExistingIds.has(byName.id) || plannedById.has(byName.id))) {
        matchedExisting = byName;
      }
    }

    if (matchedExisting) {
      const currentPlanned = plannedById.get(matchedExisting.id)?.entity ?? matchedExisting;
      const nextPrefix = normalizeApuCategoryPrefix(clean.category);
      const keepsSamePrefix = currentPlanned.code
        .toUpperCase()
        .startsWith(`EQP-${nextPrefix}-`);
      const nextCode = keepsSamePrefix
        ? currentPlanned.code
        : generateNextEquipmentCode(clean.category, Array.from(usedCodes));
      usedCodes.add(nextCode.toUpperCase());
      claimedExistingIds.add(matchedExisting.id);

      plannedById.set(matchedExisting.id, {
        rowNumber: row.rowNumber,
        action: 'update',
        previousCode: matchedExisting.code,
        entity: {
          ...matchedExisting,
          code: nextCode,
          name: clean.name,
          unit: clean.unit,
          defaultYield: clean.defaultYield,
          unitPrice: clean.unitPrice,
          category: clean.category,
          supplier: clean.supplier,
          notes: clean.notes,
          updatedAt: nowIsoStr,
        },
      });
      continue;
    }

    const pendingId = !normCode ? pendingCreateIdByName.get(normName) : undefined;
    if (pendingId && plannedById.has(pendingId)) {
      const prev = plannedById.get(pendingId)!.entity;
      const nextPrefix = normalizeApuCategoryPrefix(clean.category);
      const keepsSamePrefix = prev.code.toUpperCase().startsWith(`EQP-${nextPrefix}-`);
      const nextCode = keepsSamePrefix
        ? prev.code
        : generateNextEquipmentCode(clean.category, Array.from(usedCodes));
      usedCodes.add(nextCode.toUpperCase());
      plannedById.set(pendingId, {
        rowNumber: row.rowNumber,
        action: 'create',
        entity: {
          ...prev,
          code: nextCode,
          name: clean.name,
          unit: clean.unit,
          defaultYield: clean.defaultYield,
          unitPrice: clean.unitPrice,
          category: clean.category,
          supplier: clean.supplier,
          notes: clean.notes,
          updatedAt: nowIsoStr,
        },
      });
      continue;
    }

    const assignedCode =
      normCode && !usedCodes.has(normCode)
        ? normCode
        : generateNextEquipmentCode(clean.category, Array.from(usedCodes));
    usedCodes.add(assignedCode.toUpperCase());

    const id = createIdFn();
    if (normName && !normCode) {
      pendingCreateIdByName.set(normName, id);
    }
    plannedById.set(id, {
      rowNumber: row.rowNumber,
      action: 'create',
      entity: {
        id,
        code: assignedCode,
        name: clean.name,
        unit: clean.unit,
        defaultYield: clean.defaultYield,
        unitPrice: clean.unitPrice,
        category: clean.category,
        supplier: clean.supplier,
        notes: clean.notes,
        createdBy: userId,
        createdAt: nowIsoStr,
        updatedAt: nowIsoStr,
      },
    });
  }

  const items = Array.from(plannedById.values());
  const toUpdateCount = items.filter((item) => item.action === 'update').length;
  const toCreateCount = items.filter((item) => item.action === 'create').length;

  return {
    items,
    toUpdateCount,
    toCreateCount,
    errors: [],
    skippedEmptyRows: 0,
  };
}

export function planLaborImport(
  parsedRows: LaborImportRow[],
  existingItems: LaborItem[],
  userId: string,
  nowIsoStr: string,
  createIdFn: () => string,
): CatalogImportPlan<LaborItem> {
  const existingByCode = new Map(
    existingItems.map((m) => [m.code.trim().toUpperCase(), m]),
  );
  const existingByName = new Map<string, LaborItem>();
  for (const m of existingItems) {
    const norm = normalizeSearchText(m.name);
    if (norm && !existingByName.has(norm)) {
      existingByName.set(norm, m);
    }
  }

  const usedCodes = new Set(existingItems.map((m) => m.code.trim().toUpperCase()));
  const plannedById = new Map<string, CatalogImportPlanItem<LaborItem>>();
  const pendingCreateIdByName = new Map<string, string>();
  const claimedExistingIds = new Set<string>();

  for (const row of parsedRows) {
    const clean = normalizeLaborFields(row.input);
    const normCode = row.code.trim().toUpperCase();
    const normName = normalizeSearchText(clean.name);

    let matchedExisting: LaborItem | undefined;
    if (normCode) {
      matchedExisting = existingByCode.get(normCode);
    }
    if (!matchedExisting && normName) {
      const byName = existingByName.get(normName);
      if (byName && (!claimedExistingIds.has(byName.id) || plannedById.has(byName.id))) {
        matchedExisting = byName;
      }
    }

    if (matchedExisting) {
      const currentPlanned = plannedById.get(matchedExisting.id)?.entity ?? matchedExisting;
      const nextPrefix = getLaborCodePrefix(clean.category);
      const keepsSamePrefix = currentPlanned.code
        .toUpperCase()
        .startsWith(`${nextPrefix}-`);
      const nextCode = keepsSamePrefix
        ? currentPlanned.code
        : generateNextLaborCode(clean.category, Array.from(usedCodes));
      usedCodes.add(nextCode.toUpperCase());
      claimedExistingIds.add(matchedExisting.id);

      plannedById.set(matchedExisting.id, {
        rowNumber: row.rowNumber,
        action: 'update',
        previousCode: matchedExisting.code,
        entity: {
          ...matchedExisting,
          code: nextCode,
          name: clean.name,
          unit: clean.unit,
          category: clean.category,
          defaultYield: clean.defaultYield,
          unitPrice: clean.unitPrice,
          notes: clean.notes,
          updatedAt: nowIsoStr,
        },
      });
      continue;
    }

    const pendingId = !normCode ? pendingCreateIdByName.get(normName) : undefined;
    if (pendingId && plannedById.has(pendingId)) {
      const prev = plannedById.get(pendingId)!.entity;
      const nextPrefix = getLaborCodePrefix(clean.category);
      const keepsSamePrefix = prev.code.toUpperCase().startsWith(`${nextPrefix}-`);
      const nextCode = keepsSamePrefix
        ? prev.code
        : generateNextLaborCode(clean.category, Array.from(usedCodes));
      usedCodes.add(nextCode.toUpperCase());
      plannedById.set(pendingId, {
        rowNumber: row.rowNumber,
        action: 'create',
        entity: {
          ...prev,
          code: nextCode,
          name: clean.name,
          unit: clean.unit,
          category: clean.category,
          defaultYield: clean.defaultYield,
          unitPrice: clean.unitPrice,
          notes: clean.notes,
          updatedAt: nowIsoStr,
        },
      });
      continue;
    }

    const assignedCode =
      normCode && !usedCodes.has(normCode)
        ? normCode
        : generateNextLaborCode(clean.category, Array.from(usedCodes));
    usedCodes.add(assignedCode.toUpperCase());

    const id = createIdFn();
    if (normName && !normCode) {
      pendingCreateIdByName.set(normName, id);
    }
    plannedById.set(id, {
      rowNumber: row.rowNumber,
      action: 'create',
      entity: {
        id,
        code: assignedCode,
        name: clean.name,
        unit: clean.unit,
        category: clean.category,
        defaultYield: clean.defaultYield,
        unitPrice: clean.unitPrice,
        notes: clean.notes,
        createdBy: userId,
        createdAt: nowIsoStr,
        updatedAt: nowIsoStr,
      },
    });
  }

  const items = Array.from(plannedById.values());
  const toUpdateCount = items.filter((item) => item.action === 'update').length;
  const toCreateCount = items.filter((item) => item.action === 'create').length;

  return {
    items,
    toUpdateCount,
    toCreateCount,
    errors: [],
    skippedEmptyRows: 0,
  };
}

export interface ApuImportResourceDraft {
  rowNumber: number;
  category: ApuResourceCategory;
  catalogCode: string;
  description: string;
  unit: string;
  quantity: number;
  wastePercent: number;
  unitPrice: number;
  hasExplicitUnitPrice: boolean;
}

export interface ApuImportRow {
  rowNumber: number;
  code: string;
  name: string;
  category: string;
  unit: string;
  description: string;
  resources: ApuImportResourceDraft[];
}

type ApuColumnKey =
  | 'apuCode'
  | 'apuName'
  | 'apuCategory'
  | 'apuUnit'
  | 'apuDescription'
  | 'resourceCategory'
  | 'catalogCode'
  | 'resourceDescription'
  | 'resourceUnit'
  | 'quantity'
  | 'wastePercent'
  | 'unitPrice';

const APU_COLUMN_ALIASES: Record<ApuColumnKey, string[]> = {
  apuCode: ['codigo apu', 'cod apu', 'codigo', 'code'],
  apuName: ['nombre apu', 'apu', 'nombre', 'partida'],
  apuCategory: ['categoria apu', 'categoria', 'rubro'],
  apuUnit: ['unidad apu', 'unidad partida', 'unid apu'],
  apuDescription: ['descripcion apu', 'descripcion', 'detalle apu', 'notas'],
  resourceCategory: ['tipo recurso', 'categoria recurso', 'tipo', 'recurso tipo'],
  catalogCode: ['codigo catalogo', 'cod catalogo', 'codigo insumo', 'cod insumo'],
  resourceDescription: ['recurso', 'insumo', 'descripcion recurso', 'nombre recurso', 'material'],
  resourceUnit: ['unidad recurso', 'unid recurso', 'unidad', 'unid'],
  quantity: ['cantidad', 'cant', 'cant.'],
  wastePercent: ['desperdicio (%)', 'desperdicio', 'desperdicio %', 'merma', 'merma (%)'],
  unitPrice: [
    'precio unitario (clp)',
    'precio unitario',
    'precio clp',
    'precio',
    'valor unitario',
    'valor',
  ],
};

function matchApuColumnKey(headerCell: unknown): ApuColumnKey | null {
  const norm = normalizeSearchText(cellToTrimmedString(headerCell));
  if (!norm) return null;
  for (const key of Object.keys(APU_COLUMN_ALIASES) as ApuColumnKey[]) {
    if (APU_COLUMN_ALIASES[key].includes(norm)) {
      return key;
    }
  }
  return null;
}

function detectApuHeaderRow(
  rows: unknown[][],
): { headerIndex: number; columns: Partial<Record<ApuColumnKey, number>> } | null {
  let scannedNonEmpty = 0;

  for (let i = 0; i < rows.length && scannedNonEmpty < 5; i += 1) {
    const row = rows[i];
    if (isRowEmpty(row)) continue;
    scannedNonEmpty += 1;

    const columns: Partial<Record<ApuColumnKey, number>> = {};
    for (let c = 0; c < row.length; c += 1) {
      const matched = matchApuColumnKey(row[c]);
      if (matched && columns[matched] === undefined) {
        columns[matched] = c;
      }
    }

    if (
      (columns.apuName !== undefined || columns.apuCode !== undefined) &&
      columns.resourceDescription !== undefined
    ) {
      return { headerIndex: i, columns };
    }
  }

  return null;
}

function getApuCell(
  row: unknown[],
  columns: Partial<Record<ApuColumnKey, number>>,
  key: ApuColumnKey,
): unknown {
  const idx = columns[key];
  if (idx === undefined) return undefined;
  return row[idx];
}

function parseExcelResourceCategory(
  raw: unknown,
): { value: ApuResourceCategory; error?: string } {
  const norm = normalizeSearchText(cellToTrimmedString(raw));
  if (!norm || norm === 'materiales' || norm === 'material' || norm === 'mat') {
    return { value: 'materiales' };
  }
  if (
    norm === 'equipos' ||
    norm === 'equipo' ||
    norm === 'equipos y herramientas' ||
    norm === 'herramientas' ||
    norm === 'maquinarias' ||
    norm === 'maquinarias y herramientas' ||
    norm === 'eqp'
  ) {
    return { value: 'equipos' };
  }
  if (norm === 'mano de obra' || norm === 'mano_obra' || norm === 'mo') {
    return { value: 'mano_obra' };
  }
  if (
    norm === 'otros' ||
    norm === 'otro' ||
    norm === 'servicios' ||
    norm === 'servicio' ||
    norm === 'ser'
  ) {
    return { value: 'otros' };
  }
  return {
    value: 'materiales',
    error: `Tipo de recurso inválido "${cellToTrimmedString(raw)}". Usa "Materiales", "Equipos", "Mano de obra" u "Otros".`,
  };
}

function parseExcelQuantity(raw: unknown): { value: number; error?: string } {
  if (raw === null || raw === undefined || cellToTrimmedString(raw) === '') {
    return { value: 1 };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      return { value: 0, error: 'La cantidad debe ser un número mayor o igual a 0.' };
    }
    return { value: Number(raw.toFixed(3)) };
  }
  const text = cellToTrimmedString(raw).replace(/\s+/g, '');
  if (!/^\d+([.,]\d+)?$/.test(text)) {
    return { value: 0, error: `Cantidad inválida "${text}". Usa un número ≥ 0.` };
  }
  return { value: parseDecimalInput(text, 3) };
}

function parseExcelWastePercent(raw: unknown): { value: number; error?: string } {
  if (raw === null || raw === undefined || cellToTrimmedString(raw) === '') {
    return { value: 0 };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      return { value: 0, error: 'El desperdicio (%) debe ser un número mayor o igual a 0.' };
    }
    return { value: Number(raw.toFixed(2)) };
  }
  const text = cellToTrimmedString(raw).replace(/%/g, '').replace(/\s+/g, '');
  if (!text) return { value: 0 };
  if (!/^\d+([.,]\d+)?$/.test(text)) {
    return { value: 0, error: `Desperdicio inválido "${cellToTrimmedString(raw)}". Usa un porcentaje ≥ 0.` };
  }
  return { value: parseDecimalInput(text, 2) };
}

export function parseApusExcelRows(
  rawRows: unknown[][],
): ParsedCatalogRows<ApuImportRow> {
  const header = detectApuHeaderRow(rawRows);
  if (!header) {
    return {
      rows: [],
      errors: [
        {
          rowNumber: 1,
          message:
            'No se encontró una fila de encabezados válida para APUs. Debe incluir al menos "Nombre APU" (o "Código APU") y "Recurso".',
        },
      ],
      skippedEmptyRows: 0,
    };
  }

  const grouped = new Map<string, ApuImportRow>();
  const errors: CatalogExcelRowError[] = [];
  let skippedEmptyRows = 0;
  let lastGroupKey: string | null = null;

  for (let i = header.headerIndex + 1; i < rawRows.length; i += 1) {
    const rawRow = rawRows[i];
    if (isRowEmpty(rawRow)) {
      skippedEmptyRows += 1;
      continue;
    }

    const rowNumber = i + 1;
    const apuCode = cellToTrimmedString(getApuCell(rawRow, header.columns, 'apuCode')).toUpperCase();
    const apuName = cellToTrimmedString(getApuCell(rawRow, header.columns, 'apuName'));
    const apuCategory = cellToTrimmedString(getApuCell(rawRow, header.columns, 'apuCategory'));
    const apuUnit = cellToTrimmedString(getApuCell(rawRow, header.columns, 'apuUnit'));
    const apuDescription = cellToTrimmedString(getApuCell(rawRow, header.columns, 'apuDescription'));

    const resourceDescription = cellToTrimmedString(
      getApuCell(rawRow, header.columns, 'resourceDescription'),
    );
    const catalogCode = cellToTrimmedString(
      getApuCell(rawRow, header.columns, 'catalogCode'),
    ).toUpperCase();
    const resourceUnit =
      cellToTrimmedString(getApuCell(rawRow, header.columns, 'resourceUnit')) || 'Unid';

    let groupKey: string | null = null;
    if (apuCode) {
      groupKey = `code:${apuCode}`;
    } else if (apuName) {
      groupKey = `name:${normalizeSearchText(apuName)}`;
    } else if (lastGroupKey && resourceDescription) {
      groupKey = lastGroupKey;
    }

    if (!groupKey) {
      errors.push({
        rowNumber,
        message: 'Falta "Código APU" o "Nombre APU" para identificar la partida.',
      });
      continue;
    }

    lastGroupKey = groupKey;

    if (!resourceDescription) {
      errors.push({
        rowNumber,
        message: 'Falta la descripción del recurso o insumo.',
      });
      continue;
    }

    const resCatResult = parseExcelResourceCategory(
      getApuCell(rawRow, header.columns, 'resourceCategory'),
    );
    if (resCatResult.error) {
      errors.push({ rowNumber, message: resCatResult.error });
      continue;
    }

    const qtyResult = parseExcelQuantity(getApuCell(rawRow, header.columns, 'quantity'));
    if (qtyResult.error) {
      errors.push({ rowNumber, message: qtyResult.error });
      continue;
    }

    const wasteResult = parseExcelWastePercent(
      getApuCell(rawRow, header.columns, 'wastePercent'),
    );
    if (wasteResult.error) {
      errors.push({ rowNumber, message: wasteResult.error });
      continue;
    }

    const rawPriceCell = getApuCell(rawRow, header.columns, 'unitPrice');
    const hasExplicitUnitPrice =
      rawPriceCell !== null &&
      rawPriceCell !== undefined &&
      cellToTrimmedString(rawPriceCell) !== '';
    const priceResult = parseExcelPrice(rawPriceCell);
    if (priceResult.error) {
      errors.push({ rowNumber, message: priceResult.error });
      continue;
    }

    const draftResource: ApuImportResourceDraft = {
      rowNumber,
      category: resCatResult.value,
      catalogCode,
      description: resourceDescription,
      unit: resourceUnit,
      quantity: qtyResult.value,
      wastePercent: wasteResult.value,
      unitPrice: priceResult.value,
      hasExplicitUnitPrice,
    };

    const existingGroup = grouped.get(groupKey);
    if (existingGroup) {
      if (!existingGroup.name && apuName) existingGroup.name = apuName;
      if (!existingGroup.category && apuCategory) existingGroup.category = apuCategory;
      if (!existingGroup.unit && apuUnit) existingGroup.unit = apuUnit;
      if (!existingGroup.description && apuDescription) existingGroup.description = apuDescription;
      existingGroup.resources.push(draftResource);
    } else {
      grouped.set(groupKey, {
        rowNumber,
        code: apuCode,
        name: apuName,
        category: apuCategory || 'General',
        unit: apuUnit || 'Unid',
        description: apuDescription,
        resources: [draftResource],
      });
    }
  }

  return {
    rows: Array.from(grouped.values()),
    errors,
    skippedEmptyRows,
  };
}

export function planApusImport(
  parsedRows: ApuImportRow[],
  existingApus: Apu[],
  catalogs: {
    materials: Material[];
    equipmentItems: EquipmentItem[];
    laborItems: LaborItem[];
  },
  userId: string,
  nowIsoStr: string,
  createIdFn: () => string,
): CatalogImportPlan<Apu> {
  const existingByCode = new Map(
    existingApus.map((a) => [a.code.trim().toUpperCase(), a]),
  );
  const existingByName = new Map<string, Apu>();
  for (const a of existingApus) {
    const norm = normalizeSearchText(a.name);
    if (norm && !existingByName.has(norm)) {
      existingByName.set(norm, a);
    }
  }

  const matByCode = new Map(catalogs.materials.map((m) => [m.code.trim().toUpperCase(), m]));
  const matByName = new Map(catalogs.materials.map((m) => [normalizeSearchText(m.name), m]));
  const eqByCode = new Map(catalogs.equipmentItems.map((e) => [e.code.trim().toUpperCase(), e]));
  const eqByName = new Map(catalogs.equipmentItems.map((e) => [normalizeSearchText(e.name), e]));
  const labByCode = new Map(catalogs.laborItems.map((l) => [l.code.trim().toUpperCase(), l]));
  const labByName = new Map(catalogs.laborItems.map((l) => [normalizeSearchText(l.name), l]));

  const usedCodes = new Set(existingApus.map((a) => a.code.trim().toUpperCase()));
  const plannedById = new Map<string, CatalogImportPlanItem<Apu>>();
  const errors: CatalogExcelRowError[] = [];

  for (const row of parsedRows) {
    const normCode = row.code.trim().toUpperCase();
    const normName = normalizeSearchText(row.name);

    let matchedExisting: Apu | undefined;
    if (normCode) {
      matchedExisting = existingByCode.get(normCode);
    }
    if (!matchedExisting && normName) {
      matchedExisting = existingByName.get(normName);
    }

    const finalName = row.name.trim() || matchedExisting?.name || '';
    if (!finalName) {
      errors.push({
        rowNumber: row.rowNumber,
        message: `El APU${normCode ? ` ${normCode}` : ''} no tiene nombre y no existe previamente.`,
      });
      continue;
    }

    if (row.resources.length === 0) {
      errors.push({
        rowNumber: row.rowNumber,
        message: `El APU "${finalName}" no contiene recursos válidos.`,
      });
      continue;
    }

    const resourceInputs: ApuResourceInput[] = row.resources.map((res) => {
      const normResCode = res.catalogCode.trim().toUpperCase();
      const normResName = normalizeSearchText(res.description);

      let materialId: string | null = null;
      let equipmentItemId: string | null = null;
      let laborItemId: string | null = null;
      let resolvedUnitPrice = res.unitPrice;
      let resolvedUnit = res.unit.trim();

      if (res.category === 'materiales') {
        const matched =
          (normResCode ? matByCode.get(normResCode) : undefined) ?? matByName.get(normResName);
        if (matched) {
          materialId = matched.id;
          if (!res.hasExplicitUnitPrice && matched.unitPrice > 0) {
            resolvedUnitPrice = matched.unitPrice;
          }
          if (!resolvedUnit) resolvedUnit = matched.unit;
        }
      } else if (res.category === 'equipos') {
        const matched =
          (normResCode ? eqByCode.get(normResCode) : undefined) ?? eqByName.get(normResName);
        if (matched) {
          equipmentItemId = matched.id;
          if (!res.hasExplicitUnitPrice && matched.unitPrice > 0) {
            resolvedUnitPrice = matched.unitPrice;
          }
          if (!resolvedUnit) resolvedUnit = matched.unit;
        }
      } else if (res.category === 'mano_obra') {
        const matched =
          (normResCode ? labByCode.get(normResCode) : undefined) ?? labByName.get(normResName);
        if (matched) {
          laborItemId = matched.id;
          if (!res.hasExplicitUnitPrice && matched.unitPrice > 0) {
            resolvedUnitPrice = matched.unitPrice;
          }
          if (!resolvedUnit) resolvedUnit = matched.unit;
        }
      }

      return {
        category: res.category,
        description: res.description.trim(),
        unit: resolvedUnit || 'Unid',
        quantity: res.quantity,
        wastePercent: res.wastePercent,
        unitPrice: resolvedUnitPrice,
        materialId,
        equipmentItemId,
        laborItemId,
      };
    });

    const totals = calculateApuTotals(resourceInputs);
    const finalCategory = row.category.trim() || matchedExisting?.category || 'General';
    const finalUnit = row.unit.trim() || matchedExisting?.unit || 'Unid';
    const finalDescription = row.description.trim() || matchedExisting?.description || '';

    if (matchedExisting) {
      const currentPlanned = plannedById.get(matchedExisting.id)?.entity ?? matchedExisting;
      const nextPrefix = normalizeApuCategoryPrefix(finalCategory);
      const keepsSamePrefix = currentPlanned.code
        .toUpperCase()
        .startsWith(`APU-${nextPrefix}-`);
      const nextCode = keepsSamePrefix
        ? currentPlanned.code
        : generateNextApuCode(finalCategory, Array.from(usedCodes));
      usedCodes.add(nextCode.toUpperCase());

      plannedById.set(matchedExisting.id, {
        rowNumber: row.rowNumber,
        action: 'update',
        previousCode: matchedExisting.code,
        entity: {
          ...matchedExisting,
          code: nextCode,
          name: finalName,
          unit: finalUnit,
          category: finalCategory,
          description: finalDescription,
          resources: totals.resourcesWithSubtotal.map((r) => ({ ...r, id: createIdFn() })),
          materialsTotal: totals.materialsTotal,
          laborTotal: totals.laborTotal,
          equipmentTotal: totals.equipmentTotal,
          otherTotal: totals.otherTotal,
          unitPrice: totals.unitPrice,
          updatedAt: nowIsoStr,
        },
      });
      continue;
    }

    const assignedCode =
      normCode && !usedCodes.has(normCode)
        ? normCode
        : generateNextApuCode(finalCategory, Array.from(usedCodes));
    usedCodes.add(assignedCode.toUpperCase());

    const id = createIdFn();
    plannedById.set(id, {
      rowNumber: row.rowNumber,
      action: 'create',
      entity: {
        id,
        code: assignedCode,
        name: finalName,
        unit: finalUnit,
        category: finalCategory,
        description: finalDescription,
        resources: totals.resourcesWithSubtotal.map((r) => ({ ...r, id: createIdFn() })),
        materialsTotal: totals.materialsTotal,
        laborTotal: totals.laborTotal,
        equipmentTotal: totals.equipmentTotal,
        otherTotal: totals.otherTotal,
        unitPrice: totals.unitPrice,
        createdBy: userId,
        createdAt: nowIsoStr,
        updatedAt: nowIsoStr,
      },
    });
  }

  const items = Array.from(plannedById.values());
  const toUpdateCount = items.filter((item) => item.action === 'update').length;
  const toCreateCount = items.filter((item) => item.action === 'create').length;

  return {
    items,
    toUpdateCount,
    toCreateCount,
    errors,
    skippedEmptyRows: 0,
  };
}

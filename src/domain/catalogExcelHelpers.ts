import { normalizeApuCategoryPrefix, parseDecimalInput } from './apuCalculator';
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
  EquipmentItem,
  EquipmentItemInput,
  LaborCategory,
  LaborItem,
  LaborItemInput,
  Material,
  MaterialInput,
} from './types';

export type CatalogExcelKind = 'materials' | 'equipment' | 'labor';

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

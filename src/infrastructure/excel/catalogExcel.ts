import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import { readSheet } from 'read-excel-file/browser';
import { APU_RESOURCE_CATEGORY_LABELS } from '@/domain/apuCalculator';
import { getTodayISO } from '@/domain/currency';
import { LABOR_CATEGORY_LABELS } from '@/domain/laborHelpers';
import type { Apu, EquipmentItem, LaborItem, Material } from '@/domain/types';

const MAX_EXCEL_BYTES = 5 * 1024 * 1024; // 5 MB

function buildHeaderRow(labels: string[], bgColor: string): Row {
  return labels.map((label) => ({
    value: label,
    type: String,
    fontWeight: 'bold' as const,
    color: '#FFFFFF',
    backgroundColor: bgColor,
    alignVertical: 'center' as const,
    height: 24,
  }));
}

function buildInstructionsSheet(title: string, extraNote?: string) {
  const rows: Row[] = [
    buildHeaderRow(['Instrucciones de uso'], '#1B365D'),
    [{ value: title, type: String, fontWeight: 'bold' }],
    [
      {
        value:
          '1. Para actualizar un registro existente, conserva su columna "Código" (o exactamente el mismo "Nombre") y modifica precio, unidad, rendimiento, categoría, proveedor o notas.',
        type: String,
      },
    ],
    [
      {
        value:
          '2. Para agregar un registro nuevo, añade una fila al final y deja la columna "Código" vacía para que WorkDesk genere el código correlativo automáticamente.',
        type: String,
      },
    ],
    [
      {
        value:
          '3. Los registros que ya existen en la app y no aparezcan en el Excel NO se eliminan.',
        type: String,
      },
    ],
    [
      {
        value:
          '4. Guarda el archivo siempre en formato .xlsx antes de subirlo en la pestaña correspondiente.',
        type: String,
      },
    ],
  ];

  if (extraNote) {
    rows.push([{ value: `5. ${extraNote}`, type: String }]);
  }

  return {
    sheet: 'Instrucciones',
    columns: [{ width: 95 }],
    data: rows,
  };
}

export async function exportMaterialsToExcel(
  materials: Material[],
  options?: { templateOnly?: boolean },
): Promise<void> {
  const templateOnly = Boolean(options?.templateOnly);
  const headers = [
    'Código',
    'Nombre',
    'Categoría',
    'Unidad',
    'Rendimiento',
    'Precio Unitario (CLP)',
    'Proveedor',
    'Notas',
  ];

  const dataRows: Row[] = templateOnly
    ? [
        [
          { value: '', type: String },
          { value: 'Ejemplo: Cañería Cobre T-L 3/4"x1 m', type: String },
          { value: 'Gasfitería', type: String },
          { value: 'Tira', type: String },
          { value: 1, type: Number, format: '0.###' },
          { value: 8900, type: Number, format: '#,##0' },
          { value: 'Sodimac', type: String },
          { value: '', type: String },
        ],
      ]
    : materials.map((mat) => [
        { value: mat.code, type: String },
        { value: mat.name, type: String },
        { value: mat.category, type: String },
        { value: mat.unit, type: String },
        { value: mat.defaultYield ?? 0, type: Number, format: '0.###' },
        { value: mat.unitPrice ?? 0, type: Number, format: '#,##0' },
        { value: mat.supplier || '', type: String },
        { value: mat.notes || '', type: String },
      ]);

  const fileName = templateOnly
    ? 'Plantilla-Materiales.xlsx'
    : `Respaldo-Materiales-${getTodayISO()}.xlsx`;

  await writeXlsxFile([
    {
      sheet: 'Materiales',
      columns: [
        { width: 16 },
        { width: 38 },
        { width: 18 },
        { width: 12 },
        { width: 14 },
        { width: 22 },
        { width: 22 },
        { width: 34 },
      ],
      data: [buildHeaderRow(headers, '#0D9488'), ...dataRows],
    },
    buildInstructionsSheet(
      'Plantilla de Materiales — WorkDesk',
      'En "Precio Unitario (CLP)" usa valores enteros sin IVA o según tu criterio comercial habitual; en "Rendimiento" usa 0 si deseas editar la cantidad manualmente en cada APU.',
    ),
  ]).toFile(fileName);
}

export async function exportEquipmentToExcel(
  items: EquipmentItem[],
  options?: { templateOnly?: boolean },
): Promise<void> {
  const templateOnly = Boolean(options?.templateOnly);
  const headers = [
    'Código',
    'Nombre',
    'Categoría',
    'Unidad',
    'Rendimiento',
    'Precio Unitario (CLP)',
    'Proveedor',
    'Notas',
  ];

  const dataRows: Row[] = templateOnly
    ? [
        [
          { value: '', type: String },
          { value: 'Ejemplo: Taladro percutor inalámbrico', type: String },
          { value: 'Herramientas', type: String },
          { value: 'día', type: String },
          { value: 0, type: Number, format: '0.###' },
          { value: 12000, type: Number, format: '#,##0' },
          { value: 'Arriendo Pro', type: String },
          { value: '', type: String },
        ],
      ]
    : items.map((item) => [
        { value: item.code, type: String },
        { value: item.name, type: String },
        { value: item.category, type: String },
        { value: item.unit, type: String },
        { value: item.defaultYield ?? 0, type: Number, format: '0.###' },
        { value: item.unitPrice ?? 0, type: Number, format: '#,##0' },
        { value: item.supplier || '', type: String },
        { value: item.notes || '', type: String },
      ]);

  const fileName = templateOnly
    ? 'Plantilla-Equipos.xlsx'
    : `Respaldo-Equipos-${getTodayISO()}.xlsx`;

  await writeXlsxFile([
    {
      sheet: 'Equipos y herramientas',
      columns: [
        { width: 16 },
        { width: 38 },
        { width: 18 },
        { width: 12 },
        { width: 14 },
        { width: 22 },
        { width: 22 },
        { width: 34 },
      ],
      data: [buildHeaderRow(headers, '#0284C7'), ...dataRows],
    },
    buildInstructionsSheet(
      'Plantilla de Equipos y herramientas — WorkDesk',
      'En "Rendimiento" usa 0 si deseas ingresar la cantidad manualmente en cada APU.',
    ),
  ]).toFile(fileName);
}

export async function exportLaborToExcel(
  items: LaborItem[],
  options?: { templateOnly?: boolean },
): Promise<void> {
  const templateOnly = Boolean(options?.templateOnly);
  const headers = [
    'Código',
    'Nombre',
    'Tipo',
    'Unidad',
    'Rendimiento',
    'Precio Unitario (CLP)',
    'Notas',
  ];

  const dataRows: Row[] = templateOnly
    ? [
        [
          { value: '', type: String },
          { value: 'Ejemplo: Maestro gasfiter certificado', type: String },
          { value: 'Mano de Obra', type: String },
          { value: 'hr', type: String },
          { value: 1, type: Number, format: '0.###' },
          { value: 18000, type: Number, format: '#,##0' },
          { value: '', type: String },
        ],
      ]
    : items.map((item) => [
        { value: item.code, type: String },
        { value: item.name, type: String },
        { value: LABOR_CATEGORY_LABELS[item.category], type: String },
        { value: item.unit, type: String },
        { value: item.defaultYield ?? 1, type: Number, format: '0.###' },
        { value: item.unitPrice ?? 0, type: Number, format: '#,##0' },
        { value: item.notes || '', type: String },
      ]);

  const fileName = templateOnly
    ? 'Plantilla-Mano-de-Obra.xlsx'
    : `Respaldo-Mano-de-Obra-${getTodayISO()}.xlsx`;

  await writeXlsxFile([
    {
      sheet: 'Mano de obra',
      columns: [
        { width: 14 },
        { width: 38 },
        { width: 18 },
        { width: 12 },
        { width: 14 },
        { width: 22 },
        { width: 36 },
      ],
      data: [buildHeaderRow(headers, '#D97706'), ...dataRows],
    },
    buildInstructionsSheet(
      'Plantilla de Mano de obra y Servicios — WorkDesk',
      'En la columna "Tipo" usa únicamente "Mano de Obra" o "Servicios".',
    ),
  ]).toFile(fileName);
}

export async function exportApusToExcel(
  apus: Apu[],
  catalogs: {
    materials: Material[];
    equipmentItems: EquipmentItem[];
    laborItems: LaborItem[];
  },
  options?: { templateOnly?: boolean },
): Promise<void> {
  const templateOnly = Boolean(options?.templateOnly);
  const headers = [
    'Código APU',
    'Nombre APU',
    'Categoría APU',
    'Unidad APU',
    'Descripción APU',
    'Tipo Recurso',
    'Código Catálogo',
    'Recurso',
    'Unidad Recurso',
    'Cantidad',
    'Desperdicio (%)',
    'Precio Unitario (CLP)',
  ];

  const materialCodeById = new Map(catalogs.materials.map((m) => [m.id, m.code]));
  const equipmentCodeById = new Map(catalogs.equipmentItems.map((e) => [e.id, e.code]));
  const laborCodeById = new Map(catalogs.laborItems.map((l) => [l.id, l.code]));

  const dataRows: Row[] = [];

  if (templateOnly) {
    dataRows.push(
      [
        { value: '', type: String },
        { value: 'Ejemplo: Tendido cañería cobre 3/4"', type: String },
        { value: 'Gasfitería', type: String },
        { value: 'ml', type: String },
        { value: 'Incluye fijaciones y soldadura', type: String },
        { value: 'Materiales', type: String },
        { value: '', type: String },
        { value: 'Cañería Cobre T-L 3/4"x1 m', type: String },
        { value: 'Tira', type: String },
        { value: 1, type: Number, format: '0.###' },
        { value: 5, type: Number, format: '0.##' },
        { value: 8900, type: Number, format: '#,##0' },
      ],
      [
        { value: '', type: String },
        { value: 'Ejemplo: Tendido cañería cobre 3/4"', type: String },
        { value: 'Gasfitería', type: String },
        { value: 'ml', type: String },
        { value: '', type: String },
        { value: 'Equipos', type: String },
        { value: '', type: String },
        { value: 'Soplete soldadura gas', type: String },
        { value: 'día', type: String },
        { value: 0.25, type: Number, format: '0.###' },
        { value: 0, type: Number, format: '0.##' },
        { value: 12000, type: Number, format: '#,##0' },
      ],
      [
        { value: '', type: String },
        { value: 'Ejemplo: Tendido cañería cobre 3/4"', type: String },
        { value: 'Gasfitería', type: String },
        { value: 'ml', type: String },
        { value: '', type: String },
        { value: 'Mano de obra', type: String },
        { value: '', type: String },
        { value: 'Maestro gasfiter', type: String },
        { value: 'hr', type: String },
        { value: 0.5, type: Number, format: '0.###' },
        { value: 0, type: Number, format: '0.##' },
        { value: 18000, type: Number, format: '#,##0' },
      ],
    );
  } else {
    for (const apu of apus) {
      for (const res of apu.resources ?? []) {
        const catalogCode =
          res.category === 'materiales' && res.materialId
            ? materialCodeById.get(res.materialId) ?? ''
            : res.category === 'equipos' && res.equipmentItemId
              ? equipmentCodeById.get(res.equipmentItemId) ?? ''
              : res.category === 'mano_obra' && res.laborItemId
                ? laborCodeById.get(res.laborItemId) ?? ''
                : '';

        dataRows.push([
          { value: apu.code, type: String },
          { value: apu.name, type: String },
          { value: apu.category, type: String },
          { value: apu.unit, type: String },
          { value: apu.description || '', type: String },
          { value: APU_RESOURCE_CATEGORY_LABELS[res.category] ?? 'Materiales', type: String },
          { value: catalogCode, type: String },
          { value: res.description, type: String },
          { value: res.unit, type: String },
          { value: res.quantity ?? 0, type: Number, format: '0.###' },
          { value: res.wastePercent ?? 0, type: Number, format: '0.##' },
          { value: res.unitPrice ?? 0, type: Number, format: '#,##0' },
        ]);
      }
    }
  }

  const fileName = templateOnly
    ? 'Plantilla-APUs.xlsx'
    : `Respaldo-APUs-${getTodayISO()}.xlsx`;

  await writeXlsxFile([
    {
      sheet: 'APUs',
      columns: [
        { width: 15 },
        { width: 32 },
        { width: 16 },
        { width: 12 },
        { width: 28 },
        { width: 15 },
        { width: 16 },
        { width: 32 },
        { width: 13 },
        { width: 12 },
        { width: 14 },
        { width: 20 },
      ],
      data: [buildHeaderRow(headers, '#5856D6'), ...dataRows],
    },
    buildInstructionsSheet(
      'Plantilla de APUs (Análisis de Precios Unitarios) — WorkDesk',
      'Cada fila representa un recurso dentro de un APU. Repite el "Código APU" o "Nombre APU" para agrupar sus recursos. En "Tipo Recurso" usa: Materiales, Equipos, Mano de obra u Otros. Si indicas "Código Catálogo" (o coincide el nombre), WorkDesk re-vincula el recurso automáticamente.',
    ),
  ]).toFile(fileName);
}

export async function readExcelFirstSheetRows(file: File): Promise<unknown[][]> {
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    throw new Error('Selecciona un archivo Excel válido en formato .xlsx.');
  }
  if (file.size > MAX_EXCEL_BYTES) {
    throw new Error('El archivo Excel supera el tamaño máximo permitido (5 MB).');
  }

  const rows = await readSheet(file, 1);
  return rows as unknown[][];
}

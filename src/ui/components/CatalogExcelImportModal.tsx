import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  FileSpreadsheet,
  Info,
  Upload,
} from 'lucide-react';
import {
  parseApusExcelRows,
  parseEquipmentExcelRows,
  parseLaborExcelRows,
  parseMaterialsExcelRows,
  planApusImport,
  planEquipmentImport,
  planLaborImport,
  planMaterialsImport,
  type ApuImportRow,
  type CatalogExcelKind,
  type CatalogExcelRowError,
  type EquipmentImportRow,
  type LaborImportRow,
  type MaterialImportRow,
} from '@/domain/catalogExcelHelpers';
import { formatCLP } from '@/domain/currency';
import { LABOR_CATEGORY_LABELS } from '@/domain/laborHelpers';
import type { Apu, EquipmentItem, LaborItem, Material } from '@/domain/types';
import { Modal } from './Modal';

interface CatalogExcelImportModalProps {
  open: boolean;
  kind: CatalogExcelKind;
  existingApus: Apu[];
  existingMaterials: Material[];
  existingEquipment: EquipmentItem[];
  existingLabor: LaborItem[];
  currentUserId: string;
  onClose: () => void;
  onDownloadBackup: () => Promise<void>;
  onDownloadTemplate: () => Promise<void>;
  onConfirmImport: (
    rows: MaterialImportRow[] | EquipmentImportRow[] | LaborImportRow[] | ApuImportRow[],
  ) => Promise<void>;
}

interface PreviewRow {
  key: string;
  action: 'update' | 'create';
  code: string;
  name: string;
  categoryLabel: string;
  unit: string;
  defaultYield: number;
  resourceCount?: number;
  unitPrice: number;
}

const KIND_META: Record<
  CatalogExcelKind,
  { title: string; subtitle: string; accent: string; accentBg: string }
> = {
  materials: {
    title: 'Importar Materiales desde Excel',
    subtitle: 'Sube una plantilla .xlsx para actualizar precios, datos o agregar nuevos materiales.',
    accent: '#0D9488',
    accentBg: 'bg-[#0D9488]',
  },
  equipment: {
    title: 'Importar Equipos y herramientas desde Excel',
    subtitle: 'Sube una plantilla .xlsx para actualizar o agregar equipos y herramientas.',
    accent: '#0284C7',
    accentBg: 'bg-[#0284C7]',
  },
  labor: {
    title: 'Importar Mano de obra desde Excel',
    subtitle: 'Sube una plantilla .xlsx para actualizar o agregar registros de mano de obra y servicios.',
    accent: '#D97706',
    accentBg: 'bg-[#D97706]',
  },
  apus: {
    title: 'Importar APUs desde Excel',
    subtitle: 'Sube una plantilla .xlsx para actualizar o agregar Análisis de Precios Unitarios y sus recursos.',
    accent: '#5856D6',
    accentBg: 'bg-[#5856D6]',
  },
};

export const CatalogExcelImportModal: React.FC<CatalogExcelImportModalProps> = ({
  open,
  kind,
  existingApus,
  existingMaterials,
  existingEquipment,
  existingLabor,
  currentUserId,
  onClose,
  onDownloadBackup,
  onDownloadTemplate,
  onConfirmImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [parsedRows, setParsedRows] = useState<
    MaterialImportRow[] | EquipmentImportRow[] | LaborImportRow[] | ApuImportRow[]
  >([]);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [rowErrors, setRowErrors] = useState<CatalogExcelRowError[]>([]);
  const [toUpdateCount, setToUpdateCount] = useState(0);
  const [toCreateCount, setToCreateCount] = useState(0);
  const [skippedEmptyRows, setSkippedEmptyRows] = useState(0);

  const resetState = () => {
    setFileName(null);
    setReading(false);
    setImporting(false);
    setReadError(null);
    setDragOver(false);
    setParsedRows([]);
    setPreviewRows([]);
    setRowErrors([]);
    setToUpdateCount(0);
    setToCreateCount(0);
    setSkippedEmptyRows(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!open) {
      resetState();
    }
  }, [open, kind]);

  const meta = KIND_META[kind];

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    setReadError(null);
    setFileName(file.name);
    setParsedRows([]);
    setPreviewRows([]);
    setRowErrors([]);
    setToUpdateCount(0);
    setToCreateCount(0);
    setSkippedEmptyRows(0);

    try {
      const { readExcelFirstSheetRows } = await import('@/infrastructure/excel/catalogExcel');
      const rawRows = await readExcelFirstSheetRows(file);
      const previewTimestamp = new Date().toISOString();
      let previewSeq = 0;
      const nextPreviewId = () => {
        previewSeq += 1;
        return `preview-${previewSeq}`;
      };

      if (kind === 'materials') {
        const parsed = parseMaterialsExcelRows(rawRows);
        const plan = planMaterialsImport(
          parsed.rows,
          existingMaterials,
          currentUserId,
          previewTimestamp,
          nextPreviewId,
        );
        setParsedRows(parsed.rows);
        setRowErrors(parsed.errors);
        setSkippedEmptyRows(parsed.skippedEmptyRows);
        setToUpdateCount(plan.toUpdateCount);
        setToCreateCount(plan.toCreateCount);
        setPreviewRows(
          plan.items.map((item) => ({
            key: item.entity.id,
            action: item.action,
            code: item.entity.code,
            name: item.entity.name,
            categoryLabel: item.entity.category,
            unit: item.entity.unit,
            defaultYield: item.entity.defaultYield,
            unitPrice: item.entity.unitPrice,
          })),
        );
      } else if (kind === 'equipment') {
        const parsed = parseEquipmentExcelRows(rawRows);
        const plan = planEquipmentImport(
          parsed.rows,
          existingEquipment,
          currentUserId,
          previewTimestamp,
          nextPreviewId,
        );
        setParsedRows(parsed.rows);
        setRowErrors(parsed.errors);
        setSkippedEmptyRows(parsed.skippedEmptyRows);
        setToUpdateCount(plan.toUpdateCount);
        setToCreateCount(plan.toCreateCount);
        setPreviewRows(
          plan.items.map((item) => ({
            key: item.entity.id,
            action: item.action,
            code: item.entity.code,
            name: item.entity.name,
            categoryLabel: item.entity.category,
            unit: item.entity.unit,
            defaultYield: item.entity.defaultYield,
            unitPrice: item.entity.unitPrice,
          })),
        );
      } else if (kind === 'apus') {
        const parsed = parseApusExcelRows(rawRows);
        const plan = planApusImport(
          parsed.rows,
          existingApus,
          {
            materials: existingMaterials,
            equipmentItems: existingEquipment,
            laborItems: existingLabor,
          },
          currentUserId,
          previewTimestamp,
          nextPreviewId,
        );
        setParsedRows(parsed.rows);
        setRowErrors([...parsed.errors, ...plan.errors]);
        setSkippedEmptyRows(parsed.skippedEmptyRows);
        setToUpdateCount(plan.toUpdateCount);
        setToCreateCount(plan.toCreateCount);
        setPreviewRows(
          plan.items.map((item) => ({
            key: item.entity.id,
            action: item.action,
            code: item.entity.code,
            name: item.entity.name,
            categoryLabel: item.entity.category,
            unit: item.entity.unit,
            defaultYield: 0,
            resourceCount: item.entity.resources.length,
            unitPrice: item.entity.unitPrice,
          })),
        );
      } else {
        const parsed = parseLaborExcelRows(rawRows);
        const plan = planLaborImport(
          parsed.rows,
          existingLabor,
          currentUserId,
          previewTimestamp,
          nextPreviewId,
        );
        setParsedRows(parsed.rows);
        setRowErrors(parsed.errors);
        setSkippedEmptyRows(parsed.skippedEmptyRows);
        setToUpdateCount(plan.toUpdateCount);
        setToCreateCount(plan.toCreateCount);
        setPreviewRows(
          plan.items.map((item) => ({
            key: item.entity.id,
            action: item.action,
            code: item.entity.code,
            name: item.entity.name,
            categoryLabel: LABOR_CATEGORY_LABELS[item.entity.category],
            unit: item.entity.unit,
            defaultYield: item.entity.defaultYield,
            unitPrice: item.entity.unitPrice,
          })),
        );
      }
    } catch (err) {
      setReadError(
        err instanceof Error ? err.message : 'No se pudo leer el archivo Excel.',
      );
    } finally {
      setReading(false);
    }
  };

  const handleConfirm = async () => {
    if (previewRows.length === 0 || importing) return;
    setImporting(true);
    try {
      await onConfirmImport(parsedRows);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  const visiblePreview = previewRows.slice(0, 50);

  return (
    <Modal
      open={open}
      onClose={importing ? () => undefined : onClose}
      title={meta.title}
      subtitle={meta.subtitle}
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[#6E6E73]">
            Solo disponible para Administradores.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={importing}
              onClick={onClose}
              className="mac-btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={importing || reading || previewRows.length === 0}
              onClick={() => void handleConfirm()}
              className={`mac-btn-primary ${meta.accentBg} hover:opacity-90 disabled:opacity-50`}
            >
              {importing
                ? 'Aplicando cambios…'
                : `Aplicar cambios (${previewRows.length})`}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Descargas rápidas */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3">
          <div className="flex items-center gap-2 text-xs text-[#48484A]">
            <FileSpreadsheet className="h-4 w-4 shrink-0" style={{ color: meta.accent }} />
            <span>Usa el respaldo actual para editar precios o descarga una plantilla vacía.</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onDownloadTemplate()}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Plantilla vacía</span>
            </button>
            <button
              type="button"
              onClick={() => void onDownloadBackup()}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Respaldo actual</span>
            </button>
          </div>
        </div>

        {/* Zona de carga */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const dropped = e.dataTransfer.files?.[0];
            void handleFile(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition ${
            dragOver
              ? 'border-[#007AFF] bg-[#007AFF]/[0.06]'
              : 'border-black/15 bg-[#FAFAFC] hover:border-black/30 hover:bg-black/[0.02]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              void handleFile(file);
            }}
          />
          <Upload className="mb-2 h-7 w-7 text-[#6E6E73]" />
          <p className="text-xs font-semibold text-[#1D1D1F]">
            {reading
              ? 'Leyendo archivo Excel…'
              : fileName
                ? `Archivo seleccionado: ${fileName}`
                : 'Haz clic o arrastra tu archivo .xlsx aquí'}
          </p>
          <p className="mt-1 text-[11px] text-[#6E6E73]">
            Formato permitido: Excel (.xlsx), máximo 5 MB.
          </p>
        </div>

        {readError && (
          <div className="flex items-start gap-2 rounded-xl border border-[#FF3B30]/25 bg-[#FF3B30]/[0.07] px-3.5 py-2.5 text-xs text-[#C1121F]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{readError}</span>
          </div>
        )}

        {/* Resumen de vista previa */}
        {(previewRows.length > 0 || rowErrors.length > 0) && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-[#007AFF]/12 px-2.5 py-1 font-semibold text-[#0055B3]">
                {toUpdateCount} por actualizar
              </span>
              <span className="rounded-full bg-[#34C759]/12 px-2.5 py-1 font-semibold text-[#1E7E34]">
                {toCreateCount} nuevo(s)
              </span>
              {rowErrors.length > 0 && (
                <span className="rounded-full bg-[#FF3B30]/12 px-2.5 py-1 font-semibold text-[#C1121F]">
                  {rowErrors.length} error(es)
                </span>
              )}
              {skippedEmptyRows > 0 && (
                <span className="text-[11px] text-[#6E6E73]">
                  ({skippedEmptyRows} fila(s) vacía(s) omitida(s))
                </span>
              )}
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-black/[0.07] bg-[#FAFAFC] px-3.5 py-2 text-[11px] text-[#48484A]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#007AFF]" />
              <span>
                Los registros existentes que no aparezcan en el archivo se conservarán sin cambios.
              </span>
            </div>

            {rowErrors.length > 0 && (
              <div className="max-h-32 overflow-y-auto rounded-xl border border-[#FF3B30]/25 bg-[#FF3B30]/[0.05] p-3 text-[11px] text-[#C1121F]">
                <p className="mb-1 font-semibold">Filas con observaciones (no se importarán):</p>
                <ul className="list-disc space-y-0.5 pl-4">
                  {rowErrors.map((err, idx) => (
                    <li key={`${err.rowNumber}-${idx}`}>
                      <strong>Fila {err.rowNumber}:</strong> {err.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {visiblePreview.length > 0 && (
              <div className="max-h-[38dvh] overflow-auto rounded-xl border border-black/[0.07] bg-white">
                <table className="w-full min-w-[660px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 border-b border-black/[0.06] bg-[#FAFAFC] text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                    <tr>
                      <th className="px-3 py-2">Acción</th>
                      <th className="px-3 py-2">Código</th>
                      <th className="px-3 py-2">Nombre</th>
                      <th className="px-3 py-2">{kind === 'labor' ? 'Tipo' : 'Categoría'}</th>
                      <th className="px-3 py-2 text-center">Unidad</th>
                      <th className="px-3 py-2 text-right">
                        {kind === 'apus' ? 'Recursos' : 'Rend.'}
                      </th>
                      <th className="px-3 py-2 text-right">Precio CLP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {visiblePreview.map((row) => (
                      <tr key={row.key}>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              row.action === 'update'
                                ? 'bg-[#007AFF]/12 text-[#0055B3]'
                                : 'bg-[#34C759]/12 text-[#1E7E34]'
                            }`}
                          >
                            {row.action === 'update' ? 'Actualizar' : 'Nuevo'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] font-semibold text-[#48484A]">
                          {row.code}
                        </td>
                        <td className="px-3 py-2 font-medium text-[#1D1D1F]">{row.name}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#48484A]">
                          {row.categoryLabel}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-center text-[#48484A]">
                          {row.unit}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right text-[#48484A]">
                          {kind === 'apus'
                            ? `${row.resourceCount ?? 0} ítems`
                            : row.defaultYield.toLocaleString('es-CL', {
                                maximumFractionDigits: 3,
                              })}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-[#1D1D1F]">
                          {formatCLP(row.unitPrice)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {previewRows.length > visiblePreview.length && (
                  <p className="border-t border-black/[0.05] px-3 py-2 text-center text-[11px] text-[#6E6E73]">
                    Mostrando primeros {visiblePreview.length} de {previewRows.length} registros.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

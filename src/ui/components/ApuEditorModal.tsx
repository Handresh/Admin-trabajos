import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CopyPlus, GripVertical, Plus, Trash2 } from 'lucide-react';
import {
  APU_COMMON_CATEGORIES,
  APU_COMMON_UNITS,
  APU_RESOURCE_CATEGORY_LABELS,
  APU_RESOURCE_CATEGORY_ORDER,
  buildDuplicatedApuInput,
  calculateApuQuantityFromYield,
  calculateApuTotals,
  generateNextApuCode,
  normalizeApuCategoryPrefix,
  parseDecimalInput,
  reorderItems,
  sanitizeDecimalInput,
} from '@/domain/apuCalculator';
import { formatCLP } from '@/domain/currency';
import type {
  Apu,
  ApuInput,
  ApuResourceCategory,
  ApuResourceInput,
  EquipmentItem,
  LaborItem,
  Material,
} from '@/domain/types';
import { CurrencyInput } from './CurrencyInput';
import { EquipmentAutocompleteInput } from './EquipmentAutocompleteInput';
import { LaborAutocompleteInput } from './LaborAutocompleteInput';
import { MacSelect } from './MacSelect';
import { MaterialAutocompleteInput } from './MaterialAutocompleteInput';
import { Modal } from './Modal';

interface ApuEditorModalProps {
  open: boolean;
  apu: Apu | null;
  duplicateFrom?: Apu | null;
  existingApus: Apu[];
  materials: Material[];
  equipmentItems: EquipmentItem[];
  laborItems: LaborItem[];
  readOnly: boolean;
  onClose: () => void;
  onSave: (input: ApuInput, existingId?: string) => Promise<void>;
  onDelete?: (apu: Apu) => Promise<void>;
  onDuplicate?: (apu: Apu) => void;
}

interface EditableApuResource extends ApuResourceInput {
  clientKey: string;
  quantityText: string;
  wasteText: string;
}

let apuRowKeyCounter = 0;
const nextApuRowKey = (): string => {
  apuRowKeyCounter += 1;
  return `apu-row-${apuRowKeyCounter}`;
};

const createEmptyResource = (): EditableApuResource => ({
  clientKey: nextApuRowKey(),
  category: 'materiales',
  description: '',
  unit: 'Unid',
  quantity: 1,
  quantityText: '1',
  wastePercent: 0,
  wasteText: '',
  unitPrice: 0,
});

export const ApuEditorModal: React.FC<ApuEditorModalProps> = ({
  open,
  apu,
  duplicateFrom = null,
  existingApus,
  materials,
  equipmentItems,
  laborItems,
  readOnly,
  onClose,
  onSave,
  onDelete,
  onDuplicate,
}) => {
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('Unid');
  const [category, setCategory] = useState('General');
  const [description, setDescription] = useState('');
  const [resources, setResources] = useState<EditableApuResource[]>([createEmptyResource()]);
  const [saving, setSaving] = useState(false);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const existingApusRef = useRef(existingApus);
  existingApusRef.current = existingApus;
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dragStateRef = useRef<{ key: string; startY: number; active: boolean } | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const resourcesRef = useRef(resources);
  resourcesRef.current = resources;

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!open) {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      return;
    }
    if (apu) {
      setName(apu.name);
      setUnit(apu.unit);
      setCategory(apu.category);
      setDescription(apu.description);
      setResources(
        apu.resources.length > 0
          ? apu.resources.map((r) => ({
              clientKey: r.id || nextApuRowKey(),
              id: r.id,
              category: r.category,
              description: r.description,
              unit: r.unit,
              quantity: r.quantity,
              quantityText: r.quantity > 0 ? String(r.quantity) : '',
              wastePercent: r.wastePercent ?? 0,
              wasteText: r.wastePercent && r.wastePercent > 0 ? String(r.wastePercent) : '',
              unitPrice: r.unitPrice,
              materialId: r.materialId ?? null,
              laborItemId: r.laborItemId ?? null,
              equipmentItemId: r.equipmentItemId ?? null,
            }))
          : [createEmptyResource()],
      );
    } else if (duplicateFrom) {
      const draft = buildDuplicatedApuInput(duplicateFrom, existingApusRef.current);
      setName(draft.name);
      setUnit(draft.unit);
      setCategory(draft.category);
      setDescription(draft.description);
      setResources(
        draft.resources.length > 0
          ? draft.resources.map((r) => ({
              clientKey: nextApuRowKey(),
              category: r.category,
              description: r.description,
              unit: r.unit,
              quantity: r.quantity,
              quantityText: r.quantity > 0 ? String(r.quantity) : '',
              wastePercent: r.wastePercent ?? 0,
              wasteText: r.wastePercent && r.wastePercent > 0 ? String(r.wastePercent) : '',
              unitPrice: r.unitPrice,
              materialId: r.materialId ?? null,
              laborItemId: r.laborItemId ?? null,
              equipmentItemId: r.equipmentItemId ?? null,
            }))
          : [createEmptyResource()],
      );
    } else {
      setName('');
      setUnit('Unid');
      setCategory('General');
      setDescription('');
      setResources([createEmptyResource()]);
    }
  }, [open, apu, duplicateFrom]);

  const autoCode = useMemo(() => {
    const otherCodes = existingApus
      .filter((a) => !apu || a.id !== apu.id)
      .map((a) => a.code);
    if (apu) {
      const nextPrefix = normalizeApuCategoryPrefix(category);
      if (apu.code.toUpperCase().startsWith(`APU-${nextPrefix}-`)) {
        return apu.code;
      }
    }
    return generateNextApuCode(category, otherCodes);
  }, [apu, category, existingApus]);

  const unitOptions = useMemo(() => {
    const list: string[] = [...APU_COMMON_UNITS];
    if (unit && !list.includes(unit)) {
      list.unshift(unit);
    }
    return list;
  }, [unit]);

  const materialById = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials],
  );
  const equipmentById = useMemo(
    () => new Map(equipmentItems.map((item) => [item.id, item])),
    [equipmentItems],
  );

  const effectiveResources = useMemo(() => {
    return resources.map((res) => {
      let linkedYield = 0;
      if (res.category === 'materiales' && res.materialId) {
        linkedYield = materialById.get(res.materialId)?.defaultYield ?? 0;
      } else if (res.category === 'equipos' && res.equipmentItemId) {
        linkedYield = equipmentById.get(res.equipmentItemId)?.defaultYield ?? 0;
      }
      const computedQty = calculateApuQuantityFromYield(linkedYield);
      return {
        resource: computedQty !== null ? { ...res, quantity: computedQty } : res,
        linkedYield,
        computedQty,
        isAutoQuantity: computedQty !== null,
      };
    });
  }, [resources, materialById, equipmentById]);

  const liveTotals = calculateApuTotals(effectiveResources.map((entry) => entry.resource));

  const updateResource = (index: number, patch: Partial<EditableApuResource>) => {
    setResources((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    );
  };

  const addResource = () => {
    setResources((prev) => [...prev, createEmptyResource()]);
  };

  const removeResource = (index: number) => {
    setResources((prev) =>
      prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev,
    );
  };

  const startRowDrag = (e: React.PointerEvent, key: string, fromHandle: boolean) => {
    if (readOnly || resourcesRef.current.length <= 1 || e.button !== 0) return;

    if (!fromHandle) {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, button, a, [role="listbox"], [role="option"], [role="combobox"]',
        )
      ) {
        return;
      }
    } else {
      e.preventDefault();
    }

    dragCleanupRef.current?.();
    dragStateRef.current = { key, startY: e.clientY, active: fromHandle };
    if (fromHandle) {
      setDraggingKey(key);
    }

    const handlePointerMove = (ev: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state) return;

      if (!state.active) {
        if (Math.abs(ev.clientY - state.startY) < 5) return;
        state.active = true;
        setDraggingKey(state.key);
      }

      const list = resourcesRef.current;
      const currentIdx = list.findIndex((item) => item.clientKey === state.key);
      if (currentIdx === -1) return;

      let targetIdx = currentIdx;
      for (let i = 0; i < list.length; i += 1) {
        if (i === currentIdx) continue;
        const el = rowRefs.current.get(list[i].clientKey);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (i < currentIdx && ev.clientY < midY) {
          targetIdx = i;
          break;
        }
        if (i > currentIdx && ev.clientY > midY) {
          targetIdx = i;
        }
      }

      if (targetIdx !== currentIdx) {
        setResources((prev) => {
          const liveIdx = prev.findIndex((item) => item.clientKey === state.key);
          if (liveIdx === -1 || liveIdx === targetIdx) return prev;
          return reorderItems(prev, liveIdx, targetIdx);
        });
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      dragStateRef.current = null;
      dragCleanupRef.current = null;
      setDraggingKey(null);
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(
        {
          code: autoCode,
          name,
          unit,
          category,
          description,
          resources: effectiveResources.map(
            ({ resource: { clientKey: _ck, quantityText: _q, wasteText: _w, ...clean } }) => clean,
          ),
        },
        apu?.id,
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        apu
          ? `${readOnly ? 'Detalle APU' : 'Editar APU'} — ${autoCode}`
          : duplicateFrom
            ? `Duplicar APU — ${autoCode}`
            : 'Nuevo APU (Análisis de Precio Unitario)'
      }
      subtitle={
        readOnly
          ? 'Vista de solo lectura. Puedes agregar este APU al armar tus presupuestos.'
          : duplicateFrom
            ? `Copia basada en ${duplicateFrom.code} (${duplicateFrom.name}). Edita el nombre o los recursos y guarda como nuevo APU.`
            : 'El código se genera automáticamente según la categoría (ej. APU-GAS-001).'
      }
      maxWidthClass="max-w-5xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {apu && !readOnly && onDuplicate && (
              <button
                type="button"
                onClick={() => onDuplicate(apu)}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs"
              >
                <CopyPlus className="h-3.5 w-3.5" />
                <span>Duplicar APU</span>
              </button>
            )}
            {apu && !readOnly && onDelete && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`¿Eliminar el APU ${apu.code} (${apu.name})?`)) {
                    void onDelete(apu).then(onClose);
                  }
                }}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs text-[#FF3B30]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Eliminar APU</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="mac-btn-secondary">
              {readOnly ? 'Cerrar' : 'Cancelar'}
            </button>
            {!readOnly && (
              <button
                type="submit"
                form="apu-editor-form"
                disabled={saving}
                className="mac-btn-primary"
              >
                {saving
                  ? 'Guardando…'
                  : apu
                    ? 'Guardar cambios'
                    : duplicateFrom
                      ? 'Guardar copia'
                      : 'Guardar APU'}
              </button>
            )}
          </div>
        </div>
      }
    >
      <form id="apu-editor-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Código automático
            </label>
            <input
              disabled
              className="mac-input font-semibold text-[#5856D6]"
              value={autoCode}
            />
          </div>
          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Nombre de la partida *
            </label>
            <input
              required
              disabled={readOnly}
              className="mac-input"
              placeholder="Ej: Instalación punto eléctrico"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Unidad *</label>
            <MacSelect
              required
              disabled={readOnly}
              value={unit}
              onChange={(val) => setUnit(val)}
              options={unitOptions.map((u) => ({ value: u, label: u }))}
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Categoría</label>
            <input
              disabled={readOnly}
              list="apu-common-categories"
              className="mac-input"
              placeholder="Ej: Gasfitería, Eléctrico"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <datalist id="apu-common-categories">
              {APU_COMMON_CATEGORIES.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">
            Descripción / Especificación técnica
          </label>
          <input
            disabled={readOnly}
            className="mac-input"
            placeholder="Detalle técnico o alcance incluido en esta partida"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {/* Desglose de recursos */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="text-xs font-semibold text-[#1D1D1F]">
              Desglose de recursos (CLP)
            </label>
            {!readOnly && (
              <button
                type="button"
                onClick={addResource}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#007AFF] hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Agregar recurso</span>
              </button>
            )}
          </div>

          <div
            className={`hidden gap-2 px-2 pb-1.5 text-[11px] font-semibold text-[#6E6E73] sm:grid ${
              readOnly
                ? 'grid-cols-[114px_1fr_88px_78px_78px_106px_102px]'
                : 'grid-cols-[24px_114px_1fr_88px_78px_78px_106px_102px]'
            }`}
          >
            {!readOnly && <div aria-hidden="true" />}
            <div>Categoría</div>
            <div>Descripción del recurso</div>
            <div className="text-center">Und.</div>
            <div className="text-right">Cantidad</div>
            <div className="text-right" title="Desperdicio (%)">Desp. (%)</div>
            <div className="text-right">Precio Unit.</div>
            <div className="text-right">Subtotal</div>
          </div>

          <div className="space-y-2">
            {resources.map((res, idx) => {
              const rowSubtotal = liveTotals.resourcesWithSubtotal[idx]?.subtotal ?? 0;
              const entry = effectiveResources[idx];
              const isAutoQuantity = entry?.isAutoQuantity ?? false;
              const computedQty = entry?.computedQty ?? null;
              const linkedYield = entry?.linkedYield ?? 0;
              const isDragging = draggingKey === res.clientKey;
              const resourceUnitOptions: string[] = [...APU_COMMON_UNITS];
              if (res.unit && !resourceUnitOptions.includes(res.unit)) {
                resourceUnitOptions.unshift(res.unit);
              }
              return (
                <div
                  key={res.clientKey}
                  ref={(el) => {
                    if (el) rowRefs.current.set(res.clientKey, el);
                    else rowRefs.current.delete(res.clientKey);
                  }}
                  onPointerDown={(e) => startRowDrag(e, res.clientKey, false)}
                  className={`grid grid-cols-12 items-center gap-2 rounded-xl border p-2 transition ${
                    readOnly
                      ? 'sm:grid-cols-[114px_1fr_88px_78px_78px_106px_102px]'
                      : 'sm:grid-cols-[24px_114px_1fr_88px_78px_78px_106px_102px]'
                  } ${
                    isDragging
                      ? 'z-10 cursor-grabbing select-none border-[#007AFF] bg-[#007AFF]/[0.05] shadow-md ring-2 ring-[#007AFF]/20'
                      : 'border-black/[0.07] bg-[#FAFAFC]'
                  }`}
                >
                  {!readOnly && (
                    <div className="col-span-12 flex items-center gap-1.5 sm:col-span-1 sm:justify-center">
                      <button
                        type="button"
                        disabled={resources.length <= 1}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          startRowDrag(e, res.clientKey, true);
                        }}
                        style={{ touchAction: 'none' }}
                        className="flex h-7 w-6 cursor-grab items-center justify-center rounded-md text-[#8E8E93] transition hover:bg-black/5 hover:text-[#1D1D1F] active:cursor-grabbing disabled:cursor-default disabled:opacity-35"
                        title="Mantén presionado y desliza hacia arriba o abajo para reordenar"
                        aria-label="Reordenar recurso"
                      >
                        <GripVertical className="h-4 w-4" />
                      </button>
                      <span className="text-[10px] font-semibold text-[#6E6E73] sm:hidden">
                        Ítem #{idx + 1}
                      </span>
                    </div>
                  )}
                  <div className="col-span-12 sm:col-span-1">
                    <MacSelect
                      size="sm"
                      disabled={readOnly}
                      value={res.category}
                      onChange={(val) => {
                        const nextCategory = val as ApuResourceCategory;
                        updateResource(idx, {
                          category: nextCategory,
                          materialId: nextCategory === 'materiales' ? res.materialId : null,
                          equipmentItemId:
                            nextCategory === 'equipos' ? res.equipmentItemId : null,
                          laborItemId:
                            nextCategory === 'mano_obra' || nextCategory === 'otros'
                              ? res.laborItemId
                              : null,
                        });
                      }}
                      options={APU_RESOURCE_CATEGORY_ORDER.map((cat) => ({
                        value: cat,
                        label: APU_RESOURCE_CATEGORY_LABELS[cat],
                      }))}
                    />
                  </div>
                  <div className="col-span-12 sm:col-span-1">
                    {res.category === 'materiales' && !readOnly ? (
                      <MaterialAutocompleteInput
                        value={res.description}
                        materials={materials}
                        linkedMaterialId={res.materialId}
                        disabled={readOnly}
                        placeholder="Buscar material guardado o escribir…"
                        onChange={(nextDescription) =>
                          updateResource(idx, {
                            description: nextDescription,
                            materialId: null,
                          })
                        }
                        onSelectMaterial={(mat) => {
                          const autoQty = calculateApuQuantityFromYield(mat.defaultYield);
                          updateResource(idx, {
                            description: mat.name,
                            unit: mat.unit,
                            quantity: autoQty !== null ? autoQty : 0,
                            quantityText: autoQty !== null ? String(autoQty) : '',
                            unitPrice: mat.unitPrice,
                            materialId: mat.id,
                            equipmentItemId: null,
                            laborItemId: null,
                          });
                        }}
                      />
                    ) : res.category === 'equipos' && !readOnly ? (
                      <EquipmentAutocompleteInput
                        value={res.description}
                        equipmentItems={equipmentItems}
                        linkedEquipmentItemId={res.equipmentItemId}
                        disabled={readOnly}
                        placeholder="Buscar equipo guardado o escribir…"
                        onChange={(nextDescription) =>
                          updateResource(idx, {
                            description: nextDescription,
                            equipmentItemId: null,
                          })
                        }
                        onSelectEquipmentItem={(item) => {
                          const autoQty = calculateApuQuantityFromYield(item.defaultYield);
                          updateResource(idx, {
                            description: item.name,
                            unit: item.unit,
                            quantity: autoQty !== null ? autoQty : 0,
                            quantityText: autoQty !== null ? String(autoQty) : '',
                            unitPrice: item.unitPrice,
                            equipmentItemId: item.id,
                            materialId: null,
                            laborItemId: null,
                          });
                        }}
                      />
                    ) : (res.category === 'mano_obra' || res.category === 'otros') && !readOnly ? (
                      <LaborAutocompleteInput
                        value={res.description}
                        laborItems={laborItems}
                        categoryFilter={res.category === 'otros' ? 'servicios' : 'mano_obra'}
                        linkedLaborItemId={res.laborItemId}
                        disabled={readOnly}
                        onChange={(nextDescription) =>
                          updateResource(idx, {
                            description: nextDescription,
                            laborItemId: null,
                          })
                        }
                        onSelectLaborItem={(item) =>
                          updateResource(idx, {
                            description: item.name,
                            unit: item.unit,
                            quantity: res.quantity > 0 ? res.quantity : 0,
                            quantityText: res.quantity > 0 ? res.quantityText : '',
                            unitPrice: item.unitPrice > 0 ? item.unitPrice : res.unitPrice,
                            laborItemId: item.id,
                            materialId: null,
                            equipmentItemId: null,
                          })
                        }
                      />
                    ) : (
                      <input
                        disabled={readOnly}
                        className="mac-input !py-1.5 text-xs"
                        placeholder="Material, mano de obra o equipo"
                        value={res.description}
                        onChange={(e) => updateResource(idx, { description: e.target.value })}
                      />
                    )}
                  </div>
                  <div className="col-span-3 sm:col-span-1">
                    <label className="mb-1 block text-[10px] font-semibold text-[#6E6E73] sm:hidden">
                      Und.
                    </label>
                    <MacSelect
                      size="sm"
                      disabled={readOnly}
                      value={res.unit}
                      onChange={(val) => updateResource(idx, { unit: val })}
                      options={resourceUnitOptions.map((u) => ({ value: u, label: u }))}
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-1">
                    <label className="mb-1 block text-[10px] font-semibold text-[#6E6E73] sm:hidden">
                      Cantidad
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      disabled={readOnly || isAutoQuantity}
                      className="mac-input !py-1.5 text-right text-xs"
                      placeholder="0,000"
                      title={
                        isAutoQuantity
                          ? `Calculado automáticamente: 1 / ${linkedYield}`
                          : 'Ingresa la cantidad (hasta 3 decimales)'
                      }
                      value={
                        isAutoQuantity
                          ? computedQty !== null
                            ? String(computedQty)
                            : ''
                          : res.quantityText
                      }
                      onChange={(e) => {
                        const sanitized = sanitizeDecimalInput(e.target.value, 3);
                        if (sanitized === null) return;
                        updateResource(idx, {
                          quantityText: sanitized,
                          quantity: parseDecimalInput(sanitized, 3),
                        });
                      }}
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-1">
                    <label className="mb-1 block text-[10px] font-semibold text-[#6E6E73] sm:hidden">
                      Desp. (%)
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={readOnly}
                        className="mac-input !py-1.5 pr-5 text-right text-xs"
                        placeholder="0"
                        title="Porcentaje de desperdicio que se suma al subtotal"
                        value={res.wasteText}
                        onChange={(e) => {
                          const sanitized = sanitizeDecimalInput(e.target.value, 2);
                          if (sanitized === null) return;
                          updateResource(idx, {
                            wasteText: sanitized,
                            wastePercent: parseDecimalInput(sanitized, 2),
                          });
                        }}
                      />
                      <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-[#8E8E93]">
                        %
                      </span>
                    </div>
                  </div>
                  <div className="col-span-3 sm:col-span-1">
                    <label className="mb-1 block text-[10px] font-semibold text-[#6E6E73] sm:hidden">
                      Precio Unit.
                    </label>
                    <CurrencyInput
                      emptyWhenZero
                      min={0}
                      placeholder="0"
                      disabled={readOnly}
                      className="mac-input !py-1.5 text-right text-xs"
                      value={res.unitPrice}
                      onValueChange={(num) => updateResource(idx, { unitPrice: num ?? 0 })}
                    />
                  </div>
                  <div className="col-span-12 flex items-center justify-end gap-1 sm:col-span-1">
                    <span className="text-xs font-semibold text-[#1D1D1F]">
                      {formatCLP(rowSubtotal)}
                    </span>
                    {!readOnly && resources.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeResource(idx)}
                        className="rounded-md p-1 text-[#8E8E93] hover:bg-black/5 hover:text-[#FF3B30]"
                        title="Quitar recurso"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Resumen de costos del APU */}
        <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-black/[0.07] bg-[#F5F5F7] p-3.5 text-xs sm:grid-cols-5">
          <div>
            <span className="block text-[10px] font-semibold uppercase text-[#6E6E73]">
              Materiales
            </span>
            <span className="font-semibold text-[#1D1D1F]">
              {formatCLP(liveTotals.materialsTotal)}
            </span>
          </div>
          <div>
            <span className="block text-[10px] font-semibold uppercase text-[#6E6E73]">
              Mano de obra
            </span>
            <span className="font-semibold text-[#1D1D1F]">
              {formatCLP(liveTotals.laborTotal)}
            </span>
          </div>
          <div>
            <span className="block text-[10px] font-semibold uppercase text-[#6E6E73]">
              Equipos
            </span>
            <span className="font-semibold text-[#1D1D1F]">
              {formatCLP(liveTotals.equipmentTotal)}
            </span>
          </div>
          <div>
            <span className="block text-[10px] font-semibold uppercase text-[#6E6E73]">
              Otros
            </span>
            <span className="font-semibold text-[#1D1D1F]">
              {formatCLP(liveTotals.otherTotal)}
            </span>
          </div>
          <div className="col-span-2 border-t border-black/10 pt-2 sm:col-span-1 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0">
            <span className="block text-[10px] font-semibold uppercase text-[#007AFF]">
              Precio Unit. APU
            </span>
            <span className="text-base font-bold text-[#007AFF]">
              {formatCLP(liveTotals.unitPrice)}
            </span>
          </div>
        </div>
      </form>
    </Modal>
  );
};

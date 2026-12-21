import React, { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { APU_COMMON_UNITS } from '@/domain/apuCalculator';
import {
  generateNextLaborCode,
  getLaborCodePrefix,
  LABOR_CATEGORY_LABELS,
  LABOR_CATEGORY_ORDER,
} from '@/domain/laborHelpers';
import type { LaborCategory, LaborItem, LaborItemInput } from '@/domain/types';
import { Modal } from './Modal';

interface LaborEditorModalProps {
  open: boolean;
  laborItem: LaborItem | null;
  existingItems: LaborItem[];
  readOnly: boolean;
  onClose: () => void;
  onSave: (input: LaborItemInput, existingId?: string) => Promise<void>;
  onDelete?: (item: LaborItem) => Promise<void>;
}

export const LaborEditorModal: React.FC<LaborEditorModalProps> = ({
  open,
  laborItem,
  existingItems,
  readOnly,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<LaborCategory>('mano_obra');
  const [unit, setUnit] = useState('hr');
  const [defaultYieldText, setDefaultYieldText] = useState('');
  const [unitPriceText, setUnitPriceText] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (laborItem) {
      setName(laborItem.name);
      setCategory(laborItem.category);
      setUnit(laborItem.unit);
      setDefaultYieldText(laborItem.defaultYield ? String(laborItem.defaultYield) : '');
      setUnitPriceText(laborItem.unitPrice > 0 ? String(laborItem.unitPrice) : '');
      setNotes(laborItem.notes);
    } else {
      setName('');
      setCategory('mano_obra');
      setUnit('hr');
      setDefaultYieldText('');
      setUnitPriceText('');
      setNotes('');
    }
  }, [open, laborItem]);

  const autoCode = useMemo(() => {
    const otherCodes = existingItems
      .filter((item) => !laborItem || item.id !== laborItem.id)
      .map((item) => item.code);
    if (laborItem) {
      const nextPrefix = getLaborCodePrefix(category);
      if (laborItem.code.toUpperCase().startsWith(`${nextPrefix}-`)) {
        return laborItem.code;
      }
    }
    return generateNextLaborCode(category, otherCodes);
  }, [laborItem, category, existingItems]);

  const unitOptions = useMemo(() => {
    const list: string[] = [...APU_COMMON_UNITS];
    if (unit && !list.includes(unit)) {
      list.unshift(unit);
    }
    return list;
  }, [unit]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedPrice = unitPriceText.trim() === '' ? 0 : Number(unitPriceText);
      const parsedYield = defaultYieldText.trim() === '' ? 1 : Number(defaultYieldText);
      await onSave(
        {
          name,
          category,
          unit,
          defaultYield: Number.isFinite(parsedYield) && parsedYield >= 0 ? parsedYield : 1,
          unitPrice: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0,
          notes,
        },
        laborItem?.id,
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
        laborItem
          ? `${readOnly ? 'Detalle' : 'Editar'} — ${autoCode}`
          : 'Nueva Mano de Obra o Servicio'
      }
      subtitle={
        readOnly
          ? 'Vista de solo lectura. Puedes buscar y usar este registro al armar APUs.'
          : 'Registra especialidades de mano de obra y servicios con su unidad de medida y categoría.'
      }
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {laborItem && !readOnly && onDelete && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`¿Eliminar ${laborItem.code} (${laborItem.name})?`)) {
                    void onDelete(laborItem).then(onClose);
                  }
                }}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs text-[#FF3B30]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Eliminar</span>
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
                form="labor-editor-form"
                disabled={saving}
                className="mac-btn-primary !bg-[#D97706] hover:!bg-[#B45309]"
              >
                {saving ? 'Guardando…' : laborItem ? 'Guardar cambios' : 'Guardar registro'}
              </button>
            )}
          </div>
        </div>
      }
    >
      <form id="labor-editor-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Código automático
            </label>
            <input disabled className="mac-input font-semibold text-[#B45309]" value={autoCode} />
          </div>
          <div className="sm:col-span-8">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Nombre de la mano de obra o servicio *
            </label>
            <input
              required
              disabled={readOnly}
              className="mac-input"
              placeholder={
                category === 'servicios'
                  ? 'Ej: Certificación SEC TE1, Flete en camión'
                  : 'Ej: Maestro Eléctrico SEC, Gasfiter, Pintor'
              }
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-7">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Categoría *</label>
            <div className="grid grid-cols-2 rounded-[10px] bg-black/[0.055] p-1">
              {LABOR_CATEGORY_ORDER.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    disabled={readOnly}
                    onClick={() => setCategory(cat)}
                    className={`rounded-[8px] py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-white text-[#B45309] shadow-sm'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    } disabled:cursor-not-allowed disabled:opacity-70`}
                  >
                    {LABOR_CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sm:col-span-5">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Unidad de medida *
            </label>
            <select
              required
              disabled={readOnly}
              className="mac-input"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            >
              {unitOptions.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-3.5">
          <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
            Datos de referencia (opcionales)
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Precio Unitario CLP
              </label>
              <input
                type="number"
                min={0}
                step="1"
                disabled={readOnly}
                className="mac-input text-right"
                placeholder="Opcional"
                value={unitPriceText}
                onChange={(e) => setUnitPriceText(e.target.value)}
              />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Rendimiento</label>
              <input
                type="number"
                min={0}
                step="0.01"
                disabled={readOnly}
                className="mac-input text-right"
                placeholder="Opcional"
                value={defaultYieldText}
                onChange={(e) => setDefaultYieldText(e.target.value)}
              />
            </div>
            <div className="sm:col-span-5">
              <label className="mb-1 block text-xs font-medium text-[#48484A]">Notas</label>
              <input
                disabled={readOnly}
                className="mac-input"
                placeholder="Ej: Incluye traslado o herramienta básica"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
};

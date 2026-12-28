import React, { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  APU_COMMON_CATEGORIES,
  APU_COMMON_UNITS,
  normalizeApuCategoryPrefix,
} from '@/domain/apuCalculator';
import { generateNextEquipmentCode } from '@/domain/equipmentHelpers';
import type { EquipmentItem, EquipmentItemInput } from '@/domain/types';
import { CurrencyInput } from './CurrencyInput';
import { MacSelect } from './MacSelect';
import { Modal } from './Modal';

interface EquipmentEditorModalProps {
  open: boolean;
  equipmentItem: EquipmentItem | null;
  existingItems: EquipmentItem[];
  readOnly: boolean;
  onClose: () => void;
  onSave: (input: EquipmentItemInput, existingId?: string) => Promise<void>;
  onDelete?: (item: EquipmentItem) => Promise<void>;
}

export const EquipmentEditorModal: React.FC<EquipmentEditorModalProps> = ({
  open,
  equipmentItem,
  existingItems,
  readOnly,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('Unid');
  const [defaultYieldText, setDefaultYieldText] = useState('');
  const [unitPriceText, setUnitPriceText] = useState('');
  const [category, setCategory] = useState('General');
  const [supplier, setSupplier] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (equipmentItem) {
      setName(equipmentItem.name);
      setUnit(equipmentItem.unit);
      setDefaultYieldText(
        equipmentItem.defaultYield > 0 ? String(equipmentItem.defaultYield) : '',
      );
      setUnitPriceText(String(equipmentItem.unitPrice));
      setCategory(equipmentItem.category);
      setSupplier(equipmentItem.supplier);
      setNotes(equipmentItem.notes);
    } else {
      setName('');
      setUnit('Unid');
      setDefaultYieldText('');
      setUnitPriceText('');
      setCategory('General');
      setSupplier('');
      setNotes('');
    }
  }, [open, equipmentItem]);

  const autoCode = useMemo(() => {
    const otherCodes = existingItems
      .filter((item) => !equipmentItem || item.id !== equipmentItem.id)
      .map((item) => item.code);
    if (equipmentItem) {
      const nextPrefix = normalizeApuCategoryPrefix(category);
      if (equipmentItem.code.toUpperCase().startsWith(`EQP-${nextPrefix}-`)) {
        return equipmentItem.code;
      }
    }
    return generateNextEquipmentCode(category, otherCodes);
  }, [equipmentItem, category, existingItems]);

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
      const parsedPrice = Number(unitPriceText);
      const parsedYield = defaultYieldText.trim() === '' ? 0 : Number(defaultYieldText);
      await onSave(
        {
          name,
          unit,
          defaultYield: Number.isFinite(parsedYield) && parsedYield >= 0 ? parsedYield : 0,
          unitPrice: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0,
          category,
          supplier,
          notes,
        },
        equipmentItem?.id,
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
        equipmentItem
          ? `${readOnly ? 'Detalle Equipo' : 'Editar Equipo / Herramienta'} — ${autoCode}`
          : 'Nuevo Equipo o Herramienta'
      }
      subtitle={
        readOnly
          ? 'Vista de solo lectura. Puedes buscar y usar este equipo al armar APUs.'
          : 'Guarda equipos y herramientas con su unidad y precio CLP para autocompletarlos al crear APUs.'
      }
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {equipmentItem && !readOnly && onDelete && (
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      `¿Eliminar el equipo ${equipmentItem.code} (${equipmentItem.name})?`,
                    )
                  ) {
                    void onDelete(equipmentItem).then(onClose);
                  }
                }}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs text-[#FF3B30]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Eliminar equipo</span>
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
                form="equipment-editor-form"
                disabled={saving}
                className="mac-btn-primary !bg-[#0284C7] hover:!bg-[#0369A1]"
              >
                {saving
                  ? 'Guardando…'
                  : equipmentItem
                    ? 'Guardar cambios'
                    : 'Guardar equipo'}
              </button>
            )}
          </div>
        </div>
      }
    >
      <form id="equipment-editor-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Código automático
            </label>
            <input
              disabled
              className="mac-input font-semibold text-[#0369A1]"
              value={autoCode}
            />
          </div>
          <div className="sm:col-span-8">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Nombre del equipo o herramienta *
            </label>
            <input
              required
              disabled={readOnly}
              className="mac-input"
              placeholder="Ej: Esmeril angular 4.5 pulgadas o Andamio tubular"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-3">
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
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Rendimiento
            </label>
            <input
              type="number"
              min={0}
              step="any"
              disabled={readOnly}
              className="mac-input text-right"
              placeholder="Sin rend."
              value={defaultYieldText}
              onChange={(e) => setDefaultYieldText(e.target.value)}
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Precio Unitario (CLP) *
            </label>
            <CurrencyInput
              required
              min={0}
              disabled={readOnly}
              className="mac-input text-right"
              placeholder="0"
              value={unitPriceText}
              onValueChange={(_, raw) => setUnitPriceText(raw)}
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Categoría</label>
            <input
              disabled={readOnly}
              list="equipment-common-categories"
              className="mac-input"
              placeholder="Ej: Eléctrico, Obras civiles"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <datalist id="equipment-common-categories">
              {APU_COMMON_CATEGORIES.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Proveedor / Marca
            </label>
            <input
              disabled={readOnly}
              className="mac-input"
              placeholder="Ej: Makita, Arriendo Maquinarias Sur"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Notas / Observaciones
            </label>
            <input
              disabled={readOnly}
              className="mac-input"
              placeholder="Detalle adicional o condiciones de uso"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
      </form>
    </Modal>
  );
};

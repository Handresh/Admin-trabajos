import React, { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  APU_COMMON_CATEGORIES,
  APU_COMMON_UNITS,
  normalizeApuCategoryPrefix,
} from '@/domain/apuCalculator';
import { generateNextMaterialCode } from '@/domain/materialHelpers';
import type { Material, MaterialInput } from '@/domain/types';
import { CurrencyInput } from './CurrencyInput';
import { MacSelect } from './MacSelect';
import { Modal } from './Modal';

interface MaterialEditorModalProps {
  open: boolean;
  material: Material | null;
  existingMaterials: Material[];
  readOnly: boolean;
  onClose: () => void;
  onSave: (input: MaterialInput, existingId?: string) => Promise<void>;
  onDelete?: (material: Material) => Promise<void>;
}

export const MaterialEditorModal: React.FC<MaterialEditorModalProps> = ({
  open,
  material,
  existingMaterials,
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
    if (material) {
      setName(material.name);
      setUnit(material.unit);
      setDefaultYieldText(material.defaultYield > 0 ? String(material.defaultYield) : '');
      setUnitPriceText(String(material.unitPrice));
      setCategory(material.category);
      setSupplier(material.supplier);
      setNotes(material.notes);
    } else {
      setName('');
      setUnit('Unid');
      setDefaultYieldText('');
      setUnitPriceText('');
      setCategory('General');
      setSupplier('');
      setNotes('');
    }
  }, [open, material]);

  const autoCode = useMemo(() => {
    const otherCodes = existingMaterials
      .filter((m) => !material || m.id !== material.id)
      .map((m) => m.code);
    if (material) {
      const nextPrefix = normalizeApuCategoryPrefix(category);
      if (material.code.toUpperCase().startsWith(`MAT-${nextPrefix}-`)) {
        return material.code;
      }
    }
    return generateNextMaterialCode(category, otherCodes);
  }, [material, category, existingMaterials]);

  const unitOptions = useMemo(() => {
    const list: string[] = [...APU_COMMON_UNITS];
    if (unit && !list.includes(unit)) {
      list.unshift(unit);
    }
    return list;
  }, [unit]);

  const categoryOptions = useMemo(() => {
    const list: string[] = [...APU_COMMON_CATEGORIES];
    const seen = new Set(list.map((c) => c.toLowerCase()));
    for (const existing of existingMaterials) {
      const cat = existing.category?.trim();
      if (cat && !seen.has(cat.toLowerCase())) {
        seen.add(cat.toLowerCase());
        list.push(cat);
      }
    }
    const current = category.trim();
    if (current && !seen.has(current.toLowerCase())) {
      list.unshift(current);
    }
    return list;
  }, [category, existingMaterials]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedPrice = Number(unitPriceText);
      const parsedYield =
        defaultYieldText.trim() === '' ? 0 : Number(defaultYieldText);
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
        material?.id,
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
        material
          ? `${readOnly ? 'Detalle Material' : 'Editar Material'} — ${autoCode}`
          : 'Nuevo Material'
      }
      subtitle={
        readOnly
          ? 'Vista de solo lectura. Puedes buscar y usar este material al armar APUs.'
          : 'Guarda materiales con su unidad y precio CLP para autocompletarlos al crear APUs.'
      }
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {material && !readOnly && onDelete && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`¿Eliminar el material ${material.code} (${material.name})?`)) {
                    void onDelete(material).then(onClose);
                  }
                }}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs text-[#FF3B30]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Eliminar material</span>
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
                form="material-editor-form"
                disabled={saving}
                className="mac-btn-primary !bg-[#0D9488] hover:!bg-[#0F766E]"
              >
                {saving ? 'Guardando…' : material ? 'Guardar cambios' : 'Guardar material'}
              </button>
            )}
          </div>
        </div>
      }
    >
      <form id="material-editor-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Código automático
            </label>
            <input
              disabled
              className="mac-input font-semibold text-[#0F766E]"
              value={autoCode}
            />
          </div>
          <div className="sm:col-span-8">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Nombre del material *
            </label>
            <input
              required
              disabled={readOnly}
              className="mac-input"
              placeholder="Ej: Cable libre de halógeno EVA 2.5mm"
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
            <MacSelect
              required
              disabled={readOnly}
              value={category}
              onChange={(val) => setCategory(val)}
              options={categoryOptions.map((cat) => ({ value: cat, label: cat }))}
            />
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
              placeholder="Ej: Sodimac, Dartel, Nibsa"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Notas</label>
            <input
              disabled={readOnly}
              className="mac-input"
              placeholder="Observación breve o formato de compra"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
      </form>
    </Modal>
  );
};

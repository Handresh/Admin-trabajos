import React, { useEffect, useState } from 'react';
import {
  generateNextStockCode,
  getStockCodePrefix,
  STOCK_CATEGORY_LABELS,
  STOCK_CATEGORY_ORDER,
  STOCK_COMMON_UNITS,
} from '@/domain/logisticsHelpers';
import type { StockCategory, StockItem, StockItemInput } from '@/domain/types';
import { Modal } from './Modal';

interface StockItemEditorModalProps {
  open: boolean;
  onClose: () => void;
  editingItem: StockItem | null;
  existingItems: StockItem[];
  onSave: (input: StockItemInput, editingId?: string) => Promise<void>;
}

export const StockItemEditorModal: React.FC<StockItemEditorModalProps> = ({
  open,
  onClose,
  editingItem,
  existingItems,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<StockCategory>('materiales');
  const [unit, setUnit] = useState<string>('Unid');
  const [quantity, setQuantity] = useState('0');
  const [minStock, setMinStock] = useState('0');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setName(editingItem.name);
      setCategory(editingItem.category);
      setUnit(editingItem.unit);
      setQuantity(String(editingItem.quantity));
      setMinStock(String(editingItem.minStock));
      setLocation(editingItem.location);
      setNotes(editingItem.notes);
    } else {
      setName('');
      setCategory('materiales');
      setUnit('Unid');
      setQuantity('0');
      setMinStock('0');
      setLocation('');
      setNotes('');
    }
  }, [editingItem, open]);

  const previewCode = (() => {
    const nextPrefix = getStockCodePrefix(category);
    if (editingItem && editingItem.code.toUpperCase().startsWith(`${nextPrefix}-`)) {
      return editingItem.code;
    }
    const otherCodes = existingItems
      .filter((item) => item.id !== editingItem?.id)
      .map((item) => item.code);
    return generateNextStockCode(category, otherCodes);
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(
        {
          name,
          category,
          unit,
          quantity: Number(quantity) || 0,
          minStock: Number(minStock) || 0,
          location,
          notes,
        },
        editingItem?.id,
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
      title={editingItem ? `Editar ítem ${editingItem.code}` : 'Nuevo ítem de stock'}
      subtitle="Agrega materiales, EPP o herramientas al inventario de bodega"
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-2.5">
          <span className="text-xs font-medium text-[#6E6E73]">Código automático</span>
          <span className="rounded-md bg-[#007AFF]/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#007AFF]">
            {previewCode}
          </span>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#48484A]">Categoría *</label>
          <div className="grid grid-cols-3 gap-1.5 rounded-[11px] bg-black/[0.055] p-1">
            {STOCK_CATEGORY_ORDER.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-[8px] px-2.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-white text-[#1D1D1F] shadow-sm'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  {STOCK_CATEGORY_LABELS[cat]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Nombre del insumo *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Casco dieléctrico, Cable EVA 2.5mm…"
              className="mac-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Unidad *</label>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="mac-input"
            >
              {STOCK_COMMON_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
              {!STOCK_COMMON_UNITS.includes(unit as (typeof STOCK_COMMON_UNITS)[number]) && (
                <option value={unit}>{unit}</option>
              )}
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Cantidad actual *
            </label>
            <input
              type="number"
              min="0"
              step="any"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="mac-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Stock mínimo (alerta)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              className="mac-input"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">
            Ubicación en bodega
          </label>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Ej: Bodega Central - Estante A2"
            className="mac-input"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">
            Notas / Especificaciones
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Marca, talla, certificación, observaciones…"
            className="mac-input resize-none"
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-black/[0.06] pt-4">
          <button type="button" onClick={onClose} className="mac-btn-secondary">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="mac-btn-primary">
            {saving ? 'Guardando…' : editingItem ? 'Guardar cambios' : 'Agregar al stock'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

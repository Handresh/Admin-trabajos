import React, { useEffect, useState } from 'react';
import {
  FINANCE_DOCUMENT_TYPE_LABELS,
  FINANCE_EXPENSE_CATEGORIES,
  FINANCE_PAYMENT_METHOD_LABELS,
} from '@/domain/financeHelpers';
import type {
  FinanceDocumentType,
  FinancePaymentMethod,
  FinanceRecurringExpense,
  FinanceRecurringExpenseInput,
} from '@/domain/types';
import { Modal } from './Modal';

interface FinanceRecurringModalProps {
  open: boolean;
  onClose: () => void;
  editingItem: FinanceRecurringExpense | null;
  onSave: (input: FinanceRecurringExpenseInput, editingId?: string) => Promise<void>;
}

export const FinanceRecurringModal: React.FC<FinanceRecurringModalProps> = ({
  open,
  onClose,
  editingItem,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('arriendo');
  const [amount, setAmount] = useState('');
  const [dayOfMonth, setDayOfMonth] = useState('5');
  const [paymentMethod, setPaymentMethod] = useState<FinancePaymentMethod>('transferencia');
  const [documentType, setDocumentType] = useState<FinanceDocumentType>('factura');
  const [counterparty, setCounterparty] = useState('');
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setName(editingItem.name);
      setCategory(editingItem.category);
      setAmount(String(editingItem.amount));
      setDayOfMonth(String(editingItem.dayOfMonth));
      setPaymentMethod(editingItem.paymentMethod);
      setDocumentType(editingItem.documentType);
      setCounterparty(editingItem.counterparty);
      setActive(editingItem.active);
      setNotes(editingItem.notes);
    } else {
      setName('');
      setCategory('arriendo');
      setAmount('');
      setDayOfMonth('5');
      setPaymentMethod('transferencia');
      setDocumentType('factura');
      setCounterparty('');
      setActive(true);
      setNotes('');
    }
  }, [editingItem, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(
        {
          name,
          category,
          amount: Number(amount) || 0,
          dayOfMonth: Number(dayOfMonth) || 5,
          paymentMethod,
          documentType,
          counterparty,
          active,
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
      title={editingItem ? 'Editar gasto fijo mensual' : 'Nuevo gasto fijo mensual'}
      subtitle="Plantilla recurrente para cargar costos fijos con un clic cada mes"
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">Nombre *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej: Arriendo bodega, Contador, Internet fibra…"
            className="mac-input"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Categoría</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mac-input"
            >
              {FINANCE_EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Monto mensual CLP *
            </label>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mac-input"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Día (1-28) *</label>
            <input
              type="number"
              min="1"
              max="28"
              required
              value={dayOfMonth}
              onChange={(e) => setDayOfMonth(e.target.value)}
              className="mac-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Medio de pago</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as FinancePaymentMethod)}
              className="mac-input"
            >
              {(Object.keys(FINANCE_PAYMENT_METHOD_LABELS) as FinancePaymentMethod[]).map((pm) => (
                <option key={pm} value={pm}>
                  {FINANCE_PAYMENT_METHOD_LABELS[pm]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Documento</label>
            <select
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value as FinanceDocumentType)}
              className="mac-input"
            >
              {(Object.keys(FINANCE_DOCUMENT_TYPE_LABELS) as FinanceDocumentType[]).map((dt) => (
                <option key={dt} value={dt}>
                  {FINANCE_DOCUMENT_TYPE_LABELS[dt]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">Proveedor</label>
          <input
            type="text"
            value={counterparty}
            onChange={(e) => setCounterparty(e.target.value)}
            placeholder="Nombre o razón social"
            className="mac-input"
          />
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-[#1D1D1F]">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="h-4 w-4 rounded border-black/20 text-[#007AFF]"
          />
          <span>Gasto fijo activo (se incluye en el cálculo de punto de equilibrio)</span>
        </label>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">Notas</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mac-input resize-none"
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-black/[0.06] pt-4">
          <button type="button" onClick={onClose} className="mac-btn-secondary">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="mac-btn-primary">
            {saving ? 'Guardando…' : editingItem ? 'Guardar cambios' : 'Crear gasto fijo'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

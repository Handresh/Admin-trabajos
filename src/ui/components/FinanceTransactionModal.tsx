import React, { useEffect, useState } from 'react';
import { formatCLP } from '@/domain/currency';
import {
  calculateTaxBreakdown,
  FINANCE_DOCUMENT_TYPE_LABELS,
  FINANCE_EXPENSE_CATEGORIES,
  FINANCE_INCOME_CATEGORIES,
  FINANCE_PAYMENT_METHOD_LABELS,
  FINANCE_TX_TYPE_LABELS,
  FINANCE_WITHDRAWAL_CATEGORIES,
} from '@/domain/financeHelpers';
import type {
  FinanceDocumentType,
  FinancePaymentMethod,
  FinanceTransaction,
  FinanceTransactionInput,
  FinanceTransactionType,
  Project,
} from '@/domain/types';
import { Modal } from './Modal';

interface FinanceTransactionModalProps {
  open: boolean;
  onClose: () => void;
  editingTx: FinanceTransaction | null;
  defaultTxType?: FinanceTransactionType;
  defaultCategory?: string;
  projects: Project[];
  onSave: (input: FinanceTransactionInput, editingId?: string) => Promise<void>;
}

function getCategoriesForType(txType: FinanceTransactionType) {
  if (txType === 'ingreso') return FINANCE_INCOME_CATEGORIES;
  if (txType === 'retiro_socio') return FINANCE_WITHDRAWAL_CATEGORIES;
  return FINANCE_EXPENSE_CATEGORIES;
}

export const FinanceTransactionModal: React.FC<FinanceTransactionModalProps> = ({
  open,
  onClose,
  editingTx,
  defaultTxType = 'egreso',
  defaultCategory,
  projects,
  onSave,
}) => {
  const [txType, setTxType] = useState<FinanceTransactionType>(defaultTxType);
  const [category, setCategory] = useState<string>('arriendo');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<FinancePaymentMethod>('transferencia');
  const [documentType, setDocumentType] = useState<FinanceDocumentType>('factura');
  const [documentRef, setDocumentRef] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [projectId, setProjectId] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingTx) {
      setTxType(editingTx.txType);
      setCategory(editingTx.category);
      setDescription(editingTx.description);
      setAmount(String(editingTx.amount));
      setTxDate(editingTx.txDate);
      setPaymentMethod(editingTx.paymentMethod);
      setDocumentType(editingTx.documentType);
      setDocumentRef(editingTx.documentRef);
      setCounterparty(editingTx.counterparty);
      setProjectId(editingTx.projectId ?? '');
      setNotes(editingTx.notes);
    } else {
      const cats = getCategoriesForType(defaultTxType);
      const initialCategory =
        defaultCategory && cats.some((cat) => cat.value === defaultCategory)
          ? defaultCategory
          : cats[0].value;
      setTxType(defaultTxType);
      setCategory(initialCategory);
      setDescription('');
      setAmount('');
      setTxDate(new Date().toISOString().slice(0, 10));
      setPaymentMethod('transferencia');
      setDocumentType(
        defaultTxType === 'retiro_socio' || initialCategory === 'abono_proyecto'
          ? 'sin_documento'
          : 'factura',
      );
      setDocumentRef('');
      setCounterparty('');
      setProjectId('');
      setNotes('');
    }
  }, [defaultCategory, defaultTxType, editingTx, open]);

  const categories = getCategoriesForType(txType);
  const isProjectAdvance = txType === 'ingreso' && category === 'abono_proyecto';
  const numericAmount = Number(amount) || 0;
  const taxPreview = calculateTaxBreakdown(numericAmount, documentType, 19, false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(
        {
          txType,
          category,
          description,
          amount: numericAmount,
          txDate,
          paymentMethod,
          documentType,
          documentRef,
          netAmount: taxPreview.netAmount,
          taxAmount: taxPreview.taxAmount,
          counterparty,
          projectId: projectId || null,
          notes,
        },
        editingTx?.id,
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
      title={editingTx ? 'Editar movimiento financiero' : 'Nuevo movimiento de empresa'}
      subtitle="Registra gastos generales, otros ingresos o retiros de socios"
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-3 gap-1.5 rounded-[11px] bg-black/[0.055] p-1">
          {(['egreso', 'ingreso', 'retiro_socio'] as FinanceTransactionType[]).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => {
                setTxType(type);
                setCategory(getCategoriesForType(type)[0].value);
                if (type === 'retiro_socio') setDocumentType('sin_documento');
              }}
              className={`rounded-[8px] px-2.5 py-1.5 text-xs font-semibold transition ${
                txType === type
                  ? 'bg-white text-[#1D1D1F] shadow-sm'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              {FINANCE_TX_TYPE_LABELS[type]}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Categoría *</label>
            <select
              value={category}
              onChange={(e) => {
                const nextCategory = e.target.value;
                setCategory(nextCategory);
                if (!editingTx && nextCategory === 'abono_proyecto') {
                  setDocumentType('sin_documento');
                }
              }}
              className="mac-input"
            >
              {categories.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Fecha *</label>
            <input
              type="date"
              required
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="mac-input"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">Descripción *</label>
          <input
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ej: Arriendo oficina, honorarios contador, retiro mensual…"
            className="mac-input"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Monto total (CLP) *
            </label>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Ej: 250000"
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
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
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
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              N° Documento / Folio
            </label>
            <input
              type="text"
              value={documentRef}
              onChange={(e) => setDocumentRef(e.target.value)}
              placeholder="Ej: FAC-1234"
              className="mac-input"
            />
          </div>
        </div>

        {documentType === 'factura' && numericAmount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#007AFF]/20 bg-[#007AFF]/[0.06] px-3.5 py-2 text-xs text-[#0055B3]">
            <span>Neto estimado: <strong>{formatCLP(taxPreview.netAmount)}</strong></span>
            <span>IVA 19%: <strong>{formatCLP(taxPreview.taxAmount)}</strong></span>
            <span>Total: <strong>{formatCLP(taxPreview.totalAmount)}</strong></span>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              {txType === 'retiro_socio' ? 'Socio' : 'Proveedor / Contraparte'}
            </label>
            <input
              type="text"
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              placeholder={txType === 'retiro_socio' ? 'Nombre del socio' : 'Nombre o razón social'}
              className="mac-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              {isProjectAdvance ? 'Proyecto *' : 'Proyecto (opcional)'}
            </label>
            <select
              required={isProjectAdvance}
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="mac-input"
            >
              <option value="">
                {isProjectAdvance ? 'Seleccionar proyecto…' : 'General de empresa'}
              </option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.projectNumber} — {p.title}
                </option>
              ))}
            </select>
            {isProjectAdvance && (
              <p className="mt-1 text-[11px] text-[#0F766E]">
                Este abono aparecerá automáticamente en WorkDesk Gastos y en Economía del proyecto.
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">Notas</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Observaciones adicionales…"
            className="mac-input resize-none"
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-black/[0.06] pt-4">
          <button type="button" onClick={onClose} className="mac-btn-secondary">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="mac-btn-primary">
            {saving ? 'Guardando…' : editingTx ? 'Guardar cambios' : 'Registrar movimiento'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

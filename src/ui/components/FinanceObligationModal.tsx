import React, { useEffect, useState } from 'react';
import { getClientDisplayName } from '@/domain/clientHelpers';
import { formatCLP } from '@/domain/currency';
import {
  calculateTaxBreakdown,
  FINANCE_DOCUMENT_TYPE_LABELS,
  FINANCE_PAYMENT_METHOD_LABELS,
} from '@/domain/financeHelpers';
import type {
  Client,
  FinanceDocumentType,
  FinanceObligation,
  FinanceObligationDirection,
  FinanceObligationInput,
  FinanceObligationPaymentInput,
  FinancePaymentMethod,
  Project,
} from '@/domain/types';
import { Modal } from './Modal';

interface FinanceObligationModalProps {
  open: boolean;
  onClose: () => void;
  editingObligation: FinanceObligation | null;
  clients: Client[];
  projects: Project[];
  onSave: (input: FinanceObligationInput, editingId?: string) => Promise<void>;
}

export const FinanceObligationModal: React.FC<FinanceObligationModalProps> = ({
  open,
  onClose,
  editingObligation,
  clients,
  projects,
  onSave,
}) => {
  const [direction, setDirection] = useState<FinanceObligationDirection>('por_cobrar');
  const [title, setTitle] = useState('');
  const [clientId, setClientId] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [projectId, setProjectId] = useState('');
  const [documentType, setDocumentType] = useState<FinanceDocumentType>('factura');
  const [documentRef, setDocumentRef] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingObligation) {
      setDirection(editingObligation.direction);
      setTitle(editingObligation.title);
      setClientId(editingObligation.clientId ?? '');
      setCounterparty(editingObligation.counterparty);
      setProjectId(editingObligation.projectId ?? '');
      setDocumentType(editingObligation.documentType);
      setDocumentRef(editingObligation.documentRef);
      setTotalAmount(String(editingObligation.totalAmount));
      setIssueDate(editingObligation.issueDate);
      setDueDate(editingObligation.dueDate);
      setNotes(editingObligation.notes);
    } else {
      const today = new Date();
      const due = new Date();
      due.setDate(due.getDate() + 30);
      setDirection('por_cobrar');
      setTitle('');
      setClientId('');
      setCounterparty('');
      setProjectId('');
      setDocumentType('factura');
      setDocumentRef('');
      setTotalAmount('');
      setIssueDate(today.toISOString().slice(0, 10));
      setDueDate(due.toISOString().slice(0, 10));
      setNotes('');
    }
  }, [editingObligation, open]);

  const numericAmount = Number(totalAmount) || 0;
  const taxPreview = calculateTaxBreakdown(numericAmount, documentType, 19, false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(
        {
          direction,
          title,
          counterparty,
          clientId: direction === 'por_cobrar' ? clientId || null : null,
          projectId: projectId || null,
          category: direction === 'por_cobrar' ? 'pago_cliente' : 'pago_proveedor',
          documentType,
          documentRef,
          totalAmount: numericAmount,
          issueDate,
          dueDate,
          notes,
        },
        editingObligation?.id,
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
      title={editingObligation ? 'Editar cuenta por cobrar / pagar' : 'Nuevo cobro o pago pendiente'}
      subtitle="Controla vencimientos de facturas de clientes y compromisos con proveedores"
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-[11px] bg-black/[0.055] p-1">
          <button
            type="button"
            onClick={() => setDirection('por_cobrar')}
            className={`rounded-[8px] px-2.5 py-1.5 text-xs font-semibold transition ${
              direction === 'por_cobrar'
                ? 'bg-white text-[#1E7E34] shadow-sm'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            Por cobrar (Cliente)
          </button>
          <button
            type="button"
            onClick={() => setDirection('por_pagar')}
            className={`rounded-[8px] px-2.5 py-1.5 text-xs font-semibold transition ${
              direction === 'por_pagar'
                ? 'bg-white text-[#C1121F] shadow-sm'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            Por pagar (Proveedor)
          </button>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">Concepto *</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              direction === 'por_cobrar'
                ? 'Ej: Estado de pago #1 — Instalación eléctrica'
                : 'Ej: Factura materiales a crédito 30 días'
            }
            className="mac-input"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {direction === 'por_cobrar' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#48484A]">
                Cliente (opcional)
              </label>
              <select
                value={clientId}
                onChange={(e) => {
                  const id = e.target.value;
                  setClientId(id);
                  const found = clients.find((c) => c.id === id);
                  if (found) setCounterparty(getClientDisplayName(found));
                }}
                className="mac-input"
              >
                <option value="">Seleccionar cliente…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {getClientDisplayName(c)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className={direction === 'por_cobrar' ? '' : 'sm:col-span-2'}>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              {direction === 'por_cobrar' ? 'Nombre / Razón social' : 'Proveedor / Acreedor'}
            </label>
            <input
              type="text"
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              placeholder="Ej: Constructora Norte SpA / Dartel"
              className="mac-input"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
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
            <label className="mb-1 block text-xs font-medium text-[#48484A]">N° Folio</label>
            <input
              type="text"
              value={documentRef}
              onChange={(e) => setDocumentRef(e.target.value)}
              placeholder="FE-1042"
              className="mac-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Monto CLP *</label>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
              className="mac-input"
            />
          </div>
        </div>

        {documentType === 'factura' && numericAmount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#007AFF]/20 bg-[#007AFF]/[0.06] px-3.5 py-2 text-xs text-[#0055B3]">
            <span>Neto: <strong>{formatCLP(taxPreview.netAmount)}</strong></span>
            <span>IVA 19%: <strong>{formatCLP(taxPreview.taxAmount)}</strong></span>
            <span>Total: <strong>{formatCLP(taxPreview.totalAmount)}</strong></span>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Fecha emisión *</label>
            <input
              type="date"
              required
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="mac-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Vencimiento *</label>
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="mac-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Proyecto</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="mac-input"
            >
              <option value="">Ninguno</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.projectNumber}
                </option>
              ))}
            </select>
          </div>
        </div>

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
            {saving ? 'Guardando…' : editingObligation ? 'Guardar cambios' : 'Guardar registro'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

interface FinanceObligationPaymentModalProps {
  obligation: FinanceObligation | null;
  onClose: () => void;
  onConfirm: (obligationId: string, input: FinanceObligationPaymentInput) => Promise<void>;
}

export const FinanceObligationPaymentModal: React.FC<FinanceObligationPaymentModalProps> = ({
  obligation,
  onClose,
  onConfirm,
}) => {
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<FinancePaymentMethod>('transferencia');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const pending = obligation ? Math.max(0, obligation.totalAmount - obligation.paidAmount) : 0;

  useEffect(() => {
    if (!obligation) return;
    setAmount(String(pending));
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setPaymentMethod('transferencia');
    setNotes('');
  }, [obligation, pending]);

  if (!obligation) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onConfirm(obligation.id, {
        amount: Number(amount) || 0,
        paymentDate,
        paymentMethod,
        notes,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(obligation)}
      onClose={onClose}
      title={obligation.direction === 'por_cobrar' ? 'Registrar cobro recibido' : 'Registrar pago realizado'}
      subtitle={obligation.title}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="flex items-center justify-between rounded-xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-2.5 text-xs">
          <span className="text-[#6E6E73]">Saldo pendiente</span>
          <strong className="text-sm text-[#1D1D1F]">{formatCLP(pending)}</strong>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Monto CLP *</label>
            <input
              type="number"
              min="1"
              max={pending}
              step="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mac-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Fecha *</label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="mac-input"
            />
          </div>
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
          <label className="mb-1 block text-xs font-medium text-[#48484A]">Notas</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="N° de transferencia u observación…"
            className="mac-input"
          />
        </div>

        <p className="text-[11px] text-[#6E6E73]">
          Al confirmar, el movimiento se agregará automáticamente al flujo de caja en{' '}
          <strong>Movimientos</strong>.
        </p>

        <div className="flex justify-end gap-2 border-t border-black/[0.06] pt-4">
          <button type="button" onClick={onClose} className="mac-btn-secondary">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="mac-btn-primary">
            {saving ? 'Registrando…' : 'Confirmar pago'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

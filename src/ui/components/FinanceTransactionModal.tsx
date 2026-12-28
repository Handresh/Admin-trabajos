import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  ReceiptText,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatCLP, getTodayISO } from '@/domain/currency';
import {
  buildCashReceiptFolio,
  calculateTaxBreakdown,
  doesIncomeRequireReceiptUpload,
  doesIncomeUseCashPdfReceipt,
  FINANCE_DOCUMENT_TYPE_LABELS,
  FINANCE_EXPENSE_CATEGORIES,
  FINANCE_INCOME_CATEGORIES,
  FINANCE_PAYMENT_METHOD_LABELS,
  FINANCE_TX_TYPE_LABELS,
  FINANCE_WITHDRAWAL_CATEGORIES,
  getFinanceCategoryLabel,
  validateIncomeReceiptRequirement,
} from '@/domain/financeHelpers';
import type {
  CompanySettings,
  FinanceDocumentType,
  FinancePaymentMethod,
  FinanceTransaction,
  FinanceTransactionInput,
  FinanceTransactionType,
  Project,
} from '@/domain/types';
import { removeReceiptFiles, uploadReceiptFile } from '@/infrastructure/supabase/receiptStorage';
import { CurrencyInput } from './CurrencyInput';
import { MacSelect } from './MacSelect';
import { Modal } from './Modal';
import { SignaturePad } from './SignaturePad';

interface FinanceTransactionModalProps {
  open: boolean;
  onClose: () => void;
  editingTx: FinanceTransaction | null;
  defaultTxType?: FinanceTransactionType;
  defaultCategory?: string;
  projects: Project[];
  company: CompanySettings;
  currentUserName: string;
  onViewReceipt?: (info: { title: string; subtitle?: string; path: string }) => void;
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
  company,
  currentUserName,
  onViewReceipt,
  onSave,
}) => {
  const [txType, setTxType] = useState<FinanceTransactionType>(defaultTxType);
  const [category, setCategory] = useState<string>('arriendo');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [txDate, setTxDate] = useState(() => getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<FinancePaymentMethod>('transferencia');
  const [documentType, setDocumentType] = useState<FinanceDocumentType>('factura');
  const [documentRef, setDocumentRef] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [projectId, setProjectId] = useState('');
  const [notes, setNotes] = useState('');

  const [existingReceiptPath, setExistingReceiptPath] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [payerName, setPayerName] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [regenerateCashReceipt, setRegenerateCashReceipt] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewingPdf, setPreviewingPdf] = useState(false);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setReceiptFile(null);
    setSignatureDataUrl(null);
    setRegenerateCashReceipt(false);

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
      setExistingReceiptPath(editingTx.receiptPath ?? '');
      setPayerName(editingTx.counterparty || currentUserName);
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
      setTxDate(getTodayISO());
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
      setExistingReceiptPath('');
      setPayerName('');
    }
  }, [currentUserName, defaultCategory, defaultTxType, editingTx, open]);

  useEffect(() => {
    if (!receiptFile || !receiptFile.type.startsWith('image/')) {
      setReceiptPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(receiptFile);
    setReceiptPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [receiptFile]);

  const categories = getCategoriesForType(txType);
  const isProjectAdvance = txType === 'ingreso' && category === 'abono_proyecto';
  const requiresUpload = doesIncomeRequireReceiptUpload(txType, paymentMethod);
  const usesCashPdf = doesIncomeUseCashPdfReceipt(txType, paymentMethod);
  const numericAmount = Number(amount) || 0;
  const taxPreview = calculateTaxBreakdown(numericAmount, documentType, 19, false);

  const selectedProject = projectId ? projects.find((p) => p.id === projectId) : undefined;
  const projectLabel = selectedProject
    ? `${selectedProject.projectNumber} — ${selectedProject.title}`
    : undefined;

  const hasExistingReceipt = Boolean(existingReceiptPath.trim());
  const isExistingPdf =
    existingReceiptPath.toLowerCase().endsWith('.pdf') ||
    existingReceiptPath.startsWith('data:application/pdf');

  const handleReceiptSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setReceiptFile(file);
  };

  const handleClearReceiptFile = () => {
    setReceiptFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handlePreviewCashPdf = async () => {
    setFormError(null);
    if (numericAmount <= 0) {
      setFormError('Ingresa un monto válido antes de generar el comprobante PDF.');
      return;
    }
    if (!payerName.trim()) {
      setFormError('Ingresa el nombre de quien realiza el ingreso en efectivo.');
      return;
    }
    if (!signatureDataUrl) {
      setFormError('Debes firmar digitalmente el comprobante antes de descargarlo.');
      return;
    }

    setPreviewingPdf(true);
    try {
      const { generateCashIncomeReceiptPdfFile, downloadBlobFile } = await import(
        '@/infrastructure/pdf/cashReceiptPdfGenerator'
      );
      const { blob, filename } = generateCashIncomeReceiptPdfFile({
        company,
        folio: buildCashReceiptFolio(txDate, documentRef),
        amount: taxPreview.totalAmount,
        txDate,
        payerName: payerName.trim(),
        description: description.trim() || getFinanceCategoryLabel(category),
        categoryLabel: getFinanceCategoryLabel(category),
        projectLabel,
        recordedBy: currentUserName,
        notes,
        signatureDataUrl,
        signedAt: new Date().toISOString(),
      });
      downloadBlobFile(blob, filename);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'No se pudo generar la vista previa del PDF.',
      );
    } finally {
      setPreviewingPdf(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const receiptError = validateIncomeReceiptRequirement({
      txType,
      paymentMethod,
      hasReceiptFile: Boolean(receiptFile),
      hasExistingReceipt,
      payerName,
      hasSignature: Boolean(signatureDataUrl),
      regenerateCashReceipt,
    });
    if (receiptError) {
      setFormError(receiptError);
      return;
    }

    setSaving(true);
    let uploadedNewPath = '';
    let generatedCashPdf: { blob: Blob; filename: string } | null = null;
    try {
      let finalReceiptPath = existingReceiptPath;

      if (requiresUpload && receiptFile) {
        uploadedNewPath = await uploadReceiptFile(receiptFile, 'fin-ing');
        finalReceiptPath = uploadedNewPath;
      } else if (usesCashPdf && (!hasExistingReceipt || regenerateCashReceipt)) {
        const { generateCashIncomeReceiptPdfFile } = await import(
          '@/infrastructure/pdf/cashReceiptPdfGenerator'
        );
        const generated = generateCashIncomeReceiptPdfFile({
          company,
          folio: buildCashReceiptFolio(txDate, documentRef),
          amount: taxPreview.totalAmount,
          txDate,
          payerName: payerName.trim(),
          description: description.trim(),
          categoryLabel: getFinanceCategoryLabel(category),
          projectLabel,
          recordedBy: currentUserName,
          notes,
          signatureDataUrl,
          signedAt: new Date().toISOString(),
        });
        uploadedNewPath = await uploadReceiptFile(generated.file, 'fin-efectivo');
        finalReceiptPath = uploadedNewPath;
        generatedCashPdf = { blob: generated.blob, filename: generated.filename };
      }

      const finalCounterparty =
        usesCashPdf && !counterparty.trim() ? payerName.trim() : counterparty;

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
          counterparty: finalCounterparty,
          projectId: projectId || null,
          receiptPath: finalReceiptPath,
          notes,
        },
        editingTx?.id,
      );

      if (generatedCashPdf) {
        const { downloadBlobFile } = await import(
          '@/infrastructure/pdf/cashReceiptPdfGenerator'
        );
        downloadBlobFile(generatedCashPdf.blob, generatedCashPdf.filename);
      }

      onClose();
    } catch (err) {
      if (uploadedNewPath) {
        void removeReceiptFiles([uploadedNewPath]);
      }
      setFormError(
        err instanceof Error ? err.message : 'No se pudo guardar el movimiento financiero.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingTx ? 'Editar movimiento financiero' : 'Nuevo movimiento de empresa'}
      subtitle="Registra gastos generales, ingresos con comprobante o retiros de socios"
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="mac-btn-secondary">
            Cancelar
          </button>
          <button
            type="submit"
            form="finance-tx-form"
            disabled={saving}
            className="mac-btn-primary"
          >
            {saving
              ? 'Guardando…'
              : editingTx
                ? 'Guardar cambios'
                : usesCashPdf
                  ? 'Guardar y generar PDF'
                  : 'Registrar movimiento'}
          </button>
        </div>
      }
    >
      <form id="finance-tx-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-3 gap-1.5 rounded-[11px] bg-black/[0.055] p-1">
          {(['egreso', 'ingreso', 'retiro_socio'] as FinanceTransactionType[]).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => {
                setTxType(type);
                setCategory(getCategoriesForType(type)[0].value);
                setFormError(null);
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
            <MacSelect
              value={category}
              onChange={(nextCategory) => {
                setCategory(nextCategory);
                if (!editingTx && nextCategory === 'abono_proyecto') {
                  setDocumentType('sin_documento');
                }
              }}
              options={categories.map((cat) => ({ value: cat.value, label: cat.label }))}
            />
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
            <CurrencyInput
              min={1}
              required
              value={amount}
              onValueChange={(_, raw) => setAmount(raw)}
              placeholder="Ej: 250.000"
              className="mac-input text-right"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Medio de pago</label>
            <MacSelect
              value={paymentMethod}
              onChange={(val) => {
                setPaymentMethod(val as FinancePaymentMethod);
                setFormError(null);
              }}
              options={(Object.keys(FINANCE_PAYMENT_METHOD_LABELS) as FinancePaymentMethod[]).map(
                (pm) => ({
                  value: pm,
                  label: FINANCE_PAYMENT_METHOD_LABELS[pm],
                }),
              )}
            />
          </div>
        </div>

        {/* Sección condicional: Comprobante de ingreso */}
        {requiresUpload && (
          <div className="space-y-2.5 rounded-xl border border-[#007AFF]/25 bg-[#007AFF]/[0.05] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0055B3]">
                <Upload className="h-3.5 w-3.5" />
                <span>
                  Comprobante de {paymentMethod === 'tarjeta' ? 'pago con tarjeta' : 'transferencia'} *
                </span>
              </div>
              <span className="text-[10px] font-medium text-[#6E6E73]">
                JPG, PNG, WEBP o PDF (máx. 8 MB)
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleReceiptSelected}
              className="hidden"
            />

            {receiptFile ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-black/[0.08] bg-white p-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  {receiptPreviewUrl ? (
                    <img
                      src={receiptPreviewUrl}
                      alt="Vista previa comprobante"
                      className="h-10 w-10 shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#007AFF]/10 text-[#007AFF]">
                      <FileText className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#1D1D1F]">
                      {receiptFile.name}
                    </p>
                    <p className="text-[10px] text-[#6E6E73]">
                      {(receiptFile.size / 1024).toFixed(0)} KB · Listo para subir
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearReceiptFile}
                  className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-[#FF3B30]/10 hover:text-[#C1121F]"
                  title="Quitar archivo"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : hasExistingReceipt ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#34C759]/30 bg-white p-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E7E34]">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Comprobante guardado</span>
                </span>
                <div className="flex items-center gap-1.5">
                  {onViewReceipt && (
                    <button
                      type="button"
                      onClick={() =>
                        onViewReceipt({
                          title: description || 'Comprobante de ingreso',
                          subtitle: txDate,
                          path: existingReceiptPath,
                        })
                      }
                      className="mac-btn-secondary !px-2.5 !py-1 text-[11px]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Ver comprobante</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mac-btn-secondary !px-2.5 !py-1 text-[11px]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Reemplazar archivo</span>
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#007AFF]/45 bg-white px-4 py-3.5 text-xs font-semibold text-[#0066CC] transition hover:bg-[#007AFF]/[0.04]"
              >
                <Upload className="h-4 w-4" />
                <span>Subir comprobante (obligatorio)</span>
              </button>
            )}
          </div>
        )}

        {usesCashPdf && (
          <div className="space-y-3 rounded-xl border border-[#34C759]/30 bg-[#34C759]/[0.06] p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E7E34]">
              <ReceiptText className="h-4 w-4" />
              <span>Comprobante de ingreso en efectivo (PDF con firma digital)</span>
            </div>

            {hasExistingReceipt && !regenerateCashReceipt ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#34C759]/30 bg-white p-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E7E34]">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{isExistingPdf ? 'Comprobante PDF guardado' : 'Comprobante guardado'}</span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onViewReceipt && (
                    <button
                      type="button"
                      onClick={() =>
                        onViewReceipt({
                          title: description || 'Comprobante de ingreso en efectivo',
                          subtitle: txDate,
                          path: existingReceiptPath,
                        })
                      }
                      className="mac-btn-secondary !px-2.5 !py-1 text-[11px]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Ver / Descargar PDF</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRegenerateCashReceipt(true);
                      setSignatureDataUrl(null);
                    }}
                    className="mac-btn-secondary !px-2.5 !py-1 text-[11px]"
                  >
                    Generar nuevo comprobante firmado
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#48484A]">
                    Nombre de quien hace el ingreso *
                  </label>
                  <input
                    type="text"
                    required={usesCashPdf}
                    value={payerName}
                    onChange={(e) => {
                      setPayerName(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="Nombre completo de quien entrega el efectivo"
                    className="mac-input"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#48484A]">
                    Firma digital *
                  </label>
                  <SignaturePad
                    disabled={saving}
                    onChange={(url) => {
                      setSignatureDataUrl(url);
                      if (url) setFormError(null);
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-[#48484A]">
                    Al guardar, el PDF firmado se adjuntará automáticamente y se descargará en tu dispositivo.
                  </p>
                  <button
                    type="button"
                    disabled={previewingPdf || saving}
                    onClick={() => void handlePreviewCashPdf()}
                    className="mac-btn-secondary !px-2.5 !py-1.5 text-[11px]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{previewingPdf ? 'Generando…' : 'Previsualizar / Descargar PDF'}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Documento</label>
            <MacSelect
              value={documentType}
              onChange={(val) => setDocumentType(val as FinanceDocumentType)}
              options={(Object.keys(FINANCE_DOCUMENT_TYPE_LABELS) as FinanceDocumentType[]).map(
                (dt) => ({
                  value: dt,
                  label: FINANCE_DOCUMENT_TYPE_LABELS[dt],
                }),
              )}
            />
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
            <MacSelect
              required={isProjectAdvance}
              value={projectId}
              onChange={(val) => setProjectId(val)}
              options={[
                {
                  value: '',
                  label: isProjectAdvance ? 'Seleccionar proyecto…' : 'General de empresa',
                },
                ...projects.map((p) => ({
                  value: p.id,
                  label: `${p.projectNumber} — ${p.title}`,
                })),
              ]}
            />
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

        {formError && (
          <div className="flex items-start gap-2 rounded-xl border border-[#FF3B30]/30 bg-[#FF3B30]/[0.08] px-3 py-2.5 text-xs font-medium text-[#C1121F]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}
      </form>
    </Modal>
  );
};

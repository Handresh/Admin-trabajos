import { getClientDisplayName } from './clientHelpers';
import {
  DEFAULT_TAX_PERCENT,
  getTodayISO,
  isoTimestampToLocalDate,
  roundCLP,
} from './currency';
import {
  calculateProjectFinanceExpenses,
  calculateProjectFinanceIncome,
  normalizeInvoiceRef,
} from './projectEconomy';
import { sortMostRecentFirst } from './sorting';
import type {
  Client,
  FinanceDocumentType,
  FinanceObligation,
  FinanceObligationInput,
  FinanceObligationStatus,
  FinancePaymentMethod,
  FinanceRecurringExpenseInput,
  FinanceTransaction,
  FinanceTransactionInput,
  FinanceTransactionType,
  LogisticsPurchase,
  Project,
} from './types';

export const FINANCE_TX_TYPE_LABELS: Record<FinanceTransactionType, string> = {
  ingreso: 'Ingreso',
  egreso: 'Egreso',
  retiro_socio: 'Retiro de socio',
};

export const FINANCE_PAYMENT_METHOD_LABELS: Record<FinancePaymentMethod, string> = {
  transferencia: 'Transferencia',
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
};

export const FINANCE_DOCUMENT_TYPE_LABELS: Record<FinanceDocumentType, string> = {
  sin_documento: 'Sin documento',
  boleta: 'Boleta',
  factura: 'Factura (IVA 19%)',
  boleta_honorarios: 'Boleta de honorarios',
};

export const FINANCE_OBLIGATION_STATUS_LABELS: Record<
  FinanceObligationStatus | 'vencida',
  string
> = {
  pendiente: 'Pendiente',
  parcial: 'Parcial',
  pagada: 'Pagada',
  anulada: 'Anulada',
  vencida: 'Vencida',
};

export const FINANCE_EXPENSE_CATEGORIES = [
  { value: 'arriendo', label: 'Arriendo oficina / bodega' },
  { value: 'servicios_basicos', label: 'Luz, agua e internet' },
  { value: 'sueldos_admin', label: 'Sueldos administrativos' },
  { value: 'contador', label: 'Contador / asesoría' },
  { value: 'vehiculos_combustible', label: 'Vehículos y combustible' },
  { value: 'seguros_patentes', label: 'Seguros y patentes' },
  { value: 'suscripciones', label: 'Software y suscripciones' },
  { value: 'impuestos', label: 'Impuestos y F29' },
  { value: 'pago_proveedor', label: 'Pago a proveedor' },
  { value: 'otros_gastos', label: 'Otros gastos generales' },
] as const;

export const FINANCE_INCOME_CATEGORIES = [
  { value: 'abono_proyecto', label: 'Abono de proyecto' },
  { value: 'anticipo', label: 'Anticipo' },
  { value: 'pago_cliente', label: 'Pago de cliente' },
  { value: 'aporte_capital', label: 'Aporte de capital' },
  { value: 'otros_ingresos', label: 'Otros ingresos' },
] as const;

export const FINANCE_WITHDRAWAL_CATEGORIES = [
  { value: 'retiro_utilidades', label: 'Retiro de utilidades' },
  { value: 'sueldo_socio', label: 'Remuneración de socio' },
] as const;

export const FINANCE_CATEGORY_LABELS: Record<string, string> = {
  arriendo: 'Arriendo oficina / bodega',
  servicios_basicos: 'Luz, agua e internet',
  sueldos_admin: 'Sueldos administrativos',
  contador: 'Contador / asesoría',
  vehiculos_combustible: 'Vehículos y combustible',
  seguros_patentes: 'Seguros y patentes',
  suscripciones: 'Software y suscripciones',
  impuestos: 'Impuestos y F29',
  pago_proveedor: 'Pago a proveedor',
  otros_gastos: 'Otros gastos generales',
  pago_cliente: 'Pago de cliente',
  aporte_capital: 'Aporte de capital',
  otros_ingresos: 'Otros ingresos',
  retiro_utilidades: 'Retiro de utilidades',
  sueldo_socio: 'Remuneración de socio',
  abono_proyecto: 'Abono de proyecto',
  anticipo: 'Anticipo',
  gasto_proyecto: 'Gasto de proyecto',
  compra_logistica: 'Compra Logística',
};

export function getFinanceCategoryLabel(category: string): string {
  return FINANCE_CATEGORY_LABELS[category] ?? category;
}

export interface TaxBreakdown {
  netAmount: number;
  taxAmount: number;
  totalAmount: number;
}

export function calculateTaxBreakdown(
  amount: number,
  documentType: FinanceDocumentType,
  taxPercent = DEFAULT_TAX_PERCENT,
  inputIsNet = false,
): TaxBreakdown {
  const safe = Math.max(0, Number.isFinite(amount) ? amount : 0);
  if (documentType !== 'factura') {
    const total = roundCLP(safe);
    return { netAmount: 0, taxAmount: 0, totalAmount: total };
  }

  const rate = Math.max(0, taxPercent) / 100;
  if (inputIsNet) {
    const netAmount = roundCLP(safe);
    const taxAmount = roundCLP(netAmount * rate);
    return { netAmount, taxAmount, totalAmount: netAmount + taxAmount };
  }

  const totalAmount = roundCLP(safe);
  const netAmount = roundCLP(totalAmount / (1 + rate));
  const taxAmount = Math.max(0, totalAmount - netAmount);
  return { netAmount, taxAmount, totalAmount };
}

export function validateFinanceTransactionInput(input: FinanceTransactionInput): string | null {
  if (!input.description.trim()) {
    return 'La descripción es obligatoria.';
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return 'El monto debe ser mayor a 0.';
  }
  if (!input.txDate.trim()) {
    return 'La fecha es obligatoria.';
  }
  if (input.txType === 'ingreso' && input.category === 'abono_proyecto' && !input.projectId) {
    return 'Selecciona el proyecto al que corresponde el abono.';
  }
  return null;
}

export function doesIncomeRequireReceiptUpload(
  txType: FinanceTransactionType,
  paymentMethod: FinancePaymentMethod,
): boolean {
  return (
    txType === 'ingreso' &&
    (paymentMethod === 'transferencia' || paymentMethod === 'tarjeta')
  );
}

export function doesIncomeUseCashPdfReceipt(
  txType: FinanceTransactionType,
  paymentMethod: FinancePaymentMethod,
): boolean {
  return txType === 'ingreso' && paymentMethod === 'efectivo';
}

export function validateIncomeReceiptRequirement(params: {
  txType: FinanceTransactionType;
  paymentMethod: FinancePaymentMethod;
  hasReceiptFile: boolean;
  hasExistingReceipt: boolean;
  payerName: string;
  hasSignature: boolean;
  regenerateCashReceipt?: boolean;
}): string | null {
  const {
    txType,
    paymentMethod,
    hasReceiptFile,
    hasExistingReceipt,
    payerName,
    hasSignature,
    regenerateCashReceipt = false,
  } = params;

  if (doesIncomeRequireReceiptUpload(txType, paymentMethod)) {
    if (!hasReceiptFile && !hasExistingReceipt) {
      return 'Debes subir el comprobante para ingresos por transferencia o pago con tarjeta.';
    }
    return null;
  }

  if (doesIncomeUseCashPdfReceipt(txType, paymentMethod)) {
    if (!hasExistingReceipt || regenerateCashReceipt) {
      if (!payerName.trim()) {
        return 'Ingresa el nombre de quien realiza el ingreso en efectivo.';
      }
      if (!hasSignature) {
        return 'Debes firmar digitalmente el comprobante de ingreso en efectivo.';
      }
    }
  }

  return null;
}

export function buildCashReceiptFolio(txDate: string, documentRef?: string): string {
  const cleanRef = (documentRef ?? '').trim();
  if (cleanRef) return cleanRef;
  const digits = (txDate || getTodayISO()).replace(/\D/g, '').slice(0, 8);
  const safeDigits = digits.length === 8 ? digits : getTodayISO().replace(/\D/g, '');
  return `ING-EF-${safeDigits}`;
}

export function validateFinanceObligationInput(input: FinanceObligationInput): string | null {
  if (!input.title.trim()) {
    return 'El concepto o título es obligatorio.';
  }
  if (!Number.isFinite(input.totalAmount) || input.totalAmount <= 0) {
    return 'El monto total debe ser mayor a 0.';
  }
  if (!input.issueDate.trim()) {
    return 'La fecha de emisión es obligatoria.';
  }
  if (!input.dueDate.trim()) {
    return 'La fecha de vencimiento es obligatoria.';
  }
  return null;
}

export function validateFinanceRecurringInput(input: FinanceRecurringExpenseInput): string | null {
  if (!input.name.trim()) {
    return 'El nombre del gasto fijo es obligatorio.';
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return 'El monto debe ser mayor a 0.';
  }
  if (!Number.isInteger(input.dayOfMonth) || input.dayOfMonth < 1 || input.dayOfMonth > 28) {
    return 'El día de cobro debe estar entre 1 y 28.';
  }
  return null;
}

export function getEffectiveObligationStatus(
  obligation: Pick<FinanceObligation, 'status' | 'dueDate'>,
  todayIso = getTodayISO(),
): FinanceObligationStatus | 'vencida' {
  if (
    (obligation.status === 'pendiente' || obligation.status === 'parcial') &&
    obligation.dueDate &&
    obligation.dueDate < todayIso
  ) {
    return 'vencida';
  }
  return obligation.status;
}

export type CashMovementSource = 'proyecto' | 'logistica' | 'empresa';

export interface UnifiedCashMovement {
  id: string;
  source: CashMovementSource;
  sourceId: string;
  txType: FinanceTransactionType;
  category: string;
  description: string;
  amount: number;
  date: string;
  paymentMethod: string;
  documentType: string;
  documentRef: string;
  counterparty: string;
  projectLabel: string;
  receiptPath?: string;
  duplicateOfExpenseInvoice?: boolean;
  createdAt: string;
  editableTransaction?: FinanceTransaction;
}

export function buildUnifiedLedger(
  projects: Project[],
  logisticsPurchases: LogisticsPurchase[],
  financeTransactions: FinanceTransaction[],
  clients: Client[],
): UnifiedCashMovement[] {
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const entries: UnifiedCashMovement[] = [];
  const expenseInvoiceRefs = new Set<string>();

  for (const project of projects) {
    const clientName = getClientDisplayName(clientById.get(project.clientId));
    const projectLabel = `${project.projectNumber} — ${project.title}`;

    for (const adv of project.advances ?? []) {
      entries.push({
        id: `adv-${adv.id}`,
        source: 'proyecto',
        sourceId: adv.id,
        txType: 'ingreso',
        category: 'abono_proyecto',
        description: adv.description || `Abono ${project.projectNumber}`,
        amount: roundCLP(Math.max(0, adv.amount)),
        date: adv.date || isoTimestampToLocalDate(adv.createdAt),
        paymentMethod: adv.method === 'transferencia' ? 'Transferencia' : 'Efectivo',
        documentType: 'sin_documento',
        documentRef: adv.operationNumber || '',
        counterparty: adv.senderName || clientName,
        projectLabel,
        receiptPath: adv.receiptPath || '',
        createdAt: adv.createdAt,
      });
    }

    for (const exp of project.expenses ?? []) {
      if (exp.documentType === 'factura') {
        const normRef = normalizeInvoiceRef(exp.documentRef);
        if (normRef) expenseInvoiceRefs.add(normRef);
      }
      entries.push({
        id: `pexp-${exp.id}`,
        source: 'proyecto',
        sourceId: exp.id,
        txType: 'egreso',
        category: 'gasto_proyecto',
        description: exp.description || `Gasto ${project.projectNumber}`,
        amount: roundCLP(Math.max(0, exp.amount)),
        date: exp.date || isoTimestampToLocalDate(exp.createdAt),
        paymentMethod: '—',
        documentType: exp.documentType ?? 'boleta',
        documentRef: exp.documentRef || '',
        counterparty: exp.vendor || '',
        projectLabel,
        receiptPath: exp.receiptPath || '',
        createdAt: exp.createdAt,
      });
    }
  }

  for (const lp of logisticsPurchases) {
    if (lp.documentType === 'factura') {
      const normRef = normalizeInvoiceRef(lp.documentRef);
      if (normRef) expenseInvoiceRefs.add(normRef);
    }
    entries.push({
      id: `lp-${lp.id}`,
      source: 'logistica',
      sourceId: lp.id,
      txType: 'egreso',
      category: 'compra_logistica',
      description: lp.description || 'Compra para stock',
      amount: roundCLP(Math.max(0, lp.amount)),
      date: lp.date || isoTimestampToLocalDate(lp.createdAt),
      paymentMethod: '—',
      documentType: lp.documentType,
      documentRef: lp.documentRef || '',
      counterparty: lp.vendor || '',
      projectLabel: 'Bodega / Logística',
      receiptPath: lp.receiptPath || '',
      createdAt: lp.createdAt,
    });
  }

  for (const tx of financeTransactions) {
    const linkedProject = tx.projectId ? projectById.get(tx.projectId) : undefined;
    const isDuplicateOfExpenseInvoice =
      tx.txType === 'egreso' &&
      tx.documentType === 'factura' &&
      (() => {
        const normRef = normalizeInvoiceRef(tx.documentRef);
        return Boolean(normRef && expenseInvoiceRefs.has(normRef));
      })();
    entries.push({
      id: `ftx-${tx.id}`,
      source: 'empresa',
      sourceId: tx.id,
      txType: tx.txType,
      category: tx.category,
      description: tx.description,
      amount: roundCLP(Math.max(0, tx.amount)),
      date: tx.txDate || isoTimestampToLocalDate(tx.createdAt),
      paymentMethod: FINANCE_PAYMENT_METHOD_LABELS[tx.paymentMethod] ?? tx.paymentMethod,
      documentType: tx.documentType,
      documentRef: tx.documentRef || '',
      counterparty: tx.counterparty || '',
      projectLabel: linkedProject
        ? `${linkedProject.projectNumber} — ${linkedProject.title}`
        : 'Empresa',
      receiptPath: tx.receiptPath || '',
      duplicateOfExpenseInvoice: isDuplicateOfExpenseInvoice || undefined,
      createdAt: tx.createdAt,
      editableTransaction: tx,
    });
  }

  return entries.sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function filterLedgerByPeriod(
  ledger: UnifiedCashMovement[],
  periodKey: string,
): UnifiedCashMovement[] {
  if (!periodKey || periodKey === 'all') return ledger;
  return ledger.filter((item) => item.date.startsWith(periodKey));
}

export interface FinanceSummary {
  totalIncome: number;
  capitalContributions: number;
  projectExpenses: number;
  logisticsExpenses: number;
  companyExpenses: number;
  totalOperatingExpenses: number;
  operatingProfit: number;
  operatingMarginPercent: number;
  partnerWithdrawals: number;
  netCashFlow: number;
  pendingReceivables: number;
  overdueReceivables: number;
  pendingPayables: number;
  overduePayables: number;
}

export function calculateFinanceSummary(
  ledger: UnifiedCashMovement[],
  obligations: FinanceObligation[],
  periodKey: string,
  todayIso = getTodayISO(),
): FinanceSummary {
  const scoped = filterLedgerByPeriod(ledger, periodKey);

  let totalIncome = 0;
  let capitalContributions = 0;
  let projectExpenses = 0;
  let logisticsExpenses = 0;
  let companyExpenses = 0;
  let partnerWithdrawals = 0;

  for (const item of scoped) {
    if (item.txType === 'ingreso') {
      if (item.category === 'aporte_capital') {
        capitalContributions += item.amount;
      } else {
        totalIncome += item.amount;
      }
    } else if (item.txType === 'retiro_socio') {
      partnerWithdrawals += item.amount;
    } else if (item.duplicateOfExpenseInvoice) {
      continue;
    } else if (item.source === 'proyecto') {
      projectExpenses += item.amount;
    } else if (item.source === 'logistica') {
      logisticsExpenses += item.amount;
    } else {
      companyExpenses += item.amount;
    }
  }

  const totalOperatingExpenses = projectExpenses + logisticsExpenses + companyExpenses;
  const operatingProfit = totalIncome - totalOperatingExpenses;
  const operatingMarginPercent =
    totalIncome > 0 ? Math.round((operatingProfit / totalIncome) * 100) : 0;
  const netCashFlow = operatingProfit + capitalContributions - partnerWithdrawals;

  let pendingReceivables = 0;
  let overdueReceivables = 0;
  let pendingPayables = 0;
  let overduePayables = 0;

  for (const obl of obligations) {
    if (obl.status === 'pagada' || obl.status === 'anulada') continue;
    const balance = Math.max(0, roundCLP(obl.totalAmount - obl.paidAmount));
    const effective = getEffectiveObligationStatus(obl, todayIso);
    if (obl.direction === 'por_cobrar') {
      pendingReceivables += balance;
      if (effective === 'vencida') overdueReceivables += balance;
    } else {
      pendingPayables += balance;
      if (effective === 'vencida') overduePayables += balance;
    }
  }

  return {
    totalIncome,
    capitalContributions,
    projectExpenses,
    logisticsExpenses,
    companyExpenses,
    totalOperatingExpenses,
    operatingProfit,
    operatingMarginPercent,
    partnerWithdrawals,
    netCashFlow,
    pendingReceivables,
    overdueReceivables,
    pendingPayables,
    overduePayables,
  };
}

export interface ProjectProfitabilityRow {
  projectId: string;
  projectNumber: string;
  title: string;
  clientName: string;
  status: Project['status'];
  budgetAmount: number;
  collected: number;
  spent: number;
  profit: number;
  marginPercent: number;
}

export function calculateProjectsProfitability(
  projects: Project[],
  clients: Client[],
  financeTransactions: FinanceTransaction[] = [],
): ProjectProfitabilityRow[] {
  const clientById = new Map(clients.map((c) => [c.id, c]));

  return sortMostRecentFirst(projects).map((project) => {
    const advancesTotal = (project.advances ?? []).reduce(
      (acc, adv) => acc + roundCLP(Math.max(0, adv.amount)),
      0,
    );
    const financeIncome = calculateProjectFinanceIncome(project.id, financeTransactions);
    const collected = advancesTotal + financeIncome;
    const directProjectSpent = (project.expenses ?? []).reduce(
      (acc, exp) => acc + roundCLP(Math.max(0, exp.amount)),
      0,
    );
    const financeSpent = calculateProjectFinanceExpenses(
      project.id,
      financeTransactions,
      project.expenses ?? [],
    );
    const spent = directProjectSpent + financeSpent;
    const profit = collected - spent;
    const marginPercent = collected > 0 ? Math.round((profit / collected) * 100) : 0;

    return {
      projectId: project.id,
      projectNumber: project.projectNumber,
      title: project.title,
      clientName: getClientDisplayName(clientById.get(project.clientId)),
      status: project.status,
      budgetAmount: project.budgetAmount ?? 0,
      collected,
      spent,
      profit,
      marginPercent,
    };
  });
}

export interface IvaReportRow {
  id: string;
  date: string;
  sourceLabel: string;
  documentRef: string;
  counterparty: string;
  description: string;
  netAmount: number;
  taxAmount: number;
  totalAmount: number;
  itemCount?: number;
}

export interface MonthlyIvaReport {
  monthKey: string;
  debitItems: IvaReportRow[];
  creditItems: IvaReportRow[];
  totalDebitNet: number;
  totalDebitIva: number;
  totalCreditNet: number;
  totalCreditIva: number;
  /** Positivo = IVA estimado a pagar; Negativo = remanente a favor. */
  ivaBalance: number;
  deduplicatedCreditCount?: number;
}

export function calculateMonthlyIvaReport(
  monthKey: string,
  projects: Project[],
  logisticsPurchases: LogisticsPurchase[],
  financeTransactions: FinanceTransaction[],
  obligations: FinanceObligation[],
): MonthlyIvaReport {
  const debitItems: IvaReportRow[] = [];
  const creditItems: IvaReportRow[] = [];
  const activeObligationIds = new Set(obligations.map((o) => o.id));
  const payableInvoiceRefs: Array<{ ref: string; vendorNorm: string }> = [];

  for (const obl of obligations) {
    if (obl.status === 'anulada' || obl.documentType !== 'factura') continue;
    if (!obl.issueDate.startsWith(monthKey)) continue;
    const tax =
      obl.netAmount > 0 || obl.taxAmount > 0
        ? { netAmount: obl.netAmount, taxAmount: obl.taxAmount, totalAmount: obl.totalAmount }
        : calculateTaxBreakdown(obl.totalAmount, 'factura', DEFAULT_TAX_PERCENT, false);

    const row: IvaReportRow = {
      id: `obl-${obl.id}`,
      date: obl.issueDate,
      sourceLabel: obl.direction === 'por_cobrar' ? 'Venta (Por cobrar)' : 'Compra (Por pagar)',
      documentRef: obl.documentRef || '—',
      counterparty: obl.counterparty || '—',
      description: obl.title,
      ...tax,
    };

    if (obl.direction === 'por_cobrar') {
      debitItems.push(row);
    } else {
      creditItems.push(row);
      const normRef = normalizeInvoiceRef(obl.documentRef);
      if (normRef) {
        payableInvoiceRefs.push({
          ref: normRef,
          vendorNorm: obl.counterparty.trim().toLowerCase(),
        });
      }
    }
  }

  for (const tx of financeTransactions) {
    if (tx.obligationId && activeObligationIds.has(tx.obligationId)) continue;
    if (tx.documentType !== 'factura' || !tx.txDate.startsWith(monthKey)) continue;
    const tax =
      tx.netAmount > 0 || tx.taxAmount > 0
        ? { netAmount: tx.netAmount, taxAmount: tx.taxAmount, totalAmount: tx.amount }
        : calculateTaxBreakdown(tx.amount, 'factura', DEFAULT_TAX_PERCENT, false);

    const row: IvaReportRow = {
      id: `tx-${tx.id}`,
      date: tx.txDate,
      sourceLabel: 'Empresa',
      documentRef: tx.documentRef || '—',
      counterparty: tx.counterparty || '—',
      description: tx.description,
      ...tax,
    };

    if (tx.txType === 'ingreso') {
      debitItems.push(row);
    } else if (tx.txType === 'egreso') {
      creditItems.push(row);
      const normRef = normalizeInvoiceRef(tx.documentRef);
      if (normRef) {
        payableInvoiceRefs.push({
          ref: normRef,
          vendorNorm: tx.counterparty.trim().toLowerCase(),
        });
      }
    }
  }

  const groupedCreditMap = new Map<string, IvaReportRow>();

  const addGroupedCreditItem = (params: {
    id: string;
    originKey: string;
    sourceLabel: string;
    date: string;
    documentRef: string;
    vendor: string;
    receiptPath?: string;
    createdAt?: string;
    tax: TaxBreakdown;
  }) => {
    const cleanReceipt = (params.receiptPath ?? '').trim();
    const cleanRef = params.documentRef.trim();
    const cleanVendor = params.vendor.trim();
    const normRef = cleanRef.toLowerCase();
    const normVendor = cleanVendor.toLowerCase();
    const createdBucket = (params.createdAt ?? '').slice(0, 19);

    const groupKey = cleanReceipt
      ? `receipt|${params.originKey}|${cleanReceipt}`
      : cleanRef
        ? `doc|${params.originKey}|${params.date}|${normRef}|${normVendor}`
        : cleanVendor && createdBucket
          ? `batch|${params.originKey}|${params.date}|${normVendor}|${createdBucket}`
          : `single|${params.id}`;

    const existing = groupedCreditMap.get(groupKey);
    if (existing) {
      existing.netAmount += params.tax.netAmount;
      existing.taxAmount += params.tax.taxAmount;
      existing.totalAmount += params.tax.totalAmount;
      existing.itemCount = (existing.itemCount ?? 1) + 1;
      if (existing.documentRef === '—' && cleanRef) {
        existing.documentRef = cleanRef;
        existing.description = `Factura ${cleanRef}`;
      }
      if (existing.counterparty === 'Proveedor sin especificar' && cleanVendor) {
        existing.counterparty = cleanVendor;
      }
      return;
    }

    groupedCreditMap.set(groupKey, {
      id: `grp-${groupKey}`,
      date: params.date,
      sourceLabel: params.sourceLabel,
      documentRef: cleanRef || '—',
      counterparty: cleanVendor || 'Proveedor sin especificar',
      description: cleanRef ? `Factura ${cleanRef}` : 'Factura de compra',
      netAmount: params.tax.netAmount,
      taxAmount: params.tax.taxAmount,
      totalAmount: params.tax.totalAmount,
      itemCount: 1,
    });
  };

  for (const project of projects) {
    for (const exp of project.expenses ?? []) {
      if (exp.documentType !== 'factura' || !exp.date.startsWith(monthKey)) continue;
      const tax =
        (exp.netAmount ?? 0) > 0 || (exp.taxAmount ?? 0) > 0
          ? {
              netAmount: exp.netAmount ?? 0,
              taxAmount: exp.taxAmount ?? 0,
              totalAmount: exp.amount,
            }
          : calculateTaxBreakdown(exp.amount, 'factura', DEFAULT_TAX_PERCENT, false);

      addGroupedCreditItem({
        id: `pexp-${exp.id}`,
        originKey: `project:${project.id}`,
        sourceLabel: project.projectNumber,
        date: exp.date,
        documentRef: exp.documentRef || '',
        vendor: exp.vendor || '',
        receiptPath: exp.receiptPath,
        createdAt: exp.createdAt,
        tax,
      });
    }
  }

  for (const lp of logisticsPurchases) {
    if (lp.documentType !== 'factura' || !lp.date.startsWith(monthKey)) continue;
    const tax =
      lp.netAmount > 0 || lp.taxAmount > 0
        ? { netAmount: lp.netAmount, taxAmount: lp.taxAmount, totalAmount: lp.amount }
        : calculateTaxBreakdown(lp.amount, 'factura', DEFAULT_TAX_PERCENT, false);

    addGroupedCreditItem({
      id: `lp-${lp.id}`,
      originKey: 'logistics',
      sourceLabel: 'Logística',
      date: lp.date,
      documentRef: lp.documentRef || '',
      vendor: lp.vendor || '',
      receiptPath: lp.receiptPath,
      createdAt: lp.createdAt,
      tax,
    });
  }

  let deduplicatedCreditCount = 0;
  for (const row of groupedCreditMap.values()) {
    const normRef = normalizeInvoiceRef(row.documentRef === '—' ? '' : row.documentRef);
    const vendorNorm =
      row.counterparty === 'Proveedor sin especificar' || row.counterparty === '—'
        ? ''
        : row.counterparty.trim().toLowerCase();
    const isDuplicatePayable =
      Boolean(normRef) &&
      payableInvoiceRefs.some((p) => {
        if (p.ref !== normRef) return false;
        if (!p.vendorNorm || !vendorNorm) return true;
        return p.vendorNorm === vendorNorm || p.vendorNorm.includes(vendorNorm) || vendorNorm.includes(p.vendorNorm);
      });
    if (isDuplicatePayable) {
      deduplicatedCreditCount += 1;
      continue;
    }
    creditItems.push(row);
  }

  const sortByDate = (a: IvaReportRow, b: IvaReportRow) => b.date.localeCompare(a.date);
  debitItems.sort(sortByDate);
  creditItems.sort(sortByDate);

  const totalDebitNet = debitItems.reduce((acc, r) => acc + r.netAmount, 0);
  const totalDebitIva = debitItems.reduce((acc, r) => acc + r.taxAmount, 0);
  const totalCreditNet = creditItems.reduce((acc, r) => acc + r.netAmount, 0);
  const totalCreditIva = creditItems.reduce((acc, r) => acc + r.taxAmount, 0);

  return {
    monthKey,
    debitItems,
    creditItems,
    totalDebitNet,
    totalDebitIva,
    totalCreditNet,
    totalCreditIva,
    ivaBalance: totalDebitIva - totalCreditIva,
    deduplicatedCreditCount,
  };
}

export function calculateBreakEvenRevenue(
  monthlyFixedTotal: number,
  targetMarginPercent: number,
): number {
  if (!Number.isFinite(monthlyFixedTotal) || monthlyFixedTotal <= 0) return 0;
  if (!Number.isFinite(targetMarginPercent) || targetMarginPercent <= 0) return 0;
  return roundCLP(monthlyFixedTotal / (targetMarginPercent / 100));
}

function escapeCsvCell(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw.trimStart()) ? `'${raw}` : raw;
  if (/[;"\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildFinanceLedgerCsv(
  ledger: UnifiedCashMovement[],
  periodLabel: string,
): string {
  const rows: unknown[][] = [
    ['WorkDesk — Reporte Financiero'],
    ['Período', periodLabel],
    [],
    [
      'Fecha',
      'Tipo',
      'Origen',
      'Categoría',
      'Descripción',
      'Contraparte',
      'Proyecto / Destino',
      'Medio de pago',
      'Documento',
      'N° Doc',
      'Monto CLP',
    ],
  ];

  for (const row of ledger) {
    const signedAmount = row.txType === 'ingreso' ? row.amount : -row.amount;
    rows.push([
      row.date,
      FINANCE_TX_TYPE_LABELS[row.txType],
      row.source === 'proyecto'
        ? 'Proyecto'
        : row.source === 'logistica'
          ? 'Logística'
          : 'Empresa',
      getFinanceCategoryLabel(row.category),
      row.description,
      row.counterparty,
      row.projectLabel,
      row.paymentMethod,
      row.documentType,
      row.documentRef,
      signedAmount,
    ]);
  }

  return '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(';')).join('\r\n');
}

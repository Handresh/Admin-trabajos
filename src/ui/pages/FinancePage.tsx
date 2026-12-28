import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Download,
  Image,
  Landmark,
  Pencil,
  Percent,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  Wallet,
} from 'lucide-react';
import { formatCLP, formatDateCL, getCurrentMonthISO, getTodayISO } from '@/domain/currency';
import {
  buildFinanceLedgerCsv,
  buildUnifiedLedger,
  calculateBreakEvenRevenue,
  calculateFinanceSummary,
  calculateMonthlyIvaReport,
  calculateProjectsProfitability,
  filterLedgerByPeriod,
  FINANCE_OBLIGATION_STATUS_LABELS,
  FINANCE_PAYMENT_METHOD_LABELS,
  getEffectiveObligationStatus,
  getFinanceCategoryLabel,
  type CashMovementSource,
} from '@/domain/financeHelpers';
import { canViewFinance } from '@/domain/permissions';
import type {
  FinanceObligation,
  FinanceObligationDirection,
  FinanceObligationInput,
  FinanceObligationPaymentInput,
  FinanceRecurringExpense,
  FinanceRecurringExpenseInput,
  FinanceTransaction,
  FinanceTransactionInput,
  FinanceTransactionType,
} from '@/domain/types';
import { uploadReceiptFile } from '@/infrastructure/supabase/receiptStorage';
import { useApp } from '@/state/AppContext';
import { EmptyState } from '@/ui/components/EmptyState';
import {
  FinanceObligationModal,
  FinanceObligationPaymentModal,
} from '@/ui/components/FinanceObligationModal';
import { FinanceRecurringModal } from '@/ui/components/FinanceRecurringModal';
import { FinanceTransactionModal } from '@/ui/components/FinanceTransactionModal';
import { MacSelect } from '@/ui/components/MacSelect';
import { ReceiptViewerModal } from '@/ui/components/ReceiptViewerModal';

type FinanceTab = 'summary' | 'movements' | 'obligations' | 'iva' | 'fixed';

const SOURCE_BADGE_STYLES: Record<CashMovementSource, string> = {
  proyecto: 'bg-[#007AFF]/12 text-[#0055B3] border-[#007AFF]/20',
  logistica: 'bg-[#0D9488]/12 text-[#0F766E] border-[#0D9488]/25',
  empresa: 'bg-[#5856D6]/12 text-[#4B49C8] border-[#5856D6]/20',
};

const OBL_STATUS_STYLES: Record<string, string> = {
  pendiente: 'bg-[#FF9500]/12 text-[#B25E00] border-[#FF9500]/25',
  parcial: 'bg-[#007AFF]/12 text-[#0055B3] border-[#007AFF]/20',
  pagada: 'bg-[#34C759]/12 text-[#1E7E34] border-[#34C759]/25',
  vencida: 'bg-[#FF3B30]/10 text-[#C1121F] border-[#FF3B30]/25',
  anulada: 'bg-black/[0.06] text-[#6E6E73] border-black/10',
};

export const FinancePage: React.FC = () => {
  const {
    currentUser,
    workspace,
    createFinanceTransaction,
    updateFinanceTransaction,
    deleteFinanceTransaction,
    createFinanceObligation,
    updateFinanceObligation,
    registerObligationPayment,
    deleteFinanceObligation,
    createFinanceRecurringExpense,
    updateFinanceRecurringExpense,
    deleteFinanceRecurringExpense,
    applyMonthlyRecurringExpenses,
    paySingleRecurringExpense,
    attachFinanceTransactionReceipt,
    notify,
  } = useApp();

  const [tab, setTab] = useState<FinanceTab>('summary');
  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentMonthISO());
  const [showAllHistory, setShowAllHistory] = useState(false);

  const [movSearch, setMovSearch] = useState('');
  const [movSourceFilter, setMovSourceFilter] = useState<'all' | CashMovementSource>('all');
  const [movTypeFilter, setMovTypeFilter] = useState<'all' | FinanceTransactionType>('all');

  const [oblDirectionFilter, setOblDirectionFilter] = useState<'all' | FinanceObligationDirection>('all');
  const [oblStatusFilter, setOblStatusFilter] = useState<'all' | 'abiertas' | 'vencida' | 'pagada'>('abiertas');

  const [targetMarginPercent, setTargetMarginPercent] = useState('30');
  const [loadingRecurring, setLoadingRecurring] = useState(false);
  const [payingRecurringId, setPayingRecurringId] = useState<string | null>(null);
  const [uploadingReceiptTarget, setUploadingReceiptTarget] = useState<{
    recurringId: string;
    txId: string | null;
    label: string;
  } | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [viewerReceipt, setViewerReceipt] = useState<{
    title: string;
    subtitle?: string;
    path: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txDefaultType, setTxDefaultType] = useState<FinanceTransactionType>('egreso');
  const [txDefaultCategory, setTxDefaultCategory] = useState<string | undefined>(undefined);
  const [editingTx, setEditingTx] = useState<FinanceTransaction | null>(null);

  const [oblModalOpen, setOblModalOpen] = useState(false);
  const [editingObl, setEditingObl] = useState<FinanceObligation | null>(null);
  const [payingObl, setPayingObl] = useState<FinanceObligation | null>(null);

  const [recModalOpen, setRecModalOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<FinanceRecurringExpense | null>(null);

  const todayIso = getTodayISO();
  const isMonthlyOnlyTab = tab === 'iva' || tab === 'fixed';
  const activePeriod = showAllHistory && !isMonthlyOnlyTab ? 'all' : selectedMonth;

  const unifiedLedger = useMemo(() => {
    if (!workspace) return [];
    return buildUnifiedLedger(
      workspace.projects,
      workspace.logisticsPurchases,
      workspace.financeTransactions,
      workspace.clients,
    );
  }, [workspace]);

  const periodLedger = useMemo(
    () => filterLedgerByPeriod(unifiedLedger, activePeriod),
    [activePeriod, unifiedLedger],
  );

  const summary = useMemo(
    () =>
      calculateFinanceSummary(
        unifiedLedger,
        workspace?.financeObligations ?? [],
        activePeriod,
        todayIso,
      ),
    [activePeriod, todayIso, unifiedLedger, workspace?.financeObligations],
  );

  const profitability = useMemo(
    () =>
      calculateProjectsProfitability(
        workspace?.projects ?? [],
        workspace?.clients ?? [],
        workspace?.financeTransactions ?? [],
      ),
    [workspace?.clients, workspace?.financeTransactions, workspace?.projects],
  );

  const ivaReport = useMemo(
    () =>
      calculateMonthlyIvaReport(
        selectedMonth,
        workspace?.projects ?? [],
        workspace?.logisticsPurchases ?? [],
        workspace?.financeTransactions ?? [],
        workspace?.financeObligations ?? [],
      ),
    [selectedMonth, workspace],
  );

  const filteredMovements = useMemo(() => {
    const term = movSearch.trim().toLowerCase();
    return periodLedger.filter((row) => {
      if (movSourceFilter !== 'all' && row.source !== movSourceFilter) return false;
      if (movTypeFilter !== 'all' && row.txType !== movTypeFilter) return false;
      if (!term) return true;
      return [
        row.description,
        row.counterparty,
        row.projectLabel,
        row.documentRef,
        getFinanceCategoryLabel(row.category),
      ].some((v) => v.toLowerCase().includes(term));
    });
  }, [movSearch, movSourceFilter, movTypeFilter, periodLedger]);

  const filteredObligations = useMemo(() => {
    const list = workspace?.financeObligations ?? [];
    return list.filter((obl) => {
      if (oblDirectionFilter !== 'all' && obl.direction !== oblDirectionFilter) return false;
      const effective = getEffectiveObligationStatus(obl, todayIso);
      if (oblStatusFilter === 'abiertas') {
        return effective === 'pendiente' || effective === 'parcial' || effective === 'vencida';
      }
      if (oblStatusFilter === 'vencida') return effective === 'vencida';
      if (oblStatusFilter === 'pagada') return effective === 'pagada';
      return true;
    });
  }, [oblDirectionFilter, oblStatusFilter, todayIso, workspace?.financeObligations]);

  const partnerWithdrawals = useMemo(
    () =>
      periodLedger.filter((row) => row.source === 'empresa' && row.txType === 'retiro_socio'),
    [periodLedger],
  );

  if (!currentUser || !workspace || !canViewFinance(currentUser)) return null;

  const monthlyFixedTotal = workspace.financeRecurringExpenses
    .filter((item) => item.active)
    .reduce((acc, item) => acc + item.amount, 0);
  const breakEvenRevenue = calculateBreakEvenRevenue(
    monthlyFixedTotal,
    Number(targetMarginPercent) || 0,
  );

  const handleSaveTx = async (input: FinanceTransactionInput, editingId?: string) => {
    if (editingId) {
      await updateFinanceTransaction(editingId, input);
    } else {
      await createFinanceTransaction(input);
    }
  };

  const handleSaveObl = async (input: FinanceObligationInput, editingId?: string) => {
    if (editingId) {
      await updateFinanceObligation(editingId, input);
    } else {
      await createFinanceObligation(input);
    }
  };

  const handlePayment = async (obligationId: string, input: FinanceObligationPaymentInput) => {
    await registerObligationPayment(obligationId, input);
  };

  const handleSaveRec = async (input: FinanceRecurringExpenseInput, editingId?: string) => {
    if (editingId) {
      await updateFinanceRecurringExpense(editingId, input);
    } else {
      await createFinanceRecurringExpense(input);
    }
  };

  const handleApplyRecurring = async () => {
    setLoadingRecurring(true);
    try {
      await applyMonthlyRecurringExpenses(selectedMonth);
    } finally {
      setLoadingRecurring(false);
    }
  };

  const handlePaySingleRecurring = async (recurringId: string) => {
    setPayingRecurringId(recurringId);
    try {
      await paySingleRecurringExpense(recurringId, selectedMonth);
    } finally {
      setPayingRecurringId(null);
    }
  };

  const openReceiptUploadPicker = (target: {
    recurringId: string;
    txId: string | null;
    label: string;
  }) => {
    setUploadingReceiptTarget(target);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleReceiptFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = uploadingReceiptTarget;
    if (!file || !target) return;

    setUploadingReceipt(true);
    try {
      const path = await uploadReceiptFile(file, 'fin-fijo');
      if (target.txId) {
        await attachFinanceTransactionReceipt(target.txId, path);
      } else {
        await paySingleRecurringExpense(target.recurringId, selectedMonth, path);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo subir el comprobante.', 'error');
    } finally {
      setUploadingReceipt(false);
      setUploadingReceiptTarget(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleExportCsv = () => {
    const label = activePeriod === 'all' ? 'Todo el historial' : activePeriod;
    const csv = buildFinanceLedgerCsv(filteredMovements, label);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Finanzas-WorkDesk-${activePeriod}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalOperating = Math.max(1, summary.totalOperatingExpenses);
  const openOblCount = workspace.financeObligations.filter((o) => {
    const eff = getEffectiveObligationStatus(o, todayIso);
    return eff === 'pendiente' || eff === 'parcial' || eff === 'vencida';
  }).length;

  return (
    <div className="space-y-5">
      {/* Barra de pestañas + selector de período */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-[11px] bg-black/[0.055] p-1">
          {[
            { id: 'summary' as const, label: 'Resumen', icon: <Landmark className="h-3.5 w-3.5" />, color: 'bg-[#007AFF]' },
            { id: 'movements' as const, label: 'Movimientos', icon: <ArrowLeftRight className="h-3.5 w-3.5" />, color: 'bg-[#5856D6]' },
            {
              id: 'obligations' as const,
              label: 'Cobros y Pagos',
              icon: <CalendarClock className="h-3.5 w-3.5" />,
              color: 'bg-[#D97706]',
              badge: openOblCount > 0 ? openOblCount : undefined,
            },
            { id: 'iva' as const, label: 'IVA 19%', icon: <Percent className="h-3.5 w-3.5" />, color: 'bg-[#0D9488]' },
            { id: 'fixed' as const, label: 'Fijos y Retiros', icon: <Wallet className="h-3.5 w-3.5" />, color: 'bg-[#48484A]' },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? `${item.color} text-white shadow-sm`
                    : 'text-[#48484A] hover:bg-black/[0.05] hover:text-[#1D1D1F]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      active ? 'bg-white/25 text-white' : 'bg-[#D97706]/15 text-[#B45309]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative inline-flex items-center">
            <input
              type="month"
              aria-label="Mes contable"
              value={selectedMonth}
              disabled={showAllHistory && !isMonthlyOnlyTab}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value);
              }}
              className="mac-input mac-month-input !w-auto cursor-pointer !pr-8 text-xs disabled:cursor-not-allowed disabled:opacity-50"
            />
            <Calendar className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73]" />
          </div>
          {!isMonthlyOnlyTab && (
            <button
              type="button"
              onClick={() => setShowAllHistory((prev) => !prev)}
              className={`rounded-[10px] border px-3 py-2 text-xs font-semibold transition ${
                showAllHistory
                  ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#0066CC]'
                  : 'border-black/10 bg-white text-[#48484A] hover:bg-black/[0.03]'
              }`}
            >
              {showAllHistory ? 'Viendo todo' : 'Todo el historial'}
            </button>
          )}
        </div>
      </div>

      {/* ============================ RESUMEN ============================ */}
      {tab === 'summary' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#6E6E73]">
                <span>Ingresos del período</span>
                <TrendingUp className="h-4 w-4 text-[#34C759]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1E7E34]">
                {formatCLP(summary.totalIncome)}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E93]">
                Ingresos operativos (sin aportes de capital)
              </p>
            </div>

            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#6E6E73]">
                <span>Egresos operativos</span>
                <TrendingDown className="h-4 w-4 text-[#FF3B30]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#C1121F]">
                {formatCLP(summary.totalOperatingExpenses)}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E93]">Proyectos + Logística + Empresa</p>
            </div>

            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#6E6E73]">
                <span>Resultado operativo</span>
                <Landmark className="h-4 w-4 text-[#007AFF]" />
              </div>
              <p
                className={`mt-2 text-2xl font-semibold tracking-tight ${
                  summary.operatingProfit >= 0 ? 'text-[#1D1D1F]' : 'text-[#C1121F]'
                }`}
              >
                {formatCLP(summary.operatingProfit)}
              </p>
              <p className="mt-1 text-[11px] text-[#6E6E73]">
                Margen: <strong>{summary.operatingMarginPercent}%</strong>
              </p>
            </div>

            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#6E6E73]">
                <span>Flujo neto en caja</span>
                <Wallet className="h-4 w-4 text-[#5856D6]" />
              </div>
              <p
                className={`mt-2 text-2xl font-semibold tracking-tight ${
                  summary.netCashFlow >= 0 ? 'text-[#0066CC]' : 'text-[#C1121F]'
                }`}
              >
                {formatCLP(summary.netCashFlow)}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E93]">
                {summary.capitalContributions > 0
                  ? `Aportes: ${formatCLP(summary.capitalContributions)} · Retiros: ${formatCLP(summary.partnerWithdrawals)}`
                  : `Retiros socios: ${formatCLP(summary.partnerWithdrawals)}`}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {/* Desglose de egresos */}
            <div className="mac-surface space-y-3 p-4 lg:col-span-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6E6E73]">
                Distribución de egresos operativos
              </h2>
              {[
                { label: 'Proyectos (terreno)', amount: summary.projectExpenses, color: 'bg-[#007AFF]' },
                { label: 'Logística (compras stock)', amount: summary.logisticsExpenses, color: 'bg-[#0D9488]' },
                { label: 'Empresa (gastos generales)', amount: summary.companyExpenses, color: 'bg-[#5856D6]' },
              ].map((bar) => {
                const pct =
                  summary.totalOperatingExpenses > 0
                    ? Math.round((bar.amount / totalOperating) * 100)
                    : 0;
                return (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#1D1D1F]">{bar.label}</span>
                      <span className="font-semibold text-[#1D1D1F]">
                        {formatCLP(bar.amount)} <span className="font-normal text-[#8E8E93]">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-black/[0.06]">
                      <div className={`h-full rounded-full ${bar.color}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Por cobrar y por pagar */}
            <div className="mac-surface flex flex-col justify-between gap-3 p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6E6E73]">
                Pendientes en Cobros y Pagos
              </h2>
              <div className="space-y-2.5">
                <div className="rounded-xl border border-[#34C759]/25 bg-[#34C759]/[0.07] p-3">
                  <p className="text-[11px] font-medium text-[#1E7E34]">Por cobrar (Clientes)</p>
                  <p className="mt-0.5 text-lg font-bold text-[#1E7E34]">
                    {formatCLP(summary.pendingReceivables)}
                  </p>
                  {summary.overdueReceivables > 0 && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#C1121F]">
                      <AlertTriangle className="h-3 w-3" />
                      Vencido: {formatCLP(summary.overdueReceivables)}
                    </p>
                  )}
                </div>
                <div className="rounded-xl border border-[#FF3B30]/20 bg-[#FF3B30]/[0.06] p-3">
                  <p className="text-[11px] font-medium text-[#C1121F]">Por pagar (Proveedores)</p>
                  <p className="mt-0.5 text-lg font-bold text-[#C1121F]">
                    {formatCLP(summary.pendingPayables)}
                  </p>
                  {summary.overduePayables > 0 && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#C1121F]">
                      <AlertTriangle className="h-3 w-3" />
                      Vencido: {formatCLP(summary.overduePayables)}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Rentabilidad por proyecto */}
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-[#1D1D1F]">Rentabilidad por proyecto</h2>
            {profitability.length === 0 ? (
              <EmptyState
                icon={<Landmark className="h-6 w-6" />}
                title="Sin proyectos registrados"
                description="Cuando conviertas cotizaciones en proyectos podrás ver aquí su utilidad y margen en vivo."
              />
            ) : (
              <div className="mac-surface overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead className="border-b border-black/[0.06] bg-black/[0.02] text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                    <tr>
                      <th className="px-4 py-3">Proyecto</th>
                      <th className="px-4 py-3">Cliente</th>
                      <th className="px-4 py-3 text-right">Presupuesto</th>
                      <th className="px-4 py-3 text-right">Cobrado</th>
                      <th className="px-4 py-3 text-right">Gastado</th>
                      <th className="px-4 py-3 text-right">Utilidad actual</th>
                      <th className="px-4 py-3 text-right">Margen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {profitability.map((row) => (
                      <tr key={row.projectId} className="hover:bg-black/[0.015]">
                        <td className="px-4 py-3">
                          <span className="font-mono text-[10px] font-semibold text-[#007AFF]">
                            {row.projectNumber}
                          </span>
                          <p className="font-semibold text-[#1D1D1F]">{row.title}</p>
                        </td>
                        <td className="px-4 py-3 text-[#48484A]">{row.clientName}</td>
                        <td className="px-4 py-3 text-right text-[#48484A]">
                          {formatCLP(row.budgetAmount)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-[#1E7E34]">
                          {formatCLP(row.collected)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-[#C1121F]">
                          {formatCLP(row.spent)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-semibold ${
                            row.profit >= 0 ? 'text-[#1D1D1F]' : 'text-[#C1121F]'
                          }`}
                        >
                          {formatCLP(row.profit)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-[#48484A]">
                          {row.marginPercent}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================ MOVIMIENTOS ============================ */}
      {tab === 'movements' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#6E6E73]">
              Flujo consolidado de <strong>Proyectos</strong>, <strong>Logística</strong> y{' '}
              <strong>Empresa</strong> ({filteredMovements.length} movimientos).
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={handleExportCsv} className="mac-btn-secondary">
                <Download className="h-3.5 w-3.5" />
                <span>Exportar CSV</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingTx(null);
                  setTxDefaultType('ingreso');
                  setTxDefaultCategory('abono_proyecto');
                  setTxModalOpen(true);
                }}
                className="mac-btn-secondary border-[#34C759]/35 bg-[#34C759]/10 text-[#1E7E34] hover:bg-[#34C759]/20"
              >
                <Plus className="h-4 w-4" />
                <span>Abono a proyecto</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingTx(null);
                  setTxDefaultType('egreso');
                  setTxDefaultCategory(undefined);
                  setTxModalOpen(true);
                }}
                className="mac-btn-primary"
              >
                <Plus className="h-4 w-4" />
                <span>Nuevo movimiento</span>
              </button>
            </div>
          </div>

          <div className="mac-surface grid gap-3 p-3.5 md:grid-cols-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
              <input
                type="search"
                value={movSearch}
                onChange={(e) => setMovSearch(e.target.value)}
                placeholder="Buscar descripción, folio, contraparte…"
                className="mac-input !pl-8"
              />
            </div>

            <MacSelect
              aria-label="Filtrar por origen"
              value={movSourceFilter}
              onChange={(val) => setMovSourceFilter(val as 'all' | CashMovementSource)}
              options={[
                { value: 'all', label: 'Todos los orígenes' },
                { value: 'proyecto', label: 'Proyectos' },
                { value: 'logistica', label: 'Logística' },
                { value: 'empresa', label: 'Empresa (manual/fijos)' },
              ]}
            />

            <MacSelect
              aria-label="Filtrar por tipo"
              value={movTypeFilter}
              onChange={(val) => setMovTypeFilter(val as 'all' | FinanceTransactionType)}
              options={[
                { value: 'all', label: 'Todos los tipos' },
                { value: 'ingreso', label: 'Ingresos' },
                { value: 'egreso', label: 'Egresos' },
                { value: 'retiro_socio', label: 'Retiros de socio' },
              ]}
            />
          </div>

          {filteredMovements.length === 0 ? (
            <EmptyState
              icon={<ArrowLeftRight className="h-6 w-6" />}
              title="Sin movimientos en este período"
              description="Registra gastos generales de empresa o cambia el filtro de fecha para ver historial."
            />
          ) : (
            <div className="mac-surface overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-black/[0.06] bg-black/[0.02] text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                  <tr>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Origen</th>
                    <th className="px-4 py-3">Concepto / Categoría</th>
                    <th className="px-4 py-3">Contraparte</th>
                    <th className="px-4 py-3">Documento</th>
                    <th className="px-4 py-3 text-right">Monto</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {filteredMovements.map((row) => {
                    const isIncome = row.txType === 'ingreso';
                    return (
                      <tr key={row.id} className="hover:bg-black/[0.015]">
                        <td className="whitespace-nowrap px-4 py-3 text-[#48484A]">
                          {formatDateCL(row.date)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SOURCE_BADGE_STYLES[row.source]}`}
                          >
                            {row.source === 'proyecto'
                              ? 'Proyecto'
                              : row.source === 'logistica'
                                ? 'Logística'
                                : 'Empresa'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1D1D1F]">{row.description}</p>
                          <p className="text-[10px] text-[#8E8E93]">
                            {getFinanceCategoryLabel(row.category)} · {row.projectLabel}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-[#48484A]">{row.counterparty || '—'}</td>
                        <td className="px-4 py-3 text-[#48484A]">
                          <span className="capitalize">
                            {row.documentType.replace(/_/g, ' ')}
                          </span>
                          {row.documentRef && (
                            <span className="ml-1 font-mono text-[10px] text-[#8E8E93]">
                              {row.documentRef}
                            </span>
                          )}
                        </td>
                        <td
                          className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${
                            isIncome ? 'text-[#1E7E34]' : 'text-[#C1121F]'
                          }`}
                        >
                          {isIncome ? '+' : '−'}
                          {formatCLP(row.amount)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {row.editableTransaction ? (
                            <div className="inline-flex items-center gap-1">
                              {row.receiptPath && (() => {
                                const isPdfReceipt =
                                  row.receiptPath.toLowerCase().endsWith('.pdf') ||
                                  row.receiptPath.startsWith('data:application/pdf');
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setViewerReceipt({
                                        title: row.description,
                                        subtitle: `${formatDateCL(row.date)} · ${row.counterparty || 'Empresa'}`,
                                        path: row.receiptPath!,
                                      })
                                    }
                                    className="rounded-lg p-1.5 text-[#007AFF] hover:bg-[#007AFF]/10"
                                    title={isPdfReceipt ? 'Ver comprobante PDF' : 'Ver comprobante'}
                                  >
                                    {isPdfReceipt ? (
                                      <ReceiptText className="h-3.5 w-3.5" />
                                    ) : (
                                      <Image className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                );
                              })()}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTx(row.editableTransaction!);
                                  setTxModalOpen(true);
                                }}
                                className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F]"
                                title="Editar"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (window.confirm(`¿Eliminar "${row.description}"?`)) {
                                    void deleteFinanceTransaction(row.editableTransaction!.id);
                                  }
                                }}
                                className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-[#FF3B30]/10 hover:text-[#C1121F]"
                                title="Eliminar"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : row.receiptPath ? (
                            <button
                              type="button"
                              onClick={() =>
                                setViewerReceipt({
                                  title: row.description,
                                  subtitle: `${formatDateCL(row.date)} · ${row.counterparty || row.projectLabel}`,
                                  path: row.receiptPath!,
                                })
                              }
                              className="rounded-lg p-1.5 text-[#007AFF] hover:bg-[#007AFF]/10"
                              title="Ver comprobante"
                            >
                              <Image className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span className="text-[10px] text-[#AEAEB2]">Automático</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ============================ COBROS Y PAGOS ============================ */}
      {tab === 'obligations' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="mac-surface p-4">
              <p className="text-xs font-medium text-[#6E6E73]">Total por cobrar</p>
              <p className="mt-1.5 text-2xl font-semibold text-[#1E7E34]">
                {formatCLP(summary.pendingReceivables)}
              </p>
              {summary.overdueReceivables > 0 && (
                <p className="mt-1 text-[11px] font-medium text-[#C1121F]">
                  Vencido: {formatCLP(summary.overdueReceivables)}
                </p>
              )}
            </div>
            <div className="mac-surface p-4">
              <p className="text-xs font-medium text-[#6E6E73]">Total por pagar</p>
              <p className="mt-1.5 text-2xl font-semibold text-[#C1121F]">
                {formatCLP(summary.pendingPayables)}
              </p>
              {summary.overduePayables > 0 && (
                <p className="mt-1 text-[11px] font-medium text-[#C1121F]">
                  Vencido: {formatCLP(summary.overduePayables)}
                </p>
              )}
            </div>
            <div className="mac-surface p-4">
              <p className="text-xs font-medium text-[#6E6E73]">Posición neta pendiente</p>
              <p
                className={`mt-1.5 text-2xl font-semibold ${
                  summary.pendingReceivables - summary.pendingPayables >= 0
                    ? 'text-[#0066CC]'
                    : 'text-[#C1121F]'
                }`}
              >
                {formatCLP(summary.pendingReceivables - summary.pendingPayables)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <MacSelect
                size="sm"
                className="!w-auto min-w-[180px]"
                value={oblDirectionFilter}
                onChange={(val) =>
                  setOblDirectionFilter(val as 'all' | FinanceObligationDirection)
                }
                options={[
                  { value: 'all', label: 'Por cobrar y por pagar' },
                  { value: 'por_cobrar', label: 'Solo Por cobrar' },
                  { value: 'por_pagar', label: 'Solo Por pagar' },
                ]}
              />
              <MacSelect
                size="sm"
                className="!w-auto min-w-[180px]"
                value={oblStatusFilter}
                onChange={(val) =>
                  setOblStatusFilter(
                    val as 'all' | 'abiertas' | 'vencida' | 'pagada',
                  )
                }
                options={[
                  { value: 'abiertas', label: 'Pendientes / Vencidas' },
                  { value: 'vencida', label: 'Solo Vencidas' },
                  { value: 'pagada', label: 'Solo Pagadas' },
                  { value: 'all', label: 'Todos los estados' },
                ]}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingObl(null);
                setOblModalOpen(true);
              }}
              className="mac-btn-primary"
            >
              <Plus className="h-4 w-4" />
              <span>Nuevo registro</span>
            </button>
          </div>

          {filteredObligations.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="h-6 w-6" />}
              title="Sin cuentas por cobrar o pagar"
              description="Registra facturas a crédito o estados de pago pendientes para controlar vencimientos."
            />
          ) : (
            <div className="mac-surface overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-black/[0.06] bg-black/[0.02] text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                  <tr>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Concepto / Contraparte</th>
                    <th className="px-4 py-3">Vencimiento</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Pendiente</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {filteredObligations.map((obl) => {
                    const effective = getEffectiveObligationStatus(obl, todayIso);
                    const pending = Math.max(0, obl.totalAmount - obl.paidAmount);
                    const isReceivable = obl.direction === 'por_cobrar';
                    return (
                      <tr key={obl.id} className="hover:bg-black/[0.015]">
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              isReceivable
                                ? 'bg-[#34C759]/12 text-[#1E7E34]'
                                : 'bg-[#FF3B30]/10 text-[#C1121F]'
                            }`}
                          >
                            {isReceivable ? (
                              <ArrowDownLeft className="h-3 w-3" />
                            ) : (
                              <ArrowUpRight className="h-3 w-3" />
                            )}
                            {isReceivable ? 'Por cobrar' : 'Por pagar'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1D1D1F]">{obl.title}</p>
                          <p className="text-[10px] text-[#8E8E93]">
                            {obl.counterparty || '—'}
                            {obl.documentRef ? ` · ${obl.documentRef}` : ''}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-[#48484A]">
                          {formatDateCL(obl.dueDate)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right text-[#48484A]">
                          {formatCLP(obl.totalAmount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-[#1D1D1F]">
                          {formatCLP(pending)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${OBL_STATUS_STYLES[effective]}`}
                          >
                            {FINANCE_OBLIGATION_STATUS_LABELS[effective]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {pending > 0 && obl.status !== 'anulada' && (
                              <button
                                type="button"
                                onClick={() => setPayingObl(obl)}
                                className="rounded-lg border border-[#007AFF]/25 bg-[#007AFF]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0066CC] hover:bg-[#007AFF]/15"
                              >
                                {isReceivable ? 'Cobrar' : 'Pagar'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingObl(obl);
                                setOblModalOpen(true);
                              }}
                              className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F]"
                              title="Editar"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`¿Eliminar "${obl.title}"?`)) {
                                  void deleteFinanceObligation(obl.id);
                                }
                              }}
                              className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-[#FF3B30]/10 hover:text-[#C1121F]"
                              title="Eliminar"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ============================ IVA 19% ============================ */}
      {tab === 'iva' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="mac-surface p-4">
              <p className="text-xs font-medium text-[#6E6E73]">IVA Débito (Ventas facturadas)</p>
              <p className="mt-1.5 text-2xl font-semibold text-[#C1121F]">
                {formatCLP(ivaReport.totalDebitIva)}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E93]">
                Base neta: {formatCLP(ivaReport.totalDebitNet)} ({ivaReport.debitItems.length} fact.)
              </p>
            </div>
            <div className="mac-surface p-4">
              <p className="text-xs font-medium text-[#6E6E73]">IVA Crédito (Compras facturadas)</p>
              <p className="mt-1.5 text-2xl font-semibold text-[#1E7E34]">
                {formatCLP(ivaReport.totalCreditIva)}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E93]">
                Base neta: {formatCLP(ivaReport.totalCreditNet)} ({ivaReport.creditItems.length} fact.)
              </p>
            </div>
            <div className="mac-surface p-4">
              <p className="text-xs font-medium text-[#6E6E73]">
                Estimación F29 ({selectedMonth})
              </p>
              <p
                className={`mt-1.5 text-2xl font-semibold ${
                  ivaReport.ivaBalance > 0 ? 'text-[#B25E00]' : 'text-[#0D9488]'
                }`}
              >
                {formatCLP(Math.abs(ivaReport.ivaBalance))}
              </p>
              <p className="mt-1 text-[11px] font-medium text-[#48484A]">
                {ivaReport.ivaBalance > 0 ? 'IVA estimado a pagar' : 'Remanente estimado a favor'}
              </p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E6E73]">
                Facturas de Venta (Débito)
              </h3>
              {ivaReport.debitItems.length === 0 ? (
                <EmptyState
                  icon={<ReceiptText className="h-5 w-5" />}
                  title="Sin facturas de venta en este mes"
                  description="Las facturas por cobrar y los ingresos con factura aparecerán aquí."
                />
              ) : (
                <div className="mac-surface overflow-x-auto">
                  <table className="w-full min-w-[440px] text-left text-xs">
                    <thead className="border-b border-black/[0.06] bg-black/[0.02] text-[10px] font-semibold uppercase text-[#8E8E93]">
                      <tr>
                        <th className="px-3 py-2.5">Fecha / Folio</th>
                        <th className="px-3 py-2.5">Detalle</th>
                        <th className="px-3 py-2.5 text-right">Neto</th>
                        <th className="px-3 py-2.5 text-right">IVA 19%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05]">
                      {ivaReport.debitItems.map((row) => (
                        <tr key={row.id}>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[#48484A]">
                            {formatDateCL(row.date)}
                            <p className="font-mono text-[10px] text-[#8E8E93]">{row.documentRef}</p>
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-medium text-[#1D1D1F]">{row.description}</p>
                            <p className="text-[10px] text-[#8E8E93]">{row.counterparty}</p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right text-[#48484A]">
                            {formatCLP(row.netAmount)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-[#C1121F]">
                            {formatCLP(row.taxAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E6E73]">
                Facturas de Compra (Crédito)
              </h3>
              {ivaReport.creditItems.length === 0 ? (
                <EmptyState
                  icon={<ReceiptText className="h-5 w-5" />}
                  title="Sin facturas de compra en este mes"
                  description="Se suman automáticamente desde Proyectos, Logística, Empresa y Por pagar."
                />
              ) : (
                <div className="mac-surface overflow-x-auto">
                  <table className="w-full min-w-[440px] text-left text-xs">
                    <thead className="border-b border-black/[0.06] bg-black/[0.02] text-[10px] font-semibold uppercase text-[#8E8E93]">
                      <tr>
                        <th className="px-3 py-2.5">Fecha / Origen</th>
                        <th className="px-3 py-2.5">Factura / Proveedor</th>
                        <th className="px-3 py-2.5 text-right">Neto</th>
                        <th className="px-3 py-2.5 text-right">IVA 19%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05]">
                      {ivaReport.creditItems.map((row) => (
                        <tr key={row.id}>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[#48484A]">
                            {formatDateCL(row.date)}
                            <p className="text-[10px] font-semibold text-[#007AFF]">
                              {row.sourceLabel}
                            </p>
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-medium text-[#1D1D1F]">
                              {row.counterparty !== '—' ? row.counterparty : row.description}
                            </p>
                            <p className="text-[10px] text-[#8E8E93]">
                              {row.documentRef !== '—' ? `Factura N° ${row.documentRef}` : row.description}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right text-[#48484A]">
                            {formatCLP(row.netAmount)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-[#1E7E34]">
                            {formatCLP(row.taxAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <p className="text-[11px] text-[#8E8E93]">
            * Cálculo referencial interno basado en documentos marcados como <strong>Factura</strong>. Valida siempre la declaración final del F29 con tu contador y el Registro de Compras y Ventas del SII.
            {(ivaReport.deduplicatedCreditCount ?? 0) > 0 && (
              <span className="ml-1 font-medium text-[#0066CC]">
                Se omitieron automáticamente {ivaReport.deduplicatedCreditCount} factura(s) duplicada(s) entre Compras y Cuentas por Pagar.
              </span>
            )}
          </p>
        </div>
      )}

      {/* ============================ FIJOS Y RETIROS ============================ */}
      {tab === 'fixed' && (
        <div className="space-y-6">
          {/* Gastos Fijos Mensuales + Punto de Equilibrio */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              <div className="mac-surface p-4">
                <p className="text-xs font-medium text-[#6E6E73]">Total gastos fijos activos / mes</p>
                <p className="mt-1.5 text-2xl font-semibold text-[#1D1D1F]">
                  {formatCLP(monthlyFixedTotal)}
                </p>
                <p className="mt-1 text-[11px] text-[#8E8E93]">
                  {workspace.financeRecurringExpenses.filter((r) => r.active).length} plantillas activas
                </p>
              </div>
              <div className="mac-surface flex flex-col justify-between gap-2 p-4 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#1D1D1F]">
                      Punto de equilibrio mensual estimado
                    </p>
                    <p className="text-[11px] text-[#6E6E73]">
                      Facturación mínima para cubrir los costos fijos según margen objetivo
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-[#6E6E73]">Margen %:</span>
                    <input
                      type="number"
                      min="1"
                      max="99"
                      value={targetMarginPercent}
                      onChange={(e) => setTargetMarginPercent(e.target.value)}
                      className="mac-input !w-20 text-right text-xs"
                    />
                  </div>
                </div>
                <p className="text-2xl font-bold text-[#007AFF]">{formatCLP(breakEvenRevenue)}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1D1D1F]">
                Plantillas de gastos fijos mensuales
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={loadingRecurring || monthlyFixedTotal <= 0}
                  onClick={() => void handleApplyRecurring()}
                  className="mac-btn-secondary"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingRecurring ? 'animate-spin' : ''}`} />
                  <span>Pagar fijos de {selectedMonth}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingRec(null);
                    setRecModalOpen(true);
                  }}
                  className="mac-btn-primary"
                >
                  <Plus className="h-4 w-4" />
                  <span>Nuevo gasto fijo</span>
                </button>
              </div>
            </div>

            {workspace.financeRecurringExpenses.length === 0 ? (
              <EmptyState
                icon={<Wallet className="h-6 w-6" />}
                title="Sin gastos fijos configurados"
                description="Agrega arriendo, contador, internet o sueldos administrativos para pagarlos con un clic cada mes."
              />
            ) : (
              <div className="mac-surface overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="border-b border-black/[0.06] bg-black/[0.02] text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                    <tr>
                      <th className="px-4 py-3">Gasto fijo</th>
                      <th className="px-4 py-3">Día</th>
                      <th className="px-4 py-3">Estado {selectedMonth}</th>
                      <th className="px-4 py-3 text-right">Monto mensual</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {workspace.financeRecurringExpenses.map((item) => {
                      const paidTx =
                        workspace.financeTransactions.find(
                          (tx) =>
                            tx.recurringId === item.id && tx.txDate.startsWith(selectedMonth),
                        ) ?? null;
                      const isPayingThis = payingRecurringId === item.id;
                      const isUploadingThis =
                        uploadingReceipt && uploadingReceiptTarget?.recurringId === item.id;
                      return (
                        <tr key={item.id} className={item.active ? '' : 'opacity-55'}>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#1D1D1F]">{item.name}</p>
                            <p className="text-[10px] text-[#8E8E93]">
                              {getFinanceCategoryLabel(item.category)}
                              {item.counterparty ? ` · ${item.counterparty}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-[#48484A]">Día {item.dayOfMonth}</td>
                          <td className="px-4 py-3">
                            {!item.active ? (
                              <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10px] font-semibold text-[#6E6E73]">
                                Inactivo
                              </span>
                            ) : paidTx ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#34C759]/12 px-2 py-0.5 text-[10px] font-semibold text-[#1E7E34]">
                                <CheckCircle2 className="h-3 w-3" />
                                Pagado
                              </span>
                            ) : (
                              <span className="rounded-full bg-[#FF9500]/12 px-2 py-0.5 text-[10px] font-semibold text-[#B25E00]">
                                Pendiente
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-[#1D1D1F]">
                            {formatCLP(item.amount)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              {item.active && !paidTx && (
                                <button
                                  type="button"
                                  disabled={isPayingThis || isUploadingThis}
                                  onClick={() => void handlePaySingleRecurring(item.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#34C759]/12 px-2 py-1 text-[11px] font-semibold text-[#1E7E34] transition hover:bg-[#34C759]/20 disabled:opacity-50"
                                  title={`Pagar ${item.name} (${selectedMonth})`}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>{isPayingThis ? 'Pagando…' : 'Pagar'}</span>
                                </button>
                              )}
                              {paidTx?.receiptPath && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setViewerReceipt({
                                      title: item.name,
                                      subtitle: `Pagado ${formatDateCL(paidTx.txDate)} · ${selectedMonth}`,
                                      path: paidTx.receiptPath!,
                                    })
                                  }
                                  className="rounded-lg p-1.5 text-[#007AFF] hover:bg-[#007AFF]/10"
                                  title="Ver comprobante de pago"
                                >
                                  <Image className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {(item.active || paidTx) && (
                                <button
                                  type="button"
                                  disabled={isUploadingThis || isPayingThis}
                                  onClick={() =>
                                    openReceiptUploadPicker({
                                      recurringId: item.id,
                                      txId: paidTx?.id ?? null,
                                      label: item.name,
                                    })
                                  }
                                  className="rounded-lg p-1.5 text-[#0D9488] hover:bg-[#0D9488]/10 disabled:opacity-50"
                                  title={
                                    paidTx?.receiptPath
                                      ? 'Reemplazar comprobante de pago'
                                      : paidTx
                                        ? 'Subir comprobante de pago'
                                        : 'Subir comprobante y marcar como pagado'
                                  }
                                >
                                  <Upload className={`h-3.5 w-3.5 ${isUploadingThis ? 'animate-pulse' : ''}`} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRec(item);
                                  setRecModalOpen(true);
                                }}
                                className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F]"
                                title="Editar"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (window.confirm(`¿Eliminar gasto fijo "${item.name}"?`)) {
                                    void deleteFinanceRecurringExpense(item.id);
                                  }
                                }}
                                className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-[#FF3B30]/10 hover:text-[#C1121F]"
                                title="Eliminar"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Retiros de socios */}
          <div className="space-y-3 border-t border-black/[0.06] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#1D1D1F]">
                  Retiros de socios / utilidades
                </h2>
                <p className="text-xs text-[#6E6E73]">
                  Total en el período: <strong>{formatCLP(summary.partnerWithdrawals)}</strong>{' '}
                  (se separa de los gastos operativos).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingTx(null);
                  setTxDefaultType('retiro_socio');
                  setTxModalOpen(true);
                }}
                className="mac-btn-secondary"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Registrar retiro</span>
              </button>
            </div>

            {partnerWithdrawals.length === 0 ? (
              <EmptyState
                icon={<Wallet className="h-5 w-5" />}
                title="Sin retiros de socios en este período"
                description="Registra retiros de utilidades aquí para no distorsionar los gastos de operación."
              />
            ) : (
              <div className="mac-surface overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead className="border-b border-black/[0.06] bg-black/[0.02] text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                    <tr>
                      <th className="px-4 py-3">Fecha</th>
                      <th className="px-4 py-3">Descripción</th>
                      <th className="px-4 py-3">Socio</th>
                      <th className="px-4 py-3">Medio</th>
                      <th className="px-4 py-3 text-right">Monto</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05]">
                    {partnerWithdrawals.map((row) => (
                      <tr key={row.id}>
                        <td className="whitespace-nowrap px-4 py-3 text-[#48484A]">
                          {formatDateCL(row.date)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#1D1D1F]">
                          {row.description}
                        </td>
                        <td className="px-4 py-3 text-[#48484A]">{row.counterparty || '—'}</td>
                        <td className="px-4 py-3 text-[#48484A]">
                          {FINANCE_PAYMENT_METHOD_LABELS[
                            row.editableTransaction?.paymentMethod ?? 'transferencia'
                          ] ?? row.paymentMethod}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-[#48484A]">
                          {formatCLP(row.amount)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {row.editableTransaction && (
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`¿Eliminar retiro "${row.description}"?`)) {
                                  void deleteFinanceTransaction(row.editableTransaction!.id);
                                }
                              }}
                              className="rounded-lg p-1.5 text-[#6E6E73] hover:bg-[#FF3B30]/10 hover:text-[#C1121F]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <FinanceTransactionModal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        editingTx={editingTx}
        defaultTxType={txDefaultType}
        defaultCategory={txDefaultCategory}
        projects={workspace.projects}
        company={workspace.company}
        currentUserName={currentUser.fullName}
        onViewReceipt={(info) => setViewerReceipt(info)}
        onSave={handleSaveTx}
      />

      <FinanceObligationModal
        open={oblModalOpen}
        onClose={() => setOblModalOpen(false)}
        editingObligation={editingObl}
        clients={workspace.clients}
        projects={workspace.projects}
        onSave={handleSaveObl}
      />

      <FinanceObligationPaymentModal
        obligation={payingObl}
        onClose={() => setPayingObl(null)}
        onConfirm={handlePayment}
      />

      <FinanceRecurringModal
        open={recModalOpen}
        onClose={() => setRecModalOpen(false)}
        editingItem={editingRec}
        onSave={handleSaveRec}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        onChange={(e) => void handleReceiptFileSelected(e)}
      />

      <ReceiptViewerModal
        open={Boolean(viewerReceipt)}
        title={viewerReceipt?.title ?? 'Comprobante de pago'}
        subtitle={viewerReceipt?.subtitle}
        receiptPath={viewerReceipt?.path ?? ''}
        onClose={() => setViewerReceipt(null)}
      />
    </div>
  );
};

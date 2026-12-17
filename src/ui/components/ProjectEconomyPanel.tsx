import React, { useEffect, useState } from 'react';
import { Layers, Pencil, Plus, Receipt, Trash2, Wallet } from 'lucide-react';
import { formatCLP, formatDateCL } from '@/domain/currency';
import {
  calculateProjectEconomySummary,
  PROJECT_ECONOMY_CATEGORY_META,
  PROJECT_ECONOMY_CATEGORY_ORDER,
  resolveProjectEstimates,
} from '@/domain/projectEconomy';
import type {
  Apu,
  Project,
  ProjectEconomyCategory,
  ProjectEconomyEstimates,
  ProjectExpenseInput,
  Quote,
} from '@/domain/types';

interface ProjectEconomyPanelProps {
  project: Project;
  linkedQuote: Quote | null;
  apus: Apu[];
  canEdit: boolean;
  onUpdateEconomy: (
    projectId: string,
    budgetAmount: number | null,
    estimates: ProjectEconomyEstimates,
  ) => Promise<void>;
  onAddExpense: (projectId: string, input: ProjectExpenseInput) => Promise<void>;
  onDeleteExpense: (projectId: string, expenseId: string) => Promise<void>;
}

type CategoryFilter = 'all' | ProjectEconomyCategory;

export const ProjectEconomyPanel: React.FC<ProjectEconomyPanelProps> = ({
  project,
  linkedQuote,
  apus,
  canEdit,
  onUpdateEconomy,
  onAddExpense,
  onDeleteExpense,
}) => {
  const [editingEstimates, setEditingEstimates] = useState(false);
  const [budgetText, setBudgetText] = useState('');
  const [estimateTexts, setEstimateTexts] = useState<Record<ProjectEconomyCategory, string>>({
    mano_obra: '',
    materiales: '',
    maquinarias_herramientas: '',
    servicios: '',
  });
  const [savingEconomy, setSavingEconomy] = useState(false);

  const [expenseCategory, setExpenseCategory] =
    useState<ProjectEconomyCategory>('materiales');
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseAmountText, setExpenseAmountText] = useState('');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expenseRef, setExpenseRef] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  const resolved = resolveProjectEstimates(project, linkedQuote, apus);
  const fromQuoteApus = resolved.source === 'quote_apus';

  useEffect(() => {
    setEditingEstimates(false);
    setBudgetText(
      project.budgetAmount !== null && project.budgetAmount > 0
        ? String(project.budgetAmount)
        : '',
    );
    setEstimateTexts({
      mano_obra:
        resolved.estimates.mano_obra > 0 ? String(resolved.estimates.mano_obra) : '',
      materiales:
        resolved.estimates.materiales > 0 ? String(resolved.estimates.materiales) : '',
      maquinarias_herramientas:
        resolved.estimates.maquinarias_herramientas > 0
          ? String(resolved.estimates.maquinarias_herramientas)
          : '',
      servicios:
        resolved.estimates.servicios > 0 ? String(resolved.estimates.servicios) : '',
    });
  }, [
    project,
    resolved.estimates.mano_obra,
    resolved.estimates.materiales,
    resolved.estimates.maquinarias_herramientas,
    resolved.estimates.servicios,
  ]);

  const summary = calculateProjectEconomySummary(
    project.budgetAmount,
    resolved.estimates,
    project.expenses,
  );

  const handleSaveEstimates = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEconomy(true);
    try {
      const nextBudget = budgetText.trim() === '' ? null : Number(budgetText) || 0;
      const nextEstimates: ProjectEconomyEstimates = fromQuoteApus
        ? resolved.estimates
        : {
            mano_obra: Number(estimateTexts.mano_obra) || 0,
            materiales: Number(estimateTexts.materiales) || 0,
            maquinarias_herramientas: Number(estimateTexts.maquinarias_herramientas) || 0,
            servicios: Number(estimateTexts.servicios) || 0,
          };
      await onUpdateEconomy(project.id, nextBudget, nextEstimates);
      setEditingEstimates(false);
    } finally {
      setSavingEconomy(false);
    }
  };

  const handleAddExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingExpense(true);
    try {
      await onAddExpense(project.id, {
        category: expenseCategory,
        description: expenseDescription,
        amount: Number(expenseAmountText) || 0,
        date: expenseDate,
        documentRef: expenseRef,
      });
      setExpenseDescription('');
      setExpenseAmountText('');
      setExpenseRef('');
    } finally {
      setSavingExpense(false);
    }
  };

  const categoriesToShow =
    categoryFilter === 'all' ? PROJECT_ECONOMY_CATEGORY_ORDER : [categoryFilter];

  const isOverBudget = summary.remainingBudget < 0;

  return (
    <div className="space-y-5">
      {/* KPIs de Economía */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-black/[0.07] bg-white p-3.5 shadow-sm">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73]">
            Presupuesto total
          </span>
          <span className="mt-1 block text-lg font-bold text-[#007AFF]">
            {formatCLP(summary.totalBudget)}
          </span>
          <span className="mt-0.5 block text-[11px] text-[#6E6E73]">
            Monto asignado al proyecto
          </span>
        </div>

        <div className="rounded-xl border border-black/[0.07] bg-white p-3.5 shadow-sm">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73]">
            Total estimado
          </span>
          <span className="mt-1 block text-lg font-bold text-[#1D1D1F]">
            {formatCLP(summary.totalEstimated)}
          </span>
          <span className="mt-0.5 block text-[11px] text-[#6E6E73]">
            Suma de las 4 categorías
          </span>
        </div>

        <div className="rounded-xl border border-black/[0.07] bg-white p-3.5 shadow-sm">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73]">
            Total gastado
          </span>
          <span className="mt-1 block text-lg font-bold text-[#1D1D1F]">
            {formatCLP(summary.totalSpent)}
          </span>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.07]">
              <div
                className={`h-full rounded-full transition-all ${
                  summary.budgetUsagePercent > 100 ? 'bg-[#FF3B30]' : 'bg-[#007AFF]'
                }`}
                style={{ width: `${Math.min(100, summary.budgetUsagePercent)}%` }}
              />
            </div>
            <span className="text-[11px] font-semibold text-[#48484A]">
              {summary.budgetUsagePercent}%
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-black/[0.07] bg-white p-3.5 shadow-sm">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73]">
            {isOverBudget ? 'Sobregiro' : 'Saldo disponible'}
          </span>
          <span
            className={`mt-1 block text-lg font-bold ${
              isOverBudget ? 'text-[#FF3B30]' : 'text-[#34C759]'
            }`}
          >
            {formatCLP(summary.remainingBudget)}
          </span>
          <span className="mt-0.5 block text-[11px] text-[#6E6E73]">
            Presupuesto menos gastos
          </span>
        </div>
      </div>

      {/* Presupuesto y Estimados por categoría */}
      <div className="rounded-xl border border-black/[0.07] bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#007AFF]" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-xs font-semibold text-[#1D1D1F]">
                  Presupuesto y Estimados por Categoría (CLP)
                </h4>
                {fromQuoteApus && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#5856D6]/12 px-2 py-0.5 text-[10px] font-semibold text-[#4B49C8]">
                    <Layers className="h-3 w-3" />
                    Desde {resolved.matchedApuItems} APU(s) de {linkedQuote?.quoteNumber}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#6E6E73]">
                {fromQuoteApus
                  ? 'Calculados automáticamente desde los APUs asociados a la cotización del proyecto.'
                  : 'Desglose estimado en mano de obra, materiales, maquinarias y herramientas, y servicios.'}
              </p>
            </div>
          </div>

          {canEdit && !editingEstimates && (
            <button
              type="button"
              onClick={() => setEditingEstimates(true)}
              className="mac-btn-secondary !px-3 !py-1.5 text-xs"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>{fromQuoteApus ? 'Editar presupuesto' : 'Editar estimados'}</span>
            </button>
          )}
        </div>

        {editingEstimates ? (
          <form onSubmit={(e) => void handleSaveEstimates(e)} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#007AFF]">
                  Presupuesto total CLP
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  placeholder="0"
                  className="mac-input text-right text-xs font-semibold"
                  value={budgetText}
                  onChange={(e) => setBudgetText(e.target.value)}
                />
              </div>

              {PROJECT_ECONOMY_CATEGORY_ORDER.map((cat) => {
                const meta = PROJECT_ECONOMY_CATEGORY_META[cat];
                return (
                  <div key={cat}>
                    <label className="mb-1 block text-[11px] font-medium text-[#48484A]">
                      Est. {meta.shortLabel}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      placeholder="0"
                      disabled={fromQuoteApus}
                      title={
                        fromQuoteApus
                          ? 'Calculado automáticamente desde los APUs de la cotización'
                          : undefined
                      }
                      className="mac-input text-right text-xs"
                      value={estimateTexts[cat]}
                      onChange={(e) =>
                        setEstimateTexts((prev) => ({ ...prev, [cat]: e.target.value }))
                      }
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEstimates(false)}
                className="mac-btn-secondary !px-3 !py-1.5 text-xs"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingEconomy}
                className="mac-btn-primary !px-3 !py-1.5 text-xs"
              >
                {savingEconomy ? 'Guardando…' : 'Guardar estimados'}
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PROJECT_ECONOMY_CATEGORY_ORDER.map((cat) => {
              const meta = PROJECT_ECONOMY_CATEGORY_META[cat];
              const catSummary = summary.byCategory[cat];
              const over = catSummary.remaining < 0;
              return (
                <div
                  key={cat}
                  className="rounded-xl border border-black/[0.06] bg-[#FAFAFC] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold"
                      style={{ backgroundColor: meta.softBg, color: meta.accent }}
                      title={meta.label}
                    >
                      {meta.shortLabel}
                    </span>
                    <span className="text-[11px] font-semibold text-[#6E6E73]">
                      {catSummary.usagePercent}%
                    </span>
                  </div>

                  <div className="mt-2.5 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[#6E6E73]">Estimado:</span>
                      <span className="font-semibold text-[#1D1D1F]">
                        {formatCLP(catSummary.estimated)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#6E6E73]">Gastado:</span>
                      <span className="font-semibold text-[#1D1D1F]">
                        {formatCLP(catSummary.spent)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-black/[0.06] pt-1">
                      <span className="text-[#6E6E73]">
                        {over ? 'Sobregiro:' : 'Disponible:'}
                      </span>
                      <span
                        className={`font-bold ${over ? 'text-[#FF3B30]' : 'text-[#1E7E34]'}`}
                      >
                        {formatCLP(catSummary.remaining)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, catSummary.usagePercent)}%`,
                        backgroundColor: over ? '#FF3B30' : meta.accent,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Gastos del proyecto separados por categoría */}
      <div className="rounded-xl border border-black/[0.07] bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-[#007AFF]" />
            <div>
              <h4 className="text-xs font-semibold text-[#1D1D1F]">
                Gastos del Proyecto por Categoría
              </h4>
              <p className="text-[11px] text-[#6E6E73]">
                Control de gastos reales separados en mano de obra, materiales, maquinarias y herramientas, y servicios.
              </p>
            </div>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 rounded-[10px] bg-black/[0.05] p-1">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`rounded-[7px] px-2.5 py-1 text-[11px] font-medium transition ${
                categoryFilter === 'all'
                  ? 'bg-white text-[#1D1D1F] shadow-sm'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              Todas ({project.expenses.length})
            </button>
            {PROJECT_ECONOMY_CATEGORY_ORDER.map((cat) => {
              const meta = PROJECT_ECONOMY_CATEGORY_META[cat];
              const count = summary.byCategory[cat].count;
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-[7px] px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'bg-white text-[#1D1D1F] shadow-sm'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  {meta.shortLabel} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Formulario para registrar nuevo gasto */}
        {canEdit && (
          <form
            onSubmit={(e) => void handleAddExpenseSubmit(e)}
            className="mb-4 grid grid-cols-1 gap-2 rounded-xl border border-black/[0.07] bg-[#F5F5F7] p-3 sm:grid-cols-12"
          >
            <div className="sm:col-span-3">
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6E6E73]">
                Categoría
              </label>
              <select
                className="mac-input !py-1.5 text-xs"
                value={expenseCategory}
                onChange={(e) =>
                  setExpenseCategory(e.target.value as ProjectEconomyCategory)
                }
              >
                {PROJECT_ECONOMY_CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {PROJECT_ECONOMY_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6E6E73]">
                Descripción del gasto *
              </label>
              <input
                required
                className="mac-input !py-1.5 text-xs"
                placeholder="Ej: Compra cable EVA, arriendo…"
                value={expenseDescription}
                onChange={(e) => setExpenseDescription(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6E6E73]">
                Monto CLP *
              </label>
              <input
                required
                type="number"
                min={1}
                step="1"
                className="mac-input !py-1.5 text-right text-xs"
                placeholder="0"
                value={expenseAmountText}
                onChange={(e) => setExpenseAmountText(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6E6E73]">
                Fecha
              </label>
              <input
                type="date"
                className="mac-input !py-1.5 text-xs"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6E6E73]">
                Doc. / Ref.
              </label>
              <div className="flex gap-1.5">
                <input
                  className="mac-input !py-1.5 text-xs"
                  placeholder="FAC-123"
                  value={expenseRef}
                  onChange={(e) => setExpenseRef(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="mac-btn-primary shrink-0 !px-2.5 !py-1.5 text-xs"
                  title="Registrar gasto"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Listas de gastos separadas por categoría */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {categoriesToShow.map((cat) => {
            const meta = PROJECT_ECONOMY_CATEGORY_META[cat];
            const catSummary = summary.byCategory[cat];
            const catExpenses = project.expenses.filter((e) => e.category === cat);
            return (
              <div
                key={cat}
                className="flex flex-col rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3"
              >
                <div className="mb-2 flex items-center justify-between gap-2 border-b border-black/[0.06] pb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: meta.accent }}
                    />
                    <span className="text-xs font-semibold text-[#1D1D1F]">{meta.label}</span>
                    <span className="rounded-full bg-black/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-[#6E6E73]">
                      {catExpenses.length}
                    </span>
                  </div>
                  <div className="text-right text-[11px]">
                    <span className="font-bold text-[#1D1D1F]">
                      {formatCLP(catSummary.spent)}
                    </span>
                    <span className="text-[#6E6E73]">
                      {' '}
                      / {formatCLP(catSummary.estimated)}
                    </span>
                  </div>
                </div>

                {catExpenses.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-[#8E8E93]">
                    Sin gastos registrados en {meta.label.toLowerCase()}.
                  </p>
                ) : (
                  <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                    {catExpenses.map((exp) => (
                      <div
                        key={exp.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-black/[0.05] bg-white px-2.5 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-[#1D1D1F]">
                            {exp.description}
                          </p>
                          <p className="text-[10px] text-[#6E6E73]">
                            {formatDateCL(exp.date)}
                            {exp.documentRef ? ` • ${exp.documentRef}` : ''}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="font-semibold text-[#1D1D1F]">
                            {formatCLP(exp.amount)}
                          </span>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `¿Eliminar el gasto "${exp.description}" (${formatCLP(exp.amount)})?`,
                                  )
                                ) {
                                  void onDeleteExpense(project.id, exp.id);
                                }
                              }}
                              className="rounded p-1 text-[#8E8E93] hover:bg-black/5 hover:text-[#FF3B30]"
                              title="Eliminar gasto"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

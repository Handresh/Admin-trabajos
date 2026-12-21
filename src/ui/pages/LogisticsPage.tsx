import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Boxes,
  HardHat,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';
import { formatDateCL } from '@/domain/currency';
import {
  getStockStatus,
  searchStockItems,
  STOCK_CATEGORY_LABELS,
  STOCK_CATEGORY_ORDER,
  STOCK_MOVEMENT_TYPE_LABELS,
} from '@/domain/logisticsHelpers';
import {
  canDeleteStockMovement,
  canManageStock,
  canRecordStockMovement,
} from '@/domain/permissions';
import type {
  StockCategory,
  StockItem,
  StockItemInput,
  StockMovementInput,
  StockMovementType,
} from '@/domain/types';
import { useApp } from '@/state/AppContext';
import { EmptyState } from '@/ui/components/EmptyState';
import { StockItemEditorModal } from '@/ui/components/StockItemEditorModal';
import { StockMovementModal } from '@/ui/components/StockMovementModal';

type LogisticsTab = 'stock' | 'movements';

const CATEGORY_BADGE_STYLES: Record<StockCategory, string> = {
  materiales: 'bg-[#0D9488]/12 text-[#0F766E] border-[#0D9488]/25',
  epp: 'bg-[#D97706]/12 text-[#B45309] border-[#D97706]/25',
  herramientas: 'bg-[#5856D6]/12 text-[#4B49C8] border-[#5856D6]/25',
};

const MOVEMENT_BADGE_STYLES: Record<StockMovementType, string> = {
  retiro: 'bg-[#FF3B30]/10 text-[#C1121F] border-[#FF3B30]/20',
  devolucion: 'bg-[#007AFF]/10 text-[#0055B3] border-[#007AFF]/20',
  ingreso: 'bg-[#34C759]/12 text-[#1E7E34] border-[#34C759]/25',
};

export const LogisticsPage: React.FC = () => {
  const {
    currentUser,
    workspace,
    createStockItem,
    updateStockItem,
    deleteStockItem,
    recordStockMovement,
    deleteStockMovement,
  } = useApp();

  const [sectionTab, setSectionTab] = useState<LogisticsTab>('stock');
  const [stockSearch, setStockSearch] = useState('');
  const [stockCategoryFilter, setStockCategoryFilter] = useState<'all' | StockCategory>('all');
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<StockItem | null>(null);

  const [movementModalOpen, setMovementModalOpen] = useState(false);
  const [preselectedItemId, setPreselectedItemId] = useState<string | null>(null);
  const [movementDefaultType, setMovementDefaultType] = useState<StockMovementType>('retiro');

  const [movSearch, setMovSearch] = useState('');
  const [movProjectFilter, setMovProjectFilter] = useState('all');
  const [movUserFilter, setMovUserFilter] = useState('all');
  const [movTypeFilter, setMovTypeFilter] = useState<'all' | StockMovementType>('all');

  const filteredStock = useMemo(() => {
    if (!workspace) return [];
    return searchStockItems(workspace.stockItems, stockSearch, stockCategoryFilter);
  }, [stockCategoryFilter, stockSearch, workspace]);

  const itemById = useMemo(
    () => new Map((workspace?.stockItems ?? []).map((item) => [item.id, item])),
    [workspace?.stockItems],
  );
  const projectById = useMemo(
    () => new Map((workspace?.projects ?? []).map((project) => [project.id, project])),
    [workspace?.projects],
  );
  const profileById = useMemo(
    () => new Map((workspace?.profiles ?? []).map((profile) => [profile.id, profile])),
    [workspace?.profiles],
  );

  const filteredMovements = useMemo(() => {
    if (!workspace) return [];
    const term = movSearch.trim().toLowerCase();
    return workspace.stockMovements.filter((mov) => {
      if (movTypeFilter !== 'all' && mov.movementType !== movTypeFilter) return false;
      if (movProjectFilter !== 'all' && (mov.projectId ?? '') !== movProjectFilter) return false;
      if (movUserFilter !== 'all' && mov.withdrawnByUserId !== movUserFilter) return false;
      if (!term) return true;

      const item = itemById.get(mov.stockItemId);
      const project = mov.projectId ? projectById.get(mov.projectId) : undefined;
      const withdrawnBy = profileById.get(mov.withdrawnByUserId);
      const haystack = [
        item?.code ?? '',
        item?.name ?? '',
        project?.projectNumber ?? '',
        project?.title ?? '',
        withdrawnBy?.fullName ?? '',
        mov.notes,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [itemById, movProjectFilter, movSearch, movTypeFilter, movUserFilter, profileById, projectById, workspace]);

  if (!currentUser || !workspace) return null;

  const manageStock = canManageStock(currentUser);
  const canMove = canRecordStockMovement(currentUser);
  const canDeleteMov = canDeleteStockMovement(currentUser);

  const countByCategory = {
    materiales: workspace.stockItems.filter((i) => i.category === 'materiales').length,
    epp: workspace.stockItems.filter((i) => i.category === 'epp').length,
    herramientas: workspace.stockItems.filter((i) => i.category === 'herramientas').length,
  };
  const lowOrEmptyCount = workspace.stockItems.filter(
    (item) => getStockStatus(item) !== 'disponible',
  ).length;

  const handleSaveItem = async (input: StockItemInput, editingId?: string) => {
    if (editingId) {
      await updateStockItem(editingId, input);
    } else {
      await createStockItem(input);
    }
  };

  const handleSaveMovement = async (input: StockMovementInput) => {
    await recordStockMovement(input);
  };

  const openQuickWithdrawal = (itemId?: string) => {
    setPreselectedItemId(itemId ?? null);
    setMovementDefaultType('retiro');
    setMovementModalOpen(true);
  };

  const handleDeleteItem = (item: StockItem) => {
    if (window.confirm(`¿Eliminar "${item.code} — ${item.name}" del stock?`)) {
      void deleteStockItem(item.id);
    }
  };

  const handleDeleteMovement = (movId: string, itemLabel: string, qtyLabel: string) => {
    if (
      window.confirm(
        `¿Anular el movimiento de ${qtyLabel} (${itemLabel})? La cantidad se revertirá automáticamente en el stock.`,
      )
    ) {
      void deleteStockMovement(movId);
    }
  };

  return (
    <div className="space-y-5">
      {/* Barra principal de pestañas de Logística */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-[11px] bg-black/[0.055] p-1">
          <button
            type="button"
            onClick={() => setSectionTab('stock')}
            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
              sectionTab === 'stock'
                ? 'bg-[#007AFF] text-white shadow-sm'
                : 'bg-[#007AFF]/12 text-[#0066CC] hover:bg-[#007AFF]/20'
            }`}
          >
            <Boxes className="h-3.5 w-3.5" />
            <span>Stock</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                sectionTab === 'stock'
                  ? 'bg-white/25 text-white'
                  : 'bg-[#007AFF]/15 text-[#0066CC]'
              }`}
            >
              {workspace.stockItems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSectionTab('movements')}
            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
              sectionTab === 'movements'
                ? 'bg-[#5856D6] text-white shadow-sm'
                : 'bg-[#5856D6]/12 text-[#4B49C8] hover:bg-[#5856D6]/20'
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Movimientos</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                sectionTab === 'movements'
                  ? 'bg-white/25 text-white'
                  : 'bg-[#5856D6]/15 text-[#4B49C8]'
              }`}
            >
              {workspace.stockMovements.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canMove && (
            <button
              type="button"
              onClick={() => openQuickWithdrawal()}
              disabled={workspace.stockItems.length === 0}
              className="mac-btn-secondary"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span>Registrar movimiento</span>
            </button>
          )}
          {manageStock && sectionTab === 'stock' && (
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setItemModalOpen(true);
              }}
              className="mac-btn-primary"
            >
              <Plus className="h-4 w-4" />
              <span>Nuevo ítem</span>
            </button>
          )}
        </div>
      </div>

      {sectionTab === 'stock' ? (
        <div className="space-y-4">
          {/* Tarjetas resumen */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#6E6E73]">
                <span>Total en stock</span>
                <Boxes className="h-4 w-4 text-[#007AFF]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                {workspace.stockItems.length}
              </p>
              {lowOrEmptyCount > 0 && (
                <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#B25E00]">
                  <AlertTriangle className="h-3 w-3" />
                  {lowOrEmptyCount} con alerta de stock
                </p>
              )}
            </div>

            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#6E6E73]">
                <span>Materiales</span>
                <Package className="h-4 w-4 text-[#0D9488]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                {countByCategory.materiales}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E93]">Insumos de obra</p>
            </div>

            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#6E6E73]">
                <span>EPP</span>
                <HardHat className="h-4 w-4 text-[#D97706]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                {countByCategory.epp}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E93]">Protección personal</p>
            </div>

            <div className="mac-surface p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#6E6E73]">
                <span>Herramientas</span>
                <Wrench className="h-4 w-4 text-[#5856D6]" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                {countByCategory.herramientas}
              </p>
              <p className="mt-1 text-[11px] text-[#8E8E93]">Equipos de pañol</p>
            </div>
          </div>

          {/* Filtros de Stock */}
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-[10px] bg-black/[0.045] p-1">
              <button
                type="button"
                onClick={() => setStockCategoryFilter('all')}
                className={`rounded-[7px] px-2.5 py-1 text-xs font-medium transition ${
                  stockCategoryFilter === 'all'
                    ? 'bg-white text-[#1D1D1F] shadow-sm'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                Todos ({workspace.stockItems.length})
              </button>
              {STOCK_CATEGORY_ORDER.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setStockCategoryFilter(cat)}
                  className={`rounded-[7px] px-2.5 py-1 text-xs font-medium transition ${
                    stockCategoryFilter === cat
                      ? 'bg-white text-[#1D1D1F] shadow-sm'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  {STOCK_CATEGORY_LABELS[cat]} ({countByCategory[cat]})
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
              <input
                type="search"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Buscar por nombre, código o ubicación…"
                className="mac-input !pl-8"
              />
            </div>
          </div>

          {/* Tabla de Stock */}
          {filteredStock.length === 0 ? (
            <EmptyState
              icon={<Boxes className="h-6 w-6" />}
              title="Sin insumos en el stock"
              description={
                workspace.stockItems.length === 0
                  ? 'Agrega materiales, EPP o herramientas para comenzar a controlar el inventario de bodega.'
                  : 'No hay insumos que coincidan con los filtros actuales.'
              }
              action={
                manageStock && workspace.stockItems.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(null);
                      setItemModalOpen(true);
                    }}
                    className="mac-btn-primary"
                  >
                    <Plus className="h-4 w-4" />
                    Agregar primer ítem
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="mac-surface overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-black/[0.06] bg-black/[0.02] text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                  <tr>
                    <th className="px-4 py-3">Insumo</th>
                    <th className="px-4 py-3">Categoría</th>
                    <th className="px-4 py-3">Ubicación</th>
                    <th className="px-4 py-3 text-right">Stock disponible</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {filteredStock.map((item) => {
                    const status = getStockStatus(item);
                    return (
                      <tr key={item.id} className="transition hover:bg-black/[0.015]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-black/[0.055] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#48484A]">
                              {item.code}
                            </span>
                            <span className="font-semibold text-[#1D1D1F]">{item.name}</span>
                          </div>
                          {item.notes && (
                            <p className="mt-0.5 truncate text-[11px] text-[#8E8E93]">
                              {item.notes}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${CATEGORY_BADGE_STYLES[item.category]}`}
                          >
                            {STOCK_CATEGORY_LABELS[item.category]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[#48484A]">
                          {item.location || <span className="text-[#AEAEB2]">—</span>}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="text-sm font-semibold text-[#1D1D1F]">
                            {item.quantity}
                          </span>{' '}
                          <span className="text-[#6E6E73]">{item.unit}</span>
                          {item.minStock > 0 && (
                            <p className="text-[10px] text-[#8E8E93]">
                              Mín: {item.minStock} {item.unit}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {status === 'sin_stock' ? (
                            <span className="inline-flex items-center rounded-full border border-[#FF3B30]/25 bg-[#FF3B30]/10 px-2 py-0.5 text-[11px] font-semibold text-[#C1121F]">
                              Sin stock
                            </span>
                          ) : status === 'stock_bajo' ? (
                            <span className="inline-flex items-center rounded-full border border-[#FF9500]/30 bg-[#FF9500]/12 px-2 py-0.5 text-[11px] font-semibold text-[#B25E00]">
                              Stock bajo
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-[#34C759]/30 bg-[#34C759]/10 px-2 py-0.5 text-[11px] font-semibold text-[#1E7E34]">
                              Disponible
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canMove && (
                              <button
                                type="button"
                                disabled={item.quantity <= 0}
                                onClick={() => openQuickWithdrawal(item.id)}
                                title={
                                  item.quantity <= 0
                                    ? 'Sin stock disponible para retirar'
                                    : 'Retirar a un proyecto'
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-black/10 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#007AFF] transition hover:bg-[#007AFF]/5 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <ArrowUpRight className="h-3.5 w-3.5" />
                                <span>Retirar</span>
                              </button>
                            )}
                            {manageStock && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingItem(item);
                                    setItemModalOpen(true);
                                  }}
                                  className="rounded-lg p-1.5 text-[#6E6E73] transition hover:bg-black/[0.06] hover:text-[#1D1D1F]"
                                  title="Editar ítem"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteItem(item)}
                                  className="rounded-lg p-1.5 text-[#6E6E73] transition hover:bg-[#FF3B30]/10 hover:text-[#C1121F]"
                                  title="Eliminar ítem"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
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
      ) : (
        <div className="space-y-4">
          {/* Filtros de Movimientos */}
          <div className="mac-surface grid gap-3 p-3.5 md:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
              <input
                type="search"
                value={movSearch}
                onChange={(e) => setMovSearch(e.target.value)}
                placeholder="Buscar insumo, proyecto o nota…"
                className="mac-input !pl-8"
              />
            </div>

            <select
              aria-label="Filtrar por tipo de movimiento"
              value={movTypeFilter}
              onChange={(e) => setMovTypeFilter(e.target.value as 'all' | StockMovementType)}
              className="mac-input"
            >
              <option value="all">Todos los tipos</option>
              <option value="retiro">Retiros a proyecto</option>
              <option value="devolucion">Devoluciones a bodega</option>
              <option value="ingreso">Ingresos a bodega</option>
            </select>

            <select
              aria-label="Filtrar por proyecto"
              value={movProjectFilter}
              onChange={(e) => setMovProjectFilter(e.target.value)}
              className="mac-input"
            >
              <option value="all">Todos los proyectos</option>
              {workspace.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.projectNumber} — {project.title}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por usuario"
              value={movUserFilter}
              onChange={(e) => setMovUserFilter(e.target.value)}
              className="mac-input"
            >
              <option value="all">Todos los usuarios</option>
              {workspace.profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.fullName}
                </option>
              ))}
            </select>
          </div>

          {/* Tabla de Movimientos */}
          {filteredMovements.length === 0 ? (
            <EmptyState
              icon={<ArrowLeftRight className="h-6 w-6" />}
              title="Sin movimientos registrados"
              description={
                workspace.stockMovements.length === 0
                  ? 'Aquí aparecerán los retiros, devoluciones e ingresos vinculados a cada usuario y proyecto.'
                  : 'No hay movimientos que coincidan con los filtros seleccionados.'
              }
              action={
                canMove && workspace.stockItems.length > 0 && workspace.stockMovements.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => openQuickWithdrawal()}
                    className="mac-btn-primary"
                  >
                    <ArrowUpRight className="h-4 w-4" />
                    Registrar primer retiro
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="mac-surface overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-black/[0.06] bg-black/[0.02] text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                  <tr>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Insumo</th>
                    <th className="px-4 py-3 text-right">Cantidad</th>
                    <th className="px-4 py-3">Usuario que retiró</th>
                    <th className="px-4 py-3">Proyecto destino</th>
                    <th className="px-4 py-3">Notas</th>
                    {canDeleteMov && <th className="px-4 py-3 text-right">Acciones</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {filteredMovements.map((mov) => {
                    const item = itemById.get(mov.stockItemId);
                    const project = mov.projectId ? projectById.get(mov.projectId) : undefined;
                    const user = profileById.get(mov.withdrawnByUserId);
                    const isWithdrawal = mov.movementType === 'retiro';

                    return (
                      <tr key={mov.id} className="transition hover:bg-black/[0.015]">
                        <td className="whitespace-nowrap px-4 py-3 text-[#48484A]">
                          {formatDateCL(mov.movementDate)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${MOVEMENT_BADGE_STYLES[mov.movementType]}`}
                          >
                            {mov.movementType === 'retiro' ? (
                              <ArrowUpRight className="h-3 w-3" />
                            ) : mov.movementType === 'devolucion' ? (
                              <ArrowDownLeft className="h-3 w-3" />
                            ) : (
                              <PackagePlus className="h-3 w-3" />
                            )}
                            {STOCK_MOVEMENT_TYPE_LABELS[mov.movementType]}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {item ? (
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="rounded bg-black/[0.055] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#48484A]">
                                  {item.code}
                                </span>
                                <span className="font-semibold text-[#1D1D1F]">{item.name}</span>
                              </div>
                              <p className="mt-0.5 text-[10px] text-[#8E8E93]">
                                {STOCK_CATEGORY_LABELS[item.category]}
                              </p>
                            </div>
                          ) : (
                            <span className="text-[#AEAEB2]">Insumo eliminado</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                          <span className={isWithdrawal ? 'text-[#C1121F]' : 'text-[#1E7E34]'}>
                            {isWithdrawal ? '−' : '+'}
                            {mov.quantity}
                          </span>{' '}
                          <span className="font-normal text-[#6E6E73]">{item?.unit ?? ''}</span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#1D1D1F]">
                            {user?.fullName ?? 'Usuario'}
                          </p>
                          {user?.jobTitle && (
                            <p className="text-[10px] text-[#8E8E93]">{user.jobTitle}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {project ? (
                            <div>
                              <span className="font-mono text-[10px] font-semibold text-[#007AFF]">
                                {project.projectNumber}
                              </span>
                              <p className="truncate text-[11px] font-medium text-[#1D1D1F]">
                                {project.title}
                              </p>
                            </div>
                          ) : (
                            <span className="text-[#AEAEB2]">— Bodega —</span>
                          )}
                        </td>
                        <td className="max-w-[200px] px-4 py-3 text-[#6E6E73]">
                          <p className="truncate" title={mov.notes}>
                            {mov.notes || '—'}
                          </p>
                        </td>
                        {canDeleteMov && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteMovement(
                                  mov.id,
                                  item?.name ?? 'Insumo',
                                  `${mov.quantity} ${item?.unit ?? ''}`,
                                )
                              }
                              className="rounded-lg p-1.5 text-[#6E6E73] transition hover:bg-[#FF3B30]/10 hover:text-[#C1121F]"
                              title="Anular movimiento y revertir stock"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <StockItemEditorModal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        editingItem={editingItem}
        existingItems={workspace.stockItems}
        onSave={handleSaveItem}
      />

      <StockMovementModal
        open={movementModalOpen}
        onClose={() => setMovementModalOpen(false)}
        currentUser={currentUser}
        stockItems={workspace.stockItems}
        projects={workspace.projects}
        profiles={workspace.profiles}
        preselectedStockItemId={preselectedItemId}
        defaultMovementType={movementDefaultType}
        onSave={handleSaveMovement}
      />
    </div>
  );
};

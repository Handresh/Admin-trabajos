import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, PackagePlus } from 'lucide-react';
import {
  computeNextStockQuantity,
  STOCK_CATEGORY_LABELS,
  STOCK_MOVEMENT_TYPE_LABELS,
} from '@/domain/logisticsHelpers';
import { canRecordStockEntry, isAdmin } from '@/domain/permissions';
import type {
  Profile,
  Project,
  StockItem,
  StockMovementInput,
  StockMovementType,
} from '@/domain/types';
import { Modal } from './Modal';

interface StockMovementModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: Profile;
  stockItems: StockItem[];
  projects: Project[];
  profiles: Profile[];
  preselectedStockItemId?: string | null;
  defaultMovementType?: StockMovementType;
  onSave: (input: StockMovementInput) => Promise<void>;
}

export const StockMovementModal: React.FC<StockMovementModalProps> = ({
  open,
  onClose,
  currentUser,
  stockItems,
  projects,
  profiles,
  preselectedStockItemId = null,
  defaultMovementType = 'retiro',
  onSave,
}) => {
  const admin = isAdmin(currentUser);
  const allowEntry = canRecordStockEntry(currentUser);

  const [movementType, setMovementType] = useState<StockMovementType>(defaultMovementType);
  const [stockItemId, setStockItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [projectId, setProjectId] = useState('');
  const [withdrawnByUserId, setWithdrawnByUserId] = useState(currentUser.id);
  const [movementDate, setMovementDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const activeProfiles = useMemo(
    () => profiles.filter((profile) => profile.active),
    [profiles],
  );

  const sortedStockItems = useMemo(
    () => [...stockItems].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [stockItems],
  );

  useEffect(() => {
    if (!open) return;
    const initialType: StockMovementType =
      defaultMovementType === 'ingreso' && !allowEntry ? 'retiro' : defaultMovementType;
    setMovementType(initialType);
    setStockItemId(preselectedStockItemId ?? sortedStockItems[0]?.id ?? '');
    setQuantity('1');
    setProjectId(projects[0]?.id ?? '');
    setWithdrawnByUserId(currentUser.id);
    setMovementDate(new Date().toISOString().slice(0, 10));
    setNotes('');
  }, [allowEntry, currentUser.id, defaultMovementType, open, preselectedStockItemId, projects, sortedStockItems]);

  const selectedItem = sortedStockItems.find((item) => item.id === stockItemId);
  const numericQty = Number(quantity) || 0;
  const insufficientStock =
    movementType === 'retiro' && selectedItem !== undefined && numericQty > selectedItem.quantity;
  const resultingQty = selectedItem
    ? computeNextStockQuantity(selectedItem.quantity, movementType, Math.max(0, numericQty))
    : 0;

  const availableTypes: { value: StockMovementType; icon: React.ReactNode }[] = [
    { value: 'retiro', icon: <ArrowUpRight className="h-3.5 w-3.5" /> },
    { value: 'devolucion', icon: <ArrowDownLeft className="h-3.5 w-3.5" /> },
    ...(allowEntry
      ? [{ value: 'ingreso' as const, icon: <PackagePlus className="h-3.5 w-3.5" /> }]
      : []),
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        stockItemId,
        movementType,
        quantity: numericQty,
        projectId: movementType === 'ingreso' ? null : projectId || null,
        withdrawnByUserId: admin ? withdrawnByUserId : currentUser.id,
        movementDate,
        notes,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={STOCK_MOVEMENT_TYPE_LABELS[movementType]}
      subtitle="Vincula el insumo con el usuario responsable y el proyecto asociado"
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div
          className={`grid gap-1.5 rounded-[11px] bg-black/[0.055] p-1 ${
            availableTypes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {availableTypes.map((opt) => {
            const active = movementType === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setMovementType(opt.value)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-white text-[#1D1D1F] shadow-sm'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {opt.icon}
                <span className="truncate">
                  {opt.value === 'retiro'
                    ? 'Retiro'
                    : opt.value === 'devolucion'
                      ? 'Devolución'
                      : 'Ingreso'}
                </span>
              </button>
            );
          })}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">
            Insumo del stock *
          </label>
          <select
            required
            value={stockItemId}
            onChange={(e) => setStockItemId(e.target.value)}
            className="mac-input"
          >
            <option value="">Selecciona un insumo…</option>
            {sortedStockItems.map((item) => (
              <option key={item.id} value={item.id}>
                [{STOCK_CATEGORY_LABELS[item.category]}] {item.code} — {item.name} (Disp:{' '}
                {item.quantity} {item.unit})
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              Cantidad {selectedItem ? `(${selectedItem.unit})` : ''} *
            </label>
            <input
              type="number"
              min="0.001"
              step="any"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="mac-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">Fecha *</label>
            <input
              type="date"
              required
              value={movementDate}
              onChange={(e) => setMovementDate(e.target.value)}
              className="mac-input"
            />
          </div>
        </div>

        {selectedItem && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              insufficientStock
                ? 'border-[#FF3B30]/30 bg-[#FF3B30]/10 text-[#C1121F]'
                : 'border-black/[0.06] bg-black/[0.025] text-[#48484A]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              {insufficientStock && <AlertTriangle className="h-3.5 w-3.5" />}
              Stock actual: <strong>{selectedItem.quantity}</strong> {selectedItem.unit}
            </span>
            <span className="font-semibold">
              {insufficientStock
                ? 'Cantidad supera el stock disponible'
                : `Stock resultante: ${resultingQty} ${selectedItem.unit}`}
            </span>
          </div>
        )}

        {movementType !== 'ingreso' && (
          <div>
            <label className="mb-1 block text-xs font-medium text-[#48484A]">
              {movementType === 'retiro' ? 'Proyecto de destino *' : 'Proyecto de origen *'}
            </label>
            <select
              required
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="mac-input"
            >
              <option value="">Selecciona un proyecto…</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.projectNumber} — {project.title}
                </option>
              ))}
            </select>
            {projects.length === 0 && (
              <p className="mt-1 text-[11px] text-[#B25E00]">
                No tienes proyectos disponibles para vincular este movimiento.
              </p>
            )}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">
            {movementType === 'retiro'
              ? 'Usuario que retira *'
              : movementType === 'devolucion'
                ? 'Usuario que devuelve *'
                : 'Usuario responsable *'}
          </label>
          {admin ? (
            <select
              required
              value={withdrawnByUserId}
              onChange={(e) => setWithdrawnByUserId(e.target.value)}
              className="mac-input"
            >
              <option value="">Selecciona un usuario…</option>
              {activeProfiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.fullName} — {profile.jobTitle}
                </option>
              ))}
            </select>
          ) : (
            <div className="mac-input bg-black/[0.03] text-[#48484A]">
              {currentUser.fullName} — {currentUser.jobTitle}
            </div>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#48484A]">Notas / Motivo</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej: Retiro para etapa de canalización, entrega EPP cuadrilla…"
            className="mac-input resize-none"
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-black/[0.06] pt-4">
          <button type="button" onClick={onClose} className="mac-btn-secondary">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={
              saving ||
              insufficientStock ||
              sortedStockItems.length === 0 ||
              (movementType !== 'ingreso' && projects.length === 0)
            }
            className="mac-btn-primary"
          >
            {saving ? 'Registrando…' : 'Confirmar movimiento'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

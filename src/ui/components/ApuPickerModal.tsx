import React, { useMemo, useState } from 'react';
import { Check, Layers, Minus, Plus, Search } from 'lucide-react';
import { formatCLP } from '@/domain/currency';
import type { Apu } from '@/domain/types';
import { Modal } from './Modal';

interface ApuPickerModalProps {
  open: boolean;
  apus: Apu[];
  selectedApuIds: string[];
  onAddApu: (apu: Apu) => void;
  onRemoveApu: (apuId: string) => void;
  onClose: () => void;
}

export const ApuPickerModal: React.FC<ApuPickerModalProps> = ({
  open,
  apus,
  selectedApuIds,
  onAddApu,
  onRemoveApu,
  onClose,
}) => {
  const [search, setSearch] = useState('');

  const filteredApus = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return apus;
    return apus.filter((a) =>
      [a.code, a.name, a.category, a.description].some((v) =>
        v.toLowerCase().includes(term),
      ),
    );
  }, [apus, search]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Agregar o quitar APUs del presupuesto"
      subtitle="Selecciona los APUs guardados que deseas incluir en este presupuesto."
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex items-center justify-between">
          <span className="text-xs text-[#6E6E73]">
            {selectedApuIds.length} APU(s) incluido(s) actualmente
          </span>
          <button type="button" onClick={onClose} className="mac-btn-primary">
            Listo
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
          <input
            type="text"
            className="mac-input pl-9"
            placeholder="Buscar APU por código, nombre o categoría…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {filteredApus.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-black/[0.06] bg-[#FAFAFC] px-4 py-8 text-center">
            <Layers className="mb-2 h-6 w-6 text-[#8E8E93]" />
            <p className="text-xs font-semibold text-[#1D1D1F]">
              {apus.length === 0
                ? 'Aún no hay APUs guardados'
                : 'No se encontraron APUs con ese filtro'}
            </p>
            <p className="mt-1 text-[11px] text-[#6E6E73]">
              El Administrador puede crear APUs desde la pestaña "APUs" en Presupuestos.
            </p>
          </div>
        ) : (
          <div className="max-h-[50dvh] space-y-2 overflow-y-auto pr-1">
            {filteredApus.map((apu) => {
              const added = selectedApuIds.includes(apu.id);
              return (
                <div
                  key={apu.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 transition ${
                    added
                      ? 'border-[#34C759]/40 bg-[#34C759]/[0.06]'
                      : 'border-black/[0.07] bg-[#FAFAFC]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-[#007AFF]/10 px-2 py-0.5 text-[11px] font-bold text-[#007AFF]">
                        {apu.code}
                      </span>
                      <span className="text-xs font-semibold text-[#1D1D1F]">{apu.name}</span>
                      <span className="rounded-md bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-[#48484A]">
                        {apu.unit}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#6E6E73]">
                      {apu.category} • Materiales {formatCLP(apu.materialsTotal)} • M.O.{' '}
                      {formatCLP(apu.laborTotal)} • Equipos {formatCLP(apu.equipmentTotal)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-bold text-[#1D1D1F]">
                      {formatCLP(apu.unitPrice)}
                    </span>
                    {added ? (
                      <button
                        type="button"
                        onClick={() => onRemoveApu(apu.id)}
                        className="mac-btn-secondary !border-[#FF3B30]/30 !px-2.5 !py-1.5 text-xs text-[#C92A22]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                        <span>Quitar</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddApu(apu)}
                        className="mac-btn-primary !px-2.5 !py-1.5 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Agregar</span>
                      </button>
                    )}
                    {added && (
                      <span
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#34C759]/15 text-[#1E7E34]"
                        title="Incluido en el presupuesto"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};

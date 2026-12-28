import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Wrench } from 'lucide-react';
import { formatCLP } from '@/domain/currency';
import { searchEquipmentItems } from '@/domain/equipmentHelpers';
import type { EquipmentItem } from '@/domain/types';

interface EquipmentAutocompleteInputProps {
  value: string;
  equipmentItems: EquipmentItem[];
  linkedEquipmentItemId?: string | null;
  disabled?: boolean;
  placeholder?: string;
  onChange: (value: string) => void;
  onSelectEquipmentItem: (item: EquipmentItem) => void;
}

interface DropdownPosition {
  top: number;
  left: number;
  width: number;
  openUpward: boolean;
}

export const EquipmentAutocompleteInput: React.FC<EquipmentAutocompleteInputProps> = ({
  value,
  equipmentItems,
  linkedEquipmentItemId,
  disabled,
  placeholder = 'Equipo o herramienta (escribe para buscar)',
  onChange,
  onSelectEquipmentItem,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [pos, setPos] = useState<DropdownPosition | null>(null);

  const matches = useMemo(
    () => searchEquipmentItems(equipmentItems, value).slice(0, 12),
    [equipmentItems, value],
  );

  const updatePosition = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < 240 && rect.top > spaceBelow;
    setPos({
      top: openUpward ? rect.top - 4 : rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 300),
      openUpward,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handleUpdate = () => updatePosition();
    window.addEventListener('scroll', handleUpdate, true);
    window.addEventListener('resize', handleUpdate);
    return () => {
      window.removeEventListener('scroll', handleUpdate, true);
      window.removeEventListener('resize', handleUpdate);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [value, open]);

  const handleSelect = (item: EquipmentItem) => {
    onSelectEquipmentItem(item);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (matches.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % matches.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (matches.length > 0) {
        setHighlightedIndex((prev) => (prev - 1 + matches.length) % matches.length);
      }
    } else if (e.key === 'Enter' && matches.length > 0) {
      e.preventDefault();
      const target = matches[highlightedIndex] ?? matches[0];
      if (target) handleSelect(target);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        disabled={disabled}
        className={`mac-input !py-1.5 text-xs ${linkedEquipmentItemId ? 'pr-7' : ''}`}
        placeholder={placeholder}
        value={value}
        onFocus={() => {
          if (!disabled) setOpen(true);
        }}
        onBlur={() => {
          setOpen(false);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          if (!open) setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        autoComplete="off"
      />
      {linkedEquipmentItemId && (
        <span
          className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[#0284C7]"
          title="Vinculado al catálogo de equipos y herramientas"
        >
          <Wrench className="h-3.5 w-3.5" />
        </span>
      )}

      {open &&
        !disabled &&
        pos &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              top: pos.top,
              left: Math.min(pos.left, window.innerWidth - pos.width - 12),
              width: Math.min(pos.width, window.innerWidth - 24),
              transform: pos.openUpward ? 'translateY(-100%)' : undefined,
              zIndex: 9999,
            }}
            className="max-h-60 overflow-y-auto rounded-xl border border-black/10 bg-white p-1 shadow-xl"
          >
            {matches.length === 0 ? (
              <div className="px-3 py-2 text-[11px] text-[#6E6E73]">
                {equipmentItems.length === 0
                  ? 'Aún no hay equipos guardados. Puedes escribirlo manualmente o crearlo en Equipos y herramientas.'
                  : 'No hay equipos coincidentes en tu catálogo. Puedes escribirlo manualmente o crearlo en Equipos y herramientas.'}
              </div>
            ) : (
              matches.map((item, idx) => {
                const active = idx === highlightedIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(item);
                    }}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                      active ? 'bg-[#0284C7]/10 text-[#1D1D1F]' : 'text-[#1D1D1F] hover:bg-black/5'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="shrink-0 rounded bg-[#0284C7]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#0369A1]">
                          {item.code}
                        </span>
                        <span className="truncate font-medium">{item.name}</span>
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-[#6E6E73]">
                        {item.category}
                        {item.supplier ? ` • ${item.supplier}` : ''}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="block font-semibold text-[#1D1D1F]">
                        {formatCLP(item.unitPrice)}
                      </span>
                      <span className="block text-[10px] text-[#6E6E73]">
                        {(item.defaultYield ?? 0) > 0
                          ? `Rend. ${item.defaultYield.toLocaleString('es-CL', { maximumFractionDigits: 3 })}`
                          : 'Sin rend.'}{' '}
                        • / {item.unit}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>,
          document.body,
        )}
    </div>
  );
};

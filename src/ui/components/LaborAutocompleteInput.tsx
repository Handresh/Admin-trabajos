import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HardHat } from 'lucide-react';
import { formatCLP } from '@/domain/currency';
import { LABOR_CATEGORY_LABELS, searchLaborItems } from '@/domain/laborHelpers';
import type { LaborCategory, LaborItem } from '@/domain/types';

interface LaborAutocompleteInputProps {
  value: string;
  laborItems: LaborItem[];
  categoryFilter: LaborCategory;
  linkedLaborItemId?: string | null;
  disabled?: boolean;
  placeholder?: string;
  onChange: (value: string) => void;
  onSelectLaborItem: (item: LaborItem) => void;
}

interface DropdownPosition {
  top: number;
  left: number;
  width: number;
  openUpward: boolean;
}

export const LaborAutocompleteInput: React.FC<LaborAutocompleteInputProps> = ({
  value,
  laborItems,
  categoryFilter,
  linkedLaborItemId,
  disabled,
  placeholder,
  onChange,
  onSelectLaborItem,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [pos, setPos] = useState<DropdownPosition | null>(null);

  const matches = useMemo(
    () => searchLaborItems(laborItems, value, categoryFilter).slice(0, 12),
    [laborItems, value, categoryFilter],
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

  const handleSelect = (item: LaborItem) => {
    onSelectLaborItem(item);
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

  const categoryLabel = LABOR_CATEGORY_LABELS[categoryFilter];

  return (
    <div className="relative">
      <input
        ref={inputRef}
        disabled={disabled}
        className={`mac-input !py-1.5 text-xs ${linkedLaborItemId ? 'pr-7' : ''}`}
        placeholder={placeholder ?? `Buscar ${categoryLabel.toLowerCase()} o escribir…`}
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
      {linkedLaborItemId && (
        <span
          className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[#D97706]"
          title={`Vinculado al catálogo de ${categoryLabel}`}
        >
          <HardHat className="h-3.5 w-3.5" />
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
                No hay registros de {categoryLabel.toLowerCase()} coincidentes. Puedes escribirlo
                manualmente o crearlo en la pestaña Mano de Obra.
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
                      active ? 'bg-[#D97706]/10 text-[#1D1D1F]' : 'text-[#1D1D1F] hover:bg-black/5'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="shrink-0 rounded bg-[#D97706]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309]">
                          {item.code}
                        </span>
                        <span className="truncate font-medium">{item.name}</span>
                      </div>
                      {item.notes && (
                        <p className="mt-0.5 truncate text-[10px] text-[#6E6E73]">{item.notes}</p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="block font-semibold text-[#1D1D1F]">
                        {item.unitPrice > 0 ? formatCLP(item.unitPrice) : 'Sin precio ref.'}
                      </span>
                      <span className="block text-[10px] text-[#6E6E73]">/ {item.unit}</span>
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

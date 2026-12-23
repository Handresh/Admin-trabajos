import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface MacSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface MacSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: readonly MacSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  'aria-label'?: string;
  className?: string;
  menuClassName?: string;
  size?: 'default' | 'sm' | 'ghost';
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUpward: boolean;
}

const MAX_MENU_HEIGHT = 256;
const VIEWPORT_GAP = 8;
const TRIGGER_GAP = 5;

export const MacSelect: React.FC<MacSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Seleccionar…',
  disabled = false,
  required = false,
  id,
  name,
  'aria-label': ariaLabel,
  className = '',
  menuClassName = '',
  size = 'default',
}) => {
  const autoId = useId();
  const listboxId = `${id ?? autoId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [position, setPosition] = useState<MenuPosition>({
    top: 0,
    left: 0,
    width: 180,
    maxHeight: MAX_MENU_HEIGHT,
    openUpward: false,
  });

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value],
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const isAutoWidth =
    size === 'ghost' || className.includes('!w-auto') || className.includes('w-auto');

  const computePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    const viewportWidth = window.visualViewport?.width ?? window.innerWidth;
    const spaceBelow = viewportHeight - rect.bottom - VIEWPORT_GAP - TRIGGER_GAP;
    const spaceAbove = rect.top - VIEWPORT_GAP - TRIGGER_GAP;
    const openUpward = spaceBelow < 160 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(120, Math.min(MAX_MENU_HEIGHT, availableSpace));
    const width = Math.min(
      Math.max(rect.width, 160),
      Math.max(160, viewportWidth - VIEWPORT_GAP * 2),
    );
    const maxLeft = Math.max(VIEWPORT_GAP, viewportWidth - width - VIEWPORT_GAP);
    const left = Math.min(Math.max(VIEWPORT_GAP, rect.left), maxLeft);
    const top = openUpward
      ? Math.max(VIEWPORT_GAP, rect.top - TRIGGER_GAP)
      : rect.bottom + TRIGGER_GAP;

    setPosition({ top, left, width, maxHeight, openUpward });
  }, []);

  const findNextEnabledIndex = useCallback(
    (startIndex: number, step: 1 | -1) => {
      if (options.length === 0) return -1;
      for (let i = 0; i < options.length; i += 1) {
        const idx = (startIndex + step * i + options.length) % options.length;
        if (!options[idx].disabled) return idx;
      }
      return -1;
    },
    [options],
  );

  const openMenu = useCallback(() => {
    if (disabled) return;
    computePosition();
    const initialIdx =
      selectedIndex >= 0 && !options[selectedIndex]?.disabled
        ? selectedIndex
        : findNextEnabledIndex(0, 1);
    setHighlightedIndex(initialIdx);
    setOpen(true);
  }, [computePosition, disabled, findNextEnabledIndex, options, selectedIndex]);

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    setHighlightedIndex(-1);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const selectOption = useCallback(
    (option: MacSelectOption) => {
      if (option.disabled) return;
      onChange(option.value);
      closeMenu(true);
    },
    [closeMenu, onChange],
  );

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const handleScroll = (event: Event) => {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
        return;
      }
      computePosition();
    };

    const handleResize = () => {
      computePosition();
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
    };
  }, [closeMenu, computePosition, open]);

  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    optionRefs.current[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIndex, open]);

  useEffect(() => {
    if (disabled && open) {
      closeMenu(false);
    }
  }, [closeMenu, disabled, open]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        closeMenu(true);
        break;
      case 'ArrowDown': {
        event.preventDefault();
        const start = highlightedIndex >= 0 ? highlightedIndex + 1 : 0;
        setHighlightedIndex(findNextEnabledIndex(start, 1));
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        const start = highlightedIndex >= 0 ? highlightedIndex - 1 : options.length - 1;
        setHighlightedIndex(findNextEnabledIndex(start, -1));
        break;
      }
      case 'Home':
        event.preventDefault();
        setHighlightedIndex(findNextEnabledIndex(0, 1));
        break;
      case 'End':
        event.preventDefault();
        setHighlightedIndex(findNextEnabledIndex(options.length - 1, -1));
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (highlightedIndex >= 0 && options[highlightedIndex]) {
          selectOption(options[highlightedIndex]);
        } else {
          closeMenu(true);
        }
        break;
      case 'Tab':
        closeMenu(false);
        break;
      default:
        break;
    }
  };

  const sizeClass =
    size === 'ghost'
      ? 'bg-transparent text-xs font-medium text-[#1D1D1F] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50'
      : size === 'sm'
        ? 'mac-select-trigger px-2.5 py-1.5 text-xs'
        : 'mac-select-trigger px-3 py-2 text-sm';

  const chevronSizeClass = size === 'default' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  return (
    <div className={`relative ${isAutoWidth ? 'inline-block' : 'w-full'}`}>
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          name={name}
          value={value}
          onChange={() => {}}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0 opacity-0"
        />
      )}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={`flex items-center justify-between gap-2 text-left ${sizeClass} ${className}`}
      >
        <span className={`truncate ${selectedOption ? '' : 'text-[#8E8E93]'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`${chevronSizeClass} shrink-0 text-[#6E6E73] transition-transform duration-150 ${
            open ? 'rotate-180 text-[#007AFF]' : ''
          }`}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            onMouseDown={(event) => event.stopPropagation()}
            style={{
              position: 'fixed',
              left: position.left,
              width: position.width,
              maxHeight: position.maxHeight,
              ...(position.openUpward
                ? { bottom: window.innerHeight - position.top }
                : { top: position.top }),
            }}
            className={`mac-select-menu z-[120] overflow-y-auto rounded-xl border border-black/[0.1] bg-white/95 p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.14),0_2px_8px_rgba(0,0,0,0.06)] ${menuClassName}`}
          >
            {options.length === 0 ? (
              <div className="px-2.5 py-2 text-xs text-[#8E8E93]">Sin opciones</div>
            ) : (
              options.map((option, index) => {
                const isSelected = option.value === value;
                const isHighlighted = index === highlightedIndex;
                return (
                  <button
                    key={`${option.value}-${index}`}
                    ref={(el) => {
                      optionRefs.current[index] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={option.disabled}
                    onMouseEnter={() => {
                      if (!option.disabled) setHighlightedIndex(index);
                    }}
                    onClick={() => selectOption(option)}
                    className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                      option.disabled
                        ? 'cursor-not-allowed text-[#8E8E93] opacity-45'
                        : isHighlighted
                          ? 'bg-[#007AFF] font-medium text-white'
                          : isSelected
                            ? 'bg-[#007AFF]/10 font-medium text-[#0066CC]'
                            : 'text-[#1D1D1F] hover:bg-[#007AFF] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{option.label}</span>
                    {isSelected && (
                      <Check
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isHighlighted ? 'text-white' : 'text-[#007AFF]'
                        }`}
                      />
                    )}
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

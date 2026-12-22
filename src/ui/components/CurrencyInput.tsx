import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { formatCLP, formatCLPInput, parseCLPInput, stripCLPDigits } from '@/domain/currency';

export interface CurrencyInputProps {
  value: number | string | null | undefined;
  onValueChange: (numericValue: number | null, rawDigits: string) => void;
  emptyWhenZero?: boolean;
  min?: number;
  max?: number;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
  name?: string;
  title?: string;
  'aria-label'?: string;
}

function getCursorIndexForDigits(formatted: string, digitsBeforeCursor: number): number {
  if (digitsBeforeCursor <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i += 1) {
    if (/\d/.test(formatted[i])) {
      seen += 1;
      if (seen === digitsBeforeCursor) {
        return i + 1;
      }
    }
  }
  return formatted.length;
}

export const CurrencyInput: React.FC<CurrencyInputProps> = ({
  value,
  onValueChange,
  emptyWhenZero = false,
  min,
  max,
  required = false,
  disabled = false,
  placeholder,
  className = 'mac-input',
  id,
  name,
  title,
  'aria-label': ariaLabel,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingDigitsBeforeCursor = useRef<number | null>(null);

  const isZero = value === 0 || value === '0';
  const displayValue = emptyWhenZero && isZero ? '' : formatCLPInput(value);
  const numericValue = parseCLPInput(value);

  useLayoutEffect(() => {
    const targetDigits = pendingDigitsBeforeCursor.current;
    if (targetDigits === null) return;
    pendingDigitsBeforeCursor.current = null;

    const el = inputRef.current;
    if (!el || document.activeElement !== el) return;
    const nextPos = getCursorIndexForDigits(displayValue, targetDigits);
    try {
      el.setSelectionRange(nextPos, nextPos);
    } catch {
      // Ignorar si el navegador no soporta setSelectionRange en este contexto
    }
  }, [displayValue]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    if (numericValue !== null) {
      if (min !== undefined && numericValue < min) {
        el.setCustomValidity(`El monto debe ser mayor o igual a ${formatCLP(min)}.`);
        return;
      }
      if (max !== undefined && numericValue > max) {
        el.setCustomValidity(`El monto debe ser menor o igual a ${formatCLP(max)}.`);
        return;
      }
    }
    el.setCustomValidity('');
  }, [max, min, numericValue]);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextRawText = event.target.value;
    const caret = event.target.selectionStart ?? nextRawText.length;
    const digitsBeforeCaret = nextRawText.slice(0, caret).replace(/\D/g, '').length;
    pendingDigitsBeforeCursor.current = digitsBeforeCaret;

    const rawDigits = stripCLPDigits(nextRawText);
    const parsed = parseCLPInput(rawDigits);
    onValueChange(parsed, rawDigits);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Backspace') return;
    const el = inputRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start === null || end === null || start !== end || start <= 1) return;

    if (displayValue[start - 1] === '.') {
      event.preventDefault();
      const withoutPrevDigit =
        displayValue.slice(0, start - 2) + displayValue.slice(start);
      const digitsBeforeCaret = displayValue
        .slice(0, start - 2)
        .replace(/\D/g, '').length;
      pendingDigitsBeforeCursor.current = digitsBeforeCaret;
      const rawDigits = stripCLPDigits(withoutPrevDigit);
      onValueChange(parseCLPInput(rawDigits), rawDigits);
    }
  };

  return (
    <input
      ref={inputRef}
      id={id}
      name={name}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      required={required}
      disabled={disabled}
      placeholder={placeholder}
      title={title}
      aria-label={ariaLabel}
      className={className}
      value={displayValue}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
    />
  );
};

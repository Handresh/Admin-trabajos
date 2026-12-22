export const DEFAULT_CURRENCY = 'CLP' as const;
export const DEFAULT_TAX_PERCENT = 19;

const clpFormatter = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat('es-CL', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat('es-CL', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Redondea cualquier monto a peso chileno entero (sin decimales). */
export function roundCLP(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value);
}

/** Formatea un número entero en formato chileno CLP (ej: $1.250.000). */
export function formatCLP(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '$0';
  }
  return clpFormatter.format(roundCLP(amount));
}

/** Extrae únicamente dígitos de un texto, removiendo ceros a la izquierda redundantes. */
export function stripCLPDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^0+(?=\d)/, '');
}

/** Formatea un monto numérico o texto para inputs con separador de miles (ej: 1.250.000). */
export function formatCLPInput(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  let digits = '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    digits = String(Math.max(0, roundCLP(value)));
  } else {
    digits = stripCLPDigits(value);
  }
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Convierte un texto formateado (ej: "$ 1.250.000") a número entero CLP o null si está vacío. */
export function parseCLPInput(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return Math.max(0, roundCLP(value));
  }
  const digits = stripCLPDigits(value);
  if (!digits) return null;
  const parsed = Number.parseInt(digits, 10);
  if (!Number.isFinite(parsed)) return null;
  return Math.min(Number.MAX_SAFE_INTEGER, parsed);
}

export function formatDateCL(isoDate?: string | null): string {
  if (!isoDate) return 'Sin fecha';
  // Evita desplazamiento de zona horaria cuando la fecha viene en formato YYYY-MM-DD
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? `${isoDate}T12:00:00` : isoDate;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return 'Fecha inválida';
  return dateFormatter.format(date);
}

export function formatDateTimeCL(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return dateTimeFormatter.format(date);
}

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

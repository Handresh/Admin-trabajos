/**
 * Normaliza texto para búsqueda insensible a mayúsculas, tildes/diacríticos (incluyendo ñ -> n)
 * y espacios múltiples.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Divide una consulta normalizada en palabras (tokens) independientes del orden.
 */
export function tokenizeSearchQuery(query: string): string[] {
  const normalized = normalizeSearchText(query);
  return normalized ? normalized.split(' ') : [];
}

/**
 * Evalúa si un elemento coincide con una consulta multi-palabra en cualquier orden.
 * Devuelve un puntaje de relevancia (menor = más relevante) o null si no coincide:
 * - 0: el texto principal empieza exactamente con la consulta completa
 * - 1: el texto principal contiene la consulta completa como frase contigua
 * - 2: todas las palabras de la consulta aparecen en el texto principal (en cualquier orden)
 * - 3: todas las palabras de la consulta aparecen combinando texto principal + campos secundarios
 */
export function scoreMultiTokenMatch(
  query: string,
  primaryText: string,
  secondaryTexts: string[] = [],
): number | null {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return 0;

  const tokens = normalizedQuery.split(' ');
  const normPrimary = normalizeSearchText(primaryText);

  if (normPrimary.startsWith(normalizedQuery)) {
    return 0;
  }
  if (normPrimary.includes(normalizedQuery)) {
    return 1;
  }
  if (tokens.every((token) => normPrimary.includes(token))) {
    return 2;
  }

  const combined = [normPrimary, ...secondaryTexts.map(normalizeSearchText)]
    .filter(Boolean)
    .join(' ');
  if (tokens.every((token) => combined.includes(token))) {
    return 3;
  }

  return null;
}

/**
 * Compara dos fechas/timestamps ISO en orden descendente (más reciente primero).
 * Los valores vacíos, nulos o indefinidos siempre quedan al final.
 */
export function compareDescDate(a?: string | null, b?: string | null): number {
  const left = (a ?? '').trim();
  const right = (b ?? '').trim();
  if (left === right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  return right.localeCompare(left);
}

/**
 * Ordena una colección del elemento más reciente al más antiguo sin mutar el arreglo original.
 * Si se entrega `primaryDate`, se usa como criterio principal y luego desempata por `createdAt`
 * y finalmente por `updatedAt`.
 */
export function sortMostRecentFirst<T extends { createdAt?: string; updatedAt?: string }>(
  items: readonly T[],
  primaryDate?: (item: T) => string | null | undefined,
): T[] {
  return [...items].sort((a, b) => {
    if (primaryDate) {
      const primaryCmp = compareDescDate(primaryDate(a), primaryDate(b));
      if (primaryCmp !== 0) return primaryCmp;
    }
    const createdCmp = compareDescDate(a.createdAt, b.createdAt);
    if (createdCmp !== 0) return createdCmp;
    return compareDescDate(a.updatedAt, b.updatedAt);
  });
}

import type { AppEnvironment, Profile, Project, Quote, StockMovement } from './types';

export function isActiveUser(user: Profile): boolean {
  return Boolean(user && user.active);
}

export function isAdmin(user: Profile): boolean {
  return user.role === 'admin' && isActiveUser(user);
}

export function canViewClients(user: Profile): boolean {
  return isActiveUser(user);
}

export function canCreateClient(user: Profile): boolean {
  return isActiveUser(user);
}

export function canEditClient(user: Profile): boolean {
  return isAdmin(user);
}

export function canDeleteClient(user: Profile): boolean {
  return isAdmin(user);
}

export function canViewQuote(user: Profile, quote: Quote): boolean {
  if (!isActiveUser(user)) return false;
  if (isAdmin(user)) return true;
  return quote.createdBy === user.id;
}

export function canCreateQuote(user: Profile): boolean {
  return isActiveUser(user);
}

export function canCreateQuoteVersion(user: Profile, quote: Quote): boolean {
  return canCreateQuote(user) && canViewQuote(user, quote) && quote.status === 'rechazado';
}

/**
 * Reglas de edición de presupuestos:
 * - Admin: puede editar cualquier presupuesto salvo que ya esté aprobado y convertido a proyecto.
 * - Empleado: solo puede editar sus propios presupuestos mientras estén en estado 'borrador'.
 */
export function canEditQuote(user: Profile, quote: Quote): boolean {
  if (!isActiveUser(user)) return false;
  if (isAdmin(user)) {
    return !(quote.status === 'aprobado' && Boolean(quote.convertedProjectId));
  }
  return quote.createdBy === user.id && quote.status === 'borrador';
}

export function canModifyFinalQuotePricing(user: Profile, quote: Quote): boolean {
  if (!isActiveUser(user)) return false;
  if (isAdmin(user)) {
    return canEditQuote(user, quote);
  }
  return quote.createdBy === user.id && quote.status === 'borrador';
}

export function canSubmitQuoteForReview(user: Profile, quote: Quote): boolean {
  if (!isActiveUser(user)) return false;
  if (quote.status !== 'borrador') return false;
  return isAdmin(user) || quote.createdBy === user.id;
}

export function canApproveOrRejectQuote(user: Profile, quote: Quote): boolean {
  if (!isAdmin(user)) return false;
  return quote.status === 'borrador' || quote.status === 'en_revision' || quote.status === 'enviado';
}

export function canDeleteQuote(
  user: Profile,
  quote: Quote,
  environment: AppEnvironment = 'production',
): boolean {
  if (!isAdmin(user)) return false;
  if (environment === 'demo') return true;
  return !quote.convertedProjectId;
}

export function canConvertQuoteToProject(user: Profile, quote: Quote): boolean {
  return isAdmin(user) && quote.status === 'aprobado' && !quote.convertedProjectId;
}

/**
 * Reglas de visibilidad de proyectos:
 * - Admin: ve todos los proyectos.
 * - Empleado: ve únicamente los proyectos en los que está asignado.
 */
export function canViewProject(user: Profile, project: Project): boolean {
  if (!isActiveUser(user)) return false;
  if (isAdmin(user)) return true;
  return project.assignedUserIds.includes(user.id);
}

export function canCreateDirectProject(user: Profile): boolean {
  return isAdmin(user);
}

export function canEditProjectDetails(user: Profile): boolean {
  return isAdmin(user);
}

export function canDeleteProject(user: Profile): boolean {
  return isAdmin(user);
}

export function canViewProjectBudget(user: Profile): boolean {
  return isAdmin(user);
}

export function canUpdateProjectWork(user: Profile, project: Project): boolean {
  if (!isActiveUser(user)) return false;
  if (isAdmin(user)) return true;
  return project.assignedUserIds.includes(user.id);
}

export function canManageTeam(user: Profile): boolean {
  return isAdmin(user);
}

export function canEditCompanySettings(user: Profile): boolean {
  return isAdmin(user);
}

export function canViewApus(user: Profile): boolean {
  return isActiveUser(user);
}

export function canManageApus(user: Profile): boolean {
  return isAdmin(user);
}

export function canViewMaterials(user: Profile): boolean {
  return isActiveUser(user);
}

export function canManageMaterials(user: Profile): boolean {
  return isAdmin(user);
}

export function canViewLaborItems(user: Profile): boolean {
  return isActiveUser(user);
}

export function canManageLaborItems(user: Profile): boolean {
  return isAdmin(user);
}

export function canViewLogistics(user: Profile): boolean {
  return isActiveUser(user);
}

export function canManageStock(user: Profile): boolean {
  return isAdmin(user);
}

export function canRecordStockMovement(user: Profile): boolean {
  return isActiveUser(user);
}

export function canRecordStockEntry(user: Profile): boolean {
  return isAdmin(user);
}

export function canDeleteStockMovement(user: Profile): boolean {
  return isAdmin(user);
}

export function canViewStockMovement(
  user: Profile,
  movement: StockMovement,
  visibleProjectIds: Set<string>,
): boolean {
  if (!isActiveUser(user)) return false;
  if (isAdmin(user)) return true;
  return (
    movement.withdrawnByUserId === user.id ||
    movement.createdBy === user.id ||
    (movement.projectId !== null && visibleProjectIds.has(movement.projectId))
  );
}

export function canViewFinance(user: Profile): boolean {
  return isAdmin(user);
}

export function canManageFinance(user: Profile): boolean {
  return isAdmin(user);
}

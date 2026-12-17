import { isAdmin } from './permissions';
import type { Profile, ProjectPriority, ProjectStatus, Quote, QuoteStatus } from './types';

export type BadgeTone = 'gray' | 'blue' | 'amber' | 'green' | 'red' | 'purple';

export interface StatusMeta {
  label: string;
  tone: BadgeTone;
}

export const QUOTE_STATUS_META: Record<QuoteStatus, StatusMeta> = {
  borrador: { label: 'Borrador', tone: 'gray' },
  en_revision: { label: 'En revisión', tone: 'amber' },
  enviado: { label: 'Enviado', tone: 'blue' },
  aprobado: { label: 'Aprobado', tone: 'green' },
  rechazado: { label: 'Rechazado', tone: 'red' },
};

export const PROJECT_STATUS_META: Record<ProjectStatus, StatusMeta> = {
  pendiente: { label: 'Pendiente', tone: 'gray' },
  en_curso: { label: 'En curso', tone: 'blue' },
  en_revision: { label: 'En revisión', tone: 'amber' },
  completado: { label: 'Completado', tone: 'green' },
  pausado: { label: 'Pausado', tone: 'purple' },
};

export const PROJECT_PRIORITY_META: Record<ProjectPriority, StatusMeta> = {
  baja: { label: 'Baja', tone: 'gray' },
  media: { label: 'Media', tone: 'blue' },
  alta: { label: 'Alta', tone: 'amber' },
  urgente: { label: 'Urgente', tone: 'red' },
};

export const PROJECT_STATUS_ORDER: ProjectStatus[] = [
  'pendiente',
  'en_curso',
  'en_revision',
  'completado',
  'pausado',
];

export function getAllowedQuoteTransitions(user: Profile, quote: Quote): QuoteStatus[] {
  if (!isAdmin(user)) {
    if (quote.createdBy === user.id && quote.status === 'borrador') {
      return ['en_revision'];
    }
    return [];
  }

  switch (quote.status) {
    case 'borrador':
      return ['en_revision', 'enviado', 'aprobado', 'rechazado'];
    case 'en_revision':
      return ['borrador', 'enviado', 'aprobado', 'rechazado'];
    case 'enviado':
      return ['en_revision', 'aprobado', 'rechazado'];
    case 'rechazado':
      return ['borrador', 'en_revision'];
    case 'aprobado':
      return quote.convertedProjectId ? [] : ['enviado'];
    default:
      return [];
  }
}

export function canTransitionQuoteStatus(
  user: Profile,
  quote: Quote,
  nextStatus: QuoteStatus,
): boolean {
  return getAllowedQuoteTransitions(user, quote).includes(nextStatus);
}

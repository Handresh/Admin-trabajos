import type { SessionAppName } from './types';

export const SESSION_APP_LABELS: Record<SessionAppName, string> = {
  workdesk: 'WorkDesk',
  workdesk_gastos: 'WorkDesk Gastos',
};

export const SESSION_INACTIVITY_TIMEOUT_MS = 10 * 60 * 60 * 1000;
export const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

export const SESSION_REVOKED_MESSAGE =
  'Tu sesión fue cerrada remotamente por un Administrador. Inicia sesión nuevamente si necesitas continuar.';

export const SESSION_EXPIRED_MESSAGE =
  'Tu sesión se cerró automáticamente tras 10 horas de inactividad. Inicia sesión nuevamente si necesitas continuar.';

export function isSessionInactiveExpired(
  lastActivityAtMs: number | null | undefined,
  nowMs = Date.now(),
  timeoutMs = SESSION_INACTIVITY_TIMEOUT_MS,
): boolean {
  return (
    typeof lastActivityAtMs === 'number' &&
    Number.isFinite(lastActivityAtMs) &&
    lastActivityAtMs > 0 &&
    nowMs - lastActivityAtMs >= timeoutMs
  );
}

export function isRemoteSessionExpired(
  lastSeenAtIso: string | null | undefined,
  nowMs = Date.now(),
  timeoutMs = SESSION_INACTIVITY_TIMEOUT_MS,
): boolean {
  const ts = Date.parse(lastSeenAtIso || '');
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts >= timeoutMs;
}

export function parseDeviceLabel(userAgent: string): string {
  const ua = userAgent || '';
  if (!ua.trim()) return 'Navegador web';

  let browser = 'Navegador';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = '';
  if (/iPad/i.test(ua)) os = 'iPad';
  else if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'Mac';
  else if (/Linux/i.test(ua)) os = 'Linux';

  if (!os) return browser === 'Navegador' ? 'Navegador web' : browser;
  return `${browser} en ${os}`;
}

export function getCurrentDeviceLabel(): string {
  return parseDeviceLabel(typeof navigator !== 'undefined' ? navigator.userAgent : '');
}

export function formatActiveSessionConflictMessage(
  appName: SessionAppName,
  deviceLabel?: string,
): string {
  const appLabel = SESSION_APP_LABELS[appName];
  const cleanDevice = deviceLabel?.trim();
  if (cleanDevice) {
    return `Ya tienes una sesión activa de ${appLabel} en otro dispositivo (${cleanDevice}). Debes cerrar esa sesión para iniciar una nueva aquí.`;
  }
  return `Ya tienes una sesión activa de ${appLabel} en otro dispositivo. Debes cerrar esa sesión para iniciar una nueva aquí.`;
}

export function isSessionConflictMessage(msg: string): boolean {
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('sesión activa') ||
    lower.includes('cerrada remotamente') ||
    lower.includes('inactividad') ||
    lower.includes('cerró automáticamente')
  );
}

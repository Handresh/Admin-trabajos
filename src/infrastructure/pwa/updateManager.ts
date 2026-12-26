import { registerSW } from 'virtual:pwa-register';

let triggerSwUpdate: ((reloadPage?: boolean) => Promise<void>) | null = null;
let activeRegistration: ServiceWorkerRegistration | undefined;

export function isNewerBuild(currentBuildId: string, remoteBuildId?: string | null): boolean {
  if (!currentBuildId || !remoteBuildId) return false;
  return currentBuildId.trim() !== remoteBuildId.trim();
}

function normalizeTrailingSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`;
}

export function resolveAppScopeUrl(origin: string, baseUrl: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const rawBase = (baseUrl || '/').trim();
  const normalizedPath = rawBase.startsWith('/') ? rawBase : `/${rawBase}`;
  return normalizeTrailingSlash(`${cleanOrigin}${normalizedPath}`);
}

export function shouldDeleteCacheKey(
  cacheKey: string,
  appScopeUrl: string,
  cacheId?: string,
): boolean {
  const normalizedScope = normalizeTrailingSlash(appScopeUrl);
  if (cacheKey.endsWith(`-${normalizedScope}`)) {
    return true;
  }
  const cleanCacheId = (cacheId || '').trim();
  if (cleanCacheId && cacheKey.startsWith(`${cleanCacheId}-`)) {
    return true;
  }
  return false;
}

export function shouldUnregisterRegistration(
  registrationScope: string,
  appScopeUrl: string,
): boolean {
  return normalizeTrailingSlash(registrationScope) === normalizeTrailingSlash(appScopeUrl);
}

async function checkRemoteVersion(onUpdateAvailable: () => void): Promise<void> {
  if (import.meta.env.DEV) return;
  try {
    const base = import.meta.env.BASE_URL || '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    const response = await fetch(`${normalizedBase}version.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!response.ok) return;

    const data = (await response.json()) as { buildId?: string };
    const currentId = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';
    if (isNewerBuild(currentId, data?.buildId)) {
      onUpdateAvailable();
    }
  } catch {
    // Ignorar errores transitorios de red o modo offline
  }
}

/**
 * Combina detección por Service Worker (PWA prompt) y comprobación de version.json
 * sin caché para avisar de nuevas versiones incluso si el host cachea sw.js.
 */
export function initPwaUpdater(onUpdateAvailable: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let notified = false;
  const notifyOnce = () => {
    if (notified) return;
    notified = true;
    onUpdateAvailable();
  };

  if ('serviceWorker' in navigator) {
    triggerSwUpdate = registerSW({
      immediate: true,
      onNeedRefresh() {
        notifyOnce();
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        activeRegistration = registration;
        if (registration.waiting) {
          notifyOnce();
        }
      },
    });
  }

  const runChecks = () => {
    void checkRemoteVersion(notifyOnce);
    if (activeRegistration) {
      void activeRegistration.update();
    }
  };

  const initialTimer = window.setTimeout(runChecks, 5000);
  const intervalId = window.setInterval(runChecks, 45 * 1000);

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      runChecks();
    }
  };

  const handleFocus = () => {
    runChecks();
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('focus', handleFocus);

  return () => {
    window.clearTimeout(initialTimer);
    window.clearInterval(intervalId);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('focus', handleFocus);
  };
}

export async function applyPwaUpdate(): Promise<void> {
  if (activeRegistration) {
    try {
      await activeRegistration.update();
    } catch {
      // Continuar con limpieza de caché si falla update()
    }
  }

  if (activeRegistration?.waiting && triggerSwUpdate) {
    await triggerSwUpdate(true);
    return;
  }

  const appScopeUrl = resolveAppScopeUrl(
    window.location.origin,
    import.meta.env.BASE_URL || '/',
  );
  const cacheId = typeof __APP_CACHE_ID__ !== 'undefined' ? __APP_CACHE_ID__ : '';

  if ('caches' in window) {
    const cacheKeys = await caches.keys();
    await Promise.all(
      cacheKeys
        .filter((key) => shouldDeleteCacheKey(key, appScopeUrl, cacheId))
        .map((key) => caches.delete(key)),
    );
  }

  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      registrations
        .filter((reg) => shouldUnregisterRegistration(reg.scope, appScopeUrl))
        .map((reg) => reg.unregister()),
    );
  }

  window.location.reload();
}

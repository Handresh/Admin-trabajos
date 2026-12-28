import { registerSW } from 'virtual:pwa-register';

let activeRegistration: ServiceWorkerRegistration | undefined;
let pendingUpdatePromise: Promise<void> | null = null;

export interface PwaUpdateTimeouts {
  updateMs?: number;
  installingMs?: number;
  controllerChangeMs?: number;
  cleanupMs?: number;
  hardReloadMs?: number;
}

export interface PwaUpdateFlowDeps {
  appScopeUrl: string;
  cacheId?: string;
  registration?: Pick<ServiceWorkerRegistration, 'update' | 'waiting' | 'installing'>;
  serviceWorker?: Pick<
    ServiceWorkerContainer,
    'addEventListener' | 'removeEventListener' | 'getRegistration' | 'getRegistrations'
  >;
  cachesStorage?: Pick<CacheStorage, 'keys' | 'delete'>;
  reload: () => void;
  timeouts?: PwaUpdateTimeouts;
}

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.catch(() => undefined),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function waitForInstallingWorker(
  worker: Pick<ServiceWorker, 'state' | 'addEventListener' | 'removeEventListener'>,
  timeoutMs: number,
): Promise<boolean> {
  if (worker.state === 'installed') return Promise.resolve(true);
  if (worker.state !== 'installing') return Promise.resolve(false);

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.removeEventListener('statechange', handleStateChange);
      resolve(ok);
    };
    const handleStateChange = () => {
      if (worker.state === 'installed') {
        finish(true);
      } else if (worker.state === 'redundant' || worker.state === 'activated') {
        finish(false);
      }
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    worker.addEventListener('statechange', handleStateChange);
    // Re-check synchronously in case state changed between initial check and listener attach.
    handleStateChange();
  });
}

export function waitForControllerChange(
  swContainer: Pick<ServiceWorkerContainer, 'addEventListener' | 'removeEventListener'>,
  timeoutMs: number,
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (changed: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      swContainer.removeEventListener('controllerchange', handleControllerChange);
      resolve(changed);
    };
    const handleControllerChange = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    swContainer.addEventListener('controllerchange', handleControllerChange);
  });
}

export async function executePwaUpdateFlow(deps: PwaUpdateFlowDeps): Promise<void> {
  const {
    appScopeUrl,
    cacheId,
    serviceWorker,
    cachesStorage,
    reload,
    timeouts = {},
  } = deps;
  const {
    updateMs = 3000,
    installingMs = 2500,
    controllerChangeMs = 2500,
    cleanupMs = 2500,
    hardReloadMs = 6000,
  } = timeouts;

  let reloaded = false;
  let hardTimer: ReturnType<typeof setTimeout> | undefined;
  const reloadOnce = () => {
    if (reloaded) return;
    reloaded = true;
    if (hardTimer !== undefined) {
      clearTimeout(hardTimer);
      hardTimer = undefined;
    }
    reload();
  };

  hardTimer = setTimeout(() => reloadOnce(), hardReloadMs);

  try {
    let reg = deps.registration;
    if (!reg && serviceWorker?.getRegistration) {
      reg = await withTimeout(serviceWorker.getRegistration(appScopeUrl), updateMs);
    }

    if (reg) {
      await withTimeout(reg.update(), updateMs);
      if (!reg.waiting && reg.installing) {
        await waitForInstallingWorker(reg.installing, installingMs);
      }
    }

    if (reg?.waiting) {
      const controllerChangedPromise = serviceWorker
        ? waitForControllerChange(serviceWorker, controllerChangeMs)
        : Promise.resolve(false);
      try {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        // Continuar al fallback si falla postMessage
      }
      const changed = await controllerChangedPromise;
      if (changed) {
        reloadOnce();
        return;
      }
    }

    if (cachesStorage) {
      await withTimeout(
        cachesStorage
          .keys()
          .then((cacheKeys) =>
            Promise.all(
              cacheKeys
                .filter((key) => shouldDeleteCacheKey(key, appScopeUrl, cacheId))
                .map((key) => cachesStorage.delete(key)),
            ),
          ),
        cleanupMs,
      );
    }

    if (serviceWorker?.getRegistrations) {
      await withTimeout(
        serviceWorker
          .getRegistrations()
          .then((registrations) =>
            Promise.all(
              registrations
                .filter((r) => shouldUnregisterRegistration(r.scope, appScopeUrl))
                .map((r) => r.unregister()),
            ),
          ),
        cleanupMs,
      );
    }
  } finally {
    reloadOnce();
  }
}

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
    registerSW({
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

export function applyPwaUpdate(): Promise<void> {
  if (pendingUpdatePromise) return pendingUpdatePromise;

  const appScopeUrl = resolveAppScopeUrl(
    window.location.origin,
    import.meta.env.BASE_URL || '/',
  );
  const cacheId = typeof __APP_CACHE_ID__ !== 'undefined' ? __APP_CACHE_ID__ : '';

  pendingUpdatePromise = executePwaUpdateFlow({
    appScopeUrl,
    cacheId,
    registration: activeRegistration,
    serviceWorker: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
    cachesStorage: 'caches' in window ? window.caches : undefined,
    reload: () => window.location.reload(),
  }).finally(() => {
    pendingUpdatePromise = null;
  });

  return pendingUpdatePromise;
}

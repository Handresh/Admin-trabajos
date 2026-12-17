import { registerSW } from 'virtual:pwa-register';

let triggerSwUpdate: ((reloadPage?: boolean) => Promise<void>) | null = null;

/**
 * Registra el Service Worker en modo prompt y notifica cuando exista una nueva
 * versión lista para aplicarse. Comprueba actualizaciones cada 5 minutos y al
 * volver a enfocar la pestaña.
 */
export function initPwaUpdater(onUpdateAvailable: () => void): () => void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {};
  }

  let intervalId: number | undefined;
  let activeRegistration: ServiceWorkerRegistration | undefined;

  triggerSwUpdate = registerSW({
    immediate: true,
    onNeedRefresh() {
      onUpdateAvailable();
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      activeRegistration = registration;

      intervalId = window.setInterval(() => {
        void registration.update();
      }, 5 * 60 * 1000);
    },
  });

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible' && activeRegistration) {
      void activeRegistration.update();
    }
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);

  return () => {
    if (intervalId !== undefined) {
      window.clearInterval(intervalId);
    }
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}

export async function applyPwaUpdate(): Promise<void> {
  if (triggerSwUpdate) {
    await triggerSwUpdate(true);
    return;
  }
  window.location.reload();
}

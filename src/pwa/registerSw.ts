export function registerServiceWorker(
  onUpdateReady: (applyUpdate: () => void) => void,
): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) {
      return;
    }
    refreshing = true;
    window.location.reload();
  });

  const notifyWaiting = (worker: ServiceWorker | null): void => {
    if (worker === null) {
      return;
    }
    onUpdateReady(() => {
      worker.postMessage({ type: 'SKIP_WAITING' });
    });
  };

  const init = async (): Promise<void> => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', {
        scope: './',
      });

      if (registration.waiting !== null && navigator.serviceWorker.controller !== null) {
        notifyWaiting(registration.waiting);
      }

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (installing === null) {
          return;
        }
        installing.addEventListener('statechange', () => {
          if (
            installing.state === 'installed' &&
            navigator.serviceWorker.controller !== null
          ) {
            notifyWaiting(registration.waiting ?? installing);
          }
        });
      });
    } catch {
      // Service Worker registration failed (e.g., unsupported dev context)
    }
  };

  if (document.readyState === 'complete') {
    void init();
  } else {
    window.addEventListener('load', () => {
      void init();
    });
  }
}

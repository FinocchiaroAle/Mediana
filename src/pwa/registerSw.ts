export function registerServiceWorker(
  onUpdateReady: (applyUpdate: () => void) => void,
): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  let refreshing = false;
  let updateRequested = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updateRequested || refreshing) {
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
      updateRequested = true;
      worker.postMessage({ type: 'SKIP_WAITING' });
    });
  };

  const attachRegistration = (registration: ServiceWorkerRegistration): void => {
    if (
      registration.waiting !== null &&
      (navigator.serviceWorker.controller !== null || registration.active !== null)
    ) {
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
          (navigator.serviceWorker.controller !== null || registration.active !== null)
        ) {
          notifyWaiting(registration.waiting ?? installing);
        }
      });
    });
  };

  const init = async (): Promise<void> => {
    let registration: ServiceWorkerRegistration | undefined;
    try {
      registration = await navigator.serviceWorker.register('./sw.js', {
        scope: './',
        updateViaCache: 'none',
      });
    } catch {
      try {
        registration = await navigator.serviceWorker.getRegistration('./');
      } catch {
        registration = undefined;
      }
    }

    if (registration !== undefined) {
      attachRegistration(registration);
      return;
    }

    try {
      const readyReg = await navigator.serviceWorker.ready;
      attachRegistration(readyReg);
    } catch {
      // Unsupported context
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

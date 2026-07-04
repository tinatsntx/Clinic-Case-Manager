const SERVICE_WORKER_URL = "/sw.js";

export type PwaCapabilitySnapshot = {
  hasManifestLink: boolean;
  hasServiceWorkerApi: boolean;
  serviceWorkerUrl: string;
  registrationMode: "enabled" | "development-disabled" | "unsupported";
};

export type PwaRegistrationResult =
  | { status: "registered"; scope: string }
  | { status: "skipped"; reason: "development" | "unsupported" }
  | { status: "failed"; reason: "registration-failed" };

type CacheStorageSubset = Pick<CacheStorage, "delete" | "keys">;
type ServiceWorkerRegistrationSubset = Pick<ServiceWorkerRegistration, "unregister">;
type ServiceWorkerContainerSubset = Partial<Pick<ServiceWorkerContainer, "getRegistration" | "getRegistrations">>;
type UpdateWindow = {
  caches?: CacheStorageSubset;
  location: Pick<Location, "reload">;
  navigator: Navigator & { serviceWorker?: ServiceWorkerContainerSubset };
};

export function getPwaCapabilitySnapshot(
  win: Window = window,
  doc: Document = document,
): PwaCapabilitySnapshot {
  const hasServiceWorkerApi = "serviceWorker" in win.navigator;

  return {
    hasManifestLink: Boolean(doc.querySelector('link[rel="manifest"]')),
    hasServiceWorkerApi,
    serviceWorkerUrl: SERVICE_WORKER_URL,
    registrationMode: import.meta.env.PROD
      ? hasServiceWorkerApi
        ? "enabled"
        : "unsupported"
      : "development-disabled",
  };
}

export async function registerPwaServiceWorker(
  win: Window = window,
): Promise<PwaRegistrationResult> {
  if (!import.meta.env.PROD) {
    return { status: "skipped", reason: "development" };
  }

  if (!("serviceWorker" in win.navigator)) {
    return { status: "skipped", reason: "unsupported" };
  }

  try {
    const registration = await win.navigator.serviceWorker.register(SERVICE_WORKER_URL, {
      scope: "/",
    });
    return { status: "registered", scope: registration.scope };
  } catch {
    return { status: "failed", reason: "registration-failed" };
  }
}

async function unregisterExistingWorkers(serviceWorker: ServiceWorkerContainerSubset | undefined): Promise<void> {
  if (!serviceWorker) return;

  try {
    const registrations: ServiceWorkerRegistrationSubset[] = serviceWorker.getRegistrations
      ? Array.from(await serviceWorker.getRegistrations())
      : [];
    if (!serviceWorker.getRegistrations && serviceWorker.getRegistration) {
      const registration = await serviceWorker.getRegistration();
      if (registration) registrations.push(registration);
    }
    await Promise.allSettled(registrations.map((registration) => registration.unregister()));
  } catch {
    // Still reload; a transient cleanup failure should not trap a stale tab.
  }
}

async function clearAppShellCaches(cacheStorage: CacheStorageSubset | undefined): Promise<void> {
  if (!cacheStorage) return;

  try {
    const keys = await cacheStorage.keys();
    await Promise.allSettled(keys.map((key) => cacheStorage.delete(key)));
  } catch {
    // Still reload; network-first navigation can recover even if cache cleanup fails.
  }
}

export async function applyPwaUpdate(win: UpdateWindow = window): Promise<void> {
  await Promise.all([
    clearAppShellCaches(win.caches),
    unregisterExistingWorkers(win.navigator.serviceWorker),
  ]);
  win.location.reload();
}

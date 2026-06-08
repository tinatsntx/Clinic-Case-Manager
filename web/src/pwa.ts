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

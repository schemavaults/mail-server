"use client";

import { useEffect } from "react";
import { SERVICE_WORKER_URL } from "@/lib/pwa/browser-push";
import { listenForInstallPrompt } from "@/lib/pwa/install-prompt";

/**
 * Registers the app's service worker, which makes the app installable and
 * shows push notifications, and keeps the browser's install prompt for the
 * notifications page's "Install app" button. Renders nothing.
 */
export function ServiceWorkerRegistration(): null {
  useEffect(() => {
    listenForInstallPrompt();
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register(SERVICE_WORKER_URL, { scope: "/", updateViaCache: "none" })
      .catch((e: unknown) => {
        console.warn("Failed to register the service worker: ", e);
      });
  }, []);
  return null;
}

export default ServiceWorkerRegistration;

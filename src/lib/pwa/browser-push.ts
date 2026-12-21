"use client";

import { decodeBase64Url, encodeBase64Url } from "@/lib/web-push/base64url";
import type { SavePushSubscriptionBody } from "@/app/api/admin/push-notifications/subscriptions/push-subscription-body-schema";

/**
 * Browser-side Web Push: whether this browser can receive notifications, and
 * subscribing it with the deployment's VAPID public key.
 */

/** Where the app's service worker is served (public/sw.js). */
export const SERVICE_WORKER_URL = "/sw.js";

export type PushSupport =
  | { supported: true }
  | {
      supported: false;
      reason: "insecure-context" | "unsupported" | "ios-not-installed";
    };

/** iPhone or iPad (iPadOS reports itself as a Mac with a touch screen). */
export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1)
  );
}

/** Whether the page runs as the installed app rather than in a browser tab. */
export function isRunningInstalled(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function getPushSupport(): PushSupport {
  if (typeof window === "undefined") {
    return { supported: false, reason: "unsupported" };
  }
  if (!window.isSecureContext) {
    return { supported: false, reason: "insecure-context" };
  }
  const hasApis =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  // iOS and iPadOS deliver web push only to apps added to the home screen.
  if (isIosDevice() && !isRunningInstalled()) {
    return { supported: false, reason: "ios-not-installed" };
  }
  return hasApis ? { supported: true } : { supported: false, reason: "unsupported" };
}

/** The app's service worker registration, registering it if needed. */
export async function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (!existing) {
    await navigator.serviceWorker.register(SERVICE_WORKER_URL, {
      scope: "/",
      updateViaCache: "none",
    });
  }
  return navigator.serviceWorker.ready;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) return false;
  const bytes = new Uint8Array(a);
  return bytes.every((byte, i) => byte === b[i]);
}

/** This browser's current push subscription, if any. */
export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration || !("pushManager" in registration)) return null;
  return registration.pushManager.getSubscription();
}

/**
 * Subscribes this browser with the deployment's VAPID public key, reusing a
 * subscription made with the same key and replacing one made with another.
 * Call it after notification permission was granted.
 */
export async function subscribeThisBrowser(
  vapidPublicKey: string,
): Promise<PushSubscription> {
  const applicationServerKey = decodeBase64Url(vapidPublicKey);
  const registration = await getServiceWorkerRegistration();
  const existing = await registration.pushManager.getSubscription();
  if (existing) {
    if (sameKey(existing.options.applicationServerKey, applicationServerKey)) {
      return existing;
    }
    await existing.unsubscribe();
  }
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey,
  });
}

/** The request body that saves a subscription on the server. */
export function toSavePushSubscriptionBody(
  subscription: PushSubscription,
  device_label: string,
): SavePushSubscriptionBody {
  const p256dh = subscription.getKey("p256dh");
  const auth = subscription.getKey("auth");
  if (!p256dh || !auth) {
    throw new Error("The browser's push subscription has no encryption keys.");
  }
  return {
    endpoint: subscription.endpoint,
    expirationTime: subscription.expirationTime,
    keys: {
      p256dh: encodeBase64Url(new Uint8Array(p256dh)),
      auth: encodeBase64Url(new Uint8Array(auth)),
    },
    device_label,
  };
}

/** A label for this device, e.g. "Chrome on macOS" or "Safari on iPhone (app)". */
export function describeThisDevice(): string {
  if (typeof navigator === "undefined") return "This device";
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /SamsungBrowser\//.test(ua)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS\//.test(ua)
          ? "Firefox"
          : /Chrome\/|CriOS\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : "Browser";
  const os = /iPhone|iPod/.test(ua)
    ? "iPhone"
    : isIosDevice()
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "macOS"
            : /CrOS/.test(ua)
              ? "ChromeOS"
              : /Linux/.test(ua)
                ? "Linux"
                : null;
  const label = os ? `${browser} on ${os}` : browser;
  return isRunningInstalled() ? `${label} (app)` : label;
}

/**
 * Which server-side device this browser is: the ID and endpoint saved when
 * it was subscribed, so the device list can mark "This device".
 */
const THIS_DEVICE_STORAGE_KEY = "mail-server:push-device";

export interface ThisDeviceRecord {
  push_subscription_id: string;
  endpoint: string;
}

export function readThisDeviceRecord(): ThisDeviceRecord | null {
  try {
    const raw = window.localStorage.getItem(THIS_DEVICE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ThisDeviceRecord>;
    return typeof parsed.push_subscription_id === "string" &&
      typeof parsed.endpoint === "string"
      ? {
          push_subscription_id: parsed.push_subscription_id,
          endpoint: parsed.endpoint,
        }
      : null;
  } catch {
    return null;
  }
}

export function writeThisDeviceRecord(record: ThisDeviceRecord | null): void {
  try {
    if (record) {
      window.localStorage.setItem(
        THIS_DEVICE_STORAGE_KEY,
        JSON.stringify(record),
      );
    } else {
      window.localStorage.removeItem(THIS_DEVICE_STORAGE_KEY);
    }
  } catch {
    // Storage may be unavailable (private mode); the mark is cosmetic.
  }
}

"use client";

/**
 * Chromium browsers fire `beforeinstallprompt` once, early in a page's life,
 * when the app can be installed. The root layout starts listening on every
 * page (ServiceWorkerRegistration) and keeps the event here, so the
 * notifications page can offer an "Install app" button even when the event
 * fired before it was opened.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let listening = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

/** Starts keeping the install prompt (idempotent). */
export function listenForInstallPrompt(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    // Keep the browser's own mini-infobar from showing; the page offers
    // its own button instead.
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installed = true;
    notify();
  });
}

export function subscribeToInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface InstallPromptState {
  /** The browser can show its install dialog right now. */
  available: boolean;
  /** The app was installed during this visit. */
  installed: boolean;
}

const SERVER_STATE: InstallPromptState = { available: false, installed: false };
let cachedState: InstallPromptState = SERVER_STATE;

export function getInstallPromptState(): InstallPromptState {
  const available = deferredPrompt !== null;
  if (cachedState.available !== available || cachedState.installed !== installed) {
    cachedState = { available, installed };
  }
  return cachedState;
}

export function getServerInstallPromptState(): InstallPromptState {
  return SERVER_STATE;
}

/** Shows the browser's install dialog; true when the user installed. */
export async function promptToInstall(): Promise<boolean> {
  const prompt = deferredPrompt;
  if (!prompt) return false;
  // The event can be used once.
  deferredPrompt = null;
  notify();
  await prompt.prompt();
  const { outcome } = await prompt.userChoice;
  return outcome === "accepted";
}

/**
 * Which backend this app talks to.
 *
 * The build bakes a default (`EXPO_PUBLIC_CONVEX_URL`). A tester can point an installed
 * app at another one — a sandbox on a laptop (`pnpm sandbox` in the canonical repo prints
 * its address) — from the sign-in screen. The choice is kept on the device.
 */
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

export const BUILT_IN_BACKEND = process.env.EXPO_PUBLIC_CONVEX_URL ?? "http://127.0.0.1:3210";
const KEY = "backend-url";

const listeners = new Set<(url: string) => void>();
let current: string | null = Platform.OS === "web" && typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;

async function load(): Promise<string> {
  if (Platform.OS === "web") return current ?? BUILT_IN_BACKEND;
  current = await SecureStore.getItemAsync(KEY).catch(() => null);
  return current ?? BUILT_IN_BACKEND;
}

/** A plausible backend address: http(s), a host, nothing else required. */
export function normaliseBackend(input: string): string | null {
  const v = input.trim().replace(/\/+$/, "");
  if (!v) return null;
  const withScheme = /^https?:\/\//i.test(v) ? v : `http://${v}`;
  try {
    const u = new URL(withScheme);
    return u.host ? `${u.protocol}//${u.host}` : null;
  } catch {
    return null;
  }
}

/** Point the app at another backend (null returns to the built-in one). */
export async function setBackend(url: string | null): Promise<void> {
  current = url;
  if (Platform.OS === "web") {
    if (url) localStorage.setItem(KEY, url); else localStorage.removeItem(KEY);
  } else if (url) await SecureStore.setItemAsync(KEY, url);
  else await SecureStore.deleteItemAsync(KEY);
  const next = url ?? BUILT_IN_BACKEND;
  listeners.forEach((l) => l(next));
}

/** The backend address in use; null while it is being read from the device. */
export function useBackendUrl(): string | null {
  const [url, setUrl] = useState<string | null>(Platform.OS === "web" ? current ?? BUILT_IN_BACKEND : null);
  useEffect(() => {
    let live = true;
    load().then((u) => live && setUrl(u));
    listeners.add(setUrl);
    return () => { live = false; listeners.delete(setUrl); };
  }, []);
  return url;
}

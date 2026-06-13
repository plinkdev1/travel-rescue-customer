/**
 * Local UI state (Zustand). Convex remains the server-state source of truth; this
 * holds device preferences + the in-flight booking draft. Persisted on web via
 * localStorage; falls back to in-memory where unavailable.
 */
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export type MapsProvider = "google" | "waze";

export type BookingDraft = {
  spotId?: string;
  regionId?: string;
  tierId?: string;
  startAt?: number;
  endAt?: number;
  quantity: number;
  waiver: boolean;
  fulfillmentMode: "spot_pickup" | "delivery" | "locker";
};

type AppState = {
  onboardingComplete: boolean;
  setOnboardingComplete: (v: boolean) => void;
  signedIn: boolean;
  userEmail: string | null;
  // Real auth session token (auth.currentUser resolves identity from it).
  sessionToken: string | null;
  signIn: (email?: string, token?: string) => void;
  signOut: () => void;
  mapsProvider: MapsProvider;
  setMapsProvider: (p: MapsProvider) => void;
  locale: string;
  setLocale: (l: string) => void;
  draft: BookingDraft;
  setDraft: (patch: Partial<BookingDraft>) => void;
  resetDraft: () => void;
};

const emptyDraft: BookingDraft = {
  quantity: 1,
  waiver: false,
  fulfillmentMode: "spot_pickup",
};

const memoryStorage = () => {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
};

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      onboardingComplete: false,
      setOnboardingComplete: (v) => set({ onboardingComplete: v }),
      signedIn: false,
      userEmail: null,
      sessionToken: null,
      signIn: (email, token) => set({ signedIn: true, userEmail: email ?? null, sessionToken: token ?? null }),
      signOut: () => set({ signedIn: false, userEmail: null, sessionToken: null }),
      mapsProvider: "google",
      setMapsProvider: (p) => set({ mapsProvider: p }),
      locale: "en",
      setLocale: (l) => set({ locale: l }),
      draft: emptyDraft,
      setDraft: (patch) => set((s) => ({ draft: { ...s.draft, ...patch } })),
      resetDraft: () => set({ draft: emptyDraft }),
    }),
    {
      name: "rebound-customer",
      storage: createJSONStorage(() =>
        typeof window !== "undefined" && window.localStorage
          ? window.localStorage
          : (memoryStorage() as Storage),
      ),
      partialize: (s) => ({
        onboardingComplete: s.onboardingComplete,
        signedIn: s.signedIn,
        userEmail: s.userEmail,
        sessionToken: s.sessionToken,
        mapsProvider: s.mapsProvider,
        locale: s.locale,
      }),
    },
  ),
);

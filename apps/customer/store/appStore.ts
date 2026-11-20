/**
 * Local UI state (Zustand). Convex remains the server-state source of truth; this
 * holds device preferences + the in-flight booking draft. Persisted on web via
 * localStorage; falls back to in-memory where unavailable. Nothing secret lives
 * here: the session is kept by lib/auth.tsx.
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
  addOnIds?: string[];
  deliveryAddressId?: string;
};

type AppState = {
  onboardingComplete: boolean;
  setOnboardingComplete: (v: boolean) => void;
  /**
   * Where to go once the person has signed in — set by whatever sent them to the
   * sign-in screen (the booking funnel, a guarded screen). It survives the
   * round-trip through an e-mailed link, which opens the app afresh.
   */
  returnTo: string | null;
  setReturnTo: (path: string | null) => void;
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
      returnTo: null,
      setReturnTo: (path) => set({ returnTo: path }),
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
      // v2: the session moved out of this store (lib/auth.tsx keeps it, in the
      // Keychain on a phone). Whatever an older version saved here — including
      // its session token — is dropped.
      version: 2,
      migrate: (persisted) => {
        const old = (persisted ?? {}) as Partial<AppState>;
        return {
          onboardingComplete: old.onboardingComplete ?? false,
          mapsProvider: old.mapsProvider ?? "google",
          locale: old.locale ?? "en",
        } as AppState;
      },
      storage: createJSONStorage(() =>
        typeof window !== "undefined" && window.localStorage
          ? window.localStorage
          : (memoryStorage() as Storage),
      ),
      partialize: (s) => ({
        onboardingComplete: s.onboardingComplete,
        returnTo: s.returnTo,
        mapsProvider: s.mapsProvider,
        locale: s.locale,
        // The booking in progress is kept so that signing up half-way through
        // (which leaves the app to open an e-mail) does not lose it.
        draft: s.draft,
      }),
    },
  ),
);

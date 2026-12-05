/**
 * Sign-in for this app: the provider that owns the session, where its tokens are
 * kept, and the hooks that answer "who is signed in?".
 *
 * A session is a short-lived access token (ten minutes, renewed silently) and a
 * refresh token. The backend works out who is calling from the session on every
 * request; the app never sends a user id to say who it is.
 *
 * Where the tokens live:
 *  - on a phone, in the Keychain / Keystore (expo-secure-store);
 *  - in a browser, in localStorage of this app's own origin. A refresh token is
 *    used once and replaced; presenting an old one ends the session, so a copied
 *    token is short-lived.
 */
import React from "react";
import { Platform } from "react-native";
import { ConvexReactClient, useConvexAuth, useQuery } from "convex/react";
import { ConvexAuthProvider, type TokenStorage } from "@convex-dev/auth/react";
import * as SecureStore from "expo-secure-store";
import type { FunctionReturnType } from "convex/server";
import { api } from "./api";
import { useBackendUrl } from "./convex";

/**
 * The e-mail sign-in functions this app uses. Each app has its own set so that
 * the links in its e-mails come back to it (they all open the same accounts).
 */
export const authApi = api.auth.customer;

const keychain: TokenStorage = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  removeItem: (key) => SecureStore.deleteItemAsync(key),
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const url = useBackendUrl();
  // One client per backend address; changing the address starts a fresh session.
  const client = React.useMemo(() => (url ? new ConvexReactClient(url, { unsavedChangesWarning: false }) : null), [url]);
  if (!client || !url) return null;
  return (
    <ConvexAuthProvider
      key={url}
      client={client}
      api={{
        refreshSession: api.auth.refreshSession,
        signOut: api.auth.signOut,
        isAuthenticated: api.auth.isAuthenticated,
      }}
      storage={Platform.OS === "web" ? undefined : keychain}
    >
      {children}
    </ConvexAuthProvider>
  );
}

/** The signed-in account as the backend reports it (`users.me`). */
export type Me = NonNullable<FunctionReturnType<typeof api.users.me>>;

export type Session =
  | { status: "loading"; user: null }
  | { status: "signedOut"; user: null }
  | { status: "signedIn"; user: Me };

const LOADING: Session = { status: "loading", user: null };
const SIGNED_OUT: Session = { status: "signedOut", user: null };

/**
 * Who is using the app right now. `loading` lasts only while the stored session
 * is being read or the account is being fetched — screens show a placeholder for
 * it rather than a signed-out state, so nothing flickers.
 */
export function useSession(): Session {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  if (isLoading) return LOADING;
  if (!isAuthenticated) return SIGNED_OUT;
  if (me === undefined) return LOADING;
  // The session was ended on the server (signed out elsewhere, account disabled):
  // the provider is about to clear it locally.
  if (me === null) return SIGNED_OUT;
  return { status: "signedIn", user: me };
}

/** The signed-in account, or `null` when signed out or not known yet. */
export function useMe(): Me | null {
  return useSession().user;
}

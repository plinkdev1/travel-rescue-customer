/**
 * Session-aware identity. When the user has a real auth session token we resolve
 * them via `auth.currentUser`; otherwise we fall back to the seeded demo customer
 * so the data-rich sandbox stays usable before sign-in. Same shape either way
 * (`_id`, `name`, `email`, …), so screens can treat it uniformly.
 */
import { useQuery } from "convex/react";
import { api } from "./api";
import { useAppStore } from "../store/appStore";

export function useMe() {
  const token = useAppStore((s) => s.sessionToken);
  const viaSession = useQuery(api.auth.currentUser, token ? { token } : "skip");
  const demo = useQuery(api.users.getDemoCustomer, {});
  if (token) return viaSession ?? null;
  return demo ?? null;
}

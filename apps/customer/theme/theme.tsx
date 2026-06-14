/**
 * Runtime ThemeProvider (epic E1). Reads the tenant's branding from Convex
 * (`tenants.getTheme`) and resolves it over the `@rebound/ui` defaults, so the
 * whole app reskins from backend config with zero code edits. `useTheme()` gives
 * components the resolved palette, type, radii and button shape.
 */
import React, { createContext, useContext, useMemo } from "react";
import { useQuery } from "convex/react";
import { resolveTheme, defaultTheme, type ResolvedTheme } from "@rebound/ui";
import { api } from "../lib/api";

type ThemeContextValue = {
  theme: ResolvedTheme;
  brandName: string;
  loading: boolean;
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: defaultTheme,
  brandName: "Travel Rescue",
  loading: true,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const data = useQuery(api.tenants.getTheme, {});
  const theme = useMemo(
    () => (data?.theme ? resolveTheme(data.theme as Parameters<typeof resolveTheme>[0]) : defaultTheme),
    [data],
  );
  const value = useMemo<ThemeContextValue>(
    () => ({ theme, brandName: data?.brandName ?? "Travel Rescue", loading: data === undefined }),
    [theme, data],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext).theme;
export const useBrand = () => {
  const { brandName, loading } = useContext(ThemeContext);
  return { brandName, loading };
};

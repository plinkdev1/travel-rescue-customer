/**
 * Runtime theme resolution (epic E1 — complete white-label).
 *
 * `@rebound/ui` ships the *default* Travel Rescue tokens; a tenant overrides any subset
 * via `tenants.theme` (flat "group/key" colour tokens + fonts + button shape +
 * brand assets). Apps call `resolveTheme(tenant.theme)` at boot and feed the
 * result into their ThemeProvider, so a client reskins every app with zero code.
 */
import { colors as baseColors, typography as baseTypography, spacing, radii, elevation } from "./tokens";

export type ButtonStyle = "pill" | "rounded" | "square";

export type TenantLogos = {
  wordmarkUrl?: string | null;
  iconUrl?: string | null;
  splashLogoUrl?: string | null;
  faviconUrl?: string | null;
};

export type TenantTheme = {
  tokens?: Record<string, string> | null;
  typography?: { fontFamily?: string | null; headingFontFamily?: string | null } | null;
  buttonStyle?: ButtonStyle | null;
  logos?: TenantLogos | null;
} | null;

export type ThemeColors = {
  brand: { primary: string; primaryPressed: string; cta: string; onPrimary: string };
  accent: { plum: string; plumOnLavTile: string };
  surface: { lavender: string; page: string; muted: string };
  text: { ink: string; secondary: string };
  success: { text: string; pillBg: string; pillText: string };
  rating: { amber: string };
  info: { newBadgeBg: string; newBadgeText: string };
};

export type ResolvedTheme = {
  colors: ThemeColors;
  typography: {
    fontFamily: { display: string; body: string };
    scale: typeof baseTypography.scale;
  };
  spacing: typeof spacing;
  radii: typeof radii;
  elevation: typeof elevation;
  buttonStyle: ButtonStyle;
  buttonRadius: number;
  logos: TenantLogos;
};

function buttonRadiusFor(style: ButtonStyle): number {
  switch (style) {
    case "pill":
      return radii.pill;
    case "rounded":
      return radii.tile;
    case "square":
      return 6;
  }
}

export function resolveTheme(theme?: TenantTheme): ResolvedTheme {
  // Deep, mutable clone of the default colour palette.
  const colors = JSON.parse(JSON.stringify(baseColors)) as unknown as ThemeColors;

  // Apply flat "group/key" overrides (e.g. "brand/primary": "#4F46E5").
  for (const [key, value] of Object.entries(theme?.tokens ?? {})) {
    const [group, token] = key.split("/");
    const bucket = (colors as unknown as Record<string, Record<string, string>>)[group];
    if (bucket && token && token in bucket) bucket[token] = value;
  }

  const bodyFont = theme?.typography?.fontFamily || baseTypography.fontFamily.body;
  const displayFont =
    theme?.typography?.headingFontFamily || theme?.typography?.fontFamily || baseTypography.fontFamily.display;
  const buttonStyle: ButtonStyle = theme?.buttonStyle ?? "pill";

  return {
    colors,
    typography: { fontFamily: { display: displayFont, body: bodyFont }, scale: baseTypography.scale },
    spacing,
    radii,
    elevation,
    buttonStyle,
    buttonRadius: buttonRadiusFor(buttonStyle),
    logos: theme?.logos ?? {},
  };
}

export const defaultTheme: ResolvedTheme = resolveTheme(null);

/**
 * Travel Rescue design tokens — the brand system shared with the website: signal orange, ink, warm paper.
 * These are the *base* (standalone Travel Rescue) values; white-label tenants override
 * a subset via `tenants.theme.tokens`. Consumed by RN (customer/partner) and the
 * Next.js admin (as the Tailwind preset source).
 */

export const colors = {
  brand: {
    primary: "#FF5A1F", // app chrome / header, primary fills
    primaryPressed: "#E2480F", // pressed/hover, darker chrome
    cta: "#141414", // primary pill buttons
    onPrimary: "#FFFFFF",
  },
  accent: {
    plum: "#2A2420", // promo ribbon, review header, dark glyphs
    plumOnLavTile: "#FFE4D6", // "Your booking includes" icon tiles
  },
  surface: {
    lavender: "#FFF1E9", // soft cards, sheets, info panels, marker halos
    page: "#FFFFFF",
    muted: "#F1F0EC", // dividers, calendar panel bg
  },
  text: {
    ink: "#141414", // primary text, heavy headings
    secondary: "#6B6862",
  },
  success: {
    text: "#1E8A5F", // "Open 24h", open status
    pillBg: "#CDEFD8", // discount pill bg
    pillText: "#0E7A43",
  },
  rating: {
    amber: "#F4A52A", // stars, histogram bars
  },
  info: {
    newBadgeBg: "#D8F5E0",
    newBadgeText: "#0E7A43",
  },
} as const;

/**
 * Travel Rescue type: Archivo for display, Inter Tight for text (Rebound uses Hanken Grotesk). Headings
 * are very bold/large (H1 ≈ 32–40px / 900).
 */
export const typography = {
  fontFamily: {
    display: "Archivo",
    body: "Inter Tight",
  },
  scale: {
    display: { size: 40, lineHeight: 44, weight: "900" },
    h1: { size: 32, lineHeight: 38, weight: "900" },
    h2: { size: 24, lineHeight: 30, weight: "800" },
    h3: { size: 20, lineHeight: 26, weight: "800" },
    bodyLg: { size: 17, lineHeight: 24, weight: "500" },
    body: { size: 16, lineHeight: 22, weight: "400" },
    bodySm: { size: 15, lineHeight: 20, weight: "400" },
    caption: { size: 13, lineHeight: 16, weight: "500" },
    button: { size: 17, lineHeight: 20, weight: "700" },
  },
} as const;

/** 4-pt base grid; generous 20–24px screen gutters. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  "2xl": 24,
  "3xl": 32,
  gutter: 20,
} as const;

export const radii = {
  pill: 999, // buttons, search bar, chips, status pills
  card: 20,
  tile: 16,
  sheet: 24, // bottom-sheet / modal top corners
} as const;

/** Soft, low-contrast shadows; cards lift gently off lavender/white. */
export const elevation = {
  card: {
    shadowColor: "#141414",
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  sheet: {
    shadowColor: "#141414",
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
} as const;

export const tokens = { colors, typography, spacing, radii, elevation } as const;
export type Tokens = typeof tokens;

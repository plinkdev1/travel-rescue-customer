import type { Brand } from "./types";

/** Rebound — the branded edition. Indigo leads, plum accents, lavender surfaces (brand kit v3). */
export const rebound: Brand = {
  id: "rebound",
  name: "rebound",
  handle: "rebound",
  tagline: "Lost your bag? Rebound got you.",
  logo: "dots",
  wordmarkCase: "lowercase",
  colors: {
    paper: "#F5F3FF",
    sheet: "#FFFFFF",
    mist: "#ECEAFE",
    ink: "#16161A",
    muted: "#6E7079",
    line: "#E2DEFB",
    accent: "#4F46E5",
    accentInk: "#FFFFFF",
    night: "#17153A",
    nightCard: "#25225A",
  },
  fonts: {
    googleQuery: "family=Hanken+Grotesk:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500",
    display: '"Hanken Grotesk", system-ui, sans-serif',
    body: '"Hanken Grotesk", system-ui, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, monospace',
    displayStretch: "100%",
    displayWeight: 900,
  },
  offer: {
    badge: "• 10% off your first kit • Code REBOUND10 ",
    title: "10% off your first kit",
    body: "Use the code at checkout in the app. Valid on any kit, any size, in every city we serve — once per traveller.",
    code: "REBOUND10",
  },
  announcement: "Lost your bag? A rescue kit in under 20 minutes — pickup or delivery",
  email: "hello@rebound.example",
};

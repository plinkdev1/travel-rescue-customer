// One list of every repository in both editions: what it is, how its README banner looks,
// and the facts every README repeats. Edit here, then `pnpm readmes` (see readmes.mjs).
const path = require("path");

const ROOT = path.resolve(__dirname, "../../..");
const GH = "https://github.com/plinkdev1";

const EDITIONS = {
  "travel-rescue": {
    name: "Travel Rescue", upper: true, paper: "#F1F0EC", mist: "#ECEBE6", ink: "#141414", muted: "#6B6862", accent: "#FF5A1F",
    fonts: "family=Archivo:wdth,wght@62..125,400..900&family=Inter+Tight:wght@400;500;600;700&family=JetBrains+Mono:wght@500",
    display: '"Archivo", sans-serif', body: '"Inter Tight", sans-serif', wordSpacing: "-0.02em", wordStretch: "font-stretch:125%;",
  },
  rebound: {
    name: "rebound", upper: false, paper: "#F5F3FF", mist: "#ECEAFE", ink: "#16161A", muted: "#6B6A80", accent: "#4F46E5",
    fonts: "family=Hanken+Grotesk:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500",
    display: '"Hanken Grotesk", sans-serif', body: '"Hanken Grotesk", sans-serif', wordSpacing: "-0.04em", wordStretch: "",
  },
};

/** Facts that change with the work — keep them true. */
const FACTS = {
  backendTests: "279 tests in 58 files",
  publicFunctions: 261,
  languages: 16,
  apps: 8,
};

const REPOS = [
  {
    dir: "travel-rescue-customer", edition: "travel-rescue", kind: "Canonical · Expo + Convex",
    eyebrow: "Canonical repo · customer app + backend", title: "The traveller's app + the backend",
    line: "Find a sealed kit nearby or have it delivered, book it, follow it, hand it back. This repo also owns the one Convex backend every other app talks to.",
    chips: ["Expo · iOS · Android · web", "Convex", `${FACTS.backendTests.split(" in")[0]}`, "16 languages"],
    images: ["traveller-airport", "kit-comfort-cut", "locker-station"], cutout: true,
    who: "Travellers", platform: "Expo (iOS · Android · web)",
  },
  {
    dir: "travel-rescue-partner", edition: "travel-rescue", kind: "Satellite · Expo",
    eyebrow: "Partner app · rescue points", title: "The rescue-point station",
    line: "Hand kits over against a reservation code and seal number, take returns back, rent to walk-ins and keep stock honest.",
    chips: ["Expo", "Seal check at every hand-over", "Walk-in rentals"],
    images: ["partner-cafe", "seal-macro", "partner-hotel"],
    who: "Rescue points: spot owners, agents, hosts", platform: "Expo (mobile)",
  },
  {
    dir: "travel-rescue-driver", edition: "travel-rescue", kind: "Satellite · Expo",
    eyebrow: "Driver app · delivery and returns", title: "Every leg, door to door",
    line: "Pick up a sealed kit, follow the route, hand it over with the seal checked, and see what each leg pays.",
    chips: ["Expo", "Pay breakdown per leg", "Live location"],
    images: ["courier-hotel", "seal-macro", "city-bluehour"],
    who: "Couriers", platform: "Expo (mobile)",
  },
  {
    dir: "travel-rescue-servicer", edition: "travel-rescue", kind: "Satellite · Expo",
    eyebrow: "Servicer app · inspection and refurbishment", title: "Checked before it goes out again",
    line: "Inspect, launder, restock and reseal returned kits — or retire what can't be saved — with a record at every step.",
    chips: ["Expo", "Quality checks", "Reseal and restock"],
    images: ["servicer-inspect", "kit-flatlay", "team-packing"],
    who: "Service partners", platform: "Expo (mobile)",
  },
  {
    dir: "travel-rescue-admin", edition: "travel-rescue", kind: "Satellite · Next.js",
    eyebrow: "Admin and brand console", title: "One console for the network",
    line: "Reservations and money, partners and stock, brands and catalogue, payments, markets, roles — every page checked against the signed-in person's permissions.",
    chips: ["Next.js", "Role-gated pages", "Brand portal"],
    images: ["team-packing", "kit-luxury-cut", "partner-hotel"], cutout: true,
    who: "Operators and brand partners", platform: "Next.js (web)",
  },
  {
    dir: "travel-rescue-internal-ops", edition: "travel-rescue", kind: "Satellite · Vite",
    eyebrow: "Internal operations console", title: "The platform team's cockpit",
    line: "Tenant health, settlements, releases and incidents across every white-label operator.",
    chips: ["Vite + React", "Tenant health", "Settlements"],
    images: ["city-bluehour", "team-packing", "seal-macro"],
    who: "Platform staff", platform: "Vite (web)",
  },
  {
    dir: "travel-rescue-operator-toolkit", edition: "travel-rescue", kind: "Satellite · Vite",
    eyebrow: "Operator toolkit", title: "Plan a market before you open it",
    line: "Revenue planner, data tools, an operator handbook and a theme builder for a new white-label operator.",
    chips: ["Vite + React", "Revenue planner", "Theme builder"],
    images: ["hero-lisbon", "kit-premium-cut", "partner-cafe"], cutout: true,
    who: "New operators", platform: "Vite (web)",
  },
  {
    dir: "travel-rescue-website", edition: "travel-rescue", kind: "Vite · two editions",
    eyebrow: "Marketing website · two editions", title: "One storefront, two brands",
    line: "A commerce-theme website: kits, how it works, partners, cities, story, FAQ and legal — built once, branded twice.",
    chips: ["Vite + React + Tailwind", "Opens from disk", "Phone-ready"],
    images: ["social-barcelona", "kit-luxury-cut", "social-hotel"], cutout: true,
    who: "Visitors", platform: "Vite (web)",
  },
  {
    dir: "travel-rescue-ecosystem", edition: "travel-rescue", kind: "Bundle",
    eyebrow: "Ecosystem bundle", title: "Every app, every screen",
    line: "The source of every repo, a screenshot tour of each surface, and the documents that tie the product together.",
    chips: ["8 apps", "Screenshot tour", "Docs map"],
    images: ["hero-lisbon", "kit-flatlay", "courier-hotel"],
    who: "Reviewers", platform: "Source bundle",
  },
  {
    dir: "travel-rescue-public-demo", edition: "travel-rescue", kind: "Public demo",
    eyebrow: "Public demo", title: "Try it in your browser",
    line: "Runs on sample data with no account, no keys and no setup. The real backend is not included.",
    chips: ["Public", "No setup", "Sample data"],
    images: ["social-train", "kit-essentials-cut", "airport-carousel"], cutout: true,
    who: "Anyone", platform: "Static web", public: true,
  },
  {
    dir: "rebound-ecosystem-bundle", edition: "rebound", kind: "Branded edition",
    eyebrow: "The Rebound edition", title: "Lost your bag? Rebound got you.",
    line: "All eight apps in the Rebound brand — the same platform, a different name, colours and voice, set by configuration.",
    chips: ["Branded edition", "8 apps", "Brand pack"],
    images: ["social-paris", "kit-comfort-cut", "traveller-airport"], cutout: true,
    who: "Reviewers", platform: "Source bundle",
  },
];

module.exports = { ROOT, GH, EDITIONS, FACTS, REPOS };

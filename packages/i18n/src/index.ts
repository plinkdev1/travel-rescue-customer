import { en, type Catalogue } from "./en";

export { en };
export type { Catalogue };

export const defaultLocale = "en";

/** ~15–20 locales ship layered on EN; PT is prioritised for the demo (PRD §5/§7.3). */
export const supportedLocales = [
  "en",
  "pt-PT",
  "pt-BR",
  "es",
  "fr",
  "it",
  "de",
  "nl",
  "ja",
] as const;

export type Locale = (typeof supportedLocales)[number];

export const catalogues: Partial<Record<Locale, Catalogue>> = {
  en,
};

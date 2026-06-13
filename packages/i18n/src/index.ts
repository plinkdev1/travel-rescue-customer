/**
 * @rebound/i18n — EN-canonical UI strings in 16 locales + a tiny runtime.
 * Apps call `t(locale, key, vars)`; `locales` drives the language switcher;
 * `isRtl` flips layout for Arabic. The active locale comes from the user's
 * preference (falling back to the tenant's `defaultLocale`).
 */
import { catalogues, type Catalogue } from "./catalogues";

export { catalogues };
export type { Catalogue };
export type Locale = keyof typeof catalogues;

export const defaultLocale: Locale = "en";

export const locales: { code: Locale; name: string; english: string; rtl: boolean }[] = [
  { code: "en", name: "English", english: "English", rtl: false },
  { code: "es", name: "Español", english: "Spanish", rtl: false },
  { code: "pt-PT", name: "Português", english: "Portuguese (PT)", rtl: false },
  { code: "pt-BR", name: "Português (BR)", english: "Portuguese (BR)", rtl: false },
  { code: "fr", name: "Français", english: "French", rtl: false },
  { code: "de", name: "Deutsch", english: "German", rtl: false },
  { code: "it", name: "Italiano", english: "Italian", rtl: false },
  { code: "nl", name: "Nederlands", english: "Dutch", rtl: false },
  { code: "sv", name: "Svenska", english: "Swedish", rtl: false },
  { code: "pl", name: "Polski", english: "Polish", rtl: false },
  { code: "tr", name: "Türkçe", english: "Turkish", rtl: false },
  { code: "ru", name: "Русский", english: "Russian", rtl: false },
  { code: "ar", name: "العربية", english: "Arabic", rtl: true },
  { code: "ja", name: "日本語", english: "Japanese", rtl: false },
  { code: "ko", name: "한국어", english: "Korean", rtl: false },
  { code: "zh", name: "中文", english: "Chinese", rtl: false },
];

export const supportedLocales = locales.map((l) => l.code);

export function isRtl(locale: string): boolean {
  return locales.find((l) => l.code === locale)?.rtl ?? false;
}

export function getCatalogue(locale: string): Catalogue {
  return (catalogues as Record<string, Catalogue>)[locale] ?? catalogues.en;
}

export function t(locale: string, key: keyof Catalogue, vars?: Record<string, string | number>): string {
  const cat = getCatalogue(locale);
  let s = cat[key] ?? catalogues.en[key] ?? String(key);
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
  return s;
}

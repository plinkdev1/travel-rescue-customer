/** Tiny i18n hook: reads the active locale from the store and returns a bound
 *  `t()`. The whole app re-renders when the locale changes (Zustand). */
import { t as translate, isRtl, type Catalogue } from "@rebound/i18n";
import { useAppStore } from "../store/appStore";

export function useT() {
  const locale = useAppStore((s) => s.locale);
  return {
    t: (key: keyof Catalogue, vars?: Record<string, string | number>) => translate(locale, key, vars),
    locale,
    rtl: isRtl(locale),
  };
}

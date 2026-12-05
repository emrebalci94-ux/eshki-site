import { createContext, useContext, useMemo, type ReactNode } from "react";

import { ar } from "./dict-ar";
import { en } from "./dict-en";
import { fr } from "./dict-fr";
import { it } from "./dict-it";
import { tr, type Dict } from "./dict-tr";
import { LOCALE_META, type Locale } from "./locales";

export * from "./locales";
export type { Dict };

export const DICTS: Record<Locale, Dict> = { tr, en, ar, it, fr };

export interface Format {
  tl: (value: number) => string;
  kg: (value: number) => string;
  int: (value: number) => string;
  grams: (grams: number) => string;
  date: (ymd: string) => string;
  /** Percent as written in the language: %1 in Turkish, 1% in English, 1 % in French. */
  pct: (rate: number) => string;
}

export function makeFormat(locale: Locale): Format {
  const intl = LOCALE_META[locale].intl;
  const money = new Intl.NumberFormat(intl, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const kg = new Intl.NumberFormat(intl, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const int = new Intl.NumberFormat(intl);
  const gram = DICTS[locale].common.gram;
  return {
    tl: (v) => `${money.format(v)} TL`,
    kg: (v) => kg.format(v),
    int: (v) => int.format(v),
    grams: (g) => `${int.format(g)} ${gram}`,
    pct: (r) => (locale === "tr" ? `%${r}` : locale === "fr" ? `${r} %` : `${r}%`),
    date: (ymd) => {
      const d = new Date(`${ymd.slice(0, 10)}T12:00:00`);
      return Number.isNaN(d.getTime()) ? ymd : d.toLocaleDateString(intl, { dateStyle: "long" });
    },
  };
}

const FORMATS: Record<Locale, Format> = {
  tr: makeFormat("tr"),
  en: makeFormat("en"),
  ar: makeFormat("ar"),
  it: makeFormat("it"),
  fr: makeFormat("fr"),
};

export interface I18n {
  locale: Locale;
  t: Dict;
  f: Format;
}

const I18nContext = createContext<I18n>({ locale: "tr", t: tr, f: FORMATS.tr });

export function i18nFor(locale: Locale): I18n {
  return { locale, t: DICTS[locale], f: FORMATS[locale] };
}

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo(() => i18nFor(locale), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}

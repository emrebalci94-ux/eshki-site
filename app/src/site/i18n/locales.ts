// Site languages. Turkish lives at the root ("/"), the others under "/en/", "/ar/", "/it/", "/fr/".

export const LOCALES = ["tr", "en", "ar", "it", "fr"] as const;
export type Locale = (typeof LOCALES)[number];
export const FOREIGN_LOCALES = ["en", "ar", "it", "fr"] as const satisfies readonly Locale[];

export interface LocaleMeta {
  /** Name of the language in that language (shown in the switcher). */
  native: string;
  /** Short code shown in the compact switcher. */
  short: string;
  dir: "ltr" | "rtl";
  /** Intl locale used for numbers and dates. Arabic keeps Latin digits so prices and phone numbers match. */
  intl: string;
  og: string;
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  tr: { native: "Türkçe", short: "TR", dir: "ltr", intl: "tr-TR", og: "tr_TR" },
  en: { native: "English", short: "EN", dir: "ltr", intl: "en-GB", og: "en_GB" },
  ar: { native: "العربية", short: "AR", dir: "rtl", intl: "ar-u-nu-latn", og: "ar_AR" },
  it: { native: "Italiano", short: "IT", dir: "ltr", intl: "it-IT", og: "it_IT" },
  fr: { native: "Français", short: "FR", dir: "ltr", intl: "fr-FR", og: "fr_FR" },
};

export const SITE_URL = "https://eshki.com.tr";
export const LANG_STORAGE_KEY = "eshki-dil";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Locale of a pathname: "/en/kvkk/" → "en", "/kvkk/" → "tr". */
export function localeFromPath(pathname: string): Locale {
  const first = pathname.split("/")[1] ?? "";
  return isLocale(first) && first !== "tr" ? first : "tr";
}

/** Path of a page in a locale. page is "" for home or a legal slug. */
export function localePath(locale: Locale, page = ""): string {
  const prefix = locale === "tr" ? "" : `/${locale}`;
  return page ? `${prefix}/${page}/` : `${prefix}/`;
}

/** hreflang alternates for a page, absolute URLs. */
export function alternateLinks(page = ""): { rel: string; hrefLang: string; href: string }[] {
  return [
    ...LOCALES.map((l) => ({ rel: "alternate", hrefLang: l, href: SITE_URL + localePath(l, page) })),
    { rel: "alternate", hrefLang: "x-default", href: SITE_URL + localePath("tr", page) },
  ];
}

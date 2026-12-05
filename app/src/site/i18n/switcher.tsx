import { useEffect, useRef, useState } from "react";

import { DICTS, LANG_STORAGE_KEY, LOCALES, LOCALE_META, isLocale, localePath, useI18n, type Locale } from "./index";

function remember(locale: Locale) {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, locale);
  } catch {
    // ignore
  }
}

/** Compact language menu. page: "" for home or a legal slug. */
export function LangSwitch({ page = "", variant = "menu" }: { page?: string; variant?: "menu" | "row" }) {
  const { locale, t } = useI18n();
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (variant !== "menu") return undefined;
    const onDoc = (event: MouseEvent) => {
      const el = ref.current;
      if (el?.open && !el.contains(event.target as Node)) el.open = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && ref.current) ref.current.open = false;
    };
    document.addEventListener("click", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [variant]);

  const links = LOCALES.map((l) => (
    <a
      aria-current={l === locale ? "true" : undefined}
      className="es-lang__item"
      href={localePath(l, page)}
      hrefLang={l}
      key={l}
      lang={l}
      onClick={() => remember(l)}
    >
      {LOCALE_META[l].native}
    </a>
  ));

  if (variant === "row") {
    return (
      <nav aria-label={t.lang.label} className="es-lang-row">
        {links}
      </nav>
    );
  }
  return (
    <details className="es-lang" ref={ref}>
      <summary aria-label={`${t.lang.label}: ${LOCALE_META[locale].native}`} className="es-lang__btn">
        {LOCALE_META[locale].short}
      </summary>
      <div className="es-lang__menu">{links}</div>
    </details>
  );
}

const DISMISS_KEY = "eshki-dil-oneri-kapali";

/** Offers the visitor's own language once, never redirects. */
export function LangSuggest({ page = "" }: { page?: string }) {
  const { locale } = useI18n();
  const [target, setTarget] = useState<Locale | null>(null);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(LANG_STORAGE_KEY) || window.sessionStorage.getItem(DISMISS_KEY)) return;
    } catch {
      return;
    }
    const wanted = (navigator.languages?.length ? navigator.languages : [navigator.language])
      .map((l) => l.slice(0, 2).toLowerCase())
      .find((l) => isLocale(l));
    if (wanted && wanted !== locale && isLocale(wanted)) setTarget(wanted);
  }, [locale]);

  if (!target) return null;
  const d = DICTS[target];
  const dismiss = () => {
    setTarget(null);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  };
  return (
    <div className="es-lang-suggest" dir={LOCALE_META[target].dir} lang={target}>
      <span>{d.lang.suggest}</span>
      <a href={localePath(target, page)} onClick={() => remember(target)}>
        {d.lang.suggestCta}
      </a>
      <button aria-label={d.lang.dismiss} onClick={dismiss} type="button">
        ×
      </button>
    </div>
  );
}

/** Remembers the language of the page the visitor is reading. */
export function useRememberLocale() {
  const { locale } = useI18n();
  useEffect(() => {
    try {
      if (window.localStorage.getItem(LANG_STORAGE_KEY)) window.localStorage.setItem(LANG_STORAGE_KEY, locale);
    } catch {
      // ignore
    }
  }, [locale]);
}

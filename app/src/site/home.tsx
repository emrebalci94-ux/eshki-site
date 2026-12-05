import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { ScrollScrub, type ScrollScrubScene } from "@/components/scroll-scrub/scroll-scrub";
import { scrollScrubScenes, scrollScrubTheme } from "@/scroll-scrub-scenes";
import { CONTACT } from "./brand";
import legalInfo from "./legal.json";
import { CartDrawer, CartProvider, useCart, useLiveCatalog } from "./cart";
import { ALL_VARIANTS, AVG_NAR_G, LINES, narCount, narKg, type ProductLine } from "./catalog";
import { Kurumsal } from "./kurumsal";
import { publicSettings } from "@/lib/api/orders.functions";
import { DICTS, I18nProvider, LOCALES, localePath, useI18n, type Locale } from "./i18n";
import { LangSuggest, LangSwitch } from "./i18n/switcher";

// One scene array per language, built once so the scrub controller keeps a stable identity.
const SCENES: Record<Locale, ScrollScrubScene[]> = Object.fromEntries(
  LOCALES.map((locale) => {
    const d = DICTS[locale];
    const action = (
      <a className="es-cta-line" href="#koleksiyon">
        {d.common.seeCollection}
      </a>
    );
    return [
      locale,
      scrollScrubScenes.map((scene, index) => {
        const text = d.scenes[index];
        const tags = text?.tags.length ? text.tags : undefined;
        return {
          ...scene,
          label: text?.label ?? scene.label,
          title: text?.title ?? scene.title,
          body: text?.body ?? scene.body,
          tags,
          actions: index === 0 || index === scrollScrubScenes.length - 1 ? action : undefined,
        };
      }),
    ];
  }),
) as Record<Locale, ScrollScrubScene[]>;

function useNav() {
  const { t } = useI18n();
  return [
    { href: "#koleksiyon", label: t.nav.koleksiyon },
    { href: "#atolye", label: t.nav.atolye },
    { href: "#sofra", label: t.nav.sofra },
    { href: "#hikaye", label: t.nav.hikaye },
    { href: "#kurumsal", label: t.nav.kurumsal },
  ];
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Panelden yönetilen duyuru şeridi (ör. yılbaşı son sipariş tarihi). */
function Duyuru() {
  const { locale, t } = useI18n();
  const [banner, setBanner] = useState<{ text: string; until: string } | null>(null);
  useEffect(() => {
    // Panelden yazılan duyuru Türkçedir; yabancı dil sayfalarında gösterilmez.
    if (locale !== "tr") return;
    try {
      if (window.sessionStorage.getItem("eshki-duyuru-kapali")) return;
    } catch {
      // ignore
    }
    publicSettings()
      .then((s) => setBanner(s.banner ?? null))
      .catch(() => undefined);
  }, [locale]);
  if (!banner) return null;
  return (
    <div className="es-duyuru">
      <a className="es-duyuru__text" href="#kurumsal">
        {banner.text}
      </a>
      <button
        aria-label={t.banner.close}
        className="es-duyuru__close"
        onClick={() => {
          setBanner(null);
          try {
            window.sessionStorage.setItem("eshki-duyuru-kapali", "1");
          } catch {
            // ignore
          }
        }}
        type="button"
      >
        ×
      </button>
    </div>
  );
}

function SiteHeader() {
  const cart = useCart();
  const { t, locale } = useI18n();
  const nav = useNav();
  const [solid, setSolid] = useState(false);
  const [menu, setMenu] = useState(false);
  const [bumping, setBumping] = useState(false);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (cart.bump === 0) return undefined;
    setBumping(true);
    const id = window.setTimeout(() => setBumping(false), 600);
    return () => window.clearTimeout(id);
  }, [cart.bump]);

  useEffect(() => {
    if (!menu) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  return (
    <>
      <header className="es-header" data-solid={solid || menu ? "true" : "false"}>
        <Duyuru />
        {t.shipNotice ? <p className="es-shipnote">{t.shipNotice}</p> : null}
        <div className="es-wrap es-header__bar">
          <div className="es-header__left">
            <nav aria-label={t.nav.mainAria} className="es-header__nav">
              {nav.map((item) => (
                <a className="es-header__link" href={item.href} key={item.href}>
                  {item.label}
                </a>
              ))}
            </nav>
            <button
              aria-controls="es-menu"
              aria-expanded={menu}
              className="es-menu-btn"
              onClick={() => setMenu((v) => !v)}
              type="button"
            >
              {menu ? t.nav.close : t.nav.menu}
            </button>
          </div>
          <a aria-label={t.nav.homeAria} className="es-wordmark" href="#top">
            Eshki
          </a>
          <div className="es-header__right">
            <a className="es-header__phone" dir="ltr" href={CONTACT.phoneHref}>
              {CONTACT.phoneDisplay}
            </a>
            <LangSwitch key={locale} />
            <button
              aria-label={t.nav.cartAria(cart.count)}
              className="es-bag"
              data-bump={bumping ? "true" : "false"}
              onClick={() => cart.setOpen(true)}
              type="button"
            >
              <span className="es-bag__label">{t.nav.cart}</span>
              <span className="es-bag__count">{cart.count}</span>
            </button>
          </div>
        </div>
      </header>
      <div className="es-menu" data-open={menu ? "true" : "false"} id="es-menu" inert={!menu}>
        <nav aria-label={t.nav.mobileAria} className="es-wrap es-menu__nav">
          {nav.map((item) => (
            <a href={item.href} key={item.href} onClick={() => setMenu(false)}>
              {item.label}
            </a>
          ))}
          <a href="#siparis" onClick={() => setMenu(false)}>
            {t.nav.siparis}
          </a>
        </nav>
        <div className="es-wrap">
          <LangSwitch variant="row" />
        </div>
        <p className="es-wrap es-menu__contact">
          <a dir="ltr" href={CONTACT.phoneHref}>{CONTACT.phoneDisplay}</a>
          <span>{CONTACT.email}</span>
        </p>
      </div>
    </>
  );
}

function useCountUp(target: number): number {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const start = current.current;
    if (start === target) return undefined;
    if (prefersReducedMotion()) {
      current.current = target;
      setValue(target);
      return undefined;
    }
    let raf = 0;
    const t0 = performance.now();
    const duration = 900;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - (1 - p) ** 3;
      const next = start + (target - start) * eased;
      current.current = next;
      setValue(next);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return value;
}

function Olcu() {
  const { t, f } = useI18n();
  const sizes = useMemo(() => [...ALL_VARIANTS].sort((a, b) => a.grams - b.grams), []);
  const [sku, setSku] = useState("NAR-760");
  const selected = sizes.find((v) => v.sku === sku) ?? sizes[0];
  const kg = narKg(selected.grams);
  const shown = useCountUp(kg);
  const count = narCount(selected.grams);

  return (
    <section aria-labelledby="olcu-baslik" className="es-olcu" id="olcu">
      <div aria-hidden="true" className="es-olcu__plate">
        <picture>
          <source media="(max-width: 760px)" srcSet="/assets/img/taneler-960.webp" />
          <img alt="" decoding="async" loading="lazy" src="/assets/img/taneler-1920.webp" />
        </picture>
      </div>
      <div className="es-wrap es-olcu__inner">
        <div className="es-olcu__text">
          <h2 className="es-h2" id="olcu-baslik">
            {t.olcu.titleBefore}
            <em>{t.olcu.titleEm}</em>
            {t.olcu.titleAfter}
          </h2>
          <p className="es-lede">{t.olcu.lede}</p>
          <div aria-label={t.olcu.sizesAria} className="es-sizes" role="radiogroup">
            {sizes.map((v) => (
              <button
                aria-checked={v.sku === sku}
                className="es-size"
                key={v.sku}
                onClick={() => setSku(v.sku)}
                role="radio"
                type="button"
              >
                <span>{f.grams(v.grams)}</span>
                <small>{t.products[v.line].name}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="es-olcu__result">
          <p aria-hidden="true" className="es-olcu__figure">
            <span className="es-olcu__num">{f.kg(shown)}</span>
            <span className="es-olcu__unit">{t.olcu.unit}</span>
          </p>
          <p aria-live="polite" className="es-olcu__note">
            {t.olcu.note(f.grams(selected.grams), t.products[selected.line].name, f.kg(kg), count, AVG_NAR_G)}
          </p>
          <div aria-hidden="true" className="es-narlar">
            {Array.from({ length: count }, (_, i) => (
              <i key={i} style={{ animationDelay: `${Math.min(i * 14, 700)}ms` }} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function useVariant(line: ProductLine, initialIndex: number) {
  const [sku, setSku] = useState(line.variants[initialIndex].sku);
  const variant = line.variants.find((v) => v.sku === sku) ?? line.variants[0];
  return [variant, setSku] as const;
}

function Price({ value }: { value: number }) {
  const { t, f } = useI18n();
  return (
    <p className="es-price">
      {f.tl(value)} <small>{t.common.vatIncluded}</small>
    </p>
  );
}

function AddButton({ sku, soldOut }: { sku: string; soldOut?: boolean }) {
  const cart = useCart();
  const { t } = useI18n();
  if (soldOut) {
    return (
      <button className="es-add" disabled type="button">
        <span>{t.common.soldOut}</span>
      </button>
    );
  }
  return (
    <button className="es-add" onClick={() => cart.add(sku)} type="button">
      <span>{t.common.addToCart}</span>
      <span aria-hidden="true" className="es-add__plus">
        +
      </span>
    </button>
  );
}

function NarSise() {
  useLiveCatalog();
  const { t, f } = useI18n();
  const line = LINES[0];
  const [variant, setSku] = useVariant(line, 1);
  const largest = Math.max(...line.variants.map((v) => v.grams));
  const scale = 0.62 + 0.38 * Math.cbrt(variant.grams / largest);
  const stageStyle = { "--es-scale": scale.toFixed(3) } as CSSProperties;

  return (
    <article aria-labelledby="nar-sise-baslik" className="es-urun es-urun--split" id="nar-sise">
      <div className="es-stage es-filet" style={stageStyle}>
        <img
          alt={t.products.nar.alt}
          className="es-stage__img"
          decoding="async"
          loading="lazy"
          sizes="(min-width: 960px) 55vw, 100vw"
          src="/assets/shop/nar-sise-1400.webp"
          srcSet="/assets/shop/nar-sise-800.webp 800w, /assets/shop/nar-sise-1400.webp 1400w"
        />
        <span aria-hidden="true" className="es-stage__gram">
          {f.grams(variant.grams)}
        </span>
      </div>
      <div className="es-urun__info">
        <h3 className="es-h3" id="nar-sise-baslik">
          {t.products.nar.name}
        </h3>
        <p className="es-lede">{t.products.nar.description}</p>
        <div aria-label={t.products.sizeAria} className="es-tabs" role="radiogroup">
          {line.variants.map((v) => (
            <button
              aria-checked={v.sku === variant.sku}
              className="es-tab"
              key={v.sku}
              onClick={() => setSku(v.sku)}
              role="radio"
              type="button"
            >
              {f.grams(v.grams)}
              {v.soldOut ? <small>{t.common.soldOut}</small> : v.note ? <small>{t.products.nar.newSize}</small> : null}
            </button>
          ))}
        </div>
        <dl className="es-meta">
          <dt>{t.products.equivalent}</dt>
          <dd>{t.products.equivalentValue(f.kg(narKg(variant.grams)))}</dd>
          <dt>{t.products.ingredients}</dt>
          <dd>{t.products.ingredientsValue}</dd>
          <dt>{t.products.shelfLife}</dt>
          <dd>{t.products.nar.shelfLife}</dd>
          <dt>{t.products.storage}</dt>
          <dd>{t.products.storageValue}</dd>
        </dl>
        <Price value={variant.price} />
        <AddButton sku={variant.sku} soldOut={variant.soldOut} />
      </div>
    </article>
  );
}

const KLASIK_SPOTS: Record<string, number> = { "KLS-330": 33, "KLS-685": 49, "KLS-1300": 68 };

function KlasikSise() {
  useLiveCatalog();
  const { t, f } = useI18n();
  const line = LINES[1];
  const [variant, setSku] = useVariant(line, 1);
  const stageStyle = { "--es-x": `${KLASIK_SPOTS[variant.sku] ?? 50}%` } as CSSProperties;

  return (
    <article aria-labelledby="klasik-baslik" className="es-urun es-urun--sahne" id="klasik-sise">
      <div className="es-sahne es-filet" style={stageStyle}>
        <picture>
          <source media="(max-width: 760px)" srcSet="/assets/shop/klasik-sahne-960.webp" />
          <img
            alt={t.products.klasik.alt}
            decoding="async"
            loading="lazy"
            src="/assets/shop/klasik-sahne-1920.webp"
          />
        </picture>
        <div aria-hidden="true" className="es-sahne__glow" />
        <div aria-label={t.products.sizeAria} className="es-sahne__spots" role="radiogroup">
          {line.variants.map((v) => (
            <button
              aria-checked={v.sku === variant.sku}
              className="es-sahne__spot"
              key={v.sku}
              onClick={() => setSku(v.sku)}
              role="radio"
              style={{ left: `${KLASIK_SPOTS[v.sku] ?? 50}%` }}
              type="button"
            >
              <span>{f.grams(v.grams)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="es-urun__row">
        <div className="es-urun__intro">
          <h3 className="es-h3" id="klasik-baslik">
            {t.products.klasik.name}
          </h3>
          <p className="es-lede">{t.products.klasik.description}</p>
        </div>
        <div className="es-urun__buy">
          <dl className="es-meta">
            <dt>{t.products.size}</dt>
            <dd>{f.grams(variant.grams)}</dd>
            <dt>{t.products.equivalent}</dt>
            <dd>{t.products.equivalentValue(f.kg(narKg(variant.grams)))}</dd>
            <dt>{t.products.storage}</dt>
            <dd>{t.products.storageValue}</dd>
          </dl>
          <Price value={variant.price} />
          <AddButton sku={variant.sku} soldOut={variant.soldOut} />
        </div>
      </div>
    </article>
  );
}

function Koleksiyon() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="koleksiyon-baslik" className="es-koleksiyon" id="koleksiyon">
      <div className="es-wrap">
        <div className="es-koleksiyon__head">
          <h2 className="es-h2" id="koleksiyon-baslik">
            {t.koleksiyon.title}
          </h2>
          <p className="es-lede">{t.koleksiyon.lede}</p>
        </div>
        <NarSise />
        <KlasikSise />
      </div>
    </section>
  );
}

/** Which workshop image goes with each step. */
const ADIM_GORSEL = [0, 0, 0, 1, 1, 2, 3];
const ATOLYE_GORSELLER = [
  "/assets/img/bahce-1400.webp",
  "/assets/world/ch2-poster.jpg",
  "/assets/world/ch3-poster.jpg",
  "/assets/img/atolye-1400.webp",
];

function Atolye() {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof IntersectionObserver === "undefined") return undefined;
    const items = list.querySelectorAll<HTMLElement>("[data-adim]");
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.adim));
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    items.forEach((item) => io.observe(item));
    return () => io.disconnect();
  }, []);

  const activeImg = ADIM_GORSEL[active] ?? 0;

  return (
    <section aria-labelledby="atolye-baslik" className="es-atolye" id="atolye">
      <div className="es-wrap es-atolye__grid">
        <div className="es-atolye__media es-filet">
          {ATOLYE_GORSELLER.map((src, i) => (
            <img
              alt={t.atolye.alts[i]}
              data-active={i === activeImg ? "true" : "false"}
              decoding="async"
              key={src}
              loading="lazy"
              src={src}
            />
          ))}
        </div>
        <div className="es-atolye__text">
          <h2 className="es-h2" id="atolye-baslik">
            {t.atolye.titleBefore}
            <em>{t.atolye.titleEm}</em>
          </h2>
          <p className="es-lede">{t.atolye.lede}</p>
          <ol className="es-adimlar" ref={listRef}>
            {t.atolye.steps.map((a, i) => (
              <li className="es-adim" data-active={i === active ? "true" : "false"} data-adim={i} key={i}>
                <span aria-hidden="true" className="es-adim__no">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="es-adim__t">{a.t}</h3>
                <p className="es-adim__d">{a.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function Sofra() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="sofra-baslik" className="es-sofra" id="sofra">
      <div className="es-sofra__grid">
        <div className="es-sofra__img">
          <img
            alt={t.sofra.alt}
            decoding="async"
            loading="lazy"
            src="/assets/img/sofra-1400.webp"
          />
        </div>
        <div className="es-sofra__body">
          <h2 className="es-h2" id="sofra-baslik">
            {t.sofra.title}
          </h2>
          <p className="es-lede">{t.sofra.lede}</p>
          <ul className="es-eslesme">
            {t.sofra.pairs.map((e, i) => (
              <li key={i}>
                <h3>{e.t}</h3>
                <p>{e.d}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Hediye() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="hediye-baslik" className="es-hediye" id="hediye">
      <picture>
        <source media="(max-width: 760px)" srcSet="/assets/img/kutu-960.webp" />
        <img
          alt={t.hediye.alt}
          decoding="async"
          loading="lazy"
          sizes="100vw"
          src="/assets/img/kutu-1920.webp"
          srcSet="/assets/img/kutu-1920.webp 1920w, /assets/img/kutu-2560.webp 2560w"
        />
      </picture>
      <div className="es-wrap es-hediye__wrap">
        <div className="es-hediye__copy">
          <h2 className="es-h2" id="hediye-baslik">
            {t.hediye.title}
          </h2>
          <p className="es-lede">{t.hediye.lede}</p>
          <a className="es-cta-serif" href="#nar-sise">
            {t.hediye.cta} <span aria-hidden="true" className="es-arrow">→</span>
          </a>
        </div>
      </div>
    </section>
  );
}

function Hikaye() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="hikaye-baslik" className="es-hikaye" id="hikaye">
      <div className="es-wrap es-hikaye__grid">
        <div className="es-hikaye__text">
          <h2 className="es-h2" id="hikaye-baslik">
            {t.hikaye.titleBefore}
            <em>{t.hikaye.titleEm}</em>
            {t.hikaye.titleAfter}
          </h2>
          <p className="es-hikaye__statement">{t.hikaye.statement}</p>
          <p className="es-lede">{t.hikaye.lede(CONTACT.company)}</p>
          <p className="es-imza">{t.hikaye.signature}</p>
          <dl className="es-gercekler">
            {t.hikaye.facts.map((fact) => (
              <div key={fact.icon}>
                <i aria-hidden="true" className={`es-ikon es-ikon--${fact.icon}`} />
                <dt>{fact.t}</dt>
                <dd>{fact.d}</dd>
              </div>
            ))}
          </dl>
        </div>
        <figure className="es-hikaye__img es-filet">
          <img alt={t.hikaye.alt} decoding="async" loading="lazy" src="/assets/img/boyun-1200.webp" />
        </figure>
      </div>
    </section>
  );
}

function CopyPhone() {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="es-copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(CONTACT.phoneDisplay);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        } catch {
          setCopied(false);
        }
      }}
      type="button"
    >
      {copied ? t.siparis.copied : t.siparis.copy}
    </button>
  );
}

function Siparis() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="siparis-baslik" className="es-siparis" id="siparis">
      <div className="es-wrap es-siparis__grid">
        <div>
          <h2 className="es-h2" id="siparis-baslik">
            {t.siparis.title}
          </h2>
          {t.shipNotice ? <p className="es-siparis__note">{t.shipNotice}</p> : null}
          <ul className="es-kurallar">
            {t.siparis.rules.map((k) => (
              <li key={k.icon}>
                <i aria-hidden="true" className={`es-ikon es-ikon--${k.icon}`} />
                <div>
                  <h3>{k.t}</h3>
                  <p>{k.d}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="es-iletisim">
          <p className="es-iletisim__lead">{t.siparis.phoneLead}</p>
          <p className="es-iletisim__phone">
            <a dir="ltr" href={CONTACT.phoneHref}>
              {CONTACT.phoneDisplay}
            </a>
            <CopyPhone />
          </p>
          <dl className="es-meta">
            <dt>{t.siparis.email}</dt>
            <dd>{CONTACT.email}</dd>
            <dt>{t.siparis.address}</dt>
            <dd>
              {CONTACT.company}, {CONTACT.address}
            </dd>
          </dl>
          <a className="es-ext" href={CONTACT.trendyol} rel="noopener" target="_blank">
            {t.siparis.trendyol} <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </section>
  );
}

const SELLER_INFO = legalInfo.seller as Record<string, string>;

function SiteFooter() {
  const { t } = useI18n();
  const nav = useNav();
  return (
    <footer className="es-footer">
      <div className="es-wrap es-footer__grid">
        <div>
          <p className="es-wordmark es-wordmark--footer">Eshki</p>
          <p className="es-footer__line">{t.footer.tagline}</p>
        </div>
        <nav aria-label={t.nav.footerAria} className="es-footer__nav">
          {nav.map((item) => (
            <a href={item.href} key={item.href}>
              {item.label}
            </a>
          ))}
          <a href="#siparis">{t.nav.siparis}</a>
          {(Object.keys(t.legalLinks) as (keyof typeof t.legalLinks)[]).map((slug) => (
            <a href={localePath("tr", slug)} hrefLang="tr" key={slug}>
              {t.legalLinks[slug]}
            </a>
          ))}
        </nav>
        <nav aria-label={t.nav.socialAria} className="es-footer__nav">
          <a href={CONTACT.instagram} rel="noopener" target="_blank">
            Instagram
          </a>
          <a href={CONTACT.facebook} rel="noopener" target="_blank">
            Facebook
          </a>
          <a href={CONTACT.x} rel="noopener" target="_blank">
            X
          </a>
        </nav>
      </div>
      <div className="es-wrap es-footer__legal">
        <address className="es-footer__kunye">
          <strong>{SELLER_INFO.unvan}</strong>
          <span>{SELLER_INFO.adres}</span>
          <span>
            {SELLER_INFO.vergi} · MERSİS {SELLER_INFO.mersis} · {SELLER_INFO.sicil}
          </span>
          <span>
            <a dir="ltr" href={`tel:${SELLER_INFO.telefon.replace(/\s/g, "")}`}>
              {SELLER_INFO.telefon}
            </a>{" "}
            ·{" "}
            <a href={`mailto:${SELLER_INFO.eposta}`}>{SELLER_INFO.eposta}</a>
          </span>
          {SELLER_INFO.etbis ? (
            <span>
              {t.footer.etbis}: {SELLER_INFO.etbis}
            </span>
          ) : null}
        </address>
        <p>{t.footer.rights(new Date().getFullYear(), CONTACT.company)}</p>
      </div>
    </footer>
  );
}

function structuredData(locale: Locale): string {
  const d = DICTS[locale];
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "Eshki",
        legalName: CONTACT.company,
        email: CONTACT.email,
        telephone: "+90 344 606 06 46",
        address: {
          "@type": "PostalAddress",
          streetAddress: CONTACT.streetAddress,
          addressLocality: CONTACT.district,
          addressRegion: "Kahramanmaraş",
          addressCountry: "TR",
        },
        sameAs: [CONTACT.instagram, CONTACT.facebook, CONTACT.x],
      },
      ...ALL_VARIANTS.map((v) => ({
        "@type": "Product",
        name: `Eshki ${d.meta.productName}, ${d.products[v.line].name} ${v.grams} g`,
        sku: v.sku,
        brand: { "@type": "Brand", name: "Eshki" },
        description: d.meta.productDescription,
        offers: { "@type": "Offer", price: v.price.toFixed(2), priceCurrency: "TRY", availability: "https://schema.org/InStock" },
      })),
    ],
  });
}

export function EshkiHome({ locale = "tr" }: { locale?: Locale }) {
  return (
    <I18nProvider locale={locale}>
      <HomeInner locale={locale} />
    </I18nProvider>
  );
}

function HomeInner({ locale }: { locale: Locale }) {
  return (
    <CartProvider>
      <div className="es-home" id="top">
        <SiteHeader />
        <main>
          <ScrollScrub className="es-film" key={locale} scenes={SCENES[locale]} theme={scrollScrubTheme} />
          <Olcu />
          <Koleksiyon />
          <Atolye />
          <Sofra />
          <Hediye />
          <Kurumsal />
          <Hikaye />
          <Siparis />
        </main>
        <SiteFooter />
        <CartDrawer />
        <LangSuggest />
      </div>
      <script dangerouslySetInnerHTML={{ __html: structuredData(locale) }} type="application/ld+json" />
    </CartProvider>
  );
}

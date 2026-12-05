import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { ScrollScrub, type ScrollScrubScene } from "@/components/scroll-scrub/scroll-scrub";
import { scrollScrubScenes, scrollScrubTheme } from "@/scroll-scrub-scenes";
import { CONTACT } from "./brand";
import legalInfo from "./legal.json";
import { CartDrawer, CartProvider, useCart, useLiveCatalog } from "./cart";
import {
  ALL_VARIANTS,
  AVG_NAR_G,
  LINES,
  formatKg,
  formatTL,
  gramsLabel,
  narCount,
  narKg,
  STORAGE_NOTE,
  type ProductLine,
} from "./catalog";
import { Kurumsal } from "./kurumsal";
import { publicSettings } from "@/lib/api/orders.functions";

function CollectionLink() {
  return (
    <a className="es-cta-line" href="#koleksiyon">
      Koleksiyonu gör
    </a>
  );
}

const SCENES: ScrollScrubScene[] = scrollScrubScenes.map((scene, index) =>
  index === 0 || index === scrollScrubScenes.length - 1 ? { ...scene, actions: <CollectionLink /> } : scene,
);

const NAV = [
  { href: "#koleksiyon", label: "Koleksiyon" },
  { href: "#atolye", label: "Atölye" },
  { href: "#sofra", label: "Sofra" },
  { href: "#hikaye", label: "Hikâye" },
  { href: "#kurumsal", label: "Kurumsal" },
];

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Panelden yönetilen duyuru şeridi (ör. yılbaşı son sipariş tarihi). */
function Duyuru() {
  const [banner, setBanner] = useState<{ text: string; until: string } | null>(null);
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem("eshki-duyuru-kapali")) return;
    } catch {
      // ignore
    }
    publicSettings()
      .then((s) => setBanner(s.banner ?? null))
      .catch(() => undefined);
  }, []);
  if (!banner) return null;
  return (
    <div className="es-duyuru">
      <a className="es-duyuru__text" href="#kurumsal">
        {banner.text}
      </a>
      <button
        aria-label="Duyuruyu kapat"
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
        <div className="es-wrap es-header__bar">
          <div className="es-header__left">
            <nav aria-label="Ana menü" className="es-header__nav">
              {NAV.map((item) => (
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
              {menu ? "Kapat" : "Menü"}
            </button>
          </div>
          <a aria-label="Eshki, sayfanın başına dön" className="es-wordmark" href="#top">
            Eshki
          </a>
          <div className="es-header__right">
            <a className="es-header__phone" href={CONTACT.phoneHref}>
              {CONTACT.phoneDisplay}
            </a>
            <button
              aria-label={`Sepet, ${cart.count} ürün`}
              className="es-bag"
              data-bump={bumping ? "true" : "false"}
              onClick={() => cart.setOpen(true)}
              type="button"
            >
              <span className="es-bag__label">Sepet</span>
              <span className="es-bag__count">{cart.count}</span>
            </button>
          </div>
        </div>
      </header>
      <div className="es-menu" data-open={menu ? "true" : "false"} id="es-menu" inert={!menu}>
        <nav aria-label="Mobil menü" className="es-wrap es-menu__nav">
          {NAV.map((item) => (
            <a href={item.href} key={item.href} onClick={() => setMenu(false)}>
              {item.label}
            </a>
          ))}
          <a href="#siparis" onClick={() => setMenu(false)}>
            Sipariş ve teslimat
          </a>
        </nav>
        <p className="es-wrap es-menu__contact">
          <a href={CONTACT.phoneHref}>{CONTACT.phoneDisplay}</a>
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
            Bir kilo Eshki için <em>on dört</em> kilo nar.
          </h2>
          <p className="es-lede">
            Katkı yok, koruyucu yok, ilave şeker yok. Koyuluğu yalnızca nardan gelir. Bir şişe seçin, dalda kaç nar beklediğini görün.
          </p>
          <div aria-label="Şişe ve gramaj" className="es-sizes" role="radiogroup">
            {sizes.map((v) => (
              <button
                aria-checked={v.sku === sku}
                className="es-size"
                key={v.sku}
                onClick={() => setSku(v.sku)}
                role="radio"
                type="button"
              >
                <span>{gramsLabel(v.grams)}</span>
                <small>{v.lineName}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="es-olcu__result">
          <p aria-hidden="true" className="es-olcu__figure">
            <span className="es-olcu__num">{formatKg(shown)}</span>
            <span className="es-olcu__unit">kg nar</span>
          </p>
          <p aria-live="polite" className="es-olcu__note">
            {gramsLabel(selected.grams)} {selected.lineName} için yaklaşık {formatKg(kg)} kg, yani {count} nar. Hesap ortalama{" "}
            {AVG_NAR_G} g ağırlığında bir narla yapılmıştır.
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
  return (
    <p className="es-price">
      {formatTL(value)} <small>KDV dahil</small>
    </p>
  );
}

function AddButton({ sku, soldOut }: { sku: string; soldOut?: boolean }) {
  const cart = useCart();
  if (soldOut) {
    return (
      <button className="es-add" disabled type="button">
        <span>Tükendi</span>
      </button>
    );
  }
  return (
    <button className="es-add" onClick={() => cart.add(sku)} type="button">
      <span>Sepete ekle</span>
      <span aria-hidden="true" className="es-add__plus">
        +
      </span>
    </button>
  );
}

function NarSise() {
  useLiveCatalog();
  const line = LINES[0];
  const [variant, setSku] = useVariant(line, 1);
  const largest = Math.max(...line.variants.map((v) => v.grams));
  const scale = 0.62 + 0.38 * Math.cbrt(variant.grams / largest);
  const stageStyle = { "--es-scale": scale.toFixed(3) } as CSSProperties;

  return (
    <article aria-labelledby="nar-sise-baslik" className="es-urun es-urun--split" id="nar-sise">
      <div className="es-stage es-filet" style={stageStyle}>
        <img
          alt="Eshki Nar Şişe: nar biçimli el yapımı cam şişe, mantar tıpa ve altın rengi püskül"
          className="es-stage__img"
          decoding="async"
          loading="lazy"
          sizes="(min-width: 960px) 55vw, 100vw"
          src="/assets/shop/nar-sise-1400.webp"
          srcSet="/assets/shop/nar-sise-800.webp 800w, /assets/shop/nar-sise-1400.webp 1400w"
        />
        <span aria-hidden="true" className="es-stage__gram">
          {gramsLabel(variant.grams)}
        </span>
      </div>
      <div className="es-urun__info">
        <h3 className="es-h3" id="nar-sise-baslik">
          {line.name}
        </h3>
        <p className="es-lede">{line.description}</p>
        <div aria-label="Gramaj seçin" className="es-tabs" role="radiogroup">
          {line.variants.map((v) => (
            <button
              aria-checked={v.sku === variant.sku}
              className="es-tab"
              key={v.sku}
              onClick={() => setSku(v.sku)}
              role="radio"
              type="button"
            >
              {gramsLabel(v.grams)}
              {v.soldOut ? <small>Tükendi</small> : v.note ? <small>{v.note}</small> : null}
            </button>
          ))}
        </div>
        <dl className="es-meta">
          <dt>Karşılığı</dt>
          <dd>Yaklaşık {formatKg(narKg(variant.grams))} kg nar</dd>
          <dt>İçindekiler</dt>
          <dd>Nar</dd>
          <dt>Raf ömrü</dt>
          <dd>{line.shelfLife}</dd>
          <dt>Saklama</dt>
          <dd>{STORAGE_NOTE}</dd>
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
  const line = LINES[1];
  const [variant, setSku] = useVariant(line, 1);
  const stageStyle = { "--es-x": `${KLASIK_SPOTS[variant.sku] ?? 50}%` } as CSSProperties;

  return (
    <article aria-labelledby="klasik-baslik" className="es-urun es-urun--sahne" id="klasik-sise">
      <div className="es-sahne es-filet" style={stageStyle}>
        <picture>
          <source media="(max-width: 760px)" srcSet="/assets/shop/klasik-sahne-960.webp" />
          <img
            alt="Üç boy Eshki Klasik Şişe, altın rengi kapaklı cam şişelerde nar ekşisi"
            decoding="async"
            loading="lazy"
            src="/assets/shop/klasik-sahne-1920.webp"
          />
        </picture>
        <div aria-hidden="true" className="es-sahne__glow" />
        <div aria-label="Gramaj seçin" className="es-sahne__spots" role="radiogroup">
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
              <span>{gramsLabel(v.grams)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="es-urun__row">
        <div className="es-urun__intro">
          <h3 className="es-h3" id="klasik-baslik">
            {line.name}
          </h3>
          <p className="es-lede">{line.description}</p>
        </div>
        <div className="es-urun__buy">
          <dl className="es-meta">
            <dt>Gramaj</dt>
            <dd>{gramsLabel(variant.grams)}</dd>
            <dt>Karşılığı</dt>
            <dd>Yaklaşık {formatKg(narKg(variant.grams))} kg nar</dd>
            <dt>Saklama</dt>
            <dd>{STORAGE_NOTE}</dd>
          </dl>
          <Price value={variant.price} />
          <AddButton sku={variant.sku} soldOut={variant.soldOut} />
        </div>
      </div>
    </article>
  );
}

function Koleksiyon() {
  return (
    <section aria-labelledby="koleksiyon-baslik" className="es-koleksiyon" id="koleksiyon">
      <div className="es-wrap">
        <div className="es-koleksiyon__head">
          <h2 className="es-h2" id="koleksiyon-baslik">
            Koleksiyon
          </h2>
          <p className="es-lede">
            İki şişe, altı gramaj. Hepsinin içinde yalnızca nar var. Geçmişten ilham alan yeni koleksiyonumuz yakında.
          </p>
        </div>
        <NarSise />
        <KlasikSise />
      </div>
    </section>
  );
}

const ADIMLAR = [
  { t: "Hasat zamanı", d: "Narlarımız, doğanın en cömert olduğu eylül ve kasım ayları arasında, tam olgunlaştığında toplanır.", img: 0 },
  { t: "Özenle toplanır", d: "Her nar, lezzeti ve kalitesi için tek tek seçilerek hasat edilir.", img: 0 },
  { t: "Doğal ve taze", d: "Toplanan narlar en kısa sürede işleme tesisimize ulaştırılır. Tazeliği korumak, lezzetin sırrıdır.", img: 0 },
  { t: "Doğru nar", d: "Narlar boyut, renk ve olgunluk kriterlerine göre otomatik olarak ayrıştırılır. Yalnızca standartlarımızı karşılayanlar üretime alınır.", img: 1 },
  { t: "Temizlik", d: "Modern tesisimizde, doğal yapısına zarar vermeden birden fazla aşamada yıkanır.", img: 1 },
  { t: "Soğuk sıkım", d: "Hiçbir ısıl işleme maruz kalmadan, soğuk vakum sistemiyle sıkılır. Narın doğal aroması korunur.", img: 2 },
  { t: "El değmeden şişeleme", d: "Tamamen kapalı sistemde, hijyenik koşullarda şişelenir. Ardından püskülü bağlanır, özel kutusuna yerleştirilir.", img: 3 },
];

const ATOLYE_GORSELLER = [
  { src: "/assets/img/bahce-1400.webp", alt: "Sabah ışığında dalında olgun narlar ve sisli nar bahçesi" },
  { src: "/assets/world/ch2-poster.jpg", alt: "Açılan bir narın yakut gibi parlayan taneleri" },
  { src: "/assets/world/ch3-poster.jpg", alt: "Koyulaşan nar suyunun parlak, koyu yakut renkli dokusu" },
  { src: "/assets/img/atolye-1400.webp", alt: "Bir ustanın nar biçimli şişenin boynuna altın rengi püskül bağlaması" },
];

function Atolye() {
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

  const activeImg = ADIMLAR[active]?.img ?? 0;

  return (
    <section aria-labelledby="atolye-baslik" className="es-atolye" id="atolye">
      <div className="es-wrap es-atolye__grid">
        <div className="es-atolye__media es-filet">
          {ATOLYE_GORSELLER.map((g, i) => (
            <img
              alt={g.alt}
              data-active={i === activeImg ? "true" : "false"}
              decoding="async"
              key={g.src}
              loading="lazy"
              src={g.src}
            />
          ))}
        </div>
        <div className="es-atolye__text">
          <h2 className="es-h2" id="atolye-baslik">
            Daldan şişeye, <em>ateş görmeden.</em>
          </h2>
          <p className="es-lede">
            Üretimin her adımı gıda ve ziraat mühendislerimizin gözetiminde tamamlanır. Daldaki on dört kilo narın bir kilo
            Eshki olarak sofranıza gelişi kısaca böyledir.
          </p>
          <ol className="es-adimlar" ref={listRef}>
            {ADIMLAR.map((a, i) => (
              <li className="es-adim" data-active={i === active ? "true" : "false"} data-adim={i} key={a.t}>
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

const ESLESME = [
  { t: "Salatalar", d: "Çoban ve gavurdağı salatasında limonun yerini alır." },
  { t: "Izgara ve kebap", d: "Marine sosunda ya da servis öncesi birkaç damla." },
  { t: "Mezeler", d: "Muhammara, cevizli biber ezmesi ve közlenmiş sebzelerle." },
  { t: "Bulgur ve köfte", d: "Bulgur pilavında, içli ve çiğ köftede derinlik verir." },
  { t: "Soslar", d: "Zeytinyağı ve sarımsakla, sirke yerine sade bir sos." },
  { t: "Serinletici", d: "Suyla sulandırıldığında çekirdekten gelen buruk tat hissedilir." },
];

function Sofra() {
  return (
    <section aria-labelledby="sofra-baslik" className="es-sofra" id="sofra">
      <div className="es-sofra__grid">
        <div className="es-sofra__img">
          <img
            alt="Antika altın kaşıktan nar ve cevizli çoban salatasının üzerine süzülen koyu nar ekşisi"
            decoding="async"
            loading="lazy"
            src="/assets/img/sofra-1400.webp"
          />
        </div>
        <div className="es-sofra__body">
          <h2 className="es-h2" id="sofra-baslik">
            Sofrada bir kaşık yeter.
          </h2>
          <p className="es-lede">
            İçinde katkı ve koruyucu olmadığı için tadı ve kıvamı alıştığınız ekşilerden farklıdır. Az kullanın, farkı
            hemen duyulur.
          </p>
          <ul className="es-eslesme">
            {ESLESME.map((e) => (
              <li key={e.t}>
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
  return (
    <section aria-labelledby="hediye-baslik" className="es-hediye" id="hediye">
      <picture>
        <source media="(max-width: 760px)" srcSet="/assets/img/kutu-960.webp" />
        <img
          alt="Krem ipek döşeli bordo kutuda duran nar biçimli Eshki şişesi"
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
            Sıradan bir paket yakışmazdı.
          </h2>
          <p className="es-lede">
            Eshki, el yapımı nar biçimli şişesinde ve özel kutusunda gelir. Teslimat adresine sevdiğinizi yazın, siparişe bir
            hediye notu ekleyin.
          </p>
          <a className="es-cta-serif" href="#nar-sise">
            Nar Şişe'yi seç <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </section>
  );
}

function Hikaye() {
  return (
    <section aria-labelledby="hikaye-baslik" className="es-hikaye" id="hikaye">
      <div className="es-wrap es-hikaye__grid">
        <div className="es-hikaye__text">
          <h2 className="es-h2" id="hikaye-baslik">
            Her şey, özlediğimiz bir lezzetin <em>peşine düşmemizle</em> başladı.
          </h2>
          <p className="es-hikaye__statement">
            Sofralarımıza gelen nar ekşilerinde çocukluğumuzdan hatırladığımız tadı bulamayınca, eskisini aramaya koyulduk:
            Maraş'ta narların birlikte ayıklandığı, kazanların başında saatler geçirildiği günlerin nar ekşisini.
          </p>
          <p className="es-lede">
            Bu işe bir marka kurmak için değil, kendimiz için başladık. Yıllarca üretimimizi butik tuttuk; acele etmeden,
            kendimiz için nasıl yapıyorsak öyle. Eshki, Kahramanmaraş'ta {CONTACT.company}'nın tescilli markasıdır ve
            adını yörenin söyleyişinden, eşki'den alır.
          </p>
          <p className="es-imza">
            Biz kendi çocukluğumuzun lezzetini ararken başladık. Şimdi sizi de o günlere götürmek istiyoruz.
          </p>
          <dl className="es-gercekler">
            <div>
              <i aria-hidden="true" className="es-ikon es-ikon--nar" />
              <dt>Menşe</dt>
              <dd>Akdeniz ve Güneydoğu Anadolu</dd>
            </div>
            <div>
              <i aria-hidden="true" className="es-ikon es-ikon--muhur" />
              <dt>Üretim</dt>
              <dd>Kahramanmaraş</dd>
            </div>
            <div>
              <i aria-hidden="true" className="es-ikon es-ikon--damla" />
              <dt>İçindekiler</dt>
              <dd>Nar. Katkısız, koruyucusuz, ilave şekersiz</dd>
            </div>
            <div>
              <i aria-hidden="true" className="es-ikon es-ikon--atessiz" />
              <dt>Yöntem</dt>
              <dd>Isıl işlem görmeden, soğuk vakum sistemiyle</dd>
            </div>
          </dl>
        </div>
        <figure className="es-hikaye__img es-filet">
          <img
            alt="Nar biçimli şişenin taç biçimli boynu, mantar tıpası ve altın rengi püskülü"
            decoding="async"
            loading="lazy"
            src="/assets/img/boyun-1200.webp"
          />
        </figure>
      </div>
    </section>
  );
}

const KURALLAR = [
  {
    icon: "kargo",
    t: "Kargo",
    d: "Ürünlerimiz özel kutularında gönderilir. Hafta içi 15:00'e kadar verilen siparişler aynı gün kargoya verilir; 15:00'ten sonrakiler bir sonraki gün, hafta sonu siparişleri pazartesi yola çıkar. Kargo ücreti varsa ödeme adımında toplam tutarda gösterilir.",
  },
  {
    icon: "muhur",
    t: "Güvenli ödeme",
    d: "Ödemenizi PayTR güvencesiyle kredi veya banka kartınızla yaparsınız; kart bilgileriniz bize ulaşmaz. Siparişiniz ödeme onayıyla birlikte hazırlanmaya başlar.",
  },
  {
    icon: "hediye",
    t: "Hediye",
    d: "Teslimat adresine sevdiğinizi yazın, siparişe bir hediye notu ekleyin.",
  },
];

function CopyPhone() {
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
      {copied ? "Kopyalandı" : "Kopyala"}
    </button>
  );
}

function Siparis() {
  return (
    <section aria-labelledby="siparis-baslik" className="es-siparis" id="siparis">
      <div className="es-wrap es-siparis__grid">
        <div>
          <h2 className="es-h2" id="siparis-baslik">
            Sipariş ve teslimat
          </h2>
          <ul className="es-kurallar">
            {KURALLAR.map((k) => (
              <li key={k.t}>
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
          <p className="es-iletisim__lead">Telefonla sipariş</p>
          <p className="es-iletisim__phone">
            <a href={CONTACT.phoneHref}>{CONTACT.phoneDisplay}</a>
            <CopyPhone />
          </p>
          <dl className="es-meta">
            <dt>E-posta</dt>
            <dd>{CONTACT.email}</dd>
            <dt>Adres</dt>
            <dd>
              {CONTACT.company}, {CONTACT.address}
            </dd>
          </dl>
          <a className="es-ext" href={CONTACT.trendyol} rel="noopener" target="_blank">
            Trendyol mağazası <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </section>
  );
}

const SELLER_INFO = legalInfo.seller as Record<string, string>;

function SiteFooter() {
  return (
    <footer className="es-footer">
      <div className="es-wrap es-footer__grid">
        <div>
          <p className="es-wordmark es-wordmark--footer">Eshki</p>
          <p className="es-footer__line">Aynı toprakların aynı lezzeti.</p>
        </div>
        <nav aria-label="Alt menü" className="es-footer__nav">
          {NAV.map((item) => (
            <a href={item.href} key={item.href}>
              {item.label}
            </a>
          ))}
          <a href="#siparis">Sipariş ve teslimat</a>
          <a href="/on-bilgilendirme/">Ön bilgilendirme formu</a>
          <a href="/mesafeli-satis-sozlesmesi/">Mesafeli satış sözleşmesi</a>
          <a href="/iade-ve-cayma/">İade ve cayma</a>
          <a href="/kvkk/">KVKK aydınlatma metni</a>
        </nav>
        <nav aria-label="Sosyal medya" className="es-footer__nav">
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
            <a href={`tel:${SELLER_INFO.telefon.replace(/\s/g, "")}`}>{SELLER_INFO.telefon}</a> ·{" "}
            <a href={`mailto:${SELLER_INFO.eposta}`}>{SELLER_INFO.eposta}</a>
          </span>
          {SELLER_INFO.etbis ? <span>ETBİS kayıt: {SELLER_INFO.etbis}</span> : null}
        </address>
        <p>© {new Date().getFullYear()} {CONTACT.company}. Eshki tescilli bir markadır.</p>
      </div>
    </footer>
  );
}

const STRUCTURED_DATA = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "Eshki",
      legalName: CONTACT.company,
      email: CONTACT.email,
      telephone: "+90 344 606 06 46",
      address: { "@type": "PostalAddress", streetAddress: CONTACT.streetAddress, addressLocality: CONTACT.district, addressRegion: "Kahramanmaraş", addressCountry: "TR" },
      sameAs: [CONTACT.instagram, CONTACT.facebook, CONTACT.x],
    },
    ...ALL_VARIANTS.map((v) => ({
      "@type": "Product",
      name: `Eshki Nar Ekşisi, ${v.lineName} ${v.grams} g`,
      sku: v.sku,
      brand: { "@type": "Brand", name: "Eshki" },
      description: "Yüzde yüz doğal nar ekşisi. İçindekiler: nar. Katkısız, koruyucusuz, ilave şekersiz.",
      offers: { "@type": "Offer", price: v.price.toFixed(2), priceCurrency: "TRY", availability: "https://schema.org/InStock" },
    })),
  ],
});

export function EshkiHome() {
  return (
    <CartProvider>
      <div className="es-home" id="top">
        <SiteHeader />
        <main>
          <ScrollScrub className="es-film" scenes={SCENES} theme={scrollScrubTheme} />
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
      </div>
      <script dangerouslySetInnerHTML={{ __html: STRUCTURED_DATA }} type="application/ld+json" />
    </CartProvider>
  );
}

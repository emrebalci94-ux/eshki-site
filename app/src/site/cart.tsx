import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  useSyncExternalStore,
} from "react";

import { ApiError, paymentStatus, publicSettings, startPayment } from "@/lib/api/orders.functions";
import { CONTACT } from "./brand";
import { findVariant, liveCatalogVersion, refreshLiveCatalog, subscribeLiveCatalog } from "./catalog";
import { localePath, useI18n, type Dict } from "./i18n";

/** Panelde değişen fiyat ve stok geldiğinde bileşeni yeniden çizer. */
export function useLiveCatalog(): number {
  useEffect(() => {
    void refreshLiveCatalog();
  }, []);
  return useSyncExternalStore(subscribeLiveCatalog, liveCatalogVersion, () => 0);
}

interface CartLine {
  sku: string;
  qty: number;
}

interface CartApi {
  lines: CartLine[];
  count: number;
  subtotal: number;
  open: boolean;
  bump: number;
  soldOut: string[];
  setOpen: (open: boolean) => void;
  add: (sku: string, qty?: number) => void;
  setQty: (sku: string, qty: number) => void;
  clear: () => void;
}

const CartContext = createContext<CartApi | null>(null);
const STORAGE_KEY = "eshki-sepet-v1";
const LAST_PAYMENT_KEY = "eshki-odeme-son";
const MAX_QTY = 20;

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [open, setOpen] = useState(false);
  const [bump, setBump] = useState(0);
  const live = useLiveCatalog();

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setLines(
            parsed
              .filter(
                (l): l is CartLine =>
                  typeof l === "object" &&
                  l !== null &&
                  typeof (l as CartLine).sku === "string" &&
                  typeof (l as CartLine).qty === "number" &&
                  Boolean(findVariant((l as CartLine).sku)),
              )
              .map((l) => ({ sku: l.sku, qty: Math.min(MAX_QTY, Math.max(1, Math.round(l.qty))) })),
          );
        }
      }
    } catch {
      // storage unavailable: start empty
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      // ignore
    }
  }, [lines, hydrated]);

  const add = useCallback((sku: string, qty = 1) => {
    const variant = findVariant(sku);
    if (!variant || variant.soldOut) return;
    setLines((prev) => {
      const found = prev.find((l) => l.sku === sku);
      if (found) {
        return prev.map((l) => (l.sku === sku ? { ...l, qty: Math.min(MAX_QTY, l.qty + qty) } : l));
      }
      return [...prev, { sku, qty }];
    });
    setBump((b) => b + 1);
    setOpen(true);
  }, []);

  const setQty = useCallback((sku: string, qty: number) => {
    setLines((prev) =>
      qty <= 0
        ? prev.filter((l) => l.sku !== sku)
        : prev.map((l) => (l.sku === sku ? { ...l, qty: Math.min(MAX_QTY, qty) } : l)),
    );
  }, []);

  const clear = useCallback(() => setLines([]), []);

  const api = useMemo<CartApi>(() => {
    const count = lines.reduce((sum, l) => sum + l.qty, 0);
    const subtotal = lines.reduce((sum, l) => sum + (findVariant(l.sku)?.price ?? 0) * l.qty, 0);
    const soldOut = lines.filter((l) => findVariant(l.sku)?.soldOut).map((l) => l.sku);
    return { lines, count, subtotal, soldOut, open, bump, setOpen, add, setQty, clear };
    // live: fiyat/stok güncellenince toplamlar yeniden hesaplanır
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, open, bump, add, setQty, clear, live]);

  return <CartContext.Provider value={api}>{children}</CartContext.Provider>;
}

export function useCart(): CartApi {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}

type Step = "sepet" | "bilgi" | "odeme" | "tamam" | "hata";
type FieldErrors = Partial<Record<"name" | "phone" | "email" | "city" | "address" | "contract", string>>;

interface PendingPayment {
  code: string;
  statusToken: string;
  iframeToken: string;
  total: number;
  testMode: boolean;
}

const PAYTR_RESIZER = "https://www.paytr.com/js/iframeResizer.min.js";

declare global {
  interface Window {
    iFrameResize?: (options: Record<string, unknown>, target: string | HTMLElement) => void;
  }
}

export function loadResizer(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.iFrameResize) return Promise.resolve();
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${PAYTR_RESIZER}"]`);
  if (existing) {
    return new Promise((resolve) => existing.addEventListener("load", () => resolve(), { once: true }));
  }
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = PAYTR_RESIZER;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
}

function validate(form: FormData, e: Dict["cart"]["errors"]): FieldErrors {
  const errors: FieldErrors = {};
  const name = String(form.get("name") ?? "").trim();
  const phone = String(form.get("phone") ?? "").replace(/\D/g, "");
  const email = String(form.get("email") ?? "").trim();
  const city = String(form.get("city") ?? "").trim();
  const address = String(form.get("address") ?? "").trim();
  if (name.length < 3) errors.name = e.name;
  if (phone.length < 10 || phone.length > 13) errors.phone = e.phone;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = e.email;
  else if (/[^\x20-\x7E]/.test(email)) errors.email = e.emailAscii;
  if (city.length < 2) errors.city = e.city;
  if (address.length < 10) errors.address = e.address;
  if (form.get("contract") !== "on") errors.contract = e.contract;
  return errors;
}

export function CartDrawer() {
  const cart = useCart();
  const { t, f, locale } = useI18n();
  const c = t.cart;
  const [step, setStep] = useState<Step>("sepet");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [gift, setGift] = useState(false);
  const [sending, setSending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingPayment | null>(null);
  const [done, setDone] = useState<{ code: string; total: number; confirmed: boolean } | null>(null);
  const [shipping, setShipping] = useState(0);
  const [paymentReady, setPaymentReady] = useState(true);
  const panelRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const { open, setOpen } = cart;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const id = window.setTimeout(() => panelRef.current?.focus(), 60);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      window.clearTimeout(id);
    };
  }, [open, setOpen]);

  // Kargo ücreti ve ödemenin açık olup olmadığı, sepet açılınca sunucudan okunur.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    publicSettings()
      .then((s) => {
        if (cancelled) return;
        setShipping(s.shipping);
        setPaymentReady(s.paymentReady);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open && (step === "tamam" || step === "hata")) {
      const id = window.setTimeout(() => {
        setStep("sepet");
        setDone(null);
        setPending(null);
      }, 600);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [open, step]);

  const finish = useCallback(
    (state: "odendi" | "basarisiz" | "bekliyor", payment: PendingPayment) => {
      if (state === "basarisiz") {
        setStep("hata");
        return;
      }
      setDone({ code: payment.code, total: payment.total, confirmed: state === "odendi" });
      cart.clear();
      try {
        window.localStorage.removeItem(LAST_PAYMENT_KEY);
      } catch {
        // ignore
      }
      setGift(false);
      setStep("tamam");
    },
    [cart],
  );

  // Ödeme ekranı açıkken sonucu sunucudan takip et (PayTR bildirimi birkaç saniye gecikebilir).
  useEffect(() => {
    if (step !== "odeme" || !pending) return;
    let stopped = false;
    let returned = false;
    let returnedAt = 0;
    let timer = 0;

    const check = async () => {
      if (stopped) return;
      try {
        const res = await paymentStatus(pending.code, pending.statusToken);
        if (res.payment === "odendi") {
          finish("odendi", pending);
          return;
        }
        if (res.payment === "basarisiz" || res.payment === "tutar_hatasi") {
          finish("basarisiz", pending);
          return;
        }
      } catch {
        // geçici hata: bir sonraki denemede tekrar bakılır
      }
      if (returned && Date.now() - returnedAt > 45000) {
        // Kullanıcı başarı sayfasına döndü ama bildirim henüz gelmedi.
        finish("bekliyor", pending);
        return;
      }
      timer = window.setTimeout(check, returned ? 1500 : 5000);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const msg = event.data as { source?: string; result?: string } | null;
      if (!msg || msg.source !== "eshki-paytr") return;
      if (msg.result === "hata") {
        returned = true;
        returnedAt = Date.now() - 40000; // hata sayfası: kısa bir son kontrolden sonra hata göster
      } else {
        returned = true;
        returnedAt = Date.now();
      }
      window.clearTimeout(timer);
      void check();
    };

    window.addEventListener("message", onMessage);
    timer = window.setTimeout(check, 5000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
  }, [step, pending, finish]);

  useEffect(() => {
    if (step !== "odeme" || !pending) return;
    let cancelled = false;
    void loadResizer().then(() => {
      if (!cancelled && window.iFrameResize && iframeRef.current) {
        window.iFrameResize({}, iframeRef.current);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [step, pending]);

  const close = () => setOpen(false);
  const total = cart.subtotal + shipping;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const found = validate(form, c.errors);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) {
      const first = event.currentTarget.querySelector<HTMLElement>("[aria-invalid='true']");
      first?.focus();
      return;
    }
    setSending(true);
    try {
      const result = await startPayment({
        data: {
          customer: {
            name: String(form.get("name") ?? ""),
            phone: String(form.get("phone") ?? ""),
            email: String(form.get("email") ?? "").trim(),
            city: String(form.get("city") ?? ""),
            address: String(form.get("address") ?? ""),
            note: String(form.get("note") ?? ""),
            gift,
            giftNote: gift ? String(form.get("giftNote") ?? "") : "",
          },
          items: cart.lines,
          contract: true,
          website: String(form.get("website") ?? ""),
          lang: locale,
        },
      });
      setPending({
        code: result.code,
        statusToken: result.statusToken,
        iframeToken: result.iframeToken,
        total: result.total,
        testMode: result.testMode,
      });
      try {
        // Banka (3D Secure) ödeme sonrası tüm sayfayı sonuç sayfasına yönlendirirse
        // sonuç sayfası siparişi buradan bulur ve onaylanınca sepeti boşaltır.
        window.localStorage.setItem(
          LAST_PAYMENT_KEY,
          JSON.stringify({ code: result.code, statusToken: result.statusToken, total: result.total, at: Date.now(), lang: locale }),
        );
      } catch {
        // ignore
      }
      setStep("odeme");
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "";
      if (code === "SOLD_OUT") {
        // Ürün az önce tükenmiş: güncel stoğu çek, sepete dön.
        await refreshLiveCatalog(true);
        setServerError(null);
        setStep("sepet");
        return;
      }
      const detail = error instanceof ApiError && error.reason ? ` (${error.reason})` : "";
      const known = code === "INVALID_EMAIL" || code === "INVALID_PHONE" || code === "PAYMENT_NOT_CONFIGURED" ? c.errors[code] : null;
      setServerError((known ?? c.errors.generic(CONTACT.phoneDisplay)) + detail);
    } finally {
      setSending(false);
    }
  }

  const fieldProps = (key: keyof FieldErrors) => ({
    "aria-invalid": errors[key] ? ("true" as const) : ("false" as const),
    "aria-describedby": errors[key] ? `hata-${key}` : undefined,
  });

  const title = c.titles[step];

  const Sums = () => (
    <>
      <div className="es-cart__sum es-cart__sum--sub">
        <span>{c.subtotal}</span>
        <span>{f.tl(cart.subtotal)}</span>
      </div>
      {shipping > 0 ? (
        <div className="es-cart__sum es-cart__sum--sub">
          <span>{c.shipping}</span>
          <span>{f.tl(shipping)}</span>
        </div>
      ) : null}
      <div className="es-cart__sum">
        <span>{c.total}</span>
        <strong>{f.tl(total)}</strong>
      </div>
    </>
  );

  return (
    <div className="es-cart" data-open={open ? "true" : "false"} data-step={step} inert={!open}>
      <div className="es-cart__scrim" onClick={close} aria-hidden="true" />
      <div
        aria-labelledby="sepet-baslik"
        aria-modal="true"
        className="es-cart__panel"
        ref={panelRef}
        role="dialog"
        tabIndex={-1}
      >
        <div className="es-cart__head">
          <h2 className="es-cart__title" id="sepet-baslik">
            {title}
          </h2>
          <button className="es-cart__close" onClick={close} type="button">
            {t.common.close}
          </button>
        </div>

        {step === "sepet" ? (
          <div className="es-cart__body">
            {cart.lines.length === 0 ? (
              <div className="es-cart__empty">
                <p>{c.empty}</p>
                <a className="es-cta-line" href="#koleksiyon" onClick={close}>
                  {t.common.seeCollection}
                </a>
              </div>
            ) : (
              <ul className="es-cart__lines">
                {cart.lines.map((line) => {
                  const v = findVariant(line.sku);
                  if (!v) return null;
                  const itemName = `${t.products[v.line].name} ${f.grams(v.grams)}`;
                  return (
                    <li className="es-line" key={line.sku}>
                      <img alt="" className="es-line__img" height={88} src={v.thumb} width={88} />
                      <div className="es-line__info">
                        <p className="es-line__name">{t.products[v.line].name}</p>
                        <p className="es-line__meta">
                          {f.grams(v.grams)}
                          {v.soldOut ? <span className="es-line__soldout">{c.soldOutLine}</span> : null}
                        </p>
                        <div className="es-qty" role="group" aria-label={c.qtyAria(itemName)}>
                          <button aria-label={c.decrease} onClick={() => cart.setQty(line.sku, line.qty - 1)} type="button">
                            −
                          </button>
                          <output aria-live="polite">{line.qty}</output>
                          <button aria-label={c.increase} onClick={() => cart.setQty(line.sku, line.qty + 1)} type="button">
                            +
                          </button>
                        </div>
                      </div>
                      <div className="es-line__side">
                        <p className="es-line__price">{f.tl(v.price * line.qty)}</p>
                        <button className="es-line__remove" onClick={() => cart.setQty(line.sku, 0)} type="button">
                          {t.common.remove}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : null}

        {step === "sepet" && cart.lines.length > 0 ? (
          <div className="es-cart__foot">
            <Sums />
            <p className="es-cart__hint">{c.hint}</p>
            {t.shipNotice ? <p className="es-cart__hint es-cart__ship">{t.shipNotice}</p> : null}
            {paymentReady ? (
              <button
                className="es-checkout"
                disabled={cart.soldOut.length > 0}
                onClick={() => setStep("bilgi")}
                type="button"
              >
                {cart.soldOut.length > 0 ? c.removeSoldOut : c.checkout}
              </button>
            ) : (
              <p className="es-cart__hint">
                {c.paymentClosedBefore}
                <a dir="ltr" href={CONTACT.phoneHref}>
                  {CONTACT.phoneDisplay}
                </a>
                {c.paymentClosedAfter}
              </p>
            )}
          </div>
        ) : null}

        {step === "bilgi" ? (
          <form className="es-cart__form" noValidate onSubmit={onSubmit}>
            <div className="es-cart__body">
              <div className="es-field">
                <label htmlFor="f-name">{c.name}</label>
                <input autoComplete="name" id="f-name" maxLength={60} name="name" type="text" {...fieldProps("name")} />
                {errors.name ? <p className="es-field__err" id="hata-name">{errors.name}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-phone">{c.phone}</label>
                <input autoComplete="tel" id="f-phone" inputMode="tel" maxLength={20} name="phone" dir="ltr" placeholder={c.phonePlaceholder} type="tel" {...fieldProps("phone")} />
                {errors.phone ? <p className="es-field__err" id="hata-phone">{errors.phone}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-email">{c.email}</label>
                <input autoComplete="email" dir="ltr" id="f-email" inputMode="email" maxLength={100} name="email" type="email" {...fieldProps("email")} />
                {errors.email ? <p className="es-field__err" id="hata-email">{errors.email}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-city">{c.city}</label>
                <input autoComplete="address-level1" id="f-city" maxLength={60} name="city" type="text" {...fieldProps("city")} />
                {errors.city ? <p className="es-field__err" id="hata-city">{errors.city}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-address">{c.address}</label>
                <textarea autoComplete="street-address" id="f-address" maxLength={380} name="address" rows={3} {...fieldProps("address")} />
                {errors.address ? <p className="es-field__err" id="hata-address">{errors.address}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-note">{c.note}</label>
                <textarea id="f-note" maxLength={600} name="note" rows={2} />
              </div>
              <label className="es-check" htmlFor="f-gift">
                <input checked={gift} id="f-gift" name="gift" onChange={(e) => setGift(e.target.checked)} type="checkbox" />
                <span>{c.gift}</span>
              </label>
              {gift ? (
                <div className="es-field">
                  <label htmlFor="f-giftnote">{c.giftNote}</label>
                  <textarea id="f-giftnote" maxLength={300} name="giftNote" rows={3} />
                </div>
              ) : null}
              <label className="es-check es-check--legal" htmlFor="f-contract">
                <input id="f-contract" name="contract" type="checkbox" {...fieldProps("contract")} />
                <span>
                  {c.contractBefore}
                  <a href={localePath("tr", "on-bilgilendirme")} hrefLang="tr" rel="noopener" target="_blank">
                    {c.preInfo}
                  </a>
                  {c.contractAnd}
                  <a href={localePath("tr", "mesafeli-satis-sozlesmesi")} hrefLang="tr" rel="noopener" target="_blank">
                    {c.distanceSales}
                  </a>
                  {c.contractAfter}
                </span>
              </label>
              {errors.contract ? <p className="es-field__err" id="hata-contract">{errors.contract}</p> : null}
              <div aria-hidden="true" className="es-hp">
                <label htmlFor="f-website">Web sitesi</label>
                <input autoComplete="off" id="f-website" name="website" tabIndex={-1} type="text" />
              </div>
            </div>
            <div className="es-cart__foot">
              <Sums />
              {serverError ? (
                <p className="es-field__err" role="alert">
                  {serverError}
                </p>
              ) : null}
              <button className="es-checkout" disabled={sending || cart.lines.length === 0} type="submit">
                {sending ? c.preparing : c.toPayment}
              </button>
              <button className="es-cart__back" onClick={() => setStep("sepet")} type="button">
                {c.back}
              </button>
            </div>
          </form>
        ) : null}

        {step === "odeme" && pending ? (
          <div className="es-cart__body es-cart__pay">
            {pending.testMode ? <p className="es-cart__test">{c.testMode}</p> : null}
            <p className="es-cart__hint">{c.orderLine(pending.code, f.tl(pending.total))}</p>
            <iframe
              className="es-paytr"
              id="paytriframe"
              ref={iframeRef}
              src={`https://www.paytr.com/odeme/guvenli/${pending.iframeToken}`}
              title={c.paytrTitle}
            />
          </div>
        ) : null}

        {step === "tamam" && done ? (
          <div className="es-cart__body es-cart__done">
            <p className="es-done__label">{c.orderNo}</p>
            <p className="es-done__code">{done.code}</p>
            <p>{done.confirmed ? c.paid : c.pending}</p>
            <p className="es-done__phone">
              {c.questions}{" "}
              <a dir="ltr" href={CONTACT.phoneHref}>
                {CONTACT.phoneDisplay}
              </a>
            </p>
            <button className="es-checkout" onClick={close} type="button">
              {t.common.close}
            </button>
          </div>
        ) : null}

        {step === "hata" ? (
          <div className="es-cart__body es-cart__done">
            <p>{c.failed}</p>
            <button
              className="es-checkout"
              onClick={() => {
                setPending(null);
                setStep("bilgi");
              }}
              type="button"
            >
              {t.common.retry}
            </button>
            <p className="es-done__phone">
              {c.help}{" "}
              <a dir="ltr" href={CONTACT.phoneHref}>
                {CONTACT.phoneDisplay}
              </a>
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

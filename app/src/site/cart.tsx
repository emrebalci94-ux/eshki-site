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
import {
  findVariant,
  formatTL,
  gramsLabel,
  liveCatalogVersion,
  refreshLiveCatalog,
  subscribeLiveCatalog,
} from "./catalog";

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

function validate(form: FormData): FieldErrors {
  const errors: FieldErrors = {};
  const name = String(form.get("name") ?? "").trim();
  const phone = String(form.get("phone") ?? "").replace(/\D/g, "");
  const email = String(form.get("email") ?? "").trim();
  const city = String(form.get("city") ?? "").trim();
  const address = String(form.get("address") ?? "").trim();
  if (name.length < 3) errors.name = "Adınızı ve soyadınızı yazın.";
  if (phone.length < 10 || phone.length > 13) errors.phone = "Size ulaşabileceğimiz bir telefon numarası yazın.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Sipariş onayı için e-posta adresinizi yazın.";
  else if (/[^\x20-\x7E]/.test(email)) errors.email = "E-posta adresinde Türkçe karakter kullanmayın.";
  if (city.length < 2) errors.city = "Şehri yazın.";
  if (address.length < 10) errors.address = "Mahalle, sokak ve kapı numarasıyla açık adresi yazın.";
  if (form.get("contract") !== "on") errors.contract = "Devam etmek için sözleşmeleri onaylayın.";
  return errors;
}

const START_ERRORS: Record<string, string> = {
  INVALID_EMAIL: "E-posta adresini kontrol edin; Türkçe karakter kullanmayın.",
  INVALID_PHONE: "Telefon numarasını kontrol edin.",
  PAYMENT_NOT_CONFIGURED: "Online ödeme şu anda kapalı.",
};

export function CartDrawer() {
  const cart = useCart();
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
    const found = validate(form);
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
          JSON.stringify({ code: result.code, statusToken: result.statusToken, total: result.total, at: Date.now() }),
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
      setServerError(
        (START_ERRORS[code] ??
          `Ödeme şu anda başlatılamadı. Lütfen yeniden deneyin ya da ${CONTACT.phoneDisplay} numarasını arayın.`) + detail,
      );
    } finally {
      setSending(false);
    }
  }

  const fieldProps = (key: keyof FieldErrors) => ({
    "aria-invalid": errors[key] ? ("true" as const) : ("false" as const),
    "aria-describedby": errors[key] ? `hata-${key}` : undefined,
  });

  const title =
    step === "sepet"
      ? "Sepetiniz"
      : step === "bilgi"
        ? "Teslimat bilgileri"
        : step === "odeme"
          ? "Güvenli ödeme"
          : step === "hata"
            ? "Ödeme tamamlanmadı"
            : "Teşekkür ederiz";

  const Sums = () => (
    <>
      <div className="es-cart__sum es-cart__sum--sub">
        <span>Ara toplam</span>
        <span>{formatTL(cart.subtotal)}</span>
      </div>
      {shipping > 0 ? (
        <div className="es-cart__sum es-cart__sum--sub">
          <span>Kargo</span>
          <span>{formatTL(shipping)}</span>
        </div>
      ) : null}
      <div className="es-cart__sum">
        <span>Toplam</span>
        <strong>{formatTL(total)}</strong>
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
            Kapat
          </button>
        </div>

        {step === "sepet" ? (
          <div className="es-cart__body">
            {cart.lines.length === 0 ? (
              <div className="es-cart__empty">
                <p>Sepetiniz şimdilik boş.</p>
                <a className="es-cta-line" href="#koleksiyon" onClick={close}>
                  Koleksiyonu gör
                </a>
              </div>
            ) : (
              <ul className="es-cart__lines">
                {cart.lines.map((line) => {
                  const v = findVariant(line.sku);
                  if (!v) return null;
                  return (
                    <li className="es-line" key={line.sku}>
                      <img alt="" className="es-line__img" height={88} src={v.thumb} width={88} />
                      <div className="es-line__info">
                        <p className="es-line__name">{v.lineName}</p>
                        <p className="es-line__meta">
                          {gramsLabel(v.grams)}
                          {v.soldOut ? <span className="es-line__soldout"> · Tükendi, lütfen sepetten çıkarın</span> : null}
                        </p>
                        <div className="es-qty" role="group" aria-label={`${v.lineName} ${gramsLabel(v.grams)} adedi`}>
                          <button aria-label="Bir azalt" onClick={() => cart.setQty(line.sku, line.qty - 1)} type="button">
                            −
                          </button>
                          <output aria-live="polite">{line.qty}</output>
                          <button aria-label="Bir artır" onClick={() => cart.setQty(line.sku, line.qty + 1)} type="button">
                            +
                          </button>
                        </div>
                      </div>
                      <div className="es-line__side">
                        <p className="es-line__price">{formatTL(v.price * line.qty)}</p>
                        <button className="es-line__remove" onClick={() => cart.setQty(line.sku, 0)} type="button">
                          Kaldır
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
            <p className="es-cart__hint">
              Fiyatlara KDV dahildir. Ödemenizi PayTR güvencesiyle kredi veya banka kartınızla yaparsınız.
            </p>
            {paymentReady ? (
              <button
                className="es-checkout"
                disabled={cart.soldOut.length > 0}
                onClick={() => setStep("bilgi")}
                type="button"
              >
                {cart.soldOut.length > 0 ? "Tükenen ürünü çıkarın" : "Siparişi tamamla"}
              </button>
            ) : (
              <p className="es-cart__hint">
                Online ödeme şu anda kapalı. Sipariş için <a href={CONTACT.phoneHref}>{CONTACT.phoneDisplay}</a>{" "}
                numarasını arayabilirsiniz.
              </p>
            )}
          </div>
        ) : null}

        {step === "bilgi" ? (
          <form className="es-cart__form" noValidate onSubmit={onSubmit}>
            <div className="es-cart__body">
              <div className="es-field">
                <label htmlFor="f-name">Ad soyad</label>
                <input autoComplete="name" id="f-name" maxLength={60} name="name" type="text" {...fieldProps("name")} />
                {errors.name ? <p className="es-field__err" id="hata-name">{errors.name}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-phone">Cep telefonu</label>
                <input autoComplete="tel" id="f-phone" inputMode="tel" maxLength={20} name="phone" placeholder="05xx xxx xx xx" type="tel" {...fieldProps("phone")} />
                {errors.phone ? <p className="es-field__err" id="hata-phone">{errors.phone}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-email">E-posta</label>
                <input autoComplete="email" id="f-email" inputMode="email" maxLength={100} name="email" type="email" {...fieldProps("email")} />
                {errors.email ? <p className="es-field__err" id="hata-email">{errors.email}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-city">Şehir</label>
                <input autoComplete="address-level1" id="f-city" maxLength={60} name="city" type="text" {...fieldProps("city")} />
                {errors.city ? <p className="es-field__err" id="hata-city">{errors.city}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-address">Açık adres</label>
                <textarea autoComplete="street-address" id="f-address" maxLength={380} name="address" rows={3} {...fieldProps("address")} />
                {errors.address ? <p className="es-field__err" id="hata-address">{errors.address}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-note">Sipariş notu (isteğe bağlı)</label>
                <textarea id="f-note" maxLength={600} name="note" rows={2} />
              </div>
              <label className="es-check" htmlFor="f-gift">
                <input checked={gift} id="f-gift" name="gift" onChange={(e) => setGift(e.target.checked)} type="checkbox" />
                <span>Hediye olarak gönderilecek</span>
              </label>
              {gift ? (
                <div className="es-field">
                  <label htmlFor="f-giftnote">Hediye notu</label>
                  <textarea id="f-giftnote" maxLength={300} name="giftNote" rows={3} />
                </div>
              ) : null}
              <label className="es-check es-check--legal" htmlFor="f-contract">
                <input id="f-contract" name="contract" type="checkbox" {...fieldProps("contract")} />
                <span>
                  <a href="/on-bilgilendirme/" rel="noopener" target="_blank">
                    Ön Bilgilendirme Formu
                  </a>{" "}
                  ve{" "}
                  <a href="/mesafeli-satis-sozlesmesi/" rel="noopener" target="_blank">
                    Mesafeli Satış Sözleşmesi
                  </a>
                  'ni okudum, onaylıyorum.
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
                {sending ? "Ödeme hazırlanıyor" : "Ödemeye geç"}
              </button>
              <button className="es-cart__back" onClick={() => setStep("sepet")} type="button">
                Sepete dön
              </button>
            </div>
          </form>
        ) : null}

        {step === "odeme" && pending ? (
          <div className="es-cart__body es-cart__pay">
            {pending.testMode ? <p className="es-cart__test">Test modu: gerçek ödeme alınmaz.</p> : null}
            <p className="es-cart__hint">
              Sipariş {pending.code} · Toplam {formatTL(pending.total)}
            </p>
            <iframe
              className="es-paytr"
              id="paytriframe"
              ref={iframeRef}
              src={`https://www.paytr.com/odeme/guvenli/${pending.iframeToken}`}
              title="PayTR güvenli ödeme"
            />
          </div>
        ) : null}

        {step === "tamam" && done ? (
          <div className="es-cart__body es-cart__done">
            <p className="es-done__label">Sipariş numaranız</p>
            <p className="es-done__code">{done.code}</p>
            {done.confirmed ? (
              <p>Ödemeniz alındı, siparişiniz hazırlanmaya başladı. Kargoya verildiğinde sizi bilgilendireceğiz.</p>
            ) : (
              <p>
                Ödemeniz bankadan onaylanıyor. Onay birkaç dakika içinde sipariş kaydınıza işlenir; bu sayfayı kapatabilirsiniz.
              </p>
            )}
            <p className="es-done__phone">
              Sorularınız için <a href={CONTACT.phoneHref}>{CONTACT.phoneDisplay}</a>
            </p>
            <button className="es-checkout" onClick={close} type="button">
              Kapat
            </button>
          </div>
        ) : null}

        {step === "hata" ? (
          <div className="es-cart__body es-cart__done">
            <p>Ödemeniz tamamlanmadı, kartınızdan tutar çekilmedi. Bilgilerinizi kontrol edip yeniden deneyebilirsiniz.</p>
            <button
              className="es-checkout"
              onClick={() => {
                setPending(null);
                setStep("bilgi");
              }}
              type="button"
            >
              Yeniden dene
            </button>
            <p className="es-done__phone">
              Yardım için <a href={CONTACT.phoneHref}>{CONTACT.phoneDisplay}</a>
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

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
} from "react";

import { createOrder } from "@/lib/api/orders.functions";
import { CONTACT } from "./brand";
import { findVariant, formatTL, gramsLabel } from "./catalog";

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
  setOpen: (open: boolean) => void;
  add: (sku: string, qty?: number) => void;
  setQty: (sku: string, qty: number) => void;
  clear: () => void;
}

const CartContext = createContext<CartApi | null>(null);
const STORAGE_KEY = "eshki-sepet-v1";
const MAX_QTY = 20;

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [open, setOpen] = useState(false);
  const [bump, setBump] = useState(0);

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
    if (!findVariant(sku)) return;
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
    return { lines, count, subtotal, open, bump, setOpen, add, setQty, clear };
  }, [lines, open, bump, add, setQty, clear]);

  return <CartContext.Provider value={api}>{children}</CartContext.Provider>;
}

export function useCart(): CartApi {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}

type Step = "sepet" | "bilgi" | "tamam";
type FieldErrors = Partial<Record<"name" | "phone" | "email" | "city" | "address", string>>;

function validate(form: FormData): FieldErrors {
  const errors: FieldErrors = {};
  const name = String(form.get("name") ?? "").trim();
  const phone = String(form.get("phone") ?? "").replace(/\D/g, "");
  const email = String(form.get("email") ?? "").trim();
  const city = String(form.get("city") ?? "").trim();
  const address = String(form.get("address") ?? "").trim();
  if (name.length < 3) errors.name = "Adınızı ve soyadınızı yazın.";
  if (phone.length < 10 || phone.length > 13) errors.phone = "Size ulaşabileceğimiz bir telefon numarası yazın.";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "E-posta adresini kontrol edin.";
  if (city.length < 2) errors.city = "Şehri yazın.";
  if (address.length < 10) errors.address = "Mahalle, sokak ve kapı numarasıyla açık adresi yazın.";
  return errors;
}

export function CartDrawer() {
  const cart = useCart();
  const [step, setStep] = useState<Step>("sepet");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [gift, setGift] = useState(false);
  const [sending, setSending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [done, setDone] = useState<{ code: string; subtotal: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (!open && step === "tamam") {
      const id = window.setTimeout(() => {
        setStep("sepet");
        setDone(null);
      }, 600);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [open, step]);

  const close = () => setOpen(false);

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
      const result = await createOrder({
        data: {
          customer: {
            name: String(form.get("name") ?? ""),
            phone: String(form.get("phone") ?? ""),
            email: String(form.get("email") ?? ""),
            city: String(form.get("city") ?? ""),
            address: String(form.get("address") ?? ""),
            note: String(form.get("note") ?? ""),
            gift,
            giftNote: gift ? String(form.get("giftNote") ?? "") : "",
          },
          items: cart.lines,
          website: String(form.get("website") ?? ""),
        },
      });
      setDone({ code: result.code, subtotal: result.subtotal });
      cart.clear();
      setGift(false);
      setStep("tamam");
    } catch {
      setServerError(
        `Siparişiniz şu anda iletilemedi. Lütfen yeniden deneyin ya da ${CONTACT.phoneDisplay} numarasını arayın.`,
      );
    } finally {
      setSending(false);
    }
  }

  const fieldProps = (key: keyof FieldErrors) => ({
    "aria-invalid": errors[key] ? ("true" as const) : ("false" as const),
    "aria-describedby": errors[key] ? `hata-${key}` : undefined,
  });

  return (
    <div className="es-cart" data-open={open ? "true" : "false"} inert={!open}>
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
            {step === "sepet" ? "Sepetiniz" : step === "bilgi" ? "Teslimat bilgileri" : "Teşekkür ederiz"}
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
                        <p className="es-line__meta">{gramsLabel(v.grams)}</p>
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
            <div className="es-cart__sum">
              <span>Ara toplam</span>
              <strong>{formatTL(cart.subtotal)}</strong>
            </div>
            <p className="es-cart__hint">
              Fiyatlara KDV dahildir. Kargo ücreti alıcıya aittir. Ödeme ve teslimat, satış ekibimizin onay aramasında netleşir.
            </p>
            <button className="es-checkout" onClick={() => setStep("bilgi")} type="button">
              Siparişi tamamla
            </button>
          </div>
        ) : null}

        {step === "bilgi" ? (
          <form className="es-cart__form" noValidate onSubmit={onSubmit}>
            <div className="es-cart__body">
              <div className="es-field">
                <label htmlFor="f-name">Ad soyad</label>
                <input autoComplete="name" id="f-name" name="name" type="text" {...fieldProps("name")} />
                {errors.name ? <p className="es-field__err" id="hata-name">{errors.name}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-phone">Cep telefonu</label>
                <input autoComplete="tel" id="f-phone" inputMode="tel" name="phone" placeholder="05xx xxx xx xx" type="tel" {...fieldProps("phone")} />
                {errors.phone ? <p className="es-field__err" id="hata-phone">{errors.phone}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-email">E-posta (isteğe bağlı)</label>
                <input autoComplete="email" id="f-email" inputMode="email" name="email" type="email" {...fieldProps("email")} />
                {errors.email ? <p className="es-field__err" id="hata-email">{errors.email}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-city">Şehir</label>
                <input autoComplete="address-level1" id="f-city" name="city" type="text" {...fieldProps("city")} />
                {errors.city ? <p className="es-field__err" id="hata-city">{errors.city}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-address">Açık adres</label>
                <textarea autoComplete="street-address" id="f-address" name="address" rows={3} {...fieldProps("address")} />
                {errors.address ? <p className="es-field__err" id="hata-address">{errors.address}</p> : null}
              </div>
              <div className="es-field">
                <label htmlFor="f-note">Sipariş notu (isteğe bağlı)</label>
                <textarea id="f-note" name="note" rows={2} />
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
              <div aria-hidden="true" className="es-hp">
                <label htmlFor="f-website">Web sitesi</label>
                <input autoComplete="off" id="f-website" name="website" tabIndex={-1} type="text" />
              </div>
            </div>
            <div className="es-cart__foot">
              <div className="es-cart__sum">
                <span>Ara toplam</span>
                <strong>{formatTL(cart.subtotal)}</strong>
              </div>
              {serverError ? (
                <p className="es-field__err" role="alert">
                  {serverError}
                </p>
              ) : null}
              <button className="es-checkout" disabled={sending || cart.lines.length === 0} type="submit">
                {sending ? "Gönderiliyor" : "Siparişi gönder"}
              </button>
              <button className="es-cart__back" onClick={() => setStep("sepet")} type="button">
                Sepete dön
              </button>
            </div>
          </form>
        ) : null}

        {step === "tamam" && done ? (
          <div className="es-cart__body es-cart__done">
            <p className="es-done__label">Sipariş numaranız</p>
            <p className="es-done__code">{done.code}</p>
            <p>
              Siparişiniz bize ulaştı. Satış ekibimiz tutar ve adres teyidi için kısa süre içinde sizi arayacak.
            </p>
            <p className="es-done__phone">
              Sorularınız için <a href={CONTACT.phoneHref}>{CONTACT.phoneDisplay}</a>
            </p>
            <button className="es-checkout" onClick={close} type="button">
              Kapat
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

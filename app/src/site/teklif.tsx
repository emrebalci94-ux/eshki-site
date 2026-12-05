import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { ApiError, approveQuote, getQuote, payQuote, type PublicQuote } from "@/lib/api/orders.functions";
import { CONTACT } from "./brand";
import { loadResizer } from "./cart";
import { I18nProvider, LANG_STORAGE_KEY, LOCALES, LOCALE_META, isLocale, useI18n, type Locale } from "./i18n";

function errorText(code: string, errors: Record<string, string | ((phone: string) => string)>): string {
  const e = errors[code] ?? errors.generic;
  return typeof e === "function" ? e(CONTACT.phoneDisplay) : e;
}

type Phase = "yukleniyor" | "yok" | "teklif" | "odeme";

/** The quote page is one static page; its language is chosen in the browser (?dil=en or the saved choice). */
export function TeklifPage() {
  const [locale, setLocale] = useState<Locale>("tr");
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("dil");
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    } catch {
      // ignore
    }
    const pick = isLocale(fromUrl) ? fromUrl : isLocale(saved) ? saved : "tr";
    setLocale(pick);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = LOCALE_META[locale].dir;
  }, [locale]);
  const choose = (l: Locale) => {
    setLocale(l);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, l);
    } catch {
      // ignore
    }
  };
  return (
    <I18nProvider locale={locale}>
      <TeklifInner onLocale={choose} />
    </I18nProvider>
  );
}

function QuoteLangs({ onLocale }: { onLocale: (l: Locale) => void }) {
  const { locale, t } = useI18n();
  return (
    <nav aria-label={t.lang.label} className="es-lang-row es-teklif-page__langs">
      {LOCALES.map((l) => (
        <button
          aria-current={l === locale ? "true" : undefined}
          className="es-lang__item"
          key={l}
          lang={l}
          onClick={() => onLocale(l)}
          type="button"
        >
          {LOCALE_META[l].native}
        </button>
      ))}
    </nav>
  );
}

function TeklifInner({ onLocale }: { onLocale: (l: Locale) => void }) {
  const { t, f } = useI18n();
  const T = t.teklif;
  const formatTL = f.tl;
  const dayLabel = f.date;
  const [token, setToken] = useState("");
  const [preview, setPreview] = useState(false);
  const [q, setQ] = useState<PublicQuote | null>(null);
  const [phase, setPhase] = useState<Phase>("yukleniyor");
  const [method, setMethod] = useState<"kart" | "havale">("kart");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [iframeToken, setIframeToken] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const load = useCallback(async (t: string, pv: boolean) => {
    try {
      const res = await getQuote(t, pv);
      setQ(res);
      setPhase("teklif");
      if (!res.cardReady && res.havaleReady) setMethod("havale");
      return res;
    } catch {
      setPhase("yok");
      return null;
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("t") ?? "";
    const pv = params.get("onizleme") === "1";
    setToken(t);
    setPreview(pv);
    if (!/^[a-f0-9]{32}$/.test(t)) {
      setPhase("yok");
      return;
    }
    void load(t, pv);
  }, [load]);

  // Ödeme ekranı açıkken sonucu sunucudan takip et.
  useEffect(() => {
    if (phase !== "odeme" || !iframeToken) return undefined;
    let stopped = false;
    let timer = 0;
    const check = async () => {
      if (stopped) return;
      try {
        const res = await getQuote(token);
        if (res.payment === "odendi" || res.payment === "basarisiz") {
          setQ(res);
          setIframeToken(null);
          setPhase("teklif");
          return;
        }
      } catch {
        // geçici hata: tekrar denenir
      }
      timer = window.setTimeout(check, 3000);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const msg = event.data as { source?: string } | null;
      if (msg?.source === "eshki-paytr") {
        window.clearTimeout(timer);
        timer = window.setTimeout(check, 1200);
      }
    };
    window.addEventListener("message", onMessage);
    timer = window.setTimeout(check, 5000);
    void loadResizer().then(() => {
      if (window.iFrameResize && iframeRef.current) window.iFrameResize({}, iframeRef.current);
    });
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
  }, [phase, iframeToken, token]);

  async function onApprove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    if (!f.get("accept")) {
      setError(T.tickBox);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await approveQuote({
        t: token,
        name: String(f.get("name") ?? "").trim(),
        email: String(f.get("email") ?? "").trim(),
        billing: {
          unvan: String(f.get("unvan") ?? "").trim(),
          vergiDairesi: String(f.get("vergiDairesi") ?? "").trim(),
          vergiNo: String(f.get("vergiNo") ?? "").replace(/\s/g, ""),
          adres: String(f.get("adres") ?? "").trim(),
        },
        method,
        accept: true,
      });
      setQ(res);
      if (res.iframeToken) {
        setIframeToken(res.iframeToken);
        setPhase("odeme");
      }
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      const reason = e instanceof ApiError && e.reason ? ` (${e.reason})` : "";
      setError(errorText(code, T.errors) + reason);
      if (code === "ALREADY_DONE") void load(token, false);
    } finally {
      setBusy(false);
    }
  }

  async function onPay() {
    setBusy(true);
    setError(null);
    try {
      const res = await payQuote(token);
      setQ(res);
      if (res.iframeToken) {
        setIframeToken(res.iframeToken);
        setPhase("odeme");
      }
    } catch (e) {
      const reason = e instanceof ApiError && e.reason ? ` (${e.reason})` : "";
      setError(`${T.payFailed}${reason}`);
    } finally {
      setBusy(false);
    }
  }

  if (phase === "yukleniyor") {
    return (
      <main className="es-teklif-page">
        <p className="es-teklif-page__msg">{T.loading}</p>
      </main>
    );
  }
  if (phase === "yok" || !q) {
    return (
      <main className="es-teklif-page">
        <div className="es-teklif-page__doc">
          <p className="es-teklif-page__brand">Eshki</p>
          <h1>{T.notFoundTitle}</h1>
          <p>{T.notFoundText(CONTACT.phoneDisplay)}</p>
        </div>
      </main>
    );
  }

  const seller = q.seller ?? {};
  const canApprove = q.status === "gonderildi" && !q.expired && !preview;

  return (
    <main className="es-teklif-page">
      <QuoteLangs onLocale={onLocale} />
      {preview ? <p className="es-teklif-page__preview">{T.preview}</p> : null}
      <article className="es-teklif-page__doc">
        <header className="es-teklif-page__head">
          <div>
            <p className="es-teklif-page__brand">Eshki</p>
            <p className="es-teklif-page__muted">{seller.unvan}</p>
            <p className="es-teklif-page__muted">{seller.adres}</p>
            <p className="es-teklif-page__muted">
              <span dir="ltr">{seller.telefon}</span> · {seller.eposta} · {T.tax}: {seller.vergi}
            </p>
          </div>
          <div className="es-teklif-page__meta">
            <h1>{T.title}</h1>
            <p>{q.quoteNo}</p>
            <p className="es-teklif-page__muted">
              {T.date}: {dayLabel(q.createdAt)}
            </p>
            <p className="es-teklif-page__muted">
              {T.validity}: {dayLabel(q.validUntil)}
            </p>
          </div>
        </header>
        <section className="es-teklif-page__to">
          <p className="es-teklif-page__cap">{T.dear}</p>
          <p>
            <strong>{q.company}</strong>
          </p>
          <p>{q.contactName}</p>
        </section>
        <table className="es-teklif-page__table">
          <thead>
            <tr>
              <th>{T.item}</th>
              <th className="r">{T.qty}</th>
              <th className="r">{T.unitPrice}</th>
              <th className="r">{T.vat}</th>
              <th className="r">{T.amount}</th>
            </tr>
          </thead>
          <tbody>
            {q.lines.map((l, i) => (
              <tr key={i}>
                <td>{l.name}</td>
                <td className="r">{f.int(l.qty)}</td>
                <td className="r">{formatTL(l.unit)}</td>
                <td className="r">{f.pct(l.kdv)}</td>
                <td className="r">{formatTL(l.unit * l.qty)}</td>
              </tr>
            ))}
            {q.shipping > 0 ? (
              <tr>
                <td>{T.shipping}</td>
                <td className="r">1</td>
                <td className="r">{formatTL(q.shipping)}</td>
                <td className="r">{f.pct(q.shippingKdv)}</td>
                <td className="r">{formatTL(q.shipping)}</td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>{T.subtotal}</td>
              <td className="r">{formatTL(q.subtotal)}</td>
            </tr>
            {q.kdvBreakdown.map((k) => (
              <tr key={k.rate}>
                <td colSpan={4}>
                  {T.vatRow(k.rate)} <span className="es-teklif-page__muted">{T.vatBase(formatTL(k.base))}</span>
                </td>
                <td className="r">{formatTL(k.kdv)}</td>
              </tr>
            ))}
            <tr className="total">
              <td colSpan={4}>{T.grandTotal}</td>
              <td className="r">{formatTL(q.total)}</td>
            </tr>
          </tfoot>
        </table>
        {q.note ? <p className="es-teklif-page__note">{q.note}</p> : null}
        <p className="es-teklif-page__muted es-teklif-page__small">
          {T.validUntil(dayLabel(q.validUntil))}
        </p>
        <div className="es-teklif-page__print">
          <button className="es-panel__btn" onClick={() => window.print()} type="button">
            {T.print}
          </button>
        </div>
      </article>

      <section className="es-teklif-page__action">
        {q.status === "odendi" || q.payment === "odendi" ? (
          <div className="es-teklif-page__done">
            <h2>{T.thanks}</h2>
            <p>{T.paidText}</p>
          </div>
        ) : q.status === "iptal" ? (
          <p className="es-teklif-page__msg">{T.cancelled(CONTACT.phoneDisplay)}</p>
        ) : q.expired ? (
          <p className="es-teklif-page__msg">{T.expiredText(CONTACT.phoneDisplay)}</p>
        ) : q.status === "onaylandi" && q.paymentMethod === "havale" ? (
          <div className="es-teklif-page__done">
            <h2>{T.approved}</h2>
            <p>{T.transferText}</p>
            {q.bank ? (
              <dl className="es-teklif-page__bank">
                <dt>{T.bank}</dt>
                <dd>{q.bank.bank}</dd>
                <dt>{T.holder}</dt>
                <dd>{q.bank.holder}</dd>
                <dt>IBAN</dt>
                <dd className="es-num" dir="ltr">
                  {q.bank.iban.replace(/(.{4})/g, "$1 ").trim()}
                </dd>
                <dt>{T.amount}</dt>
                <dd>{formatTL(q.total)}</dd>
                <dt>{T.reference}</dt>
                <dd>{q.quoteNo}</dd>
              </dl>
            ) : null}
            <p className="es-teklif-page__muted">{T.transferAfter}</p>
          </div>
        ) : phase === "odeme" && iframeToken ? (
          <div className="es-teklif-page__pay">
            <h2>{T.cardPay(formatTL(q.total))}</h2>
            {q.testMode ? <p className="es-teklif-page__muted">{T.testMode}</p> : null}
            <iframe
              className="es-teklif-page__iframe"
              id="paytriframe"
              ref={iframeRef}
              src={`https://www.paytr.com/odeme/guvenli/${iframeToken}`}
              title={t.cart.paytrTitle}
            />
          </div>
        ) : q.status === "onaylandi" && q.paymentMethod === "kart" ? (
          <div className="es-teklif-page__done">
            <h2>{T.approved}</h2>
            <p>
              {q.payment === "basarisiz" ? T.lastFailed : ""}
              {T.continueCard}
            </p>
            <button className="es-checkout" disabled={busy} onClick={() => void onPay()} type="button">
              {busy ? T.opening : T.payByCard(formatTL(q.total))}
            </button>
            {error ? <p className="es-field__err">{error}</p> : null}
          </div>
        ) : canApprove ? (
          <form className="es-teklif-page__form" onSubmit={onApprove}>
            <h2>{T.approveTitle}</h2>
            <p className="es-teklif-page__muted">{T.invoiceNote}</p>
            <div className="es-teklif-page__fields">
              <div className="es-field">
                <label htmlFor="t-name">{T.approverName}</label>
                <input autoComplete="name" defaultValue={q.contactName} id="t-name" name="name" required type="text" />
              </div>
              <div className="es-field">
                <label htmlFor="t-email">{T.email}</label>
                <input autoComplete="email" defaultValue={q.email} dir="ltr" id="t-email" name="email" required type="email" />
              </div>
              <div className="es-field es-teklif-page__wide">
                <label htmlFor="t-unvan">{T.invoiceTitle}</label>
                <input defaultValue={q.company} id="t-unvan" name="unvan" required type="text" />
              </div>
              <div className="es-field">
                <label htmlFor="t-vd">{T.taxOffice}</label>
                <input id="t-vd" name="vergiDairesi" required type="text" />
              </div>
              <div className="es-field">
                <label htmlFor="t-vn">{T.taxNo}</label>
                <input id="t-vn" inputMode="numeric" maxLength={11} name="vergiNo" required type="text" />
              </div>
              <div className="es-field es-teklif-page__wide">
                <label htmlFor="t-adres">{T.invoiceAddress}</label>
                <textarea id="t-adres" name="adres" required rows={3} />
              </div>
            </div>
            <fieldset className="es-teklif-page__methods">
              <legend>{T.method}</legend>
              {q.cardReady ? (
                <label className="es-check">
                  <input checked={method === "kart"} name="method" onChange={() => setMethod("kart")} type="radio" />
                  <span>{T.methodCard}</span>
                </label>
              ) : null}
              {q.havaleReady ? (
                <label className="es-check">
                  <input checked={method === "havale"} name="method" onChange={() => setMethod("havale")} type="radio" />
                  <span>{T.methodTransfer}</span>
                </label>
              ) : null}
            </fieldset>
            <label className="es-check">
              <input name="accept" type="checkbox" />
              <span>
                {T.acceptText(q.quoteNo, formatTL(q.total))}
              </span>
            </label>
            {error ? (
              <p className="es-field__err" role="alert">
                {error}
              </p>
            ) : null}
            <button className="es-checkout" disabled={busy} type="submit">
              {busy ? t.common.sending : method === "kart" ? T.approveAndPay : T.approve}
            </button>
          </form>
        ) : preview ? null : (
          <p className="es-teklif-page__msg">
            {T.contactLine} <span dir="ltr">{CONTACT.phoneDisplay}</span> · {CONTACT.email}
          </p>
        )}
      </section>
    </main>
  );
}

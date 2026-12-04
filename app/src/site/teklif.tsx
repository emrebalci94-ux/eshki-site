import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { ApiError, approveQuote, getQuote, payQuote, type PublicQuote } from "@/lib/api/orders.functions";
import { CONTACT } from "./brand";
import { loadResizer } from "./cart";
import { formatTL } from "./catalog";

function dayLabel(ymd: string): string {
  const d = new Date(`${ymd.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? ymd : d.toLocaleDateString("tr-TR", { dateStyle: "long" });
}

const ERRORS: Record<string, string> = {
  INVALID_EMAIL: "E-posta adresini kontrol edin; Türkçe karakter kullanmayın.",
  INVALID_TAX_NO: "Vergi numarası 10, T.C. kimlik numarası 11 haneli olmalı.",
  EXPIRED: "Bu teklifin geçerlilik süresi dolmuş. Güncel teklif için bizi arayın.",
  ALREADY_DONE: "Bu teklif zaten onaylanmış.",
  HAVALE_NOT_CONFIGURED: "Havale bilgileri henüz eklenmedi; lütfen kartla ödeyin ya da bizi arayın.",
  PAYMENT_NOT_CONFIGURED: "Kartla ödeme şu anda kapalı; lütfen havaleyi seçin ya da bizi arayın.",
  INVALID: "Lütfen tüm alanları doldurun.",
};

type Phase = "yukleniyor" | "yok" | "teklif" | "odeme";

export function TeklifPage() {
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
      setError("Onaylamak için kutucuğu işaretleyin.");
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
      setError((ERRORS[code] ?? `İşlem şu anda tamamlanamadı. Lütfen yeniden deneyin ya da ${CONTACT.phoneDisplay} numarasını arayın.`) + reason);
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
      setError(`Ödeme başlatılamadı.${reason}`);
    } finally {
      setBusy(false);
    }
  }

  if (phase === "yukleniyor") {
    return (
      <main className="es-teklif-page">
        <p className="es-teklif-page__msg">Teklif yükleniyor…</p>
      </main>
    );
  }
  if (phase === "yok" || !q) {
    return (
      <main className="es-teklif-page">
        <div className="es-teklif-page__doc">
          <p className="es-teklif-page__brand">Eshki</p>
          <h1>Teklif bulunamadı</h1>
          <p>Bağlantı eksik ya da teklif geri çekilmiş olabilir. Lütfen bize ulaşın: {CONTACT.phoneDisplay}</p>
        </div>
      </main>
    );
  }

  const seller = q.seller ?? {};
  const canApprove = q.status === "gonderildi" && !q.expired && !preview;

  return (
    <main className="es-teklif-page">
      {preview ? <p className="es-teklif-page__preview">Önizleme · firma bu sayfayı teklif gönderildikten sonra görür</p> : null}
      <article className="es-teklif-page__doc">
        <header className="es-teklif-page__head">
          <div>
            <p className="es-teklif-page__brand">Eshki</p>
            <p className="es-teklif-page__muted">{seller.unvan}</p>
            <p className="es-teklif-page__muted">{seller.adres}</p>
            <p className="es-teklif-page__muted">
              {seller.telefon} · {seller.eposta} · Vergi: {seller.vergi}
            </p>
          </div>
          <div className="es-teklif-page__meta">
            <h1>Fiyat teklifi</h1>
            <p>{q.quoteNo}</p>
            <p className="es-teklif-page__muted">Tarih: {dayLabel(q.createdAt)}</p>
            <p className="es-teklif-page__muted">Geçerlilik: {dayLabel(q.validUntil)}</p>
          </div>
        </header>
        <section className="es-teklif-page__to">
          <p className="es-teklif-page__cap">Sayın</p>
          <p>
            <strong>{q.company}</strong>
          </p>
          <p>{q.contactName}</p>
        </section>
        <table className="es-teklif-page__table">
          <thead>
            <tr>
              <th>Kalem</th>
              <th className="r">Adet</th>
              <th className="r">Birim fiyat</th>
              <th className="r">KDV</th>
              <th className="r">Tutar</th>
            </tr>
          </thead>
          <tbody>
            {q.lines.map((l, i) => (
              <tr key={i}>
                <td>{l.name}</td>
                <td className="r">{l.qty.toLocaleString("tr-TR")}</td>
                <td className="r">{formatTL(l.unit)}</td>
                <td className="r">%{l.kdv}</td>
                <td className="r">{formatTL(l.unit * l.qty)}</td>
              </tr>
            ))}
            {q.shipping > 0 ? (
              <tr>
                <td>Kargo / teslimat</td>
                <td className="r">1</td>
                <td className="r">{formatTL(q.shipping)}</td>
                <td className="r">%{q.shippingKdv}</td>
                <td className="r">{formatTL(q.shipping)}</td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>Ara toplam (KDV hariç)</td>
              <td className="r">{formatTL(q.subtotal)}</td>
            </tr>
            {q.kdvBreakdown.map((k) => (
              <tr key={k.rate}>
                <td colSpan={4}>
                  KDV %{k.rate} <span className="es-teklif-page__muted">(matrah {formatTL(k.base)})</span>
                </td>
                <td className="r">{formatTL(k.kdv)}</td>
              </tr>
            ))}
            <tr className="total">
              <td colSpan={4}>Genel toplam</td>
              <td className="r">{formatTL(q.total)}</td>
            </tr>
          </tfoot>
        </table>
        {q.note ? <p className="es-teklif-page__note">{q.note}</p> : null}
        <p className="es-teklif-page__muted es-teklif-page__small">
          Bu teklif {dayLabel(q.validUntil)} tarihine kadar geçerlidir. Teslim takvimi, tasarım ve ödeme onayından sonra kesinleşir.
        </p>
        <div className="es-teklif-page__print">
          <button className="es-panel__btn" onClick={() => window.print()} type="button">
            Yazdır / PDF olarak kaydet
          </button>
        </div>
      </article>

      <section className="es-teklif-page__action">
        {q.status === "odendi" || q.payment === "odendi" ? (
          <div className="es-teklif-page__done">
            <h2>Teşekkür ederiz</h2>
            <p>Ödemeniz alındı. Üretim ve teslim planını paylaşmak için kısa süre içinde sizinle iletişime geçeceğiz.</p>
          </div>
        ) : q.status === "iptal" ? (
          <p className="es-teklif-page__msg">Bu teklif geri çekildi. Güncel teklif için {CONTACT.phoneDisplay} numarasını arayabilirsiniz.</p>
        ) : q.expired ? (
          <p className="es-teklif-page__msg">Bu teklifin geçerlilik süresi doldu. Güncel teklif için {CONTACT.phoneDisplay} numarasını arayabilirsiniz.</p>
        ) : q.status === "onaylandi" && q.paymentMethod === "havale" ? (
          <div className="es-teklif-page__done">
            <h2>Teklif onaylandı</h2>
            <p>Ödemeyi aşağıdaki hesaba havale/EFT ile yapabilirsiniz. Açıklama kısmına teklif numarasını yazmanız yeterli.</p>
            {q.bank ? (
              <dl className="es-teklif-page__bank">
                <dt>Banka</dt>
                <dd>{q.bank.bank}</dd>
                <dt>Hesap adı</dt>
                <dd>{q.bank.holder}</dd>
                <dt>IBAN</dt>
                <dd className="es-num">{q.bank.iban.replace(/(.{4})/g, "$1 ").trim()}</dd>
                <dt>Tutar</dt>
                <dd>{formatTL(q.total)}</dd>
                <dt>Açıklama</dt>
                <dd>{q.quoteNo}</dd>
              </dl>
            ) : null}
            <p className="es-teklif-page__muted">Ödemeniz hesabımıza geçince size e-postayla bilgi vereceğiz.</p>
          </div>
        ) : phase === "odeme" && iframeToken ? (
          <div className="es-teklif-page__pay">
            <h2>Kartla ödeme · {formatTL(q.total)}</h2>
            {q.testMode ? <p className="es-teklif-page__muted">Test modu: kartınızdan gerçek tutar çekilmez.</p> : null}
            <iframe
              className="es-teklif-page__iframe"
              id="paytriframe"
              ref={iframeRef}
              src={`https://www.paytr.com/odeme/guvenli/${iframeToken}`}
              title="PayTR güvenli ödeme"
            />
          </div>
        ) : q.status === "onaylandi" && q.paymentMethod === "kart" ? (
          <div className="es-teklif-page__done">
            <h2>Teklif onaylandı</h2>
            <p>
              {q.payment === "basarisiz" ? "Son ödeme denemesi tamamlanmadı. " : ""}Kartla ödemeyi tamamlamak için devam edin.
            </p>
            <button className="es-checkout" disabled={busy} onClick={() => void onPay()} type="button">
              {busy ? "Açılıyor" : `Kartla öde · ${formatTL(q.total)}`}
            </button>
            {error ? <p className="es-field__err">{error}</p> : null}
          </div>
        ) : canApprove ? (
          <form className="es-teklif-page__form" onSubmit={onApprove}>
            <h2>Teklifi onaylayın</h2>
            <p className="es-teklif-page__muted">Fatura bu bilgilerle kesilir.</p>
            <div className="es-teklif-page__fields">
              <div className="es-field">
                <label htmlFor="t-name">Onaylayan ad soyad</label>
                <input autoComplete="name" defaultValue={q.contactName} id="t-name" name="name" required type="text" />
              </div>
              <div className="es-field">
                <label htmlFor="t-email">E-posta</label>
                <input autoComplete="email" defaultValue={q.email} id="t-email" name="email" required type="email" />
              </div>
              <div className="es-field es-teklif-page__wide">
                <label htmlFor="t-unvan">Fatura ünvanı</label>
                <input defaultValue={q.company} id="t-unvan" name="unvan" required type="text" />
              </div>
              <div className="es-field">
                <label htmlFor="t-vd">Vergi dairesi</label>
                <input id="t-vd" name="vergiDairesi" required type="text" />
              </div>
              <div className="es-field">
                <label htmlFor="t-vn">Vergi no / T.C. kimlik no</label>
                <input id="t-vn" inputMode="numeric" maxLength={11} name="vergiNo" required type="text" />
              </div>
              <div className="es-field es-teklif-page__wide">
                <label htmlFor="t-adres">Fatura adresi</label>
                <textarea id="t-adres" name="adres" required rows={3} />
              </div>
            </div>
            <fieldset className="es-teklif-page__methods">
              <legend>Ödeme yöntemi</legend>
              {q.cardReady ? (
                <label className="es-check">
                  <input checked={method === "kart"} name="method" onChange={() => setMethod("kart")} type="radio" />
                  <span>Kredi / banka kartı (PayTR güvencesiyle, hemen)</span>
                </label>
              ) : null}
              {q.havaleReady ? (
                <label className="es-check">
                  <input checked={method === "havale"} name="method" onChange={() => setMethod("havale")} type="radio" />
                  <span>Havale / EFT (hesap bilgileri onaydan sonra gösterilir)</span>
                </label>
              ) : null}
            </fieldset>
            <label className="es-check">
              <input name="accept" type="checkbox" />
              <span>
                {q.quoteNo} numaralı teklifi, {formatTL(q.total)} (KDV dahil) tutar ve yukarıdaki koşullarla onaylıyorum.
              </span>
            </label>
            {error ? (
              <p className="es-field__err" role="alert">
                {error}
              </p>
            ) : null}
            <button className="es-checkout" disabled={busy} type="submit">
              {busy ? "Gönderiliyor" : method === "kart" ? "Onayla ve kartla öde" : "Onayla"}
            </button>
          </form>
        ) : preview ? null : (
          <p className="es-teklif-page__msg">Sorularınız için {CONTACT.phoneDisplay} · {CONTACT.email}</p>
        )}
      </section>
    </main>
  );
}

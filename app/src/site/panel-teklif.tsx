import { useEffect, useMemo, useState } from "react";

import {
  adminGetSettings,
  adminQuoteAction,
  adminSaveQuote,
  adminSendQuote,
  type AdminQuote,
  type AdminRequest,
  type QuoteLine,
  type QuoteStatus,
} from "@/lib/api/orders.functions";
import { ALL_VARIANTS, formatTL, KDV_RATE } from "./catalog";
import { KISISEL_SECENEKLERI } from "./kurumsal-options";
import { formatDate } from "./panel-utils";

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  taslak: "Taslak",
  gonderildi: "Gönderildi",
  onaylandi: "Onaylandı",
  odendi: "Ödendi",
  iptal: "İptal",
};

function addDays(days: number): string {
  return new Date(Date.now() + 3 * 3600 * 1000 + days * 86400000).toISOString().slice(0, 10);
}

function dayLabel(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00`);
  return Number.isNaN(d.getTime()) ? ymd : d.toLocaleDateString("tr-TR", { dateStyle: "long" });
}

function netOf(sku: string): number {
  const v = ALL_VARIANTS.find((x) => x.sku === sku);
  return v ? Math.round((v.price / (1 + KDV_RATE)) * 100) / 100 : 0;
}

/** Talepteki adet aralığından başlangıç adedi. */
function startQty(range: string): number {
  const m = range.match(/\d+/);
  return m ? Number(m[0]) : 50;
}

function suggestLines(r: AdminRequest): QuoteLine[] {
  const qty = startQty(r.quantity);
  const lines: QuoteLine[] = [];
  if (r.products.includes("Nar Şişe") || r.products.length === 0 || r.products.includes("Henüz karar vermedim")) {
    lines.push({ name: "Eshki Nar Şişe 380 g", qty, unit: netOf("NAR-380") });
  }
  if (r.products.includes("Klasik Şişe")) lines.push({ name: "Eshki Klasik Şişe 685 g", qty, unit: netOf("KLS-685") });
  for (const c of r.customizations) lines.push({ name: c, qty, unit: 0 });
  return lines;
}

const NAME_SUGGESTIONS = [
  ...ALL_VARIANTS.map((v) => `Eshki ${v.lineName} ${v.grams.toLocaleString("tr-TR")} g`),
  ...KISISEL_SECENEKLERI,
  "Hediye kutusu",
  "Tasarım bedeli",
];

function num(text: string): number {
  const t = text.trim();
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : Number.NaN;
}

interface Draft {
  lines: { name: string; qty: string; unit: string }[];
  kdvRate: string;
  shipping: string;
  validUntil: string;
  note: string;
}

function toDraft(q: AdminQuote | null, r: AdminRequest, kdv: number): Draft {
  const lines = q ? q.lines : suggestLines(r);
  return {
    lines: lines.map((l) => ({ name: l.name, qty: String(l.qty), unit: l.unit.toFixed(2).replace(".", ",") })),
    kdvRate: String(q ? q.kdvRate : kdv),
    shipping: (q ? q.shipping : 0).toFixed(2).replace(".", ","),
    validUntil: q ? q.validUntil : addDays(15),
    note:
      q?.note ??
      "Fiyatlara kutu ve kişiselleştirme dahildir. Teslim süresi, tasarım onayından sonra ortalama 7–10 iş günüdür.",
  };
}

function QuoteEditor({
  request: r,
  quote,
  panelKey,
  onDone,
  onCancel,
}: {
  request: AdminRequest;
  quote: AdminQuote | null;
  panelKey: string;
  onDone: (q: AdminQuote, msg: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    adminGetSettings({ data: { key: panelKey } })
      .then((s) => alive && setDraft(toDraft(quote, r, s.ok ? s.kurumsalKdv : 10)))
      .catch(() => alive && setDraft(toDraft(quote, r, 10)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totals = useMemo(() => {
    if (!draft) return null;
    let net = 0;
    let bad = false;
    for (const l of draft.lines) {
      const q = Number.parseInt(l.qty, 10);
      const u = num(l.unit);
      if (!l.name.trim() || !(q > 0) || !(u >= 0)) bad = true;
      else net += Math.round(u * 100) * q;
    }
    const ship = num(draft.shipping);
    const rate = Number.parseInt(draft.kdvRate, 10);
    if (!(ship >= 0) || !(rate >= 0 && rate <= 30) || draft.lines.length === 0) bad = true;
    net += Math.round((ship >= 0 ? ship : 0) * 100);
    const kdv = Math.round((net * (rate >= 0 ? rate : 0)) / 100);
    return { bad, net: net / 100, kdv: kdv / 100, total: (net + kdv) / 100 };
  }, [draft]);

  if (!draft || !totals) return <p className="es-panel__empty">Teklif hazırlanıyor…</p>;

  function setLine(i: number, patch: Partial<Draft["lines"][number]>) {
    setDraft((d) => (d ? { ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) } : d));
  }

  async function save(send: boolean) {
    if (!draft || totals?.bad) {
      setError("Her satırda ürün adı, adet ve fiyat olmalı.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await adminSaveQuote({
        data: {
          key: panelKey,
          code: r.code,
          id: quote?.id,
          lines: draft.lines.map((l) => ({ name: l.name.trim(), qty: Number.parseInt(l.qty, 10), unit: Math.round(num(l.unit) * 100) / 100 })),
          kdvRate: Number.parseInt(draft.kdvRate, 10),
          shipping: Math.round(num(draft.shipping) * 100) / 100,
          validUntil: draft.validUntil,
          note: draft.note.trim(),
        },
      });
      if (!res.ok) throw new Error("fail");
      if (send) {
        const sent = await adminSendQuote({ data: { key: panelKey, id: res.quote.id } });
        onDone(sent.quote, sent.mailed ? `Teklif ${r.email} adresine gönderildi.` : "Teklif kaydedildi ama e-posta gönderilemedi; linki kopyalayıp iletebilirsiniz.");
      } else {
        onDone(res.quote, "Taslak kaydedildi.");
      }
    } catch (e) {
      setError(e instanceof Error && e.message === "LOCKED" ? "Bu teklif onaylanmış; artık değiştirilemez." : "Kaydedilemedi. Satırları kontrol edin.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="es-teklif-ed">
      <p className="es-ship__title">{quote ? `${quote.quoteNo} düzenle` : "Yeni teklif"}</p>
      <datalist id="teklif-urunler">
        {NAME_SUGGESTIONS.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <div className="es-teklif-ed__lines">
        <div className="es-teklif-ed__head" aria-hidden="true">
          <span>Kalem</span>
          <span>Adet</span>
          <span>Birim (KDV hariç)</span>
          <span>Tutar</span>
          <span />
        </div>
        {draft.lines.map((l, i) => {
          const q = Number.parseInt(l.qty, 10);
          const u = num(l.unit);
          return (
            <div className="es-teklif-ed__row" key={i}>
              <input aria-label="Kalem" list="teklif-urunler" onChange={(e) => setLine(i, { name: e.target.value })} value={l.name} />
              <input aria-label="Adet" inputMode="numeric" onChange={(e) => setLine(i, { qty: e.target.value })} value={l.qty} />
              <input aria-label="Birim fiyat" inputMode="decimal" onChange={(e) => setLine(i, { unit: e.target.value })} value={l.unit} />
              <span className="es-num">{q > 0 && u >= 0 ? formatTL(q * u) : "—"}</span>
              <button
                aria-label="Satırı sil"
                className="es-panel__link"
                onClick={() => setDraft((d) => (d ? { ...d, lines: d.lines.filter((_, j) => j !== i) } : d))}
                type="button"
              >
                Sil
              </button>
            </div>
          );
        })}
        <button
          className="es-panel__btn"
          onClick={() => setDraft((d) => (d ? { ...d, lines: [...d.lines, { name: "", qty: d.lines[0]?.qty ?? "1", unit: "0,00" }] } : d))}
          type="button"
        >
          + Satır ekle
        </button>
      </div>
      <div className="es-teklif-ed__grid">
        <div className="es-field">
          <label htmlFor={`tk-ship-${r.code}`}>Kargo (KDV hariç, TL)</label>
          <input id={`tk-ship-${r.code}`} inputMode="decimal" onChange={(e) => setDraft({ ...draft, shipping: e.target.value })} value={draft.shipping} />
        </div>
        <div className="es-field">
          <label htmlFor={`tk-kdv-${r.code}`}>KDV %</label>
          <input id={`tk-kdv-${r.code}`} inputMode="numeric" onChange={(e) => setDraft({ ...draft, kdvRate: e.target.value })} value={draft.kdvRate} />
        </div>
        <div className="es-field">
          <label htmlFor={`tk-valid-${r.code}`}>Geçerlilik</label>
          <input id={`tk-valid-${r.code}`} onChange={(e) => setDraft({ ...draft, validUntil: e.target.value })} type="date" value={draft.validUntil} />
        </div>
      </div>
      <div className="es-field">
        <label htmlFor={`tk-note-${r.code}`}>Teklif notu (firmaya görünür)</label>
        <textarea id={`tk-note-${r.code}`} onChange={(e) => setDraft({ ...draft, note: e.target.value })} rows={3} value={draft.note} />
      </div>
      <dl className="es-teklif-ed__sum">
        <dt>Ara toplam</dt>
        <dd>{formatTL(totals.net)}</dd>
        <dt>KDV</dt>
        <dd>{formatTL(totals.kdv)}</dd>
        <dt>Genel toplam</dt>
        <dd>
          <strong>{formatTL(totals.total)}</strong>
        </dd>
      </dl>
      {error ? (
        <p className="es-field__err" role="alert">
          {error}
        </p>
      ) : null}
      <div className="es-detay__print">
        <button className="es-panel__btn es-panel__btn--gold" disabled={busy} onClick={() => void save(true)} type="button">
          {busy ? "Kaydediliyor" : quote?.status === "gonderildi" ? "Kaydet ve yeniden gönder" : "Kaydet ve firmaya gönder"}
        </button>
        <button className="es-panel__btn" disabled={busy} onClick={() => void save(false)} type="button">
          {quote?.status === "gonderildi" ? "Sadece kaydet" : "Taslak kaydet"}
        </button>
        <button className="es-panel__link" onClick={onCancel} type="button">
          Vazgeç
        </button>
      </div>
    </div>
  );
}

export function TeklifBolumu({
  request: r,
  panelKey,
  onChanged,
}: {
  request: AdminRequest;
  panelKey: string;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<AdminQuote | "yeni" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  async function act(q: AdminQuote, op: "havale_geldi" | "iptal" | "sil") {
    const ask =
      op === "havale_geldi"
        ? `${q.quoteNo} için ${formatTL(q.total)} havale hesabınıza geldi mi?`
        : op === "iptal"
          ? `${q.quoteNo} iptal edilsin mi? Firma artık onaylayamaz.`
          : `${q.quoteNo} taslağı silinsin mi?`;
    if (!window.confirm(ask)) return;
    try {
      const res = await adminQuoteAction({ data: { key: panelKey, id: q.id, op } });
      setMsg(res.ok ? (op === "havale_geldi" ? "Ödeme alındı olarak işaretlendi; firmaya teşekkür e-postası gitti." : "Güncellendi.") : "Yapılamadı.");
    } catch {
      setMsg("Yapılamadı.");
    }
    onChanged();
  }

  async function send(q: AdminQuote) {
    try {
      const res = await adminSendQuote({ data: { key: panelKey, id: q.id } });
      setMsg(res.mailed ? `Teklif ${r.email} adresine gönderildi.` : "E-posta gönderilemedi; linki kopyalayıp iletebilirsiniz.");
    } catch {
      setMsg("Gönderilemedi.");
    }
    onChanged();
  }

  async function copy(q: AdminQuote) {
    try {
      await navigator.clipboard.writeText(q.url);
      setCopied(q.id);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      window.prompt("Teklif linki", q.url);
    }
  }

  return (
    <section className="es-kurumsal-bolum">
      <h3 className="es-ship__title">Teklifler</h3>
      {r.quotes.length === 0 && !editing ? <p className="es-panel__muted">Henüz teklif yok.</p> : null}
      <div className="es-teklifler">
        {r.quotes.map((q) => (
          <article className="es-teklif" data-status={q.status} key={q.id}>
            <header>
              <strong>{q.quoteNo}</strong>
              <span className="es-teklif__status" data-status={q.status}>
                {QUOTE_STATUS_LABEL[q.status]}
                {q.testPayment ? " · test" : ""}
              </span>
              <span className="es-num">{formatTL(q.total)}</span>
            </header>
            <p className="es-panel__muted">
              {q.lines.map((l) => `${l.qty} × ${l.name}`).join(" · ")}
            </p>
            <p className="es-panel__muted">
              {q.sentAt ? `Gönderildi ${formatDate(q.sentAt)}` : `Oluşturuldu ${formatDate(q.createdAt)}`}
              {q.viewedAt ? ` · firma açtı ${formatDate(q.viewedAt)}` : q.sentAt ? " · henüz açılmadı" : ""}
              {` · geçerlilik ${dayLabel(q.validUntil)}`}
            </p>
            {q.approvedAt ? (
              <p>
                {q.approverName} {formatDate(q.approvedAt)} tarihinde onayladı ·{" "}
                {q.paymentMethod === "havale" ? "havale/EFT ile ödeyecek" : "kartla ödeme"}
                {q.billing ? (
                  <span className="es-panel__muted">
                    <br />
                    Fatura: {q.billing.unvan} · {q.billing.vergiDairesi} / {q.billing.vergiNo} · {q.billing.adres}
                    {q.billing.email ? ` · ${q.billing.email}` : ""}
                  </span>
                ) : null}
              </p>
            ) : null}
            {q.paidAt ? <p className="es-panel__pay" data-pay="odendi">Ödendi · {formatDate(q.paidAt)}</p> : null}
            {q.status === "onaylandi" && q.paymentMethod === "kart" && q.payment !== "odendi" ? (
              <p className="es-panel__muted">Kart ödemesi {q.payment === "basarisiz" ? `başarısız (${q.failedReason})` : "bekleniyor"}.</p>
            ) : null}
            <div className="es-detay__print">
              {q.status === "taslak" ? (
                <>
                  <button className="es-panel__btn es-panel__btn--gold" onClick={() => void send(q)} type="button">
                    Firmaya gönder
                  </button>
                  <button className="es-panel__btn" onClick={() => setEditing(q)} type="button">
                    Düzenle
                  </button>
                  <a className="es-panel__btn" href={`${q.url}&onizleme=1`} rel="noreferrer" target="_blank">
                    Önizle
                  </a>
                  <button className="es-panel__link" onClick={() => void act(q, "sil")} type="button">
                    Sil
                  </button>
                </>
              ) : null}
              {q.status === "gonderildi" ? (
                <>
                  <button className="es-panel__btn" onClick={() => setEditing(q)} type="button">
                    Düzenle
                  </button>
                  <button className="es-panel__btn" onClick={() => void send(q)} type="button">
                    Tekrar gönder
                  </button>
                </>
              ) : null}
              {q.status !== "taslak" ? (
                <>
                  <a className="es-panel__btn" href={q.url} rel="noreferrer" target="_blank">
                    Teklif sayfası
                  </a>
                  <button className="es-panel__btn" onClick={() => void copy(q)} type="button">
                    {copied === q.id ? "Kopyalandı" : "Linki kopyala"}
                  </button>
                </>
              ) : null}
              {q.status === "onaylandi" && q.paymentMethod === "havale" ? (
                <button className="es-panel__btn es-panel__btn--gold" onClick={() => void act(q, "havale_geldi")} type="button">
                  Havale geldi
                </button>
              ) : null}
              {q.status === "gonderildi" || q.status === "onaylandi" ? (
                <button className="es-panel__link" onClick={() => void act(q, "iptal")} type="button">
                  İptal et
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </div>
      {msg ? (
        <p className="es-panel__msg" role="status">
          {msg}
        </p>
      ) : null}
      {editing ? (
        <QuoteEditor
          key={editing === "yeni" ? "yeni" : editing.id}
          onCancel={() => setEditing(null)}
          onDone={(_, m) => {
            setEditing(null);
            setMsg(m);
            onChanged();
          }}
          panelKey={panelKey}
          quote={editing === "yeni" ? null : editing}
          request={r}
        />
      ) : (
        <button className="es-panel__btn es-panel__btn--gold" onClick={() => setEditing("yeni")} type="button">
          + Teklif hazırla
        </button>
      )}
    </section>
  );
}

import { Fragment, useMemo, useState, type FormEvent } from "react";

import {
  adminAddNote,
  adminDeleteNote,
  adminGetRequestFile,
  adminSetFollowUp,
  adminSetRequestStatus,
  type AdminRequest,
} from "@/lib/api/orders.functions";
import { TALEP_DURUMLARI, type TalepDurumu } from "./kurumsal-options";
import { TeklifBolumu } from "./panel-teklif";
import { istRanges } from "./panel-utils";

const LANG_NAMES: Record<string, string> = { en: "İngilizce", ar: "Arapça", it: "İtalyanca", fr: "Fransızca" };

/** Takip zamanı gelmiş (bugün ya da geçmiş) ve henüz kapanmamış talep. */
export function followUpDue(r: AdminRequest, today = istRanges().today): boolean {
  return Boolean(r.followUp) && r.followUp <= today && r.status !== "anlasildi" && r.status !== "kapandi";
}

function plusDays(n: number): string {
  return new Date(Date.now() + 3 * 3600 * 1000 + n * 86400000).toISOString().slice(0, 10);
}

function NotlarTakip({ request: r, panelKey, onChanged }: { request: AdminRequest; panelKey: string; onChanged: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      await adminAddNote({ data: { key: panelKey, code: r.code, text: text.trim() } });
      setText("");
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function follow(date: string) {
    await adminSetFollowUp({ data: { key: panelKey, code: r.code, date } }).catch(() => undefined);
    onChanged();
  }

  async function remove(id: number) {
    if (!window.confirm("Bu not silinsin mi?")) return;
    await adminDeleteNote({ data: { key: panelKey, id } }).catch(() => undefined);
    onChanged();
  }

  const due = followUpDue(r);
  return (
    <section className="es-kurumsal-bolum">
      <h3 className="es-ship__title">Notlar ve takip</h3>
      <div className="es-takip" data-due={due}>
        <label htmlFor={`fu-${r.code}`}>Tekrar ara / takip tarihi</label>
        <input id={`fu-${r.code}`} onChange={(e) => void follow(e.target.value)} type="date" value={r.followUp} />
        <button className="es-panel__btn" onClick={() => void follow(plusDays(1))} type="button">
          Yarın
        </button>
        <button className="es-panel__btn" onClick={() => void follow(plusDays(3))} type="button">
          3 gün
        </button>
        <button className="es-panel__btn" onClick={() => void follow(plusDays(7))} type="button">
          1 hafta
        </button>
        {r.followUp ? (
          <button className="es-panel__link" onClick={() => void follow("")} type="button">
            Kaldır
          </button>
        ) : null}
        {due ? <span className="es-takip__due">Takip zamanı geldi</span> : null}
      </div>
      {r.notes.length > 0 ? (
        <ul className="es-notlar">
          {r.notes.map((n) => (
            <li key={n.id}>
              <span className="es-panel__muted">{formatDate(n.at)}</span>
              <p className="es-panel__msgtext">{n.text}</p>
              <button className="es-panel__link" onClick={() => void remove(n.id)} type="button">
                Sil
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form className="es-notlar__form" onSubmit={add}>
        <label className="es-sr" htmlFor={`not-${r.code}`}>
          Not ekle
        </label>
        <textarea
          id={`not-${r.code}`}
          onChange={(e) => setText(e.target.value)}
          placeholder="Görüşme notu: ör. 'Ahmet Bey'le konuşuldu, logo dosyası gelecek, 300 adet 380 g istiyorlar.'"
          rows={2}
          value={text}
        />
        <button className="es-panel__btn" disabled={busy || !text.trim()} type="submit">
          Not ekle
        </button>
      </form>
    </section>
  );
}

const PREVIEWABLE = new Set(["image/png", "image/jpeg", "image/webp"]);

function formatDate(value: string): string {
  const d = new Date(`${value.replace(" ", "T")}Z`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short" });
}

function formatDay(value: string): string {
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("tr-TR", { dateStyle: "long" });
}

function b64ToBlob(data: string, type: string): Blob {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

function RequestFiles({ panelKey, request }: { panelKey: string; request: AdminRequest }) {
  const [previews, setPreviews] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  async function fetchFile(index: number) {
    setBusy(index);
    setFailed(false);
    try {
      const res = await adminGetRequestFile({ data: { key: panelKey, code: request.code, index } });
      if (!res.ok) {
        setFailed(true);
        return null;
      }
      return res;
    } catch {
      setFailed(true);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function preview(index: number) {
    const res = await fetchFile(index);
    if (res) setPreviews((p) => ({ ...p, [index]: `data:${res.type};base64,${res.data}` }));
  }

  async function download(index: number) {
    const res = await fetchFile(index);
    if (!res) return;
    const url = URL.createObjectURL(b64ToBlob(res.data, "application/octet-stream"));
    const a = document.createElement("a");
    a.href = url;
    a.download = res.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  if (request.files.length === 0) return <dd>Dosya eklenmedi</dd>;
  return (
    <dd>
      <div className="es-panel__files">
        {request.files.map((f, i) => (
          <div className="es-panel__file" key={`${f.name}-${i}`}>
            {previews[i] ? <img alt={f.name} src={previews[i]} /> : null}
            <span>{f.name}</span>
            <div className="es-panel__actions">
              {PREVIEWABLE.has(f.type) && !previews[i] ? (
                <button className="es-panel__btn" disabled={busy === i} onClick={() => void preview(i)} type="button">
                  Göster
                </button>
              ) : null}
              <button className="es-panel__btn" disabled={busy === i} onClick={() => void download(i)} type="button">
                {busy === i ? "Açılıyor" : "İndir"}
              </button>
            </div>
          </div>
        ))}
      </div>
      {failed ? <p className="es-panel__msg">Dosya şu anda açılamadı. Lütfen yeniden deneyin.</p> : null}
    </dd>
  );
}

export function KurumsalTalepler({
  panelKey,
  requests,
  onChange,
  onReload,
}: {
  panelKey: string;
  requests: AdminRequest[];
  onChange: (code: string, status: TalepDurumu) => void;
  onReload: () => void;
}) {
  const [filter, setFilter] = useState<TalepDurumu | "hepsi" | "takip">("hepsi");
  const [openCode, setOpenCode] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map: Record<string, number> = { hepsi: requests.length, takip: 0 };
    for (const r of requests) {
      map[r.status] = (map[r.status] ?? 0) + 1;
      if (followUpDue(r)) map.takip += 1;
    }
    return map;
  }, [requests]);

  const visible =
    filter === "hepsi"
      ? requests
      : filter === "takip"
        ? requests.filter((r) => followUpDue(r) || r.code === openCode)
        : requests.filter((r) => r.status === filter || r.code === openCode);

  async function change(code: string, status: TalepDurumu) {
    onChange(code, status);
    try {
      const res = await adminSetRequestStatus({ data: { key: panelKey, code, status } });
      if (!res.ok) onReload();
    } catch {
      onReload();
    }
  }

  return (
    <>
      <div aria-label="Duruma göre filtrele" className="es-tabs es-panel__filters" role="radiogroup">
        {[{ id: "hepsi" as const, label: "Hepsi" }, { id: "takip" as const, label: "Takip zamanı" }, ...TALEP_DURUMLARI].map((s) => (
          <button
            aria-checked={filter === s.id}
            className="es-tab"
            key={s.id}
            onClick={() => setFilter(s.id)}
            role="radio"
            type="button"
          >
            {s.label}
            <small>{counts[s.id] ?? 0}</small>
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <p className="es-panel__empty">Bu durumda kurumsal talep yok. Yeni talepler geldikçe burada listelenir.</p>
      ) : (
        <div className="es-panel__table">
          <table>
            <thead>
              <tr>
                <th scope="col">Kod</th>
                <th scope="col">Tarih</th>
                <th scope="col">Firma</th>
                <th scope="col">Yetkili</th>
                <th scope="col">Adet</th>
                <th scope="col">Takip</th>
                <th scope="col">Durum</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <Fragment key={r.code}>
                  <tr data-status={r.status}>
                    <td>
                      <button
                        aria-expanded={openCode === r.code}
                        className="es-panel__code"
                        onClick={() => setOpenCode(openCode === r.code ? null : r.code)}
                        type="button"
                      >
                        {r.code}
                      </button>
                    </td>
                    <td>{formatDate(r.createdAt)}</td>
                    <td>
                      {r.company}
                      {r.files.length > 0 ? <span className="es-panel__gift">{r.files.length} dosya</span> : null}
                    </td>
                    <td>{r.contactName}</td>
                    <td>{r.quantity}</td>
                    <td>
                      {r.followUp ? (
                        <span className={followUpDue(r) ? "es-takip__due" : "es-panel__muted"}>{formatDay(r.followUp)}</span>
                      ) : (
                        <span className="es-panel__muted">—</span>
                      )}
                      {r.quotes.length > 0 ? <span className="es-panel__gift">{r.quotes.length} teklif</span> : null}
                    </td>
                    <td>
                      <label className="es-sr" htmlFor={`kt-${r.code}`}>
                        {r.code} durumu
                      </label>
                      <select
                        className="es-panel__select"
                        id={`kt-${r.code}`}
                        onChange={(e) => void change(r.code, e.target.value as TalepDurumu)}
                        value={r.status}
                      >
                        {TALEP_DURUMLARI.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                  {openCode === r.code ? (
                    <tr className="es-panel__detail">
                      <td colSpan={7}>
                        <dl className="es-meta">
                          <dt>Telefon</dt>
                          <dd>
                            <a href={`tel:${r.phone.replace(/\s/g, "")}`}>{r.phone}</a>
                          </dd>
                          <dt>E-posta</dt>
                          <dd>
                            <a href={`mailto:${r.email}`}>{r.email}</a>
                          </dd>
                          {r.role ? (
                            <>
                              <dt>Görevi</dt>
                              <dd>{r.role}</dd>
                            </>
                          ) : null}
                          {r.city ? (
                            <>
                              <dt>Şehir</dt>
                              <dd>{r.city}</dd>
                            </>
                          ) : null}
                          <dt>Şişe ve gramaj</dt>
                          <dd>{r.products.length > 0 ? r.products.join(", ") : "Belirtilmedi"}</dd>
                          <dt>Kişiselleştirme</dt>
                          <dd>{r.customizations.length > 0 ? r.customizations.join(", ") : "Belirtilmedi"}</dd>
                          {r.occasions && r.occasions.length > 0 ? (
                            <>
                              <dt>Vesile</dt>
                              <dd>{r.occasions.join(", ")}</dd>
                            </>
                          ) : null}
                          {r.lang && r.lang !== "tr" ? (
                            <>
                              <dt>Form dili</dt>
                              <dd>{LANG_NAMES[r.lang] ?? r.lang.toUpperCase()} · bu dilde iletişim kurun</dd>
                            </>
                          ) : null}
                          {r.deadline ? (
                            <>
                              <dt>Teslim tarihi</dt>
                              <dd>{formatDay(r.deadline)}</dd>
                            </>
                          ) : null}
                          {r.message ? (
                            <>
                              <dt>Ayrıntılar</dt>
                              <dd className="es-panel__msgtext">{r.message}</dd>
                            </>
                          ) : null}
                          <dt>Dosyalar</dt>
                          <RequestFiles panelKey={panelKey} request={r} />
                        </dl>
                        <div className="es-kurumsal-detay">
                          <NotlarTakip onChanged={onReload} panelKey={panelKey} request={r} />
                          <TeklifBolumu onChanged={onReload} panelKey={panelKey} request={r} />
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

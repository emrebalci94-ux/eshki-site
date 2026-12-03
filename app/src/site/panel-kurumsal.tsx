import { Fragment, useMemo, useState } from "react";

import { adminGetRequestFile, adminSetRequestStatus, type AdminRequest } from "@/lib/api/orders.functions";
import { TALEP_DURUMLARI, type TalepDurumu } from "./kurumsal-options";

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
  const [filter, setFilter] = useState<TalepDurumu | "hepsi">("hepsi");
  const [openCode, setOpenCode] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map: Record<string, number> = { hepsi: requests.length };
    for (const r of requests) map[r.status] = (map[r.status] ?? 0) + 1;
    return map;
  }, [requests]);

  const visible = filter === "hepsi" ? requests : requests.filter((r) => r.status === filter);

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
        {[{ id: "hepsi" as const, label: "Hepsi" }, ...TALEP_DURUMLARI].map((s) => (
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
                      <td colSpan={6}>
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
                          <dt>Şişe</dt>
                          <dd>{r.products.length > 0 ? r.products.join(", ") : "Belirtilmedi"}</dd>
                          <dt>Kişiselleştirme</dt>
                          <dd>{r.customizations.length > 0 ? r.customizations.join(", ") : "Belirtilmedi"}</dd>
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

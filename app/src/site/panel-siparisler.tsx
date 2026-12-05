import { Fragment, useEffect, useMemo, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";

import {
  adminSetStatus,
  adminShipOrder,
  CARGO_COMPANIES,
  type AdminOrder,
  type CargoCompany,
  type OrderStatus,
} from "@/lib/api/orders.functions";
import { formatTL } from "./catalog";

const LANG_NAMES: Record<string, string> = { en: "İngilizce", ar: "Arapça", it: "İtalyanca", fr: "Fransızca" };
import { printOrders } from "./panel-print";
import {
  cargoLabel,
  daysAgo,
  downloadCsv,
  formatDate,
  istDay,
  istRanges,
  isPaymentStatus,
  needsPreparing,
  parseUtc,
  PAYMENT_LABEL,
  PAYMENT_TABS,
  STATUS,
  statusLabel,
} from "./panel-utils";

export type OrderFilter = OrderStatus | "hepsi" | "hazirlanacak";
type Range = "hepsi" | "bugun" | "7" | "30" | "ay";

const RANGES: { id: Range; label: string }[] = [
  { id: "hepsi", label: "Tüm zamanlar" },
  { id: "bugun", label: "Bugün" },
  { id: "7", label: "Son 7 gün" },
  { id: "30", label: "Son 30 gün" },
  { id: "ay", label: "Bu ay" },
];

const LAST_CARGO_KEY = "eshki-panel-kargo";

interface Props {
  orders: AdminOrder[];
  setOrders: Dispatch<SetStateAction<AdminOrder[]>>;
  panelKey: string;
  reload: () => void;
  filter: OrderFilter;
  setFilter: (f: OrderFilter) => void;
  openCode: string | null;
  setOpenCode: (code: string | null) => void;
}

function normalize(value: string): string {
  return value.toLocaleLowerCase("tr-TR").replace(/\s+/g, "");
}

function matchesFilter(o: AdminOrder, filter: OrderFilter): boolean {
  if (filter === "hazirlanacak") return needsPreparing(o);
  if (filter === "hepsi") return !isPaymentStatus(o.status);
  return o.status === filter;
}

export function PanelSiparisler({ orders, setOrders, panelKey, reload, filter, setFilter, openCode, setOpenCode }: Props) {
  const [query, setQuery] = useState("");
  const [range, setRange] = useState<Range>("hepsi");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);

  // Özet ekranından bir siparişe gelindiyse onu görünür yap.
  useEffect(() => {
    if (!openCode) return;
    const id = window.setTimeout(() => document.getElementById(`sip-${openCode}`)?.scrollIntoView({ block: "center" }), 80);
    return () => window.clearTimeout(id);
  }, [openCode]);

  const tabs: { id: OrderFilter; label: string }[] = [
    { id: "hazirlanacak", label: "Hazırlanacak" },
    { id: "hepsi", label: "Hepsi" },
    ...STATUS,
    ...PAYMENT_TABS,
  ];

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of tabs) map[t.id] = orders.filter((o) => matchesFilter(o, t.id)).length;
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders]);

  const visible = useMemo(() => {
    const { today, month } = istRanges();
    const start = range === "bugun" ? today : range === "7" ? daysAgo(6) : range === "30" ? daysAgo(29) : range === "ay" ? month : "";
    const q = normalize(query);
    const qDigits = query.replace(/\D/g, "");
    return orders.filter((o) => {
      // Açık sipariş, durumu değişse de (ör. kargoya verildi) listeden kaybolmaz.
      if (o.code === openCode) return true;
      if (!matchesFilter(o, filter)) return false;
      if (start && istDay(parseUtc(o.createdAt)) < start) return false;
      if (!q) return true;
      const hay = normalize(`${o.code} ${o.name} ${o.email} ${o.city} ${o.trackingNo}`);
      if (hay.includes(q)) return true;
      return qDigits.length >= 4 && o.phone.replace(/\D/g, "").includes(qDigits);
    });
  }, [orders, filter, range, query, openCode]);

  const selectedOrders = visible.filter((o) => selected.has(o.code));
  const allSelected = visible.length > 0 && selectedOrders.length === visible.length;

  function toggle(code: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  async function change(code: string, status: OrderStatus) {
    setOrders((prev) => prev.map((o) => (o.code === code ? { ...o, status } : o)));
    try {
      const res = await adminSetStatus({ data: { key: panelKey, code, status } });
      if (!res.ok) reload();
    } catch {
      reload();
    }
  }

  async function bulkPreparing() {
    const targets = selectedOrders.filter((o) => o.status === "yeni");
    for (const o of targets) await change(o.code, "arandi");
    setNotice(`${targets.length} sipariş "Hazırlanıyor" yapıldı.`);
  }

  function print(list: AdminOrder[], kind: "fis" | "etiket") {
    if (!printOrders(list, kind)) {
      setNotice("Yazdırma sayfası açılamadı. Tarayıcı açılır pencereleri engelliyor olabilir; bu site için izin verin.");
    }
  }

  return (
    <div className="es-siparisler">
      <div aria-label="Duruma göre filtrele" className="es-tabs es-panel__filters" role="radiogroup">
        {tabs.map((s) => (
          <button
            aria-checked={filter === s.id}
            className="es-tab"
            key={s.id}
            onClick={() => {
              setFilter(s.id);
              setSelected(new Set());
              setOpenCode(null);
            }}
            role="radio"
            type="button"
          >
            {s.label}
            <small>{counts[s.id] ?? 0}</small>
          </button>
        ))}
      </div>

      <div className="es-siparisler__tools">
        <div className="es-field es-siparisler__search">
          <label className="es-sr" htmlFor="sp-q">
            Sipariş ara
          </label>
          <input
            id="sp-q"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="İsim, telefon, sipariş no, takip no…"
            type="search"
            value={query}
          />
        </div>
        <label className="es-sr" htmlFor="sp-range">
          Tarih aralığı
        </label>
        <select className="es-panel__select" id="sp-range" onChange={(e) => setRange(e.target.value as Range)} value={range}>
          {RANGES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
        <button className="es-panel__btn" disabled={visible.length === 0} onClick={() => downloadCsv(visible)} type="button">
          Excel'e aktar ({visible.length})
        </button>
      </div>

      {selectedOrders.length > 0 ? (
        <div className="es-siparisler__bulk" role="region" aria-label="Seçili siparişler">
          <span>{selectedOrders.length} sipariş seçili</span>
          <button className="es-panel__btn" onClick={() => print(selectedOrders, "etiket")} type="button">
            Etiket yazdır
          </button>
          <button className="es-panel__btn" onClick={() => print(selectedOrders, "fis")} type="button">
            Fiş yazdır
          </button>
          {selectedOrders.some((o) => o.status === "yeni") ? (
            <button className="es-panel__btn" onClick={() => void bulkPreparing()} type="button">
              Hazırlanıyor yap
            </button>
          ) : null}
          <button className="es-panel__btn" onClick={() => downloadCsv(selectedOrders)} type="button">
            Excel'e aktar
          </button>
          <button className="es-panel__link" onClick={() => setSelected(new Set())} type="button">
            Seçimi kaldır
          </button>
        </div>
      ) : null}

      {notice ? (
        <p className="es-panel__msg es-siparisler__notice" role="status">
          {notice}{" "}
          <button className="es-panel__link" onClick={() => setNotice(null)} type="button">
            Tamam
          </button>
        </p>
      ) : null}

      {visible.length === 0 ? (
        <p className="es-panel__empty">
          {query || range !== "hepsi" ? "Aramanıza uyan sipariş yok." : "Bu durumda sipariş yok. Yeni siparişler geldikçe burada listelenir."}
        </p>
      ) : (
        <div className="es-panel__table">
          <table className="es-panel__orders">
            <thead>
              <tr>
                <th scope="col">
                  <label className="es-sr" htmlFor="sp-all">
                    Hepsini seç
                  </label>
                  <input
                    checked={allSelected}
                    id="sp-all"
                    onChange={() => setSelected(allSelected ? new Set() : new Set(visible.map((o) => o.code)))}
                    type="checkbox"
                  />
                </th>
                <th scope="col">Kod</th>
                <th scope="col">Tarih</th>
                <th scope="col">Müşteri</th>
                <th scope="col">Şehir</th>
                <th scope="col">Tutar</th>
                <th scope="col">Ödeme</th>
                <th scope="col">Durum</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((o) => (
                <Fragment key={o.code}>
                  <tr data-open={openCode === o.code} data-status={o.status} id={`sip-${o.code}`}>
                    <td className="es-col-check">
                      <label className="es-sr" htmlFor={`sel-${o.code}`}>
                        {o.code} seç
                      </label>
                      <input checked={selected.has(o.code)} id={`sel-${o.code}`} onChange={() => toggle(o.code)} type="checkbox" />
                    </td>
                    <td data-label="Kod">
                      <button
                        aria-expanded={openCode === o.code}
                        className="es-panel__code"
                        onClick={() => setOpenCode(openCode === o.code ? null : o.code)}
                        type="button"
                      >
                        {o.code}
                      </button>
                    </td>
                    <td data-label="Tarih">{formatDate(o.createdAt)}</td>
                    <td data-label="Müşteri">
                      {o.name}
                      {o.gift ? <span className="es-panel__gift">Hediye</span> : null}
                    </td>
                    <td data-label="Şehir">{o.city}</td>
                    <td className="es-num" data-label="Tutar">
                      {formatTL(o.total)}
                    </td>
                    <td data-label="Ödeme">
                      <span className="es-panel__pay" data-pay={o.payment}>
                        {PAYMENT_LABEL[o.payment] ?? o.payment}
                        {o.testPayment ? " (test)" : ""}
                      </span>
                    </td>
                    <td data-label="Durum">
                      <label className="es-sr" htmlFor={`st-${o.code}`}>
                        {o.code} durumu
                      </label>
                      {isPaymentStatus(o.status) ? (
                        <span className="es-panel__muted" id={`st-${o.code}`}>
                          {statusLabel(o.status)}
                        </span>
                      ) : (
                        <select
                          className="es-panel__select"
                          id={`st-${o.code}`}
                          onChange={(e) => void change(o.code, e.target.value as OrderStatus)}
                          value={o.status}
                        >
                          {STATUS.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                  </tr>
                  {openCode === o.code ? (
                    <tr className="es-panel__detail">
                      <td colSpan={8}>
                        <OrderDetail
                          onPrint={(kind) => print([o], kind)}
                          onShipped={(patch) => setOrders((prev) => prev.map((x) => (x.code === o.code ? { ...x, ...patch } : x)))}
                          order={o}
                          panelKey={panelKey}
                        />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function OrderDetail({
  order: o,
  panelKey,
  onPrint,
  onShipped,
}: {
  order: AdminOrder;
  panelKey: string;
  onPrint: (kind: "fis" | "etiket") => void;
  onShipped: (patch: Partial<AdminOrder>) => void;
}) {
  const canShip = !isPaymentStatus(o.status) && o.status !== "iptal";
  return (
    <div className="es-detay">
      <dl className="es-meta">
        <dt>Telefon</dt>
        <dd>
          <a href={`tel:${o.phone.replace(/\s/g, "")}`}>{o.phone}</a>
          {" · "}
          <a href={`https://wa.me/${whatsappNumber(o.phone)}`} rel="noreferrer" target="_blank">
            WhatsApp
          </a>
        </dd>
        {o.email ? (
          <>
            <dt>E-posta</dt>
            <dd>
              <a href={`mailto:${o.email}`}>{o.email}</a>
            </dd>
          </>
        ) : null}
        <dt>Adres</dt>
        <dd>
          {o.address}, {o.city}
        </dd>
        <dt>Ürünler</dt>
        <dd>
          {o.items.map((it) => (
            <span className="es-panel__item" key={it.sku}>
              {it.qty} × {it.name} ({formatTL(it.total)})
            </span>
          ))}
        </dd>
        {o.shipping > 0 ? (
          <>
            <dt>Kargo ücreti</dt>
            <dd>{formatTL(o.shipping)}</dd>
          </>
        ) : null}
        {o.kdv.length > 0 ? (
          <>
            <dt>KDV dökümü</dt>
            <dd>
              {o.kdv.map((k) => (
                <span className="es-panel__item" key={k.rate}>
                  %{k.rate}: matrah {formatTL(k.base)} · KDV {formatTL(k.kdv)}
                </span>
              ))}
            </dd>
          </>
        ) : null}
        {o.payment !== "yok" ? (
          <>
            <dt>Ödeme</dt>
            <dd>
              {PAYMENT_LABEL[o.payment]}
              {o.paid !== null ? ` · karttan çekilen ${formatTL(o.paid)}` : ""}
              {o.installment && o.installment > 1 ? ` · ${o.installment} taksit` : ""}
              {o.testPayment ? " · test ödemesi" : ""}
              {o.paidAt ? ` · ${formatDate(o.paidAt)}` : ""}
              {o.failedReason ? ` · ${o.failedReason}` : ""}
            </dd>
          </>
        ) : null}
        {o.trackingNo ? (
          <>
            <dt>Kargo</dt>
            <dd>
              {cargoLabel(o.cargoCompany)} · {o.trackingNo}
              {o.trackingUrl ? (
                <>
                  {" · "}
                  <a href={o.trackingUrl} rel="noreferrer" target="_blank">
                    Takip sayfası
                  </a>
                </>
              ) : null}
              {o.shippedAt ? <span className="es-panel__muted"> · {formatDate(o.shippedAt)}</span> : null}
            </dd>
          </>
        ) : null}
        {o.note ? (
          <>
            <dt>Not</dt>
            <dd>{o.note}</dd>
          </>
        ) : null}
        {o.gift ? (
          <>
            <dt>Hediye notu</dt>
            <dd>{o.giftNote || "Not eklenmedi"}</dd>
          </>
        ) : null}
        {o.lang && o.lang !== "tr" ? (
          <>
            <dt>Sipariş dili</dt>
            <dd>{LANG_NAMES[o.lang] ?? o.lang.toUpperCase()} · müşteriyle bu dilde iletişim kurun</dd>
          </>
        ) : null}
        {o.packedAt ? (
          <>
            <dt>Paketleyen</dt>
            <dd>
              {o.packedBy} · {formatDate(o.packedAt)}
            </dd>
          </>
        ) : null}
        {o.events.length > 0 ? (
          <>
            <dt>Geçmiş</dt>
            <dd>
              <ol className="es-gecmis">
                {o.events.map((e, i) => (
                  <li key={i}>
                    {formatDate(e.at)} · <strong>{e.actor}</strong> · {e.detail || e.action}
                  </li>
                ))}
              </ol>
            </dd>
          </>
        ) : null}
      </dl>
      {canShip ? (
        <div className="es-detay__actions">
          <div className="es-detay__print">
            <button className="es-panel__btn" onClick={() => onPrint("etiket")} type="button">
              Kargo etiketi (10x15)
            </button>
            <button className="es-panel__btn" onClick={() => onPrint("fis")} type="button">
              {o.gift ? "Hediye fişi (fiyatsız)" : "Sipariş fişi (A4)"}
            </button>
          </div>
          <ShipForm onShipped={onShipped} order={o} panelKey={panelKey} />
        </div>
      ) : null}
    </div>
  );
}

function whatsappNumber(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (d.startsWith("90")) return d;
  if (d.startsWith("0")) return `9${d}`;
  return `90${d}`;
}

function ShipForm({
  order: o,
  panelKey,
  onShipped,
}: {
  order: AdminOrder;
  panelKey: string;
  onShipped: (patch: Partial<AdminOrder>) => void;
}) {
  const [company, setCompany] = useState<CargoCompany>(() => {
    if (o.cargoCompany) return o.cargoCompany;
    try {
      const last = window.localStorage.getItem(LAST_CARGO_KEY);
      if (last && CARGO_COMPANIES.some((c) => c.id === last)) return last as CargoCompany;
    } catch {
      // ignore
    }
    return "yurtici";
  });
  const [trackingNo, setTrackingNo] = useState(o.trackingNo);
  const [notify, setNotify] = useState(Boolean(o.email));
  const [state, setState] = useState<{ busy: boolean; msg: string | null; ok: boolean }>({ busy: false, msg: null, ok: false });

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const no = trackingNo.trim().replace(/\s+/g, "");
    if (!/^[A-Za-z0-9-]{4,40}$/.test(no)) {
      setState({ busy: false, ok: false, msg: "Takip numarasını kontrol edin (yalnızca harf ve rakam)." });
      return;
    }
    setState({ busy: true, ok: false, msg: null });
    try {
      const res = await adminShipOrder({ data: { key: panelKey, code: o.code, company, trackingNo: no, notify } });
      if (!res.ok) throw new Error("fail");
      try {
        window.localStorage.setItem(LAST_CARGO_KEY, company);
      } catch {
        // ignore
      }
      onShipped({
        status: "kargoda",
        cargoCompany: company,
        trackingNo: no,
        trackingUrl: res.trackingUrl,
        shippedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
      });
      setState({
        busy: false,
        ok: true,
        msg: notify ? (res.mailed ? "Kargoya verildi, müşteriye takip e-postası gönderildi." : "Kargoya verildi; ancak e-posta gönderilemedi.") : "Kargoya verildi.",
      });
    } catch {
      setState({ busy: false, ok: false, msg: "Kaydedilemedi. Lütfen yeniden deneyin." });
    }
  }

  return (
    <form className="es-ship" onSubmit={onSubmit}>
      <p className="es-ship__title">{o.trackingNo ? "Kargo bilgisini düzelt" : "Kargoya ver"}</p>
      <div className="es-ship__row">
        <label className="es-sr" htmlFor={`kf-${o.code}`}>
          Kargo firması
        </label>
        <select className="es-panel__select" id={`kf-${o.code}`} onChange={(e) => setCompany(e.target.value as CargoCompany)} value={company}>
          {CARGO_COMPANIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <label className="es-sr" htmlFor={`kn-${o.code}`}>
          Takip numarası
        </label>
        <input
          autoComplete="off"
          className="es-ship__input"
          id={`kn-${o.code}`}
          onChange={(e) => setTrackingNo(e.target.value)}
          placeholder="Takip numarası"
          type="text"
          value={trackingNo}
        />
        <button className="es-panel__btn es-panel__btn--gold" disabled={state.busy} type="submit">
          {state.busy ? "Kaydediliyor" : "Kaydet"}
        </button>
      </div>
      {o.email ? (
        <label className="es-check" htmlFor={`kmail-${o.code}`}>
          <input checked={notify} id={`kmail-${o.code}`} onChange={(e) => setNotify(e.target.checked)} type="checkbox" />
          <span>Müşteriye takip linkli e-posta gönder</span>
        </label>
      ) : null}
      {state.msg ? (
        <p className={state.ok ? "es-panel__msg" : "es-field__err"} role="status">
          {state.msg}
        </p>
      ) : null}
    </form>
  );
}

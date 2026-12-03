import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

import {
  adminListOrders,
  adminListRequests,
  adminSetStatus,
  adminSetupPassword,
  type AdminOrder,
  type AdminRequest,
  type OrderStatus,
} from "@/lib/api/orders.functions";
import { formatTL } from "./catalog";
import { KurumsalTalepler } from "./panel-kurumsal";

const STATUS: { id: OrderStatus; label: string }[] = [
  { id: "yeni", label: "Yeni" },
  { id: "arandi", label: "Arandı" },
  { id: "kargoda", label: "Kargoda" },
  { id: "teslim", label: "Teslim edildi" },
  { id: "iptal", label: "İptal" },
];

const SESSION_KEY = "eshki-panel-key";
type View = "giris" | "yukleniyor" | "ok" | "unset" | "denied" | "nodb";

function formatDate(value: string): string {
  const d = new Date(`${value.replace(" ", "T")}Z`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short" });
}

export function AdminPanel() {
  const [key, setKey] = useState("");
  const [view, setView] = useState<View>("giris");
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [filter, setFilter] = useState<OrderStatus | "hepsi">("hepsi");
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [section, setSection] = useState<"siparis" | "kurumsal">("siparis");
  const [requests, setRequests] = useState<AdminRequest[]>([]);

  const load = useCallback(async (k: string) => {
    setView("yukleniyor");
    try {
      const res = await adminListOrders({ data: { key: k } });
      if (res.state === "ok") {
        setOrders(res.orders);
        try {
          const req = await adminListRequests({ data: { key: k } });
          setRequests(req.state === "ok" ? req.requests : []);
        } catch {
          setRequests([]);
        }
        setView("ok");
        try {
          window.sessionStorage.setItem(SESSION_KEY, k);
        } catch {
          // ignore
        }
      } else {
        setView(res.state);
      }
    } catch {
      setView("denied");
    }
  }, []);

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(SESSION_KEY);
      if (stored) {
        setKey(stored);
        void load(stored);
        return;
      }
    } catch {
      // ignore
    }
    adminListOrders({ data: { key: "" } })
      .then((res) => {
        if (res.state === "unset" || res.state === "nodb") setView(res.state);
      })
      .catch(() => undefined);
  }, [load]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { hepsi: orders.length };
    for (const o of orders) map[o.status] = (map[o.status] ?? 0) + 1;
    return map;
  }, [orders]);

  const visible = filter === "hepsi" ? orders : orders.filter((o) => o.status === filter);

  async function change(code: string, status: OrderStatus) {
    setOrders((prev) => prev.map((o) => (o.code === code ? { ...o, status } : o)));
    try {
      const res = await adminSetStatus({ data: { key, code, status } });
      if (!res.ok) void load(key);
    } catch {
      void load(key);
    }
  }

  function onLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load(key);
  }

  async function onSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const first = String(form.get("pw1") ?? "");
    const second = String(form.get("pw2") ?? "");
    if (first.length < 8) {
      setSetupError("Şifre en az 8 karakter olmalı.");
      return;
    }
    if (first !== second) {
      setSetupError("İki şifre birbirini tutmuyor.");
      return;
    }
    setSetupError(null);
    try {
      const res = await adminSetupPassword({ data: { password: first } });
      if (res.ok || res.reason === "exists") {
        setKey(first);
        void load(first);
      } else {
        setSetupError("Sipariş veritabanına şu anda ulaşılamıyor.");
      }
    } catch {
      setSetupError("Şifre kaydedilemedi. Lütfen yeniden deneyin.");
    }
  }

  function logout() {
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    setKey("");
    setOrders([]);
    setRequests([]);
    setView("giris");
  }

  if (view === "unset") {
    return (
      <main className="es-panel es-panel--login">
        <form className="es-panel__login" onSubmit={onSetup}>
          <p className="es-wordmark">Eshki</p>
          <h1 className="es-h3">Panel şifresini belirleyin</h1>
          <p className="es-panel__msg">
            Bu panel için henüz şifre yok. Belirlediğiniz şifre yalnızca bir kez kurulur; sonraki girişlerde bu şifreyle
            açılır.
          </p>
          <div className="es-field">
            <label htmlFor="p-pw1">Yeni şifre (en az 8 karakter)</label>
            <input autoComplete="new-password" id="p-pw1" minLength={8} name="pw1" type="password" />
          </div>
          <div className="es-field">
            <label htmlFor="p-pw2">Şifre tekrar</label>
            <input autoComplete="new-password" id="p-pw2" minLength={8} name="pw2" type="password" />
          </div>
          {setupError ? (
            <p className="es-field__err" role="alert">
              {setupError}
            </p>
          ) : null}
          <button className="es-checkout" type="submit">
            Şifreyi kaydet
          </button>
        </form>
      </main>
    );
  }

  if (view !== "ok") {
    return (
      <main className="es-panel es-panel--login">
        <form className="es-panel__login" onSubmit={onLogin}>
          <p className="es-wordmark">Eshki</p>
          <h1 className="es-h3">Sipariş paneli</h1>
          {view === "denied" ? <p className="es-panel__msg">Şifre doğru değil.</p> : null}
          {view === "nodb" ? <p className="es-panel__msg">Sipariş veritabanına şu anda ulaşılamıyor.</p> : null}
          <div className="es-field">
            <label htmlFor="p-key">Şifre</label>
            <input
              autoComplete="current-password"
              id="p-key"
              name="key"
              onChange={(e) => setKey(e.target.value)}
              type="password"
              value={key}
            />
          </div>
          <button className="es-checkout" disabled={view === "yukleniyor" || key.length === 0} type="submit">
            {view === "yukleniyor" ? "Açılıyor" : "Giriş yap"}
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="es-panel">
      <header className="es-panel__head es-wrap">
        <div>
          <p className="es-wordmark">Eshki</p>
          <h1 className="es-sr">Panel</h1>
          <div className="es-panel__switch">
            <button aria-pressed={section === "siparis"} onClick={() => setSection("siparis")} type="button">
              Siparişler<small>{orders.filter((o) => o.status === "yeni").length || ""}</small>
            </button>
            <button aria-pressed={section === "kurumsal"} onClick={() => setSection("kurumsal")} type="button">
              Kurumsal talepler<small>{requests.filter((r) => r.status === "yeni").length || ""}</small>
            </button>
          </div>
        </div>
        <div className="es-panel__actions">
          <button className="es-panel__btn" onClick={() => void load(key)} type="button">
            Yenile
          </button>
          <button className="es-panel__btn" onClick={logout} type="button">
            Çıkış
          </button>
        </div>
      </header>
      {section === "kurumsal" ? (
        <div className="es-wrap">
          <KurumsalTalepler
            onChange={(code, status) => setRequests((prev) => prev.map((r) => (r.code === code ? { ...r, status } : r)))}
            onReload={() => void load(key)}
            panelKey={key}
            requests={requests}
          />
        </div>
      ) : (
      <div className="es-wrap">
        <div aria-label="Duruma göre filtrele" className="es-tabs es-panel__filters" role="radiogroup">
          {[{ id: "hepsi" as const, label: "Hepsi" }, ...STATUS].map((s) => (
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
          <p className="es-panel__empty">Bu durumda sipariş yok. Yeni siparişler geldikçe burada listelenir.</p>
        ) : (
          <div className="es-panel__table">
            <table>
              <thead>
                <tr>
                  <th scope="col">Kod</th>
                  <th scope="col">Tarih</th>
                  <th scope="col">Müşteri</th>
                  <th scope="col">Şehir</th>
                  <th scope="col">Tutar</th>
                  <th scope="col">Durum</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((o) => (
                  <Fragment key={o.code}>
                    <tr data-status={o.status}>
                      <td>
                        <button
                          aria-expanded={openCode === o.code}
                          className="es-panel__code"
                          onClick={() => setOpenCode(openCode === o.code ? null : o.code)}
                          type="button"
                        >
                          {o.code}
                        </button>
                      </td>
                      <td>{formatDate(o.createdAt)}</td>
                      <td>
                        {o.name}
                        {o.gift ? <span className="es-panel__gift">Hediye</span> : null}
                      </td>
                      <td>{o.city}</td>
                      <td className="es-num">{formatTL(o.subtotal)}</td>
                      <td>
                        <label className="es-sr" htmlFor={`st-${o.code}`}>
                          {o.code} durumu
                        </label>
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
                      </td>
                    </tr>
                    {openCode === o.code ? (
                      <tr className="es-panel__detail">
                        <td colSpan={6}>
                          <dl className="es-meta">
                            <dt>Telefon</dt>
                            <dd>
                              <a href={`tel:${o.phone.replace(/\s/g, "")}`}>{o.phone}</a>
                            </dd>
                            {o.email ? (
                              <>
                                <dt>E-posta</dt>
                                <dd>{o.email}</dd>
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
      </div>
      )}
    </main>
  );
}

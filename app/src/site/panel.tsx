import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import {
  adminListOrders,
  adminListRequests,
  adminSetupPassword,
  type AdminOrder,
  type AdminRequest,
} from "@/lib/api/orders.functions";
import { PanelAyarlar } from "./panel-ayarlar";
import { PanelDepoEkibi } from "./panel-depo-ekibi";
import { followUpDue, KurumsalTalepler } from "./panel-kurumsal";
import { PanelOzet } from "./panel-ozet";
import { PanelSiparisler, type OrderFilter } from "./panel-siparisler";
import { PanelUrunler } from "./panel-urunler";
import { needsPreparing } from "./panel-utils";

type Section = "ozet" | "siparis" | "kurumsal" | "urunler" | "ayarlar";
const REFRESH_MS = 60000;

const SESSION_KEY = "eshki-panel-key";
type View = "giris" | "yukleniyor" | "ok" | "unset" | "denied" | "nodb";

export function AdminPanel() {
  const [key, setKey] = useState("");
  const [view, setView] = useState<View>("giris");
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [filter, setFilter] = useState<OrderFilter>("hazirlanacak");
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [section, setSection] = useState<Section>("ozet");
  const [requests, setRequests] = useState<AdminRequest[]>([]);
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);
  const viewRef = useRef<View>("giris");
  viewRef.current = view;

  const load = useCallback(async (k: string, quiet = false) => {
    if (!quiet) setView("yukleniyor");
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
        setRefreshedAt(new Date());
        try {
          window.sessionStorage.setItem(SESSION_KEY, k);
        } catch {
          // ignore
        }
      } else if (!quiet) {
        setView(res.state);
      }
    } catch {
      if (!quiet) setView("denied");
    }
  }, []);

  // Panel açıkken siparişler dakikada bir sessizce yenilenir.
  useEffect(() => {
    if (view !== "ok" || !key) return undefined;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible" && viewRef.current === "ok") void load(key, true);
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [view, key, load]);

  const prepareCount = useMemo(() => orders.filter(needsPreparing).length, [orders]);

  useEffect(() => {
    document.title = prepareCount > 0 && view === "ok" ? `(${prepareCount}) Sipariş paneli | Eshki` : "Sipariş paneli | Eshki";
  }, [prepareCount, view]);

  function go(next: OrderFilter, code?: string) {
    setFilter(next);
    setOpenCode(code ?? null);
    setSection("siparis");
  }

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

  const sections: { id: Section; label: string; badge?: number }[] = [
    { id: "ozet", label: "Özet" },
    { id: "siparis", label: "Siparişler", badge: prepareCount },
    { id: "kurumsal", label: "Kurumsal", badge: requests.filter((r) => r.status === "yeni" || followUpDue(r)).length },
    { id: "urunler", label: "Ürünler" },
    { id: "ayarlar", label: "Ayarlar" },
  ];

  return (
    <main className="es-panel">
      <header className="es-panel__head es-wrap">
        <div className="es-panel__brand">
          <p className="es-wordmark">Eshki</p>
          <h1 className="es-sr">Panel</h1>
          <p className="es-panel__muted">
            {refreshedAt ? `Güncellendi ${refreshedAt.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}` : ""}
          </p>
        </div>
        <div className="es-panel__actions">
          <button className="es-panel__btn" onClick={() => void load(key, true)} type="button">
            Yenile
          </button>
          <button className="es-panel__btn" onClick={logout} type="button">
            Çıkış
          </button>
        </div>
        <nav aria-label="Panel bölümleri" className="es-panel__switch">
          {sections.map((s) => (
            <button aria-pressed={section === s.id} key={s.id} onClick={() => setSection(s.id)} type="button">
              {s.label}
              {s.badge ? <small>{s.badge}</small> : null}
            </button>
          ))}
        </nav>
      </header>
      <div className="es-wrap">
        {section === "ozet" ? (
          <PanelOzet onGo={go} onKurumsal={() => setSection("kurumsal")} orders={orders} requests={requests} />
        ) : section === "siparis" ? (
          <PanelSiparisler
            filter={filter}
            openCode={openCode}
            orders={orders}
            panelKey={key}
            reload={() => void load(key, true)}
            setFilter={setFilter}
            setOpenCode={setOpenCode}
            setOrders={setOrders}
          />
        ) : section === "kurumsal" ? (
          <KurumsalTalepler
            onChange={(code, status) => setRequests((prev) => prev.map((r) => (r.code === code ? { ...r, status } : r)))}
            onReload={() => void load(key, true)}
            panelKey={key}
            requests={requests}
          />
        ) : section === "urunler" ? (
          <PanelUrunler panelKey={key} />
        ) : (
          <>
            <PanelAyarlar panelKey={key} />
            <PanelDepoEkibi panelKey={key} />
          </>
        )}
      </div>
    </main>
  );
}

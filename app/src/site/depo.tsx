import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

import { ApiError, CARGO_COMPANIES, depoApi, type CargoCompany, type DepoJob } from "@/lib/api/orders.functions";
import { printJobs, type PrintJob } from "./panel-print";
import { formatDate } from "./panel-utils";

const TOKEN_KEY = "eshki-depo-token";
const CHECK_KEY = "eshki-depo-tik";
const LAST_CARGO_KEY = "eshki-panel-kargo";
const REFRESH_MS = 60000;

type Tab = "hazirla" | "kargo" | "gitti";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

function tabOf(j: DepoJob): Tab {
  if (j.status === "kargoda") return "gitti";
  return j.packedAt ? "kargo" : "hazirla";
}

function toPrint(j: DepoJob): PrintJob {
  return {
    code: j.ref,
    createdAt: j.createdAt,
    name: j.name,
    company: j.company || undefined,
    address: j.address,
    city: j.city,
    phone: j.phone,
    gift: j.gift,
    giftNote: j.giftNote,
    note: j.note,
    items: j.items,
  };
}

const ACTION_LABEL: Record<string, string> = {
  hazirlik: "hazırlamaya başladı",
  paket: "paketledi",
  paket_geri: "paketlemeyi geri aldı",
  kargo: "kargoya verdi",
  yazdir: "yazdırdı",
  durum: "durumu değiştirdi",
};

export function DepoPage() {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [jobs, setJobs] = useState<DepoJob[] | null>(null);
  const [tab, setTab] = useState<Tab>("hazirla");
  const [checks, setChecks] = useState<Record<string, number[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setToken(read<string | null>(TOKEN_KEY, null));
    setChecks(read<Record<string, number[]>>(CHECK_KEY, {}));
    setReady(true);
  }, []);

  const load = useCallback(async (t: string) => {
    try {
      const res = await depoApi.list(t);
      setJobs(res.jobs);
      setName(res.name);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.code === "DENIED") {
        write(TOKEN_KEY, null);
        setToken(null);
        setJobs(null);
      } else {
        setError("Liste alınamadı. İnternet bağlantısını kontrol edip Yenile'ye basın.");
      }
    }
  }, []);

  useEffect(() => {
    if (!token) return undefined;
    void load(token);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(token);
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [token, load]);

  useEffect(() => {
    document.title = jobs ? `(${jobs.filter((j) => tabOf(j) !== "gitti").length}) Depo | Eshki` : "Depo | Eshki";
  }, [jobs]);

  const groups = useMemo(() => {
    const g: Record<Tab, DepoJob[]> = { hazirla: [], kargo: [], gitti: [] };
    for (const j of jobs ?? []) g[tabOf(j)].push(j);
    g.gitti.sort((a, b) => b.shippedAt.localeCompare(a.shippedAt));
    return g;
  }, [jobs]);

  function setCheck(ref: string, idx: number, on: boolean) {
    setChecks((prev) => {
      const cur = new Set(prev[ref] ?? []);
      if (on) cur.add(idx);
      else cur.delete(idx);
      const next = { ...prev, [ref]: [...cur] };
      write(CHECK_KEY, next);
      return next;
    });
  }

  async function act(fn: () => Promise<unknown>, msg?: string) {
    if (!token) return;
    try {
      await fn();
      if (msg) setNotice(msg);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setNotice(
        code === "NOT_PACKED"
          ? "Önce ürünleri tikleyip paketi tamamlayın."
          : code === "INVALID"
            ? "Takip numarasını kontrol edin (yalnızca harf ve rakam)."
            : code === "NOT_FOUND"
              ? "Bu iş artık listede değil (yönetici değiştirmiş olabilir)."
              : "İşlem yapılamadı, yeniden deneyin.",
      );
    }
    await load(token);
  }

  function print(list: DepoJob[], kind: "etiket" | "paket") {
    if (!token || list.length === 0) return;
    if (!printJobs(list.map(toPrint), kind)) {
      setNotice("Yazdırma sayfası açılamadı. Tarayıcının açılır pencere engelini bu site için kapatın.");
      return;
    }
    void depoApi.printed(token, list.map((j) => j.ref), kind).catch(() => undefined);
  }

  async function logout() {
    if (token) await depoApi.logout(token).catch(() => undefined);
    write(TOKEN_KEY, null);
    setToken(null);
    setJobs(null);
  }

  if (!ready) return <main className="es-depo" />;
  if (!token) {
    return (
      <Login
        onLogin={(t, n) => {
          write(TOKEN_KEY, t);
          setName(n);
          setToken(t);
        }}
      />
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "hazirla", label: "Hazırlanacak" },
    { id: "kargo", label: "Kargo bekliyor" },
    { id: "gitti", label: "Kargoya verildi" },
  ];
  const list = groups[tab];

  return (
    <main className="es-depo">
      <header className="es-depo__head">
        <div>
          <p className="es-depo__brand">Eshki · Depo</p>
          <p className="es-depo__muted">{name}</p>
        </div>
        <div className="es-depo__headbtns">
          <button className="es-depo__btn" onClick={() => void load(token)} type="button">
            Yenile
          </button>
          <button className="es-depo__btn" onClick={() => void logout()} type="button">
            Çıkış
          </button>
        </div>
      </header>

      <nav aria-label="Depo listeleri" className="es-depo__tabs">
        {tabs.map((t) => (
          <button aria-pressed={tab === t.id} key={t.id} onClick={() => setTab(t.id)} type="button">
            {t.label}
            <small>{groups[t.id].length}</small>
          </button>
        ))}
      </nav>

      {error ? <p className="es-depo__error">{error}</p> : null}
      {notice ? (
        <p className="es-depo__notice" role="status">
          {notice}{" "}
          <button className="es-depo__link" onClick={() => setNotice(null)} type="button">
            Tamam
          </button>
        </p>
      ) : null}

      {list.length > 1 && tab !== "gitti" ? (
        <div className="es-depo__bulk">
          <button className="es-depo__btn" onClick={() => print(list, "etiket")} type="button">
            Bu listenin tüm etiketlerini yazdır ({list.length})
          </button>
          <button className="es-depo__btn" onClick={() => print(list, "paket")} type="button">
            Tüm paket fişleri ({list.length})
          </button>
        </div>
      ) : null}

      {jobs === null ? (
        <p className="es-depo__empty">Yükleniyor…</p>
      ) : list.length === 0 ? (
        <p className="es-depo__empty">
          {tab === "hazirla" ? "Hazırlanacak sipariş yok." : tab === "kargo" ? "Kargo bekleyen paket yok." : "Son iki günde kargoya verilen yok."}
        </p>
      ) : (
        <div className="es-depo__list">
          {list.map((j) => (
            <JobCard
              checked={checks[j.ref] ?? []}
              job={j}
              key={j.ref}
              onCheck={(idx, on) => {
                setCheck(j.ref, idx, on);
                if (on && j.status === "yeni") void act(() => depoApi.start(token, j.ref));
              }}
              onPack={() => void act(() => depoApi.pack(token, j.ref), `${j.ref} paketlendi. Şimdi etiketi yazdırıp kargo numarasını girin.`)}
              onPrint={(kind) => print([j], kind)}
              onShip={(company, no) =>
                act(async () => {
                  const res = await depoApi.ship(token, j.ref, company, no);
                  setNotice(`${j.ref} kargoya verildi${res.mailed ? ", müşteriye takip e-postası gitti" : ""}.`);
                  write(LAST_CARGO_KEY, company);
                })
              }
              onUnpack={() => void act(() => depoApi.unpack(token, j.ref))}
            />
          ))}
        </div>
      )}
    </main>
  );
}

function Login({ onLogin }: { onLogin: (token: string, name: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await depoApi.login(String(f.get("name") ?? "").trim(), String(f.get("password") ?? ""));
      onLogin(res.token, res.name);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setError(
        code === "DENIED"
          ? "İsim ya da şifre hatalı."
          : code === "LOCKED"
            ? "Çok fazla hatalı deneme. 15 dakika sonra yeniden deneyin."
            : "Giriş yapılamadı, yeniden deneyin.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="es-depo es-depo--login">
      <form className="es-depo__login" onSubmit={submit}>
        <p className="es-depo__brand">Eshki · Depo</p>
        <div className="es-field">
          <label htmlFor="d-name">İsim</label>
          <input autoCapitalize="words" autoComplete="username" id="d-name" name="name" required type="text" />
        </div>
        <div className="es-field">
          <label htmlFor="d-pass">Şifre</label>
          <input autoComplete="current-password" id="d-pass" name="password" required type="password" />
        </div>
        {error ? (
          <p className="es-depo__error" role="alert">
            {error}
          </p>
        ) : null}
        <button className="es-checkout" disabled={busy} type="submit">
          {busy ? "Giriş yapılıyor" : "Giriş yap"}
        </button>
      </form>
    </main>
  );
}

function JobCard({
  job: j,
  checked,
  onCheck,
  onPack,
  onUnpack,
  onPrint,
  onShip,
}: {
  job: DepoJob;
  checked: number[];
  onCheck: (idx: number, on: boolean) => void;
  onPack: () => void;
  onUnpack: () => void;
  onPrint: (kind: "etiket" | "paket") => void;
  onShip: (company: CargoCompany, trackingNo: string) => Promise<void>;
}) {
  const packed = Boolean(j.packedAt);
  const shipped = j.status === "kargoda";
  const allChecked = j.items.every((_, i) => checked.includes(i));
  const [editShip, setEditShip] = useState(false);

  return (
    <article className="es-job" data-gift={j.gift} data-state={shipped ? "gitti" : packed ? "kargo" : "hazirla"}>
      <header className="es-job__head">
        <div>
          <p className="es-job__ref">
            {j.ref}
            {j.kind === "kurumsal" ? <span className="es-job__badge">Kurumsal</span> : null}
            {j.testPayment ? <span className="es-job__badge es-job__badge--test">Test</span> : null}
          </p>
          <p className="es-depo__muted">{formatDate(j.createdAt)}</p>
        </div>
        {j.gift ? <p className="es-job__gift">HEDİYE</p> : null}
      </header>

      <div className="es-job__to">
        {j.company ? <p className="es-job__company">{j.company}</p> : null}
        <p className="es-job__name">{j.name}</p>
        <p>
          {j.address}, <strong>{j.city}</strong>
        </p>
        <p>
          <a href={`tel:${j.phone.replace(/\s/g, "")}`}>{j.phone}</a>
        </p>
      </div>

      {j.gift ? (
        <div className="es-job__giftnote">
          <p className="es-depo__muted">Hediye notu (paket fişine basılır)</p>
          <p>{j.giftNote || "Not yok"}</p>
        </div>
      ) : null}
      {j.note ? (
        <div className="es-job__note">
          <p className="es-depo__muted">{j.kind === "kurumsal" ? "Teklif notu" : "Müşteri notu"}</p>
          <p>{j.note}</p>
        </div>
      ) : null}

      <ul className="es-job__items" aria-label="Ürün kontrol listesi">
        {j.items.map((it, i) => {
          const on = packed || shipped || checked.includes(i);
          return (
            <li key={i}>
              <label className="es-job__check" data-on={on}>
                <input checked={on} disabled={packed || shipped} onChange={(e) => onCheck(i, e.target.checked)} type="checkbox" />
                <span className="es-job__qty">{it.qty} ×</span>
                <span>{it.name}</span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="es-job__actions">
        <button className="es-depo__btn" onClick={() => onPrint("etiket")} type="button">
          Kargo etiketi
        </button>
        <button className="es-depo__btn" onClick={() => onPrint("paket")} type="button">
          Paket fişi
        </button>
        {!packed && !shipped ? (
          <button className="es-depo__btn es-depo__btn--main" disabled={!allChecked} onClick={onPack} type="button">
            {allChecked ? "Paketlendi" : `Ürünleri tikleyin (${checked.length}/${j.items.length})`}
          </button>
        ) : null}
        {packed && !shipped ? (
          <button className="es-depo__link" onClick={onUnpack} type="button">
            Paketlemeyi geri al
          </button>
        ) : null}
      </div>

      {(packed && !shipped) || editShip ? (
        <ShipForm initialCompany={j.cargoCompany} initialNo={j.trackingNo} onShip={async (c, n) => {
          await onShip(c, n);
          setEditShip(false);
        }} />
      ) : null}

      {shipped && !editShip ? (
        <p className="es-job__shipped">
          {CARGO_COMPANIES.find((c) => c.id === j.cargoCompany)?.label ?? j.cargoCompany} · <strong>{j.trackingNo}</strong>
          <span className="es-depo__muted"> · {formatDate(j.shippedAt)}</span>{" "}
          <button className="es-depo__link" onClick={() => setEditShip(true)} type="button">
            Düzelt
          </button>
        </p>
      ) : null}

      {j.events.length > 0 ? (
        <ol className="es-job__events">
          {j.events.slice(-4).map((e, i) => (
            <li key={i}>
              {formatDate(e.at)} · {e.actor} {ACTION_LABEL[e.action] ?? e.action}
              {e.action === "kargo" && e.detail ? ` (${e.detail})` : ""}
            </li>
          ))}
        </ol>
      ) : null}
    </article>
  );
}

function ShipForm({
  initialCompany,
  initialNo,
  onShip,
}: {
  initialCompany: string;
  initialNo: string;
  onShip: (company: CargoCompany, trackingNo: string) => Promise<void>;
}) {
  const [company, setCompany] = useState<CargoCompany>(() => {
    const fromJob = CARGO_COMPANIES.find((c) => c.id === initialCompany)?.id;
    return fromJob ?? read<CargoCompany>(LAST_CARGO_KEY, "yurtici");
  });
  const [no, setNo] = useState(initialNo);
  const [busy, setBusy] = useState(false);
  const valid = /^[A-Za-z0-9-]{4,40}$/.test(no.replace(/\s+/g, ""));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    setBusy(true);
    await onShip(company, no.replace(/\s+/g, ""));
    setBusy(false);
  }

  return (
    <form className="es-job__ship" onSubmit={submit}>
      <label className="es-depo__muted" htmlFor="ship-company">
        Kargo firması ve takip numarası (barkod okuyucuyla da okutabilirsiniz)
      </label>
      <div className="es-job__shiprow">
        <select id="ship-company" onChange={(e) => setCompany(e.target.value as CargoCompany)} value={company}>
          {CARGO_COMPANIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <input
          aria-label="Takip numarası"
          autoComplete="off"
          enterKeyHint="send"
          inputMode="text"
          onChange={(e) => setNo(e.target.value)}
          placeholder="Takip numarası"
          type="text"
          value={no}
        />
        <button className="es-depo__btn es-depo__btn--main" disabled={busy || !valid} type="submit">
          {busy ? "Kaydediliyor" : "Kargoya ver"}
        </button>
      </div>
    </form>
  );
}

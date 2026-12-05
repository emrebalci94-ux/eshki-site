import { useEffect, useState, type FormEvent } from "react";

import { adminAddStaff, adminListStaff, adminUpdateStaff, ApiError, type StaffUser } from "@/lib/api/orders.functions";
import { formatDate } from "./panel-utils";

/** Depo ekibi kullanıcıları: eshki.com.tr/depo girişleri. */
export function PanelDepoEkibi({ panelKey }: { panelKey: string }) {
  const [staff, setStaff] = useState<StaffUser[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function load() {
    try {
      const res = await adminListStaff({ data: { key: panelKey } });
      if (res.ok) setStaff(res.staff);
    } catch {
      setMsg({ ok: false, text: "Depo ekibi okunamadı." });
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelKey]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const f = new FormData(formEl);
    const name = String(f.get("name") ?? "").trim();
    try {
      await adminAddStaff({ data: { key: panelKey, name, password: String(f.get("password") ?? "") } });
      formEl.reset();
      setMsg({ ok: true, text: `${name} eklendi. Giriş adresi: eshki.com.tr/depo` });
      await load();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setMsg({
        ok: false,
        text: code === "NAME_TAKEN" ? "Bu isimde bir kullanıcı zaten var." : code === "WEAK_PASSWORD" ? "Şifre en az 6 karakter olmalı." : "Eklenemedi; ismi ve şifreyi kontrol edin.",
      });
    }
  }

  async function toggle(u: StaffUser) {
    await adminUpdateStaff({ data: { key: panelKey, id: u.id, active: !u.active } }).catch(() => undefined);
    setMsg({ ok: true, text: u.active ? `${u.name} artık giriş yapamaz.` : `${u.name} yeniden giriş yapabilir.` });
    await load();
  }

  async function reset(u: StaffUser) {
    const pw = window.prompt(`${u.name} için yeni şifre (en az 6 karakter):`);
    if (!pw) return;
    try {
      await adminUpdateStaff({ data: { key: panelKey, id: u.id, password: pw } });
      setMsg({ ok: true, text: `${u.name} için şifre değişti; açık oturumları kapatıldı.` });
    } catch {
      setMsg({ ok: false, text: "Şifre değiştirilemedi (en az 6 karakter)." });
    }
  }

  return (
    <section className="es-ayarlar es-depo-ekibi">
      <h2 className="es-h3">Depo ekibi</h2>
      <p className="es-panel__muted">
        Depo çalışanları <strong>eshki.com.tr/depo</strong> adresinden kendi isim ve şifreleriyle girer. Yalnızca hazırlanacak
        siparişleri görür, etiket yazdırır, paketler ve kargo numarasını girer; fiyat, ciro ve ayarları göremez. Her adım kimin
        yaptığıyla kaydedilir.
      </p>
      {staff === null ? null : staff.length === 0 ? (
        <p className="es-panel__muted">Henüz depo kullanıcısı yok.</p>
      ) : (
        <ul className="es-depo-ekibi__list">
          {staff.map((u) => (
            <li data-active={u.active} key={u.id}>
              <strong>{u.name}</strong>
              <span className="es-panel__muted">
                {u.active ? "Aktif" : "Girişi kapalı"} · {u.lastLogin ? `son giriş ${formatDate(u.lastLogin)}` : "henüz giriş yapmadı"}
              </span>
              <span className="es-depo-ekibi__btns">
                <button className="es-panel__btn" onClick={() => void reset(u)} type="button">
                  Şifre değiştir
                </button>
                <button className="es-panel__btn" onClick={() => void toggle(u)} type="button">
                  {u.active ? "Girişi kapat" : "Girişi aç"}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <form className="es-depo-ekibi__form" onSubmit={add}>
        <div className="es-field">
          <label htmlFor="st-name">İsim</label>
          <input autoComplete="off" id="st-name" maxLength={40} minLength={2} name="name" required type="text" />
        </div>
        <div className="es-field">
          <label htmlFor="st-pass">Şifre (en az 6 karakter)</label>
          <input autoComplete="new-password" id="st-pass" minLength={6} name="password" required type="text" />
        </div>
        <button className="es-panel__btn es-panel__btn--gold" type="submit">
          Depo kullanıcısı ekle
        </button>
      </form>
      {msg ? (
        <p className={msg.ok ? "es-panel__msg" : "es-field__err"} role="status">
          {msg.text}
        </p>
      ) : null}
    </section>
  );
}

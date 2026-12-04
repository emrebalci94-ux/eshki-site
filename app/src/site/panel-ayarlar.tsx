import { useEffect, useState, type FormEvent } from "react";

import { adminGetSettings, adminSetSettings, type PanelSettings } from "@/lib/api/orders.functions";

/** PayTR mağaza bilgileri ve kargo ücreti. Anahtarlar panele geri gönderilmez, yalnızca değiştirilebilir. */
export function PanelAyarlar({ panelKey }: { panelKey: string }) {
  const [settings, setSettings] = useState<PanelSettings | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [testMode, setTestMode] = useState(true);

  async function load() {
    try {
      const res = await adminGetSettings({ data: { key: panelKey } });
      if (res.ok) {
        setSettings(res);
        setTestMode(res.testMode);
      }
    } catch {
      setMessage({ ok: false, text: "Ayarlar okunamadı." });
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelKey]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const shippingRaw = String(form.get("shipping") ?? "0").replace(",", ".").trim();
    const shipping = shippingRaw === "" ? 0 : Number(shippingRaw);
    if (!Number.isFinite(shipping) || shipping < 0) {
      setMessage({ ok: false, text: "Kargo ücretini sayı olarak yazın (ör. 89,90)." });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const res = await adminSetSettings({
        data: {
          key: panelKey,
          merchantId: String(form.get("merchantId") ?? "").trim(),
          merchantKey: String(form.get("merchantKey") ?? "").trim(),
          merchantSalt: String(form.get("merchantSalt") ?? "").trim(),
          testMode,
          shipping: Math.round(shipping * 100) / 100,
          notifyEmails: String(form.get("notifyEmails") ?? "").trim(),
        },
      });
      if (res.ok) {
        setMessage({ ok: true, text: "Kaydedildi." });
        formEl.reset();
        await load();
      } else {
        setMessage({ ok: false, text: "Kaydedilemedi." });
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setMessage({
        ok: false,
        text:
          code === "INVALID_MERCHANT_ID"
            ? "Mağaza numarası yalnızca rakamlardan oluşmalı."
            : code === "INVALID_NOTIFY"
              ? "Bildirim adreslerini kontrol edin (en fazla 5 e-posta, virgülle ayırın)."
              : code.startsWith("INVALID_MERCHANT")
              ? "Anahtar yalnızca harf ve rakam içermeli; PayTR panelinden kopyalayıp yapıştırın."
              : "Kaydedilemedi.",
      });
    } finally {
      setSaving(false);
    }
  }

  if (!settings) {
    return <p className="es-panel__empty">Ayarlar yükleniyor…</p>;
  }

  const ready = settings.merchantId !== "" && settings.hasKey && settings.hasSalt;

  return (
    <form className="es-ayarlar" onSubmit={onSubmit}>
      <h2 className="es-h3">Ödeme (PayTR)</h2>
      <p className="es-panel__msg">
        Durum: {ready ? (testMode ? "Hazır · test modunda (gerçek ödeme alınmaz)" : "Hazır · canlı ödeme açık") : "Eksik bilgi var, online ödeme kapalı"}
      </p>
      <p className="es-panel__msg">
        Bu bilgiler PayTR Mağaza Paneli'nde <strong>Destek &amp; Kurulum → Entegrasyon Bilgileri</strong> sayfasındadır.
      </p>

      <div className="es-field">
        <label htmlFor="a-mid">Mağaza no (merchant_id)</label>
        <input autoComplete="off" defaultValue={settings.merchantId} id="a-mid" inputMode="numeric" name="merchantId" type="text" />
      </div>
      <div className="es-field">
        <label htmlFor="a-key">Mağaza parola (merchant_key) {settings.hasKey ? "· kayıtlı, değiştirmek için yenisini yazın" : ""}</label>
        <input autoComplete="off" id="a-key" name="merchantKey" placeholder={settings.hasKey ? "••••••••" : ""} type="password" />
      </div>
      <div className="es-field">
        <label htmlFor="a-salt">Mağaza gizli anahtar (merchant_salt) {settings.hasSalt ? "· kayıtlı, değiştirmek için yenisini yazın" : ""}</label>
        <input autoComplete="off" id="a-salt" name="merchantSalt" placeholder={settings.hasSalt ? "••••••••" : ""} type="password" />
      </div>
      <label className="es-check" htmlFor="a-test">
        <input checked={testMode} id="a-test" onChange={(e) => setTestMode(e.target.checked)} type="checkbox" />
        <span>Test modu (gerçek ödeme alınmaz)</span>
      </label>
      <div className="es-field">
        <label htmlFor="a-cb">PayTR panelinde Bildirim URL olarak yazılacak adres</label>
        <input id="a-cb" readOnly type="text" value={settings.callbackUrl} />
      </div>
      <h2 className="es-h3 es-ayarlar__h">Kargo</h2>
      <div className="es-field">
        <label htmlFor="a-ship">Kargo ücreti, TL (0 = ücretsiz)</label>
        <input defaultValue={String(settings.shipping).replace(".", ",")} id="a-ship" inputMode="decimal" name="shipping" type="text" />
      </div>
      <h2 className="es-h3 es-ayarlar__h">Bildirimler</h2>
      <div className="es-field">
        <label htmlFor="a-notify">Yeni sipariş e-postası gidecek adresler (virgülle, en fazla 5)</label>
        <input autoComplete="off" defaultValue={settings.notifyEmails} id="a-notify" inputMode="email" name="notifyEmails" type="text" />
      </div>
      <p className="es-panel__muted">Ödeme onaylanınca bu adreslere sipariş özeti gider. Telefonunuzdaki e-posta uygulamasında bildirimleri açık tutun.</p>
      {message ? (
        <p className={message.ok ? "es-panel__msg" : "es-field__err"} role="status">
          {message.text}
        </p>
      ) : null}
      <button className="es-checkout" disabled={saving} type="submit">
        {saving ? "Kaydediliyor" : "Kaydet"}
      </button>
    </form>
  );
}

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
          bank: {
            bank: String(form.get("bankName") ?? "").trim(),
            holder: String(form.get("bankHolder") ?? "").trim(),
            iban: String(form.get("bankIban") ?? "").trim(),
          },
          kargoKdv: Number.parseInt(String(form.get("kargoKdv") ?? "20"), 10) || 0,
          bannerText: String(form.get("bannerText") ?? "").trim(),
          bannerUntil: String(form.get("bannerUntil") ?? ""),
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
            : code === "INVALID_IBAN"
              ? "IBAN'ı kontrol edin: TR ile başlayan 26 karakter olmalı."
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
        <label htmlFor="a-ship">Kargo ücreti, TL, KDV dahil (0 = ücretsiz)</label>
        <input defaultValue={String(settings.shipping).replace(".", ",")} id="a-ship" inputMode="decimal" name="shipping" type="text" />
      </div>
      <div className="es-field">
        <label htmlFor="a-kargo-kdv">Kargo ücretinin KDV oranı (%) · kargo ücreti KDV dahil girilir</label>
        <select className="es-panel__select" defaultValue={String(settings.kargoKdv)} id="a-kargo-kdv" name="kargoKdv">
          {[20, 10, 1, 0].map((k) => (
            <option key={k} value={String(k)}>
              %{k}
            </option>
          ))}
        </select>
      </div>
      <h2 className="es-h3 es-ayarlar__h">Bildirimler</h2>
      <div className="es-field">
        <label htmlFor="a-notify">Yeni sipariş e-postası gidecek adresler (virgülle, en fazla 5)</label>
        <input autoComplete="off" defaultValue={settings.notifyEmails} id="a-notify" inputMode="email" name="notifyEmails" type="text" />
      </div>
      <p className="es-panel__muted">
        Ödeme onaylanınca, kurumsal talep gelince ve teklif onaylanınca bu adreslere e-posta gider. Takip zamanı gelen
        talepler için her sabah özet gönderilir.
      </p>
      <h2 className="es-h3 es-ayarlar__h">Kurumsal: havale bilgileri</h2>
      <p className="es-panel__muted">Teklifi onaylayıp havale seçen firmaya bu bilgiler gösterilir. Boş bırakılırsa yalnızca kartla ödeme sunulur.</p>
      <div className="es-field">
        <label htmlFor="a-bank">Banka</label>
        <input autoComplete="off" defaultValue={settings.bank.bank} id="a-bank" name="bankName" type="text" />
      </div>
      <div className="es-field">
        <label htmlFor="a-holder">Hesap adı</label>
        <input autoComplete="off" defaultValue={settings.bank.holder} id="a-holder" name="bankHolder" type="text" />
      </div>
      <div className="es-field">
        <label htmlFor="a-iban">IBAN</label>
        <input autoComplete="off" defaultValue={settings.bank.iban} id="a-iban" name="bankIban" placeholder="TR.." type="text" />
      </div>

      <h2 className="es-h3 es-ayarlar__h">Duyuru bandı</h2>
      <p className="es-panel__muted">Sitenin en üstünde ince bir şerit olarak görünür; bitiş tarihinden sonra kendiliğinden kalkar. Kaldırmak için metni silin.</p>
      <div className="es-field">
        <label htmlFor="a-banner">Metin</label>
        <input defaultValue={settings.bannerText} id="a-banner" maxLength={160} name="bannerText" placeholder="Yılbaşı kurumsal hediyeleri için son talep tarihi: 20 Aralık" type="text" />
      </div>
      <div className="es-field">
        <label htmlFor="a-banner-until">Son gösterim günü</label>
        <input defaultValue={settings.bannerUntil} id="a-banner-until" name="bannerUntil" type="date" />
      </div>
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

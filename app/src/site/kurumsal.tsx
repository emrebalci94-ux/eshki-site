import { useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { CONTACT } from "./brand";
import {
  ADET_SECENEKLERI,
  DOSYA_KABUL,
  KISISEL_SECENEKLERI,
  MAX_DOSYA,
  MAX_DOSYA_BYTES,
  MAX_DOSYA_MB,
  URUN_SECENEKLERI,
  dosyaUygun,
} from "./kurumsal-options";

const ADIMLAR = [
  {
    t: "Talebinizi bırakın",
    d: "Firma bilgilerinizi, yaklaşık adedi ve isteklerinizi yazın. Logonuzu, beğendiğiniz kutu örneklerini ya da aklınızdaki tasarımın görselini ekleyin.",
  },
  {
    t: "Temsilcimiz sizi arasın",
    d: "Kurumsal temsilcimiz sizinle iletişime geçer; kutu, kişiselleştirme, fiyat ve teslim tarihini birlikte netleştirirsiniz.",
  },
  {
    t: "Markanıza özel hazırlansın",
    d: "Onayladığınız tasarımla hazırlanır ve belirlediğiniz adrese teslim edilir.",
  },
];

type Field = "company" | "contactName" | "phone" | "email" | "quantity" | "files";
type Errors = Partial<Record<Field, string>>;

const SERVER_ERRORS: Record<string, string> = {
  FILE_TOO_LARGE: `Dosyalardan biri ${MAX_DOSYA_MB} MB sınırını aşıyor.`,
  TOO_LARGE: `Dosyalardan biri ${MAX_DOSYA_MB} MB sınırını aşıyor.`,
  TOO_MANY_FILES: `En fazla ${MAX_DOSYA} dosya ekleyebilirsiniz.`,
  FILE_TYPE: "Bu dosya türünü kabul edemiyoruz. PNG, JPG, WEBP, PDF, SVG, AI ya da EPS ekleyin.",
  INVALID_PHONE: "Telefon numarasını kontrol edin.",
};

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function validate(form: FormData, files: File[]): Errors {
  const e: Errors = {};
  const s = (k: string) => String(form.get(k) ?? "").trim();
  if (s("company").length < 2) e.company = "Firma adını yazın.";
  if (s("contactName").length < 3) e.contactName = "Yetkili kişinin adını ve soyadını yazın.";
  const digits = s("phone").replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) e.phone = "Size ulaşabileceğimiz bir telefon numarası yazın.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s("email"))) e.email = "Kurumsal e-posta adresinizi yazın.";
  if (!s("quantity")) e.quantity = "Yaklaşık adedi seçin.";
  if (files.length > MAX_DOSYA) e.files = `En fazla ${MAX_DOSYA} dosya ekleyebilirsiniz.`;
  else if (files.some((f) => f.size > MAX_DOSYA_BYTES)) e.files = `Her dosya en fazla ${MAX_DOSYA_MB} MB olabilir.`;
  else if (files.some((f) => !dosyaUygun(f.name))) e.files = "PNG, JPG, WEBP, PDF, SVG, AI ya da EPS dosyası ekleyin.";
  return e;
}

export function Kurumsal() {
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    setFiles((prev) => {
      const merged = [...prev];
      for (const f of picked) {
        if (!merged.some((m) => m.name === f.name && m.size === f.size)) merged.push(f);
      }
      return merged;
    });
    event.target.value = "";
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const found = validate(form, files);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) {
      formEl.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
      return;
    }
    form.delete("files");
    // PHP reads repeated fields only with [] names.
    for (const name of ["products", "customizations"]) {
      const values = form.getAll(name);
      form.delete(name);
      for (const v of values) form.append(`${name}[]`, v);
    }
    for (const f of files) form.append("files[]", f, f.name);
    setSending(true);
    try {
      const res = await fetch("/api/kurumsal.php", { method: "POST", body: form });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; error?: string };
      if (!res.ok || !body.ok || !body.code) {
        setServerError(
          SERVER_ERRORS[body.error ?? ""] ??
            `Talebiniz şu anda iletilemedi. Lütfen yeniden deneyin ya da ${CONTACT.phoneDisplay} numarasını arayın.`,
        );
        return;
      }
      setDone(body.code);
      setFiles([]);
      formEl.reset();
      window.setTimeout(() => doneRef.current?.focus(), 50);
    } catch {
      setServerError(`Talebiniz şu anda iletilemedi. Lütfen yeniden deneyin ya da ${CONTACT.phoneDisplay} numarasını arayın.`);
    } finally {
      setSending(false);
    }
  }

  const invalid = (k: Field) => ({
    "aria-invalid": errors[k] ? ("true" as const) : ("false" as const),
    "aria-describedby": errors[k] ? `k-hata-${k}` : undefined,
  });

  return (
    <section aria-labelledby="kurumsal-baslik" className="es-kurumsal" id="kurumsal">
      <div className="es-wrap es-kurumsal__grid">
        <div className="es-kurumsal__text">
          <h2 className="es-h2" id="kurumsal-baslik">
            Markanıza özel <em>Eshki.</em>
          </h2>
          <p className="es-lede">
            Kurumsal hediyeler, bayram ve yılbaşı paketleri, etkinlikler ve misafir ağırlama için Eshki'yi markanıza göre
            hazırlıyoruz. Kutuda logonuz, içinde kurumunuza özel bir not; şişede aynı Eshki.
          </p>
          <ol className="es-kurumsal__adimlar">
            {ADIMLAR.map((a, i) => (
              <li key={a.t}>
                <span aria-hidden="true" className="es-adim__no">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3>{a.t}</h3>
                  <p>{a.d}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="es-kurumsal__iletisim">
            Hemen konuşmak isterseniz <a href={CONTACT.phoneHref}>{CONTACT.phoneDisplay}</a> ·{" "}
            <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
          </p>
        </div>

        <div className="es-kurumsal__card">
          {done ? (
            <div className="es-kurumsal__done" ref={doneRef} tabIndex={-1}>
              <p className="es-done__label">Talep numaranız</p>
              <p className="es-done__code">{done}</p>
              <p>Talebiniz bize ulaştı. Kurumsal temsilcimiz en kısa sürede sizinle iletişime geçecek.</p>
              <button className="es-cart__back" onClick={() => setDone(null)} type="button">
                Yeni talep oluştur
              </button>
            </div>
          ) : (
            <form className="es-kurumsal__form" noValidate onSubmit={onSubmit}>
              <h3 className="es-kurumsal__form-title">Kurumsal talep formu</h3>
              <div className="es-kurumsal__row">
                <div className="es-field">
                  <label htmlFor="k-company">Firma adı</label>
                  <input autoComplete="organization" id="k-company" name="company" type="text" {...invalid("company")} />
                  {errors.company ? <p className="es-field__err" id="k-hata-company">{errors.company}</p> : null}
                </div>
                <div className="es-field">
                  <label htmlFor="k-city">Şehir (isteğe bağlı)</label>
                  <input autoComplete="address-level1" id="k-city" name="city" type="text" />
                </div>
              </div>
              <div className="es-kurumsal__row">
                <div className="es-field">
                  <label htmlFor="k-contact">Yetkili ad soyad</label>
                  <input autoComplete="name" id="k-contact" name="contactName" type="text" {...invalid("contactName")} />
                  {errors.contactName ? <p className="es-field__err" id="k-hata-contactName">{errors.contactName}</p> : null}
                </div>
                <div className="es-field">
                  <label htmlFor="k-role">Görevi (isteğe bağlı)</label>
                  <input autoComplete="organization-title" id="k-role" name="role" type="text" />
                </div>
              </div>
              <div className="es-kurumsal__row">
                <div className="es-field">
                  <label htmlFor="k-phone">Telefon</label>
                  <input autoComplete="tel" id="k-phone" inputMode="tel" name="phone" type="tel" {...invalid("phone")} />
                  {errors.phone ? <p className="es-field__err" id="k-hata-phone">{errors.phone}</p> : null}
                </div>
                <div className="es-field">
                  <label htmlFor="k-email">E-posta</label>
                  <input autoComplete="email" id="k-email" inputMode="email" name="email" type="email" {...invalid("email")} />
                  {errors.email ? <p className="es-field__err" id="k-hata-email">{errors.email}</p> : null}
                </div>
              </div>

              <fieldset className="es-kurumsal__set" {...invalid("quantity")}>
                <legend>Yaklaşık adet</legend>
                <div className="es-kurumsal__chips">
                  {ADET_SECENEKLERI.map((a) => (
                    <label className="es-chip" key={a}>
                      <input name="quantity" type="radio" value={a} />
                      <span>{a}</span>
                    </label>
                  ))}
                </div>
                {errors.quantity ? <p className="es-field__err" id="k-hata-quantity">{errors.quantity}</p> : null}
              </fieldset>

              <fieldset className="es-kurumsal__set">
                <legend>İlgilendiğiniz şişe</legend>
                <div className="es-kurumsal__chips">
                  {URUN_SECENEKLERI.map((u) => (
                    <label className="es-chip" key={u}>
                      <input name="products" type="checkbox" value={u} />
                      <span>{u}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="es-kurumsal__set">
                <legend>Kişiselleştirme</legend>
                <div className="es-kurumsal__chips">
                  {KISISEL_SECENEKLERI.map((k) => (
                    <label className="es-chip" key={k}>
                      <input name="customizations" type="checkbox" value={k} />
                      <span>{k}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="es-field es-kurumsal__date">
                <label htmlFor="k-deadline">İstediğiniz teslim tarihi (isteğe bağlı)</label>
                <input id="k-deadline" name="deadline" type="date" />
              </div>

              <div className="es-field">
                <label htmlFor="k-message">Talebinizin ayrıntıları (isteğe bağlı)</label>
                <textarea
                  id="k-message"
                  maxLength={2000}
                  name="message"
                  placeholder="Vesile, kutu ve renk tercihleri, not kartına yazılacaklar, teslimat adresleri…"
                  rows={4}
                />
              </div>

              <div className="es-field">
                <span className="es-kurumsal__label" id="k-files-label">
                  Logo, kutu örnekleri ve diğer görseller (isteğe bağlı)
                </span>
                <div className="es-upload" {...invalid("files")}>
                  <input
                    accept={DOSYA_KABUL}
                    aria-labelledby="k-files-label"
                    className="es-sr"
                    id="k-files"
                    multiple
                    onChange={onPick}
                    ref={fileInput}
                    type="file"
                  />
                  <button
                    className="es-upload__btn"
                    disabled={files.length >= MAX_DOSYA}
                    onClick={() => fileInput.current?.click()}
                    type="button"
                  >
                    Dosya ekle <span aria-hidden="true">+</span>
                  </button>
                  <p className="es-upload__hint">
                    En fazla {MAX_DOSYA} dosya, her biri {MAX_DOSYA_MB} MB'a kadar. PNG, JPG, WEBP, PDF, SVG, AI, EPS.
                  </p>
                  {files.length > 0 ? (
                    <ul className="es-upload__list">
                      {files.map((f, i) => (
                        <li key={`${f.name}-${f.size}`}>
                          <span className="es-upload__name">{f.name}</span>
                          <span className="es-upload__size">{sizeLabel(f.size)}</span>
                          <button className="es-line__remove" onClick={() => removeFile(i)} type="button">
                            Kaldır<span className="es-sr"> {f.name}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                {errors.files ? <p className="es-field__err" id="k-hata-files">{errors.files}</p> : null}
              </div>

              <div aria-hidden="true" className="es-hp">
                <label htmlFor="k-website">Web sitesi</label>
                <input autoComplete="off" id="k-website" name="website" tabIndex={-1} type="text" />
              </div>

              <p className="es-kurumsal__kvkk">
                Paylaştığınız bilgiler yalnızca talebinizle ilgili sizinle iletişime geçmek için kullanılır.
              </p>
              {serverError ? (
                <p className="es-field__err" role="alert">
                  {serverError}
                </p>
              ) : null}
              <button className="es-checkout" disabled={sending} type="submit">
                {sending ? "Gönderiliyor" : "Talebi gönder"}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

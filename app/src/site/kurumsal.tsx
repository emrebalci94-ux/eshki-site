import { useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { CONTACT } from "./brand";
import {
  ADET_SECENEKLERI,
  DOSYA_KABUL,
  KARARSIZ,
  KISISEL_SECENEKLERI,
  MAX_DOSYA,
  MAX_DOSYA_BYTES,
  MAX_DOSYA_MB,
  URUN_GRUPLARI,
  VESILE_SECENEKLERI,
  dosyaUygun,
  urunDegeri,
} from "./kurumsal-options";
import { useI18n, type Dict } from "./i18n";

type Field = "company" | "contactName" | "phone" | "email" | "quantity" | "files";
type Errors = Partial<Record<Field, string>>;

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function validate(form: FormData, files: File[], m: Dict["kurumsal"]["errors"]): Errors {
  const e: Errors = {};
  const s = (k: string) => String(form.get(k) ?? "").trim();
  if (s("company").length < 2) e.company = m.company;
  if (s("contactName").length < 3) e.contactName = m.contact;
  const digits = s("phone").replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) e.phone = m.phone;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s("email"))) e.email = m.email;
  if (!s("quantity")) e.quantity = m.quantity;
  if (files.length > MAX_DOSYA) e.files = m.tooMany(MAX_DOSYA);
  else if (files.some((f) => f.size > MAX_DOSYA_BYTES)) e.files = m.tooBig(MAX_DOSYA_MB);
  else if (files.some((f) => !dosyaUygun(f.name))) e.files = m.fileType;
  return e;
}

function serverErrorText(code: string, m: Dict["kurumsal"]["errors"]): string {
  if (code === "FILE_TOO_LARGE" || code === "TOO_LARGE") return m.fileTooBig(MAX_DOSYA_MB);
  if (code === "TOO_MANY_FILES") return m.tooMany(MAX_DOSYA);
  if (code === "FILE_TYPE") return m.fileTypeServer;
  if (code === "INVALID_PHONE") return m.invalidPhone;
  return m.generic(CONTACT.phoneDisplay);
}

export function Kurumsal() {
  const { t, f: fmt, locale } = useI18n();
  const k = t.kurumsal;
  const opt = (value: string) => k.options[value] ?? value;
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
    const found = validate(form, files, k.errors);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) {
      formEl.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
      return;
    }
    form.delete("files");
    // PHP reads repeated fields only with [] names.
    form.set("lang", locale);
    for (const name of ["products", "customizations", "occasions"]) {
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
        setServerError(serverErrorText(body.error ?? "", k.errors));
        return;
      }
      setDone(body.code);
      setFiles([]);
      formEl.reset();
      window.setTimeout(() => doneRef.current?.focus(), 50);
    } catch {
      setServerError(k.errors.generic(CONTACT.phoneDisplay));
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
            {k.titleBefore}
            <em>{k.titleEm}</em>
          </h2>
          <p className="es-lede">{k.lede}</p>
          <ol className="es-kurumsal__adimlar">
            {k.steps.map((a, i) => (
              <li key={i}>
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
            {k.talkNow}{" "}
            <a dir="ltr" href={CONTACT.phoneHref}>
              {CONTACT.phoneDisplay}
            </a>{" "}
            ·{" "}
            <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
          </p>
        </div>

        <div className="es-kurumsal__card">
          {done ? (
            <div className="es-kurumsal__done" ref={doneRef} tabIndex={-1}>
              <p className="es-done__label">{k.doneLabel}</p>
              <p className="es-done__code">{done}</p>
              <p>{k.doneText}</p>
              <button className="es-cart__back" onClick={() => setDone(null)} type="button">
                {k.newRequest}
              </button>
            </div>
          ) : (
            <form className="es-kurumsal__form" noValidate onSubmit={onSubmit}>
              <h3 className="es-kurumsal__form-title">{k.formTitle}</h3>
              <div className="es-kurumsal__row">
                <div className="es-field">
                  <label htmlFor="k-company">{k.company}</label>
                  <input autoComplete="organization" id="k-company" name="company" type="text" {...invalid("company")} />
                  {errors.company ? <p className="es-field__err" id="k-hata-company">{errors.company}</p> : null}
                </div>
                <div className="es-field">
                  <label htmlFor="k-city">{k.city}</label>
                  <input autoComplete="address-level1" id="k-city" name="city" type="text" />
                </div>
              </div>
              <div className="es-kurumsal__row">
                <div className="es-field">
                  <label htmlFor="k-contact">{k.contact}</label>
                  <input autoComplete="name" id="k-contact" name="contactName" type="text" {...invalid("contactName")} />
                  {errors.contactName ? <p className="es-field__err" id="k-hata-contactName">{errors.contactName}</p> : null}
                </div>
                <div className="es-field">
                  <label htmlFor="k-role">{k.role}</label>
                  <input autoComplete="organization-title" id="k-role" name="role" type="text" />
                </div>
              </div>
              <div className="es-kurumsal__row">
                <div className="es-field">
                  <label htmlFor="k-phone">{k.phone}</label>
                  <input autoComplete="tel" dir="ltr" id="k-phone" inputMode="tel" name="phone" type="tel" {...invalid("phone")} />
                  {errors.phone ? <p className="es-field__err" id="k-hata-phone">{errors.phone}</p> : null}
                </div>
                <div className="es-field">
                  <label htmlFor="k-email">{k.email}</label>
                  <input autoComplete="email" dir="ltr" id="k-email" inputMode="email" name="email" type="email" {...invalid("email")} />
                  {errors.email ? <p className="es-field__err" id="k-hata-email">{errors.email}</p> : null}
                </div>
              </div>

              <fieldset className="es-kurumsal__set" {...invalid("quantity")}>
                <legend>{k.quantity}</legend>
                <div className="es-kurumsal__chips">
                  {ADET_SECENEKLERI.map((a) => (
                    <label className="es-chip" key={a}>
                      <input name="quantity" type="radio" value={a} />
                      <span>{opt(a)}</span>
                    </label>
                  ))}
                </div>
                {errors.quantity ? <p className="es-field__err" id="k-hata-quantity">{errors.quantity}</p> : null}
              </fieldset>

              <fieldset className="es-kurumsal__set">
                <legend>{k.products}</legend>
                <p className="es-kurumsal__hint">{k.productsHint}</p>
                {URUN_GRUPLARI.map((g) => (
                  <div className="es-kurumsal__group" key={g.line}>
                    <span className="es-kurumsal__group-name">{t.products[g.line].name}</span>
                    <div className="es-kurumsal__chips">
                      {g.sizes.map((size) => (
                        <label className="es-chip" key={size}>
                          <input name="products" type="checkbox" value={urunDegeri(g.name, size)} />
                          <span>{fmt.grams(size)}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="es-kurumsal__chips">
                  <label className="es-chip">
                    <input name="products" type="checkbox" value={KARARSIZ} />
                    <span>{opt(KARARSIZ)}</span>
                  </label>
                </div>
              </fieldset>

              <fieldset className="es-kurumsal__set">
                <legend>{k.occasion}</legend>
                <div className="es-kurumsal__chips">
                  {VESILE_SECENEKLERI.map((v) => (
                    <label className="es-chip" key={v}>
                      <input name="occasions" type="checkbox" value={v} />
                      <span>{opt(v)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="es-kurumsal__set">
                <legend>{k.customization}</legend>
                <div className="es-kurumsal__chips">
                  {KISISEL_SECENEKLERI.map((c) => (
                    <label className="es-chip" key={c}>
                      <input name="customizations" type="checkbox" value={c} />
                      <span>{opt(c)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="es-field es-kurumsal__date">
                <label htmlFor="k-deadline">{k.deadline}</label>
                <input id="k-deadline" name="deadline" type="date" />
              </div>

              <div className="es-field">
                <label htmlFor="k-message">{k.message}</label>
                <textarea
                  id="k-message"
                  maxLength={2000}
                  name="message"
                  placeholder={k.messagePlaceholder}
                  rows={4}
                />
              </div>

              <div className="es-field">
                <span className="es-kurumsal__label" id="k-files-label">
                  {k.files}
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
                    {k.addFile} <span aria-hidden="true">+</span>
                  </button>
                  <p className="es-upload__hint">
                    {k.filesHint(MAX_DOSYA, MAX_DOSYA_MB)}
                  </p>
                  {files.length > 0 ? (
                    <ul className="es-upload__list">
                      {files.map((f, i) => (
                        <li key={`${f.name}-${f.size}`}>
                          <span className="es-upload__name">{f.name}</span>
                          <span className="es-upload__size">{sizeLabel(f.size)}</span>
                          <button className="es-line__remove" onClick={() => removeFile(i)} type="button">
                            {t.common.remove}
                            <span className="es-sr"> {f.name}</span>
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
                {k.privacy}
              </p>
              {serverError ? (
                <p className="es-field__err" role="alert">
                  {serverError}
                </p>
              ) : null}
              <button className="es-checkout" disabled={sending} type="submit">
                {sending ? t.common.sending : k.submit}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

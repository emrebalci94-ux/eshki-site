import { useEffect, useState } from "react";

import { adminListProducts, adminSaveProducts, type AdminProduct } from "@/lib/api/orders.functions";
import { formatTL } from "./catalog";
import { formatDate } from "./panel-utils";

interface Row extends AdminProduct {
  priceText: string;
}

function parsePrice(text: string): number | null {
  const t = text.trim().replace(/\s|TL/gi, "");
  // "1.039,50" ve "781,50" Türkçe yazımdır; "781.50" gibi tek noktalı ondalık da kabul edilir.
  const normalized = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /^\d+\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, "");
  const n = normalized === "" ? Number.NaN : Number(normalized);
  return Number.isFinite(n) && n >= 1 && n <= 100000 ? Math.round(n * 100) / 100 : null;
}

function toText(price: number): string {
  return price.toFixed(2).replace(".", ",");
}

/** Fiyat (KDV dahil) ve stok durumu. Değişiklik sitede hemen görünür. */
export function PanelUrunler({ panelKey }: { panelKey: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [saved, setSaved] = useState<AdminProduct[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const res = await adminListProducts({ data: { key: panelKey } });
      if (res.ok) {
        setSaved(res.products);
        setRows(res.products.map((p) => ({ ...p, priceText: toText(p.price) })));
      }
    } catch {
      setMsg({ ok: false, text: "Ürünler okunamadı." });
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelKey]);

  if (!rows) return <p className="es-panel__empty">Ürünler yükleniyor…</p>;

  const dirty = rows.some((r) => {
    const s = saved.find((x) => x.sku === r.sku);
    return !s || s.active !== r.active || s.kdv !== r.kdv || parsePrice(r.priceText) !== s.price;
  });
  const invalid = rows.some((r) => parsePrice(r.priceText) === null);

  async function save() {
    if (!rows || invalid) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await adminSaveProducts({
        data: {
          key: panelKey,
          products: rows.map((r) => ({ sku: r.sku, price: parsePrice(r.priceText) ?? r.price, active: r.active, kdv: r.kdv })),
        },
      });
      if (!res.ok) throw new Error("fail");
      setMsg({ ok: true, text: "Kaydedildi. Sitede yeni fiyatlar ve stok durumu hemen görünür." });
      await load();
    } catch {
      setMsg({ ok: false, text: "Kaydedilemedi. Fiyatları kontrol edip yeniden deneyin." });
    } finally {
      setBusy(false);
    }
  }

  function update(sku: string, patch: Partial<Row>) {
    setRows((prev) => (prev ? prev.map((r) => (r.sku === sku ? { ...r, ...patch } : r)) : prev));
    setMsg(null);
  }

  return (
    <div className="es-urunler">
      <p className="es-panel__msg">
        Fiyatlar KDV dahil, sitede görünen fiyattır; ödeme her zaman buradaki fiyattan alınır. KDV oranı faturadaki ayrım ve
        kurumsal tekliflerdeki KDV hariç fiyat için kullanılır (nar ekşisi %1). "Tükendi" yapılan ürün sitede görünmeye devam eder
        ama sepete eklenemez.
      </p>
      <div className="es-panel__table">
        <table className="es-urunler__table">
          <thead>
            <tr>
              <th scope="col">Ürün</th>
              <th scope="col">Fiyat (TL, KDV dahil)</th>
              <th scope="col">KDV</th>
              <th scope="col">Stok</th>
              <th scope="col">Son değişiklik</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const bad = parsePrice(r.priceText) === null;
              const s = saved.find((x) => x.sku === r.sku);
              return (
                <tr data-soldout={!r.active} key={r.sku}>
                  <td data-label="Ürün">
                    <strong>{r.name}</strong>
                    <span className="es-panel__muted"> · {r.sku}</span>
                  </td>
                  <td data-label="Fiyat">
                    <label className="es-sr" htmlFor={`pr-${r.sku}`}>
                      {r.name} fiyatı
                    </label>
                    <input
                      aria-invalid={bad}
                      className="es-urunler__price"
                      id={`pr-${r.sku}`}
                      inputMode="decimal"
                      onChange={(e) => update(r.sku, { priceText: e.target.value })}
                      type="text"
                      value={r.priceText}
                    />
                    {s && !bad && parsePrice(r.priceText) !== s.price ? (
                      <span className="es-panel__muted"> eski: {formatTL(s.price)}</span>
                    ) : null}
                  </td>
                  <td data-label="KDV">
                    <label className="es-sr" htmlFor={`kdv-${r.sku}`}>
                      {r.name} KDV oranı
                    </label>
                    <select
                      className="es-panel__select"
                      id={`kdv-${r.sku}`}
                      onChange={(e) => update(r.sku, { kdv: Number(e.target.value) })}
                      value={r.kdv}
                    >
                      {[1, 10, 20, 0].map((k) => (
                        <option key={k} value={k}>
                          %{k}
                        </option>
                      ))}
                    </select>
                    {!bad ? (
                      <span className="es-panel__muted">
                        {" "}
                        hariç {formatTL((parsePrice(r.priceText) ?? 0) / (1 + r.kdv / 100))}
                      </span>
                    ) : null}
                  </td>
                  <td data-label="Stok">
                    <button
                      aria-pressed={r.active}
                      className="es-toggle"
                      onClick={() => update(r.sku, { active: !r.active })}
                      type="button"
                    >
                      <i aria-hidden="true" />
                      {r.active ? "Stokta" : "Tükendi"}
                    </button>
                  </td>
                  <td className="es-panel__muted" data-label="Değişiklik">
                    {formatDate(r.updatedAt)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {invalid ? <p className="es-field__err">Fiyatı sayı olarak yazın (ör. 781,00).</p> : null}
      {msg ? (
        <p className={msg.ok ? "es-panel__msg" : "es-field__err"} role="status">
          {msg.text}
        </p>
      ) : null}
      <div className="es-urunler__foot">
        <button className="es-checkout" disabled={busy || !dirty || invalid} onClick={() => void save()} type="button">
          {busy ? "Kaydediliyor" : dirty ? "Değişiklikleri kaydet" : "Değişiklik yok"}
        </button>
        {dirty ? (
          <button className="es-panel__link" onClick={() => setRows(saved.map((p) => ({ ...p, priceText: toText(p.price) })))} type="button">
            Vazgeç
          </button>
        ) : null}
      </div>
      <p className="es-panel__muted">Yeni ürün ya da gramaj eklemek için fotoğraf ve sayfa düzeni gerekir; onu site tarafında ekliyoruz.</p>
    </div>
  );
}

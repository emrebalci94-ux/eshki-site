import type { AdminOrder } from "@/lib/api/orders.functions";
import { formatTL } from "./catalog";
import legal from "./legal.json";
import { formatDate } from "./panel-utils";

const SELLER = legal.seller as Record<string, string>;

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

const BASE_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Helvetica Neue", Arial, sans-serif; color: #111; }
  .page { page-break-after: always; break-after: page; }
  .page:last-child { page-break-after: auto; break-after: auto; }
  h1, h2, p { margin: 0; }
  .muted { color: #555; }
  .toolbar { position: sticky; top: 0; display: flex; gap: 12px; align-items: center; padding: 12px 16px;
    background: #4b0004; color: #fff7ec; font-size: 14px; }
  .toolbar button { font: inherit; padding: 8px 16px; border: 0; background: #efcb2c; color: #4b0004; cursor: pointer; }
  @media print { .toolbar { display: none; } }
`;

/** A4 sipariş fişi. Hediye siparişlerinde fiyatlar basılmaz. */
function slip(o: AdminOrder): string {
  const priced = !o.gift;
  const rows = o.items
    .map(
      (it) => `<tr><td>${it.qty}</td><td>${esc(it.name)}${priced && typeof it.kdv === "number" ? ` <span class="muted">(KDV %${it.kdv})</span>` : ""}</td>${
        priced ? `<td class="r">${formatTL(it.unit)}</td><td class="r">${formatTL(it.total)}</td>` : ""
      }</tr>`,
    )
    .join("");
  const totals = priced
    ? `<tr class="sum"><td colspan="3">Ara toplam (KDV dahil)</td><td class="r">${formatTL(o.subtotal)}</td></tr>
       ${o.shipping > 0 ? `<tr class="sum"><td colspan="3">Kargo (KDV dahil)</td><td class="r">${formatTL(o.shipping)}</td></tr>` : ""}
       <tr class="sum total"><td colspan="3">Toplam</td><td class="r">${formatTL(o.total)}</td></tr>
       ${o.kdv
         .map((k) => `<tr class="sum kdv"><td colspan="3">İçindeki KDV %${k.rate} (matrah ${formatTL(k.base)})</td><td class="r">${formatTL(k.kdv)}</td></tr>`)
         .join("")}`
    : "";
  return `<section class="page slip">
    <header>
      <div><p class="brand">Eshki</p><p class="muted">Nar ekşisi · eshki.com.tr</p></div>
      <div class="r"><h1>${priced ? "Sipariş fişi" : "Hediye fişi"}</h1><p>${esc(o.code)}</p><p class="muted">${esc(formatDate(o.createdAt))}</p></div>
    </header>
    <div class="cols">
      <div><h2>Teslimat</h2><p><strong>${esc(o.name)}</strong></p><p>${esc(o.address)}</p><p>${esc(o.city)}</p><p>${esc(o.phone)}</p></div>
      <div><h2>Satıcı</h2><p>${esc(SELLER.unvan ?? "")}</p><p>${esc(SELLER.adres ?? "")}</p><p>${esc(SELLER.telefon ?? "")} · ${esc(SELLER.eposta ?? "")}</p></div>
    </div>
    <table>
      <thead><tr><th>Adet</th><th>Ürün</th>${priced ? '<th class="r">Birim</th><th class="r">Tutar</th>' : ""}</tr></thead>
      <tbody>${rows}${totals}</tbody>
    </table>
    ${o.gift ? `<div class="note"><h2>Hediye notu</h2><p>${esc(o.giftNote || "—")}</p></div>` : ""}
    ${o.note ? `<div class="note"><h2>Müşteri notu</h2><p>${esc(o.note)}</p></div>` : ""}
    <footer class="muted">Afiyet olsun. Sorularınız için ${esc(SELLER.telefon ?? "")} · ${esc(SELLER.eposta ?? "")}</footer>
  </section>`;
}

const SLIP_CSS = `
  @page { size: A4; margin: 16mm; }
  .slip { font-size: 12pt; padding: 8mm 0; }
  .slip header { display: flex; justify-content: space-between; border-bottom: 2px solid #4b0004; padding-bottom: 12px; margin-bottom: 18px; }
  .slip .brand { font-family: "Bodoni Moda", Didot, Georgia, serif; font-size: 30pt; font-style: italic; color: #4b0004; }
  .slip h1 { font-size: 16pt; }
  .slip h2 { font-size: 10pt; text-transform: uppercase; letter-spacing: .08em; color: #863b2b; margin-bottom: 6px; }
  .slip .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 20px; }
  .slip table { width: 100%; border-collapse: collapse; }
  .slip th, .slip td { padding: 8px 6px; border-bottom: 1px solid #ddd; text-align: left; }
  .slip th { font-size: 10pt; color: #555; }
  .slip .r { text-align: right; }
  .slip .sum td { border-bottom: 0; }
  .slip .total td { font-weight: 700; border-top: 2px solid #111; }
  .slip .note.gift p { font-size: 15pt; font-family: Georgia, serif; font-style: italic; }
  .slip .kdv td { color: #555; font-size: 10pt; padding-top: 2px; padding-bottom: 2px; }
  .slip .note { margin-top: 18px; padding: 12px; border: 1px solid #ddd; }
  .slip footer { margin-top: 28px; font-size: 10pt; }
  @media screen { body { background: #ddd; } .slip { max-width: 210mm; margin: 16px auto; padding: 14mm 16mm; background: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.2); } }
`;

/** Etiket ve paket fişi için gereken en az bilgi (depo ekranı fiyat görmez). */
export interface PrintJob {
  code: string;
  createdAt: string;
  name: string;
  company?: string;
  address: string;
  city: string;
  phone: string;
  gift: boolean;
  giftNote: string;
  note: string;
  items: { name: string; qty: number }[];
}

/** Fiyatsız paket fişi: kutuya konur; hediye notu varsa büyük basılır. */
function packSlip(o: PrintJob): string {
  return `<section class="page slip">
    <header>
      <div><p class="brand">Eshki</p><p class="muted">Nar ekşisi · eshki.com.tr</p></div>
      <div class="r"><h1>${o.gift ? "Hediye paketi" : "Paket fişi"}</h1><p>${esc(o.code)}</p><p class="muted">${esc(formatDate(o.createdAt))}</p></div>
    </header>
    <div class="cols">
      <div><h2>Teslimat</h2>${o.company ? `<p><strong>${esc(o.company)}</strong></p>` : ""}<p><strong>${esc(o.name)}</strong></p><p>${esc(o.address)}</p><p>${esc(o.city)}</p><p>${esc(o.phone)}</p></div>
      <div><h2>Gönderen</h2><p>Eshki</p><p>${esc(SELLER.adres ?? "")}</p><p>${esc(SELLER.telefon ?? "")} · ${esc(SELLER.eposta ?? "")}</p></div>
    </div>
    <table><thead><tr><th>Adet</th><th>Ürün</th></tr></thead>
      <tbody>${o.items.map((it) => `<tr><td>${it.qty}</td><td>${esc(it.name)}</td></tr>`).join("")}</tbody></table>
    ${o.gift ? `<div class="note gift"><h2>Hediye notu</h2><p>${esc(o.giftNote || "—")}</p></div>` : ""}
    <footer class="muted">Afiyet olsun. Sorularınız için ${esc(SELLER.telefon ?? "")} · ${esc(SELLER.eposta ?? "")}</footer>
  </section>`;
}

/** 10 x 15 cm kargo etiketi (termal etiket yazıcısı için). */
function label(o: PrintJob): string {
  const count = o.items.reduce((n, it) => n + it.qty, 0);
  return `<section class="page label">
    <div class="from"><p class="cap">Gönderen</p><p><strong>Eshki</strong> · ${esc(SELLER.telefon ?? "")}</p><p>${esc(SELLER.adres ?? "")}</p></div>
    <div class="to">
      <p class="cap">Alıcı</p>
      ${o.company ? `<p class="company">${esc(o.company)}</p>` : ""}
      <p class="name">${esc(o.name)}</p>
      <p class="addr">${esc(o.address)}</p>
      <p class="city">${esc(o.city.toLocaleUpperCase("tr-TR"))}</p>
      <p class="tel">${esc(o.phone)}</p>
    </div>
    <div class="meta">
      <p class="code">${esc(o.code)}</p>
      <p>${count} ürün${o.gift ? " · <strong>HEDİYE</strong>" : ""}</p>
      <p class="items">${o.items.map((it) => `${it.qty} x ${esc(it.name)}`).join("<br>")}</p>
      <p class="fragile">CAM ŞİŞE · DİKKATLİ TAŞIYINIZ</p>
    </div>
  </section>`;
}

const LABEL_CSS = `
  @page { size: 100mm 150mm; margin: 0; }
  .label { width: 100mm; height: 150mm; padding: 6mm; display: grid; grid-template-rows: auto 1fr auto; gap: 4mm; overflow: hidden; font-size: 10pt; }
  .label .cap { font-size: 8pt; text-transform: uppercase; letter-spacing: .1em; color: #555; margin-bottom: 1mm; }
  .label .from { border-bottom: 1px solid #000; padding-bottom: 3mm; font-size: 8.5pt; }
  .label .to { display: grid; align-content: start; gap: 1.5mm; }
  .label .name { font-size: 16pt; font-weight: 700; }
  .label .company { font-size: 12pt; font-weight: 700; }
  .label .addr { font-size: 12pt; line-height: 1.3; }
  .label .city { font-size: 15pt; font-weight: 700; }
  .label .tel { font-size: 12pt; }
  .label .meta { border-top: 2px solid #000; padding-top: 3mm; display: grid; gap: 1mm; }
  .label .code { font-size: 15pt; font-weight: 700; letter-spacing: .04em; }
  .label .items { font-size: 8.5pt; }
  .label .fragile { margin-top: 1mm; font-size: 9pt; font-weight: 700; text-align: center; border: 1.5px solid #000; padding: 1.5mm; }
  @media screen { body { background: #ddd; } .label { background: #fff; margin: 16px auto; box-shadow: 0 2px 8px rgba(0,0,0,.2); } }
`;

function openPrint(title: string, count: string, css: string, body: string): boolean {
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title} · Eshki</title><style>${BASE_CSS}${css}</style></head>
    <body><div class="toolbar"><span>${count}</span><button onclick="window.print()">Yazdır</button></div>${body}
    <script>window.addEventListener('load',function(){setTimeout(function(){window.print()},300)})</script></body></html>`;
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}

/** Yönetici paneli: fiyatlı A4 fiş ya da kargo etiketi. */
export function printOrders(orders: AdminOrder[], kind: "fis" | "etiket"): boolean {
  if (orders.length === 0) return false;
  if (kind === "fis") return openPrint("Sipariş fişleri", `${orders.length} fiş · A4`, SLIP_CSS, orders.map(slip).join(""));
  return printJobs(orders, "etiket");
}

/** Depo ekranı: kargo etiketi (10x15) ya da fiyatsız paket fişi (A4). */
export function printJobs(jobs: PrintJob[], kind: "etiket" | "paket"): boolean {
  if (jobs.length === 0) return false;
  return kind === "etiket"
    ? openPrint("Kargo etiketleri", `${jobs.length} etiket · 10 x 15 cm`, LABEL_CSS, jobs.map(label).join(""))
    : openPrint("Paket fişleri", `${jobs.length} paket fişi · A4`, SLIP_CSS, jobs.map(packSlip).join(""));
}

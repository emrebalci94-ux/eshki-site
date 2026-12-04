import { CARGO_COMPANIES, type AdminOrder, type OrderStatus, type PaymentState } from "@/lib/api/orders.functions";

export const STATUS: { id: OrderStatus; label: string }[] = [
  { id: "yeni", label: "Yeni" },
  { id: "arandi", label: "Hazırlanıyor" },
  { id: "kargoda", label: "Kargoda" },
  { id: "teslim", label: "Teslim edildi" },
  { id: "iptal", label: "İptal" },
];

/** Ödeme sistemi tarafından konan durumlar: elle seçilmez, ayrı sekmelerde görünür. */
export const PAYMENT_TABS: { id: OrderStatus; label: string }[] = [
  { id: "odeme_bekliyor", label: "Ödeme bekleyen" },
  { id: "odeme_basarisiz", label: "Ödeme başarısız" },
];

export const PAYMENT_LABEL: Record<PaymentState, string> = {
  yok: "—",
  bekliyor: "Bekliyor",
  odendi: "Ödendi",
  basarisiz: "Başarısız",
  tutar_hatasi: "Tutar hatası",
};

export function statusLabel(status: OrderStatus): string {
  return [...STATUS, ...PAYMENT_TABS].find((s) => s.id === status)?.label ?? status;
}

export function cargoLabel(id: string): string {
  return CARGO_COMPANIES.find((c) => c.id === id)?.label ?? id;
}

export function isPaymentStatus(status: OrderStatus): boolean {
  return status === "odeme_bekliyor" || status === "odeme_basarisiz";
}

/** Hazırlanması gereken siparişler: ödemesi alınmış, henüz kargoya verilmemiş. */
export function needsPreparing(o: AdminOrder): boolean {
  return o.status === "yeni" || o.status === "arandi";
}

/** Ciroya sayılan sipariş: ödemesi tamam (ya da eski telefonla sipariş) ve iptal değil. */
export function countsAsSale(o: AdminOrder): boolean {
  return !isPaymentStatus(o.status) && o.status !== "iptal" && (o.payment === "odendi" || o.payment === "yok");
}

/** Veritabanı tarihleri UTC "YYYY-MM-DD HH:MM:SS" biçimindedir. */
export function parseUtc(value: string): Date {
  return new Date(`${value.replace(" ", "T")}Z`);
}

export function formatDate(value: string): string {
  const d = parseUtc(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short" });
}

const IST_OFFSET_MS = 3 * 3600 * 1000; // Türkiye yıl boyu UTC+3

/** İstanbul saatine göre gün anahtarı: "2026-12-05". */
export function istDay(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** İstanbul saatine göre bugünün, bu haftanın (pazartesi) ve bu ayın başlangıç günleri. */
export function istRanges(now = new Date()) {
  const local = new Date(now.getTime() + IST_OFFSET_MS);
  const today = local.toISOString().slice(0, 10);
  const weekday = (local.getUTCDay() + 6) % 7; // pazartesi = 0
  const monday = new Date(local.getTime() - weekday * 86400000).toISOString().slice(0, 10);
  const month = `${today.slice(0, 7)}-01`;
  return { today, monday, month };
}

export function daysAgo(n: number, now = new Date()): string {
  return istDay(new Date(now.getTime() - n * 86400000));
}

function csvCell(value: string | number): string {
  const s = typeof value === "number" ? value.toFixed(2).replace(".", ",") : value;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Excel'de doğrudan açılan CSV (Türkçe Excel: noktalı virgül, UTF-8 BOM). */
export function downloadCsv(orders: AdminOrder[]) {
  const head = [
    "Sipariş no",
    "Tarih",
    "Durum",
    "Ödeme",
    "Müşteri",
    "Telefon",
    "E-posta",
    "Şehir",
    "Adres",
    "Ürünler",
    "Adet",
    "Ara toplam",
    "Kargo",
    "Toplam",
    "KDV dökümü",
    "Toplam KDV",
    "Kargo firması",
    "Takip no",
    "Hediye",
    "Not",
  ];
  const rows = orders.map((o) => [
    o.code,
    formatDate(o.createdAt),
    statusLabel(o.status),
    PAYMENT_LABEL[o.payment] + (o.testPayment ? " (test)" : ""),
    o.name,
    o.phone,
    o.email,
    o.city,
    o.address,
    o.items.map((it) => `${it.qty} x ${it.name}`).join(", "),
    String(o.itemCount),
    o.subtotal,
    o.shipping,
    o.total,
    o.kdv.map((k) => `%${k.rate}: ${k.kdv.toFixed(2).replace(".", ",")}`).join(" / "),
    o.kdv.reduce((t, k) => t + k.kdv, 0),
    o.cargoCompany ? cargoLabel(o.cargoCompany) : "",
    o.trackingNo,
    o.gift ? `Evet${o.giftNote ? `: ${o.giftNote}` : ""}` : "",
    o.note,
  ]);
  const text = [head, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n");
  const blob = new Blob(["﻿", text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `eshki-siparisler-${istDay(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

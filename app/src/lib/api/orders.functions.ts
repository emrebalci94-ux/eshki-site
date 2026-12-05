// Client-side API for the PHP backend on the Plesk host (public_html/api/*.php).
import type { TalepDurumu } from "@/site/kurumsal-options";

export type OrderStatus = "yeni" | "arandi" | "kargoda" | "teslim" | "iptal" | "odeme_bekliyor" | "odeme_basarisiz";
export type PaymentState = "yok" | "bekliyor" | "odendi" | "basarisiz" | "tutar_hatasi";

export interface OrderLine {
  sku: string;
  name: string;
  grams: number;
  qty: number;
  unit: number;
  total: number;
  /** KDV oranı (%); eski siparişlerde yok */
  kdv?: number;
}

export interface KdvRow {
  rate: number;
  base: number;
  kdv: number;
}

export interface AdminOrder {
  code: string;
  createdAt: string;
  status: OrderStatus;
  name: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  note: string;
  gift: boolean;
  giftNote: string;
  items: OrderLine[];
  subtotal: number;
  itemCount: number;
  payment: PaymentState;
  shipping: number;
  total: number;
  paid: number | null;
  paymentType: string;
  installment: number | null;
  failedReason: string;
  testPayment: boolean;
  paidAt: string;
  cargoCompany: CargoCompany | "";
  trackingNo: string;
  trackingUrl: string;
  shippedAt: string;
  kdv: KdvRow[];
  packedAt: string;
  packedBy: string;
  /** Siparişin verildiği site dili (tr, en, ar, it, fr). */
  lang?: string;
  events: JobEvent[];
}

export interface JobEvent {
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export type CargoCompany = "yurtici" | "aras" | "mng";

export const CARGO_COMPANIES: { id: CargoCompany; label: string }[] = [
  { id: "yurtici", label: "Yurtiçi Kargo" },
  { id: "aras", label: "Aras Kargo" },
  { id: "mng", label: "MNG Kargo (DHL eCommerce)" },
];

export type PanelState = "ok" | "unset" | "denied" | "nodb";

export interface AdminRequest {
  code: string;
  createdAt: string;
  status: TalepDurumu;
  company: string;
  contactName: string;
  role: string;
  phone: string;
  email: string;
  city: string;
  quantity: string;
  products: string[];
  customizations: string[];
  occasions?: string[];
  /** Formun doldurulduğu site dili. */
  lang?: string;
  deadline: string;
  message: string;
  files: { name: string; size: number; type: string }[];
  followUp: string;
  notes: { id: number; at: string; text: string }[];
  quotes: AdminQuote[];
}

export type QuoteStatus = "taslak" | "gonderildi" | "onaylandi" | "odendi" | "iptal";

export interface QuoteLine {
  name: string;
  qty: number;
  /** KDV hariç birim fiyat, TL */
  unit: number;
  /** KDV oranı (%) */
  kdv: number;
}

export interface QuoteBilling {
  unvan: string;
  vergiDairesi: string;
  vergiNo: string;
  adres: string;
  email?: string;
}

export interface AdminQuote {
  id: number;
  quoteNo: string;
  token: string;
  url: string;
  status: QuoteStatus;
  createdAt: string;
  sentAt: string;
  viewedAt: string;
  validUntil: string;
  lines: QuoteLine[];
  kdvRate: number;
  shippingKdv: number;
  kdvBreakdown: KdvRow[];
  shipping: number;
  note: string;
  subtotal: number;
  kdv: number;
  total: number;
  approvedAt: string;
  approverName: string;
  billing: QuoteBilling | null;
  paymentMethod: "" | "kart" | "havale";
  payment: string;
  paidAt: string;
  testPayment: boolean;
  failedReason: string;
  shipStatus: "" | "hazirlaniyor" | "kargoda";
  cargoCompany: string;
  trackingNo: string;
  trackingUrl: string;
  shippedAt: string;
  packedBy: string;
}

export interface PublicQuote {
  ok: true;
  quoteNo: string;
  status: QuoteStatus;
  expired: boolean;
  createdAt: string;
  validUntil: string;
  company: string;
  contactName: string;
  email: string;
  lines: QuoteLine[];
  shipping: number;
  kdvRate: number;
  shippingKdv: number;
  kdvBreakdown: KdvRow[];
  subtotal: number;
  kdv: number;
  total: number;
  note: string;
  paymentMethod: "" | "kart" | "havale";
  payment: string;
  approvedAt: string;
  approverName: string;
  billing: QuoteBilling | null;
  seller: Record<string, string> | null;
  cardReady: boolean;
  havaleReady: boolean;
  bank?: { bank: string; holder: string; iban: string };
  iframeToken?: string;
  testMode?: boolean;
}

export function getQuote(token: string, preview = false) {
  const q = new URLSearchParams({ t: token });
  if (preview) q.set("onizleme", "1");
  return request<PublicQuote>(`/api/teklif.php?${q.toString()}`, { cache: "no-store" });
}

export function approveQuote(data: {
  t: string;
  name: string;
  email: string;
  billing: QuoteBilling;
  method: "kart" | "havale";
  accept: boolean;
}) {
  return post<PublicQuote>("/api/teklif.php", { action: "approve", ...data });
}

export function payQuote(t: string) {
  return post<PublicQuote>("/api/teklif.php", { action: "pay", t });
}

export class ApiError extends Error {
  constructor(
    public code: string,
    public reason: string | null = null,
  ) {
    super(code);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: "same-origin", ...init });
  const json = (await res.json().catch(() => null)) as (T & { error?: string; reason?: string | null }) | null;
  if (!res.ok || json === null) {
    throw new ApiError(json?.error ?? `HTTP_${res.status}`, json?.reason ?? null);
  }
  return json;
}

function post<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

type Args<D> = { data: D };

// ── Ödeme ──────────────────────────────────────────────────────────────

export interface CheckoutInput {
  customer: {
    name: string;
    phone: string;
    email: string;
    city: string;
    address: string;
    note?: string;
    gift?: boolean;
    giftNote?: string;
  };
  items: { sku: string; qty: number }[];
  contract: boolean;
  website?: string;
  lang?: string;
}

export interface CheckoutStarted {
  ok: true;
  code: string;
  statusToken: string;
  iframeToken: string;
  total: number;
  testMode: boolean;
}

export function startPayment({ data }: Args<CheckoutInput>) {
  return post<CheckoutStarted>("/api/odeme-baslat.php", data);
}

export function paymentStatus(code: string, statusToken: string) {
  const q = new URLSearchParams({ code, t: statusToken });
  return request<{ ok: true; payment: PaymentState; total: number }>(`/api/odeme-durum.php?${q.toString()}`, {
    cache: "no-store",
  });
}

export interface LiveProduct {
  sku: string;
  price: number;
  active: boolean;
  kdv: number;
}

export function liveProducts() {
  return request<{ ok: boolean; products: LiveProduct[] }>("/api/urunler.php", { cache: "no-store" });
}

export function publicSettings() {
  return request<{ shipping: number; paymentReady: boolean; banner: { text: string; until: string } | null }>(
    "/api/ayarlar.php",
    { cache: "no-store" },
  );
}

// ── Panel ──────────────────────────────────────────────────────────────

function panel<T>(action: string, data: object) {
  return post<T>("/api/panel.php", { action, ...data });
}

export function adminSetupPassword({ data }: Args<{ password: string }>) {
  return panel<{ ok: boolean; reason: "nodb" | "exists" | "created" }>("setup", data);
}

export function adminListOrders({ data }: Args<{ key: string }>) {
  return panel<{ state: PanelState; orders: AdminOrder[] }>("listOrders", data);
}

export function adminSetStatus({ data }: Args<{ key: string; code: string; status: OrderStatus }>) {
  return panel<{ ok: boolean }>("setStatus", data);
}

export function adminListRequests({ data }: Args<{ key: string }>) {
  return panel<{ state: PanelState; requests: AdminRequest[]; today: string }>("listRequests", data);
}

export function adminAddNote({ data }: Args<{ key: string; code: string; text: string }>) {
  return panel<{ ok: boolean; id: number }>("addNote", data);
}

export function adminDeleteNote({ data }: Args<{ key: string; id: number }>) {
  return panel<{ ok: boolean }>("deleteNote", data);
}

export function adminSetFollowUp({ data }: Args<{ key: string; code: string; date: string }>) {
  return panel<{ ok: boolean }>("setFollowUp", data);
}

export function adminSaveQuote({
  data,
}: Args<{
  key: string;
  code: string;
  id?: number;
  lines: QuoteLine[];
  kdvRate: number;
  shipping: number;
  shippingKdv: number;
  validUntil: string;
  note: string;
}>) {
  return panel<{ ok: boolean; quote: AdminQuote }>("saveQuote", data);
}

export function adminSendQuote({ data }: Args<{ key: string; id: number }>) {
  return panel<{ ok: boolean; mailed: boolean; quote: AdminQuote }>("sendQuote", data);
}

export function adminQuoteAction({ data }: Args<{ key: string; id: number; op: "havale_geldi" | "iptal" | "sil" }>) {
  return panel<{ ok: boolean }>("quoteAction", data);
}

export function adminSetRequestStatus({ data }: Args<{ key: string; code: string; status: TalepDurumu }>) {
  return panel<{ ok: boolean }>("setRequestStatus", data);
}

export function adminGetRequestFile({ data }: Args<{ key: string; code: string; index: number }>) {
  return panel<{ ok: false } | { ok: true; name: string; type: string; data: string }>("getRequestFile", data);
}

export interface PanelSettings {
  ok: boolean;
  merchantId: string;
  hasKey: boolean;
  hasSalt: boolean;
  testMode: boolean;
  shipping: number;
  callbackUrl: string;
  notifyEmails: string;
  bank: { bank: string; holder: string; iban: string };
  kurumsalKdv: number;
  kargoKdv: number;
  bannerText: string;
  bannerUntil: string;
}

export function adminGetSettings({ data }: Args<{ key: string }>) {
  return panel<PanelSettings>("getSettings", data);
}

export function adminSetSettings({
  data,
}: Args<{
  key: string;
  merchantId: string;
  merchantKey: string;
  merchantSalt: string;
  testMode: boolean;
  shipping: number;
  notifyEmails: string;
  bank?: { bank: string; holder: string; iban: string };
  kurumsalKdv?: number;
  kargoKdv?: number;
  bannerText?: string;
  bannerUntil?: string;
}>) {
  return panel<{ ok: boolean }>("setSettings", data);
}

export function adminShipOrder({
  data,
}: Args<{ key: string; code: string; company: CargoCompany; trackingNo: string; notify: boolean }>) {
  return panel<{ ok: boolean; mailed: boolean; trackingUrl: string }>("shipOrder", data);
}

export interface AdminProduct {
  sku: string;
  name: string;
  grams: number;
  price: number;
  active: boolean;
  kdv: number;
  updatedAt: string;
}

export function adminListProducts({ data }: Args<{ key: string }>) {
  return panel<{ ok: boolean; products: AdminProduct[] }>("listProducts", data);
}

export function adminSaveProducts({
  data,
}: Args<{ key: string; products: { sku: string; price: number; active: boolean; kdv: number }[] }>) {
  return panel<{ ok: boolean }>("saveProducts", data);
}


// ── Depo ekibi (panel yönetimi) ─────────────────────────────────────────

export interface StaffUser {
  id: number;
  name: string;
  active: boolean;
  createdAt: string;
  lastLogin: string;
}

export function adminListStaff({ data }: Args<{ key: string }>) {
  return panel<{ ok: boolean; staff: StaffUser[] }>("listStaff", data);
}

export function adminAddStaff({ data }: Args<{ key: string; name: string; password: string }>) {
  return panel<{ ok: boolean }>("addStaff", data);
}

export function adminUpdateStaff({ data }: Args<{ key: string; id: number; active?: boolean; password?: string }>) {
  return panel<{ ok: boolean }>("updateStaff", data);
}

// ── Depo ekranı ─────────────────────────────────────────────────────────

export interface DepoJob {
  kind: "siparis" | "kurumsal";
  ref: string;
  createdAt: string;
  status: OrderStatus;
  name: string;
  company: string;
  phone: string;
  city: string;
  address: string;
  note: string;
  gift: boolean;
  giftNote: string;
  items: { name: string; qty: number }[];
  packedAt: string;
  packedBy: string;
  cargoCompany: string;
  trackingNo: string;
  shippedAt: string;
  testPayment: boolean;
  events: JobEvent[];
}

function depo<T>(action: string, data: object) {
  return post<T>("/api/depo.php", { action, ...data });
}

export const depoApi = {
  login: (name: string, password: string) => depo<{ ok: true; token: string; name: string }>("login", { name, password }),
  list: (token: string) =>
    depo<{ ok: true; name: string; jobs: DepoJob[]; cargo: { id: CargoCompany; label: string }[] }>("list", { token }),
  start: (token: string, ref: string) => depo<{ ok: true }>("start", { token, ref }),
  pack: (token: string, ref: string) => depo<{ ok: true }>("pack", { token, ref }),
  unpack: (token: string, ref: string) => depo<{ ok: true }>("unpack", { token, ref }),
  ship: (token: string, ref: string, company: CargoCompany, trackingNo: string) =>
    depo<{ ok: true; mailed: boolean }>("ship", { token, ref, company, trackingNo }),
  printed: (token: string, refs: string[], kind: "etiket" | "paket") => depo<{ ok: true }>("printed", { token, refs, kind }),
  logout: (token: string) => depo<{ ok: true }>("logout", { token }),
};

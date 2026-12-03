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
}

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
  deadline: string;
  message: string;
  files: { name: string; size: number; type: string }[];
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

export function publicSettings() {
  return request<{ shipping: number; paymentReady: boolean }>("/api/ayarlar.php", { cache: "no-store" });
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
  return panel<{ state: PanelState; requests: AdminRequest[] }>("listRequests", data);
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
}

export function adminGetSettings({ data }: Args<{ key: string }>) {
  return panel<PanelSettings>("getSettings", data);
}

export function adminSetSettings({
  data,
}: Args<{ key: string; merchantId: string; merchantKey: string; merchantSalt: string; testMode: boolean; shipping: number }>) {
  return panel<{ ok: boolean }>("setSettings", data);
}

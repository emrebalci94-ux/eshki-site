import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { findVariant } from "@/site/catalog";
import { TALEP_DURUMLARI, type TalepDosyasi, type TalepDurumu } from "@/site/kurumsal-options";
import { bindings } from "../bindings.server";
import { ensureRequestsTable } from "./kurumsal.server";

export type OrderStatus = "yeni" | "arandi" | "kargoda" | "teslim" | "iptal";
const STATUSES = ["yeni", "arandi", "kargoda", "teslim", "iptal"] as const;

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
}

export type PanelState = "ok" | "unset" | "denied" | "nodb";

const OrderInput = z.object({
  customer: z.object({
    name: z.string().trim().min(3).max(120),
    phone: z.string().trim().min(10).max(30),
    email: z.string().trim().max(160).optional().default(""),
    city: z.string().trim().min(2).max(60),
    address: z.string().trim().min(10).max(600),
    note: z.string().trim().max(600).optional().default(""),
    gift: z.boolean().optional().default(false),
    giftNote: z.string().trim().max(300).optional().default(""),
  }),
  items: z
    .array(z.object({ sku: z.string().max(20), qty: z.number().int().min(1).max(20) }))
    .min(1)
    .max(12),
  website: z.string().max(0).optional(),
});

function orderCode(): string {
  const now = new Date();
  const y = String(now.getUTCFullYear()).slice(2);
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(36).padStart(2, "0"))
    .join("")
    .slice(0, 5)
    .toUpperCase();
  return `ESH-${y}${m}${d}-${rand}`;
}

export const createOrder = createServerFn({ method: "POST" })
  .validator(OrderInput)
  .handler(async ({ data }) => {
    const { DB } = bindings();
    if (!DB) {
      throw new Error("ORDER_STORE_UNAVAILABLE");
    }
    const digits = data.customer.phone.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 13) {
      throw new Error("INVALID_PHONE");
    }

    const merged = new Map<string, number>();
    for (const item of data.items) {
      merged.set(item.sku, Math.min(20, (merged.get(item.sku) ?? 0) + item.qty));
    }

    const lines: OrderLine[] = [];
    for (const [sku, qty] of merged) {
      const v = findVariant(sku);
      if (!v) {
        throw new Error("UNKNOWN_ITEM");
      }
      lines.push({
        sku: v.sku,
        name: `${v.lineName} ${v.grams} g`,
        grams: v.grams,
        qty,
        unit: v.price,
        total: v.price * qty,
      });
    }

    const subtotal = lines.reduce((sum, l) => sum + l.total, 0);
    const itemCount = lines.reduce((sum, l) => sum + l.qty, 0);
    const code = orderCode();
    const c = data.customer;

    await DB.prepare(
      "INSERT INTO orders (code, name, phone, email, city, address, note, gift, gift_note, items_json, subtotal_kurus, item_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        code,
        c.name,
        c.phone,
        c.email,
        c.city,
        c.address,
        c.note,
        c.gift ? 1 : 0,
        c.gift ? c.giftNote : "",
        JSON.stringify(lines),
        Math.round(subtotal * 100),
        itemCount,
      )
      .run();

    return { code, subtotal, itemCount };
  });

type AdminEnv = ReturnType<typeof bindings> & { ADMIN_PASSWORD?: string };

function safeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

const PBKDF2_ITERATIONS = 100000;

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function b64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const bin = atob(value);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, material, 256);
  return bytesToB64(new Uint8Array(bits));
}

async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);
  const hash = await derive(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToB64(salt)}$${hash}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, salt, hash] = stored.split("$");
  if (scheme !== "pbkdf2" || !iter || !salt || !hash) return false;
  const candidate = await derive(password, b64ToBytes(salt), Number(iter));
  return safeEqual(candidate, hash);
}

async function storedPanelHash(): Promise<string | null> {
  const { DB } = bindings();
  if (!DB) return null;
  await DB.prepare(
    "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))",
  ).run();
  const row = await DB.prepare("SELECT value FROM settings WHERE key = 'panel_password'").first<{ value: string }>();
  return row?.value ?? null;
}

async function checkKey(key: string): Promise<PanelState> {
  const env = bindings() as AdminEnv;
  if (!env.DB) return "nodb";
  if (env.ADMIN_PASSWORD) {
    return safeEqual(key, env.ADMIN_PASSWORD) ? "ok" : "denied";
  }
  const stored = await storedPanelHash();
  if (!stored) return "unset";
  return (await verifyPassword(key, stored)) ? "ok" : "denied";
}

/** First-run setup: lets the owner choose the panel password once, when none exists yet. */
export const adminSetupPassword = createServerFn({ method: "POST" })
  .validator(z.object({ password: z.string().min(8).max(200) }))
  .handler(async ({ data }) => {
    const env = bindings() as AdminEnv;
    const { DB } = env;
    if (!DB) return { ok: false, reason: "nodb" as const };
    if (env.ADMIN_PASSWORD || (await storedPanelHash())) {
      return { ok: false, reason: "exists" as const };
    }
    const hash = await hashPassword(data.password);
    await DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('panel_password', ?)").bind(hash).run();
    return { ok: true, reason: "created" as const };
  });

interface OrderRow {
  code: string;
  created_at: string;
  status: string;
  name: string;
  phone: string;
  email: string | null;
  city: string;
  address: string;
  note: string | null;
  gift: number;
  gift_note: string | null;
  items_json: string;
  subtotal_kurus: number;
  item_count: number;
}

function toStatus(value: string): OrderStatus {
  return (STATUSES as readonly string[]).includes(value) ? (value as OrderStatus) : "yeni";
}

export const adminListOrders = createServerFn({ method: "POST" })
  .validator(z.object({ key: z.string().max(200) }))
  .handler(async ({ data }) => {
    const state = await checkKey(data.key);
    if (state !== "ok") {
      return { state, orders: [] as AdminOrder[] };
    }
    const { DB } = bindings();
    if (!DB) {
      return { state: "nodb" as PanelState, orders: [] as AdminOrder[] };
    }
    const res = await DB.prepare(
      "SELECT code, created_at, status, name, phone, email, city, address, note, gift, gift_note, items_json, subtotal_kurus, item_count FROM orders ORDER BY id DESC LIMIT 300",
    ).all<OrderRow>();
    const orders: AdminOrder[] = (res.results ?? []).map((row) => {
      let items: OrderLine[] = [];
      try {
        items = JSON.parse(row.items_json) as OrderLine[];
      } catch {
        items = [];
      }
      return {
        code: row.code,
        createdAt: row.created_at,
        status: toStatus(row.status),
        name: row.name,
        phone: row.phone,
        email: row.email ?? "",
        city: row.city,
        address: row.address,
        note: row.note ?? "",
        gift: row.gift === 1,
        giftNote: row.gift_note ?? "",
        items,
        subtotal: row.subtotal_kurus / 100,
        itemCount: row.item_count,
      };
    });
    return { state: "ok" as PanelState, orders };
  });

export const adminSetStatus = createServerFn({ method: "POST" })
  .validator(
    z.object({
      key: z.string().max(200),
      code: z.string().max(40),
      status: z.enum(STATUSES),
    }),
  )
  .handler(async ({ data }) => {
    const state = await checkKey(data.key);
    if (state !== "ok") {
      return { ok: false };
    }
    const { DB } = bindings();
    if (!DB) return { ok: false };
    await DB.prepare("UPDATE orders SET status = ? WHERE code = ?").bind(data.status, data.code).run();
    return { ok: true };
  });

// ── Kurumsal talepler (corporate requests) ─────────────────────────────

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

const TALEP_IDS = TALEP_DURUMLARI.map((s) => s.id) as [TalepDurumu, ...TalepDurumu[]];

interface RequestRow {
  code: string;
  created_at: string;
  status: string;
  company: string;
  contact_name: string;
  role: string | null;
  phone: string;
  email: string;
  city: string | null;
  quantity: string;
  products: string | null;
  customizations: string | null;
  deadline: string | null;
  message: string | null;
  files_json: string;
}

function parseList<T>(value: string | null): T[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export const adminListRequests = createServerFn({ method: "POST" })
  .validator(z.object({ key: z.string().max(200) }))
  .handler(async ({ data }) => {
    const state = await checkKey(data.key);
    const { DB } = bindings();
    if (state !== "ok" || !DB) {
      return { state: (DB ? state : "nodb") as PanelState, requests: [] as AdminRequest[] };
    }
    await ensureRequestsTable(DB);
    const res = await DB.prepare(
      "SELECT code, created_at, status, company, contact_name, role, phone, email, city, quantity, products, customizations, deadline, message, files_json FROM corporate_requests ORDER BY id DESC LIMIT 300",
    ).all<RequestRow>();
    const requests: AdminRequest[] = (res.results ?? []).map((row) => ({
      code: row.code,
      createdAt: row.created_at,
      status: (TALEP_IDS as string[]).includes(row.status) ? (row.status as TalepDurumu) : "yeni",
      company: row.company,
      contactName: row.contact_name,
      role: row.role ?? "",
      phone: row.phone,
      email: row.email,
      city: row.city ?? "",
      quantity: row.quantity,
      products: parseList<string>(row.products),
      customizations: parseList<string>(row.customizations),
      deadline: row.deadline ?? "",
      message: row.message ?? "",
      files: parseList<TalepDosyasi>(row.files_json).map((f) => ({ name: f.name, size: f.size, type: f.type })),
    }));
    return { state: "ok" as PanelState, requests };
  });

export const adminSetRequestStatus = createServerFn({ method: "POST" })
  .validator(z.object({ key: z.string().max(200), code: z.string().max(40), status: z.enum(TALEP_IDS) }))
  .handler(async ({ data }) => {
    const state = await checkKey(data.key);
    const { DB } = bindings();
    if (state !== "ok" || !DB) return { ok: false };
    await ensureRequestsTable(DB);
    await DB.prepare("UPDATE corporate_requests SET status = ? WHERE code = ?").bind(data.status, data.code).run();
    return { ok: true };
  });

/** Returns one uploaded file as base64 so the panel can preview or download it. */
export const adminGetRequestFile = createServerFn({ method: "POST" })
  .validator(z.object({ key: z.string().max(200), code: z.string().max(40), index: z.number().int().min(0).max(9) }))
  .handler(async ({ data }) => {
    const state = await checkKey(data.key);
    const { DB, STORAGE } = bindings();
    if (state !== "ok" || !DB || !STORAGE) return { ok: false as const };
    await ensureRequestsTable(DB);
    const row = await DB.prepare("SELECT files_json FROM corporate_requests WHERE code = ?")
      .bind(data.code)
      .first<{ files_json: string }>();
    const file = parseList<TalepDosyasi>(row?.files_json ?? null)[data.index];
    if (!file) return { ok: false as const };
    const obj = await STORAGE.get(file.key);
    if (!obj) return { ok: false as const };
    const bytes = new Uint8Array(await obj.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return { ok: true as const, name: file.name, type: file.type, data: btoa(bin) };
  });

// Server-only helpers for corporate requests. The table mirrors migrations/0004_kurumsal.sql and is
// also created on demand, so a fresh database works before the migration has run.
import type { D1Database } from "@cloudflare/workers-types";

export async function ensureRequestsTable(DB: D1Database): Promise<void> {
  await DB.prepare(
    "CREATE TABLE IF NOT EXISTS corporate_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')), status TEXT NOT NULL DEFAULT 'yeni', company TEXT NOT NULL, contact_name TEXT NOT NULL, role TEXT, phone TEXT NOT NULL, email TEXT NOT NULL, city TEXT, quantity TEXT NOT NULL, products TEXT, customizations TEXT, deadline TEXT, message TEXT, files_json TEXT NOT NULL DEFAULT '[]')",
  ).run();
}

export function requestCode(): string {
  const now = new Date();
  const y = String(now.getUTCFullYear()).slice(2);
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(36).padStart(2, "0"))
    .join("")
    .slice(0, 5)
    .toUpperCase();
  return `KRM-${y}${m}${d}-${rand}`;
}

/** File name safe for a storage key: ascii letters, digits, dot, dash. */
export function safeFileName(name: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "C", Ğ: "G", İ: "I", Ö: "O", Ş: "S", Ü: "U" };
  const ascii = name.replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => map[c] ?? c);
  const cleaned = ascii.replace(/[^A-Za-z0-9.\-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return (cleaned || "dosya").slice(-80);
}

export const CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  pdf: "application/pdf",
  svg: "image/svg+xml",
  ai: "application/postscript",
  eps: "application/postscript",
};

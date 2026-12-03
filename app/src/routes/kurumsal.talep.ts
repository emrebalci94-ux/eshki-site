import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { bindings } from "@/lib/bindings.server";
import { CONTENT_TYPES, ensureRequestsTable, requestCode, safeFileName } from "@/lib/api/kurumsal.server";
import {
  ADET_SECENEKLERI,
  KISISEL_SECENEKLERI,
  MAX_DOSYA,
  MAX_DOSYA_BYTES,
  URUN_SECENEKLERI,
  dosyaUygun,
  dosyaUzantisi,
  type TalepDosyasi,
} from "@/site/kurumsal-options";

const MAX_BODY = MAX_DOSYA * MAX_DOSYA_BYTES + 512 * 1024;

const Talep = z.object({
  company: z.string().trim().min(2).max(160),
  contactName: z.string().trim().min(3).max(120),
  role: z.string().trim().max(120),
  phone: z.string().trim().min(10).max(30),
  email: z.string().trim().email().max(160),
  city: z.string().trim().max(60),
  quantity: z.enum(ADET_SECENEKLERI),
  products: z.array(z.enum(URUN_SECENEKLERI)).max(URUN_SECENEKLERI.length),
  customizations: z.array(z.enum(KISISEL_SECENEKLERI)).max(KISISEL_SECENEKLERI.length),
  deadline: z.string().trim().max(20),
  message: z.string().trim().max(2000),
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function text(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
}

function texts(form: FormData, name: string): string[] {
  return form.getAll(name).filter((v): v is string => typeof v === "string");
}

export const Route = createFileRoute("/kurumsal/talep")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const origin = request.headers.get("origin");
        if (origin && origin !== url.origin) return json({ ok: false, error: "FORBIDDEN" }, 403);
        if (!(request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
          return json({ ok: false, error: "BAD_REQUEST" }, 400);
        }
        if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) {
          return json({ ok: false, error: "TOO_LARGE" }, 413);
        }

        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return json({ ok: false, error: "BAD_REQUEST" }, 400);
        }
        // Honeypot: bots fill the hidden field, people never see it.
        if (text(form, "website")) return json({ ok: true, code: requestCode() });

        const parsed = Talep.safeParse({
          company: text(form, "company"),
          contactName: text(form, "contactName"),
          role: text(form, "role"),
          phone: text(form, "phone"),
          email: text(form, "email"),
          city: text(form, "city"),
          quantity: text(form, "quantity"),
          products: texts(form, "products"),
          customizations: texts(form, "customizations"),
          deadline: text(form, "deadline"),
          message: text(form, "message"),
        });
        if (!parsed.success) return json({ ok: false, error: "INVALID" }, 400);
        const data = parsed.data;
        const digits = data.phone.replace(/\D/g, "");
        if (digits.length < 10 || digits.length > 13) return json({ ok: false, error: "INVALID_PHONE" }, 400);

        const files = form.getAll("files").filter((f): f is File => typeof f !== "string" && f.size > 0);
        if (files.length > MAX_DOSYA) return json({ ok: false, error: "TOO_MANY_FILES" }, 400);
        for (const f of files) {
          if (f.size > MAX_DOSYA_BYTES) return json({ ok: false, error: "FILE_TOO_LARGE" }, 413);
          if (!dosyaUygun(f.name)) return json({ ok: false, error: "FILE_TYPE" }, 400);
        }

        const { DB, STORAGE } = bindings();
        if (!DB || (files.length > 0 && !STORAGE)) return json({ ok: false, error: "UNAVAILABLE" }, 503);
        await ensureRequestsTable(DB);

        const code = requestCode();
        const stored: TalepDosyasi[] = [];
        try {
          for (const [i, f] of files.entries()) {
            const ext = dosyaUzantisi(f.name);
            const key = `kurumsal/${code}/${i + 1}-${safeFileName(f.name)}`;
            const type = CONTENT_TYPES[ext] ?? "application/octet-stream";
            await STORAGE!.put(key, await f.arrayBuffer(), { httpMetadata: { contentType: type } });
            stored.push({ key, name: f.name.slice(0, 160), size: f.size, type });
          }

          await DB.prepare(
            "INSERT INTO corporate_requests (code, company, contact_name, role, phone, email, city, quantity, products, customizations, deadline, message, files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
            .bind(
              code,
              data.company,
              data.contactName,
              data.role,
              data.phone,
              data.email,
              data.city,
              data.quantity,
              JSON.stringify(data.products),
              JSON.stringify(data.customizations),
              data.deadline,
              data.message,
              JSON.stringify(stored),
            )
            .run();
        } catch (error) {
          console.error("corporate request failed", error);
          for (const f of stored) await STORAGE?.delete(f.key).catch(() => undefined);
          return json({ ok: false, error: "UNAVAILABLE" }, 503);
        }

        return json({ ok: true, code });
      },
    },
  },
});

// Shared (client + server) option lists for the corporate request form.

export const ADET_SECENEKLERI = ["50'den az", "50–100", "100–250", "250–500", "500'den fazla"] as const;

export const URUN_SECENEKLERI = ["Nar Şişe", "Klasik Şişe", "Henüz karar vermedim"] as const;

export const KISISEL_SECENEKLERI = [
  "Logolu kutu",
  "Markaya özel kutu tasarımı",
  "Kurumsal not kartı",
  "Özel etiket",
] as const;

export const DOSYA_UZANTILARI = ["png", "jpg", "jpeg", "webp", "pdf", "svg", "ai", "eps"] as const;
export const DOSYA_KABUL = DOSYA_UZANTILARI.map((e) => `.${e}`).join(",");
export const MAX_DOSYA = 5;
export const MAX_DOSYA_MB = 10;
export const MAX_DOSYA_BYTES = MAX_DOSYA_MB * 1024 * 1024;

export function dosyaUzantisi(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function dosyaUygun(name: string): boolean {
  return (DOSYA_UZANTILARI as readonly string[]).includes(dosyaUzantisi(name));
}

export type TalepDurumu = "yeni" | "iletisim" | "teklif" | "anlasildi" | "kapandi";

export const TALEP_DURUMLARI: { id: TalepDurumu; label: string }[] = [
  { id: "yeni", label: "Yeni" },
  { id: "iletisim", label: "İletişime geçildi" },
  { id: "teklif", label: "Teklif verildi" },
  { id: "anlasildi", label: "Anlaşıldı" },
  { id: "kapandi", label: "Kapandı" },
];

export interface TalepDosyasi {
  key: string;
  name: string;
  size: number;
  type: string;
}

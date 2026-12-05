// Shared (client + server) option lists for the corporate request form.

export const ADET_SECENEKLERI = ["50'den az", "50–100", "100–250", "250–500", "500'den fazla"] as const;

/** Şişe ve gramaj seçenekleri. Değer "Nar Şişe 380 g" biçimindedir (sunucu da bu listeyi bilir). */
export const URUN_GRUPLARI = [
  { line: "nar", name: "Nar Şişe", sizes: [145, 380, 760] },
  { line: "klasik", name: "Klasik Şişe", sizes: [330, 685, 1300] },
] as const;

export const KARARSIZ = "Henüz karar vermedim";

export function urunDegeri(name: string, grams: number): string {
  return `${name} ${grams} g`;
}

export const URUN_SECENEKLERI = [
  ...URUN_GRUPLARI.flatMap((g) => g.sizes.map((s) => urunDegeri(g.name, s))),
  KARARSIZ,
];

export const VESILE_SECENEKLERI = [
  "Yılbaşı",
  "Bayram",
  "Müşteri hediyesi",
  "Çalışan hediyesi",
  "Etkinlik / organizasyon",
  "Diğer",
] as const;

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

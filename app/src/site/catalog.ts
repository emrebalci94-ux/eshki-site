export type LineId = "nar" | "klasik";

export interface Variant {
  sku: string;
  grams: number;
  price: number;
  note?: string;
  /** Panelden "tükendi" yapılan ürün; sepete eklenemez. */
  soldOut?: boolean;
  /** KDV oranı (%). Fiyat KDV dahildir. */
  kdv: number;
}

export interface ProductLine {
  id: LineId;
  name: string;
  description: string;
  thumb: string;
  shelfLife?: string;
  variants: Variant[];
}

/**
 * Sitedeki fiyatlar KDV dahil raf fiyatlarıdır (panelden değişir). Nar ekşisi %1 KDV'ye tabidir
 * (GTİP 20/21. fasıl, (I) sayılı liste); oran ürün bazında panelden değiştirilebilir.
 */
export const DEFAULT_KDV = 1;

export const STORAGE_NOTE = "+4 °C'de, güneş görmeyen bir yerde";

export const LINES: ProductLine[] = [
  {
    id: "nar",
    name: "Nar Şişe",
    description:
      "Nar biçimindeki el yapımı şişesi, mantar tıpası ve altın rengi püskülüyle. Sofrada da hediye olarak da kendini anlatır.",
    thumb: "/assets/shop/nar-sise-thumb.webp",
    shelfLife: "1 yıl",
    variants: [
      { sku: "NAR-145", grams: 145, price: 572, kdv: DEFAULT_KDV },
      { sku: "NAR-380", grams: 380, price: 781, kdv: DEFAULT_KDV, note: "Yeni gramaj" },
      { sku: "NAR-760", grams: 760, price: 951.5, kdv: DEFAULT_KDV },
    ],
  },
  {
    id: "klasik",
    name: "Klasik Şişe",
    description:
      "Aynı Eshki, her gün elinizin altında duran cam şişede. Yüzde yüz doğal; içinde yalnızca nar var.",
    thumb: "/assets/shop/klasik-sise-thumb.webp",
    variants: [
      { sku: "KLS-330", grams: 330, price: 709.5, kdv: DEFAULT_KDV },
      { sku: "KLS-685", grams: 685, price: 819.5, kdv: DEFAULT_KDV },
      { sku: "KLS-1300", grams: 1300, price: 1039.5, kdv: DEFAULT_KDV },
    ],
  },
];

/** Every 1 kg of Eshki is made from 14 kg of pomegranates (brand fact). */
export const NAR_KG_PER_KG = 14;
/** Average pomegranate weight used for the illustrative count. */
export const AVG_NAR_G = 350;

export interface CatalogItem extends Variant {
  line: LineId;
  lineName: string;
  thumb: string;
}

export const ALL_VARIANTS: CatalogItem[] = LINES.flatMap((line) =>
  line.variants.map((v) => ({ ...v, line: line.id, lineName: line.name, thumb: line.thumb })),
);

export function findVariant(sku: string): CatalogItem | undefined {
  return ALL_VARIANTS.find((v) => v.sku === sku);
}

const tl = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kgFmt = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const intFmt = new Intl.NumberFormat("tr-TR");

export function formatTL(value: number): string {
  return `${tl.format(value)} TL`;
}

export function narKg(grams: number): number {
  return (grams / 1000) * NAR_KG_PER_KG;
}

export function formatKg(value: number): string {
  return kgFmt.format(value);
}

export function narCount(grams: number): number {
  return Math.max(1, Math.round((narKg(grams) * 1000) / AVG_NAR_G));
}

export function gramsLabel(grams: number): string {
  return `${intFmt.format(grams)} g`;
}

// ── Canlı fiyat ve stok ─────────────────────────────────────────────────
// Sayfadaki fiyatlar derleme anındaki listedir. Açılışta /api/urunler.php okunur;
// panelde değişen fiyat ve "tükendi" bilgisi buradaki varyantların üzerine yazılır.

let liveVersion = 0;
let liveRequested = false;
const liveListeners = new Set<() => void>();

function applyLive(products: { sku: string; price: number; active: boolean; kdv?: number }[]) {
  for (const p of products) {
    for (const line of LINES) {
      const v = line.variants.find((x) => x.sku === p.sku);
      if (v && typeof p.price === "number" && p.price > 0) {
        v.price = p.price;
        v.soldOut = !p.active;
        if (typeof p.kdv === "number") v.kdv = p.kdv;
      }
    }
    const flat = ALL_VARIANTS.find((x) => x.sku === p.sku);
    if (flat && typeof p.price === "number" && p.price > 0) {
      flat.price = p.price;
      flat.soldOut = !p.active;
      if (typeof p.kdv === "number") flat.kdv = p.kdv;
    }
  }
  liveVersion += 1;
  for (const fn of liveListeners) fn();
}

/** Güncel fiyat ve stoğu sunucudan okur (sayfa başına bir kez; force ile yeniden). */
export function refreshLiveCatalog(force = false): Promise<void> {
  if (typeof window === "undefined" || (liveRequested && !force)) return Promise.resolve();
  liveRequested = true;
  return fetch("/api/urunler.php", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((json: { ok?: boolean; products?: { sku: string; price: number; active: boolean }[] } | null) => {
      if (json?.ok && Array.isArray(json.products)) applyLive(json.products);
    })
    .catch(() => undefined);
}

export function subscribeLiveCatalog(fn: () => void): () => void {
  liveListeners.add(fn);
  return () => liveListeners.delete(fn);
}

export function liveCatalogVersion(): number {
  return liveVersion;
}

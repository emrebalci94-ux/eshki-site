export type LineId = "nar" | "klasik";

export interface Variant {
  sku: string;
  grams: number;
  price: number;
  note?: string;
}

export interface ProductLine {
  id: LineId;
  name: string;
  description: string;
  thumb: string;
  shelfLife?: string;
  variants: Variant[];
}

/** Price list of 22.10.2026 is net of VAT; the site shows consumer prices with 10% KDV. */
export const KDV_RATE = 0.1;

function withKdv(net: number): number {
  return Math.round(net * (1 + KDV_RATE) * 100) / 100;
}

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
      { sku: "NAR-145", grams: 145, price: withKdv(520) },
      { sku: "NAR-380", grams: 380, price: withKdv(710), note: "Yeni gramaj" },
      { sku: "NAR-760", grams: 760, price: withKdv(865) },
    ],
  },
  {
    id: "klasik",
    name: "Klasik Şişe",
    description:
      "Aynı Eshki, her gün elinizin altında duran cam şişede. Yüzde yüz doğal; içinde yalnızca nar var.",
    thumb: "/assets/shop/klasik-sise-thumb.webp",
    variants: [
      { sku: "KLS-330", grams: 330, price: withKdv(645) },
      { sku: "KLS-685", grams: 685, price: withKdv(745) },
      { sku: "KLS-1300", grams: 1300, price: withKdv(945) },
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

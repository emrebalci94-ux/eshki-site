import legal from "./legal.json";

export type LegalSlug = keyof typeof legal.docs;
/** Yasal metinler yalnızca Türkçedir; yabancı dil sayfaları bu adreslere bağlanır. */
export const LEGAL_SLUGS = Object.keys(legal.docs) as LegalSlug[];

const SELLER = legal.seller as Record<string, string>;

/** {unvan}, {adres} gibi yer tutucuları satıcı bilgileriyle doldurur. */
export function fillSeller(text: string): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => SELLER[key] ?? match);
}

export function legalTitle(slug: LegalSlug): string {
  return legal.docs[slug].title;
}

const LINKS: { slug: LegalSlug; label: string }[] = [
  { slug: "on-bilgilendirme", label: "Ön bilgilendirme formu" },
  { slug: "mesafeli-satis-sozlesmesi", label: "Mesafeli satış sözleşmesi" },
  { slug: "iade-ve-cayma", label: "İade ve cayma" },
  { slug: "kvkk", label: "KVKK aydınlatma metni" },
];

export function LegalPage({ slug }: { slug: LegalSlug }) {
  const doc = legal.docs[slug];
  return (
    <main className="es-legal">
      <div className="es-legal__inner">
        <a className="es-wordmark es-legal__home" href="/">
          Eshki
        </a>
        <h1 className="es-h2">{doc.title}</h1>
        <p className="es-legal__updated">Son güncelleme: {legal.updated}</p>
        <p className="es-legal__intro">{fillSeller(doc.intro)}</p>
        {doc.sections.map((section) => (
          <section className="es-legal__section" key={section.h}>
            <h2 className="es-h3">{section.h}</h2>
            {section.p.map((para) => (
              <p key={para}>{fillSeller(para)}</p>
            ))}
          </section>
        ))}
        <nav aria-label="Yasal metinler" className="es-legal__nav">
          {LINKS.filter((l) => l.slug !== slug).map((l) => (
            <a href={`/${l.slug}/`} key={l.slug}>
              {l.label}
            </a>
          ))}
          <a href="/">Ana sayfa</a>
        </nav>
      </div>
    </main>
  );
}

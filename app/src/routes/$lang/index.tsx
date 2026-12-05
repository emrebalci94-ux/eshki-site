import { createFileRoute, notFound } from "@tanstack/react-router";

import { EshkiHome } from "@/site/home";
import { DICTS, FOREIGN_LOCALES, LOCALE_META, SITE_URL, alternateLinks, localePath, type Locale } from "@/site/i18n";

/** Arabic needs its own faces: Bodoni Moda and Jost carry no Arabic glyphs. */
const ARABIC_FONTS =
  "https://fonts.googleapis.com/css2?family=Amiri:ital,wght@0,400;0,700;1,400&family=IBM+Plex+Sans+Arabic:wght@300;400;500&display=swap";

function foreign(lang: string): Locale {
  if (!(FOREIGN_LOCALES as readonly string[]).includes(lang)) throw notFound();
  return lang as Locale;
}

export const Route = createFileRoute("/$lang/")({
  beforeLoad: ({ params }) => {
    foreign(params.lang);
  },
  head: ({ params }) => {
    const locale = (FOREIGN_LOCALES as readonly string[]).includes(params.lang) ? (params.lang as Locale) : "en";
    const d = DICTS[locale];
    const title = `Eshki · ${d.meta.productName}`;
    return {
      meta: [
        { title },
        { name: "description", content: d.meta.description },
        { property: "og:title", content: title },
        { property: "og:description", content: d.meta.description },
        { property: "og:locale", content: LOCALE_META[locale].og },
        { property: "og:url", content: SITE_URL + localePath(locale) },
      ],
      links: [
        { rel: "canonical", href: SITE_URL + localePath(locale) },
        ...alternateLinks(),
        ...(locale === "ar" ? [{ rel: "stylesheet", href: ARABIC_FONTS }] : []),
      ],
    };
  },
  component: LangHome,
});

function LangHome() {
  const { lang } = Route.useParams();
  return <EshkiHome locale={foreign(lang)} />;
}

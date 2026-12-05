import { createFileRoute } from "@tanstack/react-router";

import { EshkiHome } from "@/site/home";
import { SITE_URL, alternateLinks } from "@/site/i18n";

export const Route = createFileRoute("/")({
  head: () => ({
    links: [{ rel: "canonical", href: `${SITE_URL}/` }, ...alternateLinks()],
  }),
  component: () => <EshkiHome locale="tr" />,
});

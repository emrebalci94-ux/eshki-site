import { createFileRoute } from "@tanstack/react-router";

import { LegalPage, legalTitle } from "@/site/legal";

export const Route = createFileRoute("/on-bilgilendirme")({
  head: () => ({
    meta: [{ title: `${legalTitle("on-bilgilendirme")} | Eshki` }],
  }),
  component: () => <LegalPage slug="on-bilgilendirme" />,
});

import { createFileRoute } from "@tanstack/react-router";

import { LegalPage, legalTitle } from "@/site/legal";

export const Route = createFileRoute("/mesafeli-satis-sozlesmesi")({
  head: () => ({
    meta: [{ title: `${legalTitle("mesafeli-satis-sozlesmesi")} | Eshki` }],
  }),
  component: () => <LegalPage slug="mesafeli-satis-sozlesmesi" />,
});

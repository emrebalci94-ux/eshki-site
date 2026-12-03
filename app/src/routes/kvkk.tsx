import { createFileRoute } from "@tanstack/react-router";

import { LegalPage, legalTitle } from "@/site/legal";

export const Route = createFileRoute("/kvkk")({
  head: () => ({
    meta: [{ title: `${legalTitle("kvkk")} | Eshki` }],
  }),
  component: () => <LegalPage slug="kvkk" />,
});

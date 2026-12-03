import { createFileRoute } from "@tanstack/react-router";

import { LegalPage, legalTitle } from "@/site/legal";

export const Route = createFileRoute("/iade-ve-cayma")({
  head: () => ({
    meta: [{ title: `${legalTitle("iade-ve-cayma")} | Eshki` }],
  }),
  component: () => <LegalPage slug="iade-ve-cayma" />,
});

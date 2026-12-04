import { createFileRoute } from "@tanstack/react-router";

import { TeklifPage } from "@/site/teklif";

export const Route = createFileRoute("/teklif")({
  head: () => ({
    meta: [{ title: "Fiyat teklifi | Eshki" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: TeklifPage,
});

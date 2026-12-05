import { createFileRoute } from "@tanstack/react-router";

import { DepoPage } from "@/site/depo";

export const Route = createFileRoute("/depo")({
  head: () => ({
    meta: [
      { title: "Depo | Eshki" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: DepoPage,
});

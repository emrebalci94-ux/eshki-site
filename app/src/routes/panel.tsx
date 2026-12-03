import { createFileRoute } from "@tanstack/react-router";

import { AdminPanel } from "@/site/panel";

export const Route = createFileRoute("/panel")({
  head: () => ({
    meta: [{ title: "Sipariş paneli | Eshki" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: AdminPanel,
});

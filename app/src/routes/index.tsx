import { createFileRoute } from "@tanstack/react-router";

import { EshkiHome } from "@/site/home";

export const Route = createFileRoute("/")({
  component: EshkiHome,
});

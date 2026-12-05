import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/yxel/")({
  head: () => importedRouteHead({}, "yxel · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/yxel/dashboard" });
  },
});

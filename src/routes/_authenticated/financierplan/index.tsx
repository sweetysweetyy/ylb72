import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/financierplan/")({
  head: () => importedRouteHead({}, "financierplan · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/financierplan/dashboard" });
  },
});

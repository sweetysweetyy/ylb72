import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/crm/")({
  head: () => importedRouteHead({}, "crm · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/crm/dashboard" });
  },
});

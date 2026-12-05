import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/caisse/")({
  head: () => importedRouteHead({}, "caisse · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/caisse/dashboard" }); },
});

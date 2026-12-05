import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/ecoflux/")({
  head: () => importedRouteHead({}, "ecoflux · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/ecoflux/dashboard" }); },
});

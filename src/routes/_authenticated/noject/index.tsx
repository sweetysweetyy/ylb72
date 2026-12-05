import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/noject/")({
  head: () => importedRouteHead({}, "noject · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/noject/dashboard" }); },
});

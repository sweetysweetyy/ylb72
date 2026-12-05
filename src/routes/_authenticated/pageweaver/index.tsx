import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/pageweaver/")({
  head: () => importedRouteHead({}, "pageweaver · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/pageweaver/dashboard" }); },
});

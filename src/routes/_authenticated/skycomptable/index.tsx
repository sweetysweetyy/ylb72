import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/skycomptable/")({
  head: () => importedRouteHead({}, "skycomptable · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/skycomptable/dashboard" }); },
});

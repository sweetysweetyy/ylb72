import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/odooweb/")({
  head: () => importedRouteHead({}, "odooweb · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/odooweb/dashboard" }); },
});

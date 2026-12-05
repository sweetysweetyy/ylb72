import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/dyap/")({
  head: () => importedRouteHead({}, "dyap · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/dyap/dashboard" }); },
});

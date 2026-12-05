import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/kooky/")({
  head: () => importedRouteHead({}, "kooky · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/kooky/dashboard" }); },
});

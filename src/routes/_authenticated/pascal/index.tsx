import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/pascal/")({
  head: () => importedRouteHead({}, "pascal · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/pascal/dashboard" }); },
});

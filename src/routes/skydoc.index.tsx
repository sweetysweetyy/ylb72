import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/skydoc/")({
  head: () => importedRouteHead({}, "skydoc · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/skydoc/dashboard" }); },
});

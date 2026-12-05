import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/skytab/")({
  head: () => importedRouteHead({}, "skytab · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/skytab/dashboard" }); },
});

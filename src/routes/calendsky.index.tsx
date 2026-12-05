import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/calendsky/")({
  head: () => importedRouteHead({}, "calendsky · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/calendsky/planning" }); },
});

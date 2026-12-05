import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/queueflow/")({
  head: () => importedRouteHead({}, "queueflow · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/queueflow/dashboard" }); },
});

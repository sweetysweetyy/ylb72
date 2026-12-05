import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/skychuck/")({
  head: () => importedRouteHead({}, "skychuck · Accueil"),
  beforeLoad: () => { throw redirect({ to: "/skychuck/dashboard" }); },
});

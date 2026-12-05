import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/studioproduit/")({
  head: () => importedRouteHead({}, "studioproduit · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/studioproduit/dashboard" });
  },
});

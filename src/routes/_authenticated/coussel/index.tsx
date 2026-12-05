import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/coussel/")({
  head: () => importedRouteHead({}, "coussel · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/coussel/dashboard" });
  },
});

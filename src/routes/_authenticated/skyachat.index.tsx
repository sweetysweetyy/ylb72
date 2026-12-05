import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/skyachat/")({
  head: () => importedRouteHead({}, "skyachat · Accueil"),
  beforeLoad: () => {
    throw redirect({ to: "/skyachat/dashboard" });
  },
});

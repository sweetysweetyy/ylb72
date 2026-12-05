import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute("/_authenticated/cml/")({
  head: () => importedRouteHead({}, "cml · Accueil"), beforeLoad: () => { throw redirect({ to: "/cml/dashboard" }); } });

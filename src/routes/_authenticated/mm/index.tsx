import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute("/_authenticated/mm/")({
  head: () => importedRouteHead({}, "mm · Accueil"), beforeLoad: () => { throw redirect({ to: "/mm/cockpit" }); } });

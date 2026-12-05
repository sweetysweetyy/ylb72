import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute } from "@tanstack/react-router";
import Dashboard from "@/dyap/components/Dashboard";

export const Route = createFileRoute("/_authenticated/dyap/dashboard")({
  head: () => importedRouteHead({}, "dyap · dashboard"), component: Dashboard });

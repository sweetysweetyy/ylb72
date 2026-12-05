import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute } from "@tanstack/react-router";
import Update from "@/dyap/components/Update";

export const Route = createFileRoute("/_authenticated/dyap/update")({
  head: () => importedRouteHead({}, "dyap · update"), component: Update });

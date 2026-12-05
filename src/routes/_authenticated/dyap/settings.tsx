import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute } from "@tanstack/react-router";
import Configuration from "@/dyap/components/Configuration";

export const Route = createFileRoute("/_authenticated/dyap/settings")({
  head: () => importedRouteHead({}, "dyap · settings"), component: Configuration });

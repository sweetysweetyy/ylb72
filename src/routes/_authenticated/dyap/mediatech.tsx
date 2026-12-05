import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute } from "@tanstack/react-router";
import MediaTech from "@/dyap/components/MediaTech";

export const Route = createFileRoute("/_authenticated/dyap/mediatech")({
  head: () => importedRouteHead({}, "dyap · mediatech"), component: MediaTech });

import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/kooky")({
  head: () => importedRouteHead(({
    links: [{ rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Sora:wght@500;600;700&display=swap" }],
  }), "kooky · route"),
  component: () => (
    <div className="kooky-theme min-h-screen">
      <Outlet />
    </div>
  ),
});

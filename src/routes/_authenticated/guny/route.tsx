import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useGunyBodyTheme } from "@/guny/lib/theme";

export const Route = createFileRoute("/_authenticated/guny")({
  head: () => ({
    meta: [{ title: "Mailcraft" }],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter+Tight:wght@400;500;600;700&display=swap" },
    ],
  }),
  component: GunyLayout,
});

function GunyLayout() {
  useGunyBodyTheme();
  return <div className="guny-theme"><Outlet /></div>;
}

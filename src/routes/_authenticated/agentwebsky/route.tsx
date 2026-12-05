import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useAwsBodyTheme } from "@/agentwebsky/lib/theme";

export const Route = createFileRoute("/_authenticated/agentwebsky")({
  head: () => importedRouteHead({}, "agentwebsky · route"),
  component: AgentWebSkyLayout,
});

function AgentWebSkyLayout() {
  useAwsBodyTheme();
  return (
    <div className="agentwebsky-theme min-h-screen">
      <Outlet />
    </div>
  );
}
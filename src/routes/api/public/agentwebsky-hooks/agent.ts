import { createFileRoute } from "@tanstack/react-router";

// Background runner for AgentWebSky: advances running tasks whose tab went quiet,
// so closing the page or sleeping the computer doesn't stall the agent.
const IDLE_MS = 90_000;

export const Route = createFileRoute("/api/public/agentwebsky-hooks/agent")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const provided = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
        const { data: tokenRow } = await supabaseAdmin
          .from("mm_cron_tokens")
          .select("token")
          .eq("id", 1)
          .maybeSingle();
        if (!provided || !tokenRow?.token || provided !== tokenRow.token) {
          return new Response("Unauthorized", { status: 401 });
        }

        const { aws } = await import("@/agentwebsky/lib/db");
        const { runAgentStep } = await import("@/agentwebsky/lib/agent-step.server");
        const cutoff = new Date(Date.now() - IDLE_MS).toISOString();
        const { data: tasks } = await aws(supabaseAdmin)
          .from("aws_tasks")
          .select("id")
          .eq("status", "running")
          .lt("updated_at", cutoff)
          .limit(5);
        const deadline = Date.now() + 45_000;
        let done = 0;
        await Promise.all(
          (tasks ?? []).map(async (t) => {
            for (let i = 0; i < 3 && Date.now() < deadline; i++) {
              try {
                const r = await runAgentStep(supabaseAdmin, t.id);
                done++;
                if (r.status !== "running") break;
              } catch (e) {
                console.error("cron agentwebsky", t.id, e instanceof Error ? e.message : e);
                break;
              }
            }
          }),
        );
        return Response.json({ tasks: tasks?.length ?? 0, steps: done });
      },
    },
  },
});
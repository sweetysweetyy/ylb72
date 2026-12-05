import { createFileRoute } from "@tanstack/react-router";

// Called by pg_cron every minute.
// Auth: SUPABASE anon key in `apikey` header.
// Route is under /api/public/* so we re-check defensively.

// Retry policy (MAX_ATTEMPTS, backoff) lives in /hooks/step.

export const Route = createFileRoute("/api/public/hooks/tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const tickStart = Date.now();
        const apikey = request.headers.get("apikey") ?? request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!apikey || apikey !== process.env.SUPABASE_PUBLISHABLE_KEY) {
          return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { "content-type": "application/json" } });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const nowIso = new Date().toISOString();
        const { data: due, error } = await supabaseAdmin
          .from("mm_triggers")
          .select("id, automation_id, cron_expr, type, config, consecutive_failures, automations:mm_automations!inner(id, user_id, status)")
          .eq("enabled", true)
          .lte("next_run_at", nowIso)
          .limit(20);

        if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

        const dueRows = (due ?? []).filter((t) => {
          const a = (t as unknown as { automations: { status: string } }).automations;
          return a && a.status === "active";
        });

        const launched: string[] = [];
        const results: Array<{
          triggerId: string;
          executionId?: string;
          status: "success" | "error";
          error?: string;
          attempts?: number;
          retryAt?: string;
          disabled?: boolean;
        }> = [];

        // Lightweight dispatcher: each trigger runs in its own /hooks/step request,
        // at most CONCURRENCY at once, within TICK_BUDGET_MS so the tick never hits the edge timeout.
        const CONCURRENCY = 4;
        const TICK_BUDGET_MS = 40_000;
        const stepUrl = new URL("/api/public/hooks/step", request.url).toString();
        const queue = dueRows.map((d) => (d as unknown as { id: string }).id);
        const worker = async () => {
          while (queue.length && Date.now() - tickStart < TICK_BUDGET_MS) {
            const triggerId = queue.shift()!;
            launched.push(triggerId);
            try {
              const res = await fetch(stepUrl, { method: "POST", headers: { "content-type": "application/json", apikey }, body: JSON.stringify({ triggerId }) });
              const r = (await res.json().catch(() => ({}))) as (typeof results)[number] | { status: "skipped" };
              if (r.status !== "skipped") results.push({ ...(r as (typeof results)[number]), triggerId });
            } catch (e) {
              results.push({ triggerId, status: "error", error: e instanceof Error ? e.message : String(e) });
            }
          }
        };
        const pool = Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
        // Answer before the edge limit even if a step is still running (it keeps its own budget).
        await Promise.race([pool, new Promise((r) => setTimeout(r, TICK_BUDGET_MS + 5_000 - (Date.now() - tickStart)))]);

        // Journal du tick pour l'écran "Journal des ticks".
        try {
          // Enrich results with automation_id so the UI can filter per user's automations.
          const enriched = results.map((r) => {
            const trig = dueRows.find((d) => (d as unknown as { id: string }).id === r.triggerId) as unknown as { automation_id?: string } | undefined;
            return { ...r, automation_id: trig?.automation_id ?? null };
          });
          await supabaseAdmin.from("mm_tick_logs").insert({
            duration_ms: Date.now() - tickStart,
            launched_count: launched.length,
            results: enriched as never,
          });
        } catch (e) {
          console.error("tick_logs insert failed", e);
        }

        return new Response(JSON.stringify({ launched, results, count: launched.length }), {
          headers: { "content-type": "application/json" },
        });
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";

// Runs ONE Mackenzy trigger per invocation (own execution budget). Called by /hooks/tick.
// Auth: SUPABASE anon key in `apikey` header.
// Route is under /api/public/* so we re-check defensively.

// Retry policy for cron-triggered runs (does NOT affect manual executions,
// which never provide a triggerId and don't touch the triggers table).
const MAX_ATTEMPTS = 5;
// Exponential backoff in seconds: 1min, 2min, 5min, 15min, 30min (capped).
const BACKOFF_SECONDS = [60, 120, 300, 900, 1800];

function backoffNextRun(failures: number): string {
  const idx = Math.max(0, Math.min(failures - 1, BACKOFF_SECONDS.length - 1));
  return new Date(Date.now() + BACKOFF_SECONDS[idx] * 1000).toISOString();
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export const Route = createFileRoute("/api/public/hooks/step")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apikey = request.headers.get("apikey") ?? request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!apikey || apikey !== process.env.SUPABASE_PUBLISHABLE_KEY) return json({ error: "unauthorized" }, 401);
        const { z } = await import("zod");
        const parsed = z.object({ triggerId: z.string().uuid() }).safeParse(await request.json().catch(() => null));
        if (!parsed.success) return json({ error: "invalid_body" }, 400);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { executeAutomation } = await import("@/lib/run-agent.server");
        const { computeNextRun } = await import("@/lib/cron");
        const nowIso = new Date().toISOString();
        const { data: trig } = await supabaseAdmin
          .from("mm_triggers")
          .select("id, automation_id, cron_expr, type, config, consecutive_failures, automations:mm_automations!inner(id, user_id, status)")
          .eq("id", parsed.data.triggerId)
          .eq("enabled", true)
          .lte("next_run_at", nowIso)
          .maybeSingle();
        const a = (trig as unknown as { automations?: { status: string } } | null)?.automations;
        if (!trig || !a || a.status !== "active") return json({ triggerId: parsed.data.triggerId, status: "skipped" });
        {
          const t = trig as unknown as {
            id: string;
            automation_id: string;
            cron_expr: string | null;
            consecutive_failures: number | null;
            config: unknown;
            automations: { user_id: string; id: string };
          };

          // Pre-schedule the next run at the normal cron slot so a long-running
          // execution cannot be duplicated by the next tick. On failure we
          // override this with a backoff timestamp below.
          const { parseNativeTemplate, runNativeTemplate } = await import("@/lib/mm-template-runner.server");
          const { nextTemplateRun } = await import("@/lib/mm-templates");
          const native = parseNativeTemplate(t.config);
          const normalNext = native.success
            ? nextTemplateRun(native.data).toISOString()
            : t.cron_expr ? computeNextRun(t.cron_expr).toISOString() : new Date(Date.now() + 5 * 60_000).toISOString();
          // Atomic claim: only the caller that moves a still-due trigger runs it (no double run).
          const { data: claimed } = await supabaseAdmin.from("mm_triggers").update({ last_run_at: nowIso, next_run_at: normalNext }).eq("id", t.id).eq("enabled", true).lte("next_run_at", nowIso).select("id");
          if (!claimed?.length) return json({ triggerId: t.id, status: "skipped" });

          try {
            const result = native.success
              ? await runNativeTemplate({ db: supabaseAdmin, userId: t.automations.user_id }, t.automation_id, native.data, t.id)
              : await executeAutomation(t.automation_id, t.automations.user_id, t.id);
            if (native.success && result.status === "error") {
              await supabaseAdmin.from("mm_triggers").update({ consecutive_failures: (t.consecutive_failures ?? 0) + 1, last_error: result.error ?? "Erreur" }).eq("id", t.id);
            } else if (native.success) {
              await supabaseAdmin.from("mm_triggers").update({ consecutive_failures: 0, last_error: null }).eq("id", t.id);
            }

            if (result.status === "error") {
              // executeAutomation already incremented consecutive_failures + last_error.
              const { data: tr } = await supabaseAdmin
                .from("mm_triggers")
                .select("consecutive_failures")
                .eq("id", t.id)
                .maybeSingle();
              const attempts = tr?.consecutive_failures ?? ((t.consecutive_failures ?? 0) + 1);

              if (attempts >= MAX_ATTEMPTS) {
                // Give up: disable trigger and pause the automation so the user notices.
                await supabaseAdmin.from("mm_triggers").update({ enabled: false }).eq("id", t.id);
                await supabaseAdmin.from("mm_automations").update({ status: "paused" }).eq("id", t.automation_id);
                return json({ triggerId: t.id, ...result, attempts, disabled: true });
              } else {
                const retryAt = backoffNextRun(attempts);
                // Override the pre-scheduled next_run_at with the backoff time
                // (only if the backoff is sooner than the natural cron slot,
                // otherwise keep the natural slot to avoid running LESS often).
                if (new Date(retryAt).getTime() < new Date(normalNext).getTime()) {
                  await supabaseAdmin.from("mm_triggers").update({ next_run_at: retryAt }).eq("id", t.id);
                }
                return json({ triggerId: t.id, ...result, attempts, retryAt });
              }
            } else {
              return json({ triggerId: t.id, ...result });
            }
          } catch (e) {
            // Should be rare — executeAutomation catches internally. Treat as an error attempt.
            const message = e instanceof Error ? e.message : String(e);
            console.error("execution failed", t.id, e);
            const attempts = (t.consecutive_failures ?? 0) + 1;
            await supabaseAdmin.from("mm_triggers").update({
              last_error: message,
              consecutive_failures: attempts,
              last_run_at: nowIso,
            }).eq("id", t.id);

            if (attempts >= MAX_ATTEMPTS) {
              await supabaseAdmin.from("mm_triggers").update({ enabled: false }).eq("id", t.id);
              await supabaseAdmin.from("mm_automations").update({ status: "paused" }).eq("id", t.automation_id);
              return json({ triggerId: t.id, status: "error", error: message, attempts, disabled: true });
            } else {
              const retryAt = backoffNextRun(attempts);
              if (new Date(retryAt).getTime() < new Date(normalNext).getTime()) {
                await supabaseAdmin.from("mm_triggers").update({ next_run_at: retryAt }).eq("id", t.id);
              }
              return json({ triggerId: t.id, status: "error", error: message, attempts, retryAt });
            }
          }
        }
      },
    },
  },
});

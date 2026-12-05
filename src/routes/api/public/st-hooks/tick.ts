import { createFileRoute } from "@tanstack/react-router";

// Smart Teams scheduler entry: enqueues due routines, then dispatches queued steps (max 5 at once),
// each in its own /step invocation so every agent gets its own execution budget.
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const TICK_BUDGET_MS = 45_000;

export const Route = createFileRoute("/api/public/st-hooks/tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { adminFromRequest, enqueueDue, closeStale, pickQueued } = await import("@/smartteams/lib/autonomy-worker.server");
        const auth = await adminFromRequest(request);
        if (!auth) return json({ error: "unauthorized" }, 401);
        const { admin, key } = auth;

        const token = crypto.randomUUID();
        const { data: acquired, error: leaseError } = await admin.rpc("st_acquire_autonomy_lease", { p_token: token });
        if (leaseError) return json({ error: leaseError.message }, 500);
        if (!acquired) return json({ skipped: "lease_busy" });

        const started = Date.now();
        const stepUrl = new URL("/api/public/st-hooks/step", request.url).toString();
        const results: Array<{ runId: string; status: string; step?: number }> = [];
        let queued = 0;
        try {
          await closeStale(admin);
          queued = await enqueueDue(admin);
          // As soon as a batch frees its slots, the next queued steps start.
          while (Date.now() - started < TICK_BUDGET_MS) {
            const ids = await pickQueued(admin);
            if (!ids.length) break;
            const settled = await Promise.allSettled(ids.map(async (runId) => {
              const res = await fetch(stepUrl, { method: "POST", headers: { "content-type": "application/json", "x-supabase-service-role": key }, body: JSON.stringify({ runId }) });
              const body = await res.json().catch(() => ({})) as { status?: string; step?: number };
              return { runId, status: body.status ?? `http_${res.status}`, step: body.step };
            }));
            for (const s of settled) if (s.status === "fulfilled") results.push(s.value);
            if (settled.every((s) => s.status === "fulfilled" && s.value.status === "skipped")) break;
            await new Promise((r) => setTimeout(r, 2000));
          }
        } catch (e) {
          return json({ error: e instanceof Error ? e.message : "tick_failed" }, 500);
        } finally {
          await admin.from("st_autonomy_state").update({ lease_token: null, lease_until: null }).eq("id", "global").eq("lease_token", token);
        }
        return json({ queued, dispatched: results.length, results });
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// One agent step per invocation (own execution budget). Called by the tick dispatcher.
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const Body = z.object({ runId: z.string().uuid() });

export const Route = createFileRoute("/api/public/st-hooks/step")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { adminFromRequest, runOneStep } = await import("@/smartteams/lib/autonomy-worker.server");
        const auth = await adminFromRequest(request);
        if (!auth) return json({ error: "unauthorized" }, 401);
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return json({ error: "invalid_body" }, 400);
        try {
          return json(await runOneStep(auth.admin, parsed.data.runId));
        } catch (e) {
          // The run stays "running" and is closed later without replay: the step may have acted.
          return json({ status: "error", error: e instanceof Error ? e.message : "step_failed" }, 500);
        }
      },
    },
  },
});

import { availableQueueSlots, canRunRoutine, finishesEarly, mergeArtifacts, nextQueuedStep, queueReady, STEP_COOLDOWN_MS, STEP_LEASE_MS, QUEUE_BATCH_SIZE } from "./autonomy-queue";
import type { StepRun } from "./autonomy-runner.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

/** Service client built from the scheduler's own key (never stored in the app). */
export async function adminFromRequest(request: Request): Promise<{ admin: Admin; key: string } | null> {
  const key = request.headers.get("x-supabase-service-role")?.trim();
  if (!key || key.length < 20 || key.startsWith("sb_publishable_")) return null;
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env["SUPABASE_URL"] || "https://mlwrhfpgwyxrnbqdbdqg.supabase.co";
  const opaque = key.startsWith("sb_secret_");
  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: opaque ? { fetch: (input, init) => { const h = new Headers(init?.headers); if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization"); h.set("apikey", key); return fetch(input, { ...init, headers: h }); } } : {},
  });
  return { admin, key };
}

/** Puts due routines in the durable queue (one row per occurrence, duplicates blocked by the unique index). */
export async function enqueueDue(admin: Admin): Promise<number> {
  const { computeNext } = await import("./autonomy-runner.server");
  const { data: due, error } = await admin.from("st_routines").select("*").eq("enabled", true).is("pause_reason", null)
    .lte("next_run_at", new Date().toISOString()).order("next_run_at").limit(QUEUE_BATCH_SIZE);
  if (error) throw new Error(error.message);
  let count = 0;
  for (const row of due ?? []) {
    let next: string;
    try { next = computeNext(row); } catch { next = new Date(Date.now() + 86400000).toISOString(); }
    const { error: insErr } = await admin.from("st_routine_runs").insert({ routine_id: row.id, user_id: row.user_id, team_id: row.team_id, agent_id: row.agent_id,
      scheduled_for: row.next_run_at, status: "queued", configuration_snapshot: row.configuration ?? {}, step_runs: [], shared_context: {} });
    await admin.from("st_routines").update({ next_run_at: next, last_run_at: new Date().toISOString() }).eq("id", row.id);
    if (!insErr) count += 1;
  }
  return count;
}

/** Runs that died mid-step are closed, never replayed (the step may have already acted). */
export async function closeStale(admin: Admin): Promise<void> {
  const { data } = await admin.from("st_routine_runs").select("id, shared_context, started_at").eq("status", "running").limit(100);
  const now = Date.now();
  for (const run of data ?? []) {
    const since = Date.parse(String(run.shared_context?.step_started_at ?? run.started_at));
    if (now - since > STEP_LEASE_MS) {
      await admin.from("st_routine_runs").update({ status: "error", error_message: "Étape interrompue sans confirmation : aucune relance automatique.", completed_at: new Date().toISOString() })
        .eq("id", run.id).eq("status", "running");
    }
  }
}

/** Picks queued runs that fit in the free slots. */
export async function pickQueued(admin: Admin): Promise<string[]> {
  const { count } = await admin.from("st_routine_runs").select("id", { count: "exact", head: true }).eq("status", "running");
  const slots = availableQueueSlots(count ?? 0);
  if (!slots) return [];
  const { data } = await admin.from("st_routine_runs").select("id, shared_context").eq("status", "queued").order("started_at").limit(QUEUE_BATCH_SIZE);
  const now = Date.now();
  return (data ?? []).filter((r: { shared_context: Record<string, unknown> }) => queueReady(r.shared_context ?? {}, now)).slice(0, slots).map((r: { id: string }) => r.id);
}

/** Executes exactly one agent step of a run, persists its result and hands the run back to the queue. */
export async function runOneStep(admin: Admin, runId: string): Promise<{ status: string; step?: number; total?: number; error?: string | null }> {
  const startedAt = new Date().toISOString();
  const { data: run } = await admin.from("st_routine_runs").select("*").eq("id", runId).eq("status", "queued").maybeSingle();
  if (!run) return { status: "skipped" };
  const shared: Record<string, unknown> = { ...(run.shared_context ?? {}), step_started_at: startedAt };
  const isManual = shared["manual"] === true;
  // Atomic claim: only one worker can move this run from queued to running.
  const { data: claimed } = await admin.from("st_routine_runs").update({ status: "running", shared_context: shared }).eq("id", runId).eq("status", "queued").select("id");
  if (!claimed?.length) return { status: "skipped" };

  const { data: routine } = await admin.from("st_routines").select("*").eq("id", run.routine_id).maybeSingle();
  const finish = async (patch: Record<string, unknown>) => admin.from("st_routine_runs").update({ ...patch, completed_at: new Date().toISOString(),
    duration_ms: Date.now() - Date.parse(run.started_at) }).eq("id", runId);
  if (!routine || !canRunRoutine(!!routine.enabled, shared)) { await finish({ status: "error", error_message: "Routine désactivée ou supprimée." }); return { status: "error", error: "Routine désactivée ou supprimée." }; }

  const row = { ...routine, configuration: Object.keys(run.configuration_snapshot ?? {}).length ? run.configuration_snapshot : routine.configuration };
  const { scopedClient } = await import("@/lib/assistant-apps.server");
  const { executeRoutineStep, parseRoutine, handoffArtifacts, structuredHandoff } = await import("./autonomy-runner.server");
  const pipeline = parseRoutine(row).configuration.pipeline_steps;
  const total = Math.max(1, pipeline.length);
  const steps: StepRun[] = Array.isArray(run.step_runs) ? run.step_runs : [];
  const index = nextQueuedStep(steps, total);
  if (index === null) { await finish({ status: steps.every((s) => s.status === "success") ? "success" : "error" }); return { status: "done" }; }

  const handoff = typeof shared["handoff"] === "string" ? shared["handoff"] as string : "";
  const out = await executeRoutineStep(scopedClient(admin, routine.user_id), routine.user_id, row, index,
    `${handoff ? `## Livrables réels des étapes précédentes\n${handoff}` : ""}${structuredHandoff(shared["artifacts"])}`);
  const meta = pipeline[index];
  steps.push({ step: index + 1, title: meta?.title ?? routine.title, agent_id: meta?.agent_id ?? routine.agent_id, status: out.status,
    summary: out.summary.slice(0, 6000), error: out.error, actions: out.actions.map((a) => ({ name: a.name, status: a.status })) });
  const artefacts = handoffArtifacts(out.actions);
  const nextHandoff = `${handoff}\n### Étape ${index + 1} — ${meta?.title ?? routine.title}\nRapport :\n${out.summary.slice(-2500)}${artefacts ? `\nActions réelles :\n${artefacts}` : ""}`.slice(-9000);
  const prevActions = Array.isArray(run.actions_taken) ? run.actions_taken : [];
  const actions = [...prevActions, ...out.actions.map((a) => ({ ...a, name: `E${index + 1}:${a.name}` }))];
  const summary = steps.map((s) => `## Étape ${s.step} — ${s.title} (${s.status})\n${s.summary || s.error || ""}`).join("\n\n").slice(0, 20000);
  const artifacts = mergeArtifacts(shared["artifacts"], index + 1, out.actions);
  const newShared = { ...(isManual ? { manual: true } : {}), handoff: nextHandoff, artifacts, ready_at: new Date(Date.now() + STEP_COOLDOWN_MS).toISOString() };

  // Nothing to hand over and the step opted in: finish successfully instead of waking the next agent.
  const last = index + 1 >= total || (out.status === "success" && finishesEarly(meta, out.summary));
  if (out.status === "error" || last) {
    await finish({ status: out.status, step_runs: steps, shared_context: newShared, actions_taken: actions, summary,
      error_message: out.status === "error" ? `Étape ${index + 1} : ${out.error ?? "échec"}. Chaîne interrompue.` : null });
    const failures = out.status === "error" ? (routine.consecutive_failures ?? 0) + 1 : 0;
    const max = Number(routine.configuration?.max_failures ?? 3);
    const pause = out.pauseReason ?? (failures >= max ? "Seuil d'échecs consécutifs atteint" : null);
    await admin.from("st_routines").update(pause ? { consecutive_failures: failures, enabled: false, pause_reason: pause } : { consecutive_failures: failures }).eq("id", routine.id);
    return { status: out.status, step: index + 1, total, error: out.error };
  }
  // Back in the queue: the next agent runs in its own invocation.
  await admin.from("st_routine_runs").update({ status: "queued", step_runs: steps, shared_context: newShared, actions_taken: actions, summary }).eq("id", runId);
  return { status: "queued", step: index + 1, total, error: null };
}

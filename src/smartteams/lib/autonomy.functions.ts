import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { nextRoutineRun, professionalConfig, routineInput, type ActionOption, type RoutineRun } from "./autonomy";
import { SMART_TEAM_MODELS } from "./agent-config";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const raw = (c: unknown) => c as any;
const id = z.object({ id: z.string().uuid() });

export const fetchAutonomyCatalog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<ActionOption[]> => {
    const { autonomyCatalog } = await import("./autonomy-runner.server");
    return autonomyCatalog();
  });

export const fetchTeamRoutines = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ teamId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = raw(context.supabase);
    const { data: rows, error } = await db.from("st_routines").select("*").eq("user_id", context.userId).eq("team_id", data.teamId).order("created_at");
    if (error) throw new Error(error.message);
    const ids = (rows ?? []).map((r: { id: string }) => r.id);
    const { data: runs } = ids.length ? await db.from("st_routine_runs").select("routine_id, status, started_at").in("routine_id", ids).order("started_at", { ascending: false }).limit(200) : { data: [] };
    return ((rows ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r["id"]), title: String(r["title"]), enabled: !!r["enabled"], next_run_at: String(r["next_run_at"]),
      frequency: String(r["frequency"] ?? "daily"),
      pause_reason: (r["pause_reason"] as string | null) ?? null,
      configuration: professionalConfig.parse(r["configuration"] ?? {}),
      last_status: ((runs ?? []).find((x: { routine_id: string }) => x.routine_id === r["id"])?.status ?? null) as string | null,
    }));
  });

export const fetchRoutineRuns = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => id.parse(d))
  .handler(async ({ data, context }) => {
    const { data: runs, error } = await raw(context.supabase).from("st_routine_runs").select("*").eq("user_id", context.userId).eq("routine_id", data.id).order("started_at", { ascending: false }).limit(30);
    if (error) throw new Error(error.message);
    return ((runs ?? []) as RoutineRun[]).map((x) => ({ ...x, actions_taken: (x.actions_taken ?? []).map((a) => ({ name: a.name, status: a.status })) }));
  });

export const saveRoutine = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => routineInput.parse(d))
  .handler(async ({ data, context }) => {
    const db = raw(context.supabase);
    const { id: rid, ...rest } = data;
    const row = { ...rest, configuration: { ...data.configuration, autonomy_level: data.autonomy_level }, user_id: context.userId, next_run_at: nextRoutineRun(data).toISOString(), pause_reason: null, consecutive_failures: 0 };
    const q = rid ? db.from("st_routines").update(row).eq("id", rid).eq("user_id", context.userId) : db.from("st_routines").insert(row);
    const { data: saved, error } = await q.select("id").single();
    if (error) throw new Error(error.message);
    return { id: saved.id as string };
  });

export const toggleRoutine = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = raw(context.supabase);
    const patch: Record<string, unknown> = { enabled: data.enabled };
    if (data.enabled) {
      const { data: row } = await db.from("st_routines").select("*").eq("id", data.id).eq("user_id", context.userId).single();
      const { computeNext } = await import("./autonomy-runner.server");
      Object.assign(patch, { pause_reason: null, consecutive_failures: 0, next_run_at: computeNext(row) });
    }
    const { error } = await db.from("st_routines").update(patch).eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteRoutine = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => id.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await raw(context.supabase).from("st_routines").delete().eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const generateRoutineDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ teamId: z.string().uuid(), prompt: z.string().trim().min(5).max(4000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: agents } = await raw(context.supabase).from("st_agents").select("id, name, role").eq("user_id", context.userId).eq("team_id", data.teamId);
    const { autonomyCatalog } = await import("./autonomy-runner.server");
    const { draftAutonomy } = await import("./autonomy-ai.server");
    const catalog = await autonomyCatalog();
    const draft = await draftAutonomy(
      data.prompt,
      (agents ?? []).map((a: { id: string; name: string; role: string }) => `${a.id} = ${a.name} (${a.role || "agent"})`).join("; ") || "aucun",
      catalog.map((a) => `${a.name} [${a.kind}] ${a.description}`).join("\n"),
    );
    const names = new Set(catalog.map((a) => a.name));
    const agentIds = new Set((agents ?? []).map((a: { id: string }) => a.id));
    return { ...draft, steps: draft.steps.filter((s) => agentIds.has(s.agent_id)), agent_id: draft.agent_id && agentIds.has(draft.agent_id) ? draft.agent_id : null, suggested_actions: draft.suggested_actions.filter((n) => names.has(n)) };
  });

export const fetchAgentAutonomy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => id.parse(d))
  .handler(async ({ data, context }) => {
    const { data: row } = await raw(context.supabase).from("st_agents").select("autonomy_config").eq("id", data.id).eq("user_id", context.userId).maybeSingle();
    return professionalConfig.parse(row?.autonomy_config ?? {});
  });

export const saveAgentAutonomy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), config: professionalConfig }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await raw(context.supabase).from("st_agents").update({ autonomy_config: data.config }).eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---- Run now, diagnostic chat and self-improvement ----
const chatMsgs = z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) })).max(30).default([]);

async function routineContext(db: ReturnType<typeof raw>, userId: string, routineId: string) {
  const { data: row, error } = await db.from("st_routines").select("*").eq("id", routineId).eq("user_id", userId).single();
  if (error || !row) throw new Error("Routine introuvable");
  const { data: agent } = await db.from("st_agents").select("id, name, role, model, autonomy_config").eq("id", row.agent_id ?? "").eq("user_id", userId).maybeSingle();
  const { data: runs } = await db.from("st_routine_runs").select("started_at, status, summary, error_message, actions_taken, duration_ms").eq("routine_id", routineId).eq("user_id", userId).order("started_at", { ascending: false }).limit(5);
  const { effectiveConfig } = await import("./autonomy");
  const ceiling = professionalConfig.parse(agent?.autonomy_config ?? {});
  const cfg = professionalConfig.parse(row.configuration ?? {});
  const eff = effectiveConfig(ceiling, cfg, row.autonomy_level);
  const text = `ROUTINE « ${row.title} » (niveau routine : ${row.autonomy_level}, fréquence : ${row.frequency})
Consigne :\n${row.instructions}
Critères : ${cfg.success_criteria}\nFormat : ${cfg.output_format}
Actions demandées par la routine : ${cfg.allowed_actions.join(", ") || "aucune"}
AGENT : ${agent ? `${agent.name} (${agent.role}), plafond : ${ceiling.autonomy_level}, actions autorisées : ${ceiling.allowed_actions.join(", ") || "aucune"}` : "aucun agent valide"}
NIVEAU EFFECTIF : ${eff.autonomy_level} ; actions effectivement disponibles : ${eff.allowed_actions.join(", ") || "aucune"}
Odoo : routine ${cfg.odoo_enabled ? cfg.odoo_models.join(", ") : "désactivé"} / agent ${ceiling.odoo_enabled ? ceiling.odoo_models.join(", ") : "désactivé"}
DERNIÈRES EXÉCUTIONS :\n${((runs ?? []) as RoutineRun[]).map((r) => `- ${r.started_at} ${r.status} ${Math.round((r.duration_ms ?? 0) / 1000)}s | actions : ${(r.actions_taken ?? []).map((a) => `${a.name}=${a.status}`).join(", ") || "aucune"} | erreur : ${r.error_message ?? "-"} | résumé : ${(r.summary ?? "").slice(0, 1500)}`).join("\n") || "aucune"}`;
  return { row, agent, ceiling, cfg, text, model: (agent?.model as string) || SMART_TEAM_MODELS.fallback };
}

export const runRoutineNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => id.parse(d))
  .handler(async ({ data, context }) => {
    const db = raw(context.supabase);
    const { data: row, error } = await db.from("st_routines").select("*").eq("id", data.id).eq("user_id", context.userId).single();
    if (error || !row) throw new Error("Routine introuvable");
    const { data: run, error: insErr } = await db.from("st_routine_runs").insert({
      routine_id: row.id, user_id: context.userId, team_id: row.team_id, agent_id: row.agent_id,
      status: "queued", configuration_snapshot: row.configuration ?? {}, step_runs: [], shared_context: { manual: true },
    }).select("id").single();
    if (insErr || !run?.id) throw new Error(insErr?.message || "Impossible de mettre la routine en file d'attente.");
    await db.from("st_routines").update({ last_run_at: new Date().toISOString() }).eq("id", row.id).eq("user_id", context.userId);
    return { runId: run.id as string, status: "queued" as const };
  });

export const advanceRoutineRun = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ runId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { runOneStep } = await import("./autonomy-worker.server");
    try {
      return await runOneStep(raw(context.supabase), data.runId);
    } catch (e) {
      return { status: "error", error: e instanceof Error ? e.message : "Erreur inconnue" };
    }
  });

export const chatAboutRoutine = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), messages: chatMsgs }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = await routineContext(raw(context.supabase), context.userId, data.id);
    const { chat } = await import("./ai-gateway.server");
    const reply = await chat(ctx.model, [
      { role: "system", content: `Tu es le copilote de diagnostic de Smart Teams. Explique en français clair, concis et concret ce qui s'est passé lors des exécutions de cette routine autonome, pourquoi elle échoue ou reste passive, et comment la corriger. Rappel : le niveau effectif est le minimum entre le plafond de l'agent et le niveau de la routine, et les actions disponibles sont l'intersection des deux listes. Si une permission manque, dis exactement où l'activer (fiche agent > Habilitations & Autonomie). N'invente aucune donnée.\n\n${ctx.text}` },
      ...(data.messages.length ? data.messages : [{ role: "user" as const, content: "Analyse la dernière exécution et explique les problèmes éventuels." }]),
    ], { maxTokens: 2000 });
    return { reply };
  });

export const improveRoutine = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), messages: chatMsgs }).parse(d))
  .handler(async ({ data, context }) => {
    const db = raw(context.supabase);
    const ctx = await routineContext(db, context.userId, data.id);
    const { chat, parseJson } = await import("./ai-gateway.server");
    const convo = data.messages.map((m) => `${m.role === "user" ? "Utilisateur" : "Copilote"} : ${m.content}`).join("\n");
    const out = await chat(ctx.model, [
      { role: "system", content: "Tu améliores une routine autonome Smart Teams pour corriger ses échecs. Réponds UNIQUEMENT en JSON : {\"instructions\": string, \"success_criteria\": string, \"output_format\": string, \"explanation\": string, \"permissions_to_enable\": string[]}. Réécris la consigne pour qu'elle soit précise, exécutable et robuste (étapes, filtres, cas limites, quoi faire si données manquantes). Tiens compte de la conversation. Tu ne peux pas accorder de permission : liste dans permissions_to_enable les actions qu'il faut activer côté agent." },
      { role: "user", content: `${ctx.text}\n\nCONVERSATION :\n${convo || "(aucune)"}` },
    ], { maxTokens: 4000 });
    const p = parseJson<{ instructions?: string; success_criteria?: string; output_format?: string; explanation?: string; permissions_to_enable?: string[] }>(out);
    if (!p?.instructions || p.instructions.trim().length < 5) throw new Error("L'IA n'a pas proposé d'amélioration exploitable.");
    // Align the routine level on the agent ceiling: the effective level never exceeds the agent anyway.
    const level = ctx.ceiling.autonomy_level;
    const configuration = { ...ctx.cfg, autonomy_level: level, success_criteria: (p.success_criteria ?? ctx.cfg.success_criteria).slice(0, 4000), output_format: (p.output_format ?? ctx.cfg.output_format).slice(0, 1000), allowed_actions: [...new Set([...ctx.cfg.allowed_actions, ...ctx.ceiling.allowed_actions])] };
    const { error } = await db.from("st_routines").update({ instructions: p.instructions.slice(0, 12000), autonomy_level: level, configuration, pause_reason: null, consecutive_failures: 0 }).eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { explanation: p.explanation ?? "Routine améliorée.", permissions: p.permissions_to_enable ?? [], level };
  });

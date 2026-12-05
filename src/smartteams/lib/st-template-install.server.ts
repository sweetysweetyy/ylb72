import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { interpolateTemplate, templateById, templateConfiguration, templateSchedule, validateTemplateValues, type TemplateInstallInput } from "./st-templates";
import { resolveAppAiModel } from "@/lib/ai-models.server";

/** Stable owner-scoped primary keys make concurrent submissions and interrupted retries converge. */
export async function installationUuid(value: string) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const bytes = Array.from(hash.slice(0, 16));
  bytes[6] = ((bytes[6] ?? 0) & 15) | 80; bytes[8] = ((bytes[8] ?? 0) & 63) | 128;
  const s = bytes.map(b => b.toString(16).padStart(2, "0")).join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}
const json = (value: unknown): NonNullable<Json> => JSON.parse(JSON.stringify(value ?? {})) as NonNullable<Json>;
const check = (error: { message: string } | null) => { if (error) throw new Error(error.message); };
export async function installTemplate(db: SupabaseClient<Database>, userId: string, input: TemplateInstallInput) {
  const t = templateById(input.templateId), values = validateTemplateValues(t, input.values);
  const routineId = await installationUuid(`${userId}:routine:${input.installationId}`);
  const existing = await db.from("st_routines").select("id,team_id,enabled,configuration").eq("user_id", userId).eq("id", routineId).maybeSingle();
  check(existing.error);
  if (existing.data) return { teamId: existing.data.team_id, routineId, department: t.team.department, reused: true };

  // Verify every resource and registered tool before creating any rows.
  const { autonomyCatalog } = await import("./autonomy-runner.server");
  const names = new Set((await autonomyCatalog()).map(a => a.name));
  const missing = t.allowed_actions.filter(a => !names.has(a));
  if (missing.length) throw new Error(`Actions indisponibles : ${missing.join(", ")}`);
  if (values["canal"]) {
    const member = await db.from("skt_channel_members").select("channel_id").eq("user_id", userId).eq("channel_id", values["canal"]).maybeSingle();
    check(member.error); if (!member.data) throw new Error("Choisissez un canal SkyTalky dont vous êtes membre.");
  }
  if (values["projet"]) {
    const project = await db.from("noject_projects").select("id").eq("user_id", userId).eq("id", values["projet"]).maybeSingle();
    check(project.error); if (!project.data) throw new Error("Projet Noject introuvable dans votre compte.");
  }
  const probes = await Promise.all([db.from("st_agents").select("id").limit(1), db.from("st_teams").select("id").limit(1)]);
  for (const probe of probes) check(probe.error);
  const teamResult = await db.from("st_teams").select("id,department").eq("user_id", userId).eq("name", t.team.name).eq("department", t.team.department).order("created_at").limit(1).maybeSingle();
  check(teamResult.error);
  const teamId = teamResult.data?.id ?? await installationUuid(`${userId}:team:${t.team.department}:${t.team.name}`);
  if (!teamResult.data) check((await db.from("st_teams").upsert({ id: teamId, user_id: userId, name: t.team.name, department: t.team.department, mission: t.description }, { onConflict: "id", ignoreDuplicates: true })).error);
  const agentIds = await Promise.all(t.agents.map((_, i) => installationUuid(`${userId}:${input.installationId}:agent:${i}`)));
  const config = templateConfiguration({ ...input, values }, agentIds);
  const model = await resolveAppAiModel(db, userId, "tep");
  const count = await db.from("st_agents").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("department", t.team.department);
  check(count.error);
  const base = count.count ?? 0;
  const agents = t.agents.map((agent, i) => {
    const id = agentIds[i]; if (!id) throw new Error("Identifiant d'agent manquant.");
    return { id, user_id: userId, team_id: teamId, name: agent.name, department: t.team.department, role: agent.role, color: agent.color, is_chief: i === 0, model,
      system_prompt: interpolateTemplate(agent.system_prompt, values), skills: agent.role, tone: "Professionnel, précis et courtois", lab_apps: t.apps,
      pos_x: 80 + ((base + i) % 4) * 260, pos_y: 80 + Math.floor((base + i) / 4) * 230,
      autonomy_config: json({ ...config, pipeline_steps: [], allowed_actions: agent.allowed_actions }),
    };
  });
  // Ignore duplicate rows rather than overwrite user-edited agents. Partial installations can be resumed with the same installation id.
  check((await db.from("st_agents").upsert(agents, { onConflict: "id", ignoreDuplicates: true })).error);
  const first = agentIds[0]; if (!first) throw new Error("Aucun agent responsable.");
  const schedule = templateSchedule(input, config);
  check((await db.from("st_routines").upsert({ id: routineId, user_id: userId, team_id: teamId, agent_id: first, title: t.title, instructions: `${t.description}\n${t.pipeline_steps.map(s => interpolateTemplate(s.instructions, values)).join("\n")}`,
    frequency: schedule.frequency, time_utc: schedule.time_utc, days_of_week: schedule.days_of_week, next_run_at: schedule.next_run_at,
    autonomy_level: "full_autonomous", configuration: json(config), enabled: true,
  }, { onConflict: "id", ignoreDuplicates: true })).error);
  return { teamId, routineId, department: t.team.department, reused: false };
}

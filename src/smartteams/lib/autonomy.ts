import { z } from "zod";

export const autonomyLevel = z.enum(["report_only", "assisted", "full_autonomous"]);
// on_empty "finish": when the step reports 0 items to hand over, the run ends successfully without waking the next agents.
export const pipelineStep = z.object({ agent_id: z.string().uuid(), title: z.string().trim().min(1).max(160), instructions: z.string().trim().min(1).max(6000), on_empty: z.enum(["continue", "finish"]).default("continue") });
export type PipelineStep = z.infer<typeof pipelineStep>;
export const professionalConfig = z.object({
  timezone: z.string().default("Indian/Reunion").refine(value => {
    try { new Intl.DateTimeFormat("fr", { timeZone: value }); return true; } catch { return false; }
  }, "Fuseau horaire invalide"),
  allowed_actions: z.array(z.string().max(100)).max(100).default([]),
  max_actions: z.number().int().min(1).max(30).default(8),
  max_steps: z.number().int().min(1).max(20).default(8),
  max_output_tokens: z.number().int().min(1000).max(12000).default(3000),
  max_failures: z.number().int().min(1).max(5).default(3),
  success_criteria: z.string().max(4000).default(""),
  output_format: z.string().max(1000).default("Rapport Markdown avec sources et liens vers les éléments créés"),
  missing_data: z.enum(["stop", "report"]).default("stop"),
  recipients: z.array(z.string().email()).max(30).default([]),
  odoo_enabled: z.boolean().default(false),
  odoo_models: z.array(z.string().regex(/^[a-z][a-z0-9_.]+$/)).max(30).default([]),
  autonomy_level: autonomyLevel.default("report_only"),
  interval_minutes: z.number().int().min(1).max(1440).default(15),
  // Team pipeline: ordered steps, each run by its own agent. Empty = single-agent routine.
  pipeline_steps: z.array(pipelineStep).max(10).default([]),
  template: z.object({ id: z.enum(["prospection-b2b", "studio-editorial", "factures-impayees", "support-client"]), version: z.literal(1), installation_id: z.string().uuid(), values: z.record(z.string(), z.string().max(500)) }).optional(),
});
export type ProfessionalConfig = z.infer<typeof professionalConfig>;
export const defaultProfessionalConfig = () => professionalConfig.parse({});

export const routineInput = z.object({
  id: z.string().uuid().optional(), team_id: z.string().uuid(), agent_id: z.string().uuid().nullable(),
  title: z.string().trim().min(3).max(160), instructions: z.string().trim().min(5).max(12000),
  frequency: z.enum(["minutes", "hourly", "daily", "weekdays", "weekly"]),
  time_utc: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  days_of_week: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  autonomy_level: autonomyLevel, enabled: z.boolean().default(false),
  configuration: professionalConfig,
});
export type RoutineInput = z.infer<typeof routineInput>;
export type Routine = RoutineInput & { id: string; user_id: string; next_run_at: string; last_run_at: string | null; consecutive_failures: number; pause_reason: string | null };
export type RoutineRun = { id: string; routine_id: string; agent_id: string | null; task_id: string | null; status: string; summary: string | null; error_message: string | null; started_at: string; completed_at: string | null; duration_ms: number; actions_taken: { name: string; status: string; result?: unknown }[] };
export type ActionOption = { name: string; app: string; action: string; description: string; kind: "read" | "draft" | "write" | "sensitive" };

// Explicit draft list: unknown operations are never treated as safe drafts.
const drafts = new Set(["skytask__creer_tache", "skytask__creer_note", "skydoc__creer_document", "skytab__creer_tableur", "cml__creer_brouillon", "cml__creer_idee", "coussel__creer_carrousel", "lab__creer_idee"]);
export function actionKind(name: string): ActionOption["kind"] {
  const action = name.split("__")[1] ?? "";
  if (/^(lire_|lister_|consulter_|chercher_)/.test(action) || action === "nouveaux_fichiers" || action === "detail_reunion") return "read";
  if (drafts.has(name)) return "draft";
  if (/envoyer|publier|supprimer|annuler|valider|confirmer|lancer_|executer_google|enregistrer_vente/.test(action)) return "sensitive";
  return "write";
}
export function permittedAction(name: string, level: z.infer<typeof autonomyLevel>, allowed: string[]) {
  if (!allowed.includes(name)) return false;
  const kind = actionKind(name);
  return level === "full_autonomous" || kind === "read" || (level === "assisted" && kind === "draft");
}
export function effectiveConfig(agent: ProfessionalConfig, routine: ProfessionalConfig, level: z.infer<typeof autonomyLevel>): ProfessionalConfig {
  const ranks = { report_only: 0, assisted: 1, full_autonomous: 2 };
  const effectiveLevel = ranks[agent.autonomy_level] < ranks[level] ? agent.autonomy_level : level;
  return {
    ...routine, autonomy_level: effectiveLevel,
    allowed_actions: routine.allowed_actions.filter(name => agent.allowed_actions.includes(name) && permittedAction(name, effectiveLevel, routine.allowed_actions)),
    max_actions: Math.min(agent.max_actions, routine.max_actions), max_steps: Math.min(agent.max_steps, routine.max_steps),
    max_output_tokens: Math.min(agent.max_output_tokens, routine.max_output_tokens),
    recipients: routine.recipients.filter(value => agent.recipients.includes(value)),
    odoo_enabled: agent.odoo_enabled && routine.odoo_enabled,
    odoo_models: routine.odoo_models.filter(model => agent.odoo_models.includes(model)),
  };
}

/** Store clock as local wall time in the legacy time_utc column; timezone lives in configuration. */
export function nextRoutineRun(routine: Pick<RoutineInput, "frequency" | "time_utc" | "days_of_week" | "configuration">, now = new Date()): Date {
  if (routine.frequency === "minutes") {
    const step = Math.max(1, Math.min(1440, Math.floor(routine.configuration.interval_minutes ?? 15)));
    const base = Math.floor(now.getTime() / 60000) * 60000;
    return new Date(base + step * 60000);
  }
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: routine.configuration.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const start = Math.floor(now.getTime() / 60000) * 60000 + 60000;
  for (let t = start; t <= start + 8 * 86400000; t += 60000) {
    const date = new Date(t);
    const p = Object.fromEntries(formatter.formatToParts(date).map(part => [part.type, part.value]));
    const day = new Date(`${p["year"]}-${p["month"]}-${p["day"]}T12:00:00Z`).getUTCDay() || 7;
    if (routine.frequency === "weekdays" && day > 5) continue;
    if (routine.frequency === "weekly" && !routine.days_of_week.includes(day)) continue;
    const clock = `${p["hour"]}:${p["minute"]}`;
    if (routine.frequency === "hourly" ? p["minute"] === routine.time_utc.slice(3) : clock === routine.time_utc) return date;
  }
  throw new Error("Aucun prochain passage trouvé.");
}
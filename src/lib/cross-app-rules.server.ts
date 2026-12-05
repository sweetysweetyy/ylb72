import { z } from "zod";
import type { Action, Ctx } from "./assistant-apps.server";
import { executeToolOnce, readOnlyTool } from "./tool-execution.server";

// Only server-side action wrappers may unwrap the legacy user_id proxy. These
// actions authorize each resource explicitly, including shared/company rows.
export const ACTION_BASE_CLIENT = Symbol("lab-action-base-client");
export const toolText = (description: string, max = 200) => z.string().trim().min(1).max(max).describe(description);
export const optionalText = (description: string, max = 200) => toolText(`${description} ; absent : non renseigné, valeur existante conservée.`, max).optional();
export const toolId = (description: string) => z.string().uuid().describe(description);
export const toolDateTime = (description: string) => z.iso.datetime({ offset: true }).describe(`${description} (ISO 8601 avec fuseau).`);
export const toolDay = (description: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Date de calendrier invalide").describe(`${description} (AAAA-MM-JJ).`);
export const toolUrl = (description: string) => z.string().trim().max(2048).url().refine(value => /^https?:\/\//i.test(value), "URL HTTP ou HTTPS attendue").describe(description);
export const toolEmail = (description: string) => z.string().trim().max(320).email().describe(description);
export const toolRecipients = (description: string) => toolText(description, 2000).refine(value =>
  value.split(/[,;]/).every(email => z.string().email().safeParse(email.trim()).success), "Adresse e-mail invalide");

const readActions = new Set([
  "skycloud__recuperer_fichier", "pulse__analyser_kpis", "tableau_blanc__lire",
  "web__rechercher", "web__extraire_contenu", "calendsky__trouver_disponibilites",
  "dnamuse__extraire_charte_marque", "caisse__synthese_journaliere_caisse",
  "skycomptable__rapprocher_facture_bancaire", "skytab__lire_tableau_complet",
]);

export function hardenCrossAppGroup(group: Record<string, Record<string, Action>>) {
  return Object.fromEntries(Object.entries(group).map(([app, actions]) => [app,
    Object.fromEntries(Object.entries(actions).map(([name, def]) => {
      const operation = `${app}__${name}`;
      return [name, { ...def, run: async (ctx: Ctx, input: unknown) => {
        z.string().uuid().parse(ctx.userId);
        const raw = Reflect.get(ctx.db, ACTION_BASE_CLIENT) as Ctx["db"] | undefined;
        const scoped = { ...ctx, db: raw ?? ctx.db };
        const parsed = def.input.parse(input);
        return readActions.has(operation) ? def.run(scoped, parsed)
          : executeToolOnce(ctx.userId, operation, parsed, () => def.run(scoped, parsed));
      } } satisfies Action];
    })),
  ]));
}

/** Rule 1 for legacy groups: reject unknown parameters and give every field a description, keeping names and defaults. */
export function strictToolInput(schema: Action["input"]): Action["input"] {
  const shape = Object.fromEntries(Object.entries(schema.shape as Record<string, z.ZodType>).map(([key, field]) =>
    [key, field.description ? field : field.describe(`Paramètre « ${key.replace(/_/g, " ")} ».`)]));
  return z.object(shape).strict();
}

/**
 * Lots 3 and 4: strict inputs + durable replay journal for every write. Actions keep their own
 * explicit user_id / owner_id / company-membership filters. `natives` lists writes already guarded by
 * a conditional update (state transitions), where replaying a stale result would be wrong.
 */
export function hardenToolGroup(group: Record<string, Record<string, Action>>, natives: ReadonlySet<string> = new Set()) {
  return Object.fromEntries(Object.entries(group).map(([app, actions]) => [app,
    Object.fromEntries(Object.entries(actions).map(([name, def]) => {
      const operation = `${app}__${name}`;
      const input = strictToolInput(def.input);
      return [name, { ...def, input, run: async (ctx: Ctx, raw: unknown) => {
        z.string().uuid().parse(ctx.userId);
        const parsed = input.parse(raw);
        return readOnlyTool(name) || natives.has(operation) ? def.run(ctx, parsed)
          : executeToolOnce(ctx.userId, operation, parsed, () => def.run(ctx, parsed));
      } } satisfies Action];
    })),
  ]));
}

export async function requireOwned(ctx: Ctx, table: string, id: string, ownerColumn = "user_id") {
  const { data, error } = await ctx.db.from(table).select("id").eq(ownerColumn, ctx.userId).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Élément introuvable ou inaccessible pour cet utilisateur.");
}

export async function requireCompany(ctx: Ctx, companyId: string) {
  const { data, error } = await ctx.db.from("skc_company_memberships").select("company_id")
    .eq("user_id", ctx.userId).eq("status", "active").eq("company_id", companyId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Société inaccessible pour cet utilisateur.");
}
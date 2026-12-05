import type { ProfessionalConfig } from "./autonomy";
import { templateById, validateTemplateValues } from "./st-templates";

/** Templates can never acquire additional actions through edited prompts/configuration. */
export function templateActionAllowed(config: ProfessionalConfig, name: string) {
  if (!config.template) return true;
  return templateById(config.template.id).allowed_actions.includes(name);
}
export function templateActionArguments(config: ProfessionalConfig, name: string, args: Record<string, unknown>) {
  if (!config.template) return args;
  const values = validateTemplateValues(templateById(config.template.id), config.template.values);
  if (name === "skytalky__poster_message") return { ...args, canal: values["canal"] };
  if (name === "noject__creer_tache") return { ...args, project_id: values["projet"] };
  return args;
}
export function isOverdueInvoice(invoice: { type: string; status: string; due_date: string | null }, threshold: number, today: string) {
  if (invoice.type !== "invoice" || !["final", "sent"].includes(invoice.status) || !invoice.due_date) return false;
  const date = Date.parse(`${invoice.due_date.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(date) && Date.parse(`${today}T00:00:00Z`) - date >= threshold * 86400000;
}

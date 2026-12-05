import type { Tables } from "@/integrations/supabase/types";

/** Copy editable content only; identity, timestamps and campaigns stay separate. */
export function templateCopy(template: Tables<"guny_templates">, userId: string) {
  return {
    user_id: userId,
    name: `${template.name.slice(0, 112)} (copie)`,
    design: structuredClone(template.design),
    prompt: template.prompt,
    step: template.step,
    validated: template.validated,
  };
}
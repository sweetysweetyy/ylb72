import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { templateInstallSchema } from "./mm-templates";
export const fetchTemplateResources = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { templateResources } = await import("./mm-template-install.server");
  return templateResources({ db: context.supabase, userId: context.userId });
});
export const verifyTemplate = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => templateInstallSchema.parse(input)).handler(async ({ data, context }) => {
  const { checkTemplate } = await import("./mm-template-install.server");
  await checkTemplate({ db: context.supabase, userId: context.userId }, data);
  return { ready: true };
});
export const activateTemplate = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => templateInstallSchema.parse(input)).handler(async ({ data, context }) => {
  const { installTemplate } = await import("./mm-template-install.server");
  return installTemplate({ db: context.supabase, userId: context.userId }, data);
});

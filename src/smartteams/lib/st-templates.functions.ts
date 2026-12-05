import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { templateInstallInput } from "./st-templates";

export const installSmartTeamsTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => templateInstallInput.parse(data))
  .handler(async ({ data, context }) => {
    const { installTemplate } = await import("./st-template-install.server");
    return installTemplate(context.supabase, context.userId, data);
  });

export const fetchSmartTeamsTemplateOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const [members, projects, schema] = await Promise.all([
      db.from("skt_channel_members").select("channel_id").eq("user_id", context.userId),
      db.from("noject_projects").select("id,name").eq("user_id", context.userId).order("name"),
      db.from("st_routines").select("id").limit(1),
    ]);
    const ids = (members.data ?? []).map(m => m.channel_id);
    const channels = ids.length ? await db.from("skt_channels").select("id,name").in("id", ids).order("name") : { data: [], error: null };
    return { channels: channels.data ?? [], projects: projects.data ?? [], error: schema.error ? "Les routines Smart Teams ne sont pas accessibles dans votre Supabase." : null,
      channelError: members.error || channels.error ? "Les canaux SkyTalky sont inaccessibles." : null,
      projectError: projects.error ? "Les projets Noject sont inaccessibles." : null };
  });

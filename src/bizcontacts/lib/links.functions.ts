import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { biz } from "./db";
import { linkApps, resolveLinkTarget, targetHref } from "./link-registry";
import type { Database } from "@/bizcontacts/types";

export type ContactLink = Database["public"]["Tables"]["biz_links"]["Row"];
const contactInput = z.object({ contactId: z.string().uuid() });
const targetInput = contactInput.extend({ appSlug: z.string(), table: z.string(), search: z.string().max(120).default(""), page: z.number().int().nonnegative().default(0) });

async function ownContact(client: SupabaseClient, userId: string, contactId: string) {
  const { data, error } = await biz(client).from("biz_contacts").select("id").eq("id", contactId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Contact introuvable ou inaccessible.");
}

export const listContactLinks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => contactInput.parse(input))
  .handler(async ({ data, context }) => {
    await ownContact(context.supabase, context.userId, data.contactId);
    const links: ContactLink[] = [];
    for (let offset = 0; ; offset += 500) {
      const result = await biz(context.supabase).from("biz_links").select("*").eq("contact_id", data.contactId).eq("user_id", context.userId).order("created_at", { ascending: false }).order("id").range(offset, offset + 499);
      if (result.error) throw new Error("Lecture des liaisons impossible. Vérifiez les droits Supabase de biz_links.");
      links.push(...(result.data ?? []));
      if ((result.data?.length ?? 0) < 500) break;
    }
    return links;
  });

export const searchLinkTargets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => targetInput.parse(input))
  .handler(async ({ data, context }) => {
    await ownContact(context.supabase, context.userId, data.contactId);
    const { target } = resolveLinkTarget(data.appSlug, data.table);
    // Only this app-owned allowlist may select columns; the user client applies target RLS.
    const client: SupabaseClient = context.supabase;
    let query = client.from(target.table).select(target.fields.join(","));
    if (data.search.trim()) {
      if (target.labelField === "id") {
        if (!z.string().uuid().safeParse(data.search.trim()).success) return { items: [], hasMore: false };
        query = query.eq("id", data.search.trim());
      } else query = query.ilike(target.labelField, `%${data.search.trim().replace(/[\\%_]/g, "\\$&")}%`);
    }
    const result = await query.order("id").range(data.page * 25, data.page * 25 + 25);
    if (result.error) throw new Error("Ces éléments ne sont pas accessibles pour le moment.");
    const rows = (result.data ?? []) as unknown as Record<string, unknown>[];
    return {
      items: rows.slice(0, 25).flatMap((row) => typeof row["id"] === "string" ? [{ id: row["id"], label: String(row[target.labelField] || row["id"]), href: targetHref(target, row) }] : []),
      hasMore: rows.length > 25,
    };
  });

export const addContactLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => contactInput.extend({ appSlug: z.string(), table: z.string(), targetId: z.string().uuid().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    await ownContact(context.supabase, context.userId, data.contactId);
    const app = linkApps.find((item) => item.slug === data.appSlug);
    if (!app) throw new Error("Application introuvable.");
    let label = app.name;
    let targetId = data.contactId;
    if (data.table !== "__app__") {
      const { target } = resolveLinkTarget(data.appSlug, data.table);
      if (!data.targetId) throw new Error("Choisissez un élément.");
      const client: SupabaseClient = context.supabase;
      const result = await client.from(target.table).select(target.fields.join(",")).eq("id", data.targetId).maybeSingle();
      if (result.error || !result.data) throw new Error("Élément introuvable ou inaccessible.");
      const row = result.data as unknown as Record<string, unknown>;
      targetHref(target, row);
      label = String(row[target.labelField] || data.targetId);
      targetId = data.targetId;
    }
    const client = biz(context.supabase);
    const existing = await client.from("biz_links").select("id").eq("user_id", context.userId).eq("contact_id", data.contactId).eq("app_slug", app.slug).eq("target_table", data.table).eq("target_id", targetId).limit(1);
    if (existing.error) throw existing.error;
    if (existing.data?.length) return { added: false };
    const result = await client.from("biz_links").insert({ user_id: context.userId, contact_id: data.contactId, app_slug: app.slug, target_table: data.table, target_id: targetId, label });
    if (result.error) throw result.error;
    return { added: true };
  });

export const removeContactLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => contactInput.extend({ linkId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await ownContact(context.supabase, context.userId, data.contactId);
    const result = await biz(context.supabase).from("biz_links").delete().eq("id", data.linkId).eq("contact_id", data.contactId).eq("user_id", context.userId);
    if (result.error) throw result.error;
    return { removed: true };
  });

export const openContactLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => contactInput.extend({ linkId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await ownContact(context.supabase, context.userId, data.contactId);
    const result = await biz(context.supabase).from("biz_links").select("*").eq("id", data.linkId).eq("contact_id", data.contactId).eq("user_id", context.userId).maybeSingle();
    if (result.error || !result.data) throw new Error("Liaison introuvable.");
    const link = result.data;
    const app = linkApps.find((item) => item.slug === link.app_slug);
    if (!app) throw new Error("Application indisponible.");
    if (link.target_table === "__app__") return { href: app.path };
    const { target } = resolveLinkTarget(link.app_slug, link.target_table);
    const client: SupabaseClient = context.supabase;
    const record = await client.from(target.table).select(target.fields.join(",")).eq("id", link.target_id).maybeSingle();
    if (record.error || !record.data) throw new Error("Cet élément a été supprimé ou n’est plus accessible.");
    return { href: targetHref(target, record.data as unknown as Record<string, unknown>) };
  });
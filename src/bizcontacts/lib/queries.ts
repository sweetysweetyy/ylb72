import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { biz } from "@/bizcontacts/lib/db";

async function uid() {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("Non connecté");
  return id;
}

export const profileQuery = queryOptions({
  queryKey: ["biz-profile"],
  queryFn: async () => {
    const id = await uid();
    const { data, error } = await biz(supabase).from("biz_profiles").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data;
  },
});

export const contactsQuery = queryOptions({
  queryKey: ["biz-contacts"],
  queryFn: async () => {
    const [contacts, notes] = await Promise.all([
      biz(supabase).from("biz_contacts").select("*").order("created_at", { ascending: false }),
      biz(supabase).from("biz_interactions").select("contact_id, content, created_at").order("created_at", { ascending: false }).limit(500),
    ]);
    if (contacts.error) throw contacts.error;
    const lastNote: Record<string, string> = {};
    for (const n of notes.data ?? []) if (!lastNote[n.contact_id]) lastNote[n.contact_id] = n.content;
    return { contacts: contacts.data, lastNote };
  },
});

export const contactQuery = (id: string) =>
  queryOptions({
    queryKey: ["biz-contact", id],
    queryFn: async () => {
      const [c, fields, tasks, appts, docs, invoices, interactions] = await Promise.all([
        biz(supabase).from("biz_contacts").select("*").eq("id", id).maybeSingle(),
        biz(supabase).from("biz_contact_fields").select("*").eq("contact_id", id).order("created_at"),
        biz(supabase).from("biz_tasks").select("*").eq("contact_id", id).order("done").order("created_at"),
        biz(supabase).from("biz_appointments").select("*").eq("contact_id", id).order("starts_at"),
        biz(supabase).from("biz_documents").select("*").eq("contact_id", id).order("created_at", { ascending: false }),
        biz(supabase).from("biz_invoices").select("*").eq("contact_id", id).order("issued_at", { ascending: false }),
        biz(supabase).from("biz_interactions").select("*").eq("contact_id", id).order("created_at", { ascending: false }),
      ]);
      if (c.error) throw c.error;
      return {
        contact: c.data,
        fields: fields.data ?? [],
        tasks: tasks.data ?? [],
        appointments: appts.data ?? [],
        documents: docs.data ?? [],
        invoices: invoices.data ?? [],
        interactions: interactions.data ?? [],
      };
    },
  });

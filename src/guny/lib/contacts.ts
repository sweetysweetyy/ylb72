import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Contact } from "./campaign-contacts";

export * from "./contact-format";
import { rowChamps, toCampaignContact, mergeContactInput, type ContactRow, type ContactInput } from "./contact-format";
import { gy } from "@/guny/lib/db";
const SELECT = "id,email,prenom,nom,entreprise,champs,created_at";
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error("Lecture des contacts impossible.");
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
export const contactsQuery = queryOptions({
  queryKey: ["contacts"],
  queryFn: () => fetchAll<ContactRow>((a, b) => gy(supabase).from("guny_contacts").select(SELECT).order("created_at", { ascending: false }).range(a, b)),
});
export const listsQuery = queryOptions({
  queryKey: ["contact-lists"],
  queryFn: async () => {
    const { data, error } = await gy(supabase).from("guny_contact_lists").select("id,name,description,created_at,contact_list_members(count)").order("created_at", { ascending: false });
    if (error) throw new Error("Lecture des listes impossible.");
    return (data ?? []).map((l) => ({ id: l.id, name: l.name, description: l.description, created_at: l.created_at, count: (l.contact_list_members as unknown as { count: number }[])[0]?.count ?? 0 }));
  },
});
export async function listMemberIds(listId: string): Promise<string[]> {
  const rows = await fetchAll<{ contact_id: string }>((a, b) => gy(supabase).from("guny_contact_list_members").select("contact_id").eq("list_id", listId).order("created_at").range(a, b));
  return rows.map((r) => r.contact_id);
}
export async function listContacts(listId: string): Promise<Contact[]> {
  const rows = await fetchAll<{ contacts: ContactRow | null }>((a, b) => gy(supabase).from("guny_contact_list_members").select(`contacts:guny_contacts(${SELECT})`).eq("list_id", listId).order("created_at").range(a, b));
  return rows.flatMap((r) => r.contacts ? [toCampaignContact(r.contacts)] : []);
}
/** Saves contacts (insert or complete existing ones) and returns their ids by email. */
export async function saveContacts(userId: string, inputs: ContactInput[]): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (let i = 0; i < inputs.length; i += 500) {
    const chunk = inputs.slice(i, i + 500);
    const { data: existing, error } = await gy(supabase).from("guny_contacts").select(SELECT).in("email", chunk.map((c) => c.email));
    if (error) throw new Error("Lecture des contacts impossible.");
    const byEmail = new Map((existing ?? []).map((r) => [r.email, { email: r.email, prenom: r.prenom ?? "", nom: r.nom ?? "", entreprise: r.entreprise ?? "", champs: rowChamps(r) }]));
    const rows = chunk.map((c) => ({ user_id: userId, ...mergeContactInput(byEmail.get(c.email), c) }));
    const { data, error: upErr } = await gy(supabase).from("guny_contacts").upsert(rows, { onConflict: "user_id,email" }).select("id,email");
    if (upErr) throw new Error("Enregistrement des contacts impossible.");
    for (const r of data ?? []) ids.set(r.email, r.id);
  }
  return ids;
}
export async function addMembers(userId: string, listId: string, contactIds: string[]) {
  for (let i = 0; i < contactIds.length; i += 500) {
    const rows = contactIds.slice(i, i + 500).map((contact_id) => ({ user_id: userId, list_id: listId, contact_id }));
    const { error } = await gy(supabase).from("guny_contact_list_members").upsert(rows, { onConflict: "list_id,contact_id", ignoreDuplicates: true });
    if (error) throw new Error("Ajout à la liste impossible.");
  }
}
export async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Connectez-vous pour continuer.");
  return data.user.id;
}

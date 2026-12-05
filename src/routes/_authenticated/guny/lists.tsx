import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Save, Trash2, Upload } from "lucide-react";
import { Button } from "@/guny/components/ui/button";
import { Input } from "@/guny/components/ui/input";
import { Label } from "@/guny/components/ui/label";
import { AppHeader } from "@/guny/components/AppHeader";
import { supabase } from "@/integrations/supabase/client";
import { addMembers, contactsQuery, currentUserId, listMemberIds, listsQuery, parseContactsCsv, saveContacts } from "@/guny/lib/contacts";
import { gy } from "@/guny/lib/db";

const META = "Listes de diffusion construites à partir de vos contacts.";
export const Route = createFileRoute("/_authenticated/guny/lists")({
  head: () => ({ meta: [{ title: "Listes de diffusion — Mailcraft" }, { name: "description", content: META }, { property: "og:title", content: "Listes de diffusion — Mailcraft" }, { property: "og:description", content: META }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(listsQuery), context.queryClient.ensureQueryData(contactsQuery)]),
  component: ListsPage,
});

function ListsPage() {
  const { data: lists } = useSuspenseQuery(listsQuery);
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState("");
  const create = useMutation({
    mutationFn: async () => { const { data, error } = await gy(supabase).from("guny_contact_lists").insert({ user_id: await currentUserId(), name: name.trim().slice(0, 120) }).select("id").single(); if (error) throw new Error("Création impossible."); return data.id; },
    onSuccess: (id) => { setName(""); setSelected(id); qc.invalidateQueries({ queryKey: ["contact-lists"] }); },
    onError: (e) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await gy(supabase).from("guny_contact_lists").delete().eq("id", id); if (error) throw new Error("Suppression impossible."); },
    onSuccess: () => { setSelected(null); qc.invalidateQueries({ queryKey: ["contact-lists"] }); },
    onError: (e) => toast.error(e.message),
  });
  const current = lists.find((l) => l.id === selected);
  return <div className="min-h-screen">
    <AppHeader />
    <main className="mx-auto max-w-6xl space-y-6 px-5 py-8">
      <div><p className="text-sm text-muted-foreground">Diffusion</p><h1 className="font-display text-4xl">Listes de diffusion</h1></div>
      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <aside className="space-y-3">
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate(); }}><Input aria-label="Nom de la nouvelle liste" placeholder="Nouvelle liste…" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" size="icon" aria-label="Créer la liste" disabled={!name.trim() || create.isPending}><Plus className="size-4" /></Button></form>
          {lists.length === 0 ? <p className="text-sm text-muted-foreground">Aucune liste pour l’instant.</p> : <ul className="space-y-1">{lists.map((l) => <li key={l.id}><Button variant={l.id === selected ? "secondary" : "ghost"} className="w-full justify-between" onClick={() => setSelected(l.id)}><span className="truncate">{l.name}</span><span className="text-xs text-muted-foreground">{l.count}</span></Button></li>)}</ul>}
        </aside>
        {current ? <ListEditor key={current.id} id={current.id} name={current.name} onDelete={() => confirm(`Supprimer la liste « ${current.name} » ? Les contacts sont conservés.`) && del.mutate(current.id)} /> : <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">Créez ou sélectionnez une liste pour choisir ses contacts.</p>}
      </div>
    </main>
  </div>;
}

function ListEditor({ id, name, onDelete }: { id: string; name: string; onDelete: () => void }) {
  const { data: contacts } = useSuspenseQuery(contactsQuery);
  const members = useQuery({ queryKey: ["list-members", id], queryFn: () => listMemberIds(id) });
  const qc = useQueryClient();
  const file = useRef<HTMLInputElement | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (members.data && !dirty) setChecked(new Set(members.data)); }, [members.data, dirty]);
  const filtered = useMemo(() => { const q = search.trim().toLowerCase(); return q ? contacts.filter((c) => [c.email, c.prenom, c.nom, c.entreprise].some((v) => (v ?? "").toLowerCase().includes(q))) : contacts; }, [contacts, search]);
  const refresh = () => { setDirty(false); qc.invalidateQueries({ queryKey: ["list-members", id] }); qc.invalidateQueries({ queryKey: ["contact-lists"] }); qc.invalidateQueries({ queryKey: ["contacts"] }); };
  const toggle = (cid: string, on: boolean) => { const n = new Set(checked); if (on) n.add(cid); else n.delete(cid); setChecked(n); setDirty(true); };
  const save = useMutation({
    mutationFn: async () => {
      const before = new Set(members.data ?? []);
      const removed = [...before].filter((c) => !checked.has(c)), added = [...checked].filter((c) => !before.has(c));
      for (let i = 0; i < removed.length; i += 200) { const { error } = await gy(supabase).from("guny_contact_list_members").delete().eq("list_id", id).in("contact_id", removed.slice(i, i + 200)); if (error) throw new Error("Retrait impossible."); }
      await addMembers(await currentUserId(), id, added);
    },
    onSuccess: () => { toast.success("Liste enregistrée"); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const imp = useMutation({
    mutationFn: async (fl: File) => { const r = parseContactsCsv(await fl.text()); const uid = await currentUserId(); const ids = await saveContacts(uid, r.contacts); await addMembers(uid, id, [...ids.values()]); return ids.size; },
    onSuccess: (n) => { toast.success(`${n} contacts importés dans la liste`); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const allShown = filtered.length > 0 && filtered.every((c) => checked.has(c.id));
  return <section className="space-y-4 rounded-2xl border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{name} <span className="text-sm font-normal text-muted-foreground">· {checked.size} contacts sélectionnés</span></h2>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={imp.isPending} onClick={() => file.current?.click()}>{imp.isPending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Importer dans la liste</Button>
        <input ref={file} type="file" aria-label="Importer des contacts dans la liste" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={(e) => { const fl = e.target.files?.[0]; if (fl) imp.mutate(fl); e.target.value = ""; }} />
        <Button size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate()}><Save className="size-4" /> Enregistrer</Button>
        <Button size="icon" variant="ghost" aria-label="Supprimer la liste" onClick={onDelete}><Trash2 className="size-4" /></Button>
      </div>
    </div>
    <div className="flex items-center gap-3"><Input aria-label="Rechercher un contact" placeholder="Rechercher un contact…" className="max-w-sm" value={search} onChange={(e) => setSearch(e.target.value)} />
      <Label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allShown} onChange={(e) => { const n = new Set(checked); for (const c of filtered) { if (e.target.checked) n.add(c.id); else n.delete(c.id); } setChecked(n); setDirty(true); }} />Tout sélectionner ({filtered.length})</Label></div>
    {members.isLoading ? <p className="text-sm text-muted-foreground">Chargement…</p> : contacts.length === 0 ? <p className="text-sm text-muted-foreground">Aucun contact : ajoutez-en dans l’onglet Contacts ou importez un CSV ici.</p> :
      <div className="max-h-[520px] overflow-auto rounded-lg border"><table className="w-full text-left text-sm"><tbody>{filtered.slice(0, 500).map((c) => <tr key={c.id} className="border-t first:border-t-0">
        <td className="w-10 p-2"><input type="checkbox" aria-label={`Sélectionner ${c.email}`} checked={checked.has(c.id)} onChange={(e) => toggle(c.id, e.target.checked)} /></td>
        <td className="p-2">{c.email}</td><td className="p-2">{[c.prenom, c.nom].filter(Boolean).join(" ") || "—"}</td><td className="p-2 text-muted-foreground">{c.entreprise || ""}</td>
      </tr>)}</tbody></table></div>}
  </section>;
}

import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, Upload } from "lucide-react";
import { Button } from "@/guny/components/ui/button";
import { Input } from "@/guny/components/ui/input";
import { Label } from "@/guny/components/ui/label";
import { AppHeader } from "@/guny/components/AppHeader";
import { supabase } from "@/integrations/supabase/client";
import { contactsQuery, currentUserId, parseContactsCsv, rowChamps, saveContacts } from "@/guny/lib/contacts";
import { gy } from "@/guny/lib/db";

const META = "Carnet de contacts : création manuelle et import CSV.";
export const Route = createFileRoute("/_authenticated/guny/contacts")({
  head: () => ({ meta: [{ title: "Contacts — Mailcraft" }, { name: "description", content: META }, { property: "og:title", content: "Contacts — Mailcraft" }, { property: "og:description", content: META }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(contactsQuery),
  component: ContactsPage,
});

const emailOk = (v: string) => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(v);

function ContactsPage() {
  const { data: contacts } = useSuspenseQuery(contactsQuery);
  const qc = useQueryClient();
  const file = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState("");
  const [f, setF] = useState({ email: "", prenom: "", nom: "", entreprise: "" });
  const refresh = () => qc.invalidateQueries({ queryKey: ["contacts"] });
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? contacts.filter((c) => [c.email, c.prenom, c.nom, c.entreprise].some((v) => (v ?? "").toLowerCase().includes(q))) : contacts;
  }, [contacts, search]);
  const extraKeys = useMemo(() => [...new Set(contacts.flatMap((c) => Object.keys(rowChamps(c))))].slice(0, 4), [contacts]);

  const add = useMutation({
    mutationFn: async () => { const email = f.email.trim().toLowerCase(); if (!emailOk(email)) throw new Error("Email invalide."); await saveContacts(await currentUserId(), [{ email, prenom: f.prenom.trim(), nom: f.nom.trim(), entreprise: f.entreprise.trim(), champs: {} }]); },
    onSuccess: () => { toast.success("Contact enregistré"); setF({ email: "", prenom: "", nom: "", entreprise: "" }); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const imp = useMutation({
    mutationFn: async (fl: File) => { const r = parseContactsCsv(await fl.text()); await saveContacts(await currentUserId(), r.contacts); return r; },
    onSuccess: (r) => { toast.success(`${r.contacts.length} contacts importés${r.invalid ? ` · ${r.invalid} lignes sans email ignorées` : ""}${r.duplicates ? ` · ${r.duplicates} doublons fusionnés` : ""}`); refresh(); },
    onError: (e) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await gy(supabase).from("guny_contacts").delete().eq("id", id); if (error) throw new Error("Suppression impossible."); },
    onSuccess: () => { refresh(); qc.invalidateQueries({ queryKey: ["contact-lists"] }); },
    onError: (e) => toast.error(e.message),
  });

  return <div className="min-h-screen">
    <AppHeader />
    <main className="mx-auto max-w-6xl space-y-6 px-5 py-8">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-sm text-muted-foreground">Carnet d’adresses</p><h1 className="font-display text-4xl">Contacts</h1></div>
        <div>
          <Button variant="outline" disabled={imp.isPending} onClick={() => file.current?.click()}>{imp.isPending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Importer CSV</Button>
          <input ref={file} type="file" aria-label="Importer des contacts" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={(e) => { const fl = e.target.files?.[0]; if (fl) imp.mutate(fl); e.target.value = ""; }} />
        </div>
      </section>
      <p className="text-sm text-muted-foreground">Colonnes détectées automatiquement : email, nom, prénom, entreprise et toutes les autres colonnes. Seul l’email est obligatoire ; un contact déjà connu est complété sans écraser ses informations.</p>
      <form className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-5 sm:items-end" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        {(["email", "prenom", "nom", "entreprise"] as const).map((k) => <div key={k} className="space-y-1"><Label htmlFor={`c-${k}`}>{{ email: "Email *", prenom: "Prénom", nom: "Nom", entreprise: "Entreprise" }[k]}</Label><Input id={`c-${k}`} type={k === "email" ? "email" : "text"} maxLength={200} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>)}
        <Button type="submit" disabled={!f.email || add.isPending}><Plus className="size-4" /> Ajouter</Button>
      </form>
      <div className="flex items-center justify-between gap-3"><Input aria-label="Rechercher" placeholder="Rechercher…" className="max-w-sm" value={search} onChange={(e) => setSearch(e.target.value)} /><span className="text-sm text-muted-foreground">{filtered.length} / {contacts.length} contacts</span></div>
      {contacts.length === 0 ? <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">Aucun contact. Ajoutez-en un ou importez un fichier CSV.</p> :
        <div className="overflow-x-auto rounded-2xl border bg-card"><table className="w-full text-left text-sm">
          <thead><tr className="text-muted-foreground"><th className="p-3 font-medium">Email</th><th className="p-3 font-medium">Prénom</th><th className="p-3 font-medium">Nom</th><th className="p-3 font-medium">Entreprise</th>{extraKeys.map((k) => <th key={k} className="p-3 font-medium">{k}</th>)}<th /></tr></thead>
          <tbody>{filtered.slice(0, 300).map((c) => { const ch = rowChamps(c); return <tr key={c.id} className="border-t">
            <td className="p-3">{c.email}</td><td className="p-3">{c.prenom || "—"}</td><td className="p-3">{c.nom || "—"}</td><td className="p-3">{c.entreprise || "—"}</td>
            {extraKeys.map((k) => <td key={k} className="max-w-40 truncate p-3">{ch[k] || "—"}</td>)}
            <td className="p-3 text-right"><Button size="icon" variant="ghost" aria-label={`Supprimer ${c.email}`} onClick={() => confirm(`Supprimer ${c.email} ?`) && del.mutate(c.id)}><Trash2 className="size-4" /></Button></td>
          </tr>; })}</tbody>
        </table>{filtered.length > 300 && <p className="p-3 text-xs text-muted-foreground">300 premiers résultats affichés : affinez la recherche.</p>}</div>}
    </main>
  </div>;
}

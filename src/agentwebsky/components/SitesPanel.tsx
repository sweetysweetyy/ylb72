import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Globe, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { aws } from "@/agentwebsky/lib/db";
import { saveSite } from "@/agentwebsky/lib/agent.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type Site = { id: string; name: string; url: string; login_email: string | null; has_password: boolean; auto_created?: boolean };

const empty = { id: undefined as string | undefined, name: "", url: "https://", login_email: "", password: "" };

export function SitesPanel() {
  const [sites, setSites] = useState<Site[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const save = useServerFn(saveSite);

  async function load() {
    const { data } = await aws(supabase).from("aws_sites").select("id,name,url,login_email,password_encrypted,auto_created").order("created_at");
    setSites((data ?? []).map((s) => ({ id: s.id, name: s.name, url: s.url, login_email: s.login_email, has_password: !!s.password_encrypted, auto_created: s.auto_created })));
  }
  useEffect(() => {
    load();
    const ch = supabase
      .channel(`aws-sites-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "aws_sites" }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await save({ data: form });
      toast.success("Site enregistré");
      setOpen(false);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur");
    }
  }

  async function remove(id: string) {
    await aws(supabase).from("aws_sites").delete().eq("id", id);
    load();
  }

  return (
    <div className="rounded-xl border bg-card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Mes sites</h2>
        <Button size="sm" variant="secondary" onClick={() => { setForm(empty); setOpen(true); }}>
          <Plus /> Ajouter
        </Button>
      </div>
      {sites.length === 0 && <p className="text-sm text-muted-foreground">Ajoutez un site (ex : votre restaurant) pour que l'agent puisse y agir.</p>}
      <ul className="space-y-2">
        {sites.map((s) => (
          <li key={s.id} className="flex items-center gap-3 rounded-lg bg-muted px-3 py-2">
            <Globe className="size-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{s.name}{s.auto_created && <span className="ml-2 rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground">créé par l'agent</span>}</div>
              <div className="truncate font-mono text-xs text-muted-foreground">{s.url}</div>
            </div>
            {s.has_password && <KeyRound className="size-4 text-accent" aria-label="Identifiants enregistrés" />}
            <Button size="icon" variant="ghost" aria-label="Modifier" onClick={() => { setForm({ id: s.id, name: s.name, url: s.url, login_email: s.login_email ?? "", password: "" }); setOpen(true); }}>
              <Pencil />
            </Button>
            <Button size="icon" variant="ghost" aria-label="Supprimer" onClick={() => remove(s.id)}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form.id ? "Modifier le site" : "Nouveau site"}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1"><Label>Nom</Label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Le Bistrot" /></div>
            <div className="space-y-1"><Label>Adresse URL</Label><Input required type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} /></div>
            <div className="space-y-1"><Label>Email de connexion (optionnel)</Label><Input type="email" value={form.login_email} onChange={(e) => setForm({ ...form, login_email: e.target.value })} /></div>
            <div className="space-y-1">
              <Label>Mot de passe (optionnel)</Label>
              <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={form.id ? "Laisser vide pour conserver" : ""} />
              <p className="text-xs text-muted-foreground">Chiffré côté serveur. L'IA ne le voit jamais.</p>
            </div>
            <Button type="submit" className="w-full">Enregistrer</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
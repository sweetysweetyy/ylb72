import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/guny/components/ui/button";
import { Input } from "@/guny/components/ui/input";
import { Label } from "@/guny/components/ui/label";
import { AppHeader } from "@/guny/components/AppHeader";
import { supabase } from "@/integrations/supabase/client";
import { profileQuery } from "@/guny/lib/queries";
import { getMailgunStatus } from "@/guny/lib/mailgun.functions";
import { gy } from "@/guny/lib/db";

export const Route = createFileRoute("/_authenticated/guny/settings")({
  head: () => ({ meta: [{ title: "Paramètres — Mailcraft" }, { name: "description", content: "Profil et expéditeur." }, { property: "og:title", content: "Paramètres — Mailcraft" }, { property: "og:description", content: "Profil et expéditeur." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(profileQuery),
  component: SettingsPage,
});

function SettingsPage() {
  const { data: p } = useSuspenseQuery(profileQuery);
  const qc = useQueryClient();
  const status = useServerFn(getMailgunStatus);
  const mg = useQuery({ queryKey: ["mailgun"], queryFn: () => status() });
  const [f, setF] = useState({ display_name: p?.display_name ?? "", sender_name: p?.sender_name ?? "", sender_email: p?.sender_email ?? "" });
  const save = useMutation({
    mutationFn: async () => {
      if (!p) throw new Error("Connectez-vous pour enregistrer votre profil.");
      const { error } = await gy(supabase).from("guny_settings").upsert({ user_id: p.id, ...f, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["profile"] }); toast.success("Enregistré"); },
    onError: () => toast.error("Échec de l'enregistrement"),
  });
  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-2xl space-y-6 px-5 py-8">
        <h1 className="font-display text-4xl">Paramètres</h1>
        <form className="space-y-4 rounded-2xl border bg-card p-6" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <h2 className="font-semibold">Profil & expéditeur par défaut</h2>
          <div className="space-y-1.5"><Label htmlFor="dn">Nom affiché</Label><Input id="dn" maxLength={100} value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="sn">Nom de l'expéditeur</Label><Input id="sn" maxLength={100} value={f.sender_name} onChange={(e) => setF({ ...f, sender_name: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="se">Email de l'expéditeur</Label><Input id="se" type="email" maxLength={254} placeholder={mg.data?.domain ? `contact@${mg.data.domain}` : "contact@votredomaine.com"} value={f.sender_email} onChange={(e) => setF({ ...f, sender_email: e.target.value })} />
            <p className="text-xs text-muted-foreground">Doit appartenir au domaine vérifié dans Mailgun.</p></div>
          <Button type="submit" disabled={save.isPending}>Enregistrer</Button>
        </form>
        <div className="flex items-start gap-3 rounded-2xl border bg-card p-6">
          {mg.data?.configured ? <CheckCircle2 className="size-5 text-primary" /> : <AlertCircle className="size-5 text-muted-foreground" />}
          <div>
            <h2 className="font-semibold">Envoi Mailgun</h2>
            <p className="text-sm text-muted-foreground">{mg.isLoading ? "Vérification…" : mg.data?.configured ? `Connecté au domaine ${mg.data.domain}` : "Pas encore configuré."}</p>
            <Link to="/settings" search={{ tab: "mailgun" }} className="mt-2 inline-block text-sm font-medium text-primary underline">Configurer Mailgun dans les paramètres du Lab</Link>
          </div>
        </div>
      </main>
    </div>
  );
}

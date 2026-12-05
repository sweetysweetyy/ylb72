import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

/** Each user stores their own Google Cloud OAuth client (required before connecting). */
export function GoogleCredentialsForm({ onChange }: { onChange: (ready: boolean) => void }) {
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    void (async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (supabase as any).from("user_google_credentials").select("client_id").maybeSingle();
      if (data?.client_id) { setClientId(data.client_id); setSaved(true); onChange(true); } else onChange(false);
    })();
  }, [onChange]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg("");
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setBusy(false); return; }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).from("user_google_credentials").upsert(
      { user_id: u.user.id, client_id: clientId.trim(), client_secret: secret.trim() },
      { onConflict: "user_id" },
    );
    setBusy(false);
    if (error) { setMsg(error.message); return; }
    setSecret(""); setSaved(true); onChange(true); setMsg("Identifiants enregistrés.");
  }

  const uris = ["/api/public/google/callback", "/api/google/callback"].map((p) => origin + p);

  return (
    <form onSubmit={save} className="flex flex-col gap-2" style={{ marginBottom: 16 }}>
      <h4 className="flex items-center gap-2"><KeyRound size={14} />Vos identifiants Google Cloud</h4>
      <p className="text-xs text-muted-foreground">
        Obligatoire : créez un « ID client OAuth » de type Application Web dans votre console Google Cloud,
        puis ajoutez ces URI de redirection autorisés :
      </p>
      {uris.map((u) => (
        <div key={u} className="flex items-center gap-2 text-xs">
          <code style={{ wordBreak: "break-all" }}>{u}</code>
          <Button type="button" variant="ghost" size="icon" aria-label="Copier" onClick={() => void navigator.clipboard.writeText(u)}><Copy size={12} /></Button>
        </div>
      ))}
      <label className="text-xs">Client ID
        <input required value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="xxxx.apps.googleusercontent.com" />
      </label>
      <label className="text-xs">Client Secret
        <input required type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={saved ? "•••••••• (enregistré — saisir pour remplacer)" : "GOCSPX-..."} />
      </label>
      {msg && <p className="text-xs" role="status">{msg}</p>}
      <div>
        <Button type="submit" variant="secondary" disabled={busy || !clientId.trim() || !secret.trim()}>
          {busy ? <LoaderCircle className="animate-spin" /> : <Check />}Enregistrer mes identifiants
        </Button>
      </div>
    </form>
  );
}

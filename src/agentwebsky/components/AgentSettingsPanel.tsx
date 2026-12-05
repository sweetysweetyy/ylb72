import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Mail, Settings } from "lucide-react";
import { disconnectGmail, getSettings, googleAuthUrl, saveSettings } from "@/agentwebsky/lib/agent.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const PROFILE_FIELDS: [string, string][] = [
  ["CIVILITY", "Civilité"], ["FIRST_NAME", "Prénom"], ["LAST_NAME", "Nom"], ["BIRTH_DATE", "Date de naissance"],
  ["PHONE", "Téléphone"], ["ADDRESS", "Adresse"], ["ADDRESS_2", "Complément"], ["POSTAL_CODE", "Code postal"],
  ["CITY", "Ville"], ["COUNTRY", "Pays"],
];

export function AgentSettingsPanel() {
  const fetchSettings = useServerFn(getSettings);
  const save = useServerFn(saveSettings);
  const authUrl = useServerFn(googleAuthUrl);
  const disconnect = useServerFn(disconnectGmail);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [hasPassword, setHasPassword] = useState(false);
  const [model, setModel] = useState("openai/gpt-6-astra");
  const [gmail, setGmail] = useState<{ connected: boolean; email: string }>({ connected: false, email: "" });
  const [profile, setProfile] = useState<Record<string, string>>({});
  const [customKey, setCustomKey] = useState("");
  const [last4, setLast4] = useState("");
  const [card, setCard] = useState({ number: "", exp_month: "", exp_year: "", cvv: "", holder: "" });

  async function load() {
    const s = await fetchSettings();
    setEmail(s.signup_email);
    setHasPassword(s.has_signup_password);
    setModel(s.model);
    setGmail({ connected: s.gmail_connected, email: s.google_email });
    setProfile(s.profile ?? {});
    setLast4(s.card_last4);
  }

  useEffect(() => {
    load().catch(() => {});
    const q = new URLSearchParams(window.location.search).get("gmail");
    if (q) {
      if (q === "ok") toast.success("Gmail connecté");
      else toast.error("Connexion Gmail échouée");
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  async function submit(e: React.FormEvent, extra: { clear_card?: boolean } = {}) {
    e.preventDefault();
    try {
      const withCard = card.number.trim() ? { card } : {};
      await save({ data: { signup_email: email, signup_password: password, model: model as "openai/gpt-6-astra" | "openai/gpt-6.1-sol" | "openai/gpt-5.4-mini" | "openai/gpt-6-luna", profile, ...withCard, ...extra } });
      setPassword("");
      setCard({ number: "", exp_month: "", exp_year: "", cvv: "", holder: "" });
      toast.success("Paramètres enregistrés");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur");
    }
  }

  const keys = Array.from(new Set([...PROFILE_FIELDS.map((f) => f[0]), ...Object.keys(profile)]));
  const labelOf = (k: string) => PROFILE_FIELDS.find((f) => f[0] === k)?.[1] ?? k;

  async function connect() {
    try {
      const { url } = await authUrl({ data: { origin: window.location.origin } });
      // Google refuses to load inside an iframe: open at top level (new tab in the editor preview).
      if (window.top !== window.self) window.open(url, "_blank");
      else window.location.href = url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur");
    }
  }

  return (
    <div className="rounded-xl border bg-card p-5">
      <h2 className="mb-4 flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-muted-foreground">
        <Settings className="size-4" /> Paramètres de l'agent
      </h2>
      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1">
          <Label>Modèle de l'agent</Label>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="border-input bg-background ring-offset-background focus-visible:ring-ring flex h-9 w-full rounded-md border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
          >
            <option value="openai/gpt-6-astra">GPT-6 Astra (défaut)</option>
            <option value="openai/gpt-6.1-sol">GPT-6.1 Sol (économique)</option>
            <option value="openai/gpt-5.4-mini">GPT-5.4 Mini (très économique)</option>
            <option value="openai/gpt-6-luna">GPT-6 Luna</option>
          </select>
        </div>
        <p className="text-xs text-muted-foreground">Identifiants utilisés quand l'agent doit créer un compte client sur un site.</p>
        <div className="space-y-1"><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="space-y-1">
          <Label>Mot de passe</Label>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={hasPassword ? "Laisser vide pour conserver" : ""} />
        </div>
        <div className="border-t pt-3">
          <p className="mb-2 text-sm font-medium">Identité & coordonnées</p>
          <p className="mb-2 text-xs text-muted-foreground">Utilisées par l'agent pour remplir les formulaires si besoin.</p>
          <div className="grid grid-cols-2 gap-2">
            {keys.map((k) => (
              <div key={k} className="space-y-1">
                <Label className="text-xs">{labelOf(k)}</Label>
                <Input value={profile[k] ?? ""} onChange={(e) => setProfile({ ...profile, [k]: e.target.value })} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <Input placeholder="Autre champ (ex: Entreprise)" value={customKey} onChange={(e) => setCustomKey(e.target.value)} />
            <Button type="button" size="sm" variant="ghost" onClick={() => {
              const k = customKey.trim().toUpperCase().normalize("NFD").replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
              if (k) { setProfile({ ...profile, [k]: profile[k] ?? "" }); setCustomKey(""); }
            }}>Ajouter</Button>
          </div>
        </div>
        <div className="border-t pt-3">
          <p className="mb-2 text-sm font-medium">Moyen de paiement</p>
          {last4 && (
            <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
              <span>Carte enregistrée : •••• {last4}</span>
              <Button type="button" size="sm" variant="ghost" onClick={(e) => { if (confirm("Supprimer la carte ?")) submit(e, { clear_card: true }); }}>Supprimer</Button>
            </div>
          )}
          <div className="space-y-2">
            <Input placeholder={last4 ? "Nouveau numéro de carte" : "Numéro de carte"} inputMode="numeric" autoComplete="off" value={card.number} onChange={(e) => setCard({ ...card, number: e.target.value })} />
            <div className="grid grid-cols-3 gap-2">
              <Input placeholder="MM" inputMode="numeric" maxLength={2} value={card.exp_month} onChange={(e) => setCard({ ...card, exp_month: e.target.value })} />
              <Input placeholder="AA" inputMode="numeric" maxLength={4} value={card.exp_year} onChange={(e) => setCard({ ...card, exp_year: e.target.value })} />
              <Input placeholder="CVV" type="password" inputMode="numeric" maxLength={4} autoComplete="off" value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value })} />
            </div>
            <Input placeholder="Titulaire" value={card.holder} onChange={(e) => setCard({ ...card, holder: e.target.value })} />
            <p className="text-xs text-muted-foreground">Chiffrée et jamais montrée à l'IA. Utilisée seulement si vous demandez un paiement.</p>
          </div>
        </div>
        <Button type="submit" size="sm" variant="secondary" className="w-full">Enregistrer</Button>
      </form>
      <div className="mt-5 border-t pt-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium"><Mail className="size-4 text-primary" /> Gmail</div>
        {gmail.connected ? (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">Connecté{gmail.email ? ` : ${gmail.email}` : ""}. L'agent lit les emails de confirmation.</p>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={load}>Actualiser</Button>
              <Button size="sm" variant="ghost" onClick={() => disconnect().then(load)}>Déconnecter</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">Autorisez la lecture de vos emails pour valider les comptes créés.</p>
            <div className="flex gap-2">
              <Button size="sm" onClick={connect}>Connecter Gmail</Button>
              <Button size="sm" variant="ghost" onClick={load}>Actualiser</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
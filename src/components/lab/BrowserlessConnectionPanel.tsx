import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Globe, LoaderCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  deleteBrowserlessConnection,
  getBrowserlessConnection,
  saveBrowserlessConnection,
} from "@/lib/browserless.functions";

const DEFAULT_ENDPOINT = "https://production-sfo.browserless.io/chromium/bql";

export function BrowserlessConnectionPanel() {
  const load = useServerFn(getBrowserlessConnection);
  const save = useServerFn(saveBrowserlessConnection);
  const remove = useServerFn(deleteBrowserlessConnection);

  const [apiKey, setApiKey] = useState("");
  const [endpoint, setEndpoint] = useState(DEFAULT_ENDPOINT);
  const [connected, setConnected] = useState(false);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [lastTestedAt, setLastTestedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void load()
      .then((d) => {
        setConnected(d.connected);
        setHasApiKey(d.hasApiKey);
        setEndpoint(d.endpoint || DEFAULT_ENDPOINT);
        setLastTestedAt(d.lastTestedAt);
      })
      .catch(() => {});
  }, [load]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const res = await save({ data: { apiKey, endpoint } });
      setConnected(true);
      setHasApiKey(true);
      setEndpoint(res.endpoint);
      setLastTestedAt(new Date().toISOString());
      setApiKey("");
      setMessage("Connexion Browserless vérifiée et enregistrée.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Connexion Browserless impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    setBusy(true);
    setMessage("");
    try {
      await remove();
      setConnected(false);
      setHasApiKey(false);
      setApiKey("");
      setEndpoint(DEFAULT_ENDPOINT);
      setLastTestedAt(null);
      setMessage("Connexion Browserless supprimée.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Suppression impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="odoo-settings">
      <h2><Globe size={18} />Connexion Browserless</h2>
      <p>
        {connected
          ? `Browserless connecté${lastTestedAt ? ` · vérifié le ${new Date(lastTestedAt).toLocaleString("fr-FR")}` : ""}`
          : "Connectez votre propre compte Browserless (obligatoire pour exécuter Agent Web Sky)."}
      </p>

      <form onSubmit={onSubmit}>
        <label>
          Token API Browserless
          <input
            required={!hasApiKey}
            type="password"
            autoComplete="new-password"
            placeholder={hasApiKey ? "Enregistré (laisser vide pour conserver)" : "Votre token Browserless"}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </label>

        <label>
          Endpoint BrowserQL (facultatif)
          <input
            required
            type="url"
            autoComplete="off"
            placeholder={DEFAULT_ENDPOINT}
            value={endpoint}
            onChange={(e) => setEndpoint(e.target.value)}
          />
        </label>

        <p>Récupérez votre token dans votre tableau de bord Browserless (account.browserless.io).</p>
        {message && <p role="status">{message}</p>}

        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} type="submit">
            {busy && <LoaderCircle className="animate-spin" />}
            {busy ? "Vérification…" : connected ? "Tester et mettre à jour" : "Tester et connecter"}
          </Button>
          {connected && (
            <Button disabled={busy} type="button" variant="outline" onClick={onDelete}>
              <Trash2 size={14} />Supprimer
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
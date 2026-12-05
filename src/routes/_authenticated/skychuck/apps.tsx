import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listApps, createApp, updateApp, deleteApp, testConnection } from "@/skychuck/lib/apps.functions";
import { toast } from "sonner";
import { Plus, Trash2, Pencil, Power, PowerOff, Plug, TestTube2, Loader2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/skychuck/apps")({
  head: () => importedRouteHead(({ meta: [{ title: "Applications — CANDY" }, { name: "description", content: "Connectez vos applications via clé API." }] }), "skychuck · apps"),
  component: AppsPage,
});

interface AppRow {
  id: string; app_name: string; base_url: string; description: string | null;
  auth_scheme: string; openapi_url: string | null; status: string;
  last_connection_at: string | null;
}

function AppsPage() {
  const qc = useQueryClient();
  const listFn = useServerFn(listApps);
  const createFn = useServerFn(createApp);
  const updateFn = useServerFn(updateApp);
  const deleteFn = useServerFn(deleteApp);

  const q = useQuery({ queryKey: ["apps"], queryFn: () => listFn() });
  const [editing, setEditing] = useState<AppRow | null>(null);
  const [creating, setCreating] = useState(false);

  const toggle = async (row: AppRow) => {
    await updateFn({ data: { id: row.id, status: row.status === "active" ? "inactive" : "active" } });
    await qc.invalidateQueries({ queryKey: ["apps"] });
  };
  const remove = async (row: AppRow) => {
    if (!confirm(`Supprimer ${row.app_name} ?`)) return;
    await deleteFn({ data: { id: row.id } });
    await qc.invalidateQueries({ queryKey: ["apps"] });
    toast.success("Supprimé");
  };

  return (
    <div className="mx-auto max-w-6xl px-8 py-10">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold">Applications connectées</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Connectez n'importe quelle API REST — CANDY pourra alors agir dedans.
          </p>
        </div>
        <button onClick={() => setCreating(true)} className="btn-holo rounded-full px-5 py-2.5 text-sm inline-flex items-center gap-2">
          <Plus className="h-4 w-4" /> Ajouter une app
        </button>
      </header>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {q.data?.map((row) => (
          <div key={row.id} className="bento-card bento-card-hover p-6">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ background: "var(--gradient-holo-soft)" }}>
                    <Plug className="h-4 w-4 text-[color:var(--holo-3)]" />
                  </div>
                  <h3 className="font-display text-lg font-semibold">{row.app_name}</h3>
                </div>
                <p className="mt-2 text-xs text-muted-foreground break-all">{row.base_url}</p>
                {row.description && <p className="mt-2 text-sm text-muted-foreground">{row.description}</p>}
              </div>
              <span className={`rounded-full px-2 py-0.5 text-[10px] ${row.status === "active" ? "badge-live" : "bg-white/5 text-muted-foreground"}`}>
                {row.status === "active" ? "Active" : "Inactive"}
              </span>
            </div>

            <div className="mt-5 flex items-center gap-2">
              <button onClick={() => setEditing(row as AppRow)} className="glass rounded-lg px-3 py-1.5 text-xs inline-flex items-center gap-1"><Pencil className="h-3 w-3"/> Modifier</button>
              <button onClick={() => toggle(row as AppRow)} className="glass rounded-lg px-3 py-1.5 text-xs inline-flex items-center gap-1">
                {row.status === "active" ? <><PowerOff className="h-3 w-3"/> Désactiver</> : <><Power className="h-3 w-3"/> Activer</>}
              </button>
              <button onClick={() => remove(row as AppRow)} className="ml-auto rounded-lg px-3 py-1.5 text-xs text-destructive hover:bg-destructive/10 inline-flex items-center gap-1"><Trash2 className="h-3 w-3"/> Suppr.</button>
            </div>
          </div>
        ))}
      </div>

      {q.data?.length === 0 && (
        <div className="bento-card mt-8 p-12 text-center">
          <Plug className="mx-auto h-10 w-10 text-muted-foreground" />
          <h3 className="mt-4 font-display text-xl">Aucune application connectée</h3>
          <p className="mt-2 text-sm text-muted-foreground">Ajoutez votre première application pour permettre à CANDY d'agir.</p>
        </div>
      )}

      {(creating || editing) && (
        <AppForm
          initial={editing}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSaved={async () => {
            await qc.invalidateQueries({ queryKey: ["apps"] });
            setCreating(false); setEditing(null);
          }}
          createFn={async (d) => { await createFn({ data: d }); }}
          updateFn={async (id, d) => { await updateFn({ data: { id, ...d } }); }}
        />
      )}
    </div>
  );
}

function AppForm({ initial, onClose, onSaved, createFn, updateFn }: {
  initial: AppRow | null;
  onClose: () => void;
  onSaved: () => void;
  createFn: (d: { app_name: string; base_url: string; api_key: string; description?: string | null; auth_scheme: "bearer" | "apikey" | "basic" | "none"; openapi_url?: string | null }) => Promise<void>;
  updateFn: (id: string, d: { app_name?: string; base_url?: string; api_key?: string; description?: string | null; auth_scheme?: "bearer" | "apikey" | "basic" | "none"; openapi_url?: string | null }) => Promise<void>;
}) {
  const testFn = useServerFn(testConnection);
  const [name, setName] = useState(initial?.app_name ?? "");
  const [url, setUrl] = useState(initial?.base_url ?? "");
  const [key, setKey] = useState("");
  const [desc, setDesc] = useState(initial?.description ?? "");
  const [scheme, setScheme] = useState<"bearer" | "apikey" | "basic" | "none">((initial?.auth_scheme as "bearer" | "apikey" | "basic" | "none") ?? "bearer");
  const [openapi, setOpenapi] = useState(initial?.openapi_url ?? "");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const doTest = async () => {
    if (!url || !key) { toast.error("URL de base et clé API requis pour tester"); return; }
    setTesting(true);
    try {
      const res = await testFn({ data: { base_url: url, api_key: key, auth_scheme: scheme, endpoint: "/" } });
      if (res.status >= 200 && res.status < 500) toast.success(`Réponse ${res.status} en ${res.durationMs}ms`);
      else toast.error(res.error ?? `Erreur ${res.status}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur");
    } finally { setTesting(false); }
  };

  const save = async () => {
    if (!name || !url) { toast.error("Nom et URL requis"); return; }
    if (!initial && !key) { toast.error("Clé API requise"); return; }
    setSaving(true);
    try {
      if (initial) {
        await updateFn(initial.id, {
          app_name: name, base_url: url, description: desc || null, auth_scheme: scheme,
          openapi_url: openapi || null, ...(key ? { api_key: key } : {}),
        });
        toast.success("Mis à jour");
      } else {
        await createFn({ app_name: name, base_url: url, api_key: key, description: desc || null, auth_scheme: scheme, openapi_url: openapi || null });
        toast.success("Application connectée");
      }
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur");
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur px-4">
      <div className="bento-card holo-border w-full max-w-lg p-6">
        <h3 className="font-display text-xl font-semibold">{initial ? "Modifier" : "Nouvelle application"}</h3>
        <div className="mt-4 space-y-3">
          <Field label="Nom"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls}/></Field>
          <Field label="URL de base"><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://api.example.com" className={inputCls}/></Field>
          <Field label={initial ? "Nouvelle clé API (laisser vide pour conserver)" : "Clé API"}>
            <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-…" className={inputCls}/>
          </Field>
          <Field label="Schéma d'authentification">
            <select value={scheme} onChange={(e) => setScheme(e.target.value as "bearer" | "apikey" | "basic" | "none")} className={inputCls}>
              <option value="bearer">Bearer token (Authorization)</option>
              <option value="apikey">x-api-key</option>
              <option value="basic">Basic auth</option>
              <option value="none">Aucun</option>
            </select>
          </Field>
          <Field label="Description (optionnel)"><input value={desc ?? ""} onChange={(e) => setDesc(e.target.value)} className={inputCls}/></Field>
          <Field label="URL OpenAPI/Swagger (optionnel)"><input value={openapi ?? ""} onChange={(e) => setOpenapi(e.target.value)} placeholder="https://api.example.com/openapi.json" className={inputCls}/></Field>
        </div>
        <div className="mt-6 flex items-center gap-2">
          <button onClick={doTest} disabled={testing} className="glass rounded-lg px-4 py-2 text-sm inline-flex items-center gap-2">
            {testing ? <Loader2 className="h-4 w-4 animate-spin"/> : <TestTube2 className="h-4 w-4"/>} Tester
          </button>
          <div className="ml-auto flex gap-2">
            <button onClick={onClose} className="glass rounded-lg px-4 py-2 text-sm">Annuler</button>
            <button onClick={save} disabled={saving} className="btn-holo rounded-lg px-4 py-2 text-sm">
              {saving ? "…" : "Enregistrer"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const inputCls = "w-full rounded-lg bg-white/[0.03] border border-white/10 px-3 py-2 text-sm outline-none focus:border-[color:var(--holo-3)]/40";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

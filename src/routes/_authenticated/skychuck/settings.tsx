import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getSettings, updateSettings } from "@/skychuck/lib/settings.functions";
import { toast } from "sonner";

const MODELS = [
  { id: "google/gemini-3.6-flash", label: "Gemini 3.6 Flash (rapide, agentique)" },
  { id: "google/gemini-3.5-flash", label: "Gemini 3.5 Flash" },
  { id: "google/gemini-2.5-pro", label: "Gemini 2.5 Pro" },
  { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash" },
  { id: "google/gemini-2.5-flash-lite", label: "Gemini 2.5 Flash Lite" },
  { id: "openai/gpt-5", label: "GPT-5" },
  { id: "openai/gpt-5-mini", label: "GPT-5 Mini" },
  { id: "openai/gpt-5-nano", label: "GPT-5 Nano" },
  { id: "openai/gpt-5.4", label: "GPT-5.4" },
  { id: "openai/gpt-5.5", label: "GPT-5.5" },
];

export const Route = createFileRoute("/_authenticated/skychuck/settings")({
  head: () => importedRouteHead(({ meta: [{ title: "Paramètres — CANDY" }, { name: "description", content: "Réglages CANDY et modèle IA." }] }), "skychuck · settings"),
  component: SettingsPage,
});

function SettingsPage() {
  const getFn = useServerFn(getSettings);
  const updateFn = useServerFn(updateSettings);
  const q = useQuery({ queryKey: ["settings"], queryFn: () => getFn() });
  const [model, setModel] = useState("google/gemini-3.6-flash");
  const [prompt, setPrompt] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (q.data) {
      setModel(q.data.ai_model);
      setPrompt(q.data.system_prompt ?? "");
    }
  }, [q.data]);

  const save = async () => {
    setSaving(true);
    try {
      await updateFn({ data: { ai_model: model, system_prompt: prompt || null } });
      toast.success("Paramètres enregistrés");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur");
    } finally { setSaving(false); }
  };

  return (
    <div className="mx-auto max-w-3xl px-8 py-10">
      <h1 className="font-display text-3xl font-semibold">Paramètres</h1>
      <p className="mt-1 text-sm text-muted-foreground">Modèle IA et instructions système de CANDY.</p>

      <div className="mt-8 bento-card p-6 space-y-5">
        <div>
          <label className="mb-1 block text-xs text-muted-foreground">Modèle Lovable AI</label>
          <select value={model} onChange={(e) => setModel(e.target.value)} className="w-full rounded-lg bg-white/[0.03] border border-white/10 px-3 py-2 text-sm">
            {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs text-muted-foreground">Instructions système (optionnel)</label>
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={6}
            placeholder="Ex: Réponds toujours en français, sois concis, propose des actions concrètes."
            className="w-full rounded-lg bg-white/[0.03] border border-white/10 px-3 py-2 text-sm resize-none"/>
        </div>
        <button onClick={save} disabled={saving} className="btn-holo rounded-lg px-5 py-2 text-sm">
          {saving ? "…" : "Enregistrer"}
        </button>
      </div>
    </div>
  );
}

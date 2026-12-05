import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bot, History, Loader2, Play, Sparkles, Trash2 } from "lucide-react";
import { RoutineCopilot } from "./RoutineCopilot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { Agent, Team } from "@/smartteams/lib/board-data";
import { defaultProfessionalConfig, type ActionOption, type RoutineInput, type RoutineRun as Run } from "@/smartteams/lib/autonomy";
import { advanceRoutineRun, deleteRoutine, fetchAutonomyCatalog, fetchRoutineRuns, fetchTeamRoutines, generateRoutineDraft, runRoutineNow, saveRoutine, toggleRoutine } from "@/smartteams/lib/autonomy.functions";

const field = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const LEVELS = { report_only: "Rapport seul", assisted: "Assisté (brouillons)", full_autonomous: "100 % autonome" } as const;
const FREQ = { minutes: "Toutes les X minutes", hourly: "Toutes les heures", daily: "Quotidien", weekdays: "Jours ouvrés", weekly: "Hebdomadaire" } as const;
const MINUTE_PRESETS = [5, 10, 15, 30, 60] as const;
const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

type Routines = Awaited<ReturnType<typeof fetchTeamRoutines>>;

const empty = (team: Team, agents: Agent[]): RoutineInput => ({
  team_id: team.id, agent_id: agents[0]?.id ?? null, title: "", instructions: "", frequency: "daily", time_utc: "08:00",
  days_of_week: [1, 2, 3, 4, 5], autonomy_level: "full_autonomous", enabled: false, configuration: defaultProfessionalConfig(),
});

export function TeamAutonomyPanel({ team, agents }: { team: Team; agents: Agent[] }) {
  const [prompt, setPrompt] = useState("");
  const [form, setForm] = useState<RoutineInput | null>(null);
  const [routines, setRoutines] = useState<Routines>([]);
  const [catalog, setCatalog] = useState<ActionOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<{ id: string; runs: (Pick<Run, "id" | "started_at" | "status" | "duration_ms" | "error_message" | "summary"> & { actions_taken: { name: string; status: string }[] })[] } | null>(null);
  const [clarifications, setClarifications] = useState<string[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const [copilot, setCopilot] = useState<string | null>(null);
  const runNow = useServerFn(runRoutineNow);
  const advanceRun = useServerFn(advanceRoutineRun);
  const list = useServerFn(fetchTeamRoutines), cat = useServerFn(fetchAutonomyCatalog), gen = useServerFn(generateRoutineDraft);
  const save = useServerFn(saveRoutine), toggle = useServerFn(toggleRoutine), del = useServerFn(deleteRoutine), runs = useServerFn(fetchRoutineRuns);

  const reload = () => list({ data: { teamId: team.id } }).then(setRoutines).catch((e) => toast.error(e instanceof Error ? e.message : "Chargement impossible"));
  const refreshLogs = async (id: string) => { const data = await runs({ data: { id } }); setLogs({ id, runs: data }); return data; };

  async function execute(id: string) {
    setRunning(id);
    try {
      const { runId } = await runNow({ data: { id } });
      toast.info("Routine lancée, exécution en cours…");
      await Promise.all([refreshLogs(id), reload()]);
      let last: { status: string; error?: string | null } = { status: "queued" };
      for (let i = 0; i < 12 && last.status === "queued"; i += 1) {
        last = await advanceRun({ data: { runId } });
        await Promise.all([refreshLogs(id), reload()]);
      }
      if (last.status === "error") toast.error(`Échec : ${last.error ?? "erreur inconnue"}`);
      else if (last.status === "success" || last.status === "done") toast.success("Exécution terminée");
      else if (last.status === "skipped") toast.info("Exécution prise en charge en arrière-plan.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Exécution impossible"); } finally { setRunning(null); }
  }

  useEffect(() => { void reload(); void cat().then(setCatalog).catch(() => {}); }, [team.id]);
  const hasActiveRun = routines.some((r) => r.last_status === "queued" || r.last_status === "running")
    || !!logs?.runs.some((x) => x.status === "queued" || x.status === "running");
  useEffect(() => {
    if (!hasActiveRun || running) return;
    const timer = window.setInterval(() => {
      void reload();
      if (logs?.id) void refreshLogs(logs.id).catch(() => {});
    }, 5000);
    return () => window.clearInterval(timer);
  }, [hasActiveRun, running, logs?.id, team.id]);
  const apps = useMemo(() => [...new Set(catalog.map((a) => a.app))], [catalog]);

  async function generate() {
    setBusy(true);
    try {
      const d = await gen({ data: { teamId: team.id, prompt } });
      const base = empty(team, agents);
      setClarifications(d.clarifications);
      setForm({ ...base, title: d.title, instructions: d.instructions, agent_id: d.agent_id ?? base.agent_id, frequency: d.frequency,
        time_utc: /^\d\d:\d\d$/.test(d.time) ? d.time : "08:00", days_of_week: d.days_of_week.length ? d.days_of_week : base.days_of_week,
        configuration: { ...base.configuration, interval_minutes: d.interval_minutes ?? base.configuration.interval_minutes, timezone: d.timezone || base.configuration.timezone, success_criteria: d.success_criteria, output_format: d.output_format || base.configuration.output_format, allowed_actions: d.suggested_actions, pipeline_steps: d.steps.map((s) => ({ ...s, on_empty: s.on_empty ?? "continue" })) } });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Génération impossible"); } finally { setBusy(false); }
  }

  async function submit() {
    if (!form) return;
    const mins = form.configuration.interval_minutes;
    if (form.frequency === "minutes" && (!Number.isInteger(mins) || mins < 1 || mins > 1440)) {
      toast.error("Indiquez un intervalle entier entre 1 et 1440 minutes.");
      return;
    }
    setBusy(true);
    try { await save({ data: form }); toast.success("Routine enregistrée"); setForm(null); setPrompt(""); await reload(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Enregistrement impossible"); } finally { setBusy(false); }
  }

  const set = <K extends keyof RoutineInput>(k: K, v: RoutineInput[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setCfg = <K extends keyof RoutineInput["configuration"]>(k: K, v: RoutineInput["configuration"][K]) => setForm((f) => (f ? { ...f, configuration: { ...f.configuration, [k]: v } } : f));

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <Label>Création en langage naturel</Label>
        <Textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Décrivez ce que votre équipe doit accomplir de façon autonome… Ex. Chaque lundi à 8h, analyse les factures impayées et crée une note de relance dans SkyTask." />
        <div className="flex gap-2">
          <Button onClick={generate} disabled={busy || prompt.trim().length < 5}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Générer la routine IA</Button>
          {!form && <Button variant="secondary" onClick={() => setForm(empty(team, agents))}>Créer manuellement</Button>}
        </div>
      </section>

      {form && (
        <section className="space-y-3 rounded-lg border border-border p-3">
          {clarifications.length > 0 && <ul className="list-disc pl-4 text-xs text-muted-foreground">{clarifications.map((c) => <li key={c}>{c}</li>)}</ul>}
          <div className="space-y-1"><Label>Titre</Label><Input value={form.title} onChange={(e) => set("title", e.target.value)} /></div>
          <div className="space-y-1"><Label>Consigne</Label><Textarea rows={5} value={form.instructions} onChange={(e) => set("instructions", e.target.value)} /></div>
          <PipelineSteps steps={form.configuration.pipeline_steps} agents={agents} onChange={(v) => setCfg("pipeline_steps", v)} />
          <div className="space-y-1"><Label>{form.configuration.pipeline_steps.length ? "Agent principal" : "Agent responsable"}</Label>
            <select className={field} value={form.agent_id ?? ""} onChange={(e) => set("agent_id", e.target.value || null)}>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1"><Label>Fréquence</Label>
              <select className={field} value={form.frequency} onChange={(e) => set("frequency", e.target.value as RoutineInput["frequency"])}>
                {Object.entries(FREQ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            {form.frequency === "minutes" ? (
              <div className="space-y-1">
                <Label>Intervalle (minutes)</Label>
                <Input
                  type="number"
                  min={1}
                  max={1440}
                  value={form.configuration.interval_minutes}
                  onChange={(e) => setCfg("interval_minutes", Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                />
              </div>
            ) : (
              <div className="space-y-1"><Label>Heure locale</Label><Input type="time" value={form.time_utc} onChange={(e) => set("time_utc", e.target.value)} /></div>
            )}
          </div>
          {form.frequency === "minutes" && (
            <div className="flex flex-wrap gap-1">
              {MINUTE_PRESETS.map((m) => (
                <Button key={m} type="button" size="sm" variant={form.configuration.interval_minutes === m ? "default" : "outline"} onClick={() => setCfg("interval_minutes", m)}>
                  {m} min
                </Button>
              ))}
            </div>
          )}
          {form.frequency === "weekly" && (
            <div className="flex flex-wrap gap-1">{DAYS.map((d, i) => { const n = i + 1, on = form.days_of_week.includes(n); return (
              <Button key={d} size="sm" variant={on ? "default" : "outline"} onClick={() => set("days_of_week", on ? form.days_of_week.filter((x) => x !== n) : [...form.days_of_week, n].sort())}>{d}</Button>); })}</div>
          )}
          <div className="space-y-1"><Label>Fuseau horaire</Label><Input value={form.configuration.timezone} onChange={(e) => setCfg("timezone", e.target.value)} /></div>
          <div className="space-y-1"><Label>Niveau d'autonomie</Label>
            <select className={field} value={form.autonomy_level} onChange={(e) => set("autonomy_level", e.target.value as RoutineInput["autonomy_level"])}>
              {Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="space-y-1"><Label>Actions autorisées</Label>
            <div className="scroll-slim max-h-48 space-y-2 overflow-y-auto rounded-md border border-border p-2">
              {apps.map((app) => (
                <div key={app}><p className="text-xs font-semibold uppercase text-muted-foreground">{app}</p>
                  {catalog.filter((a) => a.app === app).map((a) => (
                    <label key={a.name} className="flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={form.configuration.allowed_actions.includes(a.name)} onChange={(e) => setCfg("allowed_actions", e.target.checked ? [...form.configuration.allowed_actions, a.name] : form.configuration.allowed_actions.filter((n) => n !== a.name))} />
                      <span className="truncate">{a.action}</span><span className="ml-auto text-muted-foreground">{a.kind}</span>
                    </label>
                  ))}
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">L'agent doit aussi avoir ces actions dans ses habilitations.</p>
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={form.configuration.odoo_enabled} onCheckedChange={(v) => setCfg("odoo_enabled", v)} />
            <span className="text-sm">Accès Odoo</span>
          </div>
          {form.configuration.odoo_enabled && (
            <div className="space-y-1">
              <Label>Modèles Odoo (séparés par des virgules)</Label>
              <Input
                value={form.configuration.odoo_models.join(", ")}
                placeholder="ex. sale.order, crm.lead, account.move"
                onChange={(e) => setCfg("odoo_models", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))}
              />
            </div>
          )}
          <div className="space-y-1"><Label>Critères d'exigence</Label><Textarea rows={2} value={form.configuration.success_criteria} onChange={(e) => setCfg("success_criteria", e.target.value)} /></div>
          <div className="space-y-1"><Label>Format de sortie</Label><Input value={form.configuration.output_format} onChange={(e) => setCfg("output_format", e.target.value)} /></div>
          <div className="flex items-center gap-2"><Switch checked={form.enabled} onCheckedChange={(v) => set("enabled", v)} /><span className="text-sm">Activer dès l'enregistrement</span></div>
          <div className="flex gap-2"><Button onClick={submit} disabled={busy}>Enregistrer</Button><Button variant="ghost" onClick={() => setForm(null)}>Annuler</Button></div>
        </section>
      )}

      <section className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Routines de l'équipe</p>
        {routines.length === 0 && <p className="text-sm text-muted-foreground">Aucune routine pour l'instant.</p>}
        {routines.map((r) => (
          <div key={r.id} className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate text-sm font-medium">{r.title}</p>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">{r.pause_reason ? "En pause" : r.last_status === "running" ? "En cours" : r.last_status === "queued" ? "En file" : r.last_status === "success" ? "Dernier succès" : r.last_status === "error" ? "Échec" : "Jamais exécutée"}</span>
              <Switch checked={r.enabled} onCheckedChange={async (v) => { try { await toggle({ data: { id: r.id, enabled: v } }); await reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Impossible"); } }} />
            </div>
            <p className="text-xs text-muted-foreground">Prochaine exécution : {new Date(r.next_run_at).toLocaleString("fr-FR", { timeZone: r.configuration.timezone })} ({r.configuration.timezone}){r.pause_reason ? ` · ${r.pause_reason}` : ""}</p>
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant="ghost" onClick={async () => setLogs(logs?.id === r.id ? null : { id: r.id, runs: await runs({ data: { id: r.id } }) })}><History className="size-3.5" /> Journal</Button>
              <Button size="sm" variant="ghost" disabled={running === r.id} onClick={() => execute(r.id)}>{running === r.id ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} Exécuter maintenant</Button>
              <Button size="sm" variant="ghost" onClick={() => setCopilot(copilot === r.id ? null : r.id)}><Bot className="size-3.5" /> Copilote</Button>
              <Button size="sm" variant="ghost" aria-label="Supprimer la routine" onClick={async () => { try { await del({ data: { id: r.id } }); toast.success("Routine supprimée"); await reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Suppression impossible"); } }}><Trash2 className="size-3.5" /></Button>
            </div>
            {copilot === r.id && <RoutineCopilot routineId={r.id} onImproved={() => void reload()} />}
            {logs && logs.id === r.id && (
              <div className="space-y-2">
                {logs.runs.length === 0 && <p className="text-xs text-muted-foreground">Aucune exécution.</p>}
                {logs.runs.map((x) => (
                  <details key={x.id} className="rounded-md bg-secondary/50 p-2 text-xs">
                    <summary>{new Date(x.started_at).toLocaleString("fr-FR")} · {x.status} · {Math.round((x.duration_ms ?? 0) / 1000)} s · {(x.actions_taken ?? []).length} action(s)</summary>
                    {(x.actions_taken ?? []).map((a, i) => <p key={i}>• {a.name} — {a.status}</p>)}
                    {x.error_message && <p className="text-destructive">{x.error_message}</p>}
                    {x.summary && <pre className="mt-1 whitespace-pre-wrap">{x.summary}</pre>}
                  </details>
                ))}
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}

type Step = RoutineInput["configuration"]["pipeline_steps"][number];
function PipelineSteps({ steps, agents, onChange }: { steps: Step[]; agents: Agent[]; onChange: (s: Step[]) => void }) {
  const upd = (i: number, p: Partial<Step>) => onChange(steps.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const move = (i: number, d: number) => { const n = [...steps]; const [x] = n.splice(i, 1); if (x) n.splice(i + d, 0, x); onChange(n); };
  return (
    <div className="space-y-2">
      <Label>Chaîne d'agents {steps.length ? `(${steps.length} étapes, exécutées dans l'ordre)` : "(optionnelle)"}</Label>
      {steps.map((s, i) => (
        <details key={i} className="rounded-md border border-border p-2" open={i === 0}>
          <summary className="cursor-pointer text-sm font-medium">Étape {i + 1} — {s.title || "Sans titre"} · {agents.find((a) => a.id === s.agent_id)?.name ?? "agent ?"}</summary>
          <div className="mt-2 space-y-2">
            <Input value={s.title} onChange={(e) => upd(i, { title: e.target.value })} placeholder="Titre de l'étape" />
            <select className={field} value={s.agent_id} onChange={(e) => upd(i, { agent_id: e.target.value })}>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <Textarea rows={4} value={s.instructions} onChange={(e) => upd(i, { instructions: e.target.value })} placeholder="Ce que fait cet agent. Il reçoit automatiquement les livrables réels des étapes précédentes." />
            <select className={field} value={s.on_empty ?? "continue"} onChange={(e) => upd(i, { on_empty: e.target.value as Step["on_empty"] })}>
              <option value="continue">Si rien à traiter : continuer vers l'étape suivante</option>
              <option value="finish">Si rien à traiter : arrêter proprement la routine</option>
            </select>
            <div className="flex gap-1">
              <Button size="sm" variant="outline" disabled={i === 0} onClick={() => move(i, -1)}>Monter</Button>
              <Button size="sm" variant="outline" disabled={i === steps.length - 1} onClick={() => move(i, 1)}>Descendre</Button>
              <Button size="sm" variant="ghost" onClick={() => onChange(steps.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button>
            </div>
          </div>
        </details>
      ))}
      {agents[0] && <Button size="sm" variant="secondary" onClick={() => onChange([...steps, { agent_id: agents[0]!.id, title: `Étape ${steps.length + 1}`, instructions: "", on_empty: "continue" }])}>Ajouter une étape</Button>}
    </div>
  );
}

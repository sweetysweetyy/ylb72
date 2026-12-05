import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Headset, Loader2, PenLine, Receipt, Rocket, Target } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ST_TEMPLATES, type SmartTeamsTemplate } from "@/smartteams/lib/st-templates";
import { fetchSmartTeamsTemplateOptions, installSmartTeamsTemplate } from "@/smartteams/lib/st-templates.functions";

type Options = Omit<Awaited<ReturnType<typeof fetchSmartTeamsTemplateOptions>>, "error"> & { error: string | null };
type Frequency = "weekdays" | "daily" | "minutes";

const FILTERS = [
  { key: "all", label: "Tous" },
  { key: "vente", label: "Vente" },
  { key: "marketing", label: "Marketing" },
  { key: "finance", label: "Finance" },
  { key: "support", label: "Support" },
] as const;
const ICONS = { target: Target, pen: PenLine, receipt: Receipt, headset: Headset };
const FREQ_LABEL: Record<Frequency, string> = { weekdays: "Jours ouvrés", daily: "Quotidien", minutes: "Toutes les X minutes" };
const APP_LABEL: Record<string, string> = {
  kooky: "KOOKY", crm: "Nova CRM", sendy: "Sendy", skytalky: "SkyTalky", coussel: "Coussel", skydoc: "SkyDoc",
  noject: "Noject", skyvente: "SkyVente", skytask: "SkyTask", pulsesupport: "PulseSupport",
};

function scheduleText(t: SmartTeamsTemplate) {
  const s = t.schedule;
  return s.frequency === "minutes" ? `Toutes les ${s.interval_minutes} min` : `${FREQ_LABEL[s.frequency]} à ${s.time}`;
}

export function SmartTeamsTemplateDialog({ open, onOpenChange, onInstalled }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInstalled: (department: string, teamId: string) => void;
}) {
  const [filter, setFilter] = useState<string>("all");
  const [selected, setSelected] = useState<SmartTeamsTemplate | null>(null);
  const list = useMemo(() => ST_TEMPLATES.filter((t) => filter === "all" || t.department === filter), [filter]);

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setSelected(null); }}>
      <DialogContent className="st-theme max-h-[90vh] max-w-4xl overflow-y-auto">
        {selected ? (
          <ConfigureView
            template={selected}
            onBack={() => setSelected(null)}
            onDone={(dept, teamId) => { onInstalled(dept, teamId); setSelected(null); onOpenChange(false); }}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="st-holo-text">Bibliothèque de Modèles</DialogTitle>
              <DialogDescription>Des équipes d'agents prêtes à l'emploi, à configurer en quelques secondes.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} onClick={() => setFilter(f.key)}>
                  {f.label}
                </Button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {list.map((t) => {
                const Icon = ICONS[t.icon];
                return (
                  <div key={t.id} className="st-holo-card flex flex-col gap-3 p-4">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Icon className="size-5 shrink-0 text-primary" />
                        <h3 className="min-w-0 font-semibold leading-tight">{t.title}</h3>
                      </div>
                      <span className="shrink-0 rounded-full border border-primary/30 px-2 py-0.5 text-[10px] uppercase tracking-wide">
                        {FILTERS.find((f) => f.key === t.department)?.label}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">{t.description}</p>
                    <div className="flex flex-wrap gap-1">
                      {t.apps.map((a) => (
                        <span key={a} className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium">{APP_LABEL[a] ?? a}</span>
                      ))}
                    </div>
                    <ul className="space-y-1 text-xs">
                      {t.agents.map((a) => (
                        <li key={a.name} className="flex items-center gap-2">
                          <span className={cn("size-2.5 shrink-0 rounded-full", `bg-note-${a.color}`)} />
                          <span className="font-medium">{a.name}</span>
                          <span className="min-w-0 truncate text-muted-foreground">· {a.role}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-muted-foreground">Fréquence recommandée : {scheduleText(t)}</p>
                    <Button className="mt-auto w-full" onClick={() => setSelected(t)}>Configurer & Déployer</Button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ConfigureView({ template, onBack, onDone }: {
  template: SmartTeamsTemplate;
  onBack: () => void;
  onDone: (department: string, teamId: string) => void;
}) {
  const loadOptions = useServerFn(fetchSmartTeamsTemplateOptions);
  const install = useServerFn(installSmartTeamsTemplate);
  const timezone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const [options, setOptions] = useState<Options | null>(null);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(template.fields.map((f) => [f.key, f.value])));
  const [frequency, setFrequency] = useState<Frequency>(template.schedule.frequency);
  const [time, setTime] = useState(template.schedule.time);
  const [interval, setInterval] = useState(template.schedule.interval_minutes);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    loadOptions().then((o) => { if (alive) setOptions(o); }).catch(() => {
      if (alive) setOptions({ channels: [], projects: [], error: "Impossible de charger vos options.", channelError: null, projectError: null });
    });
    return () => { alive = false; };
  }, [loadOptions]);

  const set = (k: string, v: string) => setValues((p) => ({ ...p, [k]: v }));

  async function submit() {
    setBusy(true);
    try {
      const res = await install({ data: { templateId: template.id, installationId: crypto.randomUUID(), values, frequency, time, timezone, intervalMinutes: interval } });
      toast.success(res.reused ? "Équipe déjà installée : elle a été réutilisée." : `Équipe « ${template.team.name} » déployée.`);
      onDone(res.department, res.teamId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Déploiement impossible");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <Button variant="ghost" size="sm" className="w-fit gap-1 px-2" onClick={onBack}>
          <ArrowLeft className="size-4" /> Modèles
        </Button>
        <DialogTitle className="st-holo-text">{template.title}</DialogTitle>
        <DialogDescription>{template.description}</DialogDescription>
      </DialogHeader>

      {options?.error && <p className="text-sm text-destructive">{options.error}</p>}

      <section className="st-holo-card space-y-3 p-4">
        <h4 className="text-sm font-semibold">Planification</h4>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Fréquence</Label>
            <Select value={frequency} onValueChange={(v) => setFrequency(v as Frequency)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(FREQ_LABEL) as Frequency[]).map((f) => <SelectItem key={f} value={f}>{FREQ_LABEL[f]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {frequency === "minutes" ? (
            <div className="space-y-1.5">
              <Label htmlFor="tpl-interval">Intervalle (minutes)</Label>
              <Input id="tpl-interval" type="number" min={1} max={1440} value={interval} onChange={(e) => setInterval(Math.max(1, Math.min(1440, Number(e.target.value) || 1)))} />
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="tpl-time">Heure</Label>
              <Input id="tpl-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Fuseau horaire détecté : {timezone}</p>
      </section>

      <section className="st-holo-card space-y-3 p-4">
        <h4 className="text-sm font-semibold">Paramètres métier</h4>
        {template.fields.map((f) => {
          const id = `tpl-${f.key}`;
          if (f.kind === "channel" || f.kind === "project") {
            const items = f.kind === "channel" ? options?.channels ?? [] : options?.projects ?? [];
            const err = f.kind === "channel" ? options?.channelError : options?.projectError;
            const empty = f.kind === "channel" ? "Aucun canal SkyTalky disponible." : "Aucun projet Noject disponible.";
            return (
              <div key={f.key} className="space-y-1.5">
                <Label>{f.label}</Label>
                <Select value={values[f.key] || undefined} onValueChange={(v) => set(f.key, v)} disabled={!options || items.length === 0}>
                  <SelectTrigger><SelectValue placeholder={!options ? "Chargement…" : items.length ? "Choisir…" : empty} /></SelectTrigger>
                  <SelectContent>
                    {items.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {err && <p className="text-xs text-destructive">{err}</p>}
              </div>
            );
          }
          return (
            <div key={f.key} className="space-y-1.5">
              <Label htmlFor={id}>{f.label}</Label>
              <Input id={id} type={f.kind} min={f.min} max={f.max} value={values[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} />
            </div>
          );
        })}
      </section>

      <Button className="w-full gap-2" disabled={busy || !options} onClick={submit}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />}
        Lancer l'équipe
      </Button>
    </>
  );
}

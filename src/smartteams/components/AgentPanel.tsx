import { useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Sparkles, Trash2, X, Crown } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DEPARTMENTS, MODELS, ROLE_SUGGESTIONS, NOTE_BG, LAB_APPS } from "@/smartteams/lib/agent-config";
import { deleteAgent, updateAgent, type Agent, type Team } from "@/smartteams/lib/board-data";
import { draftAgentPrompt } from "@/smartteams/lib/ai.functions";
import { cn } from "@/lib/utils";
import { AgentAutonomySection } from "./AgentAutonomySection";

type Props = {
  agent: Agent;
  teams: Team[];
  onClose: () => void;
  onSaved: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  position?: string;
};

export function AgentPanel({ agent, teams, onClose, onSaved, onPrev, onNext, position }: Props) {
  const [form, setForm] = useState(agent);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const draft = useServerFn(draftAgentPrompt);

  useEffect(() => {
    setForm(agent);
    setConfirmDelete(false);
    setAppsOpen(false);
  }, [agent]);

  useEffect(() => {
    if (!onPrev && !onNext) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === "ArrowLeft") onPrev?.();
      else if (e.key === "ArrowRight") onNext?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPrev, onNext]);

  const set = <K extends keyof Agent>(key: K, value: Agent[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function save() {
    setSaving(true);
    try {
      await updateAgent(agent.id, {
        name: form.name.trim() || "Agent",
        role: form.role,
        department: form.department,
        team_id: form.team_id,
        is_chief: form.is_chief,
        model: form.model,
        system_prompt: form.system_prompt,
        temperature: form.temperature,
        skills: form.skills,
        tone: form.tone,
        color: form.color,
        lab_apps: form.lab_apps ?? [],
      });
      toast.success("Agent mis à jour");
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Échec de l'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  async function generatePrompt() {
    setDrafting(true);
    try {
      const res = await draft({
        data: { department: form.department, role: form.role, name: form.name },
      });
      set("system_prompt", res.prompt);
      toast.success("Instructions générées");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Génération impossible");
    } finally {
      setDrafting(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteAgent(agent.id);
      toast.success("Agent supprimé");
      onClose();
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Suppression impossible");
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  const teamOptions = teams.filter((t) => t.department === form.department);
  const activeApps = LAB_APPS.filter((a) => (form.lab_apps ?? []).includes(a.key));

  return (
    <div className="st-overlay fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <aside role="dialog" aria-modal="true" className="st-modal flex max-h-[88vh] w-full max-w-[920px] flex-col overflow-hidden">
      <header className="z-10 flex shrink-0 items-center justify-between gap-2 border-b border-border bg-transparent px-4 py-3">
        <div className="min-w-0">
          <p className="truncate font-display text-base font-semibold">{form.name}</p>
          <p className="text-xs text-muted-foreground">Configuration de l'agent</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onPrev && onNext && (
            <>
              <Button variant="ghost" size="icon" onClick={onPrev} aria-label="Agent précédent" title="Agent précédent (←)">
                <ChevronLeft className="size-4" />
              </Button>
              {position && <span className="min-w-10 text-center text-xs tabular-nums text-muted-foreground">{position}</span>}
              <Button variant="ghost" size="icon" onClick={onNext} aria-label="Agent suivant" title="Agent suivant (→)">
                <ChevronRight className="size-4" />
              </Button>
            </>
          )}
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fermer">
            <X className="size-4" />
          </Button>
        </div>
      </header>

      <div className="scroll-slim flex-1 space-y-4 overflow-y-auto p-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Nom</Label>
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Rôle</Label>
            <Input
              value={form.role}
              placeholder="Ex. Copywriter"
              onChange={(e) => set("role", e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(ROLE_SUGGESTIONS[form.department] ?? []).map((r) => (
            <Button variant="ghost"
              key={r}
              onClick={() => set("role", r)}
              className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
            >
              {r}
            </Button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Département</Label>
            <Select
              value={form.department}
              onValueChange={(v) => {
                set("department", v);
                set("color", v);
                set("team_id", null);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DEPARTMENTS.map((d) => (
                  <SelectItem key={d.key} value={d.key}>
                    {d.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Équipe</Label>
            <Select
              value={form.team_id ?? "none"}
              onValueChange={(v) => set("team_id", v === "none" ? null : v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sans équipe</SelectItem>
                {teamOptions.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-border bg-secondary/40 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <Crown className="size-4 text-accent" />
            <div>
              <p className="text-sm font-medium">Chef d'équipe</p>
              <p className="text-xs text-muted-foreground">Reçoit les ordres de mission</p>
            </div>
          </div>
          <Switch checked={form.is_chief} onCheckedChange={(v) => set("is_chief", v)} />
        </div>

        <div className="space-y-1.5">
          <Label>Modèle IA</Label>
          <Select value={form.model} onValueChange={(v) => set("model", v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODELS.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  <span className="font-medium">{m.label}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{m.hint}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label>Applications autorisées</Label>
          <button
            type="button"
            aria-expanded={appsOpen}
            onClick={() => setAppsOpen((o) => !o)}
            className="flex w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-left text-sm transition-colors hover:bg-secondary/40"
          >
            <span className="min-w-0 truncate">
              {activeApps.length === 0
                ? "Aucune application sélectionnée"
                : `${activeApps.length} app${activeApps.length > 1 ? "s" : ""} : ${activeApps.map((a) => a.label).join(", ")}`}
            </span>
            <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", appsOpen && "rotate-180")} />
          </button>
          {appsOpen && (
            <div className="scroll-slim max-h-56 space-y-1 overflow-y-auto rounded-md border border-border bg-background/60 p-2">
              {LAB_APPS.map((app) => {
                const on = (form.lab_apps ?? []).includes(app.key);
                return (
                  <label key={app.key} className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-2 py-1.5 hover:bg-secondary/50">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{app.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{app.blurb}</span>
                    </span>
                    <Switch
                      checked={on}
                      aria-label={`Accès à ${app.label}`}
                      onCheckedChange={(v) => {
                        const cur = form.lab_apps ?? [];
                        set("lab_apps", v ? [...cur, app.key] : cur.filter((k) => k !== app.key));
                      }}
                    />
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <Label>Expertises</Label>
          <Input
            value={form.skills}
            placeholder="SEO, storytelling, analyse concurrentielle"
            onChange={(e) => set("skills", e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Ton / style</Label>
          <Input
            value={form.tone}
            placeholder="Direct, chiffré, orienté résultats"
            onChange={(e) => set("tone", e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label>Instructions détaillées</Label>
            <Button variant="ghost" size="sm" onClick={generatePrompt} disabled={drafting}>
              <Sparkles className="mr-1 size-3.5" />
              {drafting ? "..." : "Affiner par IA"}
            </Button>
          </div>
          <Textarea
            rows={7}
            value={form.system_prompt}
            placeholder="Méthodes de travail, contraintes, format des livrables..."
            onChange={(e) => set("system_prompt", e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Créativité</Label>
            <span className="text-xs tabular-nums text-muted-foreground">
              {Number(form.temperature).toFixed(2)}
            </span>
          </div>
          <Slider
            min={0}
            max={1}
            step={0.05}
            value={[Number(form.temperature)]}
            onValueChange={([v]) => set("temperature", v ?? 0.6)}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Couleur du post-it</Label>
          <div className="flex flex-wrap gap-2">
            {Object.keys(NOTE_BG).map((key) => (
              <Button variant="ghost"
                key={key}
                aria-label={`Couleur ${key}`}
                onClick={() => set("color", key)}
                className={cn(
                  "size-7 rounded-md",
                  NOTE_BG[key],
                  form.color === key ? "ring-2 ring-primary ring-offset-2 ring-offset-surface" : "",
                )}
              />
            ))}
          </div>
        </div>

        <AgentAutonomySection agentId={agent.id} />
      </div>

      <footer className="z-10 flex shrink-0 items-center gap-2 border-t border-border bg-transparent p-4">
        {confirmDelete ? (
          <>
            <Button type="button" variant="destructive" className="flex-1" onClick={handleDelete} disabled={deleting}>
              {deleting ? "Suppression..." : "Confirmer la suppression"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setConfirmDelete(false)} disabled={deleting}>
              Annuler
            </Button>
          </>
        ) : (
          <>
            <Button type="button" className="flex-1" onClick={save} disabled={saving}>
              {saving ? "Enregistrement..." : "Enregistrer"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="text-destructive hover:text-destructive"
              aria-label="Supprimer l'agent"
              onClick={() => setConfirmDelete(true)}
              disabled={saving}
            >
              <Trash2 className="mr-1.5 size-4" />
              Supprimer
            </Button>
          </>
        )}
      </footer>
    </aside>
    </div>
  );
}

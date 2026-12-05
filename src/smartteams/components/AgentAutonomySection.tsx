import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { ActionOption, ProfessionalConfig } from "@/smartteams/lib/autonomy";
import { fetchAgentAutonomy, fetchAutonomyCatalog, saveAgentAutonomy } from "@/smartteams/lib/autonomy.functions";

const field = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

/** Agent ceiling: routines can never exceed these limits. */
export function AgentAutonomySection({ agentId }: { agentId: string }) {
  const [open, setOpen] = useState(false);
  const [cfg, setCfg] = useState<ProfessionalConfig | null>(null);
  const [catalog, setCatalog] = useState<ActionOption[]>([]);
  const load = useServerFn(fetchAgentAutonomy), cat = useServerFn(fetchAutonomyCatalog), save = useServerFn(saveAgentAutonomy);

  useEffect(() => {
    if (!open) return;
    void load({ data: { id: agentId } }).then(setCfg).catch((e) => toast.error(e instanceof Error ? e.message : "Chargement impossible"));
    void cat().then(setCatalog).catch(() => {});
  }, [open, agentId]);

  const set = <K extends keyof ProfessionalConfig>(k: K, v: ProfessionalConfig[K]) => setCfg((c) => (c ? { ...c, [k]: v } : c));
  const num = (k: "max_actions" | "max_steps" | "max_output_tokens") => (
    <Input type="number" value={cfg?.[k] ?? 0} onChange={(e) => set(k, Number(e.target.value))} />
  );
  const apps = [...new Set(catalog.map((a) => a.app))];

  return (
    <section className="space-y-3 rounded-lg border border-border p-3">
      <Button variant="ghost" className="w-full justify-between" onClick={() => setOpen((o) => !o)}>Habilitations & Autonomie <span>{open ? "−" : "+"}</span></Button>
      {open && cfg && (
        <div className="space-y-3">
          <div className="space-y-1"><Label>Plafond d'autonomie</Label>
            <select className={field} value={cfg.autonomy_level} onChange={(e) => set("autonomy_level", e.target.value as ProfessionalConfig["autonomy_level"])}>
              <option value="report_only">Rapport seul</option><option value="assisted">Assisté (brouillons)</option><option value="full_autonomous">100 % autonome</option>
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1"><Label>Actions max</Label>{num("max_actions")}</div>
            <div className="space-y-1"><Label>Étapes max</Label>{num("max_steps")}</div>
            <div className="space-y-1"><Label>Tokens max</Label>{num("max_output_tokens")}</div>
          </div>
          <div className="space-y-1"><Label>Actions autorisées</Label>
            <div className="scroll-slim max-h-48 space-y-2 overflow-y-auto rounded-md border border-border p-2">
              {apps.map((app) => (
                <div key={app}>
                  <label className="flex items-center gap-2 text-xs font-semibold uppercase text-muted-foreground">
                    <input type="checkbox" checked={catalog.filter((a) => a.app === app).every((a) => cfg.allowed_actions.includes(a.name))} onChange={(e) => {
                      const names = catalog.filter((a) => a.app === app).map((a) => a.name);
                      set("allowed_actions", e.target.checked ? [...new Set([...cfg.allowed_actions, ...names])] : cfg.allowed_actions.filter((n) => !names.includes(n)));
                    }} />{app}
                  </label>
                  {catalog.filter((a) => a.app === app).map((a) => (
                    <label key={a.name} className="flex items-center gap-2 pl-4 text-xs">
                      <input type="checkbox" checked={cfg.allowed_actions.includes(a.name)} onChange={(e) => set("allowed_actions", e.target.checked ? [...cfg.allowed_actions, a.name] : cfg.allowed_actions.filter((n) => n !== a.name))} />
                      <span className="truncate">{a.action}</span><span className="ml-auto text-muted-foreground">{a.kind}</span>
                    </label>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2"><Switch checked={cfg.odoo_enabled} onCheckedChange={(v) => set("odoo_enabled", v)} /><span className="text-sm">Accès Odoo</span></div>
          {cfg.odoo_enabled && <div className="space-y-1"><Label>Modèles Odoo (séparés par des virgules)</Label><Input value={cfg.odoo_models.join(", ")} onChange={(e) => set("odoo_models", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} /></div>}
          <div className="space-y-1"><Label>Destinataires autorisés (e-mails, virgules)</Label><Input value={cfg.recipients.join(", ")} onChange={(e) => set("recipients", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} /></div>
          <Button onClick={async () => { try { await save({ data: { id: agentId, config: cfg } }); toast.success("Habilitations enregistrées"); } catch (e) { toast.error(e instanceof Error ? e.message : "Enregistrement impossible"); } }}>Enregistrer les habilitations</Button>
        </div>
      )}
    </section>
  );
}

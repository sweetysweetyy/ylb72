import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Mic, Send, Square, Trash2, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { aws } from "@/agentwebsky/lib/db";
import { agentStep, cancelTask, createTask, transcribe } from "@/agentwebsky/lib/agent.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

type Step = { thought?: string; action: string; detail?: string; error?: string };
type Task = {
  id: string; command: string; goal: string | null; status: string; steps: Step[];
  result: string | null; last_screenshot: string | null; created_at: string;
};

export function AgentConsole() {
  const [command, setCommand] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const running = useRef(new Set<string>());
  const create = useServerFn(createTask);
  const step = useServerFn(agentStep);
  const cancel = useServerFn(cancelTask);
  const stt = useServerFn(transcribe);

  async function load() {
    const { data } = await aws(supabase).from("aws_tasks")
      .select("id,command,goal,status,steps,result,last_screenshot,created_at")
      .order("created_at", { ascending: false }).limit(20);
    setTasks((data ?? []) as unknown as Task[]);
  }

  useEffect(() => {
    load();
    const ch = supabase.channel(`aws-tasks-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "aws_tasks" }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  async function drive(taskId: string) {
    if (running.current.has(taskId)) return;
    running.current.add(taskId);
    try {
      for (let i = 0; i < 150; i++) {
        const r = await step({ data: { taskId } });
        await load();
        if (r.status !== "running") break;
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur de l'agent");
    } finally {
      running.current.delete(taskId);
      load();
    }
  }

  // Resume tasks still running after a page reload.
  useEffect(() => {
    tasks.filter((t) => t.status === "running").forEach((t) => drive(t.id));
  }, [tasks.map((t) => t.id + t.status).join()]);

  async function run(text = command) {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const t = await create({ data: { command: text, now: new Date().toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" }) + ` (${tz})`, timezone: tz } });
      setCommand("");
      await load();
      if (t.status === "running") drive(t.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  async function removeTask(t: Task) {
    if (deleting || !["succeeded", "failed"].includes(t.status)) return;
    if (!window.confirm("Supprimer définitivement cette tâche de l’historique ?")) return;
    setDeleting(t.id);
    try {
      const { data, error } = await aws(supabase).from("aws_tasks").delete()
        .eq("id", t.id).in("status", ["succeeded", "failed"]).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("La tâche n’a pas pu être supprimée.");
      setTasks((previous) => previous.filter((task) => task.id !== t.id));
    } catch {
      toast.error("Suppression impossible. Réessayez.");
    } finally {
      setDeleting(null);
    }
  }

  async function toggleMic() {
    if (recording) { recRef.current?.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setBusy(true);
        try {
          const fd = new FormData();
          fd.append("audio", new Blob(chunks, { type: rec.mimeType || "audio/webm" }));
          const { text } = await stt({ data: fd });
          setCommand(text);
          if (text.trim()) await run(text);
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Transcription impossible");
        } finally { setBusy(false); }
      };
      recRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      toast.error("Micro inaccessible");
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border bg-card p-5 aws-shadow-glow">
        <div className="flex items-start gap-4">
          <button
            onClick={toggleMic}
            disabled={busy && !recording}
            aria-label={recording ? "Arrêter l'enregistrement" : "Parler à l'agent"}
            className={`flex size-16 shrink-0 items-center justify-center rounded-full transition ${recording ? "bg-destructive text-destructive-foreground aws-pulse-ring" : "bg-primary text-primary-foreground hover:scale-105"}`}
          >
            {recording ? <Square className="size-6" /> : <Mic className="size-7" />}
          </button>
          <div className="flex-1 space-y-2">
            <Textarea
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder='Ex : « Réserve une table pour 2 sur Le Bistrot samedi prochain à 20h »'
              className="min-h-16 resize-none bg-muted"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); run(); } }}
            />
            <div className="flex justify-end">
              <Button onClick={() => run()} disabled={busy || !command.trim()}>
                {busy ? <Loader2 className="animate-spin" /> : <Send />} Lancer l'agent
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {tasks.map((t) => (
          <TaskCard
            key={t.id}
            t={t}
            onCancel={() => cancel({ data: { taskId: t.id } }).then(load)}
            onDelete={() => removeTask(t)}
            deleting={deleting === t.id}
            deleteDisabled={deleting !== null}
          />
        ))}
      </div>
    </div>
  );
}

function TaskCard({ t, onCancel, onDelete, deleting, deleteDisabled }: { t: Task; onCancel: () => void; onDelete: () => void; deleting: boolean; deleteDisabled: boolean }) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const icon = t.status === "succeeded" ? <CheckCircle2 className="text-success" /> : t.status === "failed" ? <XCircle className="text-destructive" /> : <Loader2 className="animate-spin text-primary" />;
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-start gap-3 border-b p-4">
        {icon}
        <div className="min-w-0 flex-1">
          <div className="font-medium">{t.command}</div>
          {t.goal && t.goal !== t.command && <div className="mt-1 text-xs text-muted-foreground">Objectif : {t.goal}</div>}
        </div>
        {t.status === "running" && <Button size="sm" variant="ghost" onClick={onCancel}>Annuler</Button>}
        {["succeeded", "failed"].includes(t.status) && (
          <Button size="icon" variant="ghost" aria-label="Supprimer la tâche" title="Supprimer la tâche" onClick={onDelete} disabled={deleteDisabled} className="shrink-0 text-muted-foreground hover:text-destructive">
            {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
          </Button>
        )}
      </div>
      {t.result && (
        <div className={`whitespace-pre-wrap p-4 text-sm ${t.status === "succeeded" ? "bg-success/10" : "bg-destructive/10"}`}>{t.result}</div>
      )}
      <div className="grid gap-4 p-4 md:grid-cols-2">
        {t.last_screenshot ? <>
          <Button variant="ghost" aria-label="Agrandir la capture" title="Agrandir la capture" onClick={() => setZoomOpen(true)} className="h-auto w-full self-start overflow-hidden rounded-lg p-0">
            <img src={t.last_screenshot} alt="Vue du navigateur de l'agent" className="w-full rounded-lg border" />
          </Button>
          <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
            <DialogContent aria-describedby={undefined} className="h-dvh max-w-none grid-rows-[auto_minmax(0,1fr)] rounded-none border-0 p-4 sm:max-w-none sm:rounded-none">
              <DialogTitle className="pr-10">Capture du navigateur</DialogTitle>
              <div className="min-h-0 overflow-auto">
                <img src={t.last_screenshot} alt="Vue agrandie du navigateur de l'agent" className="h-full w-full object-contain" />
              </div>
            </DialogContent>
          </Dialog>
        </> : <div className="flex aspect-video items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">Navigateur en attente…</div>}
        <ol className="max-h-80 space-y-2 overflow-y-auto font-mono text-xs">
          {(t.steps ?? []).map((s, i) => (
            <li key={i} className="rounded-md bg-muted p-2">
              <span className="text-primary">{String(i + 1).padStart(2, "0")} · {s.action}</span>
              {s.detail && <div className="whitespace-pre-wrap break-all text-foreground">{s.detail}</div>}
              {s.thought && <div className="text-muted-foreground">{s.thought}</div>}
              {s.error && <div className="text-destructive">{s.error}</div>}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
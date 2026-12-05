import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Send, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { chatAboutRoutine, improveRoutine } from "@/smartteams/lib/autonomy.functions";

type Msg = { role: "user" | "assistant"; content: string };

/** Diagnostic chat on a routine's runs, then one-click improvement that uses the conversation. */
export function RoutineCopilot({ routineId, onImproved }: { routineId: string; onImproved: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"chat" | "fix" | null>(null);
  const ask = useServerFn(chatAboutRoutine), fix = useServerFn(improveRoutine);

  async function send(q?: string) {
    const content = (q ?? text).trim() || "Analyse la dernière exécution et explique les problèmes éventuels.";
    const next = [...msgs, { role: "user" as const, content }];
    setMsgs(next); setText(""); setBusy("chat");
    try { const r = await ask({ data: { id: routineId, messages: next } }); setMsgs([...next, { role: "assistant", content: r.reply }]); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Analyse impossible"); } finally { setBusy(null); }
  }

  async function improve() {
    setBusy("fix");
    try {
      const r = await fix({ data: { id: routineId, messages: msgs } });
      const perms = r.permissions.length ? `\n\nÀ activer dans la fiche de l'agent : ${r.permissions.join(", ")}` : "";
      setMsgs((m) => [...m, { role: "assistant", content: `✅ Routine améliorée (niveau : ${r.level}).\n${r.explanation}${perms}` }]);
      toast.success("Routine améliorée");
      onImproved();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Amélioration impossible"); } finally { setBusy(null); }
  }

  return (
    <div className="space-y-2 rounded-md border border-border p-2">
      <p className="text-xs font-semibold uppercase text-muted-foreground">Copilote d'exécution</p>
      <div className="scroll-slim max-h-72 space-y-2 overflow-y-auto">
        {msgs.length === 0 && <p className="text-xs text-muted-foreground">Posez une question sur les exécutions, ou lancez l'analyse.</p>}
        {msgs.map((m, i) => (
          <div key={i} className={`whitespace-pre-wrap rounded-md p-2 text-xs ${m.role === "user" ? "bg-secondary" : "bg-muted"}`}>{m.content}</div>
        ))}
      </div>
      <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex. Pourquoi l'agent n'a rien créé ?" />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => send()} disabled={!!busy}>{busy === "chat" ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} {msgs.length ? "Envoyer" : "Analyser"}</Button>
        <Button size="sm" onClick={improve} disabled={!!busy}>{busy === "fix" ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} Auto-amélioration</Button>
      </div>
    </div>
  );
}

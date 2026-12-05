import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { biz } from "@/bizcontacts/lib/db";
import { transcribeMemo } from "@/bizcontacts/lib/ai.functions";
import { fullName, type Contact } from "@/bizcontacts/lib/contacts";
import { Icon, PrimaryButton, SecondaryButton, Svg } from "./kit";

type Phase = "idle" | "recording" | "transcribing" | "review";

export function MemoRecorder({
  open,
  onOpenChange,
  contactId,
  contacts,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  contactId?: string;
  contacts?: Contact[];
}) {
  const qc = useQueryClient();
  const transcribe = useServerFn(transcribeMemo);
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [text, setText] = useState("");
  const [target, setTarget] = useState(contactId ?? "");
  const [saving, setSaving] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => {
    if (!open) {
      stopTracks();
      setPhase("idle");
      setText("");
      setSeconds(0);
    } else setTarget(contactId ?? contacts?.[0]?.id ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function stopTracks() {
    clearInterval(timer.current);
    rec.current?.stream.getTracks().forEach((t) => t.stop());
    rec.current = null;
  }

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm", "audio/mp4", "audio/ogg"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => void finish(new Blob(chunks.current, { type: r.mimeType || "audio/webm" }));
      r.start();
      rec.current = r;
      setSeconds(0);
      setPhase("recording");
      timer.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      toast.error("Micro inaccessible. Autorisez le micro dans votre navigateur.");
    }
  }

  function stop() {
    clearInterval(timer.current);
    rec.current?.stop();
    rec.current?.stream.getTracks().forEach((t) => t.stop());
  }

  async function finish(blob: Blob) {
    setPhase("transcribing");
    try {
      const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
      const fd = new FormData();
      fd.append("audio", new File([blob], `memo.${ext}`, { type: blob.type }));
      const res = await transcribe({ data: fd });
      setText(res.text);
      setPhase("review");
      if (!res.text) toast.message("Rien n'a été entendu. Vous pouvez saisir la note à la main.");
    } catch {
      toast.error("La transcription a échoué. Saisissez la note ou réessayez.");
      setPhase("review");
    }
  }

  async function save() {
    if (!target || !text.trim()) return;
    setSaving(true);
    const { error } = await biz(supabase).from("biz_interactions").insert({ contact_id: target, kind: "memo", content: text.trim() });
    setSaving(false);
    if (error) {
      toast.error("Enregistrement impossible.");
      return;
    }
    toast.success("Mémo ajouté à la fiche.");
    qc.invalidateQueries({ queryKey: ["biz-contact", target] });
    qc.invalidateQueries({ queryKey: ["biz-contacts"] });
    onOpenChange(false);
  }

  const mm = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-biz-panel border-biz-line rounded-[22px] w-[calc(100%-2rem)] max-w-[420px] text-biz-cream">
        <DialogTitle className="text-[11px] tracking-[0.25em] uppercase text-biz-gold font-biz-mono font-normal">Mémo vocal IA</DialogTitle>
        <DialogDescription className="text-[14px] text-biz-mute">
          {phase === "review" ? "Vérifiez la transcription avant de l'ajouter." : "Dictez vos notes de rencontre, l'IA les transcrit."}
        </DialogDescription>

        {(phase === "idle" || phase === "recording") && (
          <div className="flex flex-col items-center py-6">
            <button
              type="button"
              onClick={phase === "idle" ? start : stop}
              aria-label={phase === "idle" ? "Démarrer l'enregistrement" : "Arrêter l'enregistrement"}
              className={
                phase === "recording"
                  ? "h-24 w-24 rounded-full bg-biz-signal text-biz-ink flex items-center justify-center animate-pulse"
                  : "h-24 w-24 rounded-full border border-biz-gold/70 text-biz-gold flex items-center justify-center active:scale-95 transition"
              }
            >
              {phase === "recording" ? <span className="h-7 w-7 rounded-md bg-biz-ink" /> : <Svg d={Icon.mic} size={32} />}
            </button>
            <p className="mt-4 font-biz-mono text-[28px] text-biz-cream">{mm}</p>
            <p className="mt-1 text-[12px] text-biz-mute">{phase === "recording" ? "Touchez pour arrêter" : "Touchez pour enregistrer"}</p>
          </div>
        )}

        {phase === "transcribing" && (
          <div className="flex flex-col items-center py-10 gap-3">
            <div className="flex items-end gap-[4px] h-9">
              {[3, 5, 7, 5, 3].map((h, i) => (
                <i key={i} className="w-[5px] rounded-full bg-biz-gold animate-pulse" style={{ height: h * 4, animationDelay: `${i * 120}ms` }} />
              ))}
            </div>
            <p className="text-[13px] text-biz-mute">Transcription en cours…</p>
          </div>
        )}

        {phase === "review" && (
          <div className="space-y-4">
            {!contactId && (
              <label className="block">
                <span className="block text-[10px] tracking-[0.25em] uppercase text-biz-mute mb-1.5 font-biz-mono">Contact</span>
                {contacts && contacts.length > 0 ? (
                  <select
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    className="w-full h-12 px-4 rounded-[14px] bg-biz-ink border border-biz-line text-[14px] text-biz-cream outline-none"
                  >
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>{fullName(c)}</option>
                    ))}
                  </select>
                ) : (
                  <p className="text-[13px] text-biz-mute">Ajoutez d'abord un contact pour y rattacher ce mémo.</p>
                )}
              </label>
            )}
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={5}
              placeholder="Votre note…"
              className="w-full rounded-[14px] bg-biz-ink border border-biz-line p-3.5 text-[14px] leading-snug text-biz-cream outline-none focus:border-biz-gold/70"
            />
            <div className="flex gap-2">
              <SecondaryButton type="button" onClick={() => { setText(""); setPhase("idle"); }} className="flex-1">
                Recommencer
              </SecondaryButton>
              <PrimaryButton type="button" onClick={save} disabled={saving || !text.trim() || !target} className="flex-1">
                {saving ? "…" : "Ajouter"}
              </PrimaryButton>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

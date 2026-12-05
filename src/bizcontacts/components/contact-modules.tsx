import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { biz } from "@/bizcontacts/lib/db";
import type { Database } from "@/bizcontacts/types";
import { cn } from "@/lib/utils";
import { Icon, SecondaryButton, SectionTitle, Svg } from "./kit";

type Tables = Database["public"]["Tables"];
type Props = {
  contactId: string;
  interactions: Tables["biz_interactions"]["Row"][];
  tasks: Tables["biz_tasks"]["Row"][];
  appointments: Tables["biz_appointments"]["Row"][];
  documents: Tables["biz_documents"]["Row"][];
  invoices: Tables["biz_invoices"]["Row"][];
  onOpenMemo: () => void;
};

const TABS = [
  { id: "notes", label: "Notes" },
  { id: "tasks", label: "Tâches" },
  { id: "appts", label: "RDV" },
  { id: "docs", label: "Docs" },
  { id: "invoices", label: "Factures" },
] as const;

export function ContactModules({ contactId, interactions, tasks, appointments, documents, invoices, onOpenMemo }: Props) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("notes");
  const [note, setNote] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [appt, setAppt] = useState({ title: "", starts_at: "", location: "" });
  const [inv, setInv] = useState({ number: "", amount: "", status: "brouillon" });
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["biz-contact", contactId] });
    qc.invalidateQueries({ queryKey: ["biz-contacts"] });
  };

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    const { error } = await biz(supabase).from("biz_interactions").insert({ contact_id: contactId, kind: "note", content: note.trim() });
    if (error) { toast.error("Ajout impossible."); return; }
    setNote("");
    refresh();
  }

  async function addTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const { error } = await biz(supabase).from("biz_tasks").insert({ contact_id: contactId, title: taskTitle.trim() });
    if (error) { toast.error("Ajout impossible."); return; }
    setTaskTitle("");
    refresh();
  }

  async function toggleTask(id: string, done: boolean) {
    const { error } = await biz(supabase).from("biz_tasks").update({ done: !done }).eq("id", id);
    if (error) { toast.error("Mise à jour impossible."); return; }
    refresh();
  }

  async function addAppt(e: React.FormEvent) {
    e.preventDefault();
    if (!appt.title.trim() || !appt.starts_at) return;
    const { error } = await biz(supabase).from("biz_appointments").insert({
      contact_id: contactId,
      title: appt.title.trim(),
      starts_at: new Date(appt.starts_at).toISOString(),
      location: appt.location.trim(),
    });
    if (error) { toast.error("Ajout impossible."); return; }
    setAppt({ title: "", starts_at: "", location: "" });
    refresh();
  }

  async function uploadDoc(file?: File) {
    if (!file) return;
    const { data: sess } = await supabase.auth.getSession();
    const uid = sess.session?.user.id;
    if (!uid) { toast.error("Session expirée."); return; }
    const path = `${uid}/${contactId}/${Date.now()}-${file.name}`;
    const up = await biz(supabase).storage.from("bizcontacts-documents").upload(path, file);
    if (up.error) { toast.error("Téléversement impossible."); return; }
    const { error } = await biz(supabase).from("biz_documents").insert({
      contact_id: contactId,
      name: file.name,
      storage_path: path,
      size: file.size,
      mime: file.type,
    });
    if (error) { toast.error("Enregistrement du document impossible."); return; }
    toast.success("Document ajouté.");
    refresh();
  }

  async function openDoc(path: string) {
    const { data, error } = await biz(supabase).storage.from("bizcontacts-documents").createSignedUrl(path, 60);
    if (error || !data?.signedUrl) { toast.error("Lien indisponible."); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function addInvoice(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(inv.amount);
    if (!inv.number.trim() || Number.isNaN(amount) || amount < 0) { toast.error("Montant invalide."); return; }
    const { error } = await biz(supabase).from("biz_invoices").insert({
      contact_id: contactId,
      number: inv.number.trim(),
      amount,
      status: inv.status,
    });
    if (error) { toast.error("Ajout impossible."); return; }
    setInv({ number: "", amount: "", status: "brouillon" });
    refresh();
  }

  async function removeRow(table: "interactions" | "tasks" | "appointments" | "documents" | "invoices", id: string, storagePath?: string) {
    if (storagePath) await biz(supabase).storage.from("bizcontacts-documents").remove([storagePath]);
    const { error } = await biz(supabase).from(`biz_${table}` as const).delete().eq("id", id);
    if (error) { toast.error("Suppression impossible."); return; }
    refresh();
  }

  return (
    <section className="mt-7">
      <SectionTitle>Suivi & modules</SectionTitle>
      <div className="rounded-full bg-biz-raised border border-biz-line p-1 grid grid-cols-5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn("h-9 rounded-full text-[12px] text-biz-mute transition-colors", tab === t.id && "bg-biz-paper/10 text-biz-gold")}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-[18px] bg-biz-panel border border-biz-line p-4 space-y-3">
        {tab === "notes" && (
          <>
            <div className="flex gap-2">
              <form onSubmit={addNote} className="flex-1 flex gap-2">
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ajouter une note…" className="flex-1 min-w-0 h-10 px-3.5 rounded-[12px] bg-biz-ink border border-biz-line text-[13px] text-biz-cream outline-none focus:border-biz-gold/70" />
                <button type="submit" className="h-10 px-3.5 rounded-full bg-biz-signal text-biz-ink text-[12px] font-semibold">OK</button>
              </form>
              <SecondaryButton type="button" onClick={onOpenMemo} className="h-10 px-3">
                <Svg d={Icon.mic} size={14} /> Mémo
              </SecondaryButton>
            </div>
            {interactions.length === 0 ? <p className="text-[13px] text-biz-mute">Aucun échange enregistré.</p> : interactions.map((it) => (
              <div key={it.id} className="flex items-start justify-between gap-2 border-l border-biz-gold/60 pl-3 py-0.5">
                <div className="min-w-0">
                  <p className="text-[13.5px] text-biz-cream whitespace-pre-wrap">{it.content}</p>
                  <p className="mt-0.5 text-[11px] text-biz-mute font-biz-mono">{new Date(it.created_at).toLocaleDateString("fr-FR")}</p>
                </div>
                <button type="button" aria-label="Supprimer" onClick={() => removeRow("interactions", it.id)} className="text-biz-mute hover:text-biz-cream p-1"><Svg d={Icon.trash} size={14} /></button>
              </div>
            ))}
          </>
        )}

        {tab === "tasks" && (
          <>
            <form onSubmit={addTask} className="flex gap-2">
              <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Nouvelle tâche…" className="flex-1 min-w-0 h-10 px-3.5 rounded-[12px] bg-biz-ink border border-biz-line text-[13px] text-biz-cream outline-none focus:border-biz-gold/70" />
              <button type="submit" className="h-10 px-3.5 rounded-full bg-biz-signal text-biz-ink text-[12px] font-semibold">Ajouter</button>
            </form>
            {tasks.length === 0 ? <p className="text-[13px] text-biz-mute">Aucune tâche.</p> : tasks.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2.5 text-[13.5px] text-biz-cream cursor-pointer">
                  <input type="checkbox" checked={t.done} onChange={() => toggleTask(t.id, t.done)} className="accent-[var(--gold)] h-4 w-4" />
                  <span className={t.done ? "line-through text-biz-mute" : ""}>{t.title}</span>
                </label>
                <button type="button" aria-label="Supprimer" onClick={() => removeRow("tasks", t.id)} className="text-biz-mute hover:text-biz-cream p-1"><Svg d={Icon.trash} size={14} /></button>
              </div>
            ))}
          </>
        )}

        {tab === "appts" && (
          <>
            <form onSubmit={addAppt} className="space-y-2">
              <input value={appt.title} onChange={(e) => setAppt((p) => ({ ...p, title: e.target.value }))} placeholder="Objet du rendez-vous" className="w-full h-10 px-3.5 rounded-[12px] bg-biz-ink border border-biz-line text-[13px] text-biz-cream outline-none" />
              <div className="grid grid-cols-2 gap-2">
                <input type="datetime-local" value={appt.starts_at} onChange={(e) => setAppt((p) => ({ ...p, starts_at: e.target.value }))} className="h-10 px-3 rounded-[12px] bg-biz-ink border border-biz-line text-[12px] text-biz-cream [color-scheme:dark]" />
                <input value={appt.location} onChange={(e) => setAppt((p) => ({ ...p, location: e.target.value }))} placeholder="Lieu / Visio" className="h-10 px-3 rounded-[12px] bg-biz-ink border border-biz-line text-[13px] text-biz-cream outline-none" />
              </div>
              <button type="submit" className="h-9 px-4 rounded-full bg-biz-signal text-biz-ink text-[12px] font-semibold">Planifier</button>
            </form>
            {appointments.length === 0 ? <p className="text-[13px] text-biz-mute">Aucun rendez-vous.</p> : appointments.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2 border-t border-biz-line pt-2.5">
                <div className="min-w-0">
                  <p className="text-[13.5px] text-biz-cream truncate">{a.title}</p>
                  <p className="text-[11.5px] text-biz-mute font-biz-mono">{new Date(a.starts_at).toLocaleString("fr-FR")}{a.location ? ` · ${a.location}` : ""}</p>
                </div>
                <button type="button" aria-label="Supprimer" onClick={() => removeRow("appointments", a.id)} className="text-biz-mute hover:text-biz-cream p-1"><Svg d={Icon.trash} size={14} /></button>
              </div>
            ))}
          </>
        )}

        {tab === "docs" && (
          <>
            <SecondaryButton type="button" onClick={() => fileRef.current?.click()} className="h-10">
              <Svg d={Icon.file} size={14} /> Ajouter un document
            </SecondaryButton>
            <input ref={fileRef} type="file" hidden onChange={(e) => uploadDoc(e.target.files?.[0])} />
            {documents.length === 0 ? <p className="text-[13px] text-biz-mute">Aucun document attaché.</p> : documents.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between gap-2 border-t border-biz-line pt-2.5">
                <button type="button" onClick={() => openDoc(doc.storage_path)} className="text-left text-[13.5px] text-biz-gold truncate">{doc.name}</button>
                <button type="button" aria-label="Supprimer" onClick={() => removeRow("documents", doc.id, doc.storage_path)} className="text-biz-mute hover:text-biz-cream p-1"><Svg d={Icon.trash} size={14} /></button>
              </div>
            ))}
          </>
        )}

        {tab === "invoices" && (
          <>
            <form onSubmit={addInvoice} className="grid grid-cols-3 gap-2">
              <input value={inv.number} onChange={(e) => setInv((p) => ({ ...p, number: e.target.value }))} placeholder="N° facture" className="h-10 px-3 rounded-[12px] bg-biz-ink border border-biz-line text-[13px] text-biz-cream outline-none" />
              <input type="number" min="0" step="0.01" value={inv.amount} onChange={(e) => setInv((p) => ({ ...p, amount: e.target.value }))} placeholder="Montant €" className="h-10 px-3 rounded-[12px] bg-biz-ink border border-biz-line text-[13px] text-biz-cream outline-none" />
              <button type="submit" className="h-10 rounded-full bg-biz-signal text-biz-ink text-[12px] font-semibold">Ajouter</button>
            </form>
            {invoices.length === 0 ? <p className="text-[13px] text-biz-mute">Aucune facture.</p> : invoices.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-2 border-t border-biz-line pt-2.5">
                <div>
                  <p className="text-[13.5px] text-biz-cream font-biz-mono">{f.number} · {Number(f.amount).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}</p>
                  <p className="text-[11.5px] text-biz-mute">{f.status} · {f.issued_at}</p>
                </div>
                <button type="button" aria-label="Supprimer" onClick={() => removeRow("invoices", f.id)} className="text-biz-mute hover:text-biz-cream p-1"><Svg d={Icon.trash} size={14} /></button>
              </div>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
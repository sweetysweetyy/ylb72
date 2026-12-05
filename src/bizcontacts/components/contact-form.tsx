import { useRef, useState } from "react";
import { toast } from "sonner";
import { fileToDataUrl } from "@/bizcontacts/lib/image";
import { fullName, STATUSES, type Contact } from "@/bizcontacts/lib/contacts";
import { Avatar, Chip, Icon, KitInput, PrimaryButton, SectionTitle, Svg } from "./kit";

export type ContactDraft = Pick<
  Contact,
  "first_name" | "last_name" | "title" | "company" | "email" | "phone" | "website" | "location" | "linkedin" | "status" | "relation_score" | "met_context" | "avatar_url" | "next_followup_at"
>;

export const emptyDraft: ContactDraft = {
  first_name: "",
  last_name: "",
  title: "",
  company: "",
  email: "",
  phone: "",
  website: "",
  location: "",
  linkedin: "",
  status: "prospect",
  relation_score: 50,
  met_context: "",
  avatar_url: null,
  next_followup_at: null,
};

export function ContactForm({ initial, onSubmit, submitLabel }: { initial: ContactDraft; onSubmit: (d: ContactDraft) => Promise<void>; submitLabel: string }) {
  const [d, setD] = useState<ContactDraft>(initial);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof ContactDraft>(k: K, v: ContactDraft[K]) => setD((p) => ({ ...p, [k]: v }));

  async function pickPhoto(f?: File) {
    if (!f) return;
    try {
      set("avatar_url", await fileToDataUrl(f, 256, 0.8));
    } catch {
      toast.error("Photo illisible.");
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!d.first_name.trim() && !d.last_name.trim()) {
      toast.error("Indiquez au moins un nom.");
      return;
    }
    setBusy(true);
    try {
      await onSubmit(d);
    } finally {
      setBusy(false);
    }
  }

  const followDate = toLocalInput(d.next_followup_at);

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => fileRef.current?.click()} className="relative" aria-label="Choisir une photo">
          <Avatar name={fullName(d)} src={d.avatar_url} size={72} />
          <span className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-biz-raised border border-biz-line text-biz-gold flex items-center justify-center">
            <Svg d={Icon.camera} size={14} />
          </span>
        </button>
        <div className="text-[13px] text-biz-mute">
          Photo du contact
          {d.avatar_url && (
            <button type="button" onClick={() => set("avatar_url", null)} className="block text-biz-gold mt-1">
              Retirer
            </button>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <KitInput label="Prénom" value={d.first_name} onChange={(e) => set("first_name", e.target.value)} autoComplete="off" />
        <KitInput label="Nom" value={d.last_name} onChange={(e) => set("last_name", e.target.value)} autoComplete="off" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <KitInput label="Poste" value={d.title} onChange={(e) => set("title", e.target.value)} />
        <KitInput label="Entreprise" value={d.company} onChange={(e) => set("company", e.target.value)} />
      </div>

      <div>
        <SectionTitle>Statut</SectionTitle>
        <div className="flex flex-wrap gap-2">
          {STATUSES.map((s) => (
            <Chip key={s.id} active={d.status === s.id} onClick={() => set("status", s.id)}>
              {s.label}
            </Chip>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <KitInput label="Téléphone" type="tel" value={d.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+33 6 12 34 56 78" />
        <KitInput label="Email" type="email" value={d.email} onChange={(e) => set("email", e.target.value)} />
        <KitInput label="Site web" value={d.website} onChange={(e) => set("website", e.target.value)} placeholder="entreprise.fr" />
        <KitInput label="LinkedIn" value={d.linkedin} onChange={(e) => set("linkedin", e.target.value)} placeholder="linkedin.com/in/…" />
        <KitInput label="Localisation" value={d.location} onChange={(e) => set("location", e.target.value)} placeholder="Paris, France" />
        <KitInput label="Contexte de rencontre" value={d.met_context} onChange={(e) => set("met_context", e.target.value)} placeholder="Forum Business 2026" />
      </div>

      <div className="rounded-[18px] bg-biz-panel border border-biz-line p-4 space-y-4">
        <label className="block">
          <span className="flex justify-between text-[10px] tracking-[0.25em] uppercase text-biz-mute font-biz-mono">
            Score relation <span className="text-biz-cream">{d.relation_score}%</span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={d.relation_score}
            onChange={(e) => set("relation_score", Number(e.target.value))}
            className="mt-3 w-full accent-[var(--gold)]"
          />
        </label>
        <label className="block">
          <span className="block text-[10px] tracking-[0.25em] uppercase text-biz-mute mb-1.5 font-biz-mono">Prochaine relance</span>
          <input
            type="datetime-local"
            value={followDate}
            onChange={(e) => set("next_followup_at", e.target.value ? new Date(e.target.value).toISOString() : null)}
            className="w-full h-12 px-4 rounded-[14px] bg-biz-ink border border-biz-line text-[14px] text-biz-cream outline-none [color-scheme:dark]"
          />
        </label>
      </div>

      <PrimaryButton type="submit" disabled={busy} className="w-full">
        {busy ? "Enregistrement…" : submitLabel}
      </PrimaryButton>
    </form>
  );
}

/** Convert an ISO date to the local value of a datetime-local input. */
export function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ContactForm } from "@/bizcontacts/components/contact-form";
import { ContactModules } from "@/bizcontacts/components/contact-modules";
import { ContactLinks } from "@/bizcontacts/components/contact-links";
import { Avatar, Icon, KpiCapsule, PrimaryButton, QrCode, RoundButton, Screen, SecondaryButton, SectionTitle, StatusBadge, Svg } from "@/bizcontacts/components/kit";
import { MemoRecorder } from "@/bizcontacts/components/memo-recorder";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { biz } from "@/bizcontacts/lib/db";
import { followupLabel, fullName, roleLine, scoreBars } from "@/bizcontacts/lib/contacts";
import { contactQuery } from "@/bizcontacts/lib/queries";
import { cn } from "@/lib/utils";
import { buildVCard, downloadVCard, linkedinUrl } from "@/bizcontacts/lib/vcard";

export const Route = createFileRoute("/_authenticated/bizcontacts/contacts/$id")({
  head: () => ({
    meta: [
      { title: "Fiche contact — Biz Contacts" },
      { name: "description", content: "Coordonnées, suivi relationnel et éléments du Laboratoire associés à ce contact." },
      { property: "og:title", content: "Fiche contact — Biz Contacts" },
      { property: "og:description", content: "Coordonnées, suivi relationnel et éléments du Laboratoire associés à ce contact." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(contactQuery(params.id)),
  component: ContactDetailPage,
});

function ContactDetailPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(contactQuery(id));
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrMode, setQrMode] = useState<"vcard" | "web">("vcard");
  const [memoOpen, setMemoOpen] = useState(false);
  const [addingField, setAddingField] = useState(false);
  const [field, setField] = useState({ label: "", value: "" });

  const c = data.contact;
  const vcardPayload = useMemo(() => (c ? buildVCard(c) : ""), [c]);
  if (!c) {
    return (
      <Screen>
        <Link to="/bizcontacts/dashboard" className="inline-flex items-center gap-1 text-[15px] text-biz-cream"><Svg d={Icon.back} /> Contacts</Link>
        <div className="mt-8 rounded-[18px] bg-biz-panel border border-biz-line p-6 text-center text-biz-mute">Contact introuvable.</div>
      </Screen>
    );
  }

  const name = fullName(c);
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/bizcontacts-share/${c.share_token}` : "";
  const activeQrValue = qrMode === "vcard" ? vcardPayload : shareUrl;
  const lit = scoreBars(c.relation_score);
  const bars = [0, 1, 2, 3, 4].map((i) => (i < lit ? 1 : 0.1));

  async function removeContact() {
    if (!window.confirm(`Supprimer ${name} ?`)) return;
    const { error } = await biz(supabase).from("biz_contacts").delete().eq("id", id);
    if (error) { toast.error("Suppression impossible."); return; }
    toast.success("Contact supprimé.");
    qc.invalidateQueries({ queryKey: ["biz-contacts"] });
    navigate({ to: "/bizcontacts/dashboard" });
  }

  async function addCustomField(e: React.FormEvent) {
    e.preventDefault();
    if (!field.label.trim() || !field.value.trim()) return;
    const { error } = await biz(supabase).from("biz_contact_fields").insert({ contact_id: id, label: field.label.trim(), value: field.value.trim() });
    if (error) { toast.error("Ajout impossible."); return; }
    setField({ label: "", value: "" });
    setAddingField(false);
    qc.invalidateQueries({ queryKey: ["biz-contact", id] });
  }

  async function deleteCustomField(fieldId: string) {
    const { error } = await biz(supabase).from("biz_contact_fields").delete().eq("id", fieldId);
    if (error) { toast.error("Suppression impossible."); return; }
    qc.invalidateQueries({ queryKey: ["biz-contact", id] });
  }

  if (editing) {
    return (
      <Screen tabs={false}>
        <button type="button" onClick={() => setEditing(false)} className="inline-flex items-center gap-1 text-[15px] text-biz-cream">
          <Svg d={Icon.back} /> Retour
        </button>
        <h1 className="mt-4 mb-6 font-biz-display text-[28px] text-biz-cream">Modifier {name}</h1>
        <ContactForm
          initial={{
            first_name: c.first_name, last_name: c.last_name, title: c.title, company: c.company,
            email: c.email, phone: c.phone, website: c.website, location: c.location,
            linkedin: c.linkedin, status: c.status, relation_score: c.relation_score,
            met_context: c.met_context, avatar_url: c.avatar_url, next_followup_at: c.next_followup_at,
          }}
          submitLabel="Enregistrer"
          onSubmit={async (d) => {
            const { error } = await biz(supabase).from("biz_contacts").update({ ...d, updated_at: new Date().toISOString() }).eq("id", id);
            if (error) { toast.error("Mise à jour impossible."); return; }
            toast.success("Contact mis à jour.");
            qc.invalidateQueries({ queryKey: ["biz-contact", id] });
            qc.invalidateQueries({ queryKey: ["biz-contacts"] });
            setEditing(false);
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <Link to="/bizcontacts/dashboard" className="inline-flex items-center gap-1 text-[15px] text-biz-cream"><Svg d={Icon.back} /> Contacts</Link>
        <div className="flex items-center gap-2">
          <RoundButton label="Modifier" onClick={() => setEditing(true)}><Svg d={Icon.edit} size={16} /></RoundButton>
          <RoundButton label="Supprimer" onClick={removeContact}><Svg d={Icon.trash} size={16} /></RoundButton>
        </div>
      </div>

      <div className="mt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6 lg:items-center">
        <header className="flex items-center gap-4 min-w-0">
          <Avatar name={name} src={c.avatar_url} size={68} />
          <div className="min-w-0 flex-1">
            <h1 className="font-biz-display text-[28px] leading-tight text-biz-cream truncate">{name}</h1>
            <p className="mt-1 text-[14px] text-biz-mute truncate">{roleLine(c.title, c.company)}</p>
            <div className="mt-2"><StatusBadge status={c.status} /></div>
          </div>
        </header>

        {/* Contact-specific KPI capsule only (never weekly/global) */}
        <KpiCapsule
          className="mt-5 lg:mt-0"
          label="Score relation"
          value={`${c.relation_score}%`}
          unit={`${data.interactions.length} échange${data.interactions.length > 1 ? "s" : ""}`}
          bars={bars}
          right={followupLabel(c.next_followup_at)}
          rightLabel="relance"
        />
      </div>

      <ContactLinks contactId={id} />

      <div className="mt-5 lg:mt-6 lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-6 lg:items-start">
        <div className="space-y-6">
          <div className="grid grid-cols-5 gap-2">
            <a href={c.phone ? `tel:${c.phone}` : undefined} aria-disabled={!c.phone} className="h-12 rounded-[14px] bg-biz-panel border border-biz-line hover:border-biz-gold/40 flex flex-col items-center justify-center text-[10px] text-biz-cream gap-0.5 aria-disabled:opacity-40 transition-colors">
              <Svg d={Icon.phone} size={16} className="text-biz-gold" /> Appel
            </a>
            <a href={c.email ? `mailto:${c.email}` : undefined} aria-disabled={!c.email} className="h-12 rounded-[14px] bg-biz-panel border border-biz-line hover:border-biz-gold/40 flex flex-col items-center justify-center text-[10px] text-biz-cream gap-0.5 aria-disabled:opacity-40 transition-colors">
              <Svg d={Icon.mail} size={16} className="text-biz-gold" /> Email
            </a>
            <a href={c.phone ? `sms:${c.phone}` : undefined} aria-disabled={!c.phone} className="h-12 rounded-[14px] bg-biz-panel border border-biz-line hover:border-biz-gold/40 flex flex-col items-center justify-center text-[10px] text-biz-cream gap-0.5 aria-disabled:opacity-40 transition-colors">
              <Svg d={Icon.msg} size={16} className="text-biz-gold" /> Message
            </a>
            <a href={c.linkedin ? linkedinUrl(c.linkedin) : undefined} target="_blank" rel="noreferrer" aria-disabled={!c.linkedin} className="h-12 rounded-[14px] bg-biz-panel border border-biz-line hover:border-biz-gold/40 flex flex-col items-center justify-center text-[10px] text-biz-cream gap-0.5 aria-disabled:opacity-40 transition-colors">
              <span className="font-biz-mono text-[12px] font-semibold text-biz-gold">in</span> LinkedIn
            </a>
            <button type="button" onClick={() => setQrOpen(true)} className="h-12 rounded-[14px] bg-biz-panel border border-biz-gold/40 hover:bg-biz-gold/10 flex flex-col items-center justify-center text-[10px] text-biz-gold gap-0.5 cursor-pointer transition-colors">
              <Svg d={Icon.qr} size={16} /> QR Code
            </button>
          </div>

          <section className="rounded-[18px] bg-biz-panel border border-biz-line p-4 space-y-2.5 text-[14px]">
            <SectionTitle>Informations</SectionTitle>
            {c.phone && <p><span className="text-biz-mute">Tél :</span> {c.phone}</p>}
            {c.email && <p><span className="text-biz-mute">Email :</span> {c.email}</p>}
            {c.website && <p><span className="text-biz-mute">Site :</span> {c.website}</p>}
            {c.location && <p><span className="text-biz-mute">Lieu :</span> {c.location}</p>}
            {c.met_context && <p><span className="text-biz-mute">Rencontre :</span> {c.met_context}</p>}
            {data.fields.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-2 pt-1 border-t border-biz-line">
                <p className="truncate"><span className="text-biz-mute">{f.label} :</span> {f.value}</p>
                <button type="button" aria-label="Supprimer" onClick={() => deleteCustomField(f.id)} className="text-biz-mute hover:text-biz-cream p-1 cursor-pointer"><Svg d={Icon.trash} size={13} /></button>
              </div>
            ))}
            {addingField ? (
              <form onSubmit={addCustomField} className="pt-2 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input value={field.label} onChange={(e) => setField((p) => ({ ...p, label: e.target.value }))} placeholder="Libellé (ex: Assistant)" className="h-10 px-3 rounded-[12px] bg-biz-ink border border-biz-line text-[13px] text-biz-cream outline-none" />
                  <input value={field.value} onChange={(e) => setField((p) => ({ ...p, value: e.target.value }))} placeholder="Valeur" className="h-10 px-3 rounded-[12px] bg-biz-ink border border-biz-line text-[13px] text-biz-cream outline-none" />
                </div>
                <div className="flex gap-2">
                  <button type="submit" className="h-9 px-4 rounded-full bg-biz-signal text-biz-ink text-[12px] font-semibold cursor-pointer">Ajouter</button>
                  <button type="button" onClick={() => setAddingField(false)} className="h-9 px-3 text-[12px] text-biz-mute cursor-pointer">Annuler</button>
                </div>
              </form>
            ) : (
              <button type="button" onClick={() => setAddingField(true)} className="pt-2 text-[13px] text-biz-gold font-medium cursor-pointer hover:underline">
                + Ajouter une information
              </button>
            )}
          </section>
        </div>

        <div className="lg:-mt-6">
          <ContactModules
            contactId={id}
            interactions={data.interactions}
            tasks={data.tasks}
            appointments={data.appointments}
            documents={data.documents}
            invoices={data.invoices}
            onOpenMemo={() => setMemoOpen(true)}
          />
        </div>
      </div>

      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="bg-biz-panel border-biz-line rounded-[22px] w-[calc(100%-2rem)] max-w-[380px] text-biz-cream">
          <DialogTitle className="text-[11px] tracking-[0.25em] uppercase text-biz-gold font-biz-mono font-normal">Partage QR Code</DialogTitle>
          <DialogDescription className="text-[14px] text-biz-mute">{name}</DialogDescription>
          <div className="rounded-full bg-biz-raised border border-biz-line p-1 grid grid-cols-2" role="tablist" aria-label="Mode du QR code">
            {([
              ["vcard", "Ajout direct"],
              ["web", "Page web"],
            ] as const).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={qrMode === mode}
                onClick={() => setQrMode(mode)}
                className={cn(
                  "h-9 rounded-full text-[12px] text-biz-mute cursor-pointer transition-colors",
                  qrMode === mode ? "bg-biz-paper/10 text-biz-gold font-medium" : "hover:text-biz-cream",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-col items-center py-3">
            {activeQrValue && (
              <div className="rounded-[18px] bg-biz-cream p-4 w-[200px] h-[200px]">
                <QrCode value={activeQrValue} level={qrMode === "vcard" ? "L" : "M"} className="h-full w-full" />
              </div>
            )}
            <p className="mt-3 text-[12px] text-biz-mute text-center">
              {qrMode === "vcard"
                ? "Ajout direct au répertoire iOS et Android dès le scan."
                : "Ouvre la fiche web en ligne sans compte requis."}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <PrimaryButton type="button" onClick={() => { navigator.clipboard.writeText(shareUrl); toast.success("Lien copié."); }}>
              Copier le lien
            </PrimaryButton>
            <SecondaryButton type="button" onClick={() => downloadVCard(c)}>
              Exporter .vcf
            </SecondaryButton>
          </div>
        </DialogContent>
      </Dialog>

      <MemoRecorder open={memoOpen} onOpenChange={setMemoOpen} contactId={id} />
    </Screen>
  );
}
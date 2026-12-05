import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { CalendarClock, Loader2, Save, Send, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/guny/components/ui/button";
import { Input } from "@/guny/components/ui/input";
import { Label } from "@/guny/components/ui/label";
import { Textarea } from "@/guny/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { profileQuery } from "@/guny/lib/queries";
import { parseEmails } from "@/guny/lib/email-design";
import { getMailgunStatus, sendCampaignEmail, sendTestEmail } from "@/guny/lib/mailgun.functions";
import type { Campaign } from "@/guny/lib/campaigns";
import { canEditEmail, type CampaignEmail } from "@/guny/lib/campaign-emails";
import { campaignHtml, dynamicFields, importContacts, mergeContacts, missingFields, normalizeContacts, personalize, type Contact } from "@/guny/lib/campaign-contacts";
import { DynamicFields } from "./DynamicFields";
import { listContacts, listsQuery } from "@/guny/lib/contacts";
import { gy } from "@/guny/lib/db";

/** Sends one campaign email to the campaign audience; audience lives on the campaign, content on the email. */
export function CampaignEditor({ baseHtml, campaign, email, onFieldsChange }: { baseHtml: string; campaign: Campaign; email: CampaignEmail; onFieldsChange?: (fields: string[]) => void }) {
  const { data: p } = useSuspenseQuery(profileQuery);
  const status = useServerFn(getMailgunStatus);
  const mg = useQuery({ queryKey: ["mailgun"], queryFn: () => status() });
  const send = useServerFn(sendCampaignEmail);
  const test = useServerFn(sendTestEmail);
  const qc = useQueryClient();
  const initial = campaign;
  const [locked, setLocked] = useState(!canEditEmail(email.status));
  const [saved, setSaved] = useState(true);
  const [contacts, setContacts] = useState<Contact[]>(normalizeContacts(initial.recipients_data));
  const [preview, setPreview] = useState(0);
  const [f, setF] = useState({ name: email.name, subject: email.subject, preheader: email.preheader ?? "", fromName: email.from_name || initial.from_name || p?.sender_name || "", fromEmail: email.from_email || initial.from_email || p?.sender_email || "", replyTo: email.reply_to ?? initial.reply_to ?? "", recipients: initial.recipients.join("\n"), testTo: p?.email ?? "" });
  const active = useRef<HTMLInputElement | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const parsed = parseEmails(f.recipients);
  const metadata = new Map(contacts.map((c) => [c.email, c]));
  const recipients = parsed.valid.map((email): Contact => metadata.get(email) ?? { email, nom: "", prenom: "", champs: {} });
  const html = campaignHtml(baseHtml, f.subject, f.preheader);
  const content = `${f.subject}\n${html}`;
  const fields = dynamicFields(contacts, content);
  const missing = missingFields(content, recipients);
  const selected = recipients[preview] ?? recipients[0];
  const ready = f.subject.trim() && f.fromName.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.fromEmail) && (!f.replyTo || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.replyTo)) && recipients.length > 0 && !parsed.invalid.length && !missing.length;

  async function persist() {
    if (locked) throw new Error("Cet email a déjà été envoyé : consultation uniquement.");
    const audience = await gy(supabase).from("guny_campaigns").update({ recipients: parsed.valid, recipients_data: JSON.parse(JSON.stringify(recipients)), from_name: f.fromName, from_email: f.fromEmail, reply_to: f.replyTo || null, updated_at: new Date().toISOString() }).eq("id", campaign.id).select("id").single();
    if (audience.error) throw new Error("Impossible d’enregistrer l’audience de la campagne.");
    const result = await gy(supabase).from("guny_campaign_emails").update({ name: f.name.slice(0, 120) || "Email", subject: f.subject, preheader: f.preheader || null, from_name: f.fromName, from_email: f.fromEmail, reply_to: f.replyTo || null, html }).eq("id", email.id).eq("status", "draft").select("id").single();
    if (result.error) throw new Error("Impossible d’enregistrer l’email. Rechargez si son statut a changé.");
    setSaved(true);
    await Promise.all([qc.invalidateQueries({ queryKey: ["campaign-detail", campaign.id] }), qc.invalidateQueries({ queryKey: ["campaigns"] })]);
    return email.id;
  }
  const save = useMutation({ mutationFn: persist, onSuccess: () => toast.success("Brouillon enregistré"), onError: (e) => toast.error(e.message) });
  const launch = useMutation({
    mutationFn: async () => { const emailId = await persist(); return send({ data: { emailId } }); },
    onSuccess: (r) => { setLocked(r.sent > 0 || r.failed > 0 || r.ok); qc.invalidateQueries({ queryKey: ["campaigns"] }); qc.invalidateQueries({ queryKey: ["campaign-detail", campaign.id] }); qc.invalidateQueries({ queryKey: ["campaign-email", email.id] }); r.ok ? toast.success(`Campagne envoyée à ${r.sent} destinataires`) : toast.error(r.error ?? "Échec de l’envoi"); },
    onError: () => toast.error("Impossible de lancer la campagne. Le brouillon reste enregistré."),
  });
  const testM = useMutation({
    mutationFn: () => test({ data: { to: f.testTo, subject: f.subject || "Test", html, fromName: f.fromName, fromEmail: f.fromEmail, ...(selected ? { contact: selected } : {}) } }),
    onSuccess: (r) => r.ok ? toast.success("Email de test personnalisé envoyé") : toast.error(r.error ?? "Échec"),
    onError: () => toast.error("Vérifiez l’expéditeur et l’adresse de test"),
  });
  const busy = save.isPending || launch.isPending;
  function update(key: keyof typeof f, value: string) { setF((old) => ({ ...old, [key]: value })); setSaved(false); }
  function insert(tag: string) {
    const el = active.current;
    const key = el?.id === "preheader" ? "preheader" : "subject";
    const start = el?.selectionStart ?? f[key].length;
    const end = el?.selectionEnd ?? start;
    update(key, f[key].slice(0, start) + tag + f[key].slice(end));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + tag.length, start + tag.length); });
  }
  const lists = useQuery(listsQuery);
  async function onList(listId: string) {
    if (!listId) return;
    try {
      // Contacts are copied into the campaign: later list edits do not change it.
      const loaded = await listContacts(listId);
      if (!loaded.length) { toast.error("Cette liste est vide."); return; }
      const next = mergeContacts([...contacts, ...loaded]);
      setContacts(next); setPreview(0);
      update("recipients", [...new Set([...parsed.valid, ...loaded.map((c) => c.email)])].join("\n"));
      onFieldsChange?.(dynamicFields(next, content));
      toast.success(`${loaded.length} contacts ajoutés depuis la liste`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Chargement impossible"); }
  }
  async function onFile(file: File) {
    try {
      const imported = importContacts(await file.text());
      const next = mergeContacts([...contacts, ...imported.contacts]);
      setContacts(next); setPreview(0);
      update("recipients", [...new Set([...parsed.valid, ...imported.contacts.map((c) => c.email)])].join("\n"));
      onFieldsChange?.(dynamicFields(next, content));
      toast.success(`${imported.contacts.length} contacts importés${imported.invalid ? ` · ${imported.invalid} lignes sans email valide ignorées` : ""}${imported.duplicates ? ` · ${imported.duplicates} doublons fusionnés` : ""}`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Import impossible"); }
  }
  const field = (key: keyof typeof f, label: string, type = "text") => <div className="space-y-1.5"><Label htmlFor={key}>{label}</Label><Input id={key} type={type} maxLength={key === "fromName" ? 100 : 200} value={f[key]} onFocus={(e) => { if (key === "subject" || key === "preheader") active.current = e.currentTarget; }} onChange={(e) => update(key, e.target.value)} /></div>;
  return <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
    <div className="min-w-0 space-y-4">
      <h2 className="font-display text-3xl">Envoi de l’email</h2><p className="text-sm text-muted-foreground">Les destinataires et l’expéditeur sont partagés par tous les emails de la campagne.</p>
      {mg.data && !mg.data.configured && <p className="text-sm text-destructive">Mailgun n’est pas configuré. Les brouillons restent disponibles.</p>}
      {locked && <p className="text-sm text-muted-foreground">Email diffusé ou en cours : consultation uniquement.</p>}
      <fieldset disabled={locked || busy} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">{field("name", "Nom de l’email")}{field("subject", "Objet de l’email")}{field("preheader", "Texte d’aperçu")}{field("replyTo", "Répondre à (optionnel)", "email")}{field("fromName", "Nom de l’expéditeur")}{field("fromEmail", "Email de l’expéditeur", "email")}</div>
        <DynamicFields fields={fields} onInsert={insert} />
        <div className="space-y-2">
          <Label htmlFor="recipients">Destinataires</Label>
          <Textarea id="recipients" rows={5} value={f.recipients} onChange={(e) => update("recipients", e.target.value)} placeholder="Adresses email" />
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span><b>{recipients.length}</b> valides{parsed.invalid.length > 0 && <span className="text-destructive"> · {parsed.invalid.length} invalides</span>}</span><span className="flex flex-wrap gap-2"><select aria-label="Ajouter une liste de diffusion" className="rounded-md border bg-background px-2 py-1 text-sm" value="" onChange={(e) => void onList(e.target.value)}><option value="">Ajouter une liste…</option>{(lists.data ?? []).map((l) => <option key={l.id} value={l.id}>{l.name} ({l.count})</option>)}</select><Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}><Upload className="size-4" /> Importer CSV / TXT</Button></span><input ref={fileInput} type="file" aria-label="Importer des contacts" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) void onFile(file); e.target.value = ""; }} /></div>
          {contacts.length > 0 && <div className="max-h-48 overflow-auto border rounded-lg"><table className="w-full text-left text-xs"><thead><tr>{fields.map((key) => <th className="p-2 font-medium" key={key}>{key}</th>)}</tr></thead><tbody>{recipients.slice(0, 5).map((c) => <tr key={c.email} className="border-t">{fields.map((key) => <td className="max-w-48 truncate p-2" key={key}>{key === "EMAIL" ? c.email : key === "NOM" ? c.nom : key === "PRENOM" ? c.prenom : c.champs[key] || "—"}</td>)}</tr>)}</tbody></table></div>}
          {missing.length > 0 && <p role="alert" className="text-sm text-destructive">Valeurs manquantes pour certains contacts : {missing.map((key) => `{${key}}`).join(", ")}. Complétez votre CSV ou retirez ces champs avant l’envoi.</p>}
        </div>
        <div className="flex flex-wrap gap-2"><Button variant="secondary" disabled={busy} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Enregistrer en brouillon</Button><Button disabled={!ready || busy || mg.data?.configured === false} onClick={() => confirm(`Envoyer cet email à ${recipients.length} destinataires ?`) && launch.mutate()}>{launch.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Lancer la diffusion</Button></div>
      </fieldset>
      <p role="status" className="text-xs text-muted-foreground">{saved ? "Configuration enregistrée" : "Modifications non enregistrées"}</p>
      <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row"><Input aria-label="Adresse de test" type="email" value={f.testTo} onChange={(e) => update("testTo", e.target.value)} placeholder="Adresse de test" /><Button variant="outline" disabled={testM.isPending || busy || !f.fromEmail || !f.fromName || !f.testTo || missingFields(content, selected ? [selected] : [{ email: "", nom: "", prenom: "", champs: {} }]).length > 0} onClick={() => testM.mutate()}>Envoyer un test</Button></div>
      <Button variant="ghost" asChild><Link to="/guny/campaign/$id" params={{ id: campaign.id }}>Retour à la campagne</Link></Button>
      <Button variant="outline" asChild><Link to="/guny/diffusion"><CalendarClock className="size-4" />Planifications et scénarios</Link></Button>
    </div>
    <section className="min-w-0 lg:sticky lg:top-24 lg:self-start">
      {recipients.length > 0 && <div className="mb-3 space-y-1"><Label htmlFor="preview-contact">Aperçu pour</Label><select id="preview-contact" className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={preview < recipients.length ? preview : 0} onChange={(e) => setPreview(Number(e.target.value))}>{recipients.map((c, i) => <option key={c.email} value={i}>{[c.prenom, c.nom].filter(Boolean).join(" ") || c.email} — {c.email}</option>)}</select></div>}
      <div className="mb-2 border-b pb-3 text-sm"><div className="break-words font-medium">{f.fromName || "Expéditeur"} <span className="text-muted-foreground">&lt;{f.fromEmail || "…"}&gt;</span></div><div className="break-words">{personalize(f.subject || "Objet de l’email", selected)}</div><div className="break-words text-muted-foreground">{personalize(f.preheader, selected)}</div></div>
      <iframe title="Aperçu de l’email personnalisé" sandbox="" srcDoc={personalize(html, selected, true)} className="h-[650px] w-full rounded-lg border bg-card" />
    </section>
  </div>;
}
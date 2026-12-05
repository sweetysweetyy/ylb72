import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUpRight, Link2, LoaderCircle, Plus, Unlink } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { PrimaryButton, RoundButton, SecondaryButton, SectionTitle } from "./kit";
import { linkApps } from "@/bizcontacts/lib/link-registry";
import { contactLinksQuery } from "@/bizcontacts/lib/link-queries";
import { addContactLink, openContactLink, removeContactLink, searchLinkTargets } from "@/bizcontacts/lib/links.functions";
import { cn } from "@/lib/utils";

const inputClass = "w-full h-11 rounded-lg border border-biz-line bg-biz-ink px-3 text-[14px] text-biz-cream outline-none focus:border-biz-gold";
const message = (error: unknown) => error instanceof Error ? error.message : "Opération impossible.";

export function ContactLinks({ contactId }: { contactId: string }) {
  const qc = useQueryClient();
  const linksQuery = useQuery(contactLinksQuery(contactId));
  const links = linksQuery.data ?? [];
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [visible, setVisible] = useState(10);
  const [busy, setBusy] = useState("");
  const remove = useServerFn(removeContactLink);
  const visit = useServerFn(openContactLink);
  const filtered = filter ? links.filter((item) => item.app_slug === filter) : links;
  const groups = linkApps.flatMap((app) => {
    const records = links.filter((item) => item.app_slug === app.slug);
    return records.length ? [{ app, count: records.filter((item) => item.target_table !== "__app__").length }] : [];
  });

  async function removeLink(linkId: string) {
    if (!window.confirm("Retirer cette liaison du contact ? L’élément d’origine sera conservé.")) return;
    setBusy(linkId);
    try {
      await remove({ data: { contactId, linkId } });
      await qc.invalidateQueries({ queryKey: ["biz-links", contactId] });
      toast.success("Liaison retirée.");
    } catch (error) { toast.error(message(error)); }
    finally { setBusy(""); }
  }

  async function visitLink(linkId: string) {
    setBusy(linkId);
    try {
      const result = await visit({ data: { contactId, linkId } });
      window.location.assign(result.href);
    } catch (error) { toast.error(message(error)); setBusy(""); }
  }

  return (
    <section className="mt-6 border-y border-biz-line py-5" aria-label="Liaisons du Laboratoire">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>Laboratoire · {groups.length} application{groups.length > 1 ? "s" : ""}</SectionTitle>
        <SecondaryButton type="button" onClick={() => setOpen(true)} className="h-9 rounded-lg"><Plus size={15} /> Associer</SecondaryButton>
      </div>
      {linksQuery.isPending ? <p className="mt-4 flex items-center gap-2 text-biz-mute text-[13px]"><LoaderCircle size={16} className="animate-spin" /> Chargement…</p>
        : linksQuery.isError ? <div className="mt-4 flex flex-wrap items-center gap-3"><p role="alert" className="text-[13px] text-biz-mute">{message(linksQuery.error)}</p><SecondaryButton type="button" onClick={() => void linksQuery.refetch()} className="h-9">Réessayer</SecondaryButton></div>
        : links.length === 0 ? <p className="mt-4 text-[14px] text-biz-mute">Aucune liaison pour ce contact.</p>
        : <>
          <div className="mt-4 flex flex-wrap gap-2" aria-label="Applications liées">
            {groups.map(({ app, count }) => <SecondaryButton key={app.slug} type="button" aria-pressed={filter === app.slug} onClick={() => { setFilter(filter === app.slug ? "" : app.slug); setVisible(10); }} className={cn("h-auto min-h-10 rounded-lg px-3 py-2 text-left border-biz-line max-w-full", filter === app.slug && "bg-biz-gold/10 border-biz-gold")}>
              <Link2 size={14} className="shrink-0" /><span className="break-words">{app.name}</span>{count > 0 && <span className="font-biz-mono text-biz-signal">{count}</span>}
            </SecondaryButton>)}
          </div>
          <div className="mt-4 divide-y divide-biz-line">
            {filtered.slice(0, visible).map((link) => {
              const app = linkApps.find((item) => item.slug === link.app_slug);
              const type = app?.targets.find((target) => target.table === link.target_table);
              return <div key={link.id} className="flex items-center gap-3 py-3 min-w-0">
                <Link2 size={16} className="text-biz-gold shrink-0" />
                <div className="min-w-0 flex-1"><p className="text-[14px] text-biz-cream break-words">{link.label}</p><p className="mt-1 text-[12px] text-biz-mute">{app?.name ?? link.app_slug} · {type?.name ?? "Application"}</p></div>
                <RoundButton label={`Ouvrir ${link.label}`} disabled={busy !== ""} onClick={() => void visitLink(link.id)}>{busy === link.id ? <LoaderCircle size={16} className="animate-spin" /> : <ArrowUpRight size={16} />}</RoundButton>
                <RoundButton label={`Dissocier ${link.label}`} disabled={busy !== ""} onClick={() => void removeLink(link.id)}><Unlink size={15} /></RoundButton>
              </div>;
            })}
          </div>
          {filtered.length > visible && <SecondaryButton type="button" className="mt-3 h-9" onClick={() => setVisible((count) => count + 10)}>Voir plus ({filtered.length - visible})</SecondaryButton>}
        </>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-biz-panel border-biz-line text-biz-cream max-w-lg max-h-[85dvh] overflow-y-auto rounded-lg">
          <DialogTitle>Associer au Laboratoire</DialogTitle>
          <DialogDescription className="text-biz-mute">{linkApps.length} applications</DialogDescription>
          {open && <LinkPicker contactId={contactId} onAdded={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function LinkPicker({ contactId, onAdded }: { contactId: string; onAdded: () => void }) {
  const [slug, setSlug] = useState(linkApps[0]?.slug ?? "");
  const [table, setTable] = useState("__app__");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState("");
  const [saving, setSaving] = useState(false);
  const qc = useQueryClient();
  const add = useServerFn(addContactLink);
  const fetchTargets = useServerFn(searchLinkTargets);
  const app = linkApps.find((item) => item.slug === slug);
  useEffect(() => { const timer = setTimeout(() => { setDebounced(search); setPage(0); setSelected(""); }, 250); return () => clearTimeout(timer); }, [search]);
  const targets = useQuery({
    queryKey: ["biz-link-targets", contactId, slug, table, debounced, page],
    queryFn: () => fetchTargets({ data: { contactId, appSlug: slug, table, search: debounced, page } }),
    enabled: table !== "__app__",
    retry: false,
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const result = await add({ data: { contactId, appSlug: slug, table, ...(table !== "__app__" ? { targetId: selected } : {}) } });
      await qc.invalidateQueries({ queryKey: ["biz-links", contactId] });
      toast.success(result.added ? "Liaison ajoutée." : "Cet élément est déjà associé.");
      onAdded();
    } catch (error) { toast.error(message(error)); }
    finally { setSaving(false); }
  }

  return <form onSubmit={submit} className="space-y-4">
    <label className="block space-y-1.5 text-[13px] text-biz-mute">Application
      <select aria-label="Application" className={inputClass} value={slug} disabled={saving} onChange={(e) => { setSlug(e.target.value); setTable("__app__"); setSearch(""); setPage(0); setSelected(""); }}>
        {linkApps.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
      </select>
    </label>
    <label className="block space-y-1.5 text-[13px] text-biz-mute">Liaison
      <select aria-label="Liaison" className={inputClass} value={table} disabled={saving} onChange={(e) => { setTable(e.target.value); setSearch(""); setPage(0); setSelected(""); }}>
        <option value="__app__">Application uniquement</option>
        {app?.targets.map((target) => <option key={target.table} value={target.table}>{target.name}</option>)}
      </select>
    </label>
    {table !== "__app__" && <>
      <input aria-label="Rechercher un élément" className={inputClass} placeholder="Rechercher un élément…" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={120} />
      {targets.isPending || targets.isFetching ? <p className="text-biz-mute text-[13px]">Chargement…</p> : targets.isError ? <p role="alert" className="text-biz-mute text-[13px]">{message(targets.error)}</p> : <>
        <div className="max-h-56 overflow-y-auto divide-y divide-biz-line" role="radiogroup" aria-label="Éléments disponibles">
          {targets.data.items.length === 0 ? <p className="py-3 text-[13px] text-biz-mute">Aucun élément trouvé.</p> : targets.data.items.map((item) => <label key={item.id} className="flex items-center gap-3 py-3 text-[14px] cursor-pointer min-w-0"><input type="radio" name="target" value={item.id} checked={selected === item.id} onChange={() => setSelected(item.id)} disabled={saving} className="accent-biz-gold shrink-0" /><span className="break-words min-w-0">{item.label}</span></label>)}
        </div>
        {(page > 0 || targets.data.hasMore) && <div className="flex items-center justify-between gap-2"><SecondaryButton type="button" className="h-8" disabled={page === 0} onClick={() => { setPage((value) => value - 1); setSelected(""); }}>Précédent</SecondaryButton><span className="text-[12px] text-biz-mute">{page + 1}</span><SecondaryButton type="button" className="h-8" disabled={!targets.data.hasMore} onClick={() => { setPage((value) => value + 1); setSelected(""); }}>Suivant</SecondaryButton></div>}
      </>}
    </>}
    <PrimaryButton type="submit" disabled={saving || (table !== "__app__" && (!selected || targets.isFetching || search !== debounced))} className="w-full rounded-lg h-11">{saving ? <LoaderCircle size={16} className="animate-spin" /> : <Link2 size={16} />} Associer</PrimaryButton>
  </form>;
}
import { useMemo, useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { applyRow, parseCSV, templateVariables } from "@/yxel/lib/bulk";
import type { DesignDoc } from "@/yxel/lib/design-types";
import { ArtboardThumb, captureZip } from "./ArtboardThumb";

const MAX_ROWS = 100;

export function BulkCsvDialog({ open, onOpenChange, doc, name }: { open: boolean; onOpenChange: (o: boolean) => void; doc: DesignDoc; name: string }) {
  const [csv, setCsv] = useState<{ headers: string[]; rows: Record<string, string>[] } | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const refs = useRef<Array<HTMLDivElement | null>>([]);
  const vars = useMemo(() => (open ? templateVariables(doc) : []), [open, doc]);

  async function onFile(file: File) {
    const parsed = parseCSV(await file.text());
    if (!parsed.headers.length || !parsed.rows.length) { toast.error("Le fichier CSV est vide."); return; }
    if (parsed.rows.length > MAX_ROWS) toast.message(`Seules les ${MAX_ROWS} premières lignes seront utilisées.`);
    setCsv({ headers: parsed.headers, rows: parsed.rows.slice(0, MAX_ROWS) });
    setMapping(Object.fromEntries(vars.map((v) => [v, parsed.headers.find((h) => h.toLowerCase() === v.toLowerCase()) ?? ""])));
  }

  const docs = useMemo(() => {
    if (!csv) return [];
    return csv.rows.map((r) => applyRow(doc, Object.fromEntries(vars.filter((v) => mapping[v]).map((v) => [v, r[mapping[v] ?? ""] ?? ""]))));
  }, [csv, doc, vars, mapping]);

  async function download() {
    setBusy(true);
    try {
      await captureZip(docs.map((d, i) => ({ name: `${slug(name)}-${String(i + 1).padStart(3, "0")}.png`, node: refs.current[i] ?? null, doc: d })), `${slug(name)}-serie.zip`);
    } catch { toast.error("L'export a échoué. Réessayez."); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setCsv(null); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Génération en masse par CSV</DialogTitle>
          <DialogDescription>
            Écrivez des variables comme {"{{nom}}"} ou {"{{prix}}"} dans vos textes (ou nommez un calque image {"{{photo}}"}), puis importez votre catalogue.
          </DialogDescription>
        </DialogHeader>
        {vars.length === 0 && <p className="rounded-lg bg-secondary p-3 text-sm text-muted-foreground">Aucune variable {"{{…}}"} trouvée dans ce design.</p>}
        <label
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) void onFile(f); }}
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 text-sm text-muted-foreground ${drag ? "border-accent bg-accent/5" : ""}`}
        >
          <FileSpreadsheet className="size-6" />
          {csv ? `${csv.rows.length} ligne(s) chargée(s) — cliquez pour changer de fichier` : "Glissez un fichier .csv ici ou cliquez pour choisir"}
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }} />
        </label>
        {csv && vars.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {vars.map((v) => (
              <label key={v} className="flex items-center justify-between gap-2 text-sm">
                <code className="rounded bg-secondary px-1.5 py-0.5">{`{{${v}}}`}</code>
                <select value={mapping[v] ?? ""} onChange={(e) => setMapping((m) => ({ ...m, [v]: e.target.value }))} className="h-8 min-w-0 flex-1 rounded-lg border bg-background px-1">
                  <option value="">— non utilisé —</option>
                  {csv.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </label>
            ))}
          </div>
        )}
        {docs.length > 0 && (
          <div className="flex flex-wrap gap-3 rounded-xl bg-secondary/50 p-3">
            {docs.map((d, i) => <ArtboardThumb key={i} ref={(n) => { refs.current[i] = n; }} doc={d} box={130} />)}
          </div>
        )}
        <div className="flex justify-end">
          <Button disabled={!docs.length || busy} onClick={download}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Télécharger {docs.length || ""} visuel(s) (.zip)
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const slug = (s: string) => (s || "design").replace(/[^\w-]+/g, "-");

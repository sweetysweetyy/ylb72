import type { ReactNode } from "react";
import { Download, GripHorizontal, Wand2, ImageIcon, Copy } from "lucide-react";
import { toast } from "sonner";
import type { BrandKit, RefineTarget } from "@/dnamuse/lib/kit";

export function sanitizeSvg(svg: string) {
  return (svg || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+\s*=\s*(["']).*?\1/gi, "")
    .replace(/(href|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, "");
}

export function download(name: string, content: string | Blob, type = "text/plain") {
  const blob = typeof content === "string" ? new Blob([content], { type }) : content;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function svgToPng(svg: string, size = 1024): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  const ratio = (img.width || 1) / (img.height || 1);
  const c = document.createElement("canvas");
  c.width = ratio >= 1 ? size : size * ratio;
  c.height = ratio >= 1 ? size / ratio : size;
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
}

export function Card({
  title, step, onDrag, onRefine, children, actions, accent,
}: {
  title: string; step: string; onDrag: (e: React.PointerEvent) => void; onRefine?: () => void;
  children: ReactNode; actions?: ReactNode; accent?: boolean;
}) {
  return (
    <section className={`dna-glass rounded-3xl ${accent ? "dna-holo-ring" : ""}`}>
      <header onPointerDown={onDrag} className="flex cursor-grab items-center gap-2 border-b px-5 py-3 active:cursor-grabbing">
        <span className="font-mono text-[10px] text-muted-foreground">{step}</span>
        <h3 className="text-sm font-medium tracking-tight">{title}</h3>
        <div className="ml-auto flex items-center gap-1">
          {actions}
          {onRefine && (
            <button onClick={onRefine} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground" title="Affiner">
              <Wand2 className="size-3.5" />
            </button>
          )}
          <GripHorizontal className="size-4 text-muted-foreground/60" />
        </div>
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

const Label = ({ children }: { children: ReactNode }) => (
  <p className="mb-1.5 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{children}</p>
);
const Chips = ({ items }: { items: string[] }) => (
  <div className="flex flex-wrap gap-1.5">
    {items.map((v) => <span key={v} className="rounded-full border bg-secondary px-2.5 py-1 text-xs">{v}</span>)}
  </div>
);

type P = { kit: BrandKit; onDrag: (e: React.PointerEvent) => void; refine: (t: RefineTarget) => void };

export function BriefCard({ brief, onDrag }: { brief: string; onDrag: (e: React.PointerEvent) => void }) {
  return (
    <Card title="Brief" step="01" onDrag={onDrag}>
      <p data-scroll className="max-h-48 overflow-auto text-sm leading-relaxed text-muted-foreground whitespace-pre-wrap">{brief || "—"}</p>
    </Card>
  );
}

export function AnalysisCard({ kit, onDrag, refine }: P) {
  const a = kit.analysis;
  return (
    <Card title="Stratégie" step="02" onDrag={onDrag} onRefine={() => refine("analysis")}>
      <div className="space-y-4 text-sm">
        <div><Label>Secteur</Label><p>{a.sector}</p></div>
        <div><Label>Cible</Label><p className="text-muted-foreground">{a.audience}</p></div>
        <div><Label>Positionnement</Label><p className="text-muted-foreground">{a.positioning}</p></div>
        <div><Label>Promesse</Label><p className="font-serif text-xl italic">“{a.promise}”</p></div>
        <div><Label>Valeurs</Label><Chips items={a.values} /></div>
        <div><Label>Personnalité</Label><Chips items={a.personality} /></div>
      </div>
    </Card>
  );
}

export function LogoCard({ kit, onDrag, refine }: P) {
  const primary = sanitizeSvg(kit.logo.svg_primary);
  const mark = sanitizeSvg(kit.logo.svg_mark);
  const dark = kit.palette.find((p) => /fonc|dark/i.test(p.role))?.hex ?? "#111111";
  const light = kit.palette.find((p) => /clair|light/i.test(p.role))?.hex ?? "#f7f7f5";
  const svgBox = "[&_svg]:h-full [&_svg]:w-full";
  return (
    <Card title="Logo" step="03" accent onDrag={onDrag} onRefine={() => refine("logo")}
      actions={
        <>
          <button onClick={() => download(`${kit.name}-logo.svg`, primary, "image/svg+xml")} className="rounded-full px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent">SVG</button>
          <button onClick={async () => download(`${kit.name}-logo.png`, await svgToPng(primary, 2048))} className="rounded-full px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent">PNG</button>
        </>
      }>
      <div className={`flex h-56 items-center justify-center rounded-2xl p-8 ${svgBox}`} style={{ background: light }} dangerouslySetInnerHTML={{ __html: primary }} />
      <div className="mt-3 grid grid-cols-3 gap-3">
        <div className={`flex h-28 items-center justify-center rounded-2xl p-5 ${svgBox}`} style={{ background: dark }} dangerouslySetInnerHTML={{ __html: primary }} />
        <div className={`flex h-28 items-center justify-center rounded-2xl p-6 ${svgBox}`} style={{ background: light }} dangerouslySetInnerHTML={{ __html: mark }} />
        <div className={`flex h-28 items-center justify-center rounded-2xl p-6 ${svgBox}`} style={{ background: kit.palette[0]?.hex }} dangerouslySetInnerHTML={{ __html: mark }} />
      </div>
      <p className="mt-4 text-sm text-muted-foreground">{kit.logo.concept}</p>
      <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
        <div><Label>Zone de protection</Label><p>{kit.logo.clear_space}</p></div>
        <div><Label>Taille minimale</Label><p>{kit.logo.min_size}</p></div>
      </div>
    </Card>
  );
}

export function PaletteCard({ kit, onDrag, refine }: P) {
  return (
    <Card title="Couleurs" step="04" onDrag={onDrag} onRefine={() => refine("palette")}>
      <div className="flex h-24 overflow-hidden rounded-2xl">
        {kit.palette.map((c) => <div key={c.hex + c.name} className="flex-1" style={{ background: c.hex }} />)}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {kit.palette.map((c) => (
          <button key={c.hex + c.name} onClick={() => { navigator.clipboard.writeText(c.hex); toast.success(`${c.hex} copié`); }}
            className="flex items-start gap-3 rounded-xl border bg-secondary/50 p-2.5 text-left hover:bg-secondary">
            <span className="mt-0.5 size-8 shrink-0 rounded-lg border" style={{ background: c.hex }} />
            <span className="min-w-0">
              <span className="block truncate text-sm">{c.name}</span>
              <span className="block font-mono text-[11px] text-muted-foreground">{c.hex.toUpperCase()} · {c.role}</span>
              <span className="block text-[11px] text-muted-foreground/80">{c.usage}</span>
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}

export function TypographyCard({ kit, onDrag, refine }: P) {
  const t = kit.typography;
  return (
    <Card title="Typographie" step="05" onDrag={onDrag} onRefine={() => refine("typography")}>
      <div className="space-y-5">
        <div>
          <Label>Titres · {t.heading.family} · {t.heading.weights}</Label>
          <p className="text-5xl leading-none" style={{ fontFamily: `'${t.heading.family}'` }}>Aa {kit.name}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t.heading.usage}</p>
        </div>
        <div>
          <Label>Texte · {t.body.family} · {t.body.weights}</Label>
          <p className="text-sm leading-relaxed" style={{ fontFamily: `'${t.body.family}'` }}>{kit.tagline}. Une typographie lisible qui porte le message de la marque au quotidien.</p>
          <p className="mt-1 text-xs text-muted-foreground">{t.body.usage}</p>
        </div>
        <div><Label>Échelle</Label>
          <ul className="space-y-1 font-mono text-[11px] text-muted-foreground">{t.scale.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
      </div>
    </Card>
  );
}

export function VoiceCard({ kit, onDrag, refine }: P) {
  const v = kit.voice;
  return (
    <Card title="Ton de voix" step="06" onDrag={onDrag} onRefine={() => refine("voice")}>
      <p className="text-sm">{v.tone}</p>
      <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
        <div><Label>À faire</Label><ul className="space-y-1">{v.do.map((x) => <li key={x}>✓ {x}</li>)}</ul></div>
        <div><Label>À éviter</Label><ul className="space-y-1 text-muted-foreground">{v.dont.map((x) => <li key={x}>✕ {x}</li>)}</ul></div>
      </div>
      <div className="mt-4 space-y-2"><Label>Exemples</Label>
        {v.sample_lines.map((s) => <p key={s} className="font-serif rounded-xl border bg-secondary/50 px-3 py-2 text-lg italic">“{s}”</p>)}
      </div>
    </Card>
  );
}

export function ImageryCard({ kit, onDrag, refine, onGenerate, busy }: P & { onGenerate: () => void; busy: boolean }) {
  return (
    <Card title="Univers visuel" step="07" onDrag={onDrag} onRefine={() => refine("imagery")}>
      <div className={`flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl border bg-secondary/40 ${busy ? "dna-thinking-bar" : ""}`}>
        {kit.imagery.image_url ? (
          <img src={kit.imagery.image_url} alt={`Moodboard ${kit.name}`} className="h-full w-full object-cover" draggable={false} />
        ) : (
          <button onClick={onGenerate} disabled={busy} className="flex items-center gap-2 rounded-full border bg-secondary px-4 py-2 text-xs hover:bg-accent disabled:opacity-50">
            <ImageIcon className="size-3.5" /> {busy ? "Génération…" : "Générer le moodboard"}
          </button>
        )}
      </div>
      {kit.imagery.image_url && (
        <button onClick={onGenerate} disabled={busy} className="mt-2 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50">
          {busy ? "Génération…" : "↻ Régénérer l'image"}
        </button>
      )}
      <p className="mt-3 text-sm text-muted-foreground">{kit.imagery.style}</p>
      <div className="mt-3"><Chips items={kit.analysis.keywords} /></div>
    </Card>
  );
}

export function ApplicationsCard({ kit, onDrag }: Omit<P, "refine">) {
  const [p, s] = [kit.palette[0]?.hex ?? "#111", kit.palette[1]?.hex ?? "#666"];
  const light = kit.palette.find((x) => /clair|light/i.test(x.role))?.hex ?? "#fafafa";
  const dark = kit.palette.find((x) => /fonc|dark/i.test(x.role))?.hex ?? "#111";
  const mark = sanitizeSvg(kit.logo.svg_mark);
  const box = "[&_svg]:h-full [&_svg]:w-full";
  return (
    <Card title="Applications" step="08" onDrag={onDrag}>
      <div className="space-y-3">
        <div className="relative aspect-[1.75] overflow-hidden rounded-xl p-5 shadow-lg" style={{ background: light, color: dark, fontFamily: `'${kit.typography.body.family}'` }}>
          <div className={`size-10 ${box}`} dangerouslySetInnerHTML={{ __html: mark }} />
          <div className="absolute bottom-4 left-5 text-[11px] leading-tight">
            <p className="text-sm font-semibold" style={{ fontFamily: `'${kit.typography.heading.family}'` }}>Camille Martin</p>
            <p style={{ color: s }}>Fondatrice · {kit.name}</p>
          </div>
          <div className="absolute top-0 right-0 h-full w-2" style={{ background: p }} />
        </div>
        <div className="grid grid-cols-[auto_1fr] gap-3">
          <div className={`flex size-20 items-center justify-center rounded-full p-4 ${box}`} style={{ background: p }} dangerouslySetInnerHTML={{ __html: mark }} />
          <div className="rounded-xl p-3" style={{ background: dark, color: light }}>
            <p className="text-sm" style={{ fontFamily: `'${kit.typography.heading.family}'` }}>{kit.name}</p>
            <p className="text-[11px] opacity-70">{kit.tagline}</p>
            <span className="mt-2 inline-block rounded-full px-3 py-1 text-[10px]" style={{ background: p, color: light }}>Découvrir</span>
          </div>
        </div>
      </div>
    </Card>
  );
}

export function ExportCard({ kit, onDrag }: Omit<P, "refine">) {
  const css = `:root {\n${kit.palette.map((c) => `  --brand-${c.role.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-")}: ${c.hex};`).join("\n")}\n  --font-heading: '${kit.typography.heading.family}', sans-serif;\n  --font-body: '${kit.typography.body.family}', sans-serif;\n}\n`;
  const md = `# ${kit.name} — Charte de marque\n\n> ${kit.tagline}\n\n## Stratégie\n- Secteur : ${kit.analysis.sector}\n- Cible : ${kit.analysis.audience}\n- Positionnement : ${kit.analysis.positioning}\n- Promesse : ${kit.analysis.promise}\n- Valeurs : ${kit.analysis.values.join(", ")}\n- Personnalité : ${kit.analysis.personality.join(", ")}\n\n## Logo\n${kit.logo.concept}\n- Zone de protection : ${kit.logo.clear_space}\n- Taille minimale : ${kit.logo.min_size}\n\n## Couleurs\n${kit.palette.map((c) => `- **${c.name}** ${c.hex} — ${c.role} : ${c.usage}`).join("\n")}\n\n## Typographie\n- Titres : ${kit.typography.heading.family} (${kit.typography.heading.weights}) — ${kit.typography.heading.usage}\n- Texte : ${kit.typography.body.family} (${kit.typography.body.weights}) — ${kit.typography.body.usage}\n${kit.typography.scale.map((s) => `  - ${s}`).join("\n")}\n\n## Ton de voix\n${kit.voice.tone}\n\nÀ faire :\n${kit.voice.do.map((x) => `- ${x}`).join("\n")}\n\nÀ éviter :\n${kit.voice.dont.map((x) => `- ${x}`).join("\n")}\n`;
  const slug = kit.name.toLowerCase().replace(/\s+/g, "-");
  const rows: [string, () => void][] = [
    ["Logo principal (SVG)", () => download(`${slug}-logo.svg`, sanitizeSvg(kit.logo.svg_primary), "image/svg+xml")],
    ["Symbole (SVG)", () => download(`${slug}-symbole.svg`, sanitizeSvg(kit.logo.svg_mark), "image/svg+xml")],
    ["Symbole (PNG 1024)", async () => download(`${slug}-symbole.png`, await svgToPng(sanitizeSvg(kit.logo.svg_mark)))],
    ["Variables CSS", () => download(`${slug}-tokens.css`, css, "text/css")],
    ["Charte (Markdown)", () => download(`${slug}-charte.md`, md, "text/markdown")],
    ["Kit complet (JSON)", () => download(`${slug}-kit.json`, JSON.stringify(kit, null, 2), "application/json")],
  ];
  return (
    <Card title="Export" step="09" onDrag={onDrag}
      actions={<button onClick={() => { navigator.clipboard.writeText(css); toast.success("Variables CSS copiées"); }} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent" title="Copier CSS"><Copy className="size-3.5" /></button>}>
      <div className="space-y-1.5">
        {rows.map(([label, fn]) => (
          <button key={label} onClick={fn} className="flex w-full items-center justify-between rounded-xl border bg-secondary/50 px-3 py-2 text-xs hover:bg-secondary">
            <span>{label}</span>
            <Download className="size-3.5 text-muted-foreground" />
          </button>
        ))}
      </div>
    </Card>
  );
}
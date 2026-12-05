import { safeUrl, type Block, type EmailDesign } from "@/guny/lib/email-design";
import { FreeEmailCanvas } from "./FreeEmailCanvas";

function BlockView({ b, d }: { b: Block; d: EmailDesign }) {
  const base = { padding: `${b.padding}px 32px`, background: b.bgColor || "transparent", color: b.textColor, fontSize: b.fontSize, textAlign: b.align, fontFamily: d.fontFamily, lineHeight: 1.5, whiteSpace: "pre-wrap" as const };
  switch (b.type) {
    case "html": return null;
    case "header": case "heading": return <div style={{ ...base, fontWeight: 700 }}>{b.text}</div>;
    case "text": case "footer": return <div style={base}>{b.text}</div>;
    case "image": return <div style={{ padding: `${b.padding}px 0` }}><img src={safeUrl(b.imageUrl)} alt={b.text} style={{ display: "block", width: "100%" }} /></div>;
    case "button": return <div style={{ padding: base.padding, textAlign: b.align }}><span style={{ display: "inline-block", background: b.bgColor || d.accentColor, color: b.textColor, fontWeight: 700, fontSize: b.fontSize, padding: "14px 28px", borderRadius: 6, fontFamily: d.fontFamily }}>{b.text}</span></div>;
    case "divider": return <div style={{ padding: base.padding }}><hr style={{ border: 0, borderTop: `1px solid ${b.textColor}` }} /></div>;
    case "spacer": return <div style={{ height: b.padding }} />;
  }
}

export function EmailCanvas({ design, selected, onSelect }: { design: EmailDesign; selected?: string | null; onSelect?: (id: string | null) => void }) {
  if (design.blocks.some(b => b.type === "html")) return <FreeEmailCanvas design={design} {...(selected !== undefined ? { selected } : {})} {...(onSelect ? { onSelect } : {})} />;
  return (
    <div className="rounded-2xl bg-canvas p-3 sm:p-6" style={{ background: design.backgroundColor }} onClick={() => onSelect?.(null)}>
      <div className="mx-auto max-w-[600px] overflow-hidden rounded-lg" style={{ background: design.contentBackground }}>
        {design.blocks.map((b) => (
          <div key={b.id} onClick={(e) => { if (!onSelect) return; e.stopPropagation(); onSelect(b.id); }}
            className={onSelect ? `cursor-pointer outline-offset-[-2px] ${selected === b.id ? "outline-2 outline-primary outline-dashed" : "hover:outline-1 hover:outline-primary/60 hover:outline-dashed"}` : ""}>
            <BlockView b={b} d={design} />
          </div>
        ))}
      </div>
    </div>
  );
}

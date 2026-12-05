import { forwardRef } from "react";
import type { DesignDoc } from "@/yxel/lib/design-types";
import { DesignCanvas } from "./DesignCanvas";

/** Scaled, non-interactive preview of a design. `ref` points at the full-size canvas (for PNG capture). */
export const ArtboardThumb = forwardRef<HTMLDivElement, { doc: DesignDoc; box: number }>(function ArtboardThumb({ doc, box }, ref) {
  const s = Math.min(box / doc.width, box / doc.height);
  return (
    <div className="pointer-events-none relative shrink-0 overflow-hidden rounded-lg border shadow-sm" style={{ width: doc.width * s, height: doc.height * s }}>
      <div style={{ transform: `scale(${s})`, transformOrigin: "0 0", width: doc.width, height: doc.height }}>
        <DesignCanvas ref={ref} {...doc} />
      </div>
    </div>
  );
});

export async function captureZip(nodes: Array<{ name: string; node: HTMLElement | null; doc: DesignDoc }>, zipName: string) {
  const { toPng } = await import("html-to-image");
  const { createZip, dataUrlToBytes } = await import("@/yxel/lib/zip");
  const files: Array<{ name: string; data: Uint8Array }> = [];
  for (const n of nodes) {
    if (!n.node) continue;
    const url = await toPng(n.node, { pixelRatio: 1, width: n.doc.width, height: n.doc.height, cacheBust: true, style: { transform: "none" } });
    files.push({ name: n.name, data: dataUrlToBytes(url) });
  }
  const blob = createZip(files);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = zipName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

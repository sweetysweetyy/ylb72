import { useEffect, useMemo, useRef } from "react";
import { blockHtml, renderEmailHtml, type EmailDesign } from "@/guny/lib/email-design";
import { cleanEmailSection } from "@/guny/lib/email-html";
import type { SelectedElement } from "@/guny/lib/email-assets";

const EDITOR_SCRIPT = `<script>
const send = data => parent.postMessage({ channel:'mailcraft-editor', ...data }, '*');
document.addEventListener('click', e => {
  const section = e.target.closest('[data-section]');
  if (!section) return;
  e.preventDefault();
  send({type:'select',id:section.dataset.section});
  const image = e.target.closest('img'), link = e.target.closest('a');
  if(image) send({type:'element',id:section.dataset.section,kind:'image',index:Array.from(section.querySelectorAll('img')).indexOf(image),url:image.src,text:image.alt});
  else if(link) send({type:'element',id:section.dataset.section,kind:'link',index:Array.from(section.querySelectorAll('a')).indexOf(link),url:link.getAttribute('href'),text:link.textContent});
});
document.addEventListener('dblclick', e => {
  const el=e.target.closest('p,h1,h2,h3,h4,span,td,a,li,blockquote');
  if(!el || !el.closest('[data-section]') || el.querySelector('table,img,p,h1,h2,h3,h4,div')) return;
  e.preventDefault(); el.contentEditable='true'; el.focus();
  el.addEventListener('blur', () => {el.removeAttribute('contenteditable'); const section=el.closest('[data-section]'); send({type:'edit',id:section.dataset.section,html:section.innerHTML});}, {once:true});
});
document.addEventListener('paste', e => {if(e.target.isContentEditable){e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));}});
addEventListener('message', e => {if(e.source!==parent || e.data.channel!=='mailcraft-editor')return; if(e.data.type==='selection'){document.querySelectorAll('[data-section]').forEach(el=>{el.style.outline=el.dataset.section===e.data.id?'2px dashed Highlight':'';el.style.outlineOffset='-2px';});}});
</script>`;

export function FreeEmailCanvas({ design, selected, onSelect, onChange, onElement }: { design: EmailDesign; selected?: string | null; onSelect?: (id: string | null) => void; onChange?: (d: EmailDesign) => void; onElement?: (element: SelectedElement) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const interactive = Boolean(onSelect || onChange);
  const document = useMemo(() => {
    let html = renderEmailHtml(design);
    if (!interactive) return html;
    for (const b of design.blocks) {
      const original = blockHtml(b, design);
      html = html.replace(original, original.replace(/<td(?=[ >])/, `<td data-section="${b.id.replace(/[^\w-]/g, "")}"`));
    }
    return html.replace("</body>", `${EDITOR_SCRIPT}</body>`);
  }, [design, interactive]);
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.data?.channel !== "mailcraft-editor") return;
      const value = event.data;
      if (typeof value.id !== "string" || !design.blocks.some(b => b.id === value.id)) return;
      if (value.type === "select") onSelect?.(value.id);
      if (value.type === "edit" && typeof value.html === "string" && value.html.length <= 100000) {
        onChange?.({ ...design, blocks: design.blocks.map(b => b.id === value.id && b.type === "html" ? { ...b, html: cleanEmailSection(value.html) } : b) });
      }
      if (value.type === "element" && (value.kind === "image" || value.kind === "link") && Number.isInteger(value.index) && value.index >= 0 && typeof value.url === "string") {
        onElement?.({ sectionId: value.id, kind: value.kind, index: value.index, url: value.url, text: typeof value.text === "string" ? value.text : "" });
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [design, onSelect, onChange, onElement]);
  const sendSelection = () => frame.current?.contentWindow?.postMessage({ channel: "mailcraft-editor", type: "selection", id: selected }, "*");
  useEffect(sendSelection, [selected, document]);
  return <iframe ref={frame} title="Aperçu du template sur mesure" sandbox={interactive ? "allow-scripts" : ""} srcDoc={document} onLoad={sendSelection} className="h-[720px] w-full rounded-lg border bg-card" />;
}
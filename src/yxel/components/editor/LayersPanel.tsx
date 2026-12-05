import { ArrowDown, ArrowUp, Circle, Eye, EyeOff, Image, Lock, PanelLeftClose, Square, Type, Unlock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { canEditElement, type DesignElement } from "@/yxel/lib/design-types";

const TYPE_LABELS = { rect: "Rectangle", ellipse: "Cercle", text: "Texte", image: "Image" };
const TYPE_ICONS = { rect: Square, ellipse: Circle, text: Type, image: Image };

export function LayersPanel({ elements, selectedId, onSelect, onUpdate, onReorder, onClose, onLockOthers }: {
  elements: DesignElement[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onUpdate: (id: string, patch: Partial<DesignElement>) => void;
  onReorder: (id: string, direction: 1 | -1) => void;
  onClose: () => void;
  onLockOthers: () => void;
}) {
  return (
    <aside aria-label="Calques" className="absolute bottom-44 left-3 top-32 z-30 flex w-64 max-w-[calc(100vw-84px)] flex-col overflow-hidden rounded-lg border bg-card/95 shadow-island backdrop-blur">
      <div className="flex shrink-0 items-center justify-between border-b px-3 py-2">
        <h2 className="text-sm font-semibold">Calques <span className="text-muted-foreground">{elements.length}</span></h2>
        <Button variant="ghost" size="icon" aria-label="Masquer les calques" title="Masquer les calques" onClick={onClose}><PanelLeftClose /></Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {[...elements].reverse().map((el, i) => {
          const Icon = TYPE_ICONS[el.type];
          const label = el.name || (el.type === "text" ? el.text?.slice(0, 50) : undefined) || `${TYPE_LABELS[el.type]} ${elements.length - i}`;
          return (
            <div key={el.id} className={`border-b px-2 py-2 ${selectedId === el.id ? "bg-accent-soft" : ""}`}>
              <div className="flex items-center gap-1">
                <Button variant="ghost" className={`min-w-0 flex-1 justify-start px-1 ${el.hidden ? "text-muted-foreground" : ""}`} aria-label={`Sélectionner ${label}`} aria-pressed={selectedId === el.id} onClick={() => onSelect(el.id)}>
                  <Icon /><span className="truncate">{label}</span>
                </Button>
                <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`${el.hidden ? "Afficher" : "Masquer"} ${label}`} title={el.hidden ? "Afficher" : "Masquer"} onClick={() => onUpdate(el.id, { hidden: !el.hidden })}>{el.hidden ? <EyeOff /> : <Eye />}</Button>
                <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`${el.locked ? "Déverrouiller" : "Verrouiller"} ${label}`} title={el.locked ? "Déverrouiller" : "Verrouiller"} onClick={() => onUpdate(el.id, { locked: !el.locked })}>{el.locked ? <Lock /> : <Unlock />}</Button>
              </div>
              {selectedId === el.id && (
                <div className="mt-1 flex items-center gap-1">
                  <input aria-label="Nom du calque" value={el.name ?? ""} placeholder={label} onChange={(e) => onUpdate(el.id, { name: e.target.value })} className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-xs" />
                  <Button variant="ghost" size="icon" className="size-8 shrink-0" disabled={!canEditElement(el) || i === 0} aria-label="Monter le calque" title="Monter" onClick={() => onReorder(el.id, 1)}><ArrowUp /></Button>
                  <Button variant="ghost" size="icon" className="size-8 shrink-0" disabled={!canEditElement(el) || i === elements.length - 1} aria-label="Descendre le calque" title="Descendre" onClick={() => onReorder(el.id, -1)}><ArrowDown /></Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {selectedId && <Button variant="ghost" className="m-2 shrink-0 text-xs" onClick={onLockOthers}><Lock />Verrouiller les autres</Button>}
    </aside>
  );
}
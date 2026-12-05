import { useState } from "react";
import { Braces, Plus } from "lucide-react";
import { Button } from "@/guny/components/ui/button";
import { Input } from "@/guny/components/ui/input";
import { fieldKey } from "@/guny/lib/campaign-contacts";

export function DynamicFields({ fields, onInsert }: { fields: string[]; onInsert: (tag: string) => void }) {
  const [custom, setCustom] = useState("");
  return <div className="space-y-2 border-y py-3">
    <h3 className="flex items-center gap-2 text-sm font-medium"><Braces className="size-4" /> Champs dynamiques</h3>
    <div className="flex flex-wrap gap-2">{fields.map((key) => <Button key={key} type="button" variant="outline" size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => onInsert(`{${key}}`)}>{`{${key}}`}</Button>)}</div>
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) { onInsert(`{${fieldKey(custom)}}`); setCustom(""); } }}>
      <Input aria-label="Champ personnalisé" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Champ personnalisé" maxLength={80} />
      <Button type="submit" variant="outline" size="icon" title="Insérer le champ" aria-label="Insérer le champ" disabled={!custom.trim()}><Plus className="size-4" /></Button>
    </form>
  </div>;
}
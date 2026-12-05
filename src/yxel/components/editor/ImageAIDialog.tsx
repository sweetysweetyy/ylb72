import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function ImageAIDialog({ open, onOpenChange, prompt, onPromptChange, pending, error, onGenerate }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prompt: string;
  onPromptChange: (value: string) => void;
  pending: boolean;
  error: string | null;
  onGenerate: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!pending) onOpenChange(value); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle>Image IA</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); onGenerate(); }}>
          <label htmlFor="image-prompt" className="text-sm font-medium">Votre illustration</label>
          <textarea id="image-prompt" value={prompt} onChange={(event) => onPromptChange(event.target.value)} maxLength={1000} disabled={pending} placeholder="Un colibri en papier découpé, vert émeraude et rose…" className="min-h-28 w-full resize-y rounded-md border bg-background p-3 text-sm outline-hidden focus:border-accent" />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={pending || !prompt.trim()}>{pending ? <Loader2 className="animate-spin" /> : <ImagePlus />}{pending ? "Génération en cours…" : "Générer l’image"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
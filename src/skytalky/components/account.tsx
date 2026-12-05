import { useState } from "react";
import { LoaderCircle, LogOut, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Workspace } from "@/skytalky/hooks/use-workspace";
import { Avatar } from "./controls";
import { toast } from "sonner";

export const STATUSES = ["Disponible", "En réunion", "Absent"] as const;

async function compressAvatar(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("Image illisible"));
      img.src = url;
    });
    const size = 160;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const min = Math.min(img.width, img.height) || 1;
    const sx = (img.width - min) / 2;
    const sy = (img.height - min) / 2;
    canvas.getContext("2d")!.drawImage(img, sx, sy, min, min, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function AccountDialog({
  open,
  onOpenChange,
  workspace,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspace: Workspace;
}) {
  const [busy, setBusy] = useState(false);
  const profile = workspace.profiles.find((p) => p.id === workspace.user?.id);
  const [editName, setEditName] = useState("");
  const [status, setStatus] = useState("");
  const [avatar, setAvatar] = useState("");
  const [editing, setEditing] = useState(false);

  async function update(fields: { full_name?: string; status_text?: string | null; avatar_url?: string | null }) {
    if (!workspace.user) return false;
    setBusy(true);
    const { error: err } = await workspace.client.from("skt_profiles").update(fields).eq("id", workspace.user.id);
    setBusy(false);
    if (err) {
      toast.error("Profil non enregistré.");
      return false;
    }
    await workspace.refresh();
    return true;
  }

  async function uploadAvatar(file?: File) {
    if (!file || !workspace.user) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("La photo dépasse 5 Mo.");
      return;
    }
    setBusy(true);
    try {
      setAvatar(await compressAvatar(file));
    } catch {
      toast.error("Photo non traitée. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (await update({ full_name: editName.trim(), status_text: status.trim() || "Disponible", avatar_url: avatar.trim() || null })) {
      setEditing(false);
      toast.success("Profil mis à jour.");
    }
  }

  const statusButtons = (current: string, pick: (s: string) => void) => (
    <div className="auth-tabs status-options">
      {STATUSES.map((s) => (
        <Button key={s} type="button" variant="ghost" className={current === s ? "selected" : ""} onClick={() => pick(s)}>
          {s}
        </Button>
      ))}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="account-dialog">
        <DialogHeader>
          <div className="dialog-emblem">
            <ShieldCheck />
          </div>
          <DialogTitle>Votre profil</DialogTitle>
          <DialogDescription>Votre identité au sein de l’équipe SkyTalky.</DialogDescription>
        </DialogHeader>
        {workspace.user && (
          editing ? (
            <form onSubmit={(e) => void save(e)} className="form-stack">
              <label>
                Nom complet
                <input required maxLength={80} value={editName} onChange={(e) => setEditName(e.target.value)} />
              </label>
              <label>Statut</label>
              {statusButtons(status, setStatus)}
              <label>
                Photo de profil
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  disabled={busy}
                  onChange={(e) => void uploadAvatar(e.target.files?.[0])}
                />
              </label>
              {avatar && (
                <img
                  src={avatar}
                  alt="Aperçu de la photo"
                  className="avatar-preview"
                  width={64}
                  height={64}
                  style={{ borderRadius: "50%", objectFit: "cover" }}
                />
              )}
              <Button disabled={busy} type="submit">
                {busy ? <LoaderCircle className="spin" /> : "Enregistrer"}
              </Button>
            </form>
          ) : (
            <>
              <div className="account-profile">
                <Avatar profile={profile} size="large" presence />
                <div>
                  <strong>{profile?.full_name ?? workspace.user.email}</strong>
                  <p>{profile?.status_text ?? "Disponible"}</p>
                </div>
              </div>
              {statusButtons(profile?.status_text ?? "Disponible", (s) => void update({ status_text: s }))}
              <Button
                variant="outline"
                onClick={() => {
                  setEditName(profile?.full_name ?? "");
                  setStatus(profile?.status_text ?? "Disponible");
                  setAvatar(profile?.avatar_url ?? "");
                  setEditing(true);
                }}
              >
                Modifier mon profil
              </Button>
              <Button
                variant="ghost"
                onClick={async () => {
                  await workspace.signOut();
                  onOpenChange(false);
                }}
              >
                <LogOut /> Se déconnecter
              </Button>
            </>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}
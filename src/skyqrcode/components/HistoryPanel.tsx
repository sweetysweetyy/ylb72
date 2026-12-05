import { Button } from "@/skyqrcode/components/Button";
import { Link } from "@tanstack/react-router";
import { Activity, BarChart3, ChevronLeft, ChevronRight, Copy, Download, MoreVertical, QrCode, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { QrGraphic } from "./QrGraphic";
import { downloadQr } from "./QrResult";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { QrItem } from "@/skyqrcode/lib/use-qr-codes";
import { formatQrDate, qrContent } from "@/skyqrcode/lib/qr";
import { cn } from "@/lib/utils";

export function HistoryPanel({
  items,
  loading,
  selectedId,
  onSelect,
  onDelete,
  onClose,
  scanCounts = {},
}: {
  scanCounts?: Record<string, number>;
  items: QrItem[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (item: QrItem) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => items.filter((i) => i.url.toLowerCase().includes(q.trim().toLowerCase())), [items, q]);

  return (
    <aside aria-label="Historique des QR Codes" className="flex h-full w-[296px] flex-col border-r border-sidebar-border bg-sidebar backdrop-blur-2xl">
      <div className="flex items-center justify-between px-6 pb-2 pt-5">
        <div className="flex items-center gap-3">
          <div className="grid h-[30px] w-[30px] place-items-center rounded-[9px] bg-[linear-gradient(135deg,var(--sqr-holo-cyan),var(--sqr-holo-violet))] text-primary-foreground shadow-[var(--sqr-shadow-soft)]">
            <QrCode className="h-4 w-4" />
          </div>
          <span className="text-[17px] font-semibold tracking-tight">QR Studio</span>
        </div>
        <Button
          type="button"
          onClick={onClose}
          aria-label="Replier le volet"
          className="grid h-[30px] w-[30px] place-items-center rounded-full bg-secondary text-foreground transition hover:bg-accent"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
      </div>

      <div className="px-6 pt-5">
        <label className="flex h-10 items-center gap-3 rounded-full bg-secondary px-3.5 text-muted-foreground focus-within:ring-2 focus-within:ring-ring/40">
          <Search className="h-4 w-4 shrink-0" />
          <span className="sr-only">Rechercher une URL</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher une URL..."
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-hidden placeholder:text-muted-foreground"
          />
        </label>
      </div>

      <div className="flex items-center justify-between px-6 pb-2 pt-8">
        <h2 className="text-sm font-semibold">Mes QR Codes</h2>
        <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">{items.length}</span>
      </div>

      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 pb-3">
        {loading &&
          Array.from({ length: 5 }).map((_, i) => (
            <li key={i} className="flex items-center gap-3 rounded-2xl px-2 py-2.5">
              <div className="h-10 w-10 animate-pulse rounded-lg bg-secondary" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 w-3/4 animate-pulse rounded bg-secondary" />
                <div className="h-2.5 w-1/3 animate-pulse rounded bg-secondary" />
              </div>
            </li>
          ))}
        {!loading && filtered.length === 0 && (
          <li className="px-2 py-8 text-center text-sm text-muted-foreground">
            {items.length === 0 ? "Vos QR Codes apparaîtront ici." : "Aucun résultat."}
          </li>
        )}
        {filtered.map((item) => {
          const active = item.id === selectedId;
          return (
            <li key={item.id}>
              <div
                className={cn(
                  "group grid grid-cols-[minmax(0,1fr)_auto] items-center rounded-2xl transition",
                  active ? "bg-accent shadow-[var(--sqr-shadow-soft)]" : "hover:bg-secondary",
                )}
              >
                <Button
                  type="button"
                  onClick={() => onSelect(item)}
                  aria-current={active ? "true" : undefined}
                  className="flex min-w-0 items-center gap-3 py-2.5 pl-2 text-left"
                >
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-card p-1.5">
                    <QrGraphic url={qrContent(item)} className="h-full w-full" label="" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm text-foreground">{item.url}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="truncate">{formatQrDate(item.created_at)}</span>
                      {item.dynamic && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[linear-gradient(135deg,color-mix(in_oklab,var(--sqr-holo-cyan)_18%,transparent),color-mix(in_oklab,var(--sqr-holo-violet)_18%,transparent))] px-1.5 py-px text-[10px] font-medium text-foreground/80">
                          <Activity className="h-2.5 w-2.5" />
                          {scanCounts[item.id] ?? 0}
                        </span>
                      )}
                    </p>
                  </div>
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label={`Options pour ${item.url}`}
                    className="mr-1 grid h-8 w-8 place-items-center rounded-full text-muted-foreground transition hover:bg-card hover:text-foreground data-[state=open]:bg-card"
                  >
                    <MoreVertical className={cn("h-4 w-4", active && "text-primary")} />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48 rounded-xl">
                    <DropdownMenuItem
                      onClick={async () => {
                        await navigator.clipboard.writeText(item.url);
                        toast.success("Lien copié");
                      }}
                    >
                      <Copy className="h-4 w-4" /> Copier le lien
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => downloadQr(qrContent(item), item.url)}>
                      <Download className="h-4 w-4" /> Télécharger
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => onDelete(item.id)}>
                      <Trash2 className="h-4 w-4" /> Supprimer
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          );
        })}
      </ul>

      <Link
        to="/skyqrcode/stats"
        className="flex items-center gap-2.5 border-t border-sidebar-border px-6 py-4 text-xs text-muted-foreground transition hover:bg-secondary hover:text-foreground"
      >
        <div className="grid h-6 w-6 place-items-center rounded-md bg-[linear-gradient(135deg,var(--sqr-holo-cyan),var(--sqr-holo-violet))] text-primary-foreground">
          <BarChart3 className="h-3.5 w-3.5" />
        </div>
        <span className="min-w-0 flex-1 truncate">
          {items.length} QR Code{items.length > 1 ? "s" : ""} généré{items.length > 1 ? "s" : ""}
        </span>
        <span className="shrink-0 font-medium text-foreground">Statistiques →</span>
      </Link>
    </aside>
  );
}

export function OpenPanelButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      onClick={onClick}
      aria-label="Ouvrir mes QR Codes"
      className="sqr-glass grid h-10 w-10 place-items-center rounded-full text-foreground transition hover:scale-105"
    >
      <ChevronRight className="h-4 w-4" />
    </Button>
  );
}

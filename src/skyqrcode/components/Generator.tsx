import { Button } from "@/skyqrcode/components/Button";
import { Link, useNavigate, useRouteContext } from "@tanstack/react-router";
import { Activity, BarChart3, Link2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Backdrop } from "@/skyqrcode/components/Backdrop";
import { HistoryPanel, OpenPanelButton } from "@/skyqrcode/components/HistoryPanel";
import { QrResult } from "@/skyqrcode/components/QrResult";
import { UrlBar } from "@/skyqrcode/components/UrlBar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useCreateQr, useDeleteQr, useQrCodes, useScans, type QrItem } from "@/skyqrcode/lib/use-qr-codes";
import { useIsMobile } from "@/hooks/use-mobile";
import { supabase } from "@/integrations/supabase/client";
import { normalizeUrl, qrContent } from "@/skyqrcode/lib/qr";
import { cn } from "@/lib/utils";


export function Generator() {
  const { user } = useRouteContext({ from: "/_authenticated" });
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(true);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState<QrItem | null>(null);
  const [dynamic, setDynamic] = useState(true);
  const { data: items = [], isLoading } = useQrCodes();
  const { data: scans = [] } = useScans();
  const scanCounts = scans.reduce<Record<string, number>>((acc, s) => {
    acc[s.qr_id] = (acc[s.qr_id] ?? 0) + 1;
    return acc;
  }, {});
  const create = useCreateQr();
  const del = useDeleteQr();
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    if (isMobile) setOpen(false);
  }, [isMobile]);

  const submit = () => {
    const url = normalizeUrl(value);
    if (!url) {
      setError(value.trim() ? "Cette URL ne semble pas valide." : "Collez une URL pour générer votre QR Code.");
      return;
    }
    setError(null);
    create.mutate({ url, dynamic }, {
      onSuccess: (item) => {
        setCurrent(item);
        setValue(item.url);
      },
      onError: () => toast.error("Impossible d'enregistrer ce QR Code. Réessayez."),
    });
  };

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  const initial = (user.email ?? "?").charAt(0).toUpperCase();

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-background">
      <Backdrop />

      {isMobile && open && <div className="fixed inset-0 z-30 bg-foreground/10 backdrop-blur-sm" onClick={() => setOpen(false)} aria-hidden />}
      <div
        className={cn(
          "z-40 h-full shrink-0 transition-[margin,transform] duration-300 ease-out",
          isMobile ? "fixed left-0 top-0" : "relative",
          open ? "ml-0 translate-x-0" : isMobile ? "-translate-x-full" : "-ml-[296px]",
        )}
      >
        <HistoryPanel
          items={items}
          loading={isLoading}
          selectedId={current?.id ?? null}
          onSelect={(item) => {
            setCurrent(item);
            setValue(item.url);
            setError(null);
            if (isMobile) setOpen(false);
          }}
          onDelete={(id) =>
            del.mutate(id, {
              onSuccess: () => {
                if (current?.id === id) setCurrent(null);
                toast.success("QR Code supprimé");
              },
            })
          }
          onClose={() => setOpen(false)}
          scanCounts={scanCounts}
        />
      </div>

      <main className="relative z-10 flex min-w-0 flex-1 flex-col overflow-y-auto">
        <header className="flex items-center justify-between px-4 pt-4 sm:px-6 sm:pt-5">
          <div>{!open && <OpenPanelButton onClick={() => setOpen(true)} />}</div>
          <div className="flex items-center gap-2">
          <Link
            to="/skyqrcode/stats"
            aria-label="Statistiques"
            className="sqr-glass grid h-8 w-8 place-items-center rounded-full text-foreground transition hover:scale-105"
          >
            <BarChart3 className="h-4 w-4" />
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Mon compte"
              className="grid h-8 w-8 place-items-center rounded-full bg-muted-foreground/70 text-sm font-medium text-primary-foreground transition hover:bg-muted-foreground"
            >
              {initial}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="rounded-xl">
              <DropdownMenuLabel className="max-w-56 truncate font-normal text-muted-foreground">{user.email}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={signOut}>Se déconnecter</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          </div>
        </header>

        <div className="mx-auto flex w-full max-w-[700px] flex-1 flex-col items-center px-4 pb-16 pt-10 sm:pt-16">
          <h1 className="text-center text-[2.1rem] font-medium leading-[1.15] tracking-tight text-foreground sm:text-[2.6rem]">
            Transformez vos URL
            <br />
            en QR Code
          </h1>
          <p className="mt-3 text-center text-base text-muted-foreground sm:text-lg">Rapide. Simple. Efficace.</p>

          <div className="mt-10 w-full">
            <UrlBar
              value={value}
              onChange={(v) => {
                setValue(v);
                if (error) setError(null);
              }}
              onSubmit={submit}
              pending={create.isPending}
              error={error}
            />
          </div>

          <div role="radiogroup" aria-label="Type de QR Code" className="sqr-glass mt-4 inline-flex rounded-full p-1 text-xs">
            {[
              { v: true, label: "Dynamique · avec statistiques", Icon: Activity },
              { v: false, label: "Statique · lien direct", Icon: Link2 },
            ].map(({ v, label, Icon }) => (
              <Button
                key={label}
                type="button"
                role="radio"
                aria-checked={dynamic === v}
                onClick={() => setDynamic(v)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 py-1.5 transition",
                  dynamic === v ? "bg-card text-foreground shadow-[var(--sqr-shadow-soft)]" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </Button>
            ))}
          </div>

          <div className="mt-6">
            {current && (
              <QrResult url={qrContent(current)} target={current.url} scans={current.dynamic ? (scanCounts[current.id] ?? 0) : undefined} />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

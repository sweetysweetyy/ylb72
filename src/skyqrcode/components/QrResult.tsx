import { Button } from "@/skyqrcode/components/Button";
import { Check, Copy, Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { QrGraphic } from "./QrGraphic";
import { fileNameFor, qrPngDataUrl } from "@/skyqrcode/lib/qr";

export async function downloadQr(url: string, name: string = url) {
  const data = await qrPngDataUrl(url);
  const a = document.createElement("a");
  a.href = data;
  a.download = fileNameFor(name);
  a.click();
}

export async function copyQrImage(url: string) {
  try {
    const data = await qrPngDataUrl(url);
    const blob = await (await fetch(data)).blob();
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    toast.success("QR Code copié");
  } catch {
    await navigator.clipboard.writeText(url);
    toast.success("Lien copié");
  }
}

export function QrResult({ url, target, scans }: { url: string; target: string; scans?: number | undefined }) {
  const [copied, setCopied] = useState(false);
  return (
    <div key={url} className="sqr-animate-pop sqr-holo-glow rounded-[2rem]">
      <div className="sqr-glass-strong rounded-[2rem] p-6 sm:p-8">
        <div className="rounded-[1.5rem] bg-card p-5 shadow-[var(--sqr-shadow-soft)] sm:p-5">
          <QrGraphic url={url} label={`QR Code pour ${target}`} className="h-40 w-40 sm:h-[148px] sm:w-[148px]" />
        </div>
        {scans !== undefined && (
          <p className="mt-3 text-center text-xs text-muted-foreground">
            Suivi actif · <span className="font-medium text-foreground">{scans}</span> scan{scans > 1 ? "s" : ""}
          </p>
        )}
        <div className="mt-4 flex justify-center gap-9">
          <Button
            type="button"
            aria-label="Télécharger le QR Code"
            onClick={() => downloadQr(url, target)}
            className="grid h-11 w-11 place-items-center rounded-full bg-secondary text-foreground/80 transition hover:bg-accent hover:text-foreground"
          >
            <Download className="h-[18px] w-[18px]" />
          </Button>
          <Button
            type="button"
            aria-label="Copier le QR Code"
            onClick={async () => {
              await copyQrImage(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="grid h-11 w-11 place-items-center rounded-full bg-secondary text-foreground/80 transition hover:bg-accent hover:text-foreground"
          >
            {copied ? <Check className="h-[18px] w-[18px]" /> : <Copy className="h-[18px] w-[18px]" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

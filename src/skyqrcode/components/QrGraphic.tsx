import { useEffect, useState } from "react";
import { qrSvg } from "@/skyqrcode/lib/qr";
import { cn } from "@/lib/utils";

export function QrGraphic({ url, className, label }: { url: string; className?: string; label?: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let alive = true;
    qrSvg(url).then((s) => alive && setSvg(s));
    return () => {
      alive = false;
    };
  }, [url]);
  return (
    <div
      role="img"
      aria-label={label ?? `QR Code pour ${url}`}
      className={cn("[&>svg]:block [&>svg]:h-full [&>svg]:w-full", className)}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

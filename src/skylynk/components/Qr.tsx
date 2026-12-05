import { useMemo } from 'react';
import QRCode from 'qrcode';

// Lightweight QR SVG built on the existing `qrcode` package: first path = paper, last path = ink (CSS/export rely on that order).
export function QRCodeSVG({ value, size = 128, level = 'M', className, title }: { value: string; size?: number; level?: 'L' | 'M' | 'Q' | 'H'; className?: string; title?: string }) {
  const { n, d } = useMemo(() => {
    if (!value) return { n: 21, d: '' };
    const qr = QRCode.create(value, { errorCorrectionLevel: level });
    const count = qr.modules.size; let path = '';
    for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) if (qr.modules.data[y * count + x]) path += `M${x} ${y}h1v1h-1z`;
    return { n: count, d: path };
  }, [value, level]);
  return <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" className={className} role="img" aria-label={title}>{title && <title>{title}</title>}<path fill="#FFFFFF" d={`M0 0h${n}v${n}H0z`} /><path fill="#000000" d={d} /></svg>;
}

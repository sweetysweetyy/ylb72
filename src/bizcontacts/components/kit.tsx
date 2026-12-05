import { Link, useLocation } from "@tanstack/react-router";
import QRCode from "qrcode";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { initials, statusMeta } from "@/bizcontacts/lib/contacts";

const BAR_H = ["h-3", "h-[18px]", "h-6", "h-[30px]", "h-9"];

/** The dark KPI capsule from the UI kit header shell. */
export function KpiCapsule(props: {
  label: string;
  value: ReactNode;
  unit: string;
  bars: number[]; // 0..1 brightness per bar
  right: ReactNode;
  rightLabel: string;
  className?: string;
}) {
  return (
    <div className={cn("rounded-[18px] bg-biz-kpi border border-biz-paper/5 px-4 py-3.5 flex items-end justify-between gap-2", props.className)}>
      <div className="min-w-0">
        <p className="text-[10px] tracking-[0.3em] uppercase text-biz-mute font-biz-mono">{props.label}</p>
        <p className="mt-1.5 flex items-baseline gap-1.5">
          <span className="text-[36px] leading-none font-semibold text-biz-paper font-biz-mono">{props.value}</span>
          <span className="text-[13px] text-biz-paper/75">{props.unit}</span>
        </p>
      </div>
      <div className="flex items-end gap-[4px] h-9 pb-0.5" aria-hidden>
        {props.bars.map((b, i) => (
          <i
            key={i}
            className={cn("w-[5px] rounded-full", BAR_H[i])}
            style={{ backgroundColor: `color-mix(in oklab, var(--paper) ${Math.round(25 + 75 * b)}%, transparent)` }}
          />
        ))}
      </div>
      <div className="text-right">
        <p className="text-[24px] leading-none font-semibold text-biz-signal font-biz-mono">{props.right}</p>
        <p className="mt-2 text-[12px] text-biz-paper/75">{props.rightLabel}</p>
      </div>
    </div>
  );
}

const TABS = [
  { to: "/bizcontacts/dashboard", label: "Contacts", icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></> },
  { to: "/bizcontacts/card", label: "Ma Carte", icon: <rect x="3" y="6" width="18" height="12" rx="2" /> },
  { to: "/bizcontacts/scanner", label: "Scanner IA", icon: <path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3" /> },
  { to: "/bizcontacts/pipeline", label: "Pipeline", icon: <path d="M4 19V9M10 19V5M16 19v-7M22 19H2" /> },
] as const;

export function TabBar() {
  const { pathname } = useLocation();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 px-4 pb-5 pointer-events-none lg:hidden" aria-label="Navigation principale">
      <div className="pointer-events-auto mx-auto max-w-[480px] rounded-full bg-biz-raised border border-biz-line p-1.5 grid grid-cols-4 shadow-[0_-12px_40px_-8px_var(--ink)]">
        {TABS.map((t) => {
          const active = pathname === t.to || pathname.startsWith(t.to + "/");
          return (
            <Link
              key={t.to}
              to={t.to}
              className={cn(
                "h-12 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] text-biz-mute transition-colors",
                active && "bg-biz-paper/10 text-biz-gold",
              )}
            >
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24">{t.icon}</svg>
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function DesktopSidebar() {
  const { pathname } = useLocation();
  return (
    <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:w-64 border-r border-biz-line bg-biz-panel/70 backdrop-blur-sm px-5 py-7">
      <Link to="/bizcontacts/dashboard" className="block px-2">
        <p className="text-[10px] tracking-[0.3em] uppercase text-biz-gold font-biz-mono">Biz Contacts</p>
        <p className="mt-1 font-biz-display text-[22px] leading-tight text-biz-cream">Carnet d'affaires</p>
      </Link>

      <nav className="mt-8 flex-1 space-y-1.5" aria-label="Navigation bureau">
        {TABS.map((t) => {
          const active = pathname === t.to || pathname.startsWith(t.to + "/");
          return (
            <Link
              key={t.to}
              to={t.to}
              className={cn(
                "flex items-center gap-3 h-11 px-3.5 rounded-[14px] text-[14px] border border-transparent text-biz-mute hover:text-biz-cream hover:bg-biz-paper/5 transition-colors",
                active && "bg-biz-paper/10 text-biz-gold border-biz-gold/25 hover:text-biz-gold hover:bg-biz-paper/10 font-medium",
              )}
            >
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24" className="shrink-0">{t.icon}</svg>
              {t.label}
            </Link>
          );
        })}
      </nav>

      <Link
        to="/bizcontacts/contacts/new"
        className="mt-4 h-11 px-4 rounded-full bg-biz-signal text-biz-ink text-[13px] font-semibold flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.98] transition"
      >
        <Svg d={Icon.plus} size={16} stroke={2} />
        Nouveau contact
      </Link>
    </aside>
  );
}

export function Screen({ children, tabs = true, className }: { children: ReactNode; tabs?: boolean; className?: string }) {
  return (
    <div className={cn("min-h-dvh bg-biz-ink", tabs && "lg:pl-64")}>
      {tabs && <DesktopSidebar />}
      <main
        className={cn(
          "mx-auto w-full max-w-[480px] md:max-w-[760px] px-5 pt-4",
          tabs ? "pb-32 lg:max-w-[1120px] lg:px-10 lg:pt-8 lg:pb-12" : "pb-10 lg:max-w-[820px] lg:px-8 lg:pt-8",
          className,
        )}
      >
        {children}
      </main>
      {tabs && <TabBar />}
    </div>
  );
}

export function Avatar({ name, src, size = 56, dot, className }: { name: string; src?: string | null; size?: number; dot?: "gold" | "signal"; className?: string }) {
  return (
    <div
      className={cn("relative shrink-0 rounded-full bg-biz-raised border border-biz-gold/40 flex items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      {src ? (
        <img src={src} alt={name} className="h-full w-full rounded-full object-cover" />
      ) : (
        <span className="text-biz-cream font-biz-display" style={{ fontSize: size * 0.36 }}>{initials(name)}</span>
      )}
      {dot && (
        <i
          className={cn("absolute bottom-0.5 right-0.5 rounded-full border-2 border-biz-ink", dot === "gold" ? "bg-biz-gold" : "bg-biz-signal")}
          style={{ width: size * 0.18, height: size * 0.18 }}
        />
      )}
    </div>
  );
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const m = statusMeta(status);
  const tone = {
    signal: "bg-biz-signal/15 text-biz-signal",
    sky: "bg-biz-sky-bg text-biz-sky",
    gold: "bg-biz-gold/15 text-biz-gold",
    neutral: "bg-biz-paper/8 text-biz-cream/80",
  }[m.tone];
  return <span className={cn("inline-flex items-center whitespace-nowrap text-[11px] px-2.5 py-1 rounded-full", tone, className)}>{m.label}</span>;
}

export function SectionTitle({ children, meta }: { children: ReactNode; meta?: ReactNode }) {
  return (
    <div className="flex justify-between items-baseline mb-3">
      <h2 className="text-[11px] tracking-[0.2em] uppercase text-biz-mute">{children}</h2>
      {meta != null && <span className="text-[12px] text-biz-mute">{meta}</span>}
    </div>
  );
}

export function Chip({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center h-9 px-3.5 rounded-full border text-[12px] cursor-pointer transition-colors",
        active ? "bg-biz-cream text-biz-ink border-biz-cream font-medium" : "bg-biz-paper/5 border-biz-line text-biz-cream/80 hover:border-biz-gold/40 hover:text-biz-cream",
      )}
    >
      {children}
    </button>
  );
}

export function QrCode({ value, level = "M", className }: { value: string; level?: "L" | "M" | "Q" | "H"; className?: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let cancelled = false;
    QRCode.toString(value, { type: "svg", margin: 0, errorCorrectionLevel: level, color: { dark: "#0d0d0f", light: "#00000000" } }).then((out) => {
      if (!cancelled) setSvg(out);
    });
    return () => {
      cancelled = true;
    };
  }, [value, level]);
  return <div className={cn("[&>svg]:h-full [&>svg]:w-full", className)} dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label="QR code" />;
}

export const Icon = {
  back: <path d="M15 6l-6 6 6 6" />,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  msg: <path d="M4 5h16v11H8l-4 4z" />,
  qr: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2M20 14v.01M14 20h.01M17 17h3v3" /></>,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  mic: <><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  chevron: <path d="M9 6l6 6-6 6" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  wave: <path d="M8 9a4 4 0 0 1 0 6M11 7a7 7 0 0 1 0 10M14 5a10 10 0 0 1 0 14" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />,
  check: <path d="M5 12l5 5 9-10" />,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  file: <path d="M6 3h8l4 4v14H6zM14 3v4h4" />,
  logout: <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />,
};

export function Svg({ d, size = 18, stroke = 1.6, className }: { d: ReactNode; size?: number; stroke?: number; className?: string }) {
  return (
    <svg width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" className={className} aria-hidden>
      {d}
    </svg>
  );
}

export function KitInput({ label, className, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="block text-[10px] tracking-[0.25em] uppercase text-biz-mute mb-1.5 font-biz-mono">{label}</span>
      <input
        {...rest}
        className="w-full h-12 px-4 rounded-[14px] bg-biz-panel border border-biz-line text-[14px] text-biz-cream placeholder:text-biz-mute/70 outline-none focus:border-biz-gold/70 transition-colors"
      />
    </label>
  );
}

export function PrimaryButton({ className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className={cn("h-12 px-5 rounded-full bg-biz-signal text-biz-ink text-[14px] font-semibold flex items-center justify-center gap-2 cursor-pointer hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] transition", className)}
    />
  );
}

export function SecondaryButton({ className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className={cn("h-11 px-4 rounded-full border border-biz-gold/70 text-biz-gold text-[13px] font-medium flex items-center justify-center gap-1.5 cursor-pointer hover:bg-biz-gold/10 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] transition", className)}
    />
  );
}

export function RoundButton({ className, label, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      {...rest}
      className={cn("h-11 w-11 shrink-0 rounded-full border border-biz-line bg-biz-panel text-biz-cream flex items-center justify-center cursor-pointer hover:border-biz-gold/40 active:scale-95 transition", className)}
    />
  );
}

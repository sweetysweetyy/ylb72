export function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="sqr-animate-orb absolute left-1/2 top-[-12%] h-[340px] w-[340px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_40%_35%,var(--sqr-glass-strong),transparent_70%)] opacity-90 blur-2xl" />
      <div className="absolute right-[-10%] top-[-10%] h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,var(--sqr-holo-peach)_45%,transparent),transparent_70%)] blur-3xl" />
      <div className="absolute bottom-[-55%] left-1/2 h-[900px] w-[1400px] -translate-x-1/2 rounded-[50%] border border-[var(--sqr-glass-border)] bg-[radial-gradient(ellipse_at_50%_20%,var(--sqr-glass-strong),transparent_60%)]" />
      <div className="absolute bottom-[-58%] left-1/2 h-[900px] w-[1500px] -translate-x-1/2 rounded-[50%] bg-[conic-gradient(from_200deg_at_50%_50%,var(--sqr-holo-cyan),var(--sqr-holo-violet),var(--sqr-holo-pink),var(--sqr-holo-peach),var(--sqr-holo-cyan))] opacity-30 blur-3xl" />
    </div>
  );
}

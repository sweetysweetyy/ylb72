import { Link } from "@tanstack/react-router";

export function Logo({ to = "/" }: { to?: "/" | "/guny/dashboard" }) {
  return (
    <Link to={to} className="flex items-center gap-2">
      <span className="grid size-8 place-items-center rounded-lg bg-ink text-ink-foreground">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 7l9 6 9-6" /><rect x="3" y="5" width="18" height="14" rx="2" />
        </svg>
      </span>
      <span className="font-display text-2xl leading-none">Mailcraft</span>
    </Link>
  );
}

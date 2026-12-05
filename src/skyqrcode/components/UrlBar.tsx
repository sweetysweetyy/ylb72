import { Button } from "@/skyqrcode/components/Button";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Link2, Loader2, X } from "lucide-react";

const DEMO = ["https://www.apple.com", "https://www.openai.com", "https://www.figma.com", "https://www.notion.so"];

function useTypewriter(active: boolean) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!active) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setText((DEMO[0] ?? ""));
      return;
    }
    let word = 0;
    let i = 0;
    let deleting = false;
    let t: number;
    const tick = () => {
      const target = (DEMO[word % DEMO.length] ?? "");
      if (!deleting) {
        i++;
        setText(target.slice(0, i));
        if (i >= target.length) {
          deleting = true;
          t = window.setTimeout(tick, 1600);
          return;
        }
        t = window.setTimeout(tick, 70 + Math.random() * 60);
      } else {
        i--;
        setText(target.slice(0, i));
        if (i <= 0) {
          deleting = false;
          word++;
          t = window.setTimeout(tick, 400);
          return;
        }
        t = window.setTimeout(tick, 35);
      }
    };
    t = window.setTimeout(tick, 500);
    return () => window.clearTimeout(t);
  }, [active]);
  return text;
}

export function UrlBar({
  value,
  onChange,
  onSubmit,
  pending,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  pending: boolean;
  error: string | null;
}) {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const showDemo = !focused && value === "";
  const demo = useTypewriter(showDemo);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="w-full"
    >
      <div className="sqr-glass rounded-[1.75rem] p-2 sm:p-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex h-12 min-w-0 flex-1 items-center rounded-[1.25rem] bg-[var(--sqr-glass-strong)] px-3 shadow-[var(--sqr-shadow-input)] sm:h-[52px] sm:px-4">
            <Link2 className="h-[18px] w-[18px] shrink-0 text-muted-foreground" aria-hidden />
            <div className="relative ml-3 min-w-0 flex-1">
              <label htmlFor="url-input" className="sr-only">
                Collez votre URL
              </label>
              <input
                ref={inputRef}
                id="url-input"
                type="text"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                className="w-full bg-transparent text-[15px] text-foreground outline-hidden sm:text-base"
              />
              {showDemo && (
                <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center truncate text-[15px] text-foreground/80 sm:text-base">
                  {demo}
                  <span className="sqr-animate-caret ml-px inline-block h-5 w-px bg-foreground" />
                </div>
              )}
            </div>
            {value && (
              <Button
                type="button"
                aria-label="Effacer"
                onClick={() => {
                  onChange("");
                  inputRef.current?.focus();
                }}
                className="ml-2 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-muted-foreground/50 text-background transition hover:bg-muted-foreground"
              >
                <X className="h-3 w-3" strokeWidth={3} />
              </Button>
            )}
          </div>
          <Button
            type="submit"
            disabled={pending}
            className="sqr-bg-holo group flex h-12 shrink-0 items-center gap-2 rounded-[1.25rem] px-4 text-[15px] font-medium text-primary-foreground shadow-[var(--sqr-shadow-soft)] transition hover:brightness-105 active:scale-[0.98] disabled:opacity-70 sm:h-[52px] sm:px-7 sm:text-base"
          >
            <span className="hidden sm:inline">Générer</span>
            {pending ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin" />
            ) : (
              <ArrowRight className="h-[18px] w-[18px] transition group-hover:translate-x-0.5" />
            )}
            <span className="sr-only sm:hidden">Générer</span>
          </Button>
        </div>
      </div>
      <p role="alert" className="mt-3 min-h-5 text-center text-sm text-destructive">
        {error}
      </p>
    </form>
  );
}

/** One agent per invocation; the existing configuration caps a pipeline at ten agents. */
export const QUEUE_CONCURRENCY = 5;
export const QUEUE_BATCH_SIZE = 50;
export const STEP_COOLDOWN_MS = 2000;
// Conservative ownership window, not a promise of an execution time allowance.
export const STEP_LEASE_MS = 60 * 60 * 1000;

export function availableQueueSlots(active: number): number {
  return Math.max(0, QUEUE_CONCURRENCY - Math.max(0, active));
}

export function nextQueuedStep(steps: { step: number; status: string }[], total: number): number | null {
  for (let index = 0; index < total; index += 1) {
    const saved = steps.find((s) => s.step === index + 1);
    if (!saved) return index;
    if (saved.status !== "success") return null; // Never replay an uncertain or failed step.
  }
  return null;
}

export function queueReady(shared: Record<string, unknown>, now: number): boolean {
  const ready = shared["ready_at"];
  return typeof ready !== "string" || Date.parse(ready) <= now;
}

export function canRunRoutine(enabled: boolean, shared: Record<string, unknown>): boolean {
  return enabled || shared["manual"] === true;
}

export function queuePause(error: unknown): string | null {
  const value = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const status = Number(value["httpStatus"] ?? value["statusCode"] ?? value["status"]);
  const text = error instanceof Error ? error.message : String(error ?? "");
  if (status === 402 || /\b402\b|payment.required|insufficient.credits/i.test(text)) return "Crédits IA insuffisants : reprise manuelle nécessaire.";
  if (status === 403 || /\b403\b|permission.denied|access.denied|content.refusal/i.test(text)) return "Accès IA refusé : rétablissez les autorisations avant de reprendre.";
  if (status === 429 || /\b429\b|rate.limit|too.many.requests/i.test(text)) return "Limite de débit IA atteinte : vérifiez les quotas avant de reprendre.";
  return null;
}
/** Items an agent declared for the next step ("ÉLÉMENTS_TRANSMIS: N" in its summary); null when not declared. */
export function declaredItemCount(summary: string): number | null {
  const all = [...summary.matchAll(/[EÉ]L[EÉ]MENTS?_TRANSMIS\s*:\s*(\d+)/gi)];
  const last = all[all.length - 1];
  return last ? Number(last[1]) : null;
}

/** Early, successful exit: the step opted in and explicitly reported nothing to hand over. */
export function finishesEarly(step: { on_empty?: string } | undefined, summary: string): boolean {
  return step?.on_empty === "finish" && declaredItemCount(summary) === 0;
}

export type HandoffArtifact = { step: number; action: string; result: unknown };
/** Structured, untruncated-by-text record of real outputs, kept across steps (capped by count, not characters). */
export function mergeArtifacts(prev: unknown, step: number, actions: { name: string; status: string; result?: unknown }[]): HandoffArtifact[] {
  const base = Array.isArray(prev) ? (prev as HandoffArtifact[]) : [];
  const added = actions.filter((a) => a.status === "done" && a.result !== undefined)
    .map((a) => { const text = JSON.stringify(a.result) ?? ""; return { step, action: a.name, result: text.length > 2000 ? `${text.slice(0, 2000)}…` : a.result }; });
  return [...base, ...added].slice(-40);
}

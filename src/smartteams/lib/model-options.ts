import type { streamText } from "ai";

type ProviderOptions = NonNullable<Parameters<typeof streamText>[0]["providerOptions"]>;

/** Only Sol opts into forced reasoning; other models retain their defaults. */
export function toolProviderOptions(model: string): ProviderOptions {
  if (!model.startsWith("openai/")) return {};
  return {
    openai: {
      store: false,
      ...(model.endsWith("-sol") ? {
        forceReasoning: true,
        reasoningEffort: "low" as const,
        reasoningSummary: "auto" as const,
        include: ["reasoning.encrypted_content"],
      } : {}),
    },
  };
}
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ streamText: vi.fn() }));
vi.mock("ai", async importOriginal => ({
  ...await importOriginal<typeof import("ai")>(),
  streamText: mocks.streamText,
}));
vi.mock("@ai-sdk/openai", () => ({ createOpenAI: () => ({ responses: (model: string) => ({ modelId: model }) }) }));
vi.mock("./gateway-helpers.ts", () => ({ createLovableAiGatewayProvider: () => (model: string) => ({ modelId: model }) }));
vi.mock("./run-id.ts", () => ({ createLovableAiGatewayRunIdFetch: () => ({ fetch: vi.fn() }) }));
import { chatWithTools } from "./ai-gateway.server";

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("chatWithTools request integration", () => {
  it.each(["openai/gpt-6-luna", "openai/gpt-6-astra"])("submits %s without forced reasoning", async model => {
    vi.stubEnv("LOVABLE_API_KEY", "test-only-placeholder");
    mocks.streamText.mockReturnValue({ text: Promise.resolve("Livrable") });
    const result = await chatWithTools(model, [{ role: "user", content: "Analyse" }], [], async () => "ok", { maxTokens: 3000 });
    expect(mocks.streamText).toHaveBeenCalledWith(expect.objectContaining({
      model: { modelId: model }, providerOptions: { openai: { store: false } }, maxOutputTokens: 3000, maxRetries: 0,
    }));
    expect(result).toEqual({ content: "Livrable", actions: [] });
  });
  it("submits Sol with forced reasoning", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "test-only-placeholder");
    mocks.streamText.mockReturnValue({ text: Promise.resolve("Livrable") });
    await chatWithTools("openai/gpt-6-sol", [{ role: "user", content: "Planifie" }], [], async () => "ok");
    expect(mocks.streamText).toHaveBeenCalledWith(expect.objectContaining({
      providerOptions: { openai: { store: false, forceReasoning: true, reasoningEffort: "low", reasoningSummary: "auto", include: ["reasoning.encrypted_content"] } },
    }));
  });
});
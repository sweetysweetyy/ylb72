import { describe, expect, it } from "vitest";
import { toolProviderOptions } from "./model-options";
import { MODELS, SMART_TEAM_MODELS } from "./agent-config";
import { CENTRAL_MODELS } from "@/lib/ai-models";

describe("Smart Teams reasoning options", () => {
  it("forces reasoning for Sol", () => {
    expect(toolProviderOptions("openai/gpt-6-sol")).toEqual({ openai: {
      store: false, forceReasoning: true, reasoningEffort: "low", reasoningSummary: "auto", include: ["reasoning.encrypted_content"],
    } });
  });
  it.each(["openai/gpt-6-luna", "openai/gpt-6-astra", "openai/gpt-5.6-luna"])("omits all forced reasoning options for %s", model => {
    expect(toolProviderOptions(model)).toEqual({ openai: { store: false } });
  });
  it("does not pass OpenAI options to other providers", () => {
    expect(toolProviderOptions("google/gemini-3.7-flash")).toEqual({});
  });
});

describe("Smart Teams central models", () => {
  it("uses every central model, in central order, without additional IDs", () => {
    expect(MODELS.map(model => model.id)).toEqual(CENTRAL_MODELS.map(model => model.id));
    expect(MODELS.map(model => model.id)).toEqual(["openai/gpt-6-sol", "openai/gpt-6-luna", "openai/gpt-6-astra"]);
  });
  it("uses current defaults for planning, composition, prompts and diagnostics", () => {
    expect(SMART_TEAM_MODELS).toEqual({ planning: "openai/gpt-6-sol", composition: "openai/gpt-6-astra", prompt: "openai/gpt-6-luna", fallback: "openai/gpt-6-astra" });
    for (const id of Object.values(SMART_TEAM_MODELS)) expect(CENTRAL_MODELS.some(model => model.id === id)).toBe(true);
  });
});
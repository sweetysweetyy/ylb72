import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";

vi.mock("@/lib/ai-models.server", () => ({ resolveAppAiModel: vi.fn() }));
vi.mock("@lovable.dev/ai-gateway", () => ({ streamResponse: vi.fn(), GatewayError: class extends Error {} }));

import { resolveAppAiModel } from "@/lib/ai-models.server";
import { streamResponse } from "@lovable.dev/ai-gateway";
import { resolveGunyAiModel } from "./ai-model.server";
import { runDesignModel } from "./ai.server";

const db = createClient<Database>("http://localhost:54321", "test-key", { auth: { persistSession: false } });

describe("Guny model selection", () => {
  beforeEach(() => vi.resetAllMocks());

  it("maps the central Sol selection to GPT-6.1 Sol", async () => {
    vi.mocked(resolveAppAiModel).mockResolvedValue("openai/gpt-6-sol");
    expect(await resolveGunyAiModel(db, "owner")).toBe("openai/gpt-6.1-sol");
    expect(resolveAppAiModel).toHaveBeenCalledWith(db, "owner", "guny");
  });

  it.each(["openai/gpt-6-astra", "openai/gpt-6-luna"] as const)("preserves %s", async (model) => {
    vi.mocked(resolveAppAiModel).mockResolvedValue(model);
    expect(await resolveGunyAiModel(db, "owner")).toBe(model);
  });

  it("falls back to Astra for other app models", async () => {
    vi.mocked(resolveAppAiModel).mockResolvedValue("openai/gpt-image-2");
    expect(await resolveGunyAiModel(db, "owner")).toBe("openai/gpt-6-astra");
  });

  it("passes the resolved Sol model to the generation stream", async () => {
    vi.mocked(resolveAppAiModel).mockResolvedValue("openai/gpt-6-sol");
    // The stream stays mocked: this test never generates or bills an email.
    vi.mocked(streamResponse).mockRejectedValue(new Error("Test stream"));
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const model = await resolveGunyAiModel(db, "owner");
      const result = await runDesignModel({ model, prompt: "Créer un email" });
      expect(streamResponse).toHaveBeenCalledWith(expect.objectContaining({ model: "openai/gpt-6.1-sol" }));
      expect(result.design).toBeNull();
      expect(result.error).toBeTruthy();
    } finally {
      errorLog.mockRestore();
    }
  });
});
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeElements } from "./design-types";
import { AI_MODEL_IDS, DEFAULT_AI_MODEL } from "./ai-models";
import { RETOUCH_MODEL_IDS } from "./retouch";
import type { AIModelId } from "./ai-models";

/** Model chosen for Yxel in the Lab settings, kept only when the editor supports it. */
async function labModel(db: unknown, userId: string): Promise<AIModelId> {
  const { resolveAppAiModel } = await import("@/lib/ai-models.server");
  const id = await resolveAppAiModel(db, userId, "yxel", DEFAULT_AI_MODEL);
  return (AI_MODEL_IDS as readonly string[]).includes(id) ? (id as AIModelId) : DEFAULT_AI_MODEL;
}

const regionSchema = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });

export const generateDesign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        prompt: z.string().trim().min(1).max(4000),
        doc: z.object({
          width: z.number().int().min(16).max(10000),
          height: z.number().int().min(16).max(10000),
          background: z.string().max(500),
          elements: z.array(z.unknown()).max(300),
        }),
        region: regionSchema.optional(),
        regionIds: z.array(z.string()).max(300).optional(),
        targetElementId: z.string().min(1).max(200).optional(),
        model: z.enum(AI_MODEL_IDS).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { runDesignAI } = await import("./design-ai.server");
    return runDesignAI({
      prompt: data.prompt,
      doc: { ...data.doc, elements: sanitizeElements(data.doc.elements) },
      region: data.region,
      regionIds: data.regionIds,
      targetElementId: data.targetElementId,
      model: data.model ?? (await labModel(context.supabase, context.userId)),
      userId: context.userId,
    });
  });


export const generateDesignImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ prompt: z.string().trim().min(1).max(1000) }).parse(data))
  .handler(async ({ data, context }) => {
    const { runImageAI } = await import("./design-ai.server");
    return runImageAI(data.prompt, context.userId);
  });

export const editDesignImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        prompt: z.string().trim().min(1).max(1000),
        imageBase64: z.string().min(20).max(20_000_000),
        maskBase64: z.string().min(20).max(10_000_000),
        width: z.number().int().min(256).max(3840),
        height: z.number().int().min(256).max(3840),
        model: z.enum(RETOUCH_MODEL_IDS).default("pro"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { runInpaintAI } = await import("./design-ai.server");
    return runInpaintAI(data);
  });

export const saveRetouch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ imageBase64: z.string().min(20).max(30_000_000) }).parse(data))
  .handler(async ({ data, context }) => {
    const { saveRetouchImage } = await import("./design-ai.server");
    return saveRetouchImage(data.imageBase64, context.userId);
  });

export const rewriteCopy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({
      text: z.string().trim().min(1).max(2000),
      framework: z.enum(["aida", "pas", "hook", "cta"]),
      context: z.array(z.string().max(500)).max(20).default([]),
      model: z.enum(AI_MODEL_IDS).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { runCopywriting } = await import("./design-ai.server");
    return runCopywriting({ ...data, model: data.model ?? (await labModel(context.supabase, context.userId)), userId: context.userId });
  });

export const productStudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({
      imageBase64: z.string().min(20).max(20_000_000),
      scene: z.enum(["cutout", "marble", "neon", "outdoor", "wood"]),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { runProductStudio } = await import("./design-ai.server");
    return runProductStudio(data, context.userId);
  });

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const target = z.object({ templateId: z.string().uuid().optional(), emailId: z.string().uuid().optional() }).refine(d => Boolean(d.templateId) !== Boolean(d.emailId), "Choisissez un modèle ou un email.").transform(d => ({ ...(d.templateId ? { templateId: d.templateId } : {}), ...(d.emailId ? { emailId: d.emailId } : {}) }));
export const generateDesign = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(d => z.object({ prompt: z.string().trim().min(3).max(4000), target }).parse(d))
  .handler(async ({ data, context }) => {
    const { runDesignModel } = await import("./ai.server");
    const { saveGeneratedDesign, verifyTarget } = await import("./template-generation.server");
    const { resolveGunyAiModel } = await import("./ai-model.server");
    await verifyTarget(context.supabase, context.userId, data.target);
    const model = await resolveGunyAiModel(context.supabase, context.userId);
    const result = await runDesignModel({ model, prompt: data.prompt });
    if (result.design) await saveGeneratedDesign(context.supabase, context.userId, data.target, result.design, data.prompt, model);
    return result;
  });
export const modifyDesign = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(d => z.object({ design: z.unknown(), instruction: z.string().trim().min(2).max(4000), blockId: z.string().max(40).nullable(), target }).parse(d))
  .handler(async ({ data, context }) => {
    const { runDesignModel } = await import("./ai.server");
    const { saveGeneratedDesign, verifyTarget } = await import("./template-generation.server");
    const { resolveGunyAiModel } = await import("./ai-model.server");
    await verifyTarget(context.supabase, context.userId, data.target);
    const model = await resolveGunyAiModel(context.supabase, context.userId);
    const result = await runDesignModel({ model, prompt: data.instruction, design: data.design, blockId: data.blockId });
    if (result.design) await saveGeneratedDesign(context.supabase, context.userId, data.target, result.design, data.instruction, model);
    return result;
  });
export const generateTemplateImage = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(d => z.object({ target, prompt: z.string().trim().min(3).max(4000), size: z.enum(["1024x1024", "1536x1024", "1024x1536"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { createGeneratedImage } = await import("./template-generation.server");
    return createGeneratedImage(context.supabase, context.userId, data.target, data.prompt, data.size);
  });

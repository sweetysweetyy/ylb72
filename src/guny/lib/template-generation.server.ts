import { generateImage, GatewayError } from "@lovable.dev/ai-gateway";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { renderEmailHtml, type EmailDesign } from "./email-design";
import { gy } from "@/guny/lib/db";

export type GenerationTarget = { templateId?: string; emailId?: string };
export async function verifyTarget(db: SupabaseClient<Database>, userId: string, target: GenerationTarget) {
  if (target.templateId) {
    const { data, error } = await gy(db).from("guny_templates").select("id").eq("id", target.templateId).eq("user_id", userId).single();
    if (error || !data) throw new Error("Modèle inaccessible.");
  }
  if (target.emailId) {
    const { data, error } = await gy(db).from("guny_campaign_emails").select("id").eq("id", target.emailId).eq("user_id", userId).eq("status", "draft").single();
    if (error || !data) throw new Error("Cet email ne peut plus être modifié.");
  }
}
export async function saveGeneratedDesign(db: SupabaseClient<Database>, userId: string, target: GenerationTarget, design: EmailDesign, instruction: string, model: string) {
  const html = renderEmailHtml(design);
  const json = JSON.parse(JSON.stringify(design));
  if (target.templateId) {
    const { error } = await gy(db).from("guny_template_revisions").insert({ user_id: userId, template_id: target.templateId, instruction, design: { ...json, generation: { model } }, html });
    if (error) throw new Error("Impossible de conserver cette génération dans l’historique.");
    const saved = await gy(db).from("guny_templates").update({ design: json, html }).eq("id", target.templateId).eq("user_id", userId).select("id").single();
    if (saved.error) throw new Error("Impossible d’enregistrer le modèle.");
  }
  if (target.emailId) {
    const saved = await gy(db).from("guny_campaign_emails").update({ design: json, html }).eq("id", target.emailId).eq("user_id", userId).eq("status", "draft").select("id").single();
    if (saved.error) throw new Error("Impossible d’enregistrer l’email.");
  }
}
export async function createGeneratedImage(db: SupabaseClient<Database>, userId: string, target: GenerationTarget, prompt: string, size: "1024x1024" | "1536x1024" | "1024x1536") {
  await verifyTarget(db, userId, target);
  try {
    const result = await generateImage({ model: "openai/gpt-image-2", prompt, size, quality: "medium", output_format: "webp", n: 1 });
    const encoded = result.data?.[0]?.b64_json;
    if (!encoded) throw new Error("L’IA n’a pas renvoyé d’image.");
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    const path = `${userId}/${crypto.randomUUID()}.webp`;
    const uploaded = await db.storage.from("guny-assets").upload(path, bytes, { contentType: "image/webp", upsert: false });
    if (uploaded.error) throw new Error("L’image n’a pas pu être enregistrée dans Supabase.");
    const publicBase = import.meta.env['VITE_SUPABASE_URL'];
    if (!publicBase) throw new Error("Adresse publique Supabase manquante.");
    const url = `${publicBase}/storage/v1/object/public/guny-assets/${path}`;
    const { data, error } = await gy(db).from("guny_template_assets").insert({ user_id: userId, template_id: target.templateId ?? null, kind: "generated_image", prompt, model: "openai/gpt-image-2", storage_path: path, public_url: url, metadata: { size, bytes: bytes.length, ...(target.emailId ? { email_id: target.emailId } : {}) } }).select("id,public_url").single();
    if (error || !data) {
      await db.storage.from("guny-assets").remove([path]);
      throw new Error("Impossible d’enregistrer l’image dans la bibliothèque.");
    }
    return { asset: data, error: null };
  } catch (e) {
    console.error("Image generation error", e);
    const message = e instanceof GatewayError ? e.httpStatus === 402 ? "Crédits IA épuisés." : "La génération d’image a échoué ; aucun nouvel essai automatique." : e instanceof Error ? e.message : "Impossible de générer l’image.";
    return { asset: null, error: message };
  }
}

import sanitizeHtml from "sanitize-html";
import { cleanEmailSection } from "./email-html";
import { supabase } from "@/integrations/supabase/client";
import { gy } from "@/guny/lib/db";

export type GenerationTarget = { templateId?: string; emailId?: string };
export type SelectedElement = { sectionId: string; kind: "image" | "link"; index: number; url: string; text: string };
export function setSectionImage(html: string, index: number | null, url: string, alt: string, background = false): string {
  if (!/^https:\/\//i.test(url)) throw new Error("Une URL HTTPS est nécessaire.");
  if (background) {
    return cleanEmailSection(`<table role="presentation" width="100%"><tr><td style="background-image:url('${url.replace(/["'<>]/g, "")}');background-size:cover;background-position:center">${html}</td></tr></table>`);
  }
  let position = 0, replaced = false;
  const edited = sanitizeHtml(html, { allowedTags: false, allowedAttributes: false, transformTags: { img: (tagName, attribs) => {
    const match = position++ === (index ?? 0);
    if (match) replaced = true;
    return { tagName, attribs: match ? { ...attribs, src: url, alt } : attribs };
  } } });
  const escaped = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return cleanEmailSection(replaced ? edited : `${edited}<img src="${escaped(url)}" alt="${escaped(alt)}" width="600" style="display:block;width:100%;height:auto">`);
}
export function setSectionLink(html: string, index: number, url: string): string {
  let position = 0;
  return cleanEmailSection(sanitizeHtml(html, { allowedTags: false, allowedAttributes: false, transformTags: { a: (tagName, attribs) => ({ tagName, attribs: position++ === index ? { ...attribs, href: url } : attribs }) } }));
}
export async function uploadTemplateImage(file: File, target: GenerationTarget) {
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) throw new Error("Choisissez une image JPG, PNG, WebP ou GIF.");
  if (file.size > 5 * 1024 * 1024) throw new Error("L’image ne doit pas dépasser 5 Mo.");
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Connectez-vous pour importer une image.");
  const extension = file.type.split("/")[1] === "jpeg" ? "jpg" : file.type.split("/")[1];
  const path = `${auth.user.id}/${crypto.randomUUID()}.${extension}`;
  const uploaded = await supabase.storage.from("guny-assets").upload(path, file, { contentType: file.type, upsert: false });
  if (uploaded.error) throw new Error("L’image n’a pas pu être importée dans Supabase.");
  const url = supabase.storage.from("guny-assets").getPublicUrl(path).data.publicUrl;
  const saved = await gy(supabase).from("guny_template_assets").insert({ user_id: auth.user.id, template_id: target.templateId ?? null, kind: "uploaded_image", storage_path: path, public_url: url, metadata: { name: file.name, bytes: file.size, ...(target.emailId ? { email_id: target.emailId } : {}) } }).select("id,public_url").single();
  if (saved.error) { await supabase.storage.from("guny-assets").remove([path]); throw new Error("Impossible d’enregistrer l’image dans la bibliothèque."); }
  return saved.data;
}
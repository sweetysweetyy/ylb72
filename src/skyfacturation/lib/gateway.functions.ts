import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export const sfPrepare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { source_app: "skyvente" | "skyachat"; doc_id: string }) => {
    if (!["skyvente", "skyachat"].includes(d?.source_app) || !d.doc_id) throw new Error("Document invalide");
    return d;
  })
  .handler(async (args) => {
    const { sfPrepareCore } = await import("./gateway-workflow.server");
    return sfPrepareCore(args);
  });

export const sfConfirm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async (args) => {
    const { sfConfirmCore } = await import("./gateway-workflow.server");
    return sfConfirmCore(args);
  });

export const sfRefresh = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async (args) => {
    const { sfRefreshCore } = await import("./gateway-workflow.server");
    return sfRefreshCore(args);
  });

export const sfInbound = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async (args) => {
    const { sfInboundCore } = await import("./gateway-workflow.server");
    return sfInboundCore(args);
  });

export const sfInboundPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { move_id: number }) => d)
  .handler(async (args) => {
    const { sfInboundPreviewCore } = await import("./gateway-workflow.server");
    return sfInboundPreviewCore(args);
  });

export const sfImportInbound = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { move_id: number }) => d)
  .handler(async (args) => {
    const { sfImportInboundCore } = await import("./gateway-workflow.server");
    return sfImportInboundCore(args);
  });


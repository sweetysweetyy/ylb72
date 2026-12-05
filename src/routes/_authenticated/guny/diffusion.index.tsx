import { createFileRoute } from "@tanstack/react-router";
import { diffusionQuery } from "@/guny/lib/diffusion-queries";
import { DiffusionOverview } from "./diffusion";
export const Route = createFileRoute("/_authenticated/guny/diffusion/")({
  head: () => ({ meta: [{ title: "Studio Diffusion — Mailcraft" }, { name: "description", content: "Vos planifications et scénarios email personnalisés." }, { property: "og:title", content: "Studio Diffusion — Mailcraft" }, { property: "og:description", content: "Vos planifications et scénarios email personnalisés." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(diffusionQuery),
  errorComponent: ({ error }) => <div role="alert" className="mx-auto max-w-xl space-y-3 p-8"><h1 className="font-display text-3xl">Studio Diffusion indisponible</h1><p className="break-words text-destructive">{error instanceof Error ? error.message : "Erreur inconnue"}</p><a href="/guny/dashboard" className="underline">Retour aux campagnes</a></div>,
  component: DiffusionOverview,
});
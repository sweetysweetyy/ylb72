import { createFileRoute, notFound, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { designQuery } from "@/yxel/lib/designs";
import { Editor } from "@/yxel/components/editor/Editor";

export const Route = createFileRoute("/_authenticated/yxel/design/$id")({
  head: () => ({
    meta: [
      { title: "Éditeur — Forma" },
      { name: "description", content: "Concevez votre design avec l'IA." },
      { property: "og:title", content: "Éditeur — Forma" },
      { property: "og:description", content: "Concevez votre design avec l'IA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async ({ context, params }) => {
    const d = await context.queryClient.ensureQueryData(designQuery(params.id));
    if (!d) throw notFound();
  },
  component: EditorPage,
  notFoundComponent: () => (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <p className="text-lg font-medium">Design introuvable</p>
        <Link to="/yxel/dashboard" className="mt-3 inline-block text-sm text-accent">Retour à l'atelier</Link>
      </div>
    </div>
  ),
  errorComponent: ({ error }: ErrorComponentProps) => (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <p className="text-lg font-medium">Ce design n'a pas pu se charger</p>
        <p className="mt-1 text-sm text-muted-foreground">{error instanceof Error ? "Réessayez dans un instant." : ""}</p>
        <Link to="/yxel/dashboard" className="mt-3 inline-block text-sm text-accent">Retour à l'atelier</Link>
      </div>
    </div>
  ),
});

function EditorPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(designQuery(id));
  if (!data) return null;
  return <Editor key={data.id} design={data} />;
}

type MetaEntry = { title?: string; name?: string; property?: string; content?: string; [key: string]: unknown };
type PageHead = { meta?: Array<MetaEntry | undefined>; [key: string]: unknown };

/** Complete sharing metadata without changing the imported page or its existing title. */
export function importedRouteHead(head: PageHead, pageName: string) {
  const meta = (head.meta ?? []).filter((entry): entry is MetaEntry => entry !== undefined);
  const title = meta.find((entry) => entry.title)?.title ?? `${pageName} — Aura`;
  const description = meta.find((entry) => entry.name === "description")?.content ?? `${pageName} dans votre espace Aura et ses applications.`;
  const defaults: MetaEntry[] = [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ];
  for (const entry of defaults) {
    if (!meta.some((current) => entry.title ? Boolean(current.title) : entry.name ? current.name === entry.name : current.property === entry.property)) meta.push(entry);
  }
  return { ...head, meta };
}
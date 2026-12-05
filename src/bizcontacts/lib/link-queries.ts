import { queryOptions } from "@tanstack/react-query";
import { listContactLinks } from "./links.functions";

export const contactLinksQuery = (contactId: string) => queryOptions({
  queryKey: ["biz-links", contactId],
  queryFn: () => listContactLinks({ data: { contactId } }),
  staleTime: 30_000,
});
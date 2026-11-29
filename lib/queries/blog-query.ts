// Single source of truth for the /blog listing's React Query key and param
// defaults — same reasoning as business-query.ts/events-query.ts (shared
// between the client hook and any server-side prefetch).
export type BlogQueryParams = {
  page?: string | null;
  per_page?: string | null;
  category?: string | null;
  search?: string | null;
};

export function normalizeBlogParams(p: BlogQueryParams) {
  return {
    page: p.page || "1",
    per_page: p.per_page || "9",
    category: p.category || "",
    search: p.search || "",
  };
}

export function blogQueryKey(p: BlogQueryParams): string[] {
  const n = normalizeBlogParams(p);
  return ["blogs", n.page, n.per_page, n.category, n.search];
}

import type { PrismaClient } from "@/generated/prisma/client";

export type CatalogueService = {
  id: number;
  name: string;
  description: string;
  requiresLocation: boolean;
};

export type CatalogueCategory = {
  id: number;
  name: string;
  department: { id: number; name: string };
  services: CatalogueService[];
};

/**
 * The services a student can ask for (US-03, design §8): active Services only, grouped by
 * Service Category with its Department. A category with no active service is left out.
 */
export async function getCatalogue(db: PrismaClient): Promise<CatalogueCategory[]> {
  const categories = await db.serviceCategory.findMany({
    where: { services: { some: { isActive: true } } },
    orderBy: [{ department: { name: "asc" } }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      department: { select: { id: true, name: true } },
      services: {
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, description: true, requiresLocation: true },
      },
    },
  });
  return categories;
}

export const MAX_QUERY_LENGTH = 100;

/** Lower case, no accents, no punctuation: "Wi-Fi" and "wifi" read the same. */
function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Search and category filter. Every word of the query must appear somewhere in the service's
 * name, description, category or department, in any order.
 */
export function filterCatalogue(
  categories: CatalogueCategory[],
  { query, categoryId }: { query: string; categoryId: number | null },
): { categories: CatalogueCategory[]; total: number } {
  const words = normalize(query).split(" ").filter(Boolean);
  const result = categories
    .filter((c) => categoryId === null || c.id === categoryId)
    .map((c) => {
      const context = `${c.name} ${c.department.name}`;
      return {
        ...c,
        services: c.services.filter((s) => {
          const haystack = normalize(`${s.name} ${s.description} ${context}`);
          return words.every((word) => haystack.includes(word));
        }),
      };
    })
    .filter((c) => c.services.length > 0);
  return { categories: result, total: result.reduce((n, c) => n + c.services.length, 0) };
}

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

/** Reads ?q= and ?category= from the address; anything odd is ignored, never trusted. */
export function parseCatalogueParams(params: { q?: Param; category?: Param }): {
  query: string;
  categoryId: number | null;
} {
  const query = (first(params.q) ?? "").trim().slice(0, MAX_QUERY_LENGTH);
  const raw = first(params.category) ?? "";
  const id = /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : null;
  return { query, categoryId: id };
}

/** The catalogue's address for a search and category, e.g. /services?q=wifi&category=2. */
export function catalogueAddress(query: string, categoryId: number | null): string {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (categoryId !== null) params.set("category", String(categoryId));
  const search = params.toString();
  return search ? `/services?${search}` : "/services";
}

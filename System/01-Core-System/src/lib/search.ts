/**
 * A case-insensitive "contains" filter that matches the typed text literally. Prisma passes
 * the value into SQL LIKE, where % and _ are wildcards and \ escapes; escaping all three makes
 * "100%" find "100%", not everything.
 */
export function containsText(value: string) {
  return { contains: value.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
}

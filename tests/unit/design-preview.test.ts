import { describe, expect, test } from "vitest";

import { designPreviewEnabled } from "@/lib/design-preview";

/** Final security hardening: a production build doesn't serve the design previews. */
describe("designPreviewEnabled", () => {
  test("a production build hides them unless the flag is exactly 1", () => {
    expect(designPreviewEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(designPreviewEnabled({ NODE_ENV: "production", UNISERVE_DESIGN_PREVIEW: "" })).toBe(
      false,
    );
    expect(designPreviewEnabled({ NODE_ENV: "production", UNISERVE_DESIGN_PREVIEW: "true" })).toBe(
      false,
    );
    expect(designPreviewEnabled({ NODE_ENV: "production", UNISERVE_DESIGN_PREVIEW: "1" })).toBe(
      true,
    );
  });

  test("development serves them", () => {
    expect(designPreviewEnabled({ NODE_ENV: "development" })).toBe(true);
  });

  test("anything other than development needs the flag too: unset, test, a typo", () => {
    for (const NODE_ENV of [undefined, "", "test", "prod", "Development"]) {
      expect(designPreviewEnabled({ NODE_ENV })).toBe(false);
      expect(designPreviewEnabled({ NODE_ENV, UNISERVE_DESIGN_PREVIEW: "1" })).toBe(true);
    }
  });
});

describe("every design preview page", () => {
  // The layout's notFound() alone isn't enough: Next renders a page alongside its layout,
  // so a page that doesn't check for itself still streams its content inside the 404.
  test("checks the flag itself before it renders anything", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const { join } = await import("node:path");
    const root = join(process.cwd(), "src/app/preview");
    const pages = (readdirSync(root, { recursive: true }) as string[])
      .filter((f) => /(^|[\\/])page\.tsx$/.test(f))
      .map((f) => join(root, f));
    expect(pages.length).toBeGreaterThanOrEqual(6);
    for (const page of pages) {
      const source = readFileSync(page, "utf8");
      const body = source.slice(source.indexOf("export default"));
      expect(body, page).toMatch(
        /^export default (async )?function \w+\([^)]*\)[^{]*\{\s*await guardDesignPreview\(\);/s,
      );
    }
  });
});

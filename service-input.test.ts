import { describe, expect, test } from "vitest";

import {
  DESCRIPTION_MAX,
  NAME_MAX,
  normalizeServiceName,
  validateService,
} from "@/features/services/service-input";

/** What an admin types for a Service (US-12, design §5), checked before the database. */
describe("validateService", () => {
  const good = {
    name: "Laptop loan",
    description: "Borrow a laptop for up to two weeks.",
    categoryId: "3",
    requiresLocation: "",
  };

  test("a good service is normalized: spaces collapsed, location flag read", () => {
    const result = validateService({
      ...good,
      name: "  Laptop   loan ",
      description: "  Borrow a laptop\r\nfor two weeks.  ",
      requiresLocation: "on",
    });
    expect(result).toEqual({
      ok: true,
      value: {
        name: "Laptop loan",
        description: "Borrow a laptop\nfor two weeks.",
        categoryId: 3,
        requiresLocation: true,
      },
    });
  });

  test("invisible format characters are refused, so two names can't look the same (B9 review)", () => {
    // A zero-width space would pass the duplicate check yet look like "Laptop loan"; a
    // right-to-left override would show the text reversed.
    for (const name of ["Laptop\u200B loan", "Laptop \u202Eloan", "Lap\u2060top loan"]) {
      expect(validateService({ ...good, name })).toEqual({
        ok: false,
        fieldErrors: { name: "Use letters, digits, spaces and punctuation only." },
      });
    }
    expect(validateService({ ...good, description: "Borrow a laptop\u200B for a week." })).toEqual({
      ok: false,
      fieldErrors: {
        description: "Use letters, digits, spaces, line breaks and punctuation only.",
      },
    });
  });

  test("an unticked location box means no location", () => {
    const result = validateService({ ...good, requiresLocation: undefined });
    expect(result.ok && result.value.requiresLocation).toBe(false);
  });

  test("every missing field is named at once", () => {
    const result = validateService({ name: " ", description: "", categoryId: "" });
    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        name: "Enter the service’s name.",
        description: "Describe the service.",
        categoryId: "Choose one of the categories in the list.",
      },
    });
  });

  test("names of 3 to 120 characters", () => {
    expect(validateService({ ...good, name: "ab" })).toMatchObject({
      ok: false,
      fieldErrors: { name: `Use 3 to ${NAME_MAX} characters.` },
    });
    expect(validateService({ ...good, name: "a".repeat(NAME_MAX) }).ok).toBe(true);
    expect(validateService({ ...good, name: "a".repeat(NAME_MAX + 1) }).ok).toBe(false);
  });

  test("descriptions of 10 to 1,000 characters", () => {
    expect(validateService({ ...good, description: "Too short" })).toMatchObject({
      ok: false,
      fieldErrors: { description: "Use 10 to 1,000 characters." },
    });
    expect(validateService({ ...good, description: "a".repeat(DESCRIPTION_MAX) }).ok).toBe(true);
    expect(validateService({ ...good, description: "a".repeat(DESCRIPTION_MAX + 1) }).ok).toBe(
      false,
    );
  });

  test("control characters are refused, in names and descriptions", () => {
    expect(validateService({ ...good, name: "Laptop\u0000loan" })).toMatchObject({
      ok: false,
      fieldErrors: { name: "Use letters, digits, spaces and punctuation only." },
    });
    expect(
      validateService({ ...good, description: "Borrow a laptop\u0007 for two weeks." }),
    ).toMatchObject({ ok: false, fieldErrors: { description: expect.any(String) } });
  });

  test("a category id must be a plain positive number", () => {
    for (const categoryId of ["0", "-1", "2.5", "1e3", "abc", "9999999999"]) {
      expect(validateService({ ...good, categoryId })).toMatchObject({
        ok: false,
        fieldErrors: { categoryId: "Choose one of the categories in the list." },
      });
    }
  });

  test("normalizeServiceName gives the form duplicates are compared in", () => {
    expect(normalizeServiceName("  Wi－Fi   problem ")).toBe("Wi-Fi problem");
  });
});

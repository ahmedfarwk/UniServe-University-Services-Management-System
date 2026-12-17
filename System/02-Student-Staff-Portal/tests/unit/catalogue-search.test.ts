import { describe, expect, test } from "vitest";

import {
  filterCatalogue,
  parseCatalogueParams,
  type CatalogueCategory,
} from "@/features/services/catalogue";

const CATALOGUE: CatalogueCategory[] = [
  {
    id: 1,
    name: "Student Affairs Services",
    department: { id: 10, name: "Student Affairs Office" },
    services: [
      {
        id: 101,
        name: "Enrollment certificate",
        description: "An official letter for embassies.",
        requiresLocation: false,
      },
      {
        id: 102,
        name: "Academic transcript",
        description: "Your courses and grades.",
        requiresLocation: false,
      },
    ],
  },
  {
    id: 2,
    name: "Technical Support Services",
    department: { id: 20, name: "IT Services" },
    services: [
      {
        id: 201,
        name: "Internet connectivity problem",
        description: "Wi-Fi or wired network problems.",
        requiresLocation: false,
      },
      {
        id: 202,
        name: "Café Wi-Fi",
        description: "Résumé printing kiosk.",
        requiresLocation: false,
      },
    ],
  },
];

const names = (result: ReturnType<typeof filterCatalogue>) =>
  result.categories.flatMap((c) => c.services.map((s) => s.name));

describe("searching and filtering the services catalogue", () => {
  test("no query and no category shows everything, with a total", () => {
    const result = filterCatalogue(CATALOGUE, { query: "", categoryId: null });
    expect(result.total).toBe(4);
    expect(result.categories).toHaveLength(2);
  });

  test("a query matches names, descriptions, categories and departments, in any letter case", () => {
    expect(names(filterCatalogue(CATALOGUE, { query: "TRANSCRIPT", categoryId: null }))).toEqual([
      "Academic transcript",
    ]);
    expect(names(filterCatalogue(CATALOGUE, { query: "embassies", categoryId: null }))).toEqual([
      "Enrollment certificate",
    ]);
    expect(filterCatalogue(CATALOGUE, { query: "it services", categoryId: null }).total).toBe(2);
  });

  test("every word must match, in any order; accents, letter case and punctuation don't matter", () => {
    const network = ["Internet connectivity problem"];
    expect(names(filterCatalogue(CATALOGUE, { query: "wifi network", categoryId: null }))).toEqual(
      network,
    );
    expect(names(filterCatalogue(CATALOGUE, { query: "network WI-FI", categoryId: null }))).toEqual(
      network,
    );
    expect(names(filterCatalogue(CATALOGUE, { query: "cafe resume", categoryId: null }))).toEqual([
      "Café Wi-Fi",
    ]);
    expect(filterCatalogue(CATALOGUE, { query: "wifi transcript", categoryId: null }).total).toBe(
      0,
    );
  });

  test("a category keeps only that category; categories left empty disappear", () => {
    const one = filterCatalogue(CATALOGUE, { query: "", categoryId: 2 });
    expect(one.categories.map((c) => c.id)).toEqual([2]);
    const none = filterCatalogue(CATALOGUE, { query: "transcript", categoryId: 2 });
    expect(none).toEqual({ categories: [], total: 0 });
  });

  test("an unknown category shows nothing rather than everything", () => {
    expect(filterCatalogue(CATALOGUE, { query: "", categoryId: 999 }).total).toBe(0);
  });
});

describe("reading the catalogue's address", () => {
  test("query and category come from the address, trimmed and bounded", () => {
    expect(parseCatalogueParams({ q: "  wifi  ", category: "2" })).toEqual({
      query: "wifi",
      categoryId: 2,
    });
    expect(parseCatalogueParams({ q: ["a", "b"], category: ["3", "4"] })).toEqual({
      query: "a",
      categoryId: 3,
    });
    expect(parseCatalogueParams({ q: "x".repeat(300) }).query).toHaveLength(100);
  });

  test("anything that isn't a positive whole number is no category", () => {
    for (const category of ["", "abc", "-1", "0", "1.5", "2e3", "99999999999"]) {
      expect(parseCatalogueParams({ category }).categoryId).toBeNull();
    }
  });
});

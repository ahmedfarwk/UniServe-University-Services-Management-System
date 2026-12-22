import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  getServiceDetails,
  listServices,
  SERVICES_PAGE_SIZE,
} from "@/features/services/admin-services";
import { getCatalogue } from "@/features/services/catalogue";
import {
  createService,
  setServiceActive,
  updateService,
} from "@/features/services/manage-services";
import { parseServicesParams } from "@/features/services/services-params";
import { assignRequestTo } from "@/features/requests/assign-request";
import { changeRequestStatus } from "@/features/requests/change-status";
import { createRequest } from "@/features/requests/create-request";
import { getRequestFor } from "@/features/requests/request-details";

import {
  actorOf,
  makeAdmin,
  makeDepartment,
  makeRequest,
  makeStaff,
  makeStudent,
  moveRequest,
} from "../support/fixtures";
import { createTestClient, hasTestDatabase, resetTables } from "../support/test-db";

const CLIENT = "local";

/** A gate a test opens when it is ready, to hold a transaction open at a known point. */
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  let reached!: () => void;
  const arrived = new Promise<void>((resolve) => (reached = resolve));
  return {
    open,
    arrived,
    hold: async () => {
      reached();
      await opened;
    },
  };
}

/** A promise's state a moment from now: still waiting on a lock, or done. */
async function stillWaiting(promise: Promise<unknown>, ms = 300): Promise<boolean> {
  const marker = Symbol("waiting");
  const winner = await Promise.race([
    promise.then(() => null),
    new Promise((resolve) => setTimeout(() => resolve(marker), ms)),
  ]);
  return winner === marker;
}

/** Service management (US-12, design §5), against PostgreSQL. */
describe.skipIf(!hasTestDatabase)("service management", () => {
  let db: PrismaClient;
  let other: PrismaClient;
  beforeAll(() => {
    db = createTestClient();
    other = createTestClient();
  });
  afterAll(async () => {
    await Promise.all([db.$disconnect(), other.$disconnect()]);
  });
  beforeEach(async () => {
    await resetTables(db);
  });

  async function world() {
    const it = await makeDepartment(db, "IT Services");
    const library = await makeDepartment(db, "Library");
    const admin = await makeAdmin(db);
    const staff = await makeStaff(db, it.department.id);
    const student = await makeStudent(db);
    return { it, library, admin, staff, student };
  }

  const input = (categoryId: number, over: Record<string, string> = {}) => ({
    name: "Laptop loan",
    description: "Borrow a laptop for up to two weeks.",
    categoryId: String(categoryId),
    requiresLocation: "",
    ...over,
  });

  const audits = (action: string) =>
    db.auditEvent.findMany({ where: { action }, orderBy: { id: "asc" } });

  const versionOf = async (id: number) =>
    (await db.service.findUniqueOrThrow({ where: { id } })).updatedAt.toISOString();

  describe("creating", () => {
    test("the audit log keeps a long name whole, and the old one when it changes", async () => {
      const w = await world();
      const long = `Equipment loan ${"x".repeat(105)}`; // 120 characters, the longest allowed
      const created = await createService(db, {
        actor: actorOf(w.admin),
        input: input(w.it.category.id, { name: long }),
        clientKey: CLIENT,
      });
      if (!created.ok) throw new Error("not created");
      expect((await audits("SERVICE_CREATED"))[0]?.detail).toBe(long);
      await updateService(db, {
        actor: actorOf(w.admin),
        serviceId: created.id,
        version: await versionOf(created.id),
        input: input(w.it.category.id, { name: "Equipment loan" }),
        clientKey: CLIENT,
      });
      expect((await audits("SERVICE_UPDATED"))[0]?.detail).toBe(`name (was “${long}”)`);
    });

    test("an active service in its category, audited, and in the student catalogue", async () => {
      const w = await world();
      const result = await createService(db, {
        actor: actorOf(w.admin),
        input: input(w.it.category.id, { requiresLocation: "on" }),
        clientKey: CLIENT,
      });
      expect(result).toMatchObject({ ok: true });
      if (!result.ok) return;
      const service = await db.service.findUniqueOrThrow({ where: { id: result.id } });
      expect(service).toMatchObject({
        name: "Laptop loan",
        description: "Borrow a laptop for up to two weeks.",
        categoryId: w.it.category.id,
        requiresLocation: true,
        isActive: true,
      });
      expect(await audits("SERVICE_CREATED")).toEqual([
        expect.objectContaining({
          actorId: w.admin.id,
          targetId: String(result.id),
          detail: "Laptop loan",
          clientKey: CLIENT,
        }),
      ]);
      const catalogue = await getCatalogue(db);
      const it = catalogue.find((c) => c.id === w.it.category.id);
      expect(it?.services.map((s) => s.name)).toContain("Laptop loan");
    });

    test("bad input writes nothing", async () => {
      const w = await world();
      const before = await db.service.count();
      const result = await createService(db, {
        actor: actorOf(w.admin),
        input: { name: "x", description: "short", categoryId: "abc" },
        clientKey: CLIENT,
      });
      expect(result).toEqual({
        ok: false,
        reason: "invalid",
        fieldErrors: {
          name: "Use 3 to 120 characters.",
          description: "Use 10 to 1,000 characters.",
          categoryId: "Choose one of the categories in the list.",
        },
      });
      expect(await db.service.count()).toBe(before);
      expect(await audits("SERVICE_CREATED")).toHaveLength(0);
    });

    test("a category that doesn't exist is refused on the category field", async () => {
      const w = await world();
      const result = await createService(db, {
        actor: actorOf(w.admin),
        input: input(999_999),
        clientKey: CLIENT,
      });
      expect(result).toEqual({
        ok: false,
        reason: "invalid",
        fieldErrors: { categoryId: "Choose one of the categories in the list." },
      });
    });

    test("a name already in the category is refused, whatever its case and spacing", async () => {
      const w = await world();
      const result = await createService(db, {
        actor: actorOf(w.admin),
        input: input(w.it.category.id, { name: `  ${w.it.service.name.toUpperCase()}  ` }),
        clientKey: CLIENT,
      });
      expect(result).toEqual({
        ok: false,
        reason: "invalid",
        fieldErrors: { name: "Another service in this category already has this name." },
      });
    });

    test("a deactivated one with the name is pointed out, to activate instead", async () => {
      const w = await world();
      await db.service.update({ where: { id: w.it.service.id }, data: { isActive: false } });
      const result = await createService(db, {
        actor: actorOf(w.admin),
        input: input(w.it.category.id, { name: w.it.service.name.toLowerCase() }),
        clientKey: CLIENT,
      });
      expect(result).toMatchObject({
        ok: false,
        fieldErrors: {
          name: "A deactivated service in this category has this name. Activate it instead of creating another.",
        },
      });
    });

    test("the same name may be used in another category", async () => {
      const w = await world();
      const result = await createService(db, {
        actor: actorOf(w.admin),
        input: input(w.library.category.id, { name: w.it.service.name }),
        clientKey: CLIENT,
      });
      expect(result.ok).toBe(true);
    });

    test("two admins creating the same service at once get one service", async () => {
      const w = await world();
      const second = await makeAdmin(db);
      const results = await Promise.all([
        createService(db, {
          actor: actorOf(w.admin),
          input: input(w.it.category.id),
          clientKey: CLIENT,
        }),
        createService(other, {
          actor: actorOf(second),
          input: input(w.it.category.id, { name: "LAPTOP LOAN" }),
          clientKey: CLIENT,
        }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.find((r) => !r.ok)).toMatchObject({
        reason: "invalid",
        fieldErrors: { name: "Another service in this category already has this name." },
      });
      expect(await db.service.count({ where: { categoryId: w.it.category.id } })).toBe(3);
    });

    test("only an active admin, not on a temporary password, may create", async () => {
      const w = await world();
      const temp = await makeAdmin(db);
      await db.user.update({ where: { id: temp.id }, data: { mustChangePassword: true } });
      const gone = await makeAdmin(db);
      await db.user.update({ where: { id: gone.id }, data: { isActive: false } });
      for (const actor of [w.staff, w.student, temp, gone]) {
        expect(
          await createService(db, {
            actor: actorOf(actor),
            input: input(w.it.category.id),
            clientKey: CLIENT,
          }),
        ).toEqual({ ok: false, reason: "notAllowed" });
      }
      // A forged role in the actor is no help: the database's own row decides.
      expect(
        await createService(db, {
          actor: { ...actorOf(w.staff), role: "ADMIN" },
          input: input(w.it.category.id),
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "notAllowed" });
      expect(await db.service.count({ where: { name: "Laptop loan" } })).toBe(0);
    });
  });

  describe("editing", () => {
    test("name, description and location change; the requests keep their own details", async () => {
      const w = await world();
      const request = await makeRequest(db, w.student.id, w.it.service.id);
      const result = await updateService(db, {
        actor: actorOf(w.admin),
        serviceId: w.it.service.id,
        version: await versionOf(w.it.service.id),
        input: input(w.it.category.id, {
          name: "Printer help",
          description: "Help with the printers in every lab.",
          requiresLocation: "on",
        }),
        clientKey: CLIENT,
      });
      expect(result).toEqual({ ok: true, changed: ["name", "description", "requiresLocation"] });
      expect(await db.service.findUniqueOrThrow({ where: { id: w.it.service.id } })).toMatchObject({
        name: "Printer help",
        requiresLocation: true,
        isActive: true,
      });
      // Turning the location on asks it of new requests only.
      expect(
        await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } }),
      ).toMatchObject({
        title: request.title,
        description: request.description,
        location: null,
        serviceId: w.it.service.id,
        status: "PENDING",
      });
      expect(await audits("SERVICE_UPDATED")).toEqual([
        expect.objectContaining({
          actorId: w.admin.id,
          targetId: String(w.it.service.id),
          // What it was called before, so the log still says which service this was.
          detail: `name (was “${w.it.service.name}”), description, location`,
        }),
      ]);
    });

    test("saving with nothing changed writes nothing", async () => {
      const w = await world();
      const service = await db.service.findUniqueOrThrow({ where: { id: w.it.service.id } });
      const result = await updateService(db, {
        actor: actorOf(w.admin),
        serviceId: service.id,
        version: service.updatedAt.toISOString(),
        input: input(w.it.category.id, {
          name: service.name,
          description: service.description,
        }),
        clientKey: CLIENT,
      });
      expect(result).toEqual({ ok: true, changed: [] });
      expect(await versionOf(service.id)).toBe(service.updatedAt.toISOString());
      expect(await audits("SERVICE_UPDATED")).toHaveLength(0);
    });

    test("a page loaded before someone else's change can't overwrite it", async () => {
      const w = await world();
      const seen = await versionOf(w.it.service.id);
      await db.service.update({
        where: { id: w.it.service.id },
        data: { description: "Changed by another admin meanwhile." },
      });
      const result = await updateService(db, {
        actor: actorOf(w.admin),
        serviceId: w.it.service.id,
        version: seen,
        input: input(w.it.category.id, { name: "Printer help" }),
        clientKey: CLIENT,
      });
      expect(result).toEqual({ ok: false, reason: "stale" });
      expect(await db.service.findUniqueOrThrow({ where: { id: w.it.service.id } })).toMatchObject({
        name: w.it.service.name,
        description: "Changed by another admin meanwhile.",
      });
    });

    test("a version that isn't a time is stale, not an error", async () => {
      const w = await world();
      const result = await updateService(db, {
        actor: actorOf(w.admin),
        serviceId: w.it.service.id,
        version: "yesterday",
        input: input(w.it.category.id),
        clientKey: CLIENT,
      });
      expect(result).toEqual({ ok: false, reason: "stale" });
    });

    test("the category may change while the service has no requests", async () => {
      const w = await world();
      const result = await updateService(db, {
        actor: actorOf(w.admin),
        serviceId: w.it.service.id,
        version: await versionOf(w.it.service.id),
        input: input(w.library.category.id, {
          name: w.it.service.name,
          description: "A test service.",
        }),
        clientKey: CLIENT,
      });
      expect(result).toEqual({ ok: true, changed: ["categoryId"] });
      expect((await audits("SERVICE_UPDATED"))[0]?.detail).toBe(
        `category (was “${w.it.category.name}”)`,
      );
    });

    test("the category is fixed once the service has any request, even a closed one", async () => {
      const w = await world();
      const request = await makeRequest(db, w.student.id, w.it.service.id);
      await moveRequest(db, request.id, { admin: w.admin.id, status: "REJECTED" });
      const result = await updateService(db, {
        actor: actorOf(w.admin),
        serviceId: w.it.service.id,
        version: await versionOf(w.it.service.id),
        input: input(w.library.category.id, {
          name: w.it.service.name,
          description: "A test service.",
        }),
        clientKey: CLIENT,
      });
      expect(result).toEqual({
        ok: false,
        reason: "invalid",
        fieldErrors: {
          categoryId:
            "This service has requests, so its category can’t change: they would move to another department. Create a new service in the other category instead.",
        },
      });
      expect(
        (await db.service.findUniqueOrThrow({ where: { id: w.it.service.id } })).categoryId,
      ).toBe(w.it.category.id);
    });

    test("a rename onto another service's name is refused", async () => {
      const w = await world();
      const result = await updateService(db, {
        actor: actorOf(w.admin),
        serviceId: w.it.service.id,
        version: await versionOf(w.it.service.id),
        input: input(w.it.category.id, { name: w.it.locationService.name.toLowerCase() }),
        clientKey: CLIENT,
      });
      expect(result).toMatchObject({
        ok: false,
        fieldErrors: { name: "Another service in this category already has this name." },
      });
    });

    test("a service may keep its own name in another letter case", async () => {
      const w = await world();
      const result = await updateService(db, {
        actor: actorOf(w.admin),
        serviceId: w.it.service.id,
        version: await versionOf(w.it.service.id),
        input: input(w.it.category.id, {
          name: w.it.service.name.toUpperCase(),
          description: "A test service.",
        }),
        clientKey: CLIENT,
      });
      expect(result).toEqual({ ok: true, changed: ["name"] });
    });

    test("an unknown service is not found; staff and students may not edit", async () => {
      const w = await world();
      const version = await versionOf(w.it.service.id);
      expect(
        await updateService(db, {
          actor: actorOf(w.admin),
          serviceId: 999_999,
          version,
          input: input(w.it.category.id),
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "notFound" });
      for (const actor of [w.staff, w.student]) {
        expect(
          await updateService(db, {
            actor: actorOf(actor),
            serviceId: w.it.service.id,
            version,
            input: input(w.it.category.id),
            clientKey: CLIENT,
          }),
        ).toEqual({ ok: false, reason: "notAllowed" });
      }
    });

    test("a category change waits for a request being sent, then sees it and refuses", async () => {
      const w = await world();
      const sending = gate();
      const sent = createRequest(
        db,
        {
          studentId: w.student.id,
          serviceId: w.it.service.id,
          title: "Printer in lab 3 is jammed",
          description: "The printer shows a paper jam error after every page.",
          location: "",
        },
        sending.hold,
      );
      await sending.arrived;
      const moving = updateService(other, {
        actor: actorOf(w.admin),
        serviceId: w.it.service.id,
        version: await versionOf(w.it.service.id),
        input: input(w.library.category.id, {
          name: w.it.service.name,
          description: "A test service.",
        }),
        clientKey: CLIENT,
      });
      expect(await stillWaiting(moving)).toBe(true);
      sending.open();
      expect(await sent).toMatchObject({ ok: true });
      expect(await moving).toMatchObject({
        ok: false,
        fieldErrors: { categoryId: expect.any(String) },
      });
      expect(
        (await db.service.findUniqueOrThrow({ where: { id: w.it.service.id } })).categoryId,
      ).toBe(w.it.category.id);
    });
  });

  describe("activation", () => {
    test("a deactivated service leaves the catalogue and takes no new requests", async () => {
      const w = await world();
      await makeRequest(db, w.student.id, w.it.service.id);
      const result = await setServiceActive(db, {
        actor: actorOf(w.admin),
        serviceId: w.it.service.id,
        active: false,
        clientKey: CLIENT,
      });
      expect(result).toEqual({ ok: true, openRequests: 1 });
      const names = (await getCatalogue(db)).flatMap((c) => c.services.map((s) => s.name));
      expect(names).not.toContain(w.it.service.name);
      expect(names).toContain(w.it.locationService.name);
      expect(
        await createRequest(db, {
          studentId: w.student.id,
          serviceId: w.it.service.id,
          title: "Another printer problem",
          description: "The second printer jams as well, every page.",
          location: "",
        }),
      ).toEqual({ ok: false, reason: "unavailable" });
      expect(await audits("SERVICE_DEACTIVATED")).toEqual([
        expect.objectContaining({
          actorId: w.admin.id,
          targetId: String(w.it.service.id),
          detail: "1 open request",
        }),
      ]);
    });

    test("its existing requests stay open to read and to work on, to the end", async () => {
      const w = await world();
      const request = await makeRequest(db, w.student.id, w.it.service.id);
      await setServiceActive(db, {
        actor: actorOf(w.admin),
        serviceId: w.it.service.id,
        active: false,
        clientKey: CLIENT,
      });
      expect(await getRequestFor(db, actorOf(w.student), request.requestNumber)).not.toBeNull();
      expect(await getRequestFor(db, actorOf(w.staff), request.requestNumber)).not.toBeNull();
      expect(
        await assignRequestTo(db, {
          actor: actorOf(w.admin),
          requestNumber: request.requestNumber,
          staffId: w.staff.id,
          expectedAssigneeId: null,
          clientKey: CLIENT,
        }),
      ).toMatchObject({ ok: true });
      for (const [expected, to] of [
        ["PENDING", "IN_PROGRESS"],
        ["IN_PROGRESS", "COMPLETED"],
      ] as const) {
        expect(
          await changeRequestStatus(db, {
            actor: actorOf(w.staff),
            requestNumber: request.requestNumber,
            expected,
            to,
            clientKey: CLIENT,
          }),
        ).toMatchObject({ ok: true });
      }
      expect(
        (await db.serviceRequest.findUniqueOrThrow({ where: { id: request.id } })).status,
      ).toBe("COMPLETED");
    });

    test("activating brings it back to the catalogue", async () => {
      const w = await world();
      await db.service.update({ where: { id: w.it.service.id }, data: { isActive: false } });
      expect(
        await setServiceActive(db, {
          actor: actorOf(w.admin),
          serviceId: w.it.service.id,
          active: true,
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: true, openRequests: 0 });
      const names = (await getCatalogue(db)).flatMap((c) => c.services.map((s) => s.name));
      expect(names).toContain(w.it.service.name);
      expect(await audits("SERVICE_ACTIVATED")).toHaveLength(1);
    });

    test("already so: unchanged, and nothing is recorded", async () => {
      const w = await world();
      expect(
        await setServiceActive(db, {
          actor: actorOf(w.admin),
          serviceId: w.it.service.id,
          active: true,
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "unchanged" });
      expect(await audits("SERVICE_ACTIVATED")).toHaveLength(0);
    });

    test("staff and students may not; an unknown service is not found", async () => {
      const w = await world();
      for (const actor of [w.staff, w.student]) {
        expect(
          await setServiceActive(db, {
            actor: actorOf(actor),
            serviceId: w.it.service.id,
            active: false,
            clientKey: CLIENT,
          }),
        ).toEqual({ ok: false, reason: "notAllowed" });
      }
      expect(
        await setServiceActive(db, {
          actor: actorOf(w.admin),
          serviceId: 999_999,
          active: false,
          clientKey: CLIENT,
        }),
      ).toEqual({ ok: false, reason: "notFound" });
      expect(
        (await db.service.findUniqueOrThrow({ where: { id: w.it.service.id } })).isActive,
      ).toBe(true);
    });

    test("a request sent while a deactivation is saving waits, then is refused", async () => {
      const w = await world();
      const saving = gate();
      const deactivating = setServiceActive(
        db,
        { actor: actorOf(w.admin), serviceId: w.it.service.id, active: false, clientKey: CLIENT },
        saving.hold,
      );
      await saving.arrived;
      const sent = createRequest(other, {
        studentId: w.student.id,
        serviceId: w.it.service.id,
        title: "Printer in lab 3 is jammed",
        description: "The printer shows a paper jam error after every page.",
        location: "",
      });
      expect(await stillWaiting(sent)).toBe(true);
      saving.open();
      expect(await deactivating).toEqual({ ok: true, openRequests: 0 });
      expect(await sent).toEqual({ ok: false, reason: "unavailable" });
    });

    test("a deactivation waits for a request already being sent, and counts it", async () => {
      const w = await world();
      const sending = gate();
      const sent = createRequest(
        db,
        {
          studentId: w.student.id,
          serviceId: w.it.service.id,
          title: "Printer in lab 3 is jammed",
          description: "The printer shows a paper jam error after every page.",
          location: "",
        },
        sending.hold,
      );
      await sending.arrived;
      const deactivating = setServiceActive(other, {
        actor: actorOf(w.admin),
        serviceId: w.it.service.id,
        active: false,
        clientKey: CLIENT,
      });
      expect(await stillWaiting(deactivating)).toBe(true);
      sending.open();
      expect(await sent).toMatchObject({ ok: true });
      expect(await deactivating).toEqual({ ok: true, openRequests: 1 });
    });
  });

  describe("the list and one service", () => {
    test("every service, inactive too, with search, filters, counts and request figures", async () => {
      const w = await world();
      await db.service.update({ where: { id: w.library.service.id }, data: { isActive: false } });
      const open = await makeRequest(db, w.student.id, w.it.service.id);
      const done = await makeRequest(db, w.student.id, w.it.service.id);
      await moveRequest(db, done.id, { admin: w.admin.id, status: "REJECTED" });
      void open;

      const all = await listServices(db, parseServicesParams({}));
      expect(all.total).toBe(4);
      expect(all.counts).toEqual({ all: 4, active: 3, inactive: 1 });
      expect(all.rows.map((r) => r.name)).toEqual([
        "IT Services Repair",
        "IT Services Service",
        "Library Repair",
        "Library Service",
      ]);
      expect(all.rows.find((r) => r.id === w.it.service.id)).toMatchObject({
        categoryName: "IT Services Category",
        departmentName: "IT Services",
        isActive: true,
        requiresLocation: false,
        openRequests: 1,
        totalRequests: 2,
      });

      const inactive = await listServices(db, parseServicesParams({ status: "inactive" }));
      expect(inactive.rows.map((r) => r.id)).toEqual([w.library.service.id]);
      expect(inactive.counts).toEqual({ all: 4, active: 3, inactive: 1 });

      const byDepartment = await listServices(
        db,
        parseServicesParams({ department: String(w.library.department.id) }),
      );
      expect(byDepartment.rows.map((r) => r.name)).toEqual(["Library Repair", "Library Service"]);
      expect(byDepartment.counts).toEqual({ all: 2, active: 1, inactive: 1 });

      const byCategory = await listServices(
        db,
        parseServicesParams({ category: String(w.it.category.id), q: "repair" }),
      );
      expect(byCategory.rows.map((r) => r.name)).toEqual(["IT Services Repair"]);

      // The search reads descriptions, categories and departments too, and treats % literally.
      expect((await listServices(db, parseServicesParams({ q: "needs a location" }))).total).toBe(
        2,
      );
      expect((await listServices(db, parseServicesParams({ q: "library" }))).total).toBe(2);
      expect((await listServices(db, parseServicesParams({ q: "%" }))).total).toBe(0);

      const busiest = await listServices(db, parseServicesParams({ sort: "requests" }));
      expect(busiest.rows[0]?.id).toBe(w.it.service.id);
      expect(all.categories.map((c) => c.name)).toEqual([
        "IT Services Category",
        "Library Category",
      ]);
      expect(all.departments.map((d) => d.name)).toEqual(["IT Services", "Library"]);
    });

    test("20 to a page; a page past the end shows the last one", async () => {
      const w = await world();
      await db.service.createMany({
        data: Array.from({ length: 21 }, (_, n) => ({
          name: `Extra service ${String(n).padStart(2, "0")}`,
          description: "One of many services.",
          categoryId: w.it.category.id,
        })),
      });
      const first = await listServices(db, parseServicesParams({}));
      expect(SERVICES_PAGE_SIZE).toBe(20);
      expect(first).toMatchObject({ total: 25, page: 1, pageCount: 2 });
      expect(first.rows).toHaveLength(20);
      const far = await listServices(db, parseServicesParams({ page: "9" }));
      expect(far.page).toBe(2);
      expect(far.rows).toHaveLength(5);
    });

    test("one service: its figures, what may be done, and its history, newest first", async () => {
      const w = await world();
      await makeRequest(db, w.student.id, w.it.service.id);
      const created = await createService(db, {
        actor: actorOf(w.admin),
        input: input(w.it.category.id),
        clientKey: CLIENT,
      });
      if (!created.ok) throw new Error("not created");
      await setServiceActive(db, {
        actor: actorOf(w.admin),
        serviceId: created.id,
        active: false,
        clientKey: CLIENT,
      });

      const fresh = await getServiceDetails(db, actorOf(w.admin), created.id);
      expect(fresh).toMatchObject({
        id: created.id,
        name: "Laptop loan",
        isActive: false,
        categoryId: w.it.category.id,
        categoryName: "IT Services Category",
        departmentName: "IT Services",
        openRequests: 0,
        totalRequests: 0,
        version: await versionOf(created.id),
        actions: { edit: true, changeCategory: true, activate: true, deactivate: false },
      });
      expect(fresh?.history.map((e) => [e.action, e.actorName])).toEqual([
        ["SERVICE_DEACTIVATED", w.admin.fullName],
        ["SERVICE_CREATED", w.admin.fullName],
      ]);
      expect(fresh?.categories.map((c) => [c.name, c.departmentName])).toEqual([
        ["IT Services Category", "IT Services"],
        ["Library Category", "Library"],
      ]);

      const used = await getServiceDetails(db, actorOf(w.admin), w.it.service.id);
      expect(used).toMatchObject({
        openRequests: 1,
        totalRequests: 1,
        actions: { changeCategory: false, deactivate: true },
      });
    });

    test("an unknown service, or anyone but an admin, gets nothing", async () => {
      const w = await world();
      expect(await getServiceDetails(db, actorOf(w.admin), 999_999)).toBeNull();
      expect(await getServiceDetails(db, actorOf(w.staff), w.it.service.id)).toBeNull();
      expect(await getServiceDetails(db, actorOf(w.student), w.it.service.id)).toBeNull();
    });
  });
});

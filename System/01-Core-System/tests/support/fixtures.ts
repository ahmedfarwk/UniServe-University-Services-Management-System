import type { PrismaClient, RequestStatus } from "@/generated/prisma/client";

// A placeholder value; these tests never check passwords.
const HASH = "scrypt$1024$8$1$c2FsdA==$aGFzaA==";

let counter = 0;
const next = () => ++counter;

export async function makeDepartment(db: PrismaClient, name = `Department ${next()}`) {
  const department = await db.department.create({ data: { name } });
  const category = await db.serviceCategory.create({
    data: { name: `${name} Category`, departmentId: department.id },
  });
  const service = await db.service.create({
    data: { name: `${name} Service`, description: "A test service.", categoryId: category.id },
  });
  const locationService = await db.service.create({
    data: {
      name: `${name} Repair`,
      description: "A test service that needs a location.",
      categoryId: category.id,
      requiresLocation: true,
    },
  });
  return { department, category, service, locationService };
}

export async function makeStudentRecord(db: PrismaClient, isActive = true) {
  const studentCode = `2099${String(next()).padStart(4, "0")}`;
  return db.studentRecord.create({
    data: { studentCode, fullName: `Student ${studentCode}`, isActive },
  });
}

export async function makeStudent(db: PrismaClient) {
  const record = await makeStudentRecord(db);
  return db.user.create({
    data: {
      role: "STUDENT",
      fullName: record.fullName,
      studentCode: record.studentCode,
      passwordHash: HASH,
    },
  });
}

export async function makeStaff(db: PrismaClient, departmentId: number) {
  const n = next();
  return db.user.create({
    data: {
      role: "STAFF",
      fullName: `Staff ${n}`,
      username: `staff.${n}`,
      employeeId: `EMP-${n}`,
      departmentId,
      passwordHash: HASH,
    },
  });
}

export async function makeAdmin(db: PrismaClient) {
  const n = next();
  return db.user.create({
    data: { role: "ADMIN", fullName: `Admin ${n}`, username: `admin.${n}`, passwordHash: HASH },
  });
}

export async function makeRequest(
  db: PrismaClient,
  studentId: string,
  serviceId: number,
  extra: { location?: string } = {},
) {
  // With its creation row, in one transaction, as create-request.ts does: the database
  // refuses a request whose creation isn't in its timeline.
  return db.$transaction(async (tx) => {
    const request = await tx.serviceRequest.create({
      data: {
        title: "Printer in lab 3 is jammed",
        description: "The printer shows a paper jam error after every page.",
        studentId,
        serviceId,
        ...extra,
      },
    });
    await tx.requestStatusHistory.create({
      data: {
        requestId: request.id,
        kind: "CREATED",
        newStatus: "PENDING",
        changedById: studentId,
      },
    });
    return request;
  });
}

export { HASH as PLACEHOLDER_HASH };

/**
 * Assigns (or, with `to: null`, unassigns) a Request the way the Admin pages will (B7): the
 * assignee and its timeline row in one transaction.
 */
export async function assignRequest(
  db: PrismaClient,
  requestId: number,
  { by, to }: { by: string; to: string | null },
) {
  await db.$transaction([
    db.serviceRequest.update({ where: { id: requestId }, data: { assignedStaffId: to } }),
    db.requestStatusHistory.create({
      data: { requestId, kind: to ? "ASSIGNED" : "UNASSIGNED", assignedToId: to, changedById: by },
    }),
  ]);
}

/**
 * Changes a Request's status the way the staff and admin pages will (B6, B7): only from the
 * status the user saw, with its timeline row, in one transaction.
 */
export async function changeStatus(
  db: PrismaClient,
  requestId: number,
  { by, from, to, reason }: { by: string; from: RequestStatus; to: RequestStatus; reason?: string },
) {
  await db.$transaction(async (tx) => {
    const changed = await tx.serviceRequest.updateMany({
      where: { id: requestId, status: from },
      data: { status: to, rejectionReason: to === "REJECTED" ? (reason ?? null) : undefined },
    });
    if (changed.count !== 1) throw new Error("The request was not in the expected status.");
    await tx.requestStatusHistory.create({
      data: { requestId, kind: "STATUS_CHANGED", oldStatus: from, newStatus: to, changedById: by },
    });
  });
}

/** The acting user, as pages and actions pass it to the data layer (lib/authz). */
export function actorOf(user: {
  id: string;
  role: "STUDENT" | "STAFF" | "ADMIN";
  departmentId: number | null;
}) {
  return { id: user.id, role: user.role, departmentId: user.departmentId };
}

/**
 * Creates a Request with its creation row, as a test needs it shaped (any title or time).
 * The database refuses a request whose creation isn't in its timeline.
 */
export async function insertRequest(
  db: PrismaClient,
  data: {
    title: string;
    description: string;
    studentId: string;
    serviceId: number;
    createdAt?: Date;
    location?: string | null;
  },
) {
  return db.$transaction(async (tx) => {
    const request = await tx.serviceRequest.create({ data });
    await tx.requestStatusHistory.create({
      data: {
        requestId: request.id,
        kind: "CREATED",
        newStatus: "PENDING",
        changedById: data.studentId,
        ...(data.createdAt ? { changedAt: data.createdAt } : {}),
      },
    });
    return request;
  });
}

/**
 * Moves a test Request to an assignee and a status in one transaction, writing the timeline
 * rows the database requires: an assignment by `admin`, then each lifecycle step by `by`
 * (the admin unless given; the database accepts the assignee or an admin).
 * Pending → Completed goes through In Progress, as the lifecycle demands.
 */
export async function moveRequest(
  db: PrismaClient,
  requestId: number,
  {
    admin,
    by = admin,
    assignTo,
    status,
    reason = "Not something we can do.",
    at,
  }: {
    admin: string;
    by?: string;
    assignTo?: string | null;
    status?: RequestStatus;
    reason?: string;
    at?: Date;
  },
) {
  await db.$transaction(async (tx) => {
    const current = await tx.serviceRequest.findUniqueOrThrow({ where: { id: requestId } });
    const when = at ? { changedAt: at } : {};
    if (assignTo !== undefined && assignTo !== current.assignedStaffId) {
      await tx.serviceRequest.update({
        where: { id: requestId },
        data: { assignedStaffId: assignTo },
      });
      await tx.requestStatusHistory.create({
        data: {
          requestId,
          kind: assignTo ? "ASSIGNED" : "UNASSIGNED",
          assignedToId: assignTo,
          changedById: admin,
          ...when,
        },
      });
    }
    const steps: RequestStatus[] =
      status === undefined || status === current.status
        ? []
        : status === "COMPLETED" && current.status === "PENDING"
          ? ["IN_PROGRESS", "COMPLETED"]
          : [status];
    let from = current.status;
    for (const to of steps) {
      await tx.serviceRequest.update({
        where: { id: requestId },
        data: { status: to, ...(to === "REJECTED" ? { rejectionReason: reason } : {}) },
      });
      await tx.requestStatusHistory.create({
        data: {
          requestId,
          kind: "STATUS_CHANGED",
          oldStatus: from,
          newStatus: to,
          changedById: by,
          note: to === "REJECTED" ? reason : null,
          ...when,
        },
      });
      from = to;
    }
  });
}

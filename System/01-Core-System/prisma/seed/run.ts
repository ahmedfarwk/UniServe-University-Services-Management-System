import type { PrismaClient, RequestStatus } from "@/generated/prisma/client";
import { hashPassword } from "@/lib/auth/password";

import { ADMINS, DEPARTMENTS, SAMPLE_REQUESTS, STAFF, STUDENT_RECORDS } from "./data";

type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

const SEED_LOCK_KEY = 2026_1213; // any fixed number; serializes concurrent seed runs
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/**
 * Refuses to seed demo accounts where they could become real (design §11):
 * production builds and HTTPS deployments. Returns the demo password.
 */
export function assertSeedAllowed(env: Record<string, string | undefined>): string {
  if (env.NODE_ENV === "production") {
    throw new Error("The demo seed refuses to run when NODE_ENV is production.");
  }
  if (env.APP_URL?.startsWith("https://")) {
    throw new Error(
      "The demo seed refuses to run against an HTTPS deployment (APP_URL starts with https://).",
    );
  }
  const password = env.SEED_DEMO_PASSWORD;
  if (!password) {
    throw new Error("Set SEED_DEMO_PASSWORD in .env first; every demo account uses it.");
  }
  if (password.length < 12) {
    throw new Error("SEED_DEMO_PASSWORD must be at least 12 characters.");
  }
  return password;
}

export type SeedSummary = {
  departments: number;
  services: number;
  studentRecords: number;
  usersCreated: number;
  sampleRequestsCreated: number;
};

/**
 * Creates whatever demo data is missing and changes nothing that exists, so it
 * is safe to run again. Concurrent runs wait on one advisory lock.
 */
export async function runSeed(
  db: PrismaClient,
  options: { demoPassword: string },
): Promise<SeedSummary> {
  const people = [
    ...STUDENT_RECORDS.filter((r) => r.registered).map((r) => r.studentCode),
    ...STAFF.map((s) => s.username),
    ...ADMINS.map((a) => a.username),
  ];
  // Hash outside the transaction: scrypt is slow on purpose. Each account gets its own salt.
  const hashes = new Map(
    await Promise.all(
      people.map(async (key) => [key, await hashPassword(options.demoPassword)] as const),
    ),
  );

  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(${SEED_LOCK_KEY})::text`;
      const departments = await seedCatalogue(tx);
      const usersCreated = await seedPeople(tx, hashes);
      const sampleRequestsCreated =
        (await tx.serviceRequest.count()) === 0 ? await seedRequests(tx) : 0;
      return {
        departments,
        services: await tx.service.count(),
        studentRecords: await tx.studentRecord.count(),
        usersCreated,
        sampleRequestsCreated,
      };
    },
    { timeout: 120_000, maxWait: 120_000 },
  );
}

async function seedCatalogue(tx: Tx): Promise<number> {
  for (const d of DEPARTMENTS) {
    const department = await tx.department.upsert({
      where: { name: d.name },
      create: { name: d.name },
      update: {},
    });
    const category = await tx.serviceCategory.upsert({
      where: { name: d.category },
      create: { name: d.category, departmentId: department.id },
      update: {},
    });
    const requiresLocation = "requiresLocation" in d && d.requiresLocation;
    const services = [
      ...d.services.map((s) => ({ ...s, isActive: true })),
      ...("inactiveService" in d ? [{ ...d.inactiveService, isActive: false }] : []),
    ];
    for (const s of services) {
      await tx.service.upsert({
        where: { categoryId_name: { categoryId: category.id, name: s.name } },
        create: { ...s, requiresLocation, categoryId: category.id },
        update: {},
      });
    }
  }
  return tx.department.count();
}

async function seedPeople(tx: Tx, hashes: Map<string, string>): Promise<number> {
  let created = 0;
  const hashFor = (key: string) => {
    const hash = hashes.get(key);
    if (!hash) throw new Error(`No password hash prepared for ${key}.`);
    return hash;
  };

  for (const r of STUDENT_RECORDS) {
    // Student Records belong to the seed in v1.0, so name and status follow the data file.
    await tx.studentRecord.upsert({
      where: { studentCode: r.studentCode },
      create: { studentCode: r.studentCode, fullName: r.fullName, isActive: r.isActive },
      update: { fullName: r.fullName, isActive: r.isActive },
    });
    if (r.registered && !(await tx.user.findUnique({ where: { studentCode: r.studentCode } }))) {
      await tx.user.create({
        data: {
          role: "STUDENT",
          studentCode: r.studentCode,
          fullName: r.fullName,
          passwordHash: hashFor(r.studentCode),
        },
      });
      created += 1;
    }
  }

  for (const s of STAFF) {
    if (await tx.user.findUnique({ where: { username: s.username } })) continue;
    const department = await tx.department.findUniqueOrThrow({ where: { name: s.department } });
    await tx.user.create({
      data: {
        role: "STAFF",
        username: s.username,
        fullName: s.fullName,
        employeeId: s.employeeId,
        departmentId: department.id,
        passwordHash: hashFor(s.username),
      },
    });
    created += 1;
  }

  for (const a of ADMINS) {
    if (await tx.user.findUnique({ where: { username: a.username } })) continue;
    await tx.user.create({
      data: {
        role: "ADMIN",
        username: a.username,
        fullName: a.fullName,
        passwordHash: hashFor(a.username),
      },
    });
    created += 1;
  }
  return created;
}

const STATUS_LABEL: Record<RequestStatus, string> = {
  PENDING: "Pending",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
  REJECTED: "Rejected",
};

/** Builds each sample Request through the same steps the app will use, with past timestamps. */
async function seedRequests(tx: Tx): Promise<number> {
  const users = await tx.user.findMany();
  const byKey = new Map(users.map((u) => [u.studentCode ?? u.username!, u]));
  const person = (key: string) => {
    const user = byKey.get(key);
    if (!user) throw new Error(`Seed refers to an unknown account: ${key}`);
    return user;
  };
  const now = Date.now();
  const readBefore = now - 3 * DAY; // older notifications count as read

  for (const [index, sample] of SAMPLE_REQUESTS.entries()) {
    const student = person(sample.student);
    const service = await tx.service.findFirstOrThrow({ where: { name: sample.service } });
    const createdAt = new Date(
      sample.daysAgo === 0
        ? now - 2 * HOUR
        : now - sample.daysAgo * DAY + (index % 5) * 17 * 60 * 1000,
    );
    const request = await tx.serviceRequest.create({
      data: {
        title: sample.title,
        description: sample.description,
        location: sample.location,
        studentId: student.id,
        serviceId: service.id,
        createdAt,
        updatedAt: createdAt,
      },
    });
    await tx.requestStatusHistory.create({
      data: {
        requestId: request.id,
        kind: "CREATED",
        newStatus: "PENDING",
        changedById: student.id,
        changedAt: createdAt,
      },
    });

    let status: RequestStatus = "PENDING";
    let assigneeId: string | null = null;
    const notify = async (userId: string | null, actorId: string, message: string, at: Date) => {
      if (!userId || userId === actorId) return; // nobody is notified of their own action
      await tx.notification.create({
        data: {
          userId,
          requestId: request.id,
          message,
          createdAt: at,
          isRead: at.getTime() < readBefore,
        },
      });
    };

    for (const [stepIndex, step] of sample.steps.entries()) {
      const at = new Date(createdAt.getTime() + (stepIndex + 1) * 2.5 * HOUR);
      const n = request.requestNumber;

      if ("assign" in step) {
        const admin = person(step.by);
        const staff = person(step.assign);
        await tx.serviceRequest.update({
          where: { id: request.id },
          data: { assignedStaffId: staff.id, updatedAt: at },
        });
        await tx.requestStatusHistory.create({
          data: {
            requestId: request.id,
            kind: "ASSIGNED",
            assignedToId: staff.id,
            changedById: admin.id,
            changedAt: at,
          },
        });
        assigneeId = staff.id;
        await notify(
          student.id,
          admin.id,
          `Your request ${n} was assigned to ${staff.fullName}.`,
          at,
        );
        await notify(staff.id, admin.id, `Request ${n} was assigned to you.`, at);
      } else if ("status" in step || "reject" in step) {
        const actor = person(step.by);
        const next: RequestStatus = "status" in step ? step.status : "REJECTED";
        const rejectionReason = "reject" in step ? step.reject : undefined;
        await tx.serviceRequest.update({
          where: { id: request.id },
          data: { status: next, rejectionReason, updatedAt: at },
        });
        await tx.requestStatusHistory.create({
          data: {
            requestId: request.id,
            kind: "STATUS_CHANGED",
            oldStatus: status,
            newStatus: next,
            changedById: actor.id,
            note: "note" in step ? step.note : undefined,
            changedAt: at,
          },
        });
        status = next;
        await notify(student.id, actor.id, `Your request ${n} is now ${STATUS_LABEL[next]}.`, at);
        if (actor.role === "ADMIN")
          await notify(assigneeId, actor.id, `Request ${n} is now ${STATUS_LABEL[next]}.`, at);
      } else {
        const author = step.by === "student" ? student : person(step.by);
        await tx.comment.create({
          data: {
            requestId: request.id,
            authorId: author.id,
            content: step.comment,
            createdAt: at,
          },
        });
        if (author.id === student.id) {
          await notify(assigneeId, author.id, `${student.fullName} commented on request ${n}.`, at);
        } else {
          await notify(student.id, author.id, `New comment on your request ${n}.`, at);
          if (author.role === "ADMIN")
            await notify(assigneeId, author.id, `New comment on request ${n}.`, at);
        }
      }
    }
  }
  return SAMPLE_REQUESTS.length;
}

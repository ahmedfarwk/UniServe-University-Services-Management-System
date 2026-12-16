/**
 * Seeds the end-to-end accounts into the test database. Run by tests/e2e/global-setup.ts
 * through tsx (the generated Prisma client is ES-module code, which Playwright's loader
 * can't import). Reads DATABASE_URL_TEST and E2E_PASSWORD from the environment.
 */
import { config } from "dotenv";

import { hashPassword } from "@/lib/auth/password";
import { createPrismaClient } from "@/lib/db";

import { runSeed } from "../../prisma/seed/run";
import { testDatabaseUrl } from "../support/test-database-url";
import type { PrismaClient, RequestStatus } from "@/generated/prisma/client";

import {
  accountsFor,
  BUSY_REQUESTS,
  DETAIL_REQUESTS,
  LISTED_NOTIFICATIONS,
  LISTER_REQUESTS,
  OWNER_REQUEST_TITLE,
  REJECTION_REASON,
  STAFF_QUESTION,
  STUDENT_ANSWER,
  OTHER_NOTIFICATION,
  OTHER_REQUEST_TITLE,
  PROJECTS,
  OVERSIGHT_REQUESTS,
  QUEUE_REQUESTS,
  QUEUE_STUDENT_COMMENTS,
} from "./accounts";

async function main() {
  config({ quiet: true });
  const url = testDatabaseUrl();
  const password = process.env.E2E_PASSWORD;
  if (!url || !password) throw new Error("Needs DATABASE_URL_TEST and E2E_PASSWORD.");
  const db = createPrismaClient(url);
  try {
    await runSeed(db, { demoPassword: password });
    const department = await db.department.findFirstOrThrow({ orderBy: { id: "asc" } });
    const passwordHash = await hashPassword(password);

    for (const project of PROJECTS) {
      const a = accountsFor(project);
      await db.studentRecord.createMany({
        data: [
          { studentCode: a.student.code, fullName: a.student.name },
          ...a.freeCodes.map((studentCode, n) => ({ studentCode, fullName: a.freeName(n + 1) })),
          { studentCode: a.inactiveCode, fullName: "Closed Record", isActive: false },
        ],
      });
      await db.user.create({
        data: {
          role: "STUDENT",
          studentCode: a.student.code,
          fullName: a.student.name,
          passwordHash,
        },
      });
      const staff = (username: string, fullName: string, extra = {}) =>
        db.user.create({
          data: {
            role: "STAFF",
            username,
            fullName,
            employeeId: `EMP-${username}`,
            departmentId: department.id,
            passwordHash,
            ...extra,
          },
        });
      await staff(a.staff.username, a.staff.name);
      await staff(a.temporary.username, a.temporary.name, { mustChangePassword: true });
      await staff(a.inactiveStaff.username, "Former Staff", { isActive: false });
      await staff(a.lockout.username, "Lockout Target");
      await db.user.create({
        data: { role: "ADMIN", username: a.admin.username, fullName: a.admin.name, passwordHash },
      });

      const pw = a.passwordChange;
      for (const s of [pw.student, pw.race]) {
        await db.studentRecord.create({ data: { studentCode: s.code, fullName: s.name } });
        await db.user.create({
          data: { role: "STUDENT", studentCode: s.code, fullName: s.name, passwordHash },
        });
      }
      await staff(pw.staff.username, pw.staff.name);
      await staff(pw.unchanged.username, pw.unchanged.name);
      await staff(pw.guessed.username, pw.guessed.name);
      await db.user.create({
        data: { role: "ADMIN", username: pw.admin.username, fullName: pw.admin.name, passwordHash },
      });
      await db.user.create({
        data: {
          role: "ADMIN",
          username: pw.temporary.username,
          fullName: pw.temporary.name,
          passwordHash,
          mustChangePassword: true,
        },
      });

      // Batch B3: Student Home and the services catalogue.
      const home = a.home;
      const students: Record<string, string> = {};
      for (const s of [home.busy, home.empty, home.other]) {
        await db.studentRecord.create({ data: { studentCode: s.code, fullName: s.name } });
        const user = await db.user.create({
          data: { role: "STUDENT", studentCode: s.code, fullName: s.name, passwordHash },
        });
        students[s.code] = user.id;
      }
      const busyId = students[home.busy.code]!;
      const otherId = students[home.other.code]!;
      const made: { id: number; title: string }[] = [];
      for (const r of BUSY_REQUESTS) {
        made.push(
          await makeRequest(
            db,
            busyId,
            r.service,
            r.title,
            r.status,
            r.daysAgo,
            "location" in r ? r.location : undefined,
          ),
        );
      }
      // Five notifications for the busy student, the newest three unread.
      for (const [n, r] of made.slice(-5).entries()) {
        await db.notification.create({
          data: {
            userId: busyId,
            requestId: r.id,
            message: `Update on “${r.title}”`,
            isRead: n < 2,
            createdAt: new Date(Date.now() - (5 - n) * HOUR),
          },
        });
      }
      const theirs = await makeRequest(
        db,
        otherId,
        "Enrollment certificate",
        OTHER_REQUEST_TITLE,
        "COMPLETED",
        0,
      );
      await db.notification.create({
        data: { userId: otherId, requestId: theirs.id, message: OTHER_NOTIFICATION },
      });

      // Batch B4: Create Request and My Requests.
      const people: Record<string, string> = {};
      for (const p of Object.values(a.requests)) {
        await db.studentRecord.create({ data: { studentCode: p.code, fullName: p.name } });
        const user = await db.user.create({
          data: { role: "STUDENT", studentCode: p.code, fullName: p.name, passwordHash },
        });
        people[p.code] = user.id;
      }
      for (const r of LISTER_REQUESTS) {
        await makeRequest(
          db,
          people[a.requests.lister.code]!,
          r.service,
          r.title,
          r.status,
          r.daysAgo,
        );
      }

      // Batch B5: request details and notifications.
      const b5: Record<string, string> = {};
      for (const p of [...Object.values(a.details), ...Object.values(a.notifications)]) {
        await db.studentRecord.create({ data: { studentCode: p.code, fullName: p.name } });
        const user = await db.user.create({
          data: { role: "STUDENT", studentCode: p.code, fullName: p.name, passwordHash },
        });
        b5[p.code] = user.id;
      }
      const reader = b5[a.details.reader.code]!;
      const D = DETAIL_REQUESTS;
      const completed = await makeRequest(
        db,
        reader,
        D.completed.service,
        D.completed.title,
        "COMPLETED",
        D.completed.daysAgo,
      );
      const rejected = await makeRequest(
        db,
        reader,
        D.rejected.service,
        D.rejected.title,
        "REJECTED",
        D.rejected.daysAgo,
      );
      const active = await makeRequest(
        db,
        reader,
        D.inProgress.service,
        D.inProgress.title,
        "IN_PROGRESS",
        D.inProgress.daysAgo,
      );
      // The conversation on the active request: the staff member asks, the student answers.
      await db.comment.create({
        data: {
          requestId: active.id,
          authorId: active.staffId,
          content: STAFF_QUESTION,
          createdAt: new Date(active.createdAt.getTime() + 3 * HOUR),
        },
      });
      await db.comment.create({
        data: {
          requestId: active.id,
          authorId: reader,
          content: STUDENT_ANSWER,
          createdAt: new Date(active.createdAt.getTime() + 5 * HOUR),
        },
      });
      for (const [r, message, isRead] of [
        [completed, `Your request “${completed.title}” was completed.`, true],
        [rejected, `Your request “${rejected.title}” was rejected.`, false],
        [active, `${D.inProgress.title}: a staff member replied.`, false],
      ] as const) {
        await db.notification.create({
          data: { userId: reader, requestId: r.id, message, isRead },
        });
      }

      // The commenter: one request in progress with an assignee, one still waiting.
      const commenter = b5[a.details.commenter.code]!;
      await makeRequest(
        db,
        commenter,
        "Internet connectivity problem",
        "Printer queue stuck in lab 5",
        "IN_PROGRESS",
        2,
      );
      await makeRequest(
        db,
        commenter,
        "Replacement student ID card",
        "New ID card after a name change",
        "PENDING",
        1,
      );

      await makeRequest(
        db,
        b5[a.details.owner.code]!,
        "Enrollment certificate",
        OWNER_REQUEST_TITLE,
        "PENDING",
        1,
      );

      // Notifications: a long list; one to mark; several to mark at once; one to open.
      const notify = async (code: string, count: number, unreadFrom = 0) => {
        const studentId = b5[code]!;
        const request = await makeRequest(
          db,
          studentId,
          "Academic transcript",
          `Transcript copy ${code}`,
          "IN_PROGRESS",
          3,
        );
        for (let n = 0; n < count; n += 1) {
          await db.notification.create({
            data: {
              userId: studentId,
              requestId: request.id,
              message: `Update ${String(n + 1).padStart(2, "0")} on your transcript request.`,
              isRead: n < unreadFrom,
              createdAt: new Date(Date.now() - (count - n) * HOUR),
            },
          });
        }
      };
      await notify(a.notifications.list.code, LISTED_NOTIFICATIONS, 10);
      await notify(a.notifications.markOne.code, 3);
      await notify(a.notifications.markAll.code, 4, 1);
      await notify(a.notifications.open.code, 2);

      await seedQueue(db, a.queue, passwordHash);
      await seedOversight(db, a.oversight, passwordHash);
      await seedUsers(db, a.users, passwordHash);
      await seedServices(db, a.services, passwordHash);
    }
  } finally {
    await db.$disconnect();
  }
}

/**
 * Batch B6: Queue Desk and Works Desk with their staff and requests, made the way the app
 * makes them: sent by the student, assigned by an admin, moved on by the assignee. The desks'
 * services are closed afterwards, so no student's catalogue shows them.
 */
async function seedQueue(
  db: PrismaClient,
  q: ReturnType<typeof accountsFor>["queue"],
  passwordHash: string,
) {
  const desk = async (name: string) => {
    const department = await db.department.create({ data: { name } });
    const category = await db.serviceCategory.create({
      data: { name: `${name} services`, departmentId: department.id },
    });
    const service = await db.service.create({
      data: {
        name: `${name} request`,
        description: "A service for the end-to-end tests.",
        categoryId: category.id,
      },
    });
    return { department, service };
  };
  const queueDesk = await desk(q.desk);
  const worksDesk = await desk(q.works);
  const staff = (who: { username: string; name: string }, departmentId: number) =>
    db.user.create({
      data: {
        role: "STAFF",
        username: who.username,
        fullName: who.name,
        employeeId: `EMP-${who.username}`,
        departmentId,
        passwordHash,
      },
    });
  const people = {
    reader: await staff(q.reader, queueDesk.department.id),
    peer: await staff(q.peer, queueDesk.department.id),
    worker: await staff(q.worker, worksDesk.department.id),
  };
  await db.studentRecord.create({
    data: { studentCode: q.student.code, fullName: q.student.name },
  });
  const student = await db.user.create({
    data: { role: "STUDENT", studentCode: q.student.code, fullName: q.student.name, passwordHash },
  });
  const admin = await db.user.findFirstOrThrow({
    where: { role: "ADMIN", isActive: true },
    orderBy: { createdAt: "asc" },
  });

  for (const r of QUEUE_REQUESTS) {
    const createdAt = new Date(Date.now() - r.daysAgo * DAY - HOUR);
    const at = (hours: number) => new Date(createdAt.getTime() + hours * HOUR);
    const request = await db.$transaction(async (tx) => {
      const created = await tx.serviceRequest.create({
        data: {
          title: r.title,
          description: `${r.title}. Please look into it when you can.`,
          studentId: student.id,
          serviceId: (r.desk === "desk" ? queueDesk : worksDesk).service.id,
          createdAt,
        },
      });
      await tx.requestStatusHistory.create({
        data: {
          requestId: created.id,
          kind: "CREATED",
          newStatus: "PENDING",
          changedById: student.id,
          changedAt: createdAt,
        },
      });
      if (!r.to) return created;
      const assignee = people[r.to];
      await tx.serviceRequest.update({
        where: { id: created.id },
        data: { assignedStaffId: assignee.id },
      });
      await tx.requestStatusHistory.create({
        data: {
          requestId: created.id,
          kind: "ASSIGNED",
          assignedToId: assignee.id,
          changedById: admin.id,
          changedAt: at(1),
        },
      });
      const move = async (from: RequestStatus, to: RequestStatus, hours: number) => {
        await tx.serviceRequest.update({
          where: { id: created.id },
          data: { status: to, ...(to === "REJECTED" ? { rejectionReason: REJECTION_REASON } : {}) },
        });
        await tx.requestStatusHistory.create({
          data: {
            requestId: created.id,
            kind: "STATUS_CHANGED",
            oldStatus: from,
            newStatus: to,
            note: to === "REJECTED" ? REJECTION_REASON : null,
            changedById: assignee.id,
            changedAt: at(hours),
          },
        });
      };
      if (r.status === "IN_PROGRESS" || r.status === "COMPLETED")
        await move("PENDING", "IN_PROGRESS", 2);
      if (r.status === "COMPLETED") await move("IN_PROGRESS", "COMPLETED", 20);
      if (r.status === "REJECTED") await move("PENDING", "REJECTED", 4);
      return created;
    });
    if (!r.to) continue;

    const comment = (QUEUE_STUDENT_COMMENTS as Record<string, string>)[r.title];
    if (comment) {
      await db.comment.create({
        data: { requestId: request.id, authorId: student.id, content: comment, createdAt: at(5) },
      });
      await db.notification.create({
        data: {
          userId: people[r.to].id,
          requestId: request.id,
          message: `${student.fullName} commented on ${request.requestNumber}: “${r.title}”.`,
          createdAt: at(5),
        },
      });
    }
  }
  await db.service.updateMany({
    where: { id: { in: [queueDesk.service.id, worksDesk.service.id] } },
    data: { isActive: false },
  });
}

/**
 * Batch B7: Admin Desk, its staff (one deactivated) and requests, made the way the app makes
 * them, each change with its timeline row in the same transaction. Its service is closed
 * afterwards, so no student's catalogue shows it.
 */
async function seedOversight(
  db: PrismaClient,
  o: ReturnType<typeof accountsFor>["oversight"],
  passwordHash: string,
) {
  const department = await db.department.create({ data: { name: o.desk } });
  const category = await db.serviceCategory.create({
    data: { name: `${o.desk} services`, departmentId: department.id },
  });
  const service = await db.service.create({
    data: {
      name: `${o.desk} request`,
      description: "A service for the end-to-end tests.",
      categoryId: category.id,
    },
  });
  const staff = (who: { username: string; name: string }, isActive = true) =>
    db.user.create({
      data: {
        role: "STAFF",
        username: who.username,
        fullName: who.name,
        employeeId: `EMP-${who.username}`,
        departmentId: department.id,
        passwordHash,
        isActive,
      },
    });
  const people = { first: await staff(o.first), second: await staff(o.second) };
  await staff(o.gone, false);
  await db.studentRecord.create({
    data: { studentCode: o.student.code, fullName: o.student.name },
  });
  const student = await db.user.create({
    data: { role: "STUDENT", studentCode: o.student.code, fullName: o.student.name, passwordHash },
  });
  const admin = await db.user.findFirstOrThrow({
    where: { role: "ADMIN", isActive: true },
    orderBy: { createdAt: "asc" },
  });

  for (const r of OVERSIGHT_REQUESTS) {
    const createdAt = new Date(Date.now() - r.daysAgo * DAY - HOUR);
    const at = (hours: number) => new Date(createdAt.getTime() + hours * HOUR);
    await db.$transaction(async (tx) => {
      const created = await tx.serviceRequest.create({
        data: {
          title: r.title,
          description: `${r.title}. Please look into it when you can.`,
          studentId: student.id,
          serviceId: service.id,
          createdAt,
        },
      });
      await tx.requestStatusHistory.create({
        data: {
          requestId: created.id,
          kind: "CREATED",
          newStatus: "PENDING",
          changedById: student.id,
          changedAt: createdAt,
        },
      });
      if (!r.to) return;
      const assignee = people[r.to];
      await tx.serviceRequest.update({
        where: { id: created.id },
        data: { assignedStaffId: assignee.id },
      });
      await tx.requestStatusHistory.create({
        data: {
          requestId: created.id,
          kind: "ASSIGNED",
          assignedToId: assignee.id,
          changedById: admin.id,
          changedAt: at(1),
        },
      });
      const steps: [RequestStatus, RequestStatus, number][] =
        r.status === "IN_PROGRESS"
          ? [["PENDING", "IN_PROGRESS", 2]]
          : r.status === "COMPLETED"
            ? [
                ["PENDING", "IN_PROGRESS", 2],
                ["IN_PROGRESS", "COMPLETED", 48],
              ]
            : [];
      for (const [from, to, hours] of steps) {
        await tx.serviceRequest.update({ where: { id: created.id }, data: { status: to } });
        await tx.requestStatusHistory.create({
          data: {
            requestId: created.id,
            kind: "STATUS_CHANGED",
            oldStatus: from,
            newStatus: to,
            changedById: assignee.id,
            changedAt: at(hours),
          },
        });
      }
    });
  }
  await db.service.update({ where: { id: service.id }, data: { isActive: false } });
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** A request taken through the same states the app uses, by the service's own staff. */
async function makeRequest(
  db: PrismaClient,
  studentId: string,
  serviceName: string,
  title: string,
  status: RequestStatus,
  daysAgo: number,
  location?: string,
) {
  const service = await db.service.findFirstOrThrow({
    where: { name: serviceName },
    include: { category: true },
  });
  const staff = await db.user.findFirstOrThrow({
    where: { role: "STAFF", isActive: true, departmentId: service.category.departmentId },
    orderBy: { createdAt: "asc" },
  });
  const createdAt = new Date(Date.now() - daysAgo * DAY - HOUR);
  const request = await db.$transaction(async (tx) => {
    const created = await tx.serviceRequest.create({
      data: {
        title,
        description: `${title}. Please look into it when you can.`,
        location,
        studentId,
        serviceId: service.id,
        createdAt,
      },
    });
    const history = (oldStatus: RequestStatus | null, newStatus: RequestStatus, hours: number) =>
      tx.requestStatusHistory.create({
        data: {
          requestId: created.id,
          kind: oldStatus ? "STATUS_CHANGED" : "CREATED",
          oldStatus,
          newStatus,
          changedById: oldStatus ? staff.id : studentId,
          changedAt: new Date(createdAt.getTime() + hours * HOUR),
        },
      });
    await history(null, "PENDING", 0);
    // Only an Admin assigns (design §6.3); the timeline records it before work starts.
    const admin = await tx.user.findFirstOrThrow({
      where: { role: "ADMIN", isActive: true },
      orderBy: { createdAt: "asc" },
    });
    let assigned = false;
    const move = async (from: RequestStatus, to: RequestStatus, hours: number) => {
      if (!assigned) {
        assigned = true;
        await tx.requestStatusHistory.create({
          data: {
            requestId: created.id,
            kind: "ASSIGNED",
            assignedToId: staff.id,
            changedById: admin.id,
            changedAt: new Date(createdAt.getTime() + (hours - 1) * HOUR),
          },
        });
      }
      await tx.serviceRequest.update({
        where: { id: created.id },
        data: {
          status: to,
          assignedStaffId: staff.id,
          ...(to === "REJECTED" ? { rejectionReason: REJECTION_REASON } : {}),
        },
      });
      await history(from, to, hours);
    };
    if (status !== "PENDING" && status !== "REJECTED") await move("PENDING", "IN_PROGRESS", 2);
    if (status === "COMPLETED") await move("IN_PROGRESS", "COMPLETED", 20);
    if (status === "REJECTED") await move("PENDING", "REJECTED", 4);
    return created;
  });
  return { id: request.id, title, createdAt, staffId: staff.id };
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message.trim().split("\n").at(-1) : String(error));
  process.exit(1);
});

/**
 * Batch B8: Accounts Desk, with one staff member for each account change an admin makes, and
 * one open request assigned to the staff member who will be deactivated. The desk's service is
 * closed afterwards, so no student's catalogue shows it.
 */
async function seedUsers(
  db: PrismaClient,
  u: ReturnType<typeof accountsFor>["users"],
  passwordHash: string,
) {
  const department = await db.department.create({ data: { name: u.desk } });
  const category = await db.serviceCategory.create({
    data: { name: `${u.desk} services`, departmentId: department.id },
  });
  const service = await db.service.create({
    data: {
      name: `${u.desk} request`,
      description: "A service for the end-to-end tests.",
      categoryId: category.id,
    },
  });
  const staff = (who: { username: string; name: string }, isActive = true) =>
    db.user.create({
      data: {
        role: "STAFF",
        username: who.username,
        fullName: who.name,
        employeeId: `EMP-${who.username}`,
        departmentId: department.id,
        passwordHash,
        isActive,
      },
    });
  for (const who of [u.reset, u.locked, u.promote]) await staff(who);
  await staff(u.back, false);
  const leaver = await staff(u.leaver);
  await db.studentRecord.create({
    data: { studentCode: u.student.code, fullName: u.student.name },
  });
  const student = await db.user.create({
    data: { role: "STUDENT", studentCode: u.student.code, fullName: u.student.name, passwordHash },
  });
  const admin = await db.user.findFirstOrThrow({
    where: { role: "ADMIN", isActive: true },
    orderBy: { createdAt: "asc" },
  });
  const createdAt = new Date(Date.now() - 2 * DAY);
  await db.$transaction(async (tx) => {
    const request = await tx.serviceRequest.create({
      data: {
        title: u.leaverRequest,
        description: `${u.leaverRequest}. Please look into it when you can.`,
        studentId: student.id,
        serviceId: service.id,
        createdAt,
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
    await tx.serviceRequest.update({
      where: { id: request.id },
      data: { assignedStaffId: leaver.id },
    });
    await tx.requestStatusHistory.create({
      data: {
        requestId: request.id,
        kind: "ASSIGNED",
        assignedToId: leaver.id,
        changedById: admin.id,
        changedAt: new Date(createdAt.getTime() + HOUR),
      },
    });
  });
  await db.service.update({ where: { id: service.id }, data: { isActive: false } });
}

/**
 * Batch B9: Listing Desk, whose services are only read (three active, two deactivated), and
 * Catalogue Desk, with two categories, a staff member, a student, and one service for each
 * change an admin makes. "loan" has one open request, assigned to the desk's staff member.
 */
async function seedServices(
  db: PrismaClient,
  v: ReturnType<typeof accountsFor>["services"],
  passwordHash: string,
) {
  const listing = await db.department.create({ data: { name: v.listing.desk } });
  const listingCategory = await db.serviceCategory.create({
    data: { name: `${v.listing.desk} services`, departmentId: listing.id },
  });
  for (const [names, isActive] of [
    [v.listing.active, true],
    [v.listing.inactive, false],
  ] as const) {
    for (const name of names) {
      await db.service.create({
        data: {
          name,
          description: `${name}: a service for the end-to-end tests.`,
          categoryId: listingCategory.id,
          isActive,
        },
      });
    }
  }

  const department = await db.department.create({ data: { name: v.desk } });
  const category = await db.serviceCategory.create({
    data: { name: `${v.desk} services`, departmentId: department.id },
  });
  await db.serviceCategory.create({
    data: { name: `${v.desk} rentals`, departmentId: department.id },
  });
  const service = (name: string, isActive = true) =>
    db.service.create({
      data: {
        name,
        description: `${name} for students and staff.`,
        categoryId: category.id,
        isActive,
      },
    });
  const loan = await service(v.loan);
  await service(v.edited);
  await service(v.raced);
  await service(v.dormant, false);

  const staff = await db.user.create({
    data: {
      role: "STAFF",
      username: v.staff.username,
      fullName: v.staff.name,
      employeeId: `EMP-${v.staff.username}`,
      departmentId: department.id,
      passwordHash,
    },
  });
  await db.studentRecord.create({
    data: { studentCode: v.student.code, fullName: v.student.name },
  });
  const student = await db.user.create({
    data: { role: "STUDENT", studentCode: v.student.code, fullName: v.student.name, passwordHash },
  });
  const admin = await db.user.findFirstOrThrow({
    where: { role: "ADMIN", isActive: true },
    orderBy: { createdAt: "asc" },
  });
  const createdAt = new Date(Date.now() - 3 * DAY);
  await db.$transaction(async (tx) => {
    const request = await tx.serviceRequest.create({
      data: {
        title: v.loanRequest,
        description: `${v.loanRequest}. I need it on Thursday morning.`,
        studentId: student.id,
        serviceId: loan.id,
        createdAt,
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
    await tx.serviceRequest.update({
      where: { id: request.id },
      data: { assignedStaffId: staff.id },
    });
    await tx.requestStatusHistory.create({
      data: {
        requestId: request.id,
        kind: "ASSIGNED",
        assignedToId: staff.id,
        changedById: admin.id,
        changedAt: new Date(createdAt.getTime() + HOUR),
      },
    });
  });
}

import { Prisma, type PrismaClient } from "@/generated/prisma/client";

import { recordAudit, recordAuditCapped } from "./audit";
import { UNKNOWN_CODE } from "./unknown-identifier";
import { normalizeIdentifier } from "./input";
import { BusyError } from "./limiter";
import { hashPassword } from "./password";
import { checkNewPassword } from "./password-policy";
import { createSession, studentRecordOpen } from "./sessions";
import { MAX_REGISTRATION_FAILURES, WINDOW_MS } from "./throttle-rules";

export type RegistrationField = "studentCode" | "password" | "confirmPassword";

export type RegisterResult =
  | { ok: true; userId: string; fullName: string; token: string; expiresAt: Date }
  | { ok: false; reason: "invalid"; fieldErrors: Partial<Record<RegistrationField, string>> }
  | { ok: false; reason: "rejected" | "blocked" | "busy" };

const STUDENT_CODE = /^[A-Z0-9]{4,20}$/;

/** Field rules (design §6.4). These messages may be specific: they reveal nothing about others. */
export function validateRegistration(input: {
  studentCode: string;
  password: string;
  confirmPassword: string;
}): Partial<Record<RegistrationField, string>> {
  const errors: Partial<Record<RegistrationField, string>> = {};
  const code = normalizeIdentifier("student", input.studentCode);
  if (!code) errors.studentCode = "Enter your student code.";
  else if (!STUDENT_CODE.test(code)) {
    errors.studentCode = "A student code has 4 to 20 letters or digits, with no spaces or symbols.";
  }
  if (!input.password) errors.password = "Enter a password.";
  else {
    const problem = checkNewPassword(input.password, { identifier: code });
    if (problem) errors.password = problem;
  }
  if (!errors.password) {
    if (!input.confirmPassword) errors.confirmPassword = "Enter the password again.";
    else if (input.confirmPassword !== input.password) {
      errors.confirmPassword = "The passwords don’t match. Type the same password twice.";
    }
  }
  return errors;
}

/**
 * Student registration (design §6.4). Any failed database check returns the same
 * "rejected" answer, and the password is hashed before those checks on every path.
 */
export async function registerStudent(
  db: PrismaClient,
  input: { studentCode: string; password: string; confirmPassword: string; clientKey: string },
): Promise<RegisterResult> {
  const { clientKey } = input;
  const studentCode = normalizeIdentifier("student", input.studentCode);
  // What the audit log and attempts keep of the typed code: the code only when it names a
  // university record, since it may be a password typed in the wrong field (security audit
  // F13). Looked up on every attempt, so its cost doesn't tell codes apart.
  const isRecord =
    studentCode !== "" &&
    (await db.studentRecord.findUnique({
      where: { studentCode },
      select: { studentCode: true },
    })) !== null;
  const storedCode = isRecord ? studentCode : UNKNOWN_CODE;
  const fieldErrors = validateRegistration(input);
  if (Object.keys(fieldErrors).length > 0) {
    await recordAuditCapped(
      db,
      { action: "REGISTER_INVALID", clientKey, detail: storedCode },
      { limit: 2 * MAX_REGISTRATION_FAILURES, windowMs: WINDOW_MS },
    );
    return { ok: false, reason: "invalid", fieldErrors };
  }

  const gate = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`register:${clientKey}`}))`;
    const failures = await tx.loginAttempt.count({
      where: {
        kind: "REGISTER",
        clientKey,
        succeeded: false,
        createdAt: { gte: new Date(Date.now() - WINDOW_MS) },
      },
    });
    if (failures >= MAX_REGISTRATION_FAILURES) {
      await recordAuditCapped(
        tx,
        { action: "REGISTER_BLOCKED", clientKey, detail: storedCode },
        { limit: 1, windowMs: WINDOW_MS },
      );
      return null;
    }
    return tx.loginAttempt.create({
      data: { kind: "REGISTER", identifier: storedCode, clientKey },
      select: { id: true },
    });
  });
  if (!gate) return { ok: false, reason: "blocked" };

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(input.password);
  } catch (error) {
    if (!(error instanceof BusyError)) throw error;
    await db.loginAttempt.deleteMany({ where: { id: gate.id } });
    return { ok: false, reason: "busy" };
  }

  try {
    const created = await db.$transaction(async (tx) => {
      // Locked, so a record closing now is read as closed (SFR-20).
      const record = await studentRecordOpen(tx, studentCode);
      const taken = await tx.user.findUnique({ where: { studentCode }, select: { id: true } });
      if (!record.open || !record.fullName || taken) return null;
      const user = await tx.user.create({
        data: { role: "STUDENT", studentCode, fullName: record.fullName, passwordHash },
        select: { id: true, fullName: true },
      });
      await tx.loginAttempt.updateMany({ where: { id: gate.id }, data: { succeeded: true } });
      await recordAudit(tx, {
        action: "REGISTERED",
        clientKey,
        actorId: user.id,
        targetId: user.id,
        detail: studentCode,
      });
      const session = await createSession(tx, user.id);
      return { ...user, ...session };
    });
    if (created) {
      return { ok: true, userId: created.id, fullName: created.fullName, ...pick(created) };
    }
  } catch (error) {
    // A concurrent registration for the same code won the unique constraint.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"))
      throw error;
  }
  await recordAudit(db, { action: "REGISTER_FAILED", clientKey, detail: storedCode });
  return { ok: false, reason: "rejected" };
}

const pick = ({ token, expiresAt }: { token: string; expiresAt: Date }) => ({ token, expiresAt });

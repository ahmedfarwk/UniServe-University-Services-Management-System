import { checkNewPassword } from "@/lib/auth/password-policy";

/**
 * What an admin types when creating an account or changing its role (design §6.7), checked
 * and normalized before anything touches the database. Messages name the field and the fix.
 */
export type StaffOrAdmin = "STAFF" | "ADMIN";

export type NewAccount = {
  role: StaffOrAdmin;
  username: string;
  fullName: string;
  employeeId: string | null;
  departmentId: number | null;
  password: string;
};

export type NewAccountField = keyof NewAccount;
export type RoleChange = Pick<NewAccount, "role" | "employeeId" | "departmentId">;

type Result<T, F extends string> =
  { ok: true; value: T } | { ok: false; fieldErrors: Partial<Record<F, string>> };

const USERNAME = /^[a-z0-9._-]{3,32}$/;
const EMPLOYEE_ID = /^[A-Z0-9][A-Z0-9._-]{1,31}$/;
export const FULL_NAME_MAX = 120;

/** Usernames are stored lower-case (design §5); null when it isn't a valid username. */
export function normalizeUsername(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  return USERNAME.test(value) ? value : null;
}

export function normalizeEmployeeId(raw: string): string | null {
  const value = raw.trim().toUpperCase();
  return EMPLOYEE_ID.test(value) ? value : null;
}

export function normalizeFullName(raw: string): string | null {
  const value = raw.normalize("NFKC").trim().replace(/\s+/g, " ");
  return value.length >= 2 && value.length <= FULL_NAME_MAX ? value : null;
}

function departmentIdFrom(raw: string | undefined): number | null {
  return raw && /^[1-9]\d{0,8}$/.test(raw.trim()) ? Number(raw.trim()) : null;
}

function roleFrom(raw: string | undefined): StaffOrAdmin | null {
  return raw === "STAFF" || raw === "ADMIN" ? raw : null;
}

/** The staff-only fields, checked when the role is STAFF and dropped when it is ADMIN. */
function staffFields(
  role: StaffOrAdmin,
  input: { employeeId?: string; departmentId?: string },
  errors: Partial<Record<"employeeId" | "departmentId", string>>,
) {
  if (role === "ADMIN") return { employeeId: null, departmentId: null };
  const employeeId = normalizeEmployeeId(input.employeeId ?? "");
  if (!employeeId) {
    errors.employeeId = input.employeeId?.trim()
      ? "Use 2 to 32 letters, digits, dots, underscores or hyphens, starting with a letter or digit."
      : "Enter the staff member’s employee ID.";
  }
  const departmentId = departmentIdFrom(input.departmentId);
  if (!departmentId) errors.departmentId = "Choose the department they work in.";
  return { employeeId, departmentId };
}

export function validateNewAccount(input: {
  role?: string;
  username?: string;
  fullName?: string;
  employeeId?: string;
  departmentId?: string;
  password?: string;
}): Result<NewAccount, NewAccountField> {
  const errors: Partial<Record<NewAccountField, string>> = {};
  const role = roleFrom(input.role);
  if (!role) errors.role = "Choose Staff member or Admin.";
  const username = normalizeUsername(input.username ?? "");
  if (!username) {
    errors.username = input.username?.trim()
      ? "Use 3 to 32 lower-case letters, digits, dots, underscores or hyphens."
      : "Enter a username.";
  }
  const fullName = normalizeFullName(input.fullName ?? "");
  if (!fullName) errors.fullName = `Enter their full name, 2 to ${FULL_NAME_MAX} characters.`;
  const staff = role ? staffFields(role, input, errors) : { employeeId: null, departmentId: null };
  const password = input.password ?? "";
  if (!password) errors.password = "Enter a temporary password.";
  else {
    const problem = checkTemporaryPassword(password, username ?? input.username ?? "");
    if (problem) errors.password = problem;
  }
  if (Object.keys(errors).length > 0 || !role || !username || !fullName) {
    return { ok: false, fieldErrors: errors };
  }
  return { ok: true, value: { role, username, fullName, ...staff, password } };
}

export function validateRoleChange(input: {
  role?: string;
  employeeId?: string;
  departmentId?: string;
}): Result<RoleChange, "role" | "employeeId" | "departmentId"> {
  const errors: Partial<Record<"role" | "employeeId" | "departmentId", string>> = {};
  const role = roleFrom(input.role);
  if (!role) errors.role = "Choose Staff member or Admin.";
  const staff = role ? staffFields(role, input, errors) : { employeeId: null, departmentId: null };
  if (Object.keys(errors).length > 0 || !role) return { ok: false, fieldErrors: errors };
  return { ok: true, value: { role, ...staff } };
}

/** What the shared rules say when a password is the account's own identifier. */
const OWN_IDENTIFIER = checkNewPassword("same-as-identifier", { identifier: "same-as-identifier" });

/**
 * A temporary password set by an admin: the shared password rules (SFR-19), with the one
 * message about the identifier said to the admin, about the other person's account.
 */
export function checkTemporaryPassword(password: string, identifier: string): string | null {
  if (!password) return "Enter a temporary password.";
  const problem = checkNewPassword(password, { identifier });
  return problem === OWN_IDENTIFIER
    ? "Don’t use their username or student code as the password."
    : problem;
}

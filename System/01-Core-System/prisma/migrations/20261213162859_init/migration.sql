-- UniServe initial schema (design §5). Prisma generated the tables; the
-- sequence at the top and the rules at the bottom were added by hand.

-- Request numbers (design §6.2): one global sequence, never reused or cycled.
CREATE SEQUENCE "request_number_seq" AS integer START 1 MINVALUE 1 MAXVALUE 999999 NO CYCLE;

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('STUDENT', 'STAFF', 'ADMIN');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "HistoryKind" AS ENUM ('CREATED', 'STATUS_CHANGED', 'ASSIGNED', 'UNASSIGNED');

-- CreateTable
CREATE TABLE "StudentRecord" (
    "studentCode" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "StudentRecord_pkey" PRIMARY KEY ("studentCode")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "studentCode" TEXT,
    "username" TEXT,
    "employeeId" TEXT,
    "departmentId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginAttempt" (
    "id" SERIAL NOT NULL,
    "kind" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "clientKey" TEXT NOT NULL,
    "succeeded" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" SERIAL NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "targetId" TEXT,
    "clientKey" TEXT NOT NULL,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Department" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceCategory" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "departmentId" INTEGER NOT NULL,

    CONSTRAINT "ServiceCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "requiresLocation" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "categoryId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceRequest" (
    "id" SERIAL NOT NULL,
    "requestNumber" TEXT NOT NULL DEFAULT (('REQ-'::text || to_char(now(), 'YYYY'::text)) || '-'::text) || lpad((nextval('request_number_seq'::regclass))::text, 6, '0'::text),
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "location" TEXT,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "studentId" TEXT NOT NULL,
    "serviceId" INTEGER NOT NULL,
    "assignedStaffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestStatusHistory" (
    "id" SERIAL NOT NULL,
    "requestId" INTEGER NOT NULL,
    "kind" "HistoryKind" NOT NULL,
    "oldStatus" "RequestStatus",
    "newStatus" "RequestStatus",
    "assignedToId" TEXT,
    "changedById" TEXT NOT NULL,
    "note" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Comment" (
    "id" SERIAL NOT NULL,
    "requestId" INTEGER NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "requestId" INTEGER NOT NULL,
    "message" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_studentCode_key" ON "User"("studentCode");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "User_employeeId_key" ON "User"("employeeId");

-- CreateIndex
CREATE INDEX "User_departmentId_role_isActive_idx" ON "User"("departmentId", "role", "isActive");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "LoginAttempt_identifier_clientKey_createdAt_idx" ON "LoginAttempt"("identifier", "clientKey", "createdAt");

-- CreateIndex
CREATE INDEX "LoginAttempt_clientKey_createdAt_idx" ON "LoginAttempt"("clientKey", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_createdAt_idx" ON "AuditEvent"("createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_actorId_idx" ON "AuditEvent"("actorId");

-- CreateIndex
CREATE UNIQUE INDEX "Department_name_key" ON "Department"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCategory_name_key" ON "ServiceCategory"("name");

-- CreateIndex
CREATE INDEX "ServiceCategory_departmentId_idx" ON "ServiceCategory"("departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Service_categoryId_name_key" ON "Service"("categoryId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceRequest_requestNumber_key" ON "ServiceRequest"("requestNumber");

-- CreateIndex
CREATE INDEX "ServiceRequest_studentId_createdAt_idx" ON "ServiceRequest"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceRequest_assignedStaffId_status_idx" ON "ServiceRequest"("assignedStaffId", "status");

-- CreateIndex
CREATE INDEX "ServiceRequest_serviceId_idx" ON "ServiceRequest"("serviceId");

-- CreateIndex
CREATE INDEX "ServiceRequest_status_createdAt_idx" ON "ServiceRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceRequest_createdAt_idx" ON "ServiceRequest"("createdAt");

-- CreateIndex
CREATE INDEX "RequestStatusHistory_requestId_changedAt_idx" ON "RequestStatusHistory"("requestId", "changedAt");

-- CreateIndex
CREATE INDEX "Comment_requestId_createdAt_idx" ON "Comment"("requestId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_studentCode_fkey" FOREIGN KEY ("studentCode") REFERENCES "StudentRecord"("studentCode") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceCategory" ADD CONSTRAINT "ServiceCategory_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ServiceCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_assignedStaffId_fkey" FOREIGN KEY ("assignedStaffId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestStatusHistory" ADD CONSTRAINT "RequestStatusHistory_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ServiceRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestStatusHistory" ADD CONSTRAINT "RequestStatusHistory_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestStatusHistory" ADD CONSTRAINT "RequestStatusHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ServiceRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ServiceRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- =====================================================================
-- Integrity rules Prisma can't express. The app checks the same rules;
-- these make sure a bug can't store inconsistent data (SNFR-04).
-- =====================================================================

-- ---------- Text formats and lengths ----------
ALTER TABLE "StudentRecord"
  ADD CONSTRAINT "StudentRecord_code_format_check" CHECK ("studentCode" ~ '^[A-Z0-9]{4,20}$'),
  ADD CONSTRAINT "StudentRecord_full_name_check" CHECK (length(btrim("fullName")) BETWEEN 1 AND 120);

ALTER TABLE "User"
  ADD CONSTRAINT "User_role_identity_check" CHECK (
    ("role" = 'STUDENT' AND "studentCode" IS NOT NULL AND "username" IS NULL)
    OR ("role" IN ('STAFF', 'ADMIN') AND "username" IS NOT NULL AND "studentCode" IS NULL)
  ),
  ADD CONSTRAINT "User_staff_department_check" CHECK (("role" = 'STAFF') = ("departmentId" IS NOT NULL)),
  ADD CONSTRAINT "User_employee_id_check" CHECK ("employeeId" IS NULL OR "role" = 'STAFF'),
  ADD CONSTRAINT "User_username_format_check" CHECK ("username" IS NULL OR "username" ~ '^[a-z0-9._-]{3,32}$'),
  ADD CONSTRAINT "User_full_name_check" CHECK (length(btrim("fullName")) BETWEEN 1 AND 120),
  ADD CONSTRAINT "User_password_hash_check" CHECK ("passwordHash" LIKE 'scrypt$%');

ALTER TABLE "Session"
  ADD CONSTRAINT "Session_id_format_check" CHECK ("id" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "Session_expiry_check" CHECK ("expiresAt" > "createdAt");

ALTER TABLE "LoginAttempt"
  ADD CONSTRAINT "LoginAttempt_kind_check" CHECK ("kind" IN ('SIGN_IN', 'REGISTER')),
  ADD CONSTRAINT "LoginAttempt_identifier_check" CHECK (length("identifier") <= 64),
  ADD CONSTRAINT "LoginAttempt_client_key_check" CHECK (length("clientKey") BETWEEN 1 AND 100);

ALTER TABLE "AuditEvent"
  ADD CONSTRAINT "AuditEvent_action_check" CHECK ("action" ~ '^[A-Z_]{1,64}$'),
  ADD CONSTRAINT "AuditEvent_client_key_check" CHECK (length("clientKey") BETWEEN 1 AND 100),
  ADD CONSTRAINT "AuditEvent_detail_check" CHECK ("detail" IS NULL OR length("detail") <= 500);

ALTER TABLE "Department"
  ADD CONSTRAINT "Department_name_check" CHECK (length(btrim("name")) BETWEEN 1 AND 120);

ALTER TABLE "ServiceCategory"
  ADD CONSTRAINT "ServiceCategory_name_check" CHECK (length(btrim("name")) BETWEEN 1 AND 120);

ALTER TABLE "Service"
  ADD CONSTRAINT "Service_name_check" CHECK (length(btrim("name")) BETWEEN 1 AND 120),
  ADD CONSTRAINT "Service_description_check" CHECK (length(btrim("description")) BETWEEN 1 AND 1000);

ALTER TABLE "ServiceRequest"
  ADD CONSTRAINT "ServiceRequest_number_format_check" CHECK ("requestNumber" ~ '^REQ-[0-9]{4}-[0-9]{6}$'),
  ADD CONSTRAINT "ServiceRequest_title_check" CHECK (length(btrim("title")) BETWEEN 3 AND 120),
  ADD CONSTRAINT "ServiceRequest_description_check" CHECK (length(btrim("description")) BETWEEN 10 AND 2000),
  ADD CONSTRAINT "ServiceRequest_location_check" CHECK ("location" IS NULL OR length(btrim("location")) BETWEEN 1 AND 120),
  -- Rejected <=> a reason of 5 to 500 characters (design §5).
  ADD CONSTRAINT "ServiceRequest_rejection_check" CHECK (
    ("status" = 'REJECTED') = ("rejectionReason" IS NOT NULL)
    AND ("rejectionReason" IS NULL OR length(btrim("rejectionReason")) BETWEEN 5 AND 500)
  );

-- Each timeline row has exactly the shape of its kind. COALESCE turns a NULL
-- comparison into a failure instead of a silent pass.
ALTER TABLE "RequestStatusHistory"
  ADD CONSTRAINT "RequestStatusHistory_shape_check" CHECK (COALESCE(
    CASE "kind"
      WHEN 'CREATED' THEN "oldStatus" IS NULL AND "newStatus" = 'PENDING' AND "assignedToId" IS NULL
      WHEN 'STATUS_CHANGED' THEN "assignedToId" IS NULL AND (
           ("oldStatus" = 'PENDING' AND "newStatus" IN ('IN_PROGRESS', 'REJECTED'))
        OR ("oldStatus" = 'IN_PROGRESS' AND "newStatus" IN ('COMPLETED', 'REJECTED')))
      WHEN 'ASSIGNED' THEN "assignedToId" IS NOT NULL AND "oldStatus" IS NULL AND "newStatus" IS NULL
      WHEN 'UNASSIGNED' THEN "assignedToId" IS NULL AND "oldStatus" IS NULL AND "newStatus" IS NULL
    END, false)),
  ADD CONSTRAINT "RequestStatusHistory_note_check" CHECK ("note" IS NULL OR length("note") <= 500);

ALTER TABLE "Comment"
  ADD CONSTRAINT "Comment_content_check" CHECK (length(btrim("content")) BETWEEN 1 AND 1000);

ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_message_check" CHECK (length(btrim("message")) BETWEEN 1 AND 500);

-- ---------- Requests: submission, assignment and status rules ----------
CREATE FUNCTION uniserve_service_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  service_active boolean;
  service_needs_location boolean;
  service_department integer;
  person_role "Role";
  person_active boolean;
  person_department integer;
BEGIN
  SELECT s."isActive", s."requiresLocation", c."departmentId"
    INTO service_active, service_needs_location, service_department
    FROM "Service" s JOIN "ServiceCategory" c ON c."id" = s."categoryId"
    WHERE s."id" = NEW."serviceId";

  IF TG_OP = 'INSERT' THEN
    SELECT u."role", u."isActive" INTO person_role, person_active FROM "User" u WHERE u."id" = NEW."studentId";
    IF FOUND AND (person_role <> 'STUDENT' OR NOT person_active) THEN
      RAISE EXCEPTION 'only students with an active account can submit requests' USING ERRCODE = 'check_violation';
    END IF;
    IF service_active IS FALSE THEN
      RAISE EXCEPTION 'this service is not available for new requests' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."status" <> 'PENDING' THEN
      RAISE EXCEPTION 'a new request starts as PENDING' USING ERRCODE = 'check_violation';
    END IF;
    IF service_needs_location AND (NEW."location" IS NULL OR btrim(NEW."location") = '') THEN
      RAISE EXCEPTION 'this service needs a location' USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    IF NEW."requestNumber" <> OLD."requestNumber" THEN
      RAISE EXCEPTION 'a request number can''t change' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."studentId" <> OLD."studentId" OR NEW."serviceId" <> OLD."serviceId" THEN
      RAISE EXCEPTION 'a request''s student and service can''t change' USING ERRCODE = 'check_violation';
    END IF;

    IF NEW."status" <> OLD."status" THEN
      IF NOT ((OLD."status" = 'PENDING' AND NEW."status" IN ('IN_PROGRESS', 'REJECTED'))
           OR (OLD."status" = 'IN_PROGRESS' AND NEW."status" IN ('COMPLETED', 'REJECTED'))) THEN
        RAISE EXCEPTION 'status change from % to % is not allowed', OLD."status", NEW."status"
          USING ERRCODE = 'check_violation';
      END IF;
      IF OLD."status" = 'PENDING' AND NEW."status" = 'IN_PROGRESS' AND NEW."assignedStaffId" IS NULL THEN
        RAISE EXCEPTION 'moving a request to IN_PROGRESS needs an assigned staff member'
          USING ERRCODE = 'check_violation';
      END IF;
    ELSIF OLD."status" IN ('COMPLETED', 'REJECTED') AND (
         NEW."assignedStaffId" IS DISTINCT FROM OLD."assignedStaffId"
      OR NEW."rejectionReason" IS DISTINCT FROM OLD."rejectionReason"
      OR NEW."title" <> OLD."title" OR NEW."description" <> OLD."description"
      OR NEW."location" IS DISTINCT FROM OLD."location") THEN
      RAISE EXCEPTION 'a final request can''t be changed' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW."assignedStaffId" IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW."assignedStaffId" IS DISTINCT FROM OLD."assignedStaffId") THEN
    SELECT u."role", u."isActive", u."departmentId" INTO person_role, person_active, person_department
      FROM "User" u WHERE u."id" = NEW."assignedStaffId";
    IF NOT FOUND OR person_role <> 'STAFF' OR NOT person_active
       OR person_department IS DISTINCT FROM service_department THEN
      RAISE EXCEPTION 'a request can only be assigned to an active staff member of the request''s department'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "ServiceRequest_guard"
  BEFORE INSERT OR UPDATE ON "ServiceRequest"
  FOR EACH ROW EXECUTE FUNCTION uniserve_service_request_guard();

-- A Service's category is fixed once it has requests; moving it would
-- silently re-route open requests to another department (design §5).
CREATE FUNCTION uniserve_service_category_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."categoryId" <> OLD."categoryId"
     AND EXISTS (SELECT 1 FROM "ServiceRequest" r WHERE r."serviceId" = OLD."id") THEN
    RAISE EXCEPTION 'a service''s category can''t change once it has requests' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Service_category_guard"
  BEFORE UPDATE OF "categoryId" ON "Service"
  FOR EACH ROW EXECUTE FUNCTION uniserve_service_category_guard();

-- A Staff Member's department can't be edited in v1.0 (design §5). Role
-- changes between STAFF and ADMIN set or clear it, which is allowed.
CREATE FUNCTION uniserve_user_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."role" = 'STAFF' AND NEW."role" = 'STAFF'
     AND NEW."departmentId" IS DISTINCT FROM OLD."departmentId" THEN
    RAISE EXCEPTION 'a staff member''s department can''t change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."studentCode" IS DISTINCT FROM OLD."studentCode" OR NEW."role" <> OLD."role" AND 'STUDENT' IN (OLD."role", NEW."role") THEN
    RAISE EXCEPTION 'a student account''s role and student code can''t change' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "User_guard"
  BEFORE UPDATE ON "User"
  FOR EACH ROW EXECUTE FUNCTION uniserve_user_guard();

-- ---------- Comments and notifications ----------
CREATE FUNCTION uniserve_comment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ServiceRequest" r
             WHERE r."id" = NEW."requestId" AND r."status" IN ('COMPLETED', 'REJECTED')) THEN
    RAISE EXCEPTION 'comments can''t be added to a final request' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Comment_guard"
  BEFORE INSERT ON "Comment"
  FOR EACH ROW EXECUTE FUNCTION uniserve_comment_guard();

CREATE FUNCTION uniserve_notification_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "User" u WHERE u."id" = NEW."userId" AND u."role" = 'ADMIN') THEN
    RAISE EXCEPTION 'admins don''t receive notifications' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Notification_guard"
  BEFORE INSERT ON "Notification"
  FOR EACH ROW EXECUTE FUNCTION uniserve_notification_guard();

-- ---------- Records that are kept forever (DNFR-04) ----------
CREATE FUNCTION uniserve_forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are never deleted', TG_TABLE_NAME;
END;
$$;

CREATE FUNCTION uniserve_forbid_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are never changed', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "ServiceRequest_keep" BEFORE DELETE ON "ServiceRequest" FOR EACH ROW EXECUTE FUNCTION uniserve_forbid_delete();
CREATE TRIGGER "RequestStatusHistory_keep" BEFORE DELETE ON "RequestStatusHistory" FOR EACH ROW EXECUTE FUNCTION uniserve_forbid_delete();
CREATE TRIGGER "Comment_keep" BEFORE DELETE ON "Comment" FOR EACH ROW EXECUTE FUNCTION uniserve_forbid_delete();
CREATE TRIGGER "AuditEvent_keep" BEFORE DELETE ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION uniserve_forbid_delete();
CREATE TRIGGER "User_keep" BEFORE DELETE ON "User" FOR EACH ROW EXECUTE FUNCTION uniserve_forbid_delete();
CREATE TRIGGER "Service_keep" BEFORE DELETE ON "Service" FOR EACH ROW EXECUTE FUNCTION uniserve_forbid_delete();

CREATE TRIGGER "RequestStatusHistory_append_only" BEFORE UPDATE ON "RequestStatusHistory" FOR EACH ROW EXECUTE FUNCTION uniserve_forbid_update();
CREATE TRIGGER "Comment_append_only" BEFORE UPDATE ON "Comment" FOR EACH ROW EXECUTE FUNCTION uniserve_forbid_update();
CREATE TRIGGER "AuditEvent_append_only" BEFORE UPDATE ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION uniserve_forbid_update();

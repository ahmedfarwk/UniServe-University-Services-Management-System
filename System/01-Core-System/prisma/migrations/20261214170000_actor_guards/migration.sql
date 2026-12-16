-- Who may act on a Request (design §6.1, §6.3, §7), checked by the database as well as the
-- app, so a bug in a Server Action can't record a change by someone without the right.
-- The app re-checks all of this in lib/authz before it writes; these triggers are the floor.

-- Timeline rows: creation by the request's own student; assignment by an active admin;
-- status changes by an active admin or by the assigned, active staff member of the
-- request's department (the request row already carries the new status and assignee).
CREATE FUNCTION uniserve_history_actor_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  actor_role "Role";
  actor_active boolean;
  actor_department integer;
  request_student text;
  request_assignee text;
  request_department integer;
BEGIN
  SELECT u."role", u."isActive", u."departmentId"
    INTO actor_role, actor_active, actor_department
    FROM "User" u WHERE u."id" = NEW."changedById";
  SELECT r."studentId", r."assignedStaffId", c."departmentId"
    INTO request_student, request_assignee, request_department
    FROM "ServiceRequest" r
    JOIN "Service" s ON s."id" = r."serviceId"
    JOIN "ServiceCategory" c ON c."id" = s."categoryId"
    WHERE r."id" = NEW."requestId";

  IF NEW."kind" = 'CREATED' THEN
    IF NEW."changedById" IS DISTINCT FROM request_student
       OR actor_role IS DISTINCT FROM 'STUDENT' OR actor_active IS NOT TRUE THEN
      RAISE EXCEPTION 'a request''s creation is recorded for its own active student'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW."kind" IN ('ASSIGNED', 'UNASSIGNED') THEN
    IF actor_role IS DISTINCT FROM 'ADMIN' OR actor_active IS NOT TRUE THEN
      RAISE EXCEPTION 'only an active admin assigns requests' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW."kind" = 'STATUS_CHANGED' THEN
    IF actor_active IS NOT TRUE OR NOT (
         actor_role = 'ADMIN'
      OR (actor_role = 'STAFF'
          AND request_assignee IS NOT DISTINCT FROM NEW."changedById"
          AND actor_department IS NOT DISTINCT FROM request_department)) THEN
      RAISE EXCEPTION 'only the assigned staff member or an admin changes a request''s status'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "RequestStatusHistory_actor_guard"
  BEFORE INSERT ON "RequestStatusHistory"
  FOR EACH ROW EXECUTE FUNCTION uniserve_history_actor_guard();

-- Comments: by the request's own student, its assigned staff member (active, same
-- department), or an active admin. Final requests are refused by "Comment_guard".
CREATE FUNCTION uniserve_comment_author_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  author_role "Role";
  author_active boolean;
  author_department integer;
  author_record_active boolean;
  request_student text;
  request_assignee text;
  request_department integer;
BEGIN
  -- A student also needs an open university record (StudentRecord), as at sign-in.
  SELECT u."role", u."isActive", u."departmentId", sr."isActive"
    INTO author_role, author_active, author_department, author_record_active
    FROM "User" u LEFT JOIN "StudentRecord" sr ON sr."studentCode" = u."studentCode"
    WHERE u."id" = NEW."authorId";
  SELECT r."studentId", r."assignedStaffId", c."departmentId"
    INTO request_student, request_assignee, request_department
    FROM "ServiceRequest" r
    JOIN "Service" s ON s."id" = r."serviceId"
    JOIN "ServiceCategory" c ON c."id" = s."categoryId"
    WHERE r."id" = NEW."requestId";

  IF author_active IS NOT TRUE OR NOT (
       (author_role = 'STUDENT' AND NEW."authorId" = request_student
        AND author_record_active IS TRUE)
    OR (author_role = 'STAFF'
        AND request_assignee IS NOT DISTINCT FROM NEW."authorId"
        AND author_department IS NOT DISTINCT FROM request_department)
    OR author_role = 'ADMIN') THEN
    RAISE EXCEPTION 'only the request''s student, its assigned staff member or an admin can comment'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Comment_author_guard"
  BEFORE INSERT ON "Comment"
  FOR EACH ROW EXECUTE FUNCTION uniserve_comment_author_guard();

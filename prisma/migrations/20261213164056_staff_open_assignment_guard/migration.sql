-- A Staff Member who is deactivated or promoted to Admin must first have their
-- open requests unassigned (design §6.3), in the same transaction. This makes
-- the database refuse the change if the app forgets that step.
CREATE OR REPLACE FUNCTION uniserve_user_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."role" = 'STAFF' AND NEW."role" = 'STAFF'
     AND NEW."departmentId" IS DISTINCT FROM OLD."departmentId" THEN
    RAISE EXCEPTION 'a staff member''s department can''t change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."studentCode" IS DISTINCT FROM OLD."studentCode"
     OR (NEW."role" <> OLD."role" AND 'STUDENT' IN (OLD."role", NEW."role")) THEN
    RAISE EXCEPTION 'a student account''s role and student code can''t change' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."role" = 'STAFF' AND (NEW."role" <> 'STAFF' OR (OLD."isActive" AND NOT NEW."isActive"))
     AND EXISTS (SELECT 1 FROM "ServiceRequest" r
                 WHERE r."assignedStaffId" = OLD."id" AND r."status" IN ('PENDING', 'IN_PROGRESS')) THEN
    RAISE EXCEPTION 'unassign their open requests first' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

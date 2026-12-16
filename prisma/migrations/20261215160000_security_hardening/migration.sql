-- Final security hardening.

-- ---------- TRUNCATE ----------
-- Rows of these tables are never deleted (init migration), but
-- TRUNCATE skips row triggers, so one statement could still empty them, or reach them
-- through CASCADE from a parent table. Refuse TRUNCATE unless the session has deliberately
-- allowed it for its current transaction (SET LOCAL uniserve.allow_truncate = 'on'); only
-- the test database's reset does that. This guards against mistakes and misdirected
-- scripts; the tables' owner can still remove a trigger, which is why the application's
-- role owning its tables is reported separately (docs/security-audit.md).
CREATE FUNCTION uniserve_forbid_truncate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF coalesce(current_setting('uniserve.allow_truncate', true), '') = 'on' THEN
    RETURN NULL;
  END IF;
  RAISE EXCEPTION '% is never emptied', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "ServiceRequest_keep_all" BEFORE TRUNCATE ON "ServiceRequest" FOR EACH STATEMENT EXECUTE FUNCTION uniserve_forbid_truncate();
CREATE TRIGGER "RequestStatusHistory_keep_all" BEFORE TRUNCATE ON "RequestStatusHistory" FOR EACH STATEMENT EXECUTE FUNCTION uniserve_forbid_truncate();
CREATE TRIGGER "Comment_keep_all" BEFORE TRUNCATE ON "Comment" FOR EACH STATEMENT EXECUTE FUNCTION uniserve_forbid_truncate();
CREATE TRIGGER "AuditEvent_keep_all" BEFORE TRUNCATE ON "AuditEvent" FOR EACH STATEMENT EXECUTE FUNCTION uniserve_forbid_truncate();
CREATE TRIGGER "User_keep_all" BEFORE TRUNCATE ON "User" FOR EACH STATEMENT EXECUTE FUNCTION uniserve_forbid_truncate();
CREATE TRIGGER "Service_keep_all" BEFORE TRUNCATE ON "Service" FOR EACH STATEMENT EXECUTE FUNCTION uniserve_forbid_truncate();

-- ---------- A closed student record ends its sessions (SFR-20) ----------
-- Sign-in already refuses a student whose university record is closed. Ending their
-- sessions at that moment means reopening the record can't bring old cookies back.
CREATE FUNCTION uniserve_end_student_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "Session" s USING "User" u
   WHERE s."userId" = u."id" AND u."studentCode" = NEW."studentCode";
  RETURN NULL;
END;
$$;

CREATE TRIGGER "StudentRecord_end_sessions"
  AFTER UPDATE OF "isActive" ON "StudentRecord"
  FOR EACH ROW WHEN (OLD."isActive" AND NOT NEW."isActive")
  EXECUTE FUNCTION uniserve_end_student_sessions();

-- No new session for a student whose record is closed. A sign-in, registration or password
-- change that checked the record before it closed would otherwise add a session the
-- trigger above can't see yet (it isn't committed). FOR SHARE waits for a closing update in
-- progress and then reads the record as it is now; and the closing update waits for this
-- transaction, then its own DELETE sees and ends the session.
-- The record is locked whatever its state (a filter on "isActive" would skip a row being
-- closed right now), then checked; staff and admins have no record and pass.
CREATE FUNCTION uniserve_session_needs_open_record() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  record_open boolean;
BEGIN
  SELECT r."isActive" INTO record_open
    FROM "User" u JOIN "StudentRecord" r ON r."studentCode" = u."studentCode"
   WHERE u."id" = NEW."userId"
     FOR SHARE OF r;
  IF record_open IS FALSE THEN
    RAISE EXCEPTION 'no session while the student''s university record is closed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Session_needs_open_record"
  BEFORE INSERT ON "Session"
  FOR EACH ROW EXECUTE FUNCTION uniserve_session_needs_open_record();

-- ---------- Password hashes have the scrypt format, whole ----------
-- The init check accepted anything starting with "scrypt$", "scrypt$<plain text>" too.
-- A stored hash is scrypt$N$r$p$salt$key, the salt and key in base64. [$] matches a
-- literal dollar sign whatever the server's standard_conforming_strings setting.
ALTER TABLE "User" DROP CONSTRAINT "User_password_hash_check";
ALTER TABLE "User" ADD CONSTRAINT "User_password_hash_check" CHECK (
  "passwordHash" ~ '^scrypt[$][1-9][0-9]{0,9}[$][1-9][0-9]{0,3}[$][1-9][0-9]{0,3}[$][A-Za-z0-9+/]+={0,2}[$][A-Za-z0-9+/]+={0,2}$'
);

-- ---------- Sign-in attempts are counted per kind of account ----------
-- The app now records attempts as "student:<code>" or "staff:<username>", so a username
-- equal to a student code is another account. Rows recorded before this keep counting
-- toward a lockout in progress: a code that is a student's becomes student:, otherwise a
-- username becomes staff:. An identifier or code that names no account or record may be a
-- password typed in the wrong field (security audit F13): it is replaced, and as the app
-- never writes these placeholders, those rows lock nothing.
-- BEGIN prefix-login-attempts
UPDATE "LoginAttempt" a
   SET "identifier" = left(CASE
         WHEN EXISTS (SELECT 1 FROM "User" u WHERE u."studentCode" = a."identifier")
           THEN 'student:' || a."identifier"
         ELSE 'staff:' || a."identifier"
       END, 64)
 WHERE a."kind" = 'SIGN_IN'
   AND a."identifier" !~ '^(student|staff):'
   AND EXISTS (
     SELECT 1 FROM "User" u
      WHERE u."studentCode" = a."identifier" OR u."username" = a."identifier"
   );
UPDATE "LoginAttempt" SET "identifier" = 'unknown:legacy'
 WHERE "kind" = 'SIGN_IN' AND "identifier" !~ '^(student|staff|unknown):';
UPDATE "LoginAttempt" a SET "identifier" = 'unknown code'
 WHERE a."kind" = 'REGISTER'
   AND NOT EXISTS (SELECT 1 FROM "StudentRecord" r WHERE r."studentCode" = a."identifier");
-- END prefix-login-attempts

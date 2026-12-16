-- B8: account management (design §6.7), with the database as the floor under the app.

-- ---------- The last active admin ----------
-- The system always keeps an active admin: an update that turns the last one into staff, or
-- deactivates them, is refused at commit. The check takes a lock and reads committed data
-- afresh, so two admins demoting or deactivating each other at once can't leave none: the
-- second to commit sees the first's change and is refused.
CREATE FUNCTION uniserve_keep_an_admin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('uniserve:active-admins'));
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE "role" = 'ADMIN' AND "isActive") THEN
    RAISE EXCEPTION 'the last active admin can''t be deactivated or given another role'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "User_keep_an_admin"
  AFTER UPDATE ON "User"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (OLD."role" = 'ADMIN' AND OLD."isActive"
        AND (NEW."role" <> 'ADMIN' OR NOT NEW."isActive"))
  EXECUTE FUNCTION uniserve_keep_an_admin();

-- ---------- Sessions end with the account's access ----------
-- Deactivation and a role change end every session of the account (design §6.7), even if
-- the app forgot to. Password resets end them in the app, which also has to keep the
-- session of someone changing their own password.
CREATE FUNCTION uniserve_end_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "Session" WHERE "userId" = NEW."id";
  RETURN NULL;
END;
$$;

CREATE TRIGGER "User_end_sessions"
  AFTER UPDATE ON "User"
  FOR EACH ROW
  WHEN ((OLD."isActive" AND NOT NEW."isActive") OR OLD."role" <> NEW."role")
  EXECUTE FUNCTION uniserve_end_sessions();

-- ---------- Savepoints (closes the B7 limitation) ----------
-- The timeline checks asked whether a row was written by "this transaction" by comparing its
-- xmin with the top-level transaction id, so a row written inside a savepoint (which carries
-- a subtransaction id) was refused. A visible row whose writer is still in progress can only
-- be this transaction's own, from its top level or any savepoint not rolled back: rows of
-- other transactions in progress are never visible, and rolled-back ones are gone.
CREATE FUNCTION uniserve_written_here(writer xid) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  here bigint := pg_current_xact_id()::text::bigint;
  low bigint := writer::text::bigint;
  diff bigint;
  full_id bigint;
BEGIN
  IF low < 3 THEN
    RETURN false; -- bootstrap and frozen ids
  END IF;
  -- Widen the 32-bit xmin to the 64-bit id nearest this transaction's own (ids are compared
  -- modulo 2^32, as PostgreSQL does): a savepoint's id is a little above it, older ones below.
  diff := (low - (here % 4294967296) + 6442450944) % 4294967296 - 2147483648;
  full_id := here + diff;
  IF full_id < 3 THEN
    RETURN false;
  END IF;
  RETURN pg_xact_status(full_id::text::xid8) IS NOT DISTINCT FROM 'in progress';
END;
$$;

CREATE OR REPLACE FUNCTION uniserve_request_has_timeline() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Assignment is its own step, by an admin, with its own timeline row (design §6.3).
    IF NEW."assignedStaffId" IS NOT NULL THEN
      RAISE EXCEPTION 'a request is created unassigned; assigning it is a separate step'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM "RequestStatusHistory" h
      WHERE h."requestId" = NEW."id" AND h."kind" = 'CREATED' AND uniserve_written_here(h.xmin)
    ) THEN
      RAISE EXCEPTION 'a request''s creation must be recorded in its timeline'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NULL;
  END IF;

  IF OLD."status" IS DISTINCT FROM NEW."status" AND NOT EXISTS (
    SELECT 1 FROM "RequestStatusHistory" h
    WHERE h."requestId" = NEW."id" AND h."kind" = 'STATUS_CHANGED'
      AND h."oldStatus" = OLD."status" AND h."newStatus" = NEW."status"
      AND uniserve_written_here(h.xmin)
  ) THEN
    RAISE EXCEPTION 'a request''s status change must be recorded in its timeline'
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD."assignedStaffId" IS DISTINCT FROM NEW."assignedStaffId" AND NOT EXISTS (
    SELECT 1 FROM "RequestStatusHistory" h
    WHERE h."requestId" = NEW."id" AND uniserve_written_here(h.xmin)
      AND ((NEW."assignedStaffId" IS NULL AND h."kind" = 'UNASSIGNED')
        OR (h."kind" = 'ASSIGNED' AND h."assignedToId" = NEW."assignedStaffId"))
  ) THEN
    RAISE EXCEPTION 'a request''s assignment must be recorded in its timeline'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION uniserve_timeline_records_a_change() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "ServiceRequest" r
    WHERE r."id" = NEW."requestId" AND uniserve_written_here(r.xmin)
  ) THEN
    RAISE EXCEPTION 'a timeline row records a change made to its request in the same transaction'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

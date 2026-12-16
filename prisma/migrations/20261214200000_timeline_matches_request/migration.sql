-- B7 hardening: a Request and its timeline can't disagree.
--
-- Checked at commit (deferred constraint triggers), so the app may write the request and its
-- RequestStatusHistory row in either order inside one transaction:
--   * every change of a request's status or assignee has its timeline row, written in the same
--     transaction, recording exactly that change;
--   * a new request has its CREATED row in the same transaction;
--   * every timeline row is written in the transaction that changed (or created) its request,
--     so a row can't claim a change that never happened.
-- "The same transaction" compares a row's xmin with the current transaction id. The app never
-- uses savepoints; a row written inside one would carry a subtransaction id and be refused.

-- One creation row per request.
CREATE UNIQUE INDEX "RequestStatusHistory_one_created"
  ON "RequestStatusHistory" ("requestId") WHERE "kind" = 'CREATED';

CREATE FUNCTION uniserve_request_has_timeline() RETURNS trigger AS $$
DECLARE
  here xid := pg_current_xact_id()::xid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Assignment is its own step, by an admin, with its own timeline row (design §6.3).
    IF NEW."assignedStaffId" IS NOT NULL THEN
      RAISE EXCEPTION 'a request is created unassigned; assigning it is a separate step'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM "RequestStatusHistory" h
      WHERE h."requestId" = NEW."id" AND h."kind" = 'CREATED' AND h.xmin = here
    ) THEN
      RAISE EXCEPTION 'a request''s creation must be recorded in its timeline'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NULL;
  END IF;

  IF OLD."status" IS DISTINCT FROM NEW."status" AND NOT EXISTS (
    SELECT 1 FROM "RequestStatusHistory" h
    WHERE h."requestId" = NEW."id" AND h."kind" = 'STATUS_CHANGED'
      AND h."oldStatus" = OLD."status" AND h."newStatus" = NEW."status" AND h.xmin = here
  ) THEN
    RAISE EXCEPTION 'a request''s status change must be recorded in its timeline'
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD."assignedStaffId" IS DISTINCT FROM NEW."assignedStaffId" AND NOT EXISTS (
    SELECT 1 FROM "RequestStatusHistory" h
    WHERE h."requestId" = NEW."id" AND h.xmin = here
      AND ((NEW."assignedStaffId" IS NULL AND h."kind" = 'UNASSIGNED')
        OR (h."kind" = 'ASSIGNED' AND h."assignedToId" = NEW."assignedStaffId"))
  ) THEN
    RAISE EXCEPTION 'a request''s assignment must be recorded in its timeline'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "ServiceRequest_has_timeline_insert"
  AFTER INSERT ON "ServiceRequest"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION uniserve_request_has_timeline();

CREATE CONSTRAINT TRIGGER "ServiceRequest_has_timeline_update"
  AFTER UPDATE ON "ServiceRequest"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (OLD."status" IS DISTINCT FROM NEW."status"
     OR OLD."assignedStaffId" IS DISTINCT FROM NEW."assignedStaffId")
  EXECUTE FUNCTION uniserve_request_has_timeline();

CREATE FUNCTION uniserve_timeline_records_a_change() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "ServiceRequest" r
    WHERE r."id" = NEW."requestId" AND r.xmin = pg_current_xact_id()::xid
  ) THEN
    RAISE EXCEPTION 'a timeline row records a change made to its request in the same transaction'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "RequestStatusHistory_records_a_change"
  AFTER INSERT ON "RequestStatusHistory"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION uniserve_timeline_records_a_change();

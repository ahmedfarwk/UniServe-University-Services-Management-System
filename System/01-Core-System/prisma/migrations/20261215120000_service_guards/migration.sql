-- Batch B9: Service management (US-12, design §5).
--
-- A service's name is stored trimmed, and is unique within its category whatever the letter
-- case: "Wi-Fi problem" and "wi-fi problem" are one service. The existing unique index on
-- ("categoryId", "name") stays; this one is stricter. The app normalizes spaces before it
-- writes, and maps a clash to a message on the name field.
ALTER TABLE "Service"
  ADD CONSTRAINT "Service_name_trimmed_check" CHECK ("name" = btrim("name"));

CREATE UNIQUE INDEX "Service_category_name_ci_key" ON "Service" ("categoryId", lower("name"));

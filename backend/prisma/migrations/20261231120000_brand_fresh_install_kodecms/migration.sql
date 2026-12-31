-- A fresh install got the old brand name: an earlier migration inserts the settings row
-- while the column default was still 'NodePress'. Rename it only while no account exists,
-- so a site that chose its name keeps it.
UPDATE "settings" SET "brandName" = 'KodeCMS'
WHERE "id" = 1 AND "brandName" = 'NodePress' AND NOT EXISTS (SELECT 1 FROM "users");

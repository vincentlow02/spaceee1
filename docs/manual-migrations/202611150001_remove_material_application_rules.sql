-- Manual migration: do not place in the automatic migration directory until
-- backup, dependency review, staging rehearsal and production authorization.
drop table if exists public.space_material_application_rules restrict;

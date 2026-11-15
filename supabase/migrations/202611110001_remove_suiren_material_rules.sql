-- Remove retired Suiren Tile candidates from the active material-space rules.
-- Historical migrations remain unchanged; this migration makes fresh and existing
-- databases converge on the active 15-material registry.
delete from public.space_material_application_rules
where material_id = 'suiren-sq-su1010-20';

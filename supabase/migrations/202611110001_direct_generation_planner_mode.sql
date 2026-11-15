alter table public.generation_jobs
  drop constraint if exists generation_jobs_planner_mode_check;

alter table public.generation_jobs
  add constraint generation_jobs_planner_mode_check
  check (planner_mode in ('direct', 'agent', 'legacy'));

begin;

insert into public.space_generation_budget_exemptions (user_id, reason)
values ('64b8330d-42bb-4f41-ab39-29e833394600'::uuid, 'Unlimited generation for designated testing account')
on conflict (user_id) do nothing;

commit;

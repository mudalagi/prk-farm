-- 014: Farm activity log.
--
-- Non-money entries on the Timeline: planting, fertiliser, pump set
-- changes, electricity, CCTV, harvest and so on. Each belongs to one group
-- (the plot / shared holding). Optional quantity + unit ("200 saplings",
-- "6 bags"), a "next due" date for follow-ups (next dose, next service), and
-- an optional link to an existing expense in the same group for the cost.
--
-- Additive only: a new table. No existing rows are read or changed, and an
-- activity never affects balances, spend totals or splits.

create table if not exists public.farm_activities (
  id            uuid        primary key default gen_random_uuid(),
  group_id      uuid        not null references public.groups(id) on delete cascade,
  category      text        not null,
  title         text        not null,
  date          date        not null,
  notes         text,
  quantity      numeric(12, 2),
  unit          text,
  follow_up_on  date,
  -- Deleting the expense keeps the activity; it just loses the cost link.
  expense_id    uuid        references public.expenses(id) on delete set null,
  created_by    uuid        references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint farm_activities_category_check check (category in (
    'planting', 'fertiliser', 'spraying', 'weeding', 'pruning', 'harvest', 'soil_test',
    'land_prep', 'irrigation', 'borewell', 'fencing', 'buildings',
    'pump_set', 'electricity', 'machinery', 'cctv',
    'labour', 'visit', 'documents', 'livestock', 'weather', 'other'
  )),
  constraint farm_activities_title_check check (char_length(btrim(title)) between 1 and 120),
  constraint farm_activities_notes_check check (notes is null or char_length(notes) <= 2000),
  constraint farm_activities_quantity_check check (quantity is null or quantity > 0),
  constraint farm_activities_unit_check check (unit is null or char_length(unit) between 1 and 24),
  constraint farm_activities_follow_up_check check (follow_up_on is null or follow_up_on >= date)
);

create index if not exists farm_activities_group_date_idx
  on public.farm_activities (group_id, date desc, created_at desc);
create index if not exists farm_activities_expense_idx
  on public.farm_activities (expense_id) where expense_id is not null;

create or replace function public.farm_activities_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  -- Who logged it never changes.
  new.created_by := old.created_by;
  return new;
end;
$$;

drop trigger if exists farm_activities_touch on public.farm_activities;
create trigger farm_activities_touch
  before update on public.farm_activities
  for each row execute function public.farm_activities_touch();

alter table public.farm_activities enable row level security;

-- Same visibility as expenses: anyone in the tenant.
drop policy if exists "farm_activities_select" on public.farm_activities;
create policy "farm_activities_select" on public.farm_activities
  for select to authenticated
  using (public.is_tenant_member(public.get_group_tenant(group_id)));

-- Group members log activities as themselves. A linked expense must be in
-- the same group.
drop policy if exists "farm_activities_insert" on public.farm_activities;
create policy "farm_activities_insert" on public.farm_activities
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.is_group_member(group_id, auth.uid())
    and (
      expense_id is null
      or exists (
        select 1 from public.expenses e
        where e.id = farm_activities.expense_id and e.group_id = farm_activities.group_id
      )
    )
  );

-- The person who logged it edits or deletes it. (Tenant admins go through
-- the service role after a server-side check, like expenses.)
drop policy if exists "farm_activities_update" on public.farm_activities;
create policy "farm_activities_update" on public.farm_activities
  for update to authenticated
  using (created_by = auth.uid())
  with check (
    public.is_group_member(group_id, auth.uid())
    and (
      expense_id is null
      or exists (
        select 1 from public.expenses e
        where e.id = farm_activities.expense_id and e.group_id = farm_activities.group_id
      )
    )
  );

drop policy if exists "farm_activities_delete" on public.farm_activities;
create policy "farm_activities_delete" on public.farm_activities
  for delete to authenticated
  using (created_by = auth.uid());

revoke all on public.farm_activities from anon;

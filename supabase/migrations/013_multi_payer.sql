-- 013: Expenses with more than one payer, and an atomic save_expense().
--
-- Additive only. Existing rows are untouched and stay valid:
--   * An expense with no expense_payers rows is single-payer: expenses.paid_by
--     paid the full amount (exactly today's meaning).
--   * An expense with expense_payers rows was paid by those members, each
--     with their own amount; the amounts sum to expenses.amount (checked by a
--     deferred constraint trigger). expenses.paid_by is then the largest payer,
--     kept so older code and displays still have a "primary" payer.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table if not exists public.expense_payers (
  expense_id uuid not null references public.expenses(id) on delete cascade,
  user_id    uuid not null references public.profiles(id),
  amount     numeric(12,2) not null check (amount > 0),
  primary key (expense_id, user_id)
);

create index if not exists expense_payers_user_idx on public.expense_payers (user_id);

alter table public.expense_payers enable row level security;

drop policy if exists "expense_payers_select" on public.expense_payers;
create policy "expense_payers_select" on public.expense_payers
  for select to authenticated
  using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_payers.expense_id
        and (public.is_tenant_member(public.get_group_tenant(e.group_id)) or public.is_platform_admin())
    )
  );

-- Writes mirror expense_splits (migration 012): only the expense's creator,
-- and only for members of the expense's group. Admin edits use the service role.
drop policy if exists "expense_payers_insert" on public.expense_payers;
create policy "expense_payers_insert" on public.expense_payers
  for insert to authenticated
  with check (
    exists (
      select 1 from public.expenses e
      where e.id = expense_payers.expense_id
        and e.created_by = auth.uid()
        and public.is_group_member(e.group_id, expense_payers.user_id)
    )
  );

drop policy if exists "expense_payers_update" on public.expense_payers;
create policy "expense_payers_update" on public.expense_payers
  for update to authenticated
  using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_payers.expense_id and e.created_by = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.expenses e
      where e.id = expense_payers.expense_id
        and e.created_by = auth.uid()
        and public.is_group_member(e.group_id, expense_payers.user_id)
    )
  );

drop policy if exists "expense_payers_delete" on public.expense_payers;
create policy "expense_payers_delete" on public.expense_payers
  for delete to authenticated
  using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_payers.expense_id and e.created_by = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- Payer amounts must sum to the expense amount (when any payer rows exist).
-- Deferred like the ownership check, so a transaction can replace the rows.
-- ---------------------------------------------------------------------------
create or replace function public.check_expense_payers_sum()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_expense uuid;
  v_amount numeric;
  v_paid numeric;
  v_count int;
begin
  if tg_table_name = 'expenses' then
    v_expense := new.id;
  elsif tg_op = 'DELETE' then
    v_expense := old.expense_id;
  else
    v_expense := new.expense_id;
  end if;

  select amount into v_amount from public.expenses where id = v_expense;
  if v_amount is null then
    return null; -- expense deleted (cascade)
  end if;

  select count(*), coalesce(sum(amount), 0) into v_count, v_paid
  from public.expense_payers where expense_id = v_expense;

  if v_count > 0 and v_paid <> v_amount then
    raise exception 'Payer amounts for expense % must sum to %, got %', v_expense, v_amount, v_paid;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_check_expense_payers_sum on public.expense_payers;
create constraint trigger trg_check_expense_payers_sum
  after insert or update or delete on public.expense_payers
  deferrable initially deferred
  for each row execute function public.check_expense_payers_sum();

drop trigger if exists trg_check_expense_payers_sum_amount on public.expenses;
create constraint trigger trg_check_expense_payers_sum_amount
  after update of amount on public.expenses
  deferrable initially deferred
  for each row execute function public.check_expense_payers_sum();

-- ---------------------------------------------------------------------------
-- Balances: credit each payer with their own amount.
--
-- Each member's share of an expense is treated as funded by the payers in
-- proportion to what they paid: debtor u owes payer p
--     share_u × paid_p / amount        (u ≠ p)
-- which makes every member's net exactly (paid − share). With a single payer
-- (paid_p = amount) this is the previous definition.
-- ---------------------------------------------------------------------------
create or replace view public.group_balances
with (security_invoker = true)
as
with payers as (
  select e.id as expense_id, e.group_id, p.user_id as payer_id, p.amount as paid, e.amount as total
  from public.expenses e
  join public.expense_payers p on p.expense_id = e.id
  union all
  select e.id, e.group_id, e.paid_by, e.amount, e.amount
  from public.expenses e
  where not exists (select 1 from public.expense_payers p where p.expense_id = e.id)
),
debts as (
  select
    py.group_id,
    py.payer_id as creditor_id,
    es.user_id as debtor_id,
    es.share_amount * py.paid / nullif(py.total, 0) as amount
  from payers py
  join public.expense_splits es on es.expense_id = py.expense_id
  where es.user_id <> py.payer_id
),
aggregated as (
  select group_id, creditor_id, debtor_id, sum(amount) as total
  from debts
  group by group_id, creditor_id, debtor_id
),
netted as (
  select
    a.group_id,
    a.creditor_id,
    a.debtor_id,
    a.total - coalesce(b.total, 0) as net_amount
  from aggregated a
  left join aggregated b
    on a.group_id = b.group_id
    and a.creditor_id = b.debtor_id
    and a.debtor_id = b.creditor_id
)
-- Proportional shares can carry sub-paisa fractions; round each pair to the
-- paisa (and drop pairs that round to zero).
select group_id, creditor_id, debtor_id, round(net_amount, 2) as net_amount
from netted
where round(net_amount, 2) > 0;

revoke all on public.group_balances from anon;

-- ---------------------------------------------------------------------------
-- save_expense: create or edit an expense with its splits, payers and tags in
-- one transaction. SECURITY INVOKER, so the caller's RLS applies (creators
-- use their own session; the server action uses the service role only for
-- tenant-admin edits, after its own authorization checks).
--
--   p_expense_id   null to create, or the expense to edit
--   p_payers       [{ "user_id": uuid, "amount": numeric }]; empty or one
--                  element = single payer (no expense_payers rows)
--   p_splits       [{ "user_id", "share_pct", "share_amount" }], or null on
--                  edit to keep the stored splits (re-split by the caller)
--   p_tag_ids      tags to attach (replaces the existing set)
-- ---------------------------------------------------------------------------
create or replace function public.save_expense(
  p_expense_id uuid,
  p_group_id uuid,
  p_description text,
  p_amount numeric,
  p_date date,
  p_paid_by uuid,
  p_payers jsonb,
  p_splits jsonb,
  p_tag_ids uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := p_expense_id;
begin
  if v_id is null then
    insert into public.expenses (group_id, description, amount, date, paid_by, created_by)
    values (p_group_id, p_description, p_amount, p_date, p_paid_by, auth.uid())
    returning id into v_id;
  else
    update public.expenses
    set description = p_description,
        amount = p_amount,
        date = p_date,
        paid_by = p_paid_by,
        updated_at = now()
    where id = v_id and group_id = p_group_id;
    if not found then
      raise exception 'Expense % not found in group %', v_id, p_group_id;
    end if;
  end if;

  delete from public.expense_payers where expense_id = v_id;
  if jsonb_array_length(coalesce(p_payers, '[]'::jsonb)) > 1 then
    insert into public.expense_payers (expense_id, user_id, amount)
    select v_id, (x ->> 'user_id')::uuid, (x ->> 'amount')::numeric
    from jsonb_array_elements(p_payers) as x;
  end if;

  if p_splits is not null then
    delete from public.expense_splits where expense_id = v_id;
    insert into public.expense_splits (expense_id, user_id, share_pct, share_amount)
    select v_id, (x ->> 'user_id')::uuid, (x ->> 'share_pct')::numeric, (x ->> 'share_amount')::numeric
    from jsonb_array_elements(p_splits) as x;
  end if;

  delete from public.expense_tags where expense_id = v_id;
  if coalesce(array_length(p_tag_ids, 1), 0) > 0 then
    insert into public.expense_tags (expense_id, tag_id)
    select v_id, unnest(p_tag_ids);
  end if;

  return v_id;
end;
$$;

revoke all on function public.save_expense(uuid, uuid, text, numeric, date, uuid, jsonb, jsonb, uuid[]) from public, anon;
grant execute on function public.save_expense(uuid, uuid, text, numeric, date, uuid, jsonb, jsonb, uuid[]) to authenticated, service_role;

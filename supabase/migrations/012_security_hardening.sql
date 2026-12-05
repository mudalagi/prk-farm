-- 012: Security hardening.
--
-- Fixes found in the Dec 2026 review:
--   1. tenant_members self-insert let any signed-in user join any tenant as admin.
--   2. group_balances ran as its owner and bypassed RLS (cross-tenant leak).
--   3. Old SECURITY DEFINER functions had no pinned search_path.
--   4. Tag policies written after 006 still used the always-false
--      is_tenant_owner(); expense_tags could reference another tenant's tag.
--   5. expenses / expense_splits writes didn't pin created_by or check that
--      paid_by and split users belong to the group.
--   6. handle_new_user preferred user-controlled metadata over auth email.
--   7. Ownership replacement was two separate statements; adds an atomic RPC.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 3. Pin search_path on the 001 SECURITY DEFINER helpers.
-- ---------------------------------------------------------------------------
alter function public.is_tenant_owner(uuid)  set search_path = public;
alter function public.is_tenant_member(uuid) set search_path = public;
alter function public.get_group_tenant(uuid) set search_path = public;

-- Tenant-admin check for the post-006 role model. is_tenant_owner() is left
-- alone (always false) on purpose: reviving it would re-open legacy policies
-- such as tenant_domains_owner_write, which would let a tenant admin claim
-- arbitrary hostnames directly through PostgREST.
create or replace function public.is_tenant_admin(p_tenant_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.tenant_members
    where tenant_id = p_tenant_id
      and user_id = auth.uid()
      and role = 'admin'
  );
$$;
grant execute on function public.is_tenant_admin(uuid) to authenticated;

-- Is p_user_id a member of p_group_id? DEFINER so policies on group_members
-- itself don't recurse.
create or replace function public.is_group_member(p_group_id uuid, p_user_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id
  );
$$;
grant execute on function public.is_group_member(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Membership is granted only through the service role (invite acceptance,
--    platform onboarding, first-run setup). No client-side inserts.
-- ---------------------------------------------------------------------------
drop policy if exists "tenant_members_insert" on public.tenant_members;

-- ---------------------------------------------------------------------------
-- 2. Make the balances view respect the caller's RLS. tenant_summary() is a
--    SECURITY INVOKER sql function over this view, so it is fixed too.
-- ---------------------------------------------------------------------------
alter view public.group_balances set (security_invoker = true);
revoke all on public.group_balances from anon;
revoke execute on function public.tenant_summary(uuid, uuid) from public, anon;
grant execute on function public.tenant_summary(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Tags: admins (not the retired "owner") can manage tags; expense_tags
--    must point at a tag in the expense's own tenant.
-- ---------------------------------------------------------------------------
drop policy if exists "tag creator or admin can delete tags" on public.tags;
create policy "tag creator or admin can delete tags"
  on public.tags for delete to authenticated
  using (created_by = auth.uid() or public.is_tenant_admin(tenant_id));

drop policy if exists "tag creator or admin can update tags" on public.tags;
create policy "tag creator or admin can update tags"
  on public.tags for update to authenticated
  using (created_by = auth.uid() or public.is_tenant_admin(tenant_id))
  with check (created_by = auth.uid() or public.is_tenant_admin(tenant_id));

drop policy if exists "tenant members can add expense tags" on public.expense_tags;
create policy "tenant members can add expense tags"
  on public.expense_tags for insert to authenticated
  with check (
    exists (
      select 1
      from public.expenses e
      join public.groups g on g.id = e.group_id
      join public.tags   t on t.id = expense_tags.tag_id and t.tenant_id = g.tenant_id
      where e.id = expense_tags.expense_id
        and public.is_tenant_member(g.tenant_id)
    )
  );

drop policy if exists "expense creator or admin can remove expense tags" on public.expense_tags;
create policy "expense creator or admin can remove expense tags"
  on public.expense_tags for delete to authenticated
  using (
    exists (
      select 1
      from public.expenses e
      join public.groups g on g.id = e.group_id
      where e.id = expense_tags.expense_id
        and (e.created_by = auth.uid() or public.is_tenant_admin(g.tenant_id))
    )
  );

-- ---------------------------------------------------------------------------
-- 5. Expenses and splits written with the user's JWT.
--    (Admin edits and settlements go through the service role.)
-- ---------------------------------------------------------------------------
drop policy if exists "expenses_insert" on public.expenses;
create policy "expenses_insert" on public.expenses
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.is_group_member(group_id, auth.uid())
    and public.is_group_member(group_id, paid_by)
  );

drop policy if exists "expenses_update" on public.expenses;
create policy "expenses_update" on public.expenses
  for update to authenticated
  using (created_by = auth.uid())
  with check (
    created_by = auth.uid()
    and public.is_group_member(group_id, auth.uid())
    and public.is_group_member(group_id, paid_by)
  );

drop policy if exists "expenses_delete" on public.expenses;
create policy "expenses_delete" on public.expenses
  for delete to authenticated
  using (created_by = auth.uid());

-- Only the expense's creator can add splits, and only for group members.
drop policy if exists "expense_splits_insert" on public.expense_splits;
create policy "expense_splits_insert" on public.expense_splits
  for insert to authenticated
  with check (
    exists (
      select 1 from public.expenses e
      where e.id = expense_splits.expense_id
        and e.created_by = auth.uid()
        and public.is_group_member(e.group_id, expense_splits.user_id)
    )
  );

drop policy if exists "expense_splits_update" on public.expense_splits;
create policy "expense_splits_update" on public.expense_splits
  for update to authenticated
  using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_splits.expense_id and e.created_by = auth.uid()
    )
  );

drop policy if exists "expense_splits_delete" on public.expense_splits;
create policy "expense_splits_delete" on public.expense_splits
  for delete to authenticated
  using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_splits.expense_id and e.created_by = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- 6. Profile email comes from auth, not from client-supplied metadata.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', 'User'),
    coalesce(new.email, new.raw_user_meta_data ->> 'email'),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Atomic ownership replacement. A single function call runs in one
--    transaction, so a failed insert rolls back the delete and the deferred
--    sum-to-100 trigger checks the final state. Service role only: the
--    server action does the tenant-admin authorization.
-- ---------------------------------------------------------------------------
create or replace function public.set_group_ownership(p_group_id uuid, p_allocations jsonb)
returns void
language plpgsql
set search_path = public
as $$
begin
  if jsonb_typeof(p_allocations) <> 'array' or jsonb_array_length(p_allocations) = 0 then
    raise exception 'allocations must be a non-empty array';
  end if;

  delete from public.group_members where group_id = p_group_id;

  insert into public.group_members (group_id, user_id, ownership_pct)
  select p_group_id, (a ->> 'userId')::uuid, (a ->> 'pct')::numeric
  from jsonb_array_elements(p_allocations) as a;
end;
$$;
revoke all on function public.set_group_ownership(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.set_group_ownership(uuid, jsonb) to service_role;

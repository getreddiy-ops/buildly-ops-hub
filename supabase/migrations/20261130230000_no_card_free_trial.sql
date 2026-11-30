-- 7-day free trial with no card (decided Nov 30).
-- A new company's owner starts the trial right after company setup. The trial is a
-- subscriptions row with status 'trialing' and the trial price id, so the AI limits
-- (5 AI estimates, 50 questions for the whole trial) apply through planFor().
-- One trial per company and one per person. Nothing is charged; when the trial ends
-- the row simply stops granting access until a paid plan is chosen.

create or replace function public.start_free_trial(p_organization_id uuid, p_environment text)
returns public.subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.subscriptions;
begin
  if v_uid is null then
    raise exception 'Sign in to start your free trial' using errcode = '42501';
  end if;
  if p_environment not in ('live', 'sandbox') then
    raise exception 'Unknown environment' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = v_uid
      and om.role = 'owner'
  ) then
    raise exception 'Only the company owner can start the free trial' using errcode = '42501';
  end if;

  -- Serialize per company so two clicks can't create two trials.
  perform pg_advisory_xact_lock(hashtext('free_trial:' || p_organization_id::text));

  -- Company already has a trial or a plan: return what it has, create nothing.
  select * into v_row from public.subscriptions s
  where s.organization_id = p_organization_id
  order by s.created_at desc
  limit 1;
  if found then
    return v_row;
  end if;

  -- One free trial per person, across every company they own.
  if exists (
    select 1 from public.subscriptions s
    where s.user_id = v_uid and s.price_id = 'fasttract_trial'
  ) then
    raise exception 'You have already used your free trial' using errcode = 'P0001';
  end if;

  insert into public.subscriptions (
    user_id, organization_id, paddle_customer_id, paddle_subscription_id,
    product_id, price_id, status, current_period_start, current_period_end,
    cancel_at_period_end, environment
  ) values (
    v_uid, p_organization_id, 'free_trial', 'free_trial_' || p_organization_id::text,
    'fasttract_trial', 'fasttract_trial', 'trialing', now(), now() + interval '7 days',
    false, p_environment
  )
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.start_free_trial(uuid, text) from public, anon;
grant execute on function public.start_free_trial(uuid, text) to authenticated;

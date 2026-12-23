-- FastTract AI assistant v1: privacy rules (Nov 30 2026).
-- Not applied automatically; apply with the rest of the new database build.

-- 1) Keep the AI activity log for 90 days.
create or replace function public.purge_old_ai_usage()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.ai_usage where created_at < now() - interval '90 days';
$$;
revoke all on function public.purge_old_ai_usage() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('purge-old-ai-usage', '17 3 * * *', 'select public.purge_old_ai_usage()');
  end if;
end $$;

-- 2) Only owners and office admins decide what the assistant keeps.
-- Members could previously approve learned entries; approval now needs an admin.
drop policy if exists "Members can update ai knowledge" on public.ai_knowledge_entries;
drop policy if exists "Organization members can update their AI knowledge" on public.ai_knowledge_entries;
create policy "Org admins can update AI knowledge" on public.ai_knowledge_entries
  for update using (public.is_org_admin((select auth.uid()), organization_id))
  with check (public.is_org_admin((select auth.uid()), organization_id));

-- Members may add facts, but never pre-approved ones.
drop policy if exists "Members can create ai knowledge" on public.ai_knowledge_entries;
drop policy if exists "Organization members can add their approved AI knowledge" on public.ai_knowledge_entries;
create policy "Members can suggest AI knowledge" on public.ai_knowledge_entries
  for insert with check (
    user_id = (select auth.uid())
    and public.is_org_member((select auth.uid()), organization_id)
    and (approved = false or public.is_org_admin((select auth.uid()), organization_id))
  );

-- Crew see only kept knowledge; owners and admins also see suggestions waiting on them.
drop policy if exists "Members can read ai knowledge" on public.ai_knowledge_entries;
create policy "Org admins can read all AI knowledge" on public.ai_knowledge_entries
  for select using (public.is_org_admin((select auth.uid()), organization_id));

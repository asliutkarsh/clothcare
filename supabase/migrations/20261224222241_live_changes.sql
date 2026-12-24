-- Tells an account's open devices that something changed, so they don't have to keep asking.
grant select on public.accounts to authenticated;
create policy "Read your own account" on public.accounts for select to authenticated using (user_id = (select auth.uid()));
alter publication supabase_realtime add table public.accounts;

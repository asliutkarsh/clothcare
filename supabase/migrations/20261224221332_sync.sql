-- Accounts keep a copy of a wardrobe so several devices can share it.
-- The devices decide how to merge. The server stores rows, numbers every change, and refuses one made from an old copy.

create table public.accounts (
  user_id uuid primary key references auth.users on delete cascade,
  -- The number of the account's latest change.
  seq bigint not null default 0
);

create table public.records (
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('pieces', 'outfits', 'entries', 'loads', 'trips', 'settings')),
  id text not null check (char_length(id) between 1 and 64),
  -- The row as the app stores it. Null once it is deleted.
  body jsonb check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 65536),
  -- When it was edited, in milliseconds, by the clock of the device that did it.
  edited bigint not null check (edited > 0),
  seq bigint not null,
  primary key (user_id, kind, id),
  unique (user_id, seq)
);

alter table public.accounts enable row level security;
alter table public.records enable row level security;
revoke all on public.accounts, public.records from anon, authenticated;
grant select on public.records to authenticated;
create policy "Read your own records" on public.records for select to authenticated using (user_id = (select auth.uid()));

-- The only way to write. Takes [{kind, id, body, edited, base}], where base is the version the change was made from,
-- and returns the current version of every row that has moved on since.
create function public.push(changes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  latest bigint;
  refused jsonb := '[]';
  c record;
  now_ record;
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if jsonb_typeof(changes) is distinct from 'array' or jsonb_array_length(changes) > 500 then
    raise exception 'Send a list of up to 500 changes.' using errcode = '22023';
  end if;
  insert into public.accounts (user_id) values (me) on conflict do nothing;
  -- One push at a time per account, so change numbers become visible in order and a reader never skips one.
  select a.seq into latest from public.accounts a where a.user_id = me for update;
  for c in select * from jsonb_to_recordset(changes) as x(kind text, id text, body jsonb, edited bigint, base bigint) loop
    select r.body, r.edited into now_ from public.records r where r.user_id = me and r.kind = c.kind and r.id = c.id;
    if found and now_.edited is distinct from c.base then
      refused := refused || jsonb_build_object('kind', c.kind, 'id', c.id, 'body', now_.body, 'edited', now_.edited);
      continue;
    end if;
    latest := latest + 1;
    insert into public.records (user_id, kind, id, body, edited, seq) values (me, c.kind, c.id, c.body, c.edited, latest)
      on conflict (user_id, kind, id) do update set body = excluded.body, edited = excluded.edited, seq = excluded.seq;
  end loop;
  if (select count(*) from public.records r where r.user_id = me) > 20000 then
    raise exception 'This account is full.' using errcode = '54000';
  end if;
  update public.accounts set seq = latest where user_id = me;
  return jsonb_build_object('refused', refused, 'seq', latest);
end $$;

-- Removes the signed-in account and all its records. The app removes the photos first.
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.push(jsonb), public.delete_account() from public, anon;
grant execute on function public.push(jsonb), public.delete_account() to authenticated;

-- Photos live at <account>/<photo id> in a private bucket. They never change, so there is no rule for updating one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp']);

create schema if not exists private;
grant usage on schema private to authenticated;
create function private.has_photo_room() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 2000 from storage.objects where bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text;
$$;
revoke all on function private.has_photo_room() from public, anon;
grant execute on function private.has_photo_room() to authenticated;

create policy "See your own photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Add your own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and private.has_photo_room());
create policy "Remove your own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

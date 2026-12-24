-- People can let an assistant use their account. It signs in through Supabase and gets a token of its own, marked with a client_id.
-- Such a token may read everything and change most things, but it can't delete clothes, photos or the account.

create function private.is_app() returns boolean language sql stable set search_path = '' as $$
  select (auth.jwt() ->> 'client_id') is not null;
$$;
-- A token lasts an hour, even after its owner disconnects the app. Looking for its session makes disconnecting count at once.
create function private.still_connected() returns boolean language sql stable security definer set search_path = '' as $$
  select (auth.jwt() ->> 'client_id') is null
    or exists (select 1 from auth.sessions s where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = auth.uid());
$$;
revoke all on function private.is_app(), private.still_connected() from public, anon;
grant execute on function private.is_app(), private.still_connected() to authenticated;

alter policy "Read your own records" on public.records using (user_id = (select auth.uid()) and (select private.still_connected()));
alter policy "Read your own account" on public.accounts using (user_id = (select auth.uid()) and (select private.still_connected()));
alter policy "See your own photos" on storage.objects
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.still_connected()));
alter policy "Add your own photos" on storage.objects
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and private.has_photo_room() and not (select private.is_app()));
alter policy "Remove your own photos" on storage.objects
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and not (select private.is_app()));

create or replace function public.push(changes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  app boolean := private.is_app();
  latest bigint;
  refused jsonb := '[]';
  c record;
  now_ record;
begin
  if me is null or not private.still_connected() then raise exception 'Sign in first.' using errcode = '42501'; end if;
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
    if app then
      -- The only thing an app may take away is something planned or logged.
      if c.kind = 'settings' or (c.body is null and c.kind <> 'entries') then
        raise exception 'A connected app can''t do this.' using errcode = '42501';
      end if;
      -- Devices throw away photos no piece uses, so an app can't take a photo off a piece either.
      if c.kind = 'pieces' then c.body := c.body || jsonb_build_object('photoIds', coalesce(now_.body -> 'photoIds', '[]'::jsonb)); end if;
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

create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.is_app() then raise exception 'Sign in first.' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- Lets the MCP server tell a disconnected app apart from an empty wardrobe.
create function public.connected() returns boolean language sql stable set search_path = '' as $$ select private.still_connected(); $$;
revoke all on function public.connected() from public, anon;
grant execute on function public.connected() to authenticated;

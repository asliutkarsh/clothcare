-- A worn day can have a photo. This is push() as it was, with that photo kept safe from connected apps.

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
      -- The same goes for the photo of a day, so a day that has one stays, and no app puts one on or takes it off.
      if c.kind = 'entries' then
        if c.body is null and now_.body ? 'photo' then raise exception 'A connected app can''t do this.' using errcode = '42501'; end if;
        c.body := (c.body - 'photo') || case when now_.body ? 'photo' then jsonb_build_object('photo', now_.body -> 'photo') else '{}'::jsonb end;
      end if;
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

-- Photos of a day usually show the person, so a connected app may only open the ones that belong to a piece.
create function private.shown_on_a_piece(photo text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.records r where r.user_id = auth.uid() and r.kind = 'pieces' and r.body -> 'photoIds' ? photo);
$$;
revoke all on function private.shown_on_a_piece(text) from public, anon;
grant execute on function private.shown_on_a_piece(text) to authenticated;

alter policy "See your own photos" on storage.objects
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.still_connected())
    and (not (select private.is_app()) or private.shown_on_a_piece(split_part(name, '/', 2))));

-- Anyone can sign up here with any email address, because addresses aren't checked. Google does check them.
-- Supabase joins a Google sign-in to the account that already has the address. Without this, someone could sign up with
-- another person's address and a password of their own, wait for the real owner to choose Google, and read their wardrobe.
-- So the first time an outside provider vouches for the owner, every earlier way into the account ends. The wardrobe stays.

create function private.only_the_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.identities i where i.user_id = new.user_id and i.id <> new.id)
    and not exists (select 1 from auth.users u where u.id = new.user_id and coalesce(u.encrypted_password, '') <> '') then
    return null; -- A new account, so there is nothing from before.
  end if;
  if (new.identity_data ->> 'email_verified')::boolean is not true then
    raise exception 'The provider has not checked this address, so it can''t be joined to an account.' using errcode = '42501';
  end if;
  update auth.users set encrypted_password = null where id = new.user_id;
  delete from auth.identities i where i.user_id = new.user_id and i.id <> new.id;
  delete from auth.sessions s where s.user_id = new.user_id;
  -- Connected apps, and any that were about to be.
  delete from auth.oauth_authorizations a where a.user_id = new.user_id;
  delete from auth.oauth_consents c where c.user_id = new.user_id;
  -- Sign-ins that were started and not finished, and other ways to prove who you are.
  delete from auth.flow_state f where f.user_id = new.user_id;
  delete from auth.one_time_tokens t where t.user_id = new.user_id;
  delete from auth.mfa_factors m where m.user_id = new.user_id;
  delete from auth.webauthn_credentials w where w.user_id = new.user_id;
  return null;
end $$;
revoke all on function private.only_the_owner() from public, anon, authenticated;

create trigger only_the_owner after insert on auth.identities
  for each row when (new.provider not in ('email', 'phone')) execute function private.only_the_owner();

-- A token lasts an hour, even after its sign-in has ended. Until now only an app's was checked, so an ended device could
-- carry on for the rest of that hour. Now every token needs its sign-in to still be there.
create or replace function private.still_connected() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.sessions s where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = auth.uid());
$$;

alter policy "Add your own photos" on storage.objects
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and private.has_photo_room() and not (select private.is_app()) and (select private.still_connected()));
alter policy "Remove your own photos" on storage.objects
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and not (select private.is_app()) and (select private.still_connected()));

create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.is_app() or not private.still_connected() then raise exception 'Sign in first.' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end $$;

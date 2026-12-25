-- Run by scripts/email-on.mjs, once the project can send email. It isn't among the migrations, because without a way
-- to send email it would leave people no way in except Google.
--
-- Until now an address was never checked, so someone could have made an account with another person's address. From here
-- on only a code sent to that address, or Google, opens an account. Every way in from before ends, and each device asks
-- its owner to sign in once more. Wardrobes stay, both in the account and on the device.

create or replace function private.no_password() returns trigger language plpgsql set search_path = '' as $$
begin
  new.encrypted_password := null;
  return new;
end $$;
revoke all on function private.no_password() from public, anon, authenticated;

drop trigger if exists no_password on auth.users;
create trigger no_password before insert or update of encrypted_password on auth.users
  for each row execute function private.no_password();

create temporary table unchecked on commit drop as
  select u.id from auth.users u
  where coalesce(u.encrypted_password, '') <> '' or not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider <> 'email');
update auth.users set encrypted_password = null where coalesce(encrypted_password, '') <> '';
delete from auth.sessions s using unchecked x where s.user_id = x.id;
delete from auth.oauth_authorizations a using unchecked x where a.user_id = x.id;
delete from auth.oauth_consents c using unchecked x where c.user_id = x.id;
delete from auth.flow_state f using unchecked x where f.user_id = x.id;
delete from auth.one_time_tokens t using unchecked x where t.user_id = x.id;
delete from auth.mfa_factors m using unchecked x where m.user_id = x.id;

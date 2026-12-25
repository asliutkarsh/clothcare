-- ClothCare doesn't send email, so a forgotten password can't be reset with a link. Instead, someone signed in with a
-- password can make a recovery code and keep it. With it and their address they can set a new password, once.
-- The code has 100 random bits, so it can't be guessed, and only its hash is kept, so it can't be read here either.
create extension if not exists pgcrypto with schema extensions;

create table private.recovery_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  hash bytea not null unique,
  made_at timestamptz not null default now()
);
alter table private.recovery_codes enable row level security;
revoke all on private.recovery_codes from public, anon, authenticated;

-- Letters and digits that can't be mistaken for each other. What people type is read the same way.
create function private.code_hash(code text) returns bytea language sql immutable set search_path = '' as $$
  select sha256(convert_to(translate(upper(regexp_replace(code, '[^0-9A-Za-z]', '', 'g')), 'ILO', '110'), 'UTF8'));
$$;
revoke all on function private.code_hash(text) from public, anon, authenticated;

-- Makes a code and returns it this one time. Any earlier code stops working.
create function public.make_recovery_code() returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  letters constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  bytes constant bytea := extensions.gen_random_bytes(20);
  code text := '';
begin
  if auth.uid() is null or private.is_app() or not private.still_connected() then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if not exists (select 1 from auth.users u where u.id = auth.uid() and coalesce(u.encrypted_password, '') <> '') then
    raise exception 'There is no password to recover.' using errcode = '22023';
  end if;
  for i in 0..19 loop code := code || substr(letters, (get_byte(bytes, i) & 31) + 1, 1); end loop;
  insert into private.recovery_codes (user_id, hash) values (auth.uid(), private.code_hash(code))
    on conflict (user_id) do update set hash = excluded.hash, made_at = now();
  return code;
end $$;

-- When the code was made, or nothing if there isn't one.
create function public.recovery_code_made() returns timestamptz language sql stable security definer set search_path = '' as $$
  select r.made_at from private.recovery_codes r where r.user_id = auth.uid() and not private.is_app() and private.still_connected();
$$;

-- Sets a new password with a code. Every device and connected app has to sign in again.
-- The answer is the same whether it was the address or the code that was wrong.
create function public.use_recovery_code(address text, code text, new_password text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare who uuid;
begin
  if length(new_password) < 8 or octet_length(new_password) > 72 then raise exception 'weak_password' using errcode = '22023'; end if;
  select u.id into who from private.recovery_codes r join auth.users u on u.id = r.user_id
    where r.hash = private.code_hash(code) and lower(u.email) = lower(btrim(address)) and coalesce(u.encrypted_password, '') <> ''
      and u.deleted_at is null and coalesce(u.banned_until, now()) <= now()
    for update of u;
  if who is null then raise exception 'wrong_code' using errcode = '22023'; end if;
  update auth.users set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf', 10)), updated_at = now() where id = who;
  delete from auth.sessions s where s.user_id = who;
  delete from auth.flow_state f where f.user_id = who;
  delete from auth.one_time_tokens t where t.user_id = who;
end $$;

revoke all on function public.make_recovery_code(), public.recovery_code_made(), public.use_recovery_code(text, text, text) from public, anon, authenticated;
grant execute on function public.make_recovery_code(), public.recovery_code_made() to authenticated;
grant execute on function public.use_recovery_code(text, text, text) to anon, authenticated;

-- A new password ends the code, however it was changed. Otherwise someone who once got in could keep a code as a way back.
create function private.code_ends() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.recovery_codes r where r.user_id = new.id;
  return null;
end $$;
revoke all on function private.code_ends() from public, anon, authenticated;
create trigger code_ends after update of encrypted_password on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password) execute function private.code_ends();

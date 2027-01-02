-- Account profiles, profile pictures, account deletion and the admin audit trail.
-- Run after 20250105000000_admin_accounts.sql.
--
-- * profiles: optional personal, contact and preference details. One row per user, owner-only.
--   The display name stays in Supabase Auth user metadata (full_name). Email and password stay in Auth.
-- * avatars bucket: private, 4 MB, PNG/JPEG/WebP only. Objects live under <user id>/.
-- * delete_my_account(): lets a signed-in user delete their own account after a recent password sign-in.
-- * admin_audit: append-only record of admin actions, readable only through admin_list_audit().

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  -- A description of the person. It grants no access. Access comes only from app_admins.
  professional_role text not null default '' check (professional_role in ('', 'homeowner', 'architect', 'engineer', 'contractor', 'developer', 'other')),
  company           text not null default '' check (char_length(company) <= 120),
  phone             text not null default '' check (char_length(phone) <= 40),
  address_line      text not null default '' check (char_length(address_line) <= 160),
  city              text not null default '' check (char_length(city) <= 80),
  region            text not null default '' check (char_length(region) <= 80),
  postal_code       text not null default '' check (char_length(postal_code) <= 20),
  -- Contact country (ISO 3166-1 alpha-2). It never changes an existing project's location.
  country           text not null default '' check (country = '' or country ~ '^[A-Z]{2}$'),
  -- Defaults for NEW projects only. Existing projects and saved revisions are never converted.
  default_currency  text not null default '' check (default_currency = '' or default_currency ~ '^[A-Z]{3}$'),
  default_units     text not null default 'metric' check (default_units in ('metric', 'imperial')),
  marketing_updates boolean not null default false,
  marketing_updated_at timestamptz,
  -- Object key inside the avatars bucket. Must sit in the owner's own folder.
  avatar_path       text not null default '' check (avatar_path = '' or (avatar_path like user_id::text || '/%' and char_length(avatar_path) <= 200)),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create function public.profiles_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.user_id := case when tg_op = 'UPDATE' then old.user_id else new.user_id end;
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_at := now();
    if new.marketing_updates then new.marketing_updated_at := now(); end if;
  else
    new.created_at := old.created_at;
    -- Record when consent actually changed, not every time the row is saved.
    new.marketing_updated_at := case when new.marketing_updates is distinct from old.marketing_updates then now() else old.marketing_updated_at end;
  end if;
  return new;
end;
$$;

create trigger profiles_before_write
  before insert or update on public.profiles
  for each row execute function public.profiles_before_write();

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, public, authenticated;
grant select, insert, update on public.profiles to authenticated;

create policy profiles_select on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy profiles_insert on public.profiles
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy profiles_update on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Profile pictures: private bucket, server-enforced size and type limits.
-- The browser also re-encodes the image, but these limits hold for direct API calls too.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 4194304, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 4194304, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

create policy avatars_select on storage.objects
  for select to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_delete on storage.objects
  for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- Admin audit trail: append-only, no client access. Stores ids only, so a later
-- account deletion does not leave personal details behind in the log.
-- ---------------------------------------------------------------------------
create table public.admin_audit (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor_id   uuid not null,
  action     text not null check (action in ('admin.granted', 'admin.revoked', 'account.deleted')),
  target_id  uuid not null
);
create index admin_audit_at_idx on public.admin_audit (at desc, id desc);
alter table public.admin_audit enable row level security;
revoke all on public.admin_audit from anon, authenticated, public;

create function public.admin_audit_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit records cannot be changed' using errcode = '42501';
end;
$$;
create trigger admin_audit_immutable
  before update or delete on public.admin_audit
  for each row execute function public.admin_audit_immutable();

create function public.admin_list_audit(p_limit integer default 50, p_offset integer default 0)
returns table (entry_id bigint, at timestamptz, action text, actor_id uuid, actor_email text, target_id uuid, target_email text, total_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  return query
    select e.id, e.at, e.action, e.actor_id, coalesce(a.email, '')::text, e.target_id, coalesce(t.email, '')::text, count(*) over ()
      from public.admin_audit e
      left join auth.users a on a.id = e.actor_id
      left join auth.users t on t.id = e.target_id
     order by e.at desc, e.id desc
     limit least(greatest(coalesce(p_limit, 50), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Same behaviour as before, plus an audit record for every change that actually happens.
create or replace function public.admin_set_role(p_user uuid, p_admin boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed integer;
begin
  lock table public.app_admins in share row exclusive mode;
  if not public.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'you cannot change your own admin access' using errcode = '22023';
  end if;
  if p_admin then
    if not exists (select 1 from auth.users u where u.id = p_user and u.email_confirmed_at is not null) then
      raise exception 'only a verified account can be an admin' using errcode = '22023';
    end if;
    insert into public.app_admins (user_id, granted_by) values (p_user, (select auth.uid()))
    on conflict (user_id) do nothing;
    get diagnostics changed = row_count;
    if changed > 0 then
      insert into public.admin_audit (actor_id, action, target_id) values ((select auth.uid()), 'admin.granted', p_user);
    end if;
  else
    delete from public.app_admins a where a.user_id = p_user;
    get diagnostics changed = row_count;
    if changed > 0 then
      insert into public.admin_audit (actor_id, action, target_id) values ((select auth.uid()), 'admin.revoked', p_user);
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Account deletion. The caller deletes their own files through the Storage API first
-- (storage rows must not be removed with SQL). This removes the account and, by cascade,
-- every row that belongs to it.
-- A recent password sign-in is required: the access token lists how and when the user
-- authenticated (amr claim). A session that was only refreshed is not enough.
-- ---------------------------------------------------------------------------
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  recent boolean;
begin
  if me is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  select exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) m
     where m ->> 'method' = 'password' and (m ->> 'timestamp')::bigint > extract(epoch from now())::bigint - 300
  ) into recent;
  if not recent then
    raise exception 'recent sign-in required' using errcode = '28000';
  end if;
  lock table public.app_admins in share row exclusive mode;
  if exists (select 1 from public.app_admins where user_id = me) and (select count(*) from public.app_admins) = 1 then
    raise exception 'the last admin cannot be deleted' using errcode = '22023';
  end if;
  if exists (select 1 from public.app_admins where user_id = me) then
    insert into public.admin_audit (actor_id, action, target_id) values (me, 'account.deleted', me);
  end if;
  delete from auth.users where id = me;
end;
$$;

revoke all on function public.admin_list_audit(integer, integer) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
revoke all on function public.admin_audit_immutable() from public, anon, authenticated;
revoke all on function public.profiles_before_write() from public, anon, authenticated;
grant execute on function public.admin_list_audit(integer, integer) to authenticated;
grant execute on function public.delete_my_account() to authenticated;

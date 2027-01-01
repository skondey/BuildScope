-- Admin accounts.
-- Run after 20250104000000_price_basis.sql.
--
-- Everyone who signs up is a normal user. An admin is a user who also has a row in app_admins.
-- Admins can see who has an account and choose other admins. They can NOT open other people's
-- projects, drawings or prices: the owner-only policies on those tables are unchanged.
-- The first admin is added by hand with supabase/admin/make-first-admin.sql.

create table public.app_admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  granted_by  uuid references auth.users (id) on delete set null,
  granted_at  timestamptz not null default now()
);
alter table public.app_admins enable row level security;
-- No policies and no grants: clients can only go through the functions below.
revoke all on public.app_admins from anon, authenticated, public;

-- Is the caller an admin? Used by the app to show the admin page, and by every function below.
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_admins a where a.user_id = (select auth.uid()));
$$;

create function public.admin_overview()
returns table (users bigint, verified bigint, admins bigint, projects bigint, estimates bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  return query select
    (select count(*) from auth.users),
    (select count(*) from auth.users u where u.email_confirmed_at is not null),
    (select count(*) from public.app_admins),
    (select count(*) from public.projects),
    (select count(*) from public.estimate_revisions);
end;
$$;

create function public.admin_list_users(p_search text default '', p_limit integer default 50, p_offset integer default 0)
returns table (
  account_id uuid, account_email text, account_name text, email_verified boolean, account_is_admin boolean,
  joined_at timestamptz, last_seen_at timestamptz, project_count bigint, total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  needle text := lower(btrim(coalesce(p_search, '')));
begin
  if not public.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  return query
    select u.id, coalesce(u.email, '')::text, left(coalesce(u.raw_user_meta_data ->> 'full_name', ''), 80),
           u.email_confirmed_at is not null, a.user_id is not null,
           u.created_at, u.last_sign_in_at,
           (select count(*) from public.projects p where p.owner_id = u.id),
           count(*) over ()
      from auth.users u
      left join public.app_admins a on a.user_id = u.id
     where needle = ''
        or position(needle in lower(coalesce(u.email, ''))) > 0
        or position(needle in lower(coalesce(u.raw_user_meta_data ->> 'full_name', ''))) > 0
     order by u.created_at desc, u.id
     limit least(greatest(coalesce(p_limit, 50), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create function public.admin_set_role(p_user uuid, p_admin boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- One change at a time, so two admins cannot remove each other and leave nobody in charge.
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
  else
    delete from public.app_admins a where a.user_id = p_user;
  end if;
end;
$$;

revoke all on function public.is_admin() from public, anon;
revoke all on function public.admin_overview() from public, anon;
revoke all on function public.admin_list_users(text, integer, integer) from public, anon;
revoke all on function public.admin_set_role(uuid, boolean) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_list_users(text, integer, integer) to authenticated;
grant execute on function public.admin_set_role(uuid, boolean) to authenticated;

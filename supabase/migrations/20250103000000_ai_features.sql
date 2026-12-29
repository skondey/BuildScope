-- Online price search and plan reading.
-- Run after 20250102000000_any_currency.sql.
--
-- price_cache: validated web prices shared by all signed-in users, so the app "learns" for next time.
--              Only the server function (service role) can write to it. Users can only read it.
-- usage_counters + consume_quota: per-user daily limits on paid lookups. Server-side only.

create table public.price_cache (
  id            uuid primary key default gen_random_uuid(),
  country       text not null check (country ~ '^[A-Z]{2}$'),
  currency      text not null check (currency ~ '^[A-Z]{3}$'),
  material_key  text not null check (material_key ~ '^[a-z0-9-]{1,60}$'),
  spec_hash     text not null check (char_length(spec_hash) between 16 and 128),
  unit          text not null check (unit in ('m','m2','m3','kg','t','l','each','bag','hr','allowance')),
  status        text not null check (status in ('found','not_found')),
  rate          numeric(18,2) check (rate is null or rate > 0),
  confidence    text check (confidence is null or confidence in ('medium','low')),
  sources       jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array' and pg_column_size(sources) <= 20000),
  retrieved_at  timestamptz not null default now(),
  unique (country, currency, material_key, spec_hash, unit),
  check ((status = 'found' and rate is not null) or (status = 'not_found' and rate is null))
);
create index price_cache_lookup_idx on public.price_cache (country, currency, material_key);

alter table public.price_cache enable row level security;
revoke all on public.price_cache from anon, authenticated, public;
grant select on public.price_cache to authenticated;
-- The server function runs as service_role: it may write the cache and use the counters.
grant all on public.price_cache to service_role;
create policy price_cache_read on public.price_cache for select to authenticated using (true);
-- No insert, update or delete policy and no grant: only the service role (which bypasses RLS) writes.

create table public.usage_counters (
  user_id  uuid not null references auth.users (id) on delete cascade,
  day      date not null default (now() at time zone 'utc')::date,
  kind     text not null check (kind in ('price_search','plan_read')),
  used     integer not null default 0 check (used >= 0),
  primary key (user_id, day, kind)
);
alter table public.usage_counters enable row level security;
revoke all on public.usage_counters from anon, authenticated, public;
-- No policies: clients can neither read nor change their counters.
grant all on public.usage_counters to service_role;

-- Atomically add to today's counter if it stays within the limit. Returns true when allowed.
create function public.consume_quota(p_user uuid, p_kind text, p_amount integer, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_used integer;
begin
  if p_amount < 0 or p_limit < 0 then
    raise exception 'invalid quota arguments';
  end if;
  insert into public.usage_counters as u (user_id, day, kind, used)
  values (p_user, (now() at time zone 'utc')::date, p_kind, p_amount)
  on conflict (user_id, day, kind)
  do update set used = u.used + p_amount
  returning u.used into new_used;
  if new_used > p_limit then
    -- Over the limit: undo this request's usage so a rejected call costs nothing.
    update public.usage_counters set used = used - p_amount
     where user_id = p_user and day = (now() at time zone 'utc')::date and kind = p_kind;
    return false;
  end if;
  return true;
end;
$$;
revoke all on function public.consume_quota(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_quota(uuid, text, integer, integer) to service_role;

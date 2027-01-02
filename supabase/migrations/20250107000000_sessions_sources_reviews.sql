-- Sessions, retailer sources, shared-price review and server-checked profile pictures.
-- Run after 20250106000000_account_profiles.sql.
--
-- * list_my_sessions / revoke_my_session: a person sees and ends their own sessions.
-- * retailer_sources: the directory shown on the landing page. Admins manage it. No source is a partner
--   or a price feed just because it is listed; connection_status says what is actually true.
-- * price_reviews: append-only admin decisions on shared price_cache rows. A decision applies to the exact
--   observation that was reviewed. When the server refreshes the price, the old decision no longer applies.
-- * profiles.avatar_path can now only be set by the process-avatar edge function (after it checked the image).

-- ---------------------------------------------------------------------------
-- More audit actions
-- ---------------------------------------------------------------------------
alter table public.admin_audit drop constraint admin_audit_action_check;
alter table public.admin_audit add constraint admin_audit_action_check check (action in (
  'admin.granted', 'admin.revoked', 'account.deleted',
  'source.created', 'source.updated', 'source.enabled', 'source.disabled',
  'price.approved', 'price.rejected'
));

-- ---------------------------------------------------------------------------
-- Sessions. auth.sessions is not readable by clients, so these two functions are the only way in,
-- and both are limited to the caller's own rows. Ending a session stops its refresh tokens at once;
-- an access token that was already issued can still work until it expires (up to an hour).
-- ---------------------------------------------------------------------------
create function public.list_my_sessions()
returns table (session_id uuid, started_at timestamptz, last_active_at timestamptz, user_agent text, is_current boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me  uuid := (select auth.uid());
  cur uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  if me is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  return query
    select s.id, s.created_at, coalesce(s.updated_at, s.created_at), left(coalesce(s.user_agent, ''), 300), coalesce(s.id = cur, false)
      from auth.sessions s
     where s.user_id = me
     order by coalesce(s.updated_at, s.created_at) desc
     limit 50;
end;
$$;

create function public.revoke_my_session(p_session uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me  uuid := (select auth.uid());
  cur uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  removed integer;
begin
  if me is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if p_session = cur then
    raise exception 'use sign out for this device' using errcode = '22023';
  end if;
  delete from auth.sessions where id = p_session and user_id = me;
  get diagnostics removed = row_count;
  if removed = 0 then
    raise exception 'session not found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Retailer sources
-- ---------------------------------------------------------------------------
create table public.retailer_sources (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(btrim(name)) between 1 and 120),
  monogram          text not null check (char_length(btrim(monogram)) between 1 and 4),
  country           text not null check (country ~ '^[A-Z]{2}$'),
  official_domain   text not null check (official_domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' and char_length(official_domain) <= 120),
  url               text not null check (char_length(url) <= 300 and url ~ '^https://[^\s]+$'),
  note              text not null default '' check (char_length(note) <= 300),
  service_regions   text not null default '' check (char_length(service_regions) <= 160),
  categories        text not null default '' check (char_length(categories) <= 160),
  access_method     text not null default 'public-pages' check (access_method in ('public-pages', 'authorized-feed', 'authorized-api', 'manual-only')),
  storage_rights    text not null default 'unknown' check (storage_rights in ('unknown', 'permitted', 'restricted')),
  freshness_days    integer not null default 60 check (freshness_days between 1 and 365),
  connection_status text not null default 'directory-only' check (connection_status in ('directory-only', 'pending', 'connected', 'blocked')),
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (country, official_domain),
  -- The link must point at the source's own domain, so a typo or a lookalike cannot sneak in.
  check (substring(url from '^https://([^/?#]+)') in (official_domain, 'www.' || official_domain))
);

alter table public.retailer_sources enable row level security;
revoke all on public.retailer_sources from anon, authenticated, public;
-- The public directory needs only these columns, and only for active sources.
grant select (id, name, monogram, country, url, note, connection_status) on public.retailer_sources to anon, authenticated;
create policy retailer_sources_public on public.retailer_sources for select to anon, authenticated using (active);

insert into public.retailer_sources (name, monogram, country, official_domain, url, note, service_regions, categories) values
  ('The Home Depot', 'HD', 'US', 'homedepot.com', 'https://www.homedepot.com/', 'Building materials for your selected US store. Price and availability depend on local pickup or delivery.', 'United States, by selected store', 'Lumber, roofing, drywall, plumbing, electrical'),
  ('Lowe’s', 'L', 'US', 'lowes.com', 'https://www.lowes.com/c/building-supplies', 'Lumber, roofing and building supplies. Match your material grade, size and serving store.', 'United States, by selected store', 'Lumber, roofing, building supplies'),
  ('B&Q', 'B&Q', 'GB', 'diy.com', 'https://www.diy.com/departments/building-supplies/DIY762928.cat', 'Timber, masonry and UK building supplies. Check pack quantity, seller, VAT and delivery.', 'United Kingdom', 'Timber, masonry, building supplies'),
  ('Leroy Merlin', 'LM', 'FR', 'leroymerlin.fr', 'https://www.leroymerlin.fr/produits/materiaux/', 'Materials for projects in France. Match the product specification, seller and delivery location.', 'France', 'Materials'),
  ('HORNBACH', 'H', 'DE', 'hornbach.de', 'https://www.hornbach.de/c/baustoffe/S594/', 'Building materials in Germany. Compare equivalent units and check VAT and delivery.', 'Germany', 'Building materials'),
  ('K. Ofori', 'KO', 'GH', 'koforiltd.com', 'https://koforiltd.com/', 'Ghana building-material supplier. A quote-only or unpriced product stays unpriced until evidence is available.', 'Ghana', 'Building materials');

create function public.admin_list_sources()
returns table (
  source_id uuid, name text, monogram text, country text, official_domain text, url text, note text, service_regions text, categories text,
  access_method text, storage_rights text, freshness_days integer, connection_status text, active boolean, updated_at timestamptz
)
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
    select s.id, s.name, s.monogram, s.country, s.official_domain, s.url, s.note, s.service_regions, s.categories,
           s.access_method, s.storage_rights, s.freshness_days, s.connection_status, s.active, s.updated_at
      from public.retailer_sources s
     order by s.country, s.name;
end;
$$;

-- Create (p_id null) or update one source. Invalid values are refused by the table's own checks (error 23514).
create function public.admin_save_source(
  p_id uuid, p_name text, p_monogram text, p_country text, p_domain text, p_url text, p_note text, p_regions text, p_categories text,
  p_access text, p_rights text, p_freshness integer, p_status text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved uuid;
begin
  if not public.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  if p_id is null then
    insert into public.retailer_sources (name, monogram, country, official_domain, url, note, service_regions, categories, access_method, storage_rights, freshness_days, connection_status)
    values (btrim(p_name), btrim(p_monogram), upper(btrim(p_country)), lower(btrim(p_domain)), btrim(p_url), btrim(coalesce(p_note, '')), btrim(coalesce(p_regions, '')), btrim(coalesce(p_categories, '')), p_access, p_rights, p_freshness, p_status)
    returning id into saved;
    insert into public.admin_audit (actor_id, action, target_id) values ((select auth.uid()), 'source.created', saved);
  else
    update public.retailer_sources set
      name = btrim(p_name), monogram = btrim(p_monogram), country = upper(btrim(p_country)), official_domain = lower(btrim(p_domain)), url = btrim(p_url),
      note = btrim(coalesce(p_note, '')), service_regions = btrim(coalesce(p_regions, '')), categories = btrim(coalesce(p_categories, '')),
      access_method = p_access, storage_rights = p_rights, freshness_days = p_freshness, connection_status = p_status, updated_at = now()
     where id = p_id
     returning id into saved;
    if saved is null then
      raise exception 'source not found' using errcode = 'P0002';
    end if;
    insert into public.admin_audit (actor_id, action, target_id) values ((select auth.uid()), 'source.updated', saved);
  end if;
  return saved;
end;
$$;

create function public.admin_set_source_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed integer;
begin
  if not public.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  update public.retailer_sources set active = p_active, updated_at = now() where id = p_id and active is distinct from p_active;
  get diagnostics changed = row_count;
  if changed > 0 then
    insert into public.admin_audit (actor_id, action, target_id) values ((select auth.uid()), case when p_active then 'source.enabled' else 'source.disabled' end, p_id);
  elsif not exists (select 1 from public.retailer_sources where id = p_id) then
    raise exception 'source not found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Shared price review
-- ---------------------------------------------------------------------------
create table public.price_reviews (
  id           uuid primary key default gen_random_uuid(),
  price_id     uuid not null references public.price_cache (id) on delete cascade,
  -- No foreign key: the decision stays on record even if the reviewer's account is deleted later.
  reviewer_id  uuid not null,
  decision     text not null check (decision in ('approved', 'rejected')),
  note         text not null default '' check (char_length(note) <= 500),
  -- The exact observation that was judged. A refreshed price has a new retrieved_at and needs a new decision.
  observed_at  timestamptz not null,
  rate_seen    numeric(18,2) not null,
  created_at   timestamptz not null default now(),
  check (decision = 'approved' or char_length(btrim(note)) >= 3)
);
create index price_reviews_price_idx on public.price_reviews (price_id, observed_at, created_at desc);
alter table public.price_reviews enable row level security;
revoke all on public.price_reviews from anon, authenticated, public;

create function public.price_reviews_no_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'price reviews cannot be changed' using errcode = '42501';
end;
$$;
create trigger price_reviews_no_update before update on public.price_reviews for each row execute function public.price_reviews_no_update();

-- The newest decision for one specific observation of a price, or null when nobody has reviewed it.
create function public.price_latest_decision(p_id uuid, p_observed timestamptz)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select r.decision from public.price_reviews r
   where r.price_id = p_id and r.observed_at = p_observed
   order by r.created_at desc, r.id desc
   limit 1;
$$;

-- A rejected price disappears for everyone, until the server finds it again with fresh evidence.
drop policy price_cache_read on public.price_cache;
create policy price_cache_read on public.price_cache
  for select to authenticated using (public.price_latest_decision(id, retrieved_at) is distinct from 'rejected');

create function public.admin_list_prices(p_filter text default 'pending', p_limit integer default 50, p_offset integer default 0)
returns table (
  price_id uuid, country_code text, currency_code text, material text, unit_code text, basis_kind text,
  rate_value numeric, rate_min numeric, rate_max numeric, confidence_level text, evidence jsonb, observed_at timestamptz,
  decision text, reviewer_email text, review_note text, reviewed_at timestamptz, total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  if p_filter not in ('pending', 'approved', 'rejected', 'all') then
    raise exception 'unknown filter' using errcode = '22023';
  end if;
  return query
    select c.id, c.country, c.currency, c.material_key, c.unit, c.basis, c.rate, c.rate_low, c.rate_high, c.confidence, c.sources, c.retrieved_at,
           v.decision, coalesce(u.email, '')::text, coalesce(v.note, ''), v.created_at, count(*) over ()
      from public.price_cache c
      left join lateral (
        select r.decision, r.note, r.created_at, r.reviewer_id from public.price_reviews r
         where r.price_id = c.id and r.observed_at = c.retrieved_at
         order by r.created_at desc, r.id desc limit 1
      ) v on true
      left join auth.users u on u.id = v.reviewer_id
     where c.status = 'found'
       and (p_filter = 'all' or (p_filter = 'pending' and v.decision is null) or v.decision = p_filter)
     order by c.retrieved_at desc, c.id
     limit least(greatest(coalesce(p_limit, 50), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create function public.admin_review_price(p_price uuid, p_decision text, p_note text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_price public.price_cache%rowtype;
  clean_note text := btrim(coalesce(p_note, ''));
begin
  if not public.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'unknown decision' using errcode = '22023';
  end if;
  -- Lock the row so the server cannot refresh it between reading and recording the decision.
  select * into row_price from public.price_cache where id = p_price for update;
  if not found or row_price.status <> 'found' then
    raise exception 'price not found' using errcode = 'P0002';
  end if;
  if p_decision = 'approved' and (row_price.basis <> 'web' or jsonb_array_length(row_price.sources) < 1) then
    raise exception 'approval needs a web source' using errcode = '22023';
  end if;
  if p_decision = 'rejected' and char_length(clean_note) < 3 then
    raise exception 'a reason is required' using errcode = '22023';
  end if;
  insert into public.price_reviews (price_id, reviewer_id, decision, note, observed_at, rate_seen)
  values (p_price, (select auth.uid()), p_decision, left(clean_note, 500), row_price.retrieved_at, row_price.rate);
  insert into public.admin_audit (actor_id, action, target_id)
  values ((select auth.uid()), case when p_decision = 'approved' then 'price.approved' else 'price.rejected' end, p_price);
end;
$$;

-- ---------------------------------------------------------------------------
-- Profile pictures: only the process-avatar function (service role) may set avatar_path, and only
-- after it checked the image. Clients can still save every other profile field.
-- Uploads go to <user>/incoming/ . The validated copy is stored by the server at <user>/<random>.<ext>,
-- where clients cannot write, so an image cannot be swapped after it was checked.
-- ---------------------------------------------------------------------------
revoke insert, update on public.profiles from authenticated;
grant insert (user_id, professional_role, company, phone, address_line, city, region, postal_code, country, default_currency, default_units, marketing_updates)
  on public.profiles to authenticated;
grant update (professional_role, company, phone, address_line, city, region, postal_code, country, default_currency, default_units, marketing_updates)
  on public.profiles to authenticated;
grant select, insert, update on public.profiles to service_role;

update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/webp'] where id = 'avatars';
drop policy avatars_insert on storage.objects;
create policy avatars_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] = 'incoming'
  );

revoke all on function public.list_my_sessions() from public, anon;
revoke all on function public.revoke_my_session(uuid) from public, anon;
revoke all on function public.admin_list_sources() from public, anon;
revoke all on function public.admin_save_source(uuid, text, text, text, text, text, text, text, text, text, text, integer, text) from public, anon;
revoke all on function public.admin_set_source_active(uuid, boolean) from public, anon;
revoke all on function public.admin_list_prices(text, integer, integer) from public, anon;
revoke all on function public.admin_review_price(uuid, text, text) from public, anon;
revoke all on function public.price_latest_decision(uuid, timestamptz) from public, anon;
revoke all on function public.price_reviews_no_update() from public, anon, authenticated;
grant execute on function public.list_my_sessions() to authenticated;
grant execute on function public.revoke_my_session(uuid) to authenticated;
grant execute on function public.admin_list_sources() to authenticated;
grant execute on function public.admin_save_source(uuid, text, text, text, text, text, text, text, text, text, text, integer, text) to authenticated;
grant execute on function public.admin_set_source_active(uuid, boolean) to authenticated;
grant execute on function public.admin_list_prices(text, integer, integer) to authenticated;
grant execute on function public.admin_review_price(uuid, text, text) to authenticated;
-- Used inside the price_cache policy, which runs as the querying user.
grant execute on function public.price_latest_decision(uuid, timestamptz) to authenticated;

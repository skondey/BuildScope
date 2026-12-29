-- Price cache: distinguish prices found on web pages from AI reference estimates, and keep ranges.
-- Run after 20250103000000_ai_features.sql.

alter table public.price_cache
  add column basis      text not null default 'web' check (basis in ('web', 'estimate')),
  add column rate_low   numeric(18,2) check (rate_low is null or rate_low > 0),
  add column rate_high  numeric(18,2) check (rate_high is null or rate_high > 0);

-- A range must be ordered; an estimate has a range and no web sources; only found prices can be estimates.
alter table public.price_cache
  add constraint price_cache_range_order check (rate_low is null or rate_high is null or rate_high >= rate_low),
  add constraint price_cache_estimate_shape check (
    basis = 'web'
    or (status = 'found' and rate_low is not null and rate_high is not null and jsonb_array_length(sources) = 0)
  );

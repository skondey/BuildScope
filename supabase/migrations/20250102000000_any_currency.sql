-- Allow every ISO 4217 currency, not just seven. Projects can now be built in any country.
-- Run this after 20250101000000_initial_schema.sql. It only relaxes a check; no data changes.

alter table public.projects
  drop constraint if exists projects_currency_check,
  add constraint projects_currency_format check (currency ~ '^[A-Z]{3}$');

alter table public.estimate_revisions
  drop constraint if exists estimate_revisions_currency_check,
  add constraint estimate_revisions_currency_format check (currency ~ '^[A-Z]{3}$');

-- ISO 3166-1 alpha-2 country codes are two letters. NOT VALID applies the rule to new and changed rows only, so any older row with a different value cannot block this migration.
alter table public.projects
  add constraint projects_country_format check (country = '' or country ~ '^[A-Z]{2}$') not valid;

-- BuildScope initial schema.
-- Every table is owner-scoped with Row Level Security. The browser only ever holds the public
-- (publishable/anon) key, so these policies ARE the authorization layer. Never expose the
-- service_role key to the browser.

-- ---------------------------------------------------------------------------
-- Projects: one row per estimate project. `draft` holds the working state.
-- `version` is bumped by a trigger and used for optimistic concurrency.
-- ---------------------------------------------------------------------------
create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  country     text not null default '' check (char_length(country) <= 8),
  currency    text not null default 'USD' check (currency in ('GHS','USD','EUR','GBP','NGN','KES','ZAR')),
  status      text not null default 'draft' check (status in ('draft','needs-review','ready')),
  draft       jsonb not null default '{}'::jsonb
              check (jsonb_typeof(draft) = 'object' and pg_column_size(draft) <= 2000000),
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index projects_owner_updated_idx on public.projects (owner_id, updated_at desc);

create function public.projects_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Ownership and identity can never be changed by a client.
  new.id         := old.id;
  new.owner_id   := old.owner_id;
  new.created_at := old.created_at;
  -- The server, not the client, decides the next version and timestamp.
  new.version    := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;
create trigger projects_before_update
  before update on public.projects
  for each row execute function public.projects_before_update();

-- ---------------------------------------------------------------------------
-- Estimate revisions: immutable snapshots. Insert and select only.
-- ---------------------------------------------------------------------------
create table public.estimate_revisions (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects (id) on delete cascade,
  owner_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  revision_number  integer not null,
  currency         text not null check (currency in ('GHS','USD','EUR','GBP','NGN','KES','ZAR')),
  total            numeric(18,2) not null check (total >= 0),
  snapshot         jsonb not null
                   check (jsonb_typeof(snapshot) = 'object' and pg_column_size(snapshot) <= 4000000),
  created_at       timestamptz not null default now(),
  unique (project_id, revision_number)
);
create index estimate_revisions_project_idx on public.estimate_revisions (project_id, revision_number desc);
create index estimate_revisions_owner_idx on public.estimate_revisions (owner_id);

create function public.estimate_revisions_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  project_owner uuid;
  next_number   integer;
begin
  -- Lock the parent so concurrent saves get distinct, gap-free numbers.
  -- RLS applies here: a caller who does not own the project sees no row.
  select p.owner_id into project_owner
    from public.projects p
   where p.id = new.project_id
     for update;
  if project_owner is null then
    raise exception 'project not found' using errcode = '42501';
  end if;
  select coalesce(max(r.revision_number), 0) + 1 into next_number
    from public.estimate_revisions r
   where r.project_id = new.project_id;
  new.owner_id        := project_owner;
  new.revision_number := next_number;
  new.created_at      := now();
  -- Stamp the server-assigned number into the frozen snapshot so exports always match the row.
  new.snapshot        := jsonb_set(new.snapshot, '{revisionNumber}', to_jsonb(next_number));
  return new;
end;
$$;
create trigger estimate_revisions_before_insert
  before insert on public.estimate_revisions
  for each row execute function public.estimate_revisions_before_insert();

create function public.estimate_revisions_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'saved estimate revisions are immutable' using errcode = '42501';
end;
$$;
create trigger estimate_revisions_immutable
  before update on public.estimate_revisions
  for each row execute function public.estimate_revisions_immutable();

-- ---------------------------------------------------------------------------
-- User-imported price records. These are user supplied, not independently verified.
-- ---------------------------------------------------------------------------
create table public.price_records (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  record_key  text not null check (char_length(record_key) between 1 and 120),
  record      jsonb not null check (jsonb_typeof(record) = 'object' and pg_column_size(record) <= 20000),
  created_at  timestamptz not null default now(),
  unique (owner_id, record_key)
);

-- ---------------------------------------------------------------------------
-- Drawing metadata. The files live in the private `drawings` storage bucket.
-- ---------------------------------------------------------------------------
create table public.project_documents (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 255),
  size_bytes    bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  mime_type     text not null check (mime_type in ('application/pdf','image/png','image/jpeg')),
  storage_path  text not null unique,
  status        text not null default 'uploaded' check (status in ('uploaded','processing','ready','failed')),
  created_at    timestamptz not null default now(),
  -- The object key must be <owner>/<project>/<file> so storage policies can prove ownership.
  check (storage_path like owner_id::text || '/' || project_id::text || '/%')
);
create index project_documents_project_idx on public.project_documents (project_id);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.projects           enable row level security;
alter table public.estimate_revisions enable row level security;
alter table public.price_records      enable row level security;
alter table public.project_documents  enable row level security;

-- Signed-out visitors get nothing. Signed-in users get only what the policies allow.
revoke all on public.projects, public.estimate_revisions, public.price_records, public.project_documents from anon, public;
revoke all on public.projects, public.estimate_revisions, public.price_records, public.project_documents from authenticated;
grant select, insert, update, delete on public.projects          to authenticated;
grant select, insert                 on public.estimate_revisions to authenticated;
grant select, insert, update, delete on public.price_records      to authenticated;
grant select, insert, delete         on public.project_documents  to authenticated;

create policy projects_select on public.projects
  for select to authenticated using (owner_id = (select auth.uid()));
create policy projects_insert on public.projects
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy projects_update on public.projects
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy projects_delete on public.projects
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy revisions_select on public.estimate_revisions
  for select to authenticated using (owner_id = (select auth.uid()));
create policy revisions_insert on public.estimate_revisions
  for insert to authenticated with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid()))
  );

create policy prices_select on public.price_records
  for select to authenticated using (owner_id = (select auth.uid()));
create policy prices_insert on public.price_records
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy prices_update on public.price_records
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy prices_delete on public.price_records
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy documents_select on public.project_documents
  for select to authenticated using (owner_id = (select auth.uid()));
create policy documents_insert on public.project_documents
  for insert to authenticated with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid()))
  );
create policy documents_delete on public.project_documents
  for delete to authenticated using (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Private storage bucket for drawings: 25 MB cap and a MIME allow-list enforced by the server.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('drawings', 'drawings', false, 26214400, array['application/pdf','image/png','image/jpeg'])
on conflict (id) do update
  set public = false,
      file_size_limit = 26214400,
      allowed_mime_types = array['application/pdf','image/png','image/jpeg'];

-- Note: inside the subquery, 'name' must be qualified (storage.objects.name) or it resolves to projects.name.
-- Object keys are <user id>/<project id>/<file>. Access requires both the user folder and a
-- project the caller owns. There is deliberately no UPDATE policy: uploads are write-once.
create policy drawings_select on storage.objects
  for select to authenticated using (
    bucket_id = 'drawings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.projects p
                 where p.id::text = (storage.foldername(storage.objects.name))[2] and p.owner_id = (select auth.uid()))
  );
create policy drawings_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'drawings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.projects p
                 where p.id::text = (storage.foldername(storage.objects.name))[2] and p.owner_id = (select auth.uid()))
  );
create policy drawings_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'drawings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );


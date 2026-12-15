-- Daily copies of live-API report payloads (Shopify, Shopee AMS, TikTok) so they are kept in the DB backup.
create table if not exists public.api_snapshots (
  source        text        not null,
  snapshot_date date        not null,
  params        jsonb       not null default '{}'::jsonb,
  payload       jsonb       not null,
  fetched_at    timestamptz not null default now(),
  primary key (source, snapshot_date)
);

create index if not exists api_snapshots_date_idx on public.api_snapshots (snapshot_date);

revoke all on public.api_snapshots from public, anon, authenticated;
grant select, insert, update, delete on public.api_snapshots to service_role;

-- "Buat analisis" website (Claude): stored results with token usage, on the VPS Postgres.
-- All numbers are computed in lib/ai/websiteAnalysisData.js.

create table if not exists public.ai_analyses (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid,
  cur_start     date not null,
  cur_end       date not null,
  prev_start    date not null,
  prev_end      date not null,
  model         text,
  input_tokens  int,
  output_tokens int,
  result        text not null,
  created_at    timestamptz not null default now()
);

create index if not exists ai_analyses_period_idx
  on public.ai_analyses (cur_start, cur_end, prev_start, prev_end, created_at desc);
create index if not exists ai_analyses_user_day_idx
  on public.ai_analyses (user_id, created_at desc);

-- Admin check happens in /api/analysis; the table is reachable only with the service role.
alter table public.ai_analyses enable row level security;
revoke all on public.ai_analyses from public, anon, authenticated;
grant select, insert, update, delete on public.ai_analyses to service_role;

-- "Buat analisis" website (Claude): sales summary per period + stored results with token usage.
-- Sessions, add to cart, checkout, channels and products come from the Shopify API in code;
-- only the Shopify sales rows of penjualan_harian live in the database.

create or replace function public.get_analysis_summary(
  cur_start date, cur_end date, prev_start date, prev_end date)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
with periods as (
  select 'current' as period, cur_start as s, cur_end as e
  union all select 'previous', prev_start, prev_end
),
agg as (
  select p.period, (p.e - p.s + 1) as days,
    coalesce(sum(h.omzet), 0) as revenue,
    coalesce(sum(h.pesanan_masuk), 0) as purchase,
    coalesce(sum(h.jumlah_produk_terjual), 0) as product_sold,
    coalesce(sum(h.pesanan_batal), 0) as order_cancel,
    coalesce(sum(h.jumlah_gagal_pickup), 0) as order_expired,
    coalesce(sum(h.basket_size), 0) as order_other
  from periods p
  left join penjualan_harian h
    on h.tanggal between p.s and p.e
   and (h.channel = 'Shopify' or h.source = 'shopify_api')
  group by p.period, p.s, p.e
)
select jsonb_object_agg(period, jsonb_build_object(
  'days', days,
  'revenue', revenue,
  'purchase', purchase,
  'product_sold', product_sold,
  'order_cancel', order_cancel,
  'order_expired', order_expired,
  'all_orders', purchase + order_cancel + order_expired + order_other,
  'aov', round(revenue / nullif(purchase, 0), 0),
  'revenue_per_day', round(revenue / days, 0),
  'purchase_per_day', round(purchase::numeric / days, 1)
)) from agg;
$$;

revoke all on function public.get_analysis_summary(date, date, date, date) from public, anon, authenticated;
grant execute on function public.get_analysis_summary(date, date, date, date) to service_role;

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

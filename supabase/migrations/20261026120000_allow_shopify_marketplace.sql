ALTER TABLE public.marketplace_connections
  DROP CONSTRAINT IF EXISTS marketplace_connections_marketplace_check;

ALTER TABLE public.marketplace_connections
  ADD CONSTRAINT marketplace_connections_marketplace_check
  CHECK (marketplace IN ('shopee', 'tiktok', 'meta', 'tokopedia', 'lazada', 'shopify'));

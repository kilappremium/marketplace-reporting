-- =============================================================================
-- Migration: Mengantar tracking / order-input
-- =============================================================================
-- New table only. Does NOT alter existing production tables
-- (penjualan, penjualan_harian, affiliate*, livestream, ads_*).
-- Automatic order input writes compatible rows into penjualan at the
-- application layer (same columns the Input Data form already uses).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.mengantar_orders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id            TEXT NOT NULL,
  tracking_id         TEXT,
  courier             TEXT,
  status              TEXT,
  receiver_name       TEXT,
  receiver_phone      TEXT,
  receiver_city       TEXT,
  receiver_region     TEXT,
  goods_desc          TEXT,
  goods_amount        NUMERIC,
  cod_amount          NUMERIC,
  shipping_fee        NUMERIC,
  created_at_source   TIMESTAMPTZ,
  last_status_change  TIMESTAMPTZ,
  history             JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw                 JSONB,
  penjualan_id        UUID,
  source              TEXT NOT NULL DEFAULT 'mengantar',
  imported_at         TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT mengantar_orders_order_id_not_blank
    CHECK (length(trim(order_id)) > 0)
);

COMMENT ON TABLE public.mengantar_orders IS
  'Orders pulled from Mengantar (app.mengantar.com/tracking/search via Public API). Integration layer only.';

CREATE UNIQUE INDEX IF NOT EXISTS mengantar_orders_order_id_uidx
  ON public.mengantar_orders (order_id);

CREATE INDEX IF NOT EXISTS mengantar_orders_tracking_id_idx
  ON public.mengantar_orders (tracking_id)
  WHERE tracking_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS mengantar_orders_status_idx
  ON public.mengantar_orders (status);

CREATE INDEX IF NOT EXISTS mengantar_orders_imported_at_idx
  ON public.mengantar_orders (imported_at DESC);

DROP TRIGGER IF EXISTS trg_mengantar_orders_updated_at ON public.mengantar_orders;
CREATE TRIGGER trg_mengantar_orders_updated_at
  BEFORE UPDATE ON public.mengantar_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

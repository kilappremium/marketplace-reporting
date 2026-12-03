-- =============================================================================
-- Migration: Tracker Affiliate Shopee (TRACKER KILAP SHOPEE - SUSI)
-- =============================================================================
-- Stores every sheet from the Excel tracker. Does NOT modify penjualan,
-- penjualan_harian, affiliate_monthly, livestream, or marketplace_connections.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.affiliate_susi_tracker (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sheet              TEXT NOT NULL,
  periode            TEXT NOT NULL DEFAULT '',
  sort_no            INTEGER NOT NULL DEFAULT 0,
  username           TEXT NOT NULL DEFAULT '',
  status             TEXT NOT NULL DEFAULT '',
  excel_key          TEXT,
  fields             JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by_email   TEXT,
  updated_by_email   TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT affiliate_susi_tracker_sheet_check
    CHECK (sheet IN (
      'format',
      'facebook',
      'graphene',
      'clipper',
      'mcn',
      'recovery',
      'link',
      'dealing',
      'reach_out',
      'paid_con',
      'benchmark',
      'paid',
      'paid_top',
      'blacklist'
    ))
);

CREATE UNIQUE INDEX IF NOT EXISTS affiliate_susi_tracker_excel_key_uidx
  ON public.affiliate_susi_tracker (excel_key)
  WHERE excel_key IS NOT NULL AND excel_key <> '';

CREATE INDEX IF NOT EXISTS affiliate_susi_tracker_sheet_idx
  ON public.affiliate_susi_tracker (sheet, periode, sort_no);

CREATE INDEX IF NOT EXISTS affiliate_susi_tracker_status_idx
  ON public.affiliate_susi_tracker (sheet, status);

CREATE INDEX IF NOT EXISTS affiliate_susi_tracker_username_idx
  ON public.affiliate_susi_tracker (username);

CREATE INDEX IF NOT EXISTS affiliate_susi_tracker_updated_idx
  ON public.affiliate_susi_tracker (updated_at DESC);

COMMENT ON TABLE public.affiliate_susi_tracker IS
  'Shopee affiliate ops tracker imported from TRACKER KILAP SHOPEE - SUSI.xlsx';

DROP TRIGGER IF EXISTS trg_affiliate_susi_tracker_updated_at ON public.affiliate_susi_tracker;
CREATE TRIGGER trg_affiliate_susi_tracker_updated_at
  BEFORE UPDATE ON public.affiliate_susi_tracker
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.affiliate_susi_tracker ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_susi_tracker FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.affiliate_susi_tracker FROM PUBLIC;
REVOKE ALL ON TABLE public.affiliate_susi_tracker FROM anon;
REVOKE ALL ON TABLE public.affiliate_susi_tracker FROM authenticated;

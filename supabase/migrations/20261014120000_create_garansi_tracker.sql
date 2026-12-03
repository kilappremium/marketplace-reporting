-- =============================================================================
-- Migration: Tracker Garansi
-- =============================================================================
-- Creates the warranty tracker table and private storage bucket.
-- Does NOT modify penjualan, penjualan_harian, shopee_orders,
-- marketplace_connections, or other marketplace integration tables.
--
-- NOT applied automatically. Run manually after review.
-- Compatible with: PostgreSQL 14+, Supabase
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.garansi_tracker (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tanggal_proses     DATE NOT NULL,
  admin_proses       TEXT NOT NULL,
  platform           TEXT NOT NULL,
  kategori_garansi   TEXT NOT NULL,
  username           TEXT NOT NULL,
  nama_penerima      TEXT NOT NULL,
  resi_garansi       TEXT NOT NULL DEFAULT '',
  resi_updated_at    TIMESTAMPTZ,
  bukti_gambar_path  TEXT NOT NULL,
  catatan            TEXT NOT NULL DEFAULT '',
  created_by         UUID,
  created_by_email   TEXT,
  updated_by         UUID,
  updated_by_email   TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT garansi_tracker_admin_proses_check
    CHECK (admin_proses IN ('Gurit', 'Alayya', 'Manda', 'Eka', 'Mifta', 'Zahwa', 'Indy')),

  CONSTRAINT garansi_tracker_platform_check
    CHECK (platform IN ('Shopee', 'TikTok', 'Whatsapp', 'Media Sosial')),

  CONSTRAINT garansi_tracker_kategori_check
    CHECK (kategori_garansi IN (
      'Produk Rusak/Pecah',
      'Produk Salah Kirim',
      'Produk tidak lengkap (termasuk applicator dan sprayer)',
      'Sprayer rusak',
      'Out of stock'
    )),

  CONSTRAINT garansi_tracker_username_not_blank
    CHECK (length(trim(username)) > 0),

  CONSTRAINT garansi_tracker_nama_penerima_not_blank
    CHECK (length(trim(nama_penerima)) > 0),

  CONSTRAINT garansi_tracker_bukti_not_blank
    CHECK (length(trim(bukti_gambar_path)) > 0)
);

COMMENT ON TABLE public.garansi_tracker IS
  'Warranty process records replacing the Google Spreadsheet tracker.';

COMMENT ON COLUMN public.garansi_tracker.admin_proses IS
  'Operational admin name from the form dropdown; not an auth role.';

COMMENT ON COLUMN public.garansi_tracker.resi_updated_at IS
  'When resi was first filled. H+ status is days from created_at (admin input) to this timestamp.';

COMMENT ON COLUMN public.garansi_tracker.bukti_gambar_path IS
  'Object path inside the private garansi-bukti storage bucket. Screenshot of the Telegram warranty process.';

COMMENT ON COLUMN public.garansi_tracker.catatan IS
  'Optional notes for the Telegram screenshot / warranty process proof.';

COMMENT ON COLUMN public.garansi_tracker.created_by IS
  'Supabase auth user id of the dashboard user who created the row.';

CREATE INDEX IF NOT EXISTS garansi_tracker_tanggal_proses_idx
  ON public.garansi_tracker (tanggal_proses DESC);

CREATE INDEX IF NOT EXISTS garansi_tracker_created_at_idx
  ON public.garansi_tracker (created_at DESC);

CREATE INDEX IF NOT EXISTS garansi_tracker_admin_proses_idx
  ON public.garansi_tracker (admin_proses);

CREATE INDEX IF NOT EXISTS garansi_tracker_platform_idx
  ON public.garansi_tracker (platform);

CREATE INDEX IF NOT EXISTS garansi_tracker_kategori_idx
  ON public.garansi_tracker (kategori_garansi);

CREATE INDEX IF NOT EXISTS garansi_tracker_resi_idx
  ON public.garansi_tracker (resi_garansi);

CREATE INDEX IF NOT EXISTS garansi_tracker_bukti_path_idx
  ON public.garansi_tracker (bukti_gambar_path);

DROP TRIGGER IF EXISTS trg_garansi_tracker_updated_at ON public.garansi_tracker;
CREATE TRIGGER trg_garansi_tracker_updated_at
  BEFORE UPDATE ON public.garansi_tracker
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Direct client access is denied. All reads/writes go through authenticated
-- API routes that use the service role after verifying the session.
ALTER TABLE public.garansi_tracker ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.garansi_tracker FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.garansi_tracker FROM PUBLIC;
REVOKE ALL ON TABLE public.garansi_tracker FROM anon;
REVOKE ALL ON TABLE public.garansi_tracker FROM authenticated;

-- Private screenshot bucket. Images are served via signed/streamed API.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'garansi-bukti',
  'garansi-bukti',
  false,
  10485760,
  ARRAY['image/png', 'image/jpeg', 'application/json']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "garansi_bukti_no_anon" ON storage.objects;
DROP POLICY IF EXISTS "garansi_bukti_no_authenticated" ON storage.objects;

-- No SELECT/INSERT/UPDATE/DELETE policies for anon or authenticated.
-- Service role (used by /api/garansi) bypasses RLS.

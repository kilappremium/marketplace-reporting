-- v0.4: performa media sosial, KPI toko dari API, rekonsiliasi seed.

ALTER TABLE aff_product ADD COLUMN IF NOT EXISTS catatan_review text;
ALTER TABLE aff_video ADD COLUMN IF NOT EXISTS tanggal_post date;
UPDATE aff_video SET tanggal_post = tanggal_upload WHERE tanggal_post IS NULL AND tanggal_upload IS NOT NULL;

ALTER TABLE aff_video_perf ALTER COLUMN view TYPE bigint;
ALTER TABLE aff_video_perf ADD COLUMN IF NOT EXISTS terjual integer;
UPDATE aff_video_perf SET terjual = produk_terjual WHERE terjual IS NULL AND produk_terjual IS NOT NULL;

ALTER TABLE aff_paid_weekly ADD COLUMN IF NOT EXISTS jenis text;

CREATE TABLE IF NOT EXISTS aff_api_daily (
  id               bigserial PRIMARY KEY,
  tanggal          date NOT NULL,
  gmv              numeric(16,2) NOT NULL DEFAULT 0,
  pesanan          integer NOT NULL DEFAULT 0,
  komisi           numeric(16,2) NOT NULL DEFAULT 0,
  klik             integer NOT NULL DEFAULT 0,
  affiliate_aktif  integer,
  created_by       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz,
  source           text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_api_daily_tanggal_uidx
  ON aff_api_daily (tanggal) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS aff_social_perf (
  id            bigserial PRIMARY KEY,
  periode_type  text NOT NULL DEFAULT 'day' CHECK (periode_type IN ('day','month')),
  periode_start date NOT NULL,
  platform      text NOT NULL,
  creator_id    bigint REFERENCES aff_creator(id),
  video_id      bigint REFERENCES aff_video(id),
  view          bigint,
  gmv           numeric(16,2) DEFAULT 0,
  terjual       integer DEFAULT 0,
  catatan       text,
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  source        text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_social_perf_uidx
  ON aff_social_perf (video_id, periode_type, periode_start) WHERE deleted_at IS NULL AND video_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS aff_social_perf_periode_idx
  ON aff_social_perf (periode_type, periode_start) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS aff_social_perf_product (
  perf_id    bigint NOT NULL REFERENCES aff_social_perf(id) ON DELETE CASCADE,
  product_id bigint NOT NULL REFERENCES aff_product(id),
  PRIMARY KEY (perf_id, product_id)
);

CREATE TABLE IF NOT EXISTS aff_paid_monthly_sheet_total (
  id         bigserial PRIMARY KEY,
  creator_id bigint REFERENCES aff_creator(id),
  bulan      date NOT NULL,
  gmv        numeric(16,2),
  komisi     numeric(16,2),
  item_sold  integer,
  video      integer,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  source     text
);

CREATE TABLE IF NOT EXISTS aff_migration_issue (
  id          bigserial PRIMARY KEY,
  source      text,
  issue       text,
  value       text,
  resolved    boolean NOT NULL DEFAULT false,
  resolved_by text,
  resolved_at timestamptz,
  created_by  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);

DROP VIEW IF EXISTS v_aff_monthly;
DROP VIEW IF EXISTS v_aff_weekly;
DROP VIEW IF EXISTS v_aff_daily;

CREATE OR REPLACE VIEW v_aff_daily AS
SELECT
  tanggal,
  gmv,
  pesanan,
  0::integer AS produk_terjual,
  klik,
  komisi,
  NULL::integer AS pembeli_baru,
  NULL::integer AS total_pembeli,
  affiliate_aktif,
  CASE WHEN pesanan > 0 THEN gmv / pesanan END AS aov,
  CASE WHEN klik > 0 THEN pesanan::numeric / klik END AS cvr,
  CASE WHEN komisi > 0 THEN gmv / komisi END AS roi,
  CASE WHEN gmv > 0 THEN komisi / gmv END AS komisi_pct
FROM aff_api_daily
WHERE deleted_at IS NULL;

CREATE OR REPLACE VIEW v_aff_weekly AS
SELECT
  date_trunc('week', tanggal)::date AS periode,
  SUM(gmv)::numeric AS gmv,
  SUM(pesanan)::bigint AS pesanan,
  SUM(klik)::bigint AS klik,
  SUM(komisi)::numeric AS komisi,
  CASE WHEN SUM(pesanan) > 0 THEN SUM(gmv) / SUM(pesanan) END AS aov,
  CASE WHEN SUM(klik) > 0 THEN SUM(pesanan)::numeric / SUM(klik) END AS cvr,
  CASE WHEN SUM(komisi) > 0 THEN SUM(gmv) / SUM(komisi) END AS roi
FROM aff_api_daily
WHERE deleted_at IS NULL
GROUP BY 1;

CREATE OR REPLACE VIEW v_aff_monthly AS
SELECT
  date_trunc('month', tanggal)::date AS periode,
  SUM(gmv)::numeric AS gmv,
  SUM(pesanan)::bigint AS pesanan,
  SUM(klik)::bigint AS klik,
  SUM(komisi)::numeric AS komisi,
  CASE WHEN SUM(pesanan) > 0 THEN SUM(gmv) / SUM(pesanan) END AS aov,
  CASE WHEN SUM(klik) > 0 THEN SUM(pesanan)::numeric / SUM(klik) END AS cvr,
  CASE WHEN SUM(komisi) > 0 THEN SUM(gmv) / SUM(komisi) END AS roi
FROM aff_api_daily
WHERE deleted_at IS NULL
GROUP BY 1;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['aff_api_daily','aff_social_perf','aff_paid_monthly_sheet_total','aff_migration_issue']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON %I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION aff_set_updated_at()', t, t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  aff_api_daily, aff_social_perf, aff_social_perf_product,
  aff_paid_monthly_sheet_total, aff_migration_issue
  TO app_affiliate;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO app_affiliate;
GRANT SELECT ON v_aff_daily, v_aff_weekly, v_aff_monthly TO app_affiliate;

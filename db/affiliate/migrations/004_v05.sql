-- v0.5.1: koreksi seed, reach_out boleh duplikat sheet, cache AMS lengkap.

ALTER TABLE aff_paid_weekly ADD COLUMN IF NOT EXISTS koreksi text;
ALTER TABLE aff_reach_out ADD COLUMN IF NOT EXISTS koreksi text;

DROP INDEX IF EXISTS aff_reach_out_uidx;

ALTER TABLE aff_api_daily ADD COLUMN IF NOT EXISTS items integer NOT NULL DEFAULT 0;
ALTER TABLE aff_api_daily ADD COLUMN IF NOT EXISTS buyers integer;
ALTER TABLE aff_api_daily ADD COLUMN IF NOT EXISTS new_buyers integer;
ALTER TABLE aff_api_daily ADD COLUMN IF NOT EXISTS sumber text;
UPDATE aff_api_daily SET sumber = COALESCE(NULLIF(sumber, ''), source, 'api') WHERE sumber IS NULL;
ALTER TABLE aff_api_daily ALTER COLUMN sumber SET DEFAULT 'api';

DROP VIEW IF EXISTS v_aff_monthly;
DROP VIEW IF EXISTS v_aff_weekly;
DROP VIEW IF EXISTS v_aff_daily;

CREATE OR REPLACE VIEW v_aff_daily AS
SELECT
  tanggal,
  gmv,
  pesanan,
  items AS produk_terjual,
  klik,
  komisi,
  new_buyers AS pembeli_baru,
  buyers AS total_pembeli,
  affiliate_aktif,
  sumber,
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
  SUM(items)::bigint AS produk_terjual,
  SUM(klik)::bigint AS klik,
  SUM(komisi)::numeric AS komisi,
  SUM(buyers)::bigint AS total_pembeli,
  SUM(new_buyers)::bigint AS pembeli_baru,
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
  SUM(items)::bigint AS produk_terjual,
  SUM(klik)::bigint AS klik,
  SUM(komisi)::numeric AS komisi,
  SUM(buyers)::bigint AS total_pembeli,
  SUM(new_buyers)::bigint AS pembeli_baru,
  CASE WHEN SUM(pesanan) > 0 THEN SUM(gmv) / SUM(pesanan) END AS aov,
  CASE WHEN SUM(klik) > 0 THEN SUM(pesanan)::numeric / SUM(klik) END AS cvr,
  CASE WHEN SUM(komisi) > 0 THEN SUM(gmv) / SUM(komisi) END AS roi
FROM aff_api_daily
WHERE deleted_at IS NULL
GROUP BY 1;

GRANT SELECT ON v_aff_daily, v_aff_weekly, v_aff_monthly TO app_affiliate;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_affiliate;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO app_affiliate;

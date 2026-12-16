-- v0.3: alias, kolom terenkripsi bytea, view agregasi, benchmark setting, index.

CREATE TABLE IF NOT EXISTS aff_creator_alias (
  id         bigserial PRIMARY KEY,
  creator_id bigint NOT NULL REFERENCES aff_creator(id),
  alias      text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  source     text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_creator_alias_uidx
  ON aff_creator_alias (alias) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS aff_creator_alias_creator_idx ON aff_creator_alias (creator_id);

CREATE TABLE IF NOT EXISTS aff_product_alias (
  id         bigserial PRIMARY KEY,
  product_id bigint NOT NULL REFERENCES aff_product(id),
  alias      text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  source     text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_product_alias_uidx
  ON aff_product_alias (alias) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS aff_product_alias_product_idx ON aff_product_alias (product_id);

ALTER TABLE aff_creator ADD COLUMN IF NOT EXISTS kontak_enc bytea;
ALTER TABLE aff_creator ADD COLUMN IF NOT EXISTS kontak_last4 text;
ALTER TABLE aff_creator ADD COLUMN IF NOT EXISTS alamat_enc bytea;

CREATE TABLE IF NOT EXISTS aff_video_product (
  video_id   bigint NOT NULL REFERENCES aff_video(id),
  product_id bigint NOT NULL REFERENCES aff_product(id),
  PRIMARY KEY (video_id, product_id)
);

ALTER TABLE aff_deal ADD COLUMN IF NOT EXISTS tanggal date;
ALTER TABLE aff_deal ADD COLUMN IF NOT EXISTS penerima_enc bytea;
ALTER TABLE aff_deal ADD COLUMN IF NOT EXISTS sample_text text;
ALTER TABLE aff_deal ADD COLUMN IF NOT EXISTS sow_qty integer;
ALTER TABLE aff_deal ADD COLUMN IF NOT EXISTS sow_format text;
ALTER TABLE aff_deal ADD COLUMN IF NOT EXISTS done_post boolean;

CREATE TABLE IF NOT EXISTS aff_deal_product (
  deal_id    bigint NOT NULL REFERENCES aff_deal(id),
  product_id bigint NOT NULL REFERENCES aff_product(id),
  PRIMARY KEY (deal_id, product_id)
);

ALTER TABLE aff_sample_order ADD COLUMN IF NOT EXISTS sku_text text;
ALTER TABLE aff_sample_order ADD COLUMN IF NOT EXISTS hpp numeric(14,2);
ALTER TABLE aff_sample_order ADD COLUMN IF NOT EXISTS ongkir numeric(14,2);

ALTER TABLE aff_post ADD COLUMN IF NOT EXISTS platform text;
ALTER TABLE aff_post ADD COLUMN IF NOT EXISTS product_id bigint REFERENCES aff_product(id);
ALTER TABLE aff_post ADD COLUMN IF NOT EXISTS sample_text text;

ALTER TABLE aff_seeding ADD COLUMN IF NOT EXISTS sample_text text;
ALTER TABLE aff_seeding ADD COLUMN IF NOT EXISTS penerima_enc bytea;

CREATE TABLE IF NOT EXISTS aff_rate_offer (
  id         bigserial PRIMARY KEY,
  creator_id bigint NOT NULL REFERENCES aff_creator(id),
  bulan      date,
  rate       numeric(14,2),
  notes      text,
  take_it    boolean NOT NULL DEFAULT false,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  source     text
);

ALTER TABLE aff_paid_deal ADD COLUMN IF NOT EXISTS ratecard numeric(14,2);
ALTER TABLE aff_paid_deal ADD COLUMN IF NOT EXISTS payment_enc bytea;
ALTER TABLE aff_paid_deal ADD COLUMN IF NOT EXISTS shipping_enc bytea;

ALTER TABLE aff_paid_evaluation ADD COLUMN IF NOT EXISTS benchmark_level_override smallint;
ALTER TABLE aff_paid_evaluation ADD COLUMN IF NOT EXISTS notes_manual text;
ALTER TABLE aff_paid_evaluation ADD COLUMN IF NOT EXISTS sheet_snapshot jsonb;

ALTER TABLE aff_spending ADD COLUMN IF NOT EXISTS rek_tujuan_enc bytea;
ALTER TABLE aff_spending ADD COLUMN IF NOT EXISTS partner_id bigint REFERENCES aff_partner(id);

ALTER TABLE aff_partner ADD COLUMN IF NOT EXISTS kontak_enc bytea;
ALTER TABLE aff_partner ADD COLUMN IF NOT EXISTS pic_enc bytea;
ALTER TABLE aff_partner ADD COLUMN IF NOT EXISTS sku_text text;

CREATE TABLE IF NOT EXISTS aff_benchmark_setting (
  key        text PRIMARY KEY,
  value      numeric NOT NULL,
  keterangan text
);

INSERT INTO aff_benchmark_setting (key, value, keterangan) VALUES
  ('pass_gmv_min', 4000000, 'Total GMV 2 bulan >= PASS'),
  ('pass_productive_min', 0.60, 'Productive rate minimum (BENCHMARK 60%)'),
  ('pass_stability_min', 0.60, 'Stability min/max minimum (BENCHMARK 60%)'),
  ('score_growth_high', 0.20, 'Growth >= 20% → 2 poin'),
  ('score_growth_low', 0.00, 'Growth >= 0% → 1 poin'),
  ('score_stability_high', 0.70, 'Stability >= 70% → 2 poin'),
  ('score_stability_low', 0.50, 'Stability >= 50% → 1 poin'),
  ('score_productive_high', 0.60, 'Productive >= 60% → 2 poin'),
  ('score_productive_low', 0.40, 'Productive >= 40% → 1 poin'),
  ('level4_min_score', 6, 'Score → Top'),
  ('level3_min_score', 4, 'Score → Strong'),
  ('level2_min_score', 2, 'Score → Developing')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE aff_benchmark_level ADD COLUMN IF NOT EXISTS offer_video_min numeric;
ALTER TABLE aff_benchmark_level ADD COLUMN IF NOT EXISTS offer_video_max numeric;
ALTER TABLE aff_benchmark_level ADD COLUMN IF NOT EXISTS offer_live_min numeric;
ALTER TABLE aff_benchmark_level ADD COLUMN IF NOT EXISTS offer_live_max numeric;

UPDATE aff_benchmark_level SET
  offer_video_min = 50000, offer_video_max = 60000,
  offer_live_min = 75000, offer_live_max = 100000
WHERE level = 1;
UPDATE aff_benchmark_level SET
  offer_video_min = 60000, offer_video_max = 75000,
  offer_live_min = 100000, offer_live_max = 125000
WHERE level = 2;
UPDATE aff_benchmark_level SET
  offer_video_min = 75000, offer_video_max = 100000,
  offer_live_min = 125000, offer_live_max = 175000
WHERE level = 3;
UPDATE aff_benchmark_level SET
  offer_video_min = 100000, offer_video_max = 150000,
  offer_live_min = 175000, offer_live_max = 250000
WHERE level = 4;

UPDATE aff_benchmark_rule SET operator = '>=' WHERE kode = 'gmv_performance';

UPDATE aff_creator SET kontak_enc = convert_to(kontak, 'UTF8')
  WHERE kontak IS NOT NULL AND kontak <> '' AND kontak_enc IS NULL;
UPDATE aff_creator SET alamat_enc = convert_to(alamat, 'UTF8')
  WHERE alamat IS NOT NULL AND alamat <> '' AND alamat_enc IS NULL;
UPDATE aff_partner SET kontak_enc = convert_to(kontak, 'UTF8')
  WHERE kontak IS NOT NULL AND kontak <> '' AND kontak_enc IS NULL;
UPDATE aff_paid_deal SET payment_enc = convert_to(payment_info, 'UTF8')
  WHERE payment_info IS NOT NULL AND payment_info <> '' AND payment_enc IS NULL;
UPDATE aff_paid_deal SET shipping_enc = convert_to(shipping_info, 'UTF8')
  WHERE shipping_info IS NOT NULL AND shipping_info <> '' AND shipping_enc IS NULL;
UPDATE aff_spending SET rek_tujuan_enc = convert_to(rek_tujuan, 'UTF8')
  WHERE rek_tujuan IS NOT NULL AND rek_tujuan <> '' AND rek_tujuan_enc IS NULL;

CREATE INDEX IF NOT EXISTS aff_daily_dashboard_tanggal_idx ON aff_daily_dashboard (tanggal) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS aff_product_perf_tanggal_idx ON aff_product_perf (tanggal) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS aff_product_perf_product_idx ON aff_product_perf (product_id);
CREATE INDEX IF NOT EXISTS aff_video_perf_periode_idx ON aff_video_perf (periode_type, periode_start) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS aff_video_perf_video_idx ON aff_video_perf (video_id);
CREATE INDEX IF NOT EXISTS aff_reach_out_tanggal_idx ON aff_reach_out (tanggal) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS aff_reach_out_creator_idx ON aff_reach_out (creator_id);
CREATE INDEX IF NOT EXISTS aff_deal_creator_idx ON aff_deal (creator_id);
CREATE INDEX IF NOT EXISTS aff_post_bulan_idx ON aff_post (bulan) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS aff_spending_tanggal_idx ON aff_spending (tanggal) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS aff_paid_weekly_bulan_idx ON aff_paid_weekly (bulan) WHERE deleted_at IS NULL;

CREATE OR REPLACE VIEW v_aff_daily AS
SELECT
  tanggal,
  gmv,
  pesanan,
  produk_terjual,
  klik,
  komisi,
  pembeli_baru,
  total_pembeli,
  affiliate_aktif,
  CASE WHEN pesanan > 0 THEN gmv / pesanan END AS aov,
  CASE WHEN klik > 0 THEN pesanan::numeric / klik END AS cvr,
  CASE WHEN komisi > 0 THEN gmv / komisi END AS roi,
  CASE WHEN gmv > 0 THEN komisi / gmv END AS komisi_pct
FROM aff_daily_dashboard
WHERE deleted_at IS NULL;

CREATE OR REPLACE VIEW v_aff_weekly AS
SELECT
  date_trunc('week', tanggal)::date AS periode,
  SUM(gmv)::numeric AS gmv,
  SUM(pesanan)::bigint AS pesanan,
  SUM(produk_terjual)::bigint AS produk_terjual,
  SUM(klik)::bigint AS klik,
  SUM(komisi)::numeric AS komisi,
  CASE WHEN SUM(pesanan) > 0 THEN SUM(gmv) / SUM(pesanan) END AS aov,
  CASE WHEN SUM(klik) > 0 THEN SUM(pesanan)::numeric / SUM(klik) END AS cvr,
  CASE WHEN SUM(komisi) > 0 THEN SUM(gmv) / SUM(komisi) END AS roi
FROM aff_daily_dashboard
WHERE deleted_at IS NULL
GROUP BY 1;

CREATE OR REPLACE VIEW v_aff_monthly AS
SELECT
  date_trunc('month', tanggal)::date AS periode,
  SUM(gmv)::numeric AS gmv,
  SUM(pesanan)::bigint AS pesanan,
  SUM(produk_terjual)::bigint AS produk_terjual,
  SUM(klik)::bigint AS klik,
  SUM(komisi)::numeric AS komisi,
  CASE WHEN SUM(pesanan) > 0 THEN SUM(gmv) / SUM(pesanan) END AS aov,
  CASE WHEN SUM(klik) > 0 THEN SUM(pesanan)::numeric / SUM(klik) END AS cvr,
  CASE WHEN SUM(komisi) > 0 THEN SUM(gmv) / SUM(komisi) END AS roi
FROM aff_daily_dashboard
WHERE deleted_at IS NULL
GROUP BY 1;

CREATE OR REPLACE VIEW v_aff_paid_eval AS
SELECT
  e.id,
  e.creator_id,
  c.username,
  e.periode_label,
  e.bulan_1,
  e.bulan_2,
  e.gmv_bulan_1,
  e.gmv_bulan_2,
  e.total_content,
  e.drive_sales,
  e.benchmark_level_override,
  e.notes_manual,
  e.sheet_snapshot,
  (COALESCE(e.gmv_bulan_1, 0) + COALESCE(e.gmv_bulan_2, 0)) AS total_gmv,
  CASE WHEN COALESCE(e.gmv_bulan_1, 0) = 0 THEN 0
       ELSE (COALESCE(e.gmv_bulan_2, 0) - e.gmv_bulan_1) / e.gmv_bulan_1 END AS growth,
  CASE WHEN GREATEST(COALESCE(e.gmv_bulan_1, 0), COALESCE(e.gmv_bulan_2, 0)) = 0 THEN 0
       ELSE LEAST(COALESCE(e.gmv_bulan_1, 0), COALESCE(e.gmv_bulan_2, 0))
            / GREATEST(COALESCE(e.gmv_bulan_1, 0), COALESCE(e.gmv_bulan_2, 0)) END AS stability,
  CASE WHEN COALESCE(e.total_content, 0) = 0 THEN 0
       ELSE e.drive_sales::numeric / NULLIF(e.total_content, 0) END AS productive_rate,
  CASE WHEN COALESCE(e.total_content, 0) = 0 THEN NULL
       ELSE (COALESCE(e.gmv_bulan_1, 0) + COALESCE(e.gmv_bulan_2, 0)) / e.total_content END AS avg_gmv_per_content
FROM aff_paid_evaluation e
JOIN aff_creator c ON c.id = e.creator_id
WHERE e.deleted_at IS NULL;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['aff_creator_alias','aff_product_alias','aff_rate_offer']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON %I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION aff_set_updated_at()', t, t);
  END LOOP;
END $$;

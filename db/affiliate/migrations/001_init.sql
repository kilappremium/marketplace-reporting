CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION aff_set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 4.1 Master
CREATE TABLE IF NOT EXISTS aff_creator (
  id               bigserial PRIMARY KEY,
  username         text NOT NULL,
  kontak           text,
  alamat           text,
  kategori         text,
  channel          text,
  is_top_creator   boolean NOT NULL DEFAULT false,
  ulang_tahun      date,
  is_blacklist     boolean NOT NULL DEFAULT false,
  blacklist_alasan text,
  notes            text,
  created_by       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz,
  source           text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_creator_username_uidx
  ON aff_creator (username) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS aff_product (
  id               bigserial PRIMARY KEY,
  item_id          text,
  sku              text,
  nama_produk      text NOT NULL,
  gross_margin_pct numeric(5,2),
  hpp              numeric(14,2),
  aktif            boolean NOT NULL DEFAULT true,
  created_by       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz,
  source           text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_product_item_id_uidx
  ON aff_product (item_id) WHERE item_id IS NOT NULL AND item_id <> '' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS aff_product_sku_uidx
  ON aff_product (sku) WHERE sku IS NOT NULL AND sku <> '' AND deleted_at IS NULL;

-- 4.2 Tracker
CREATE TABLE IF NOT EXISTS aff_daily_dashboard (
  id              bigserial PRIMARY KEY,
  tanggal         date NOT NULL,
  gmv             numeric(16,2) NOT NULL DEFAULT 0,
  pesanan         integer NOT NULL DEFAULT 0,
  produk_terjual  integer NOT NULL DEFAULT 0,
  klik            integer NOT NULL DEFAULT 0,
  komisi          numeric(16,2) NOT NULL DEFAULT 0,
  pembeli_baru    integer,
  total_pembeli   integer,
  affiliate_aktif integer,
  catatan         text,
  created_by      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz,
  source          text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_daily_dashboard_tanggal_uidx
  ON aff_daily_dashboard (tanggal) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS aff_product_perf (
  id              bigserial PRIMARY KEY,
  tanggal         date NOT NULL,
  product_id      bigint NOT NULL REFERENCES aff_product(id),
  gmv             numeric(16,2) NOT NULL DEFAULT 0,
  pesanan         integer NOT NULL DEFAULT 0,
  produk_terjual  integer NOT NULL DEFAULT 0,
  klik            integer NOT NULL DEFAULT 0,
  komisi          numeric(16,2) NOT NULL DEFAULT 0,
  created_by      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz,
  source          text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_product_perf_uidx
  ON aff_product_perf (tanggal, product_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS aff_video (
  id             bigserial PRIMARY KEY,
  link_video     text NOT NULL,
  creator_id     bigint REFERENCES aff_creator(id),
  platform       text NOT NULL,
  product_id     bigint REFERENCES aff_product(id),
  tanggal_upload date,
  status_video   text CHECK (status_video IS NULL OR status_video IN ('baru','lama')),
  status_set_by  text,
  status_set_at  timestamptz,
  created_by     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  source         text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_video_link_uidx
  ON aff_video (link_video) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS aff_video_perf (
  id              bigserial PRIMARY KEY,
  periode_type    text NOT NULL DEFAULT 'day' CHECK (periode_type IN ('day','month')),
  periode_start   date NOT NULL,
  video_id        bigint NOT NULL REFERENCES aff_video(id),
  view            integer,
  gmv             numeric(16,2) NOT NULL DEFAULT 0,
  pesanan         integer DEFAULT 0,
  produk_terjual  integer DEFAULT 0,
  komisi          numeric(16,2) DEFAULT 0,
  status_snapshot text CHECK (status_snapshot IS NULL OR status_snapshot IN ('baru','lama')),
  created_by      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz,
  source          text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_video_perf_uidx
  ON aff_video_perf (video_id, periode_type, periode_start) WHERE deleted_at IS NULL;

-- 4.3 Pipeline
CREATE TABLE IF NOT EXISTS aff_reach_out (
  id         bigserial PRIMARY KEY,
  tanggal    date NOT NULL,
  creator_id bigint NOT NULL REFERENCES aff_creator(id),
  kategori   text,
  status     text NOT NULL DEFAULT 'reach' CHECK (status IN ('reach','dealing','no_reply','rejected')),
  program    text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  source     text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_reach_out_uidx
  ON aff_reach_out (tanggal, creator_id, COALESCE(program, '')) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS aff_deal (
  id            bigserial PRIMARY KEY,
  creator_id    bigint NOT NULL REFERENCES aff_creator(id),
  bulan         date NOT NULL,
  tanggal_kirim date,
  sample        text,
  product_id    bigint REFERENCES aff_product(id),
  sow           text,
  status        text DEFAULT 'dealing' CHECK (status IN ('dealing','dikirim','diterima','posted','batal')),
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  source        text
);

CREATE TABLE IF NOT EXISTS aff_sample_order (
  id           bigserial PRIMARY KEY,
  tanggal      date NOT NULL,
  akun_shopee  text,
  marketplace  text,
  product_id   bigint REFERENCES aff_product(id),
  sku          text,
  qty          integer DEFAULT 1,
  harga        numeric(14,2),
  biaya_lain   numeric(14,2),
  deal_id      bigint REFERENCES aff_deal(id),
  created_by   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  source       text
);

CREATE TABLE IF NOT EXISTS aff_post (
  id           bigserial PRIMARY KEY,
  creator_id   bigint NOT NULL REFERENCES aff_creator(id),
  bulan        date NOT NULL,
  link         text,
  sample       text,
  sow          text,
  done_post    boolean NOT NULL DEFAULT false,
  tanggal_post date,
  video_id     bigint REFERENCES aff_video(id),
  created_by   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  source       text
);

-- 4.4 Creator program
CREATE TABLE IF NOT EXISTS aff_recovery (
  id         bigserial PRIMARY KEY,
  creator_id bigint NOT NULL REFERENCES aff_creator(id),
  jenis      text NOT NULL CHECK (jenis IN ('recovery','trial_live_q4')),
  platform   text,
  checklist  boolean NOT NULL DEFAULT false,
  notes      text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  source     text
);

CREATE TABLE IF NOT EXISTS aff_seeding (
  id              bigserial PRIMARY KEY,
  campaign        text NOT NULL,
  creator_id      bigint NOT NULL REFERENCES aff_creator(id),
  platform        text,
  sample          text,
  info_pengiriman text,
  diterima        boolean NOT NULL DEFAULT false,
  created_by      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz,
  source          text
);

-- 4.5 Paid
CREATE TABLE IF NOT EXISTS aff_paid_deal (
  id              bigserial PRIMARY KEY,
  creator_id      bigint NOT NULL REFERENCES aff_creator(id),
  jenis           text NOT NULL CHECK (jenis IN ('paid','kontrak')),
  status          text,
  sow             text,
  rate            numeric(14,2),
  mou_file        text,
  periode_mulai   date,
  periode_selesai date,
  payment_info    text,
  shipping_info   text,
  created_by      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz,
  source          text
);

CREATE TABLE IF NOT EXISTS aff_paid_weekly (
  id           bigserial PRIMARY KEY,
  creator_id   bigint NOT NULL REFERENCES aff_creator(id),
  paid_deal_id bigint REFERENCES aff_paid_deal(id),
  bulan        date NOT NULL,
  minggu_ke    smallint NOT NULL CHECK (minggu_ke BETWEEN 1 AND 5),
  gmv          numeric(16,2) DEFAULT 0,
  komisi       numeric(16,2) DEFAULT 0,
  item_sold    integer DEFAULT 0,
  video        integer DEFAULT 0,
  roi_sheet    numeric(10,2),
  created_by   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  source       text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_paid_weekly_uidx
  ON aff_paid_weekly (creator_id, bulan, minggu_ke) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS aff_paid_evaluation (
  id                  bigserial PRIMARY KEY,
  creator_id          bigint NOT NULL REFERENCES aff_creator(id),
  periode_label       text NOT NULL,
  bulan_1             date NOT NULL,
  bulan_2             date NOT NULL,
  gmv_bulan_1         numeric(16,2),
  gmv_bulan_2         numeric(16,2),
  total_content       integer,
  drive_sales         integer,
  total_gmv           numeric(16,2),
  growth_gmv_pct      numeric(8,2),
  gmv_stability_pct   numeric(8,2),
  productive_rate_pct numeric(8,2),
  avg_gmv_per_content numeric(16,2),
  pass_gmv            boolean,
  pass_productive     boolean,
  pass_stability      boolean,
  total_pass          smallint,
  final_status        text,
  benchmark_level     smallint,
  offer_range_video   text,
  offer_range_live    text,
  notes               text,
  created_by          text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz,
  source              text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_paid_evaluation_uidx
  ON aff_paid_evaluation (creator_id, periode_label) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS aff_spending (
  id           bigserial PRIMARY KEY,
  tanggal      date NOT NULL,
  bulan        date NOT NULL,
  kategori     text,
  keterangan   text,
  rek_tujuan   text,
  nominal      numeric(16,2) NOT NULL,
  konfirmasi   boolean NOT NULL DEFAULT false,
  creator_id   bigint REFERENCES aff_creator(id),
  paid_deal_id bigint REFERENCES aff_paid_deal(id),
  created_by   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  source       text
);

-- 4.6 Benchmark
CREATE TABLE IF NOT EXISTS aff_benchmark_rule (
  kode       text PRIMARY KEY,
  operator   text NOT NULL,
  threshold  numeric NOT NULL,
  satuan     text,
  keterangan text
);

CREATE TABLE IF NOT EXISTS aff_benchmark_level (
  level     smallint PRIMARY KEY,
  nama      text,
  offer_min numeric(14,2),
  offer_max numeric(14,2),
  alasan    text
);

CREATE TABLE IF NOT EXISTS aff_benchmark_final (
  total_pass   smallint PRIMARY KEY,
  final_status text NOT NULL
);

-- 4.7 Partner & settings
CREATE TABLE IF NOT EXISTS aff_partner (
  id            bigserial PRIMARY KEY,
  tipe          text NOT NULL CHECK (tipe IN ('mcn','clipper')),
  nama          text NOT NULL,
  kontak        text,
  pic           text,
  progress      text,
  platform      text,
  paid_barter   text,
  date_deal     date,
  sku           text,
  link          text,
  room_campaign text,
  pricelist     text,
  notes         text,
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  source        text
);
CREATE UNIQUE INDEX IF NOT EXISTS aff_partner_uidx
  ON aff_partner (tipe, nama) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS aff_template (
  id         bigserial PRIMARY KEY,
  konteks    text NOT NULL,
  teks       text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  source     text
);

CREATE TABLE IF NOT EXISTS aff_resource_link (
  id         bigserial PRIMARY KEY,
  judul      text NOT NULL,
  url        text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  source     text
);

CREATE TABLE IF NOT EXISTS aff_schedule (
  id         bigserial PRIMARY KEY,
  hari       text NOT NULL,
  jam        text NOT NULL,
  aktivitas  text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  source     text
);

CREATE TABLE IF NOT EXISTS aff_audit_log (
  id         bigserial PRIMARY KEY,
  tabel      text NOT NULL,
  row_id     bigint,
  aksi       text NOT NULL,
  before     jsonb,
  after      jsonb,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO aff_benchmark_rule (kode, operator, threshold, satuan, keterangan) VALUES
  ('gmv_performance', '>', 4000000, 'rp_2_bulan', 'Total GMV 2 bulan'),
  ('productive_content', '>=', 60, 'pct', 'Productive rate'),
  ('gmv_stability', '>=', 60, 'pct', 'Stability min/max GMV')
ON CONFLICT (kode) DO NOTHING;

INSERT INTO aff_benchmark_level (level, nama, offer_min, offer_max, alasan) VALUES
  (1, 'Entry', 50000, 60000, 'Baseline offer saat testing'),
  (2, 'Developing', 60000, 75000, 'Potensi ada, belum konsisten'),
  (3, 'Strong', 75000, 100000, 'Kontribusi sudah kuat'),
  (4, 'Top', 100000, 150000, 'Proven performer')
ON CONFLICT (level) DO NOTHING;

INSERT INTO aff_benchmark_final (total_pass, final_status) VALUES
  (0, 'Not Yet'),
  (1, 'Monitor'),
  (2, 'Paid Candidate'),
  (3, 'Strong Paid Candidate')
ON CONFLICT (total_pass) DO NOTHING;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'aff_creator','aff_product','aff_daily_dashboard','aff_product_perf','aff_video','aff_video_perf',
    'aff_reach_out','aff_deal','aff_sample_order','aff_post','aff_recovery','aff_seeding',
    'aff_paid_deal','aff_paid_weekly','aff_paid_evaluation','aff_spending','aff_partner',
    'aff_template','aff_resource_link','aff_schedule'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON %I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION aff_set_updated_at()', t, t);
  END LOOP;
END $$;

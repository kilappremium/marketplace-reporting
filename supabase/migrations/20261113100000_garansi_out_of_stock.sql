-- Allow the Out of stock warranty category on databases that already
-- have garansi_tracker_kategori_check from the original tracker migration.

ALTER TABLE public.garansi_tracker
  DROP CONSTRAINT IF EXISTS garansi_tracker_kategori_check;

ALTER TABLE public.garansi_tracker
  ADD CONSTRAINT garansi_tracker_kategori_check
  CHECK (kategori_garansi IN (
    'Produk Rusak/Pecah',
    'Produk Salah Kirim',
    'Produk tidak lengkap (termasuk applicator dan sprayer)',
    'Sprayer rusak',
    'Out of stock'
  ));

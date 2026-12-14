# Rencana migrasi

Supabase tetap menjadi sumber rollback. Tidak ada penulisan, penghapusan, atau perubahan di proyek Supabase.

## Urutan

1. Inventaris baca-saja. Skripnya `migration/scripts/01_inventory.sh`. Terhenti karena sandi database belum ada di `.env`.
2. Setelah versi Postgres sumber diketahui, pasang server Postgres di VPS dengan versi mayor yang sama atau lebih baru. Dengar hanya di localhost, sandi `scram-sha-256`, tidak dibuka ke internet.
3. Buat database `appdb_staging` dan role `anon`, `authenticated`, `service_role`.
4. `pg_dump` skema `public` saja, format custom, `--no-owner --no-privileges`. Jangan dump skema internal Supabase.
5. Restore ke staging dengan `--exit-on-error`. Bandingkan jumlah baris.
6. Pengganti Auth dan Storage diputuskan setelah data staging lengkap. Belum ada cutover.
7. Produksi, ganti env, dan mematikan Supabase hanya setelah persetujuan terpisah.

## Rollback

Supabase tidak disentuh. Aplikasi yang sedang jalan tetap memakai Supabase. Kalau percobaan di staging gagal, hapus database staging di VPS dan biarkan aplikasi tetap di build saat ini.

Dump dan file auth, kalau nanti ada, tinggal di `migration/dumps/` dan tidak di-commit.

## Yang belum boleh dilakukan

- Restore ke database produksi.
- Mengganti `NEXT_PUBLIC_SUPABASE_URL` atau service role aplikasi live.
- `DROP`, `TRUNCATE`, atau menghapus dump.
- Menonaktifkan proyek Supabase.

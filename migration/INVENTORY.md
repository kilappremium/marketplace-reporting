# Inventaris migrasi Supabase ke PostgreSQL VPS

Diperbarui 14 Desember 2026. Supabase tidak diubah. Belum ada dump, restore, atau cutover.

## Yang sudah dicek

| Pemeriksaan | Hasil |
|---|---|
| API Auth, REST, Storage | HTTP 402 `exceed_egress_quota`. Gateway Supabase masih terkunci. |
| Postgres langsung `db.mjishphclozdxwpydxmi.supabase.co:5432` | Host hanya IPv6. Port terbuka. Login percobaan tanpa sandi ditolak, jadi database hidup dan tidak ikut terkunci seperti API. |
| `SUPABASE_DB_URL` di server | Tidak ada. Yang ada hanya URL REST, anon key, dan service role. |
| PostgreSQL di VPS | Server 19.0 terpasang. Mendengar hanya di localhost. Database kosong `appdb` dan `appdb_staging` milik `app_owner`. Role `anon`, `authenticated`, dan `service_role` sudah ada. Port 5432 tidak dibuka di firewall. |
| Realtime (`.channel`) | Tidak dipakai. Kata "realtime" di aplikasi adalah layar live TikTok/Shopee. |
| Edge Functions (`.functions.invoke`) | Tidak dipakai. |
| `auth.uid()` / `auth.jwt()` di SQL repo | Tidak ada. |

## Fitur Supabase yang harus diganti

| Fitur | Pemakaian | Pengganti saat cutover |
|---|---|---|
| Auth | Login `signInWithPassword`, sesi di middleware, admin `getUserById` | Belum diputuskan. Tidak dipindahkan pada langkah ini. |
| PostgREST / `supabase-js .from()` | Hampir semua data laporan lewat service role di server. Browser juga memakai anon key. | PostgreSQL di VPS, lalu lapisan akses aplikasi. |
| Storage | Bucket `garansi-bukti`, `ams-social-content`, `susi-tracker` | Belum didownload. API storage membalas 402. |
| Realtime | Tidak | Tidak perlu. |
| Edge Functions | Tidak | Tidak perlu. |
| RLS | `garansi_tracker` dan `affiliate_susi_tracker` mengaktifkan RLS lalu mencabut hak `anon` dan `authenticated`. Akses lewat service role. | Shim `auth.uid()` belum diperlukan untuk dua tabel ini. Dicek ulang setelah dump. |

## Tabel yang terlihat di kode atau migrasi

Dipakai aplikasi: `marketplace_connections`, `penjualan_harian`, `shopee_orders`, `ads_shopee`, `ads_tiktok`, `ads_meta`, `affiliate_paid`, `affiliate_monthly`, `livestream`, `screenshots`, `ai_insight`, `garansi_tracker`.

Ada di migrasi SQL: `sync_jobs`, `sync_logs`, `sync_errors`, `affiliate_susi_tracker`. Tabel Susi di aplikasi saat ini juga disimpan sebagai file di bucket `susi-tracker`.

Browser memakai klien anon di login, sidebar, pengaturan, iklan, input, livestream, dan video affiliate TikTok. Selain login, halaman itu membaca atau menulis tabel langsung ke Supabase.

## Jumlah baris

`migration/logs/rowcounts_source.txt` belum ada. Skrip `migration/scripts/01_inventory.sh` menuliskannya setelah `SUPABASE_DB_URL` diisi. Skrip itu hanya `SELECT` dan `SHOW`.

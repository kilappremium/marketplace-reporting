# Laporan migrasi Affiliate Shopee

Sumber: TRACKER KILAP SHOPEE - SUSI (xlsx 16 Des 2026).  
Apply: ya, database `kilap_affiliate`. Arsip file: `/var/backups/marketplace-reporting/TRACKER_KILAP_SHOPEE_SUSI_2026-12-16.xlsx` (mode 600). File tidak masuk git.

## Baseline 8.4 (ekstrak)

Semua kontrol cocok kecuali catatan KONTRAK di bawah.

- (ESA) REACH OUT 288 · Mobil & Sepeda Motor 251 · Rumah 21 · Elektronik 14 · Perawatan 1 · Fashion 1
- REACH OUT Q3–Q4: Agu 422 (Reach 392, Dealing 30) · Sep 500 · Okt 520 · Nov 0 · Des 0
- DEALING: Agu 24 · Sep 126 · Okt 85 · Nov 27 · Des 30 · done post Agu 14 / Sep 26 / Okt 1 / Nov 0
- LINK: Sep 335 (Video 245, Live 65, FB 17, IG 6, Twitter 1) · Okt 334 · Nov 47 · Des 0
- DASHBOARD: Agu FB 273 (15 punya view, GMV 1.600.900) · Agu IG 9 (GMV 807.400) · Sep FB AP 20
- SAMPLE 23 · HPP 799.244 · Ongkir 140.700
- SPENDING 5 · nominal 2.640.000 (Fee 4, Campaign 1)
- PAID GMV Okt W1–W4: 1.402.667 · 1.468.738 · 1.422.390 · 578.572
- KONTRAK AA13 223.490.223 (sel total sheet)
- PAID CON 16 · RECOVERY 87 + trial live 64 · MCN 43 (Deal 10, Hold 28, Denied 5) · CLIPPER 35 (Deal 2, Hold 12, Denied 15, No Reply 6)
- TOP CREATOR 9 · GRAPHENE 10 · DATA PAID 2 · BLACKLIST 1 · RATE 2+1

## Yang disimpan di DB

| Tabel | Jumlah |
|---|---|
| aff_reach_out ESA | 287 (1 baris dobel username+tanggal digabung unique key) |
| aff_reach_out Q3-Q4 | 1440 (2 dobel digabung) |
| aff_deal | 292 |
| aff_sample_order | 23 · HPP 799.244 · ongkir 140.700 |
| aff_post | 716 |
| aff_video | 541 |
| aff_video_perf (bulan) | 24 · GMV 2.408.300 (= Agu FB + Agu IG) |
| aff_spending | 5 · 2.640.000 |
| aff_paid_evaluation | 16 |
| aff_partner mcn / clipper | 43 / 35 |
| aff_recovery | 87 + 64 |
| aff_creator kontak terenkripsi | 682 |

## Skip / error

- KONTRAK baris 1–6 draft Sept dilewati; baris total 13 & 21 dilewati.
- KONTRAK H19 `ridwan_keenan` Okt W1 komisi = teks `Rp1.534411` → tidak ditebak, komisi dikosongkan. Perlu isi manual.
- (ESA) SAMPLE baris 27–34 qty=1 tanpa akun → skip.
- REACH OUT / LINK Nov–Des kosong → 0 baris.
- PAID GMV baris total dan kolom Total AF–AJ tidak diimpor; ROI dihitung ulang GMV÷komisi.

## KONTRAK Sept GMV

Σ GMV minggu 1–3 di kolom G/L/Q = **166.008.373**. Kolom minggu 4 (V) kosong.  
Sel AA13 (angka statis, bukan rumus SUM minggu) = **223.490.223**. Selisih 57.481.850 tidak ada di sel minggu, jadi **tidak ditebak**. Yang masuk DB = angka minggu.

## PAID CON vs sheet_snapshot

Default app 60%/60% (BENCHMARK). Dua status lama berubah, sesuai spec 11.1:

- `ismudsanjaya` Agu–Sep: sheet PAID CANDIDATE → app **Monitor**
- `ekokenzie18` Sep–Okt: sheet STRONG PAID CANDIDATE → app **Paid Candidate**

Nilai sheet tetap di `sheet_snapshot`. Perbedaan kapitalisasi (PAID CANDIDATE vs Paid Candidate) bukan perubahan rumus.

# Verifikasi import seed Affiliate Shopee

Tanggal: 2026-12-17T02:06:37.678Z
Sumber: TRACKER KILAP SHOPEE - SUSI (xlsx 16 Des 2026)

| Tabel | DB | Kontrol |
|---|---:|---:|
| creator | 1939 | 1939 |
| product | 50 | 50 |
| video | 562 | 562 |
| social_perf | 302 | 302 |
| social_gmv | 2408300 | 2408300 |
| social_terjual | 32 | 32 |
| social_view | 935115 | 935115 |
| reach_out | 1726 | 1726 |
| reach_esa | 287 | 287 |
| reach_q3 | 1439 | 1439 |
| deal | 292 | 292 |
| sample_order | 23 | 23 |
| sample_hpp | 799244 | 799244 |
| sample_ongkir | 140700 | 140700 |
| post | 743 | 743 |
| seeding | 19 | 19 |
| recovery | 151 | 151 |
| rate_offer | 2 | 2 |
| blacklist | 1 | 1 |
| paid_deal | 5 | 5 |
| paid_weekly | 29 | 29 |
| paid_evaluation | 16 | 16 |
| spending | 5 | 5 |
| spending_nominal | 2640000 | 2640000 |
| partner | 78 | 78 |
| partner_mcn | 43 | 43 |
| partner_clipper | 35 | 35 |
| template | 12 | 12 |
| resource_link | 17 | 17 |
| schedule | 41 | 41 |
| errors | 3 | 3 |

Paid Okt GMV W1–W4: 1402667 · 1468738 · 1422390 · 578572

Catatan vs SPEC 8.3:
- video 562 (bukan 1.029): link dinormalisasi (query/hash dibuang), unique `link_video`.
- reach_out 1.726 / ESA 287 / Q3-Q4 1.439 (bukan 1.729 / 288 / 1.441): 3 duplikat `(tanggal, creator, program)` dilewati.
- 27 posting tanpa username menempel ke creator `_unknown` (tidak dihitung di 1.939).

**HASIL: LOLOS**

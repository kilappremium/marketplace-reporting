# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users (confirmed): digital sales and marketplace operations at Kilap Premium. They use the app during the workday to check daily numbers — GMV, orders, ads, affiliate, and livestream — without leaving the reporting site.

Other audiences (inferred from login roles and pages, not confirmed): brand managers or owners who review the same dashboards; a small set of warranty-manager emails on the public garansi tracker. Not a consumer storefront.

## Product Purpose

Kilap Reporting is the internal omnichannel dashboard for Kilap Premium. It pulls marketplace, ads, affiliate, livestream, and website sales into one login-walled web app so ops can see performance and run a few operational lists (warranty, live hosts, affiliate/MCN) without rebuilding the numbers in Seller Center, Looker, or spreadsheets.

Success (inferred from how the app is used): a filtered date range shows the same GMV, orders, sessions, and durations the official source would show for that filter; sync stays current enough for a daily check.

## Positioning

(Inferred.) Neighboring tools already hold the raw data: Shopee/TikTok Seller Center, Shopee AMS, TikTok Affiliate Center, Google Form / spreadsheet daily live reports, Looker Studio, Shopify. This product’s claim is one Kilap-shaped operating surface — Indonesian copy, Kilap brand catalog, host shifts, and source rules — that those vendor consoles cannot copy because they are not Kilap’s combined view.

## Operating Context

- Production: `reporting.kilappremium.com`. Language: Indonesian. Timezone for business dates: Asia/Jakarta (WIB).
- Sign-in with email and password (Supabase Auth). Most routes redirect to `/login`. `/garansi` is public.
- Daily work: Dashboard Utama (`/penjualan`) with a shared date range; Marketplace Report (Shopee, TikTok Shop); Performance Marketing (Shopee Ads, TikTok GMV Max, Meta); Affiliate (Shopee AMS and TikTok Affiliate Center, plus MCN/clipper/reach-out trackers); Livestream (Shopee host daily report, TikTok Shop Seller Center live, live-now); Website Report (Shopify sales and traffic); Tracker Garansi; Pengaturan for shop connections.
- Livestream Shopee host metrics come from the Google Form / spreadsheet daily report, not Open API sessions, until a Seller Center export is synced. Channel column wins over jadwal text. Year 2026 Shopee host rows, non-Purfress. TikTok Shop live metrics come from Seller API; host names/sessions from the daily report where that rule applies.
- Server sync: cron about every 10 minutes; Shopee Live page also refreshes while open.

## Capabilities and Constraints

Confirmed from the running product:

- Channels: Shopee, TikTok Shop, Shopify website. Brands in live catalog: Kilap Premium, Pusat Pengkilap, KP Affiliate Internal, Purfress (Purfress is hidden on Shopee Live).
- Metrics must follow the source of each module. Do not invent spend, ROI, or numbers that the connected source does not provide. Empty ERR on Shopee host rows stays empty; it is not backfilled from CTR or clicks.
- Do not treat form omzet as displayed TikTok Shop live metrics; do not mix API lives into spreadsheet TikTok history.
- Table UI redesign beyond what already shipped is not an open mandate; metric truth outranks visual novelty.

Open (round two of init was cancelled; not decided here): whether the product’s winning job is “match Looker/Seller Center,” “fast omnichannel scan,” or “reporting plus ops tools,” or all three at once.

## Brand Commitments

- Product name in the chrome: Kilap / Kilap Reporting. Company: Kilap Premium.
- Voice: direct Indonesian operational copy. Lead with the number or the action; do not invent English marketing claims.
- Incumbent UI uses an Amethyst purple system already in production. Recorded as an existing identity constraint, not as a new visual brief. Future redesign would need an explicit rebrand request.

## Evidence on Hand

- Live product at reporting.kilappremium.com and this Next.js codebase (`app/`, `components/`, `lib/`).
- Connected sources: Shopee, TikTok Shop, Shopify, Meta Ads, Google Sheet livestream daily report, Looker Studio as an external check — not as a page in this app.
- Real host names, shop metrics, and buyer-adjacent data exist in the database and sheets. Future work must not fabricate testimonials, customer quotes, ROI, or competitor benchmarks.
- No PRODUCT.md or DESIGN.md existed before this file. Visual system lives in code (`components/ui.js`, `app/globals.css`).

## Product Principles

1. The number on screen is the source’s number for that filter — not a convenient blend.
2. Ops finish the daily check inside this app; they should not need a second console to trust the headline metrics.
3. Kilap’s catalog, shifts, and Indonesian labels are the product language; marketplace vendor chrome is not.
4. If a metric cannot be computed from stored fields, leave it empty rather than approximating.
5. Internal-only: login, role, and shop connections stay in front of the data.

## Accessibility & Inclusion

No product-specific accessibility standard was confirmed. Default to a usable internal dashboard: readable type, keyboard-reachable filters and login, and no information only in color.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Mengantar tracking & automatic order input

`/tracking` searches Mengantar shipments (same source as [Tracking Search](https://app.mengantar.com/tracking/search)) and can import them into Kilap orders.

The in-app Tracking Search page requires a Mengantar login. This app uses the [Mengantar Public API](https://api-public.mengantar.com/docs/en/get-orders.md) instead:

```
GET {MENGANTAR_BASE_URL}/api/public/{MENGANTAR_API_KEY}/order
```

| Env | Required | Notes |
| --- | --- | --- |
| `MENGANTAR_API_KEY` | for live data | Generated in Mengantar → Pengaturan → Integrasi → API Key (starts with `API-`). The key is part of the URL, not a header. |
| `MENGANTAR_BASE_URL` | no | Default `https://api-public.mengantar.com`. Sandbox: `https://sandbox.mengantar.com`. |
| `NEXT_PUBLIC_SUPABASE_URL` | for login + DB | Existing app secret. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | for login + DB | Existing app secret. |
| `SUPABASE_SERVICE_ROLE_KEY` | to write `mengantar_orders` / `penjualan` from the server | Apply `supabase/migrations/20261207100000_create_mengantar_orders.sql` first. |

Without `MENGANTAR_API_KEY`, or if Mengantar returns `403 Not allowed` (invalid key, missing **Check order status** permission, or IP not on the key allowlist), the app falls back to a local sample catalog. Imported sample orders are kept in memory for the process lifetime (no Node `fs`, so this also runs on Cloudflare Workers). Limits from Mengantar: `size` max 100, `page` max 100, `page × size` max 1500 without a courier filter.

Apply the new migration, then set the API key. Ask Mengantar CS to whitelist the server IP if live calls keep returning 403.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

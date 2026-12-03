"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { href: "/penjualan", label: "Dashboard utama" },
  { href: "/analytics", label: "Marketplace report" },
  { href: "/ads", label: "Performance marketing report" },
  { href: "/affiliate/shopee", label: "Shopee Affiliate" },
  { href: "/affiliate/tiktok", label: "TikTok Affiliate" },
  { href: "/affiliate/tracker", label: "Tracker Affiliate & MCN Shopee" },
  { href: "/livestream/shopee", label: "Shopee Live" },
  { href: "/livestream/tiktok-shop", label: "TikTok Shop Live", exact: true },
  { href: "/livestream/tiktok-shop/live", label: "Live realtime" },
  { href: "/website-sales", label: "Website sales report" },
  { href: "/input", label: "Input data" },
];

export default function Navbar() {
  const pathname = usePathname();

  return (
    <nav className="border-b border-zinc-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            Marketplace Reporting
          </p>
          <p className="text-sm text-zinc-500">Panel laporan penjualan & marketing</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {navItems.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : item.exact
                  ? pathname === item.href
                  : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-xl px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-emerald-600 text-white"
                    : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

import {
  Activity,
  BadgePercent,
  Ban,
  Clock3,
  Eye,
  Gauge,
  Heart,
  HeartPulse,
  Mail,
  Megaphone,
  MessageCircle,
  MousePointerClick,
  Package,
  PackageCheck,
  PackageX,
  Percent,
  Radio,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Truck,
  UserPlus,
  Users,
  Video,
  Wallet,
} from 'lucide-react'

const EXACT = {
  GMV: Wallet,
  'GMV semua channel': Wallet,
  'GMV dari kreator': Wallet,
  'GMV live': Wallet,
  'GMV affiliate': Wallet,
  'GMV konten': Wallet,
  'Total omzet': Wallet,
  'Omzet ads': Wallet,
  'Omzet Ads': Wallet,
  Penjualan: Wallet,
  'Penjualan Affiliate': Wallet,
  AOV: Receipt,
  'AOV rata-rata': Receipt,
  'CPA rata-rata': Receipt,
  Pesanan: ShoppingBag,
  'Total pesanan': ShoppingBag,
  'Jumlah Pesanan': ShoppingBag,
  Konversi: ShoppingBag,
  'Produk Terjual': Package,
  'Produk yang terjual dari kreator': Package,
  Sessions: Users,
  Sesi: Users,
  'Jumlah Sesi': Video,
  Organic: Search,
  Ads: Megaphone,
  Social: Share2,
  'Add to Cart': ShoppingCart,
  'Add to Cart Rate': ShoppingCart,
  'Total ATC': ShoppingCart,
  Checkout: ShoppingBag,
  'Checkout Rate': ShoppingBag,
  CVR: Percent,
  CTR: MousePointerClick,
  ROI: TrendingUp,
  'ROI rata-rata': TrendingUp,
  'ROI 45 hari': TrendingUp,
  'ROAS ads': Percent,
  Views: Eye,
  'Total impresi': Eye,
  Dilihat: Eye,
  'Total klik': MousePointerClick,
  Klik: MousePointerClick,
  'Cancel Rate': Ban,
  'Pesanan Expired/Cancel': Ban,
  'Pengembalian dana': RotateCcw,
  'Customer Baru': UserPlus,
  'Pembeli Baru': UserPlus,
  'Total Pembeli': Users,
  Visitor: Users,
  'Repeat Order': RefreshCw,
  'Repeat Order %': RefreshCw,
  Galpick: PackageX,
  ERR: HeartPulse,
  'ERR Shopee': HeartPulse,
  'ERR TikTok': HeartPulse,
  GPM: Gauge,
  'Durasi Live': Clock3,
  Video: Video,
  'Siaran LIVE': Radio,
  'Estimasi Komisi': BadgePercent,
  'Perkiraan komisi': BadgePercent,
  'Total biaya iklan': Wallet,
  'Sampel terkirim': PackageCheck,
  'Perkiraan COGS': Receipt,
  'Perkiraan ongkir': Truck,
  'Jumlah konten sampel': Video,
  'Menunggu review': Clock3,
  'Siap dikirim': ShoppingBag,
  Percakapan: MessageCircle,
  'Belum dibaca': Mail,
  Suka: Heart,
  Komentar: MessageCircle,
}

export function metricIconFor(label, icon) {
  if (icon) return icon
  const key = String(label || '').trim()
  if (EXACT[key]) return EXACT[key]
  const name = key.toLowerCase()
  if (/kreator yang memosting|kreator dengan penjualan/.test(name)) return Users
  if (/gmv|omzet|penjualan|revenue/.test(name)) return Wallet
  if (/aov|cpa|cogs|receipt/.test(name)) return Receipt
  if (/cancel|batal|expired|refund/.test(name)) return Ban
  if (/pesanan|order|konversi/.test(name)) return ShoppingBag
  if (/produk|items|sku|sampel/.test(name)) return Package
  if (/session|sesi|visitor|pengunjung|pembeli|customer|kreator/.test(name)) return Users
  if (/iklan|ads|biaya/.test(name)) return Megaphone
  if (/organic/.test(name)) return Search
  if (/social/.test(name)) return Share2
  if (/cart|atc/.test(name)) return ShoppingCart
  if (/checkout/.test(name)) return ShoppingBag
  if (/roi|roas|komisi/.test(name)) return BadgePercent
  if (/cvr|ctr|rate|err|percent/.test(name)) return Percent
  if (/view|impresi|dilihat/.test(name)) return Eye
  if (/klik|click/.test(name)) return MousePointerClick
  if (/live|durasi/.test(name)) return Video
  if (/video/.test(name)) return Video
  if (/suka|like/.test(name)) return Heart
  if (/komentar|percakapan/.test(name)) return MessageCircle
  return Activity
}

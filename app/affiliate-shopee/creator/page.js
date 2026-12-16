import Placeholder from '../Placeholder'

const items = [
  { href: '/affiliate-shopee/creator', label: 'Master' },
  { href: '/affiliate-shopee/creator/top-creator', label: 'Top creator' },
  { href: '/affiliate-shopee/creator/recovery', label: 'Recovery' },
  { href: '/affiliate-shopee/creator/seeding', label: 'Seeding' },
  { href: '/affiliate-shopee/creator/blacklist', label: 'Blacklist' },
]

export default function Page() {
  return <Placeholder title="Master creator" items={items} note="Profil 360° (reach → deal → post → sales) terisi otomatis dari tracker dan pipeline." />
}

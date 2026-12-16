import Placeholder from '../../Placeholder'

const items = [
  { href: '/affiliate-shopee/pipeline/reach-out', label: 'Reach out' },
  { href: '/affiliate-shopee/pipeline/dealing', label: 'Dealing' },
  { href: '/affiliate-shopee/pipeline/sample-order', label: 'Sample' },
  { href: '/affiliate-shopee/pipeline/posting', label: 'Posting' },
]

export default function Page() {
  return <Placeholder title="Dealing & sample" items={items} />
}

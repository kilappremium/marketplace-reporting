import { readFileSync, writeFileSync } from 'node:fs'

const files = [
  'app/ads/page.js',
  'app/livestream/LivestreamBoard.js',
  'app/livestream/TiktokShopLiveBoard.js',
  'app/livestream/TiktokShopLiveNowBoard.js',
  'app/livestream/LiveNav.js',
  'app/affiliate/tiktok/TiktokAffiliateBoard.js',
  'app/affiliate/tiktok/TiktokAffiliateUi.js',
  'app/affiliate/tiktok/sampel/page.js',
  'app/affiliate/tiktok/video/page.js',
  'app/affiliate/tiktok/komunikasi/page.js',
  'app/affiliate/tiktok/TiktokNav.js',
  'app/affiliate/TiktokNav.js',
  'app/affiliate/AmsExplorer.js',
  'app/affiliate/AmsPanel.js',
  'app/affiliate/AmsNav.js',
  'app/affiliate/SusiTrackerBoard.js',
  'app/affiliate/SusiNav.js',
  'app/affiliate/PaidConList.js',
  'app/affiliate/PaidConBenchmark.js',
  'app/affiliate/ContentDetailModal.js',
  'app/affiliate/shopee/page.js',
  'app/garansi/page.js',
  'app/pengaturan/page.js',
  'app/analytics/MarketplaceNav.js',
  'app/analytics/tiktok/page.js',
  'app/analytics/shopee/page.js',
  'app/website-sales/page.js',
]

function cleanup(source) {
  let text = source.replace(/stroke="#fff"/gi, 'stroke="__STROKE_WHITE__"')

  text = text.replace(/background:([^;]*?)\? '#fff'/g, "background:$1? 'var(--bg-surface)'")
  text = text.replace(/background:([^;]*?)\?'#fff'/g, "background:$1?'var(--bg-surface)'")
  text = text.replace(/background:([^;]*?): '#fff'/g, "background:$1: 'var(--bg-surface)'")
  text = text.replace(/background:([^;]*?):'#fff'/g, "background:$1:'var(--bg-surface)'")
  text = text.replace(/background:\s*'#fff'/gi, "background: 'var(--bg-surface)'")
  text = text.replace(/background:\s*"#fff"/gi, 'background: "var(--bg-surface)"')
  text = text.replace(/background:'#fff'/gi, "background:'var(--bg-surface)'")
  text = text.replace(/background:\s*#fff;/g, 'background: var(--bg-surface);')

  text = text.replace(/color:([^;]*?)\? '#fff'/g, "color:$1? 'var(--primary-foreground)'")
  text = text.replace(/color:([^;]*?)\?'#fff'/g, "color:$1?'var(--primary-foreground)'")
  text = text.replace(/color:([^;]*?): '#fff'/g, "color:$1: 'var(--primary-foreground)'")
  text = text.replace(/color:([^;]*?):'#fff'/g, "color:$1:'var(--primary-foreground)'")
  text = text.replace(/color:\s*'#fff'/gi, "color: 'var(--primary-foreground)'")
  text = text.replace(/color:\s*"#fff"/gi, 'color: "var(--primary-foreground)"')
  text = text.replace(/color:'#fff'/gi, "color:'var(--primary-foreground)'")

  text = text.replaceAll('#DC4C58', 'var(--status-negative)')
  text = text.replaceAll('#B91C1C', 'var(--status-negative)')
  text = text.replaceAll('#16A36A', 'var(--status-positive)')
  text = text.replaceAll('#166534', 'var(--status-positive)')
  text = text.replaceAll('#E6E8EC', 'var(--border-default)')
  text = text.replaceAll('#8B919A', 'var(--text-muted)')
  text = text.replaceAll('#C5CAD3', 'var(--border-default)')
  text = text.replaceAll('#F8FAFC', 'var(--bg-elevated)')
  text = text.replaceAll('#374151', 'var(--text-secondary)')
  text = text.replaceAll('#E5E7EB', 'var(--border-default)')
  text = text.replaceAll('#9838CE', 'var(--accent-hover)')
  text = text.replaceAll('#BB74E2', 'var(--accent-hover)')

  text = text.replaceAll('stroke="__STROKE_WHITE__"', 'stroke="#fff"')
  return text
}

let changed = 0
for (const file of files) {
  const path = new URL(`../${file}`, import.meta.url)
  let before
  try {
    before = readFileSync(path, 'utf8')
  } catch {
    console.log(`missing ${file}`)
    continue
  }
  const after = cleanup(before)
  if (after !== before) {
    writeFileSync(path, after)
    changed += 1
    console.log(`updated ${file}`)
  } else {
    console.log(`unchanged ${file}`)
  }
}
console.log(`done ${changed}/${files.length}`)

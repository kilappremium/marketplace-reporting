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
]

function remap(source) {
  let text = source

  const pairs = [
    [/1px dashed #D9AEF1/gi, '1px dashed var(--border-default)'],
    [/1px solid #D9AEF1/gi, '1px solid var(--border-default)'],
    [/1\.5px solid #D9AEF1/gi, '1.5px solid var(--border-default)'],
    [/2px solid #D9AEF1/gi, '2px solid var(--border-default)'],
    [/0\.5px solid #F3E4FB/gi, '0.5px solid var(--border-subtle)'],
    [/1px solid #F3E4FB/gi, '1px solid var(--border-subtle)'],
    [/1px solid #FFF1EA/gi, '1px solid var(--border-subtle)'],
    [/1px solid #F5D0D4/gi, '1px solid var(--status-negative)'],
    [/1px solid #E6D4F3/gi, '1px solid var(--border-default)'],

    [/background:\s*'#F3E4FB'/g, "background: 'var(--bg-elevated)'"],
    [/background:\s*"#F3E4FB"/g, 'background: "var(--bg-elevated)"'],
    [/background:'#F3E4FB'/g, "background:'var(--bg-elevated)'"],
    [/background:\s*'#F9FAFB'/g, "background: 'var(--bg-elevated)'"],
    [/background:\s*'#F7F8FA'/g, "background: 'var(--bg-elevated)'"],
    [/background:\s*'#FCE8EA'/g, "background: 'var(--status-negative-bg)'"],
    [/background:\s*'#D9AEF1'/g, "background: 'var(--bg-elevated)'"],
    [/background:\s*'#fff'/gi, "background: 'var(--bg-surface)'"],
    [/background:\s*"#fff"/gi, 'background: "var(--bg-surface)"'],
    [/background:'#fff'/gi, "background:'var(--bg-surface)'"],
    [/background:\s*'#FFFFFF'/g, "background: 'var(--bg-surface)'"],
    [/background:\s*'#6C2296'/g, "background: 'var(--accent-primary)'"],
    [/background:'#6C2296'/g, "background:'var(--accent-primary)'"],
    [/background:\s*'#9838CE'/g, "background: 'var(--accent-hover)'"],

    [/color:\s*'#250A33'/g, "color: 'var(--text-primary)'"],
    [/color:\s*"#250A33"/g, 'color: "var(--text-primary)"'],
    [/color:'#250A33'/g, "color:'var(--text-primary)'"],
    [/color:\s*'#451460'/g, "color: 'var(--text-secondary)'"],
    [/color:\s*"#451460"/g, 'color: "var(--text-secondary)"'],
    [/color:'#451460'/g, "color:'var(--text-secondary)'"],
    [/color:\s*'#6C2296'/g, "color: 'var(--accent-primary)'"],
    [/color:\s*"#6C2296"/g, 'color: "var(--accent-primary)"'],
    [/color:'#6C2296'/g, "color:'var(--accent-primary)'"],
    [/color:\s*'#9838CE'/g, "color: 'var(--accent-hover)'"],
    [/color:'#9838CE'/g, "color:'var(--accent-hover)'"],
    [/color:\s*'#BB74E2'/g, "color: 'var(--accent-hover)'"],
    [/color:\s*'#D9AEF1'/g, "color: 'var(--text-muted)'"],
    [/color:\s*'#999'/g, "color: 'var(--text-muted)'"],
    [/color:\s*'#999999'/g, "color: 'var(--text-muted)'"],
    [/color:\s*'#ccc'/g, "color: 'var(--text-muted)'"],
    [/color:\s*'#888'/g, "color: 'var(--text-muted)'"],
    [/color:\s*'#fff'/gi, "color: 'var(--primary-foreground)'"],
    [/color:\s*"#fff"/gi, 'color: "var(--primary-foreground)"'],
    [/color:'#fff'/gi, "color:'var(--primary-foreground)'"],
    [/color:\s*'#FFFFFF'/g, "color: 'var(--primary-foreground)'"],
    [/color:\s*'#DC4C58'/g, "color: 'var(--status-negative)'"],
    [/color:'#DC4C58'/g, "color:'var(--status-negative)'"],
    [/color:\s*'#B91C1C'/g, "color: 'var(--status-negative)'"],
    [/color:\s*'#16A36A'/g, "color: 'var(--status-positive)'"],
    [/color:\s*'#166534'/g, "color: 'var(--status-positive)'"],

    [/borderColor:\s*'#D9AEF1'/g, "borderColor: 'var(--border-default)'"],
    [/borderColor:\s*'#6C2296'/g, "borderColor: 'var(--accent-primary)'"],
    [/borderTop:\s*'1px solid #D9AEF1'/g, "borderTop: '1px solid var(--border-default)'"],
    [/borderBottom:\s*'1px solid #D9AEF1'/g, "borderBottom: '1px solid var(--border-default)'"],
    [/borderBottom:\s*'0\.5px solid #F3E4FB'/g, "borderBottom: '0.5px solid var(--border-subtle)'"],
    [/borderBottom:\s*'1px solid #F3E4FB'/g, "borderBottom: '1px solid var(--border-subtle)'"],
    [/borderTop:\s*'1px solid #F3E4FB'/g, "borderTop: '1px solid var(--border-subtle)'"],
  ]

  for (const [pattern, value] of pairs) {
    text = text.replace(pattern, value)
  }

  text = text.replaceAll('#250A33', 'var(--text-primary)')
  text = text.replaceAll('#451460', 'var(--text-secondary)')
  text = text.replaceAll('#6C2296', 'var(--accent-primary)')
  text = text.replaceAll('#9838CE', 'var(--accent-hover)')
  text = text.replaceAll('#BB74E2', 'var(--accent-hover)')
  text = text.replaceAll('#F3E4FB', 'var(--bg-elevated)')
  text = text.replaceAll('#D9AEF1', 'var(--border-default)')
  text = text.replaceAll('#F9FAFB', 'var(--bg-elevated)')
  text = text.replaceAll('#F7F8FA', 'var(--bg-elevated)')
  text = text.replaceAll('#FCE8EA', 'var(--status-negative-bg)')

  return text
}

let changed = 0
for (const file of files) {
  const path = new URL(`../${file}`, import.meta.url)
  const before = readFileSync(path, 'utf8')
  const after = remap(before)
  if (after !== before) {
    writeFileSync(path, after)
    changed += 1
    console.log(`updated ${file}`)
  } else {
    console.log(`unchanged ${file}`)
  }
}
console.log(`done ${changed}/${files.length}`)

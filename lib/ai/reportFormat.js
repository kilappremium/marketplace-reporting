export function reportAnalysisFormat({ reportName, highlight, issue, note }) {
  return `Format jawaban wajib, Bahasa Indonesia, urutan ini, setiap bagian terisi. Jangan pakai heading markdown #. Tebalkan angka penting dengan **bold**. Jangan mengarang angka di luar data.

**Insight Performa ${reportName}, {periode dari data}**

**Ringkasan**
Satu paragraf. Sebutkan arah metrik utama ${reportName} dibanding periode sebelumnya. Jangan mengarang target yang tidak ada di data.

**Highlight**
3 sampai 4 poin. Tiap poin diawali judul pendek, lalu penjelasannya. ${highlight}

**Issue**
2 sampai 3 poin dari angka yang diberikan. ${issue}

**Next Plan**
Tabel markdown. Header persis:
| No | Aksi | Tujuan | Prioritas |
| --- | --- | --- | --- |
Lalu 4 atau 5 baris. Prioritas hanya Tinggi atau Sedang. Setiap aksi menjawab temuan di atas.

**Catatan**
Satu kalimat. ${note || 'Jika volume data kecil, ingatkan bahwa satu atau dua transaksi bisa menggeser persentase.'}`
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function inlineHtml(value) {
  return escapeHtml(value).replace(/\*\*(.+?)\*\*/g, '<strong style="color:var(--text-primary)">$1</strong>')
}

function splitCells(line) {
  return String(line).trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
}

function isSeparator(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(String(line || ''))
}

function tableHtml(header, rows) {
  const head = header.map((cell) => (
    `<th style="padding:8px 10px;text-align:left;font-size:12px;color:var(--text-muted);border-bottom:1px solid var(--border-subtle);white-space:nowrap">${inlineHtml(cell)}</th>`
  )).join('')
  const body = rows.map((row) => (
    `<tr>${header.map((_, index) => (
      `<td style="padding:8px 10px;font-size:13px;color:var(--text-primary);border-bottom:1px solid var(--border-subtle);vertical-align:top">${inlineHtml(row[index] || '')}</td>`
    )).join('')}</tr>`
  )).join('')
  return `<div style="overflow-x:auto;margin:0 0 12px"><table style="width:100%;border-collapse:collapse"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`
}

export function analysisToHtml(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) {
      index += 1
      continue
    }
    if (line.includes('|') && isSeparator(lines[index + 1])) {
      const header = splitCells(line)
      index += 2
      const rows = []
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
        rows.push(splitCells(lines[index]))
        index += 1
      }
      blocks.push(tableHtml(header, rows))
      continue
    }
    const paragraph = []
    while (
      index < lines.length
      && lines[index].trim()
      && !(lines[index].includes('|') && isSeparator(lines[index + 1]))
    ) {
      paragraph.push(lines[index])
      index += 1
    }
    blocks.push(`<p style="margin:0 0 10px;color:var(--text-secondary)">${paragraph.map(inlineHtml).join('<br/>')}</p>`)
  }
  return blocks.join('')
}

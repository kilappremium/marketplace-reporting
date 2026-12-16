import 'server-only'
import fs from 'node:fs'
import path from 'node:path'
import { SYSTEM_PROMPT as FALLBACK_PROMPT } from './analysisPrompt.js'

const SKILL_FILE = {
  weekly: 'weekly-report-tim-kilap/SKILL.md',
  monthly: 'monthly-report-tim-kilap/SKILL.md',
}

const ADAPTER = `MODE OPERASI DASHBOARD (wajib, mengalahkan Tahap A / tool chat):
Kamu dijalankan dari tombol di reporting.kilappremium.com, bukan sesi Claude Code.
- Jangan bertanya, jangan panggil AskUserQuestion, jangan minta upload, jangan pakai Python, pptx, Notion, atau tool lain.
- Langsung tulis report jadi dalam markdown siap copas (bukan file .pptx).
- Peran: admin-web-crm. Brand: Kilap Premium (kilappremium.com). Audiens: tim sendiri. Bahasa Indonesia santai.
- Angka HANYA dari JSON Data yang sudah dihitung server. Jangan menghitung ulang atau mengarang angka.
- Pakai definisi dashboard: sessions, purchase (pesanan fulfilled), revenue (omzet), atc_rate / co_rate / cvr, aov, growth_pct. days vs rows_found = kelengkapan data.
- Preset admin-web-crm. Section yang datanya tidak ada di JSON (CRM broadcast, repeat purchase, abandoned checkout, pelanggan baru vs returning) dilewati dan disebut "data belum ada di dashboard".
- Growth sudah ada di JSON; tulis sebagai persen relatif.
- Hipotesis bisnis (promo, stok, event) dilabeli hipotesis, jangan dikarang sebagai fakta.
- Jangan menyalin insight periode lalu.

Kalau jenis = MINGGUAN: ikuti struktur report weekly default (bagian 5 skill weekly) + preset admin-web-crm.
Kalau jenis = BULANAN: ikuti struktur report bulanan default (bagian 5 skill monthly) sebagai heading markdown (bukan slide file) + preset admin-web-crm. Skip slide target/budget/learning dari user kalau datanya tidak ada.`

function readSkill(kind) {
  const rel = SKILL_FILE[kind] || SKILL_FILE.weekly
  const file = path.join(process.cwd(), '.cursor/skills', rel)
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

export function analysisSystemPrompt(kind) {
  const skill = readSkill(kind === 'monthly' ? 'monthly' : 'weekly')
  if (!skill) return FALLBACK_PROMPT
  const label = kind === 'monthly' ? 'BULANAN' : 'MINGGUAN'
  return `${ADAPTER}\n\nJenis report: ${label}.\n\n---\nSKILL:\n${skill}`
}

export function chatSystemPrompt(kind) {
  const skill = readSkill(kind === 'monthly' ? 'monthly' : 'weekly')
  return `${ADAPTER}

Jenis report: ${kind === 'monthly' ? 'BULANAN' : 'MINGGUAN'}.
User bertanya tentang report yang sudah dibuat. Jawab singkat dari report dan JSON Data. Jangan mengarang angka. Kalau tidak ada di data, bilang data belum ada.

---
SKILL (acuan format & aturan, jangan ulangi report utuh kecuali diminta):
${skill || FALLBACK_PROMPT}`
}

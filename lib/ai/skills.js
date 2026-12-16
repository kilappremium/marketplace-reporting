import 'server-only'
import fs from 'node:fs'
import path from 'node:path'
import { SYSTEM_PROMPT as FALLBACK_PROMPT } from './analysisPrompt.js'
import { ANALYSIS_ROLES, resolveAnalysisRole } from './roles.js'

const SKILL_FILE = {
  weekly: 'weekly-report-tim-kilap/SKILL.md',
  monthly: 'monthly-report-tim-kilap/SKILL.md',
}

const SKIP_HINT = {
  'admin-web-crm': 'CRM broadcast, repeat purchase, abandoned checkout, pelanggan baru vs returning',
  'marketplace-officer': 'stok kritis, rating toko, chat response, voucher/promo, top SKU kalau tidak ada di JSON',
  'affiliate-officer': 'sample vs posting, video making sales, tracker target views, kreator baru kalau tidak ada di JSON',
  'performance-marketer': 'ACOS, keyword, kreatif/video, budget vs realisasi, Google Ads kalau tidak ada di JSON',
  'lead-host-live': 'peak penonton, CTR produk, CO rate, GPM, biaya LIVE GMV Max, top produk live kalau tidak ada di JSON',
}

function adapter(kind, role) {
  const id = resolveAnalysisRole(role)
  const spec = ANALYSIS_ROLES[id]
  const preset = spec.preset
  const skip = SKIP_HINT[preset] || 'section yang datanya tidak ada di JSON'
  return `MODE OPERASI DASHBOARD (wajib, mengalahkan Tahap A / tool chat):
Kamu dijalankan dari tombol di reporting.kilappremium.com, bukan sesi Claude Code.
- Jangan bertanya, jangan panggil AskUserQuestion, jangan minta upload, jangan pakai Python, pptx, Notion, atau tool lain.
- Langsung tulis report jadi dalam markdown siap copas (bukan file .pptx).
- Peran: ${preset} (${spec.label}). Brand: Kilap Premium (kilappremium.com). Audiens: tim sendiri. Bahasa Indonesia santai.
- Judul halaman: ${spec.title}. Tulis SATU report untuk kanal/platform di JSON saja. Jangan campur platform lain.
- Angka HANYA dari JSON Data yang sudah dihitung server. Jangan menghitung ulang atau mengarang angka.
- Growth sudah ada di JSON; tulis sebagai persen relatif.
- Preset ${preset}. Section yang datanya tidak ada di JSON (${skip}) dilewati dan disebut "data belum ada di dashboard".
- Hipotesis bisnis (promo, stok, event, jadwal) dilabeli hipotesis, jangan dikarang sebagai fakta.
- Jangan menyalin insight periode lalu.
- Jangan sebut data pelanggan (telepon, email). Nama host/kreator dari JSON boleh.

Kalau jenis = MINGGUAN: ikuti struktur report weekly default (bagian 5 skill weekly) + preset ${preset}.
Kalau jenis = BULANAN: ikuti struktur report bulanan default (bagian 5 skill monthly) sebagai heading markdown (bukan slide file) + preset ${preset}. Skip slide target/budget/learning dari user kalau datanya tidak ada.`
}

function readSkill(kind) {
  const rel = SKILL_FILE[kind] || SKILL_FILE.weekly
  const file = path.join(process.cwd(), '.cursor/skills', rel)
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

export function analysisSystemPrompt(kind, role) {
  const id = resolveAnalysisRole(role)
  const spec = ANALYSIS_ROLES[id]
  const skill = readSkill(kind === 'monthly' ? 'monthly' : 'weekly')
  if (!skill) return FALLBACK_PROMPT
  const label = kind === 'monthly' ? 'BULANAN' : 'MINGGUAN'
  return `${adapter(kind, id)}\n\nJenis report: ${label}.\nPeran dashboard: ${spec.label} (${spec.preset}).\n\n---\nSKILL:\n${skill}`
}

export function chatSystemPrompt(kind, role) {
  const id = resolveAnalysisRole(role)
  const spec = ANALYSIS_ROLES[id]
  const skill = readSkill(kind === 'monthly' ? 'monthly' : 'weekly')
  return `${adapter(kind, id)}

Jenis report: ${kind === 'monthly' ? 'BULANAN' : 'MINGGUAN'}.
Peran dashboard: ${spec.label} (${spec.preset}).
User bertanya tentang report yang sudah dibuat. Jawab singkat dari report dan JSON Data. Jangan mengarang angka. Kalau tidak ada di data, bilang data belum ada.

---
SKILL (acuan format & aturan, jangan ulangi report utuh kecuali diminta):
${skill || FALLBACK_PROMPT}`
}

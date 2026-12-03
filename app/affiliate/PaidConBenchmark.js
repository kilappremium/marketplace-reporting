'use client'
import {
  PAID_CON_BENCHMARK_NOTE,
  PAID_CON_LEVEL_GUIDE,
  PAID_CON_NOTES_FORMULA,
} from '../../lib/susi/paidCon'
import { statusTone } from '../../lib/susi/constants'

const RULES = [
  { no: '01', title: 'GMV Performance', pass: '> Rp 4.000.000', fail: '≤ Rp 4.000.000', hint: 'Total 2 bulan' },
  { no: '02', title: 'Productive Content', pass: '≥ 60%', fail: '< 60%', hint: 'Konten yang drive sales' },
  { no: '03', title: 'GMV Stability', pass: '≥ 60%', fail: '< 60%', hint: 'Min ÷ max GMV' },
]

const STATUS_FLOW = [
  { pass: '3', label: 'Strong Paid Candidate', tone: 'STRONG PAID CANDIDATE' },
  { pass: '2', label: 'Paid Candidate', tone: 'PAID CANDIDATE' },
  { pass: '1', label: 'Monitor', tone: 'MONITOR' },
  { pass: '0', label: 'Not Yet', tone: 'NOT YET' },
]

const FORMULAS = [
  {
    title: 'Notes (PAID CON)',
    steps: PAID_CON_NOTES_FORMULA,
  },
  {
    title: 'Target GMV Paid',
    steps: [
      'Ambil 25% dari total budget (bisa menyesuaikan).',
      '25% − komisi target plan = Hasil.',
      'Rate card : Hasil = target GMV satu kali kerja sama.',
    ],
  },
  {
    title: 'Cost Paid',
    steps: [
      'Hitung 10 video terakhir.',
      'Rate 1 video = views 10 video terakhir × 1.000.',
      'Hasil = cost per video yang seharusnya.',
    ],
  },
]

function Dot({ color }) {
  return (
    <span style={{
      width: 8, height: 8, borderRadius: 99, background: color, display: 'inline-block', flexShrink: 0,
    }} />
  )
}

export default function PaidConBenchmark() {
  return (
    <div style={{ display: 'grid', gap: 28 }}>
      <style>{`
        .paid-con-level { grid-template-columns: 150px 110px 1fr; }
        @media (max-width: 720px) { .paid-con-level { grid-template-columns: 1fr; } }
      `}</style>
      <section>
        <p style={{ margin: '0 0 12px', fontSize: 12, letterSpacing: 0, color: 'var(--text-muted)', fontWeight: 500 }}>
          Indikator PASS / FAIL
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 12 }}>
          {RULES.map((rule) => (
            <div key={rule.no} style={{ padding: '16px 18px', background: 'var(--bg-surface)', borderRadius: 12, border: '1px solid var(--border-subtle)' }}>
              <p style={{ margin: 0, fontSize: 11, color: 'var(--accent-primary)' }}>{rule.no} · {rule.hint}</p>
              <p style={{ margin: '6px 0 12px', fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>{rule.title}</p>
              <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Dot color="var(--status-positive)" />
                  <span>PASS {rule.pass}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--accent-primary)' }}>
                  <Dot color="var(--status-negative)" />
                  <span>FAIL {rule.fail}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <p style={{ margin: '0 0 8px', fontSize: 12, letterSpacing: 0, color: 'var(--text-muted)', fontWeight: 500 }}>
          Final status
        </p>
        <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--accent-primary)' }}>
          Lolos paid collab jika minimal 2 PASS.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 130px), 1fr))', gap: 8 }}>
          {STATUS_FLOW.map((row) => {
            const tone = statusTone(row.tone)
            return (
              <div key={row.pass} style={{
                padding: '14px 12px', borderRadius: 12, background: tone.background, textAlign: 'center',
              }}>
                <p style={{ margin: 0, fontSize: 22, fontWeight: 600, color: tone.color }}>{row.pass}</p>
                <p style={{ margin: '4px 0 0', fontSize: 11, fontWeight: 600, color: tone.color, lineHeight: 1.35 }}>
                  {row.label}
                </p>
              </div>
            )
          })}
        </div>
      </section>

      <section>
        <p style={{ margin: '0 0 12px', fontSize: 12, letterSpacing: 0, color: 'var(--text-muted)', fontWeight: 500 }}>
          Offer / SOW
        </p>
        <div style={{ display: 'grid', gap: 8 }}>
          {PAID_CON_LEVEL_GUIDE.map((row) => {
            const tone = statusTone(row.level)
            return (
              <div key={row.level} className="paid-con-level" style={{
                display: 'grid',
                gap: 10,
                alignItems: 'start',
                padding: '14px 16px',
                background: 'var(--bg-surface)',
                borderRadius: 12,
                border: '1px solid var(--border-subtle)',
              }}>
                <div>
                  <span style={{
                    fontSize: 12, fontWeight: 600, color: tone.color, background: tone.background,
                    padding: '4px 8px', borderRadius: 8, display: 'inline-block',
                  }}>{row.level.replace('Level ', 'L')}</span>
                </div>
                <p style={{ margin: 0, fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>{row.offer_sow}</p>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--accent-primary)', lineHeight: 1.5 }}>{row.reason}</p>
              </div>
            )
          })}
        </div>
      </section>

      <section>
        <p style={{ margin: '0 0 12px', fontSize: 12, letterSpacing: 0, color: 'var(--text-muted)', fontWeight: 500 }}>
          Rumus
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 12 }}>
          {FORMULAS.map((block) => (
            <div key={block.title} style={{ padding: '16px 18px', background: 'var(--bg-surface)', borderRadius: 12, border: '1px solid var(--border-subtle)' }}>
              <p style={{ margin: '0 0 10px', fontWeight: 600, fontSize: 14 }}>{block.title}</p>
              <ol style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)', fontSize: 13, lineHeight: 1.55 }}>
                {block.steps.map((step) => <li key={step} style={{ marginBottom: 4 }}>{step}</li>)}
              </ol>
            </div>
          ))}
        </div>
      </section>

      <p style={{ margin: 0, fontSize: 12, color: 'var(--accent-primary)', lineHeight: 1.55 }}>
        {PAID_CON_BENCHMARK_NOTE}
      </p>
    </div>
  )
}

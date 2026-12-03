'use client'
import { Building2, Handshake, Send, Scissors } from 'lucide-react'
import { SUSI_SHEETS } from '../../lib/susi/constants'
import ReportNav from '../../components/ReportNav'

const ICONS = {
  mcn: Building2,
  reach_out: Send,
  clipper: Scissors,
  paid_con: Handshake,
}

export default function SusiNav({ activeSheet }) {
  return (
    <ReportNav
      tabs={SUSI_SHEETS.map((tab) => ({
        href: tab.href,
        label: tab.label,
        icon: ICONS[tab.id],
        color: 'var(--text-muted)',
        active: tab.id === activeSheet,
      }))}
    />
  )
}

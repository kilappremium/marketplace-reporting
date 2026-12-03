'use client'
import { Inbox } from 'lucide-react'
import { EmptyState, ui } from '../../components/ui'

export default function AffiliateEmpty({ title, subtitle }) {
  return (
    <div className="ds-page" style={{ ...ui.page, padding: '4px 4px 40px' }}>
      <EmptyState
        icon={Inbox}
        title={title || 'Belum ada data'}
        sub={subtitle || 'Data untuk menu ini belum tersedia'}
      />
    </div>
  )
}

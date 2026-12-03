'use client'
import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { SUSI_SHEETS } from '../../../lib/susi/constants'
import SusiTrackerBoard from '../SusiTrackerBoard'

function TrackerBoard() {
  const searchParams = useSearchParams()
  const tab = searchParams.get('tab')
  const sheet = SUSI_SHEETS.some((row) => row.id === tab) ? tab : 'mcn'
  return <SusiTrackerBoard sheet={sheet} />
}

export default function TrackerAffiliatePage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Memuat tracker...</div>}>
      <TrackerBoard />
    </Suspense>
  )
}

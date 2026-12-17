'use client'
import { useState } from 'react'
import SheetBoard from '../../SheetBoard'
import { FilterPill, FilterSegGroup } from '../../../../components/dashboard/filter-toolbar'

const SHEETS = [
  { id: 'template', label: 'Template' },
  { id: 'resource', label: 'Resource' },
  { id: 'schedule', label: 'Jadwal' },
]

export default function Page() {
  const [sheet, setSheet] = useState('template')
  return (
    <>
      <div style={{ marginBottom: 8 }}>
        <FilterSegGroup id="aff-settings-sheet" label="Sheet pengaturan">
          {SHEETS.map((item) => (
            <FilterPill key={item.id} active={sheet === item.id} onClick={() => setSheet(item.id)}>
              {item.label}
            </FilterPill>
          ))}
        </FilterSegGroup>
      </div>
      <SheetBoard sheet={sheet} />
    </>
  )
}

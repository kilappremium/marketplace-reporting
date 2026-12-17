'use client'
import SheetBoard from '../../SheetBoard'
import { CREATOR_TABS } from '../../../../lib/affiliate-shopee/sheet-tabs'

export default function Page() {
  return <SheetBoard sheet="seeding" tabs={CREATOR_TABS} />
}

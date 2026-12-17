'use client'
import SheetBoard from '../../SheetBoard'
import { CREATOR_TABS } from '../../../../lib/affiliate-shopee/sheet-tabs'

export default function Page() {
  return <SheetBoard sheet="recovery" tabs={CREATOR_TABS} />
}

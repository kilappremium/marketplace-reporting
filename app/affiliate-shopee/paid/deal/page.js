'use client'
import SheetBoard from '../../SheetBoard'
import { PAID_TABS } from '../../../../lib/affiliate-shopee/sheet-tabs'

export default function Page() {
  return <SheetBoard sheet="paid_deal" tabs={PAID_TABS} />
}

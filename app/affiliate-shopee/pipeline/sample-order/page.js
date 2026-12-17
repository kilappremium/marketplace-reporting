'use client'
import SheetBoard from '../../SheetBoard'
import { PIPELINE_TABS } from '../../../../lib/affiliate-shopee/sheet-tabs'

export default function Page() {
  return <SheetBoard sheet="sample" tabs={PIPELINE_TABS} />
}

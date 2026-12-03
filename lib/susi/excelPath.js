import { existsSync } from 'fs'
import { join } from 'path'

export const SUSI_EXCEL_FILENAME = 'TRACKER KILAP SHOPEE - SUSI.xlsx'

const CANDIDATES = [
  join(process.cwd(), 'data', SUSI_EXCEL_FILENAME),
  '/root/.cursor/projects/var-www-marketplace-reporting/uploads/02711a4f-7c97-4d6b-bea1-26a8d9df062b/TRACKER KILAP SHOPEE - SUSI.xlsx',
]

export function susiExcelPath() {
  return CANDIDATES.find((path) => existsSync(path)) || CANDIDATES[0]
}

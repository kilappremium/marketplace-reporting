import { redirect } from 'next/navigation'

export default function TrackerPaidConRedirectPage() {
  redirect('/affiliate/tracker?tab=paid_con')
}

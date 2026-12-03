import { redirect } from 'next/navigation'

export default function TrackerReachOutRedirectPage() {
  redirect('/affiliate/tracker?tab=reach_out')
}

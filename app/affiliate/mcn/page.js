import { redirect } from 'next/navigation'

export default function TrackerMcnRedirectPage() {
  redirect('/affiliate/tracker?tab=mcn')
}

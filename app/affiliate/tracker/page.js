import { redirect } from 'next/navigation'

const TAB = {
  mcn: '/affiliate-shopee/partner?tipe=mcn',
  clipper: '/affiliate-shopee/partner?tipe=clipper',
  reach_out: '/affiliate-shopee/pipeline/reach-out',
  paid_con: '/affiliate-shopee/paid/evaluasi',
}

export default async function OldTrackerRedirect({ searchParams }) {
  const params = await searchParams
  redirect(TAB[params?.tab] || '/affiliate-shopee/overview')
}

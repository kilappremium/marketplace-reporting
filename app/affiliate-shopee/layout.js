import AffiliateShopeeNav from './AffiliateShopeeNav'
import './affiliate-shopee.css'

export default function AffiliateShopeeLayout({ children }) {
  return (
    <div className="ds-page aff-page">
      <AffiliateShopeeNav />
      {children}
    </div>
  )
}

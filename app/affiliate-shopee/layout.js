import AffiliateShopeeNav from './AffiliateShopeeNav'

export default function AffiliateShopeeLayout({ children }) {
  return (
    <div className="ds-page" style={{ padding: '20px 24px 40px', maxWidth: 1400, margin: '0 auto' }}>
      <AffiliateShopeeNav />
      {children}
    </div>
  )
}

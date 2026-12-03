export default function TiktokShopLiveLayout({ children }) {
  return (
    <>
      <link rel="preconnect" href="https://www.tiktok.com" />
      <link rel="dns-prefetch" href="https://www.tiktok.com" />
      <link rel="preconnect" href="https://pull-hls-l1-sg01.tiktokcdn.com" />
      <link rel="preconnect" href="https://cdn.jsdelivr.net" />
      <link rel="preconnect" href="https://pull-f5-sg01.tiktokcdn.com" />
      {children}
    </>
  )
}

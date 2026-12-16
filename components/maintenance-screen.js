'use client'

import { DEFAULT_VERSION } from '../lib/appVersion'

export default function MaintenanceScreen({ version = DEFAULT_VERSION, brandName = 'KILAP' }) {
  return (
    <main className="maintenance-screen">
      <div className="maintenance-card">
        <img
          src="/maintenance-fun.jpg"
          alt=""
          className="maintenance-art"
          width={640}
          height={480}
        />
        <p className="maintenance-kicker">{brandName}</p>
        <h1 className="maintenance-title text-page-title">Sedang Maintenance</h1>
        <p className="maintenance-copy">
          Dashboard lagi istirahat sejenak. Tim sedang audit report, rapikan bug,
          dan sync data biar semuanya kembali mulus.
        </p>
        <p className="maintenance-version tabular-nums">Versi {version}</p>
      </div>
    </main>
  )
}

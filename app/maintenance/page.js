'use client'

import { useEffect, useState } from 'react'
import MaintenanceScreen from '../../components/maintenance-screen'

export default function MaintenancePage() {
  const [version, setVersion] = useState('1.0.0')
  const [brandName, setBrandName] = useState('KILAP')

  useEffect(() => {
    fetch('/api/release', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json?.version) setVersion(json.version)
      })
      .catch(() => {})
    fetch('/api/branding', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json?.name) setBrandName(json.name)
      })
      .catch(() => {})
  }, [])

  return <MaintenanceScreen version={version} brandName={brandName} />
}

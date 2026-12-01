'use client'
import { memo, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Volume2, VolumeX } from 'lucide-react'
import {
  TIKTOK_SHOP_ACCOUNTS,
  currentRosterShift,
  hostsOnDuty,
  mergeHostOverrides,
} from '../../lib/tiktokShopLiveRoster'
import { fetchLivestreamRows, invalidateLivestreamCache } from '../../lib/livestream'
import { syncLivestreamForm } from '../../lib/autoSync'
import LiveNav from './LiveNav'
import { ui } from '../../components/ui'

const LIVE_POLL_MS = 20_000
const STREAM_POLL_MS = 15_000
const DUTY_POLL_MS = 60_000
const LIVE_CACHE_KEY = 'tiktok-shop-live-now'
const HLS_CDNS = [
  'https://cdn.jsdelivr.net/npm/hls.js@1.5.18/dist/hls.min.js',
  'https://unpkg.com/hls.js@1.5.18/dist/hls.min.js',
]
const MPEGTS_CDNS = [
  'https://cdn.jsdelivr.net/npm/mpegts.js@1.7.3/dist/mpegts.min.js',
  'https://unpkg.com/mpegts.js@1.7.3/dist/mpegts.min.js',
]

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.onload = resolve
    script.onerror = reject
    document.head.appendChild(script)
  })
}

function loadLibrary(globalName, urls) {
  if (typeof window !== 'undefined' && window[globalName]) return Promise.resolve(window[globalName])
  const key = `_load_${globalName}`
  if (loadLibrary[key]) return loadLibrary[key]
  loadLibrary[key] = (async () => {
    for (const src of urls) {
      try {
        await loadScript(src)
        if (window[globalName]) return window[globalName]
      } catch {
        /* coba CDN berikutnya */
      }
    }
    throw new Error(`Player ${globalName} gagal dimuat`)
  })()
  return loadLibrary[key]
}

function loadHls() {
  return loadLibrary('Hls', HLS_CDNS)
}

function loadMpegts() {
  return loadLibrary('mpegts', MPEGTS_CDNS)
}
const fmt = (n) => (!n && n !== 0) ? '—' : Number(n).toLocaleString('id-ID')
const fmtRp = (n) => (!n && n !== 0) ? '—' : 'Rp ' + Number(n).toLocaleString('id-ID')
const fmtPct = (n) => (!n && n !== 0) ? '—' : Number(n).toFixed(2) + '%'

function formatClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function elapsedSeconds(live, now) {
  const start = Number(live?.startTime) || 0
  if (start > 0) return Math.max(0, Math.floor(now / 1000) - start)
  return Number(live?.durationSeconds) || 0
}

function handleOf(live) {
  return String(live?.username || live?.host || '').trim().replace(/^@/, '')
}

function watchUrlOf(live) {
  if (live?.watchUrl) return live.watchUrl
  const host = handleOf(live)
  return host ? `https://www.tiktok.com/@${host}/live` : ''
}

function workbenchUrlOf(live) {
  if (live?.workbenchUrl) return live.workbenchUrl
  const roomId = String(live?.roomId || '').trim()
  return roomId
    ? `https://shop.tiktok.com/workbench/live/overview?room_id=${roomId}&region=ID`
    : ''
}

function shortShift(shift) {
  const text = String(shift?.key || '')
  if (!text) return ''
  const slot = text.match(/Shift\s+\d/)?.[0] || ''
  const hours = text.match(/\(([^)]+)\)/)?.[1] || ''
  const room = /bawah/i.test(text) ? 'Bawah' : 'Official'
  return [room, slot, hours].filter(Boolean).join(' · ')
}

function previewLive(username) {
  return {
    marker: `preview:${username}`,
    username,
    host: username,
    title: '',
    pending: true,
    gmv: null,
    orders: null,
    viewers: null,
    ctr: null,
    clicks: null,
    likes: null,
    startTime: 0,
    watchUrl: `https://www.tiktok.com/@${username}/live`,
  }
}

function cardsFromLives(lives) {
  const byUser = new Map((lives || []).map((row) => [handleOf(row).toLowerCase(), row]))
  return TIKTOK_SHOP_ACCOUNTS.map((account) => {
    const live = byUser.get(account.key.toLowerCase())
    return live ? { ...live, pending: false } : previewLive(account.key)
  })
}

const STICKY_OFFLINE_POLLS = 3

function mediaPath(url) {
  return String(url || '').split('?')[0]
}

function playbackKey(stream) {
  if (!stream?.live) return ''
  const hls = mediaPath(stream.hls)
  const flv = mediaPath(stream.flv)
  if (!hls && !flv) return ''
  return [String(stream.streamId || ''), hls, flv, stream.preferFlv ? 'flv' : 'hls'].join('|')
}

function mergeLiveStreams(prev, rows, misses) {
  const next = { ...prev }
  let changed = false
  for (const row of rows || []) {
    const key = String(row?.username || '').toLowerCase()
    if (!key) continue
    const old = prev[key]
    const incomingPlay = playbackKey(row)
    const oldPlay = playbackKey(old)
    if (incomingPlay) {
      misses[key] = 0
      if (oldPlay === incomingPlay) {
        if (old.hls === row.hls && old.flv === row.flv && old.cover === row.cover) continue
        next[key] = {
          ...old,
          hls: row.hls,
          flv: row.flv,
          cover: row.cover,
          viewers: row.viewers,
          title: row.title,
        }
        changed = true
        continue
      }
      next[key] = row
      changed = true
      continue
    }
    if (oldPlay) {
      misses[key] = (misses[key] || 0) + 1
      if (misses[key] < STICKY_OFFLINE_POLLS) continue
    }
    if (old !== row) {
      next[key] = row
      changed = true
    }
  }
  return changed ? next : prev
}

function readCachedLives() {
  if (typeof window === 'undefined') return null
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(LIVE_CACHE_KEY) || 'null')
    if (!Array.isArray(parsed?.lives) || !parsed.lives.length) return null
    return parsed
  } catch {
    return null
  }
}

function writeCachedLives(lives, updatedAt) {
  try {
    window.sessionStorage.setItem(LIVE_CACHE_KEY, JSON.stringify({ lives, updatedAt }))
  } catch {
    /* ignore quota */
  }
}

const LivePreview = memo(function LivePreview({
  live,
  stream,
  index = 0,
  muted = true,
  onMute,
  onUnmute,
}) {
  const videoRef = useRef(null)
  const hlsRef = useRef(null)
  const flvRef = useRef(null)
  const watchUrl = watchUrlOf(live)
  const hlsUrl = stream?.hls || ''
  const flvUrl = stream?.flv || ''
  const playKey = playbackKey(stream)
  const cover = stream?.cover || ''
  const isLive = Boolean(playKey)
  const preferFlv = Boolean(stream?.preferFlv && flvUrl)
  const hlsUrlRef = useRef(hlsUrl)
  const flvUrlRef = useRef(flvUrl)
  hlsUrlRef.current = hlsUrl
  flvUrlRef.current = flvUrl

  useEffect(() => {
    const video = videoRef.current
    if (!video || !isLive) return undefined
    let cancelled = false

    function destroyPlayers() {
      hlsRef.current?.destroy()
      hlsRef.current = null
      try { flvRef.current?.pause() } catch { /* ignore */ }
      try { flvRef.current?.unload() } catch { /* ignore */ }
      try { flvRef.current?.detachMediaElement() } catch { /* ignore */ }
      try { flvRef.current?.destroy() } catch { /* ignore */ }
      flvRef.current = null
    }

    async function playFlv(url) {
      const mpegts = await loadMpegts()
      if (cancelled || !mpegts?.getFeatureList?.().mseLivePlayback) return false
      destroyPlayers()
      const player = mpegts.createPlayer({
        type: 'flv',
        isLive: true,
        url,
        cors: true,
        withCredentials: false,
      }, {
        enableWorker: false,
        enableStashBuffer: true,
        stashInitialSize: 128,
        liveBufferLatencyChasing: true,
      })
      flvRef.current = player
      player.attachMediaElement(video)
      player.load()
      await player.play().catch(() => video.play().catch(() => {}))
      return true
    }

    async function playHls(url) {
      const Hls = await loadHls().catch(() => null)
      if (cancelled) return false
      if (Hls?.isSupported()) {
        destroyPlayers()
        const hls = new Hls({
          enableWorker: false,
          lowLatencyMode: false,
          capLevelToPlayerSize: true,
          maxBufferLength: 10,
          liveSyncDurationCount: 5,
        })
        hlsRef.current = hls
        hls.loadSource(url)
        hls.attachMedia(video)
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          video.play().catch(() => {})
        })
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data?.fatal || cancelled) return
          if (flvUrlRef.current) {
            playFlv(flvUrlRef.current).catch(() => {})
            return
          }
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad()
          else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError()
        })
        return true
      }
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = url
        await video.play().catch(() => {})
        return true
      }
      return false
    }

    async function attach() {
      if (index) await new Promise((resolve) => setTimeout(resolve, index * 280))
      if (cancelled || !videoRef.current) return
      try {
        if (preferFlv) {
          if (await playFlv(flvUrlRef.current)) return
        }
        if (hlsUrlRef.current) {
          if (await playHls(hlsUrlRef.current)) return
        }
        if (flvUrlRef.current) await playFlv(flvUrlRef.current)
      } catch {
        /* poster tetap tampil */
      }
    }

    attach()
    return () => {
      cancelled = true
      destroyPlayers()
      video.removeAttribute('src')
      video.load()
    }
  }, [playKey, isLive, index, preferFlv])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = muted
    if (!muted) video.play().catch(() => {})
  }, [muted])

  return (
    <div className="live-frame">
      {isLive ? (
        <video
          ref={videoRef}
          className="live-video"
          autoPlay
          muted
          playsInline
          crossOrigin="anonymous"
          poster={cover || undefined}
          controls={false}
        />
      ) : cover ? (
        <img className="live-poster" src={cover} alt="" />
      ) : (
        <div className="live-empty">Menyiapkan live…</div>
      )}
      {isLive ? <span className="live-badge">LIVE</span> : null}
      {isLive ? (
        <div className="live-audio" role="group" aria-label="Suara live">
          <button
            type="button"
            className={`live-audio-btn${!muted ? ' is-active' : ''}`}
            aria-pressed={!muted}
            onClick={onUnmute}
          >
            <Volume2 size={14} />
            Unmute
          </button>
          <button
            type="button"
            className={`live-audio-btn${muted ? ' is-active' : ''}`}
            aria-pressed={muted}
            onClick={onMute}
          >
            <VolumeX size={14} />
            Mute
          </button>
        </div>
      ) : null}
      {watchUrl ? (
        <a className="live-open" href={watchUrl} target="_blank" rel="noreferrer">
          {isLive ? 'Buka di TikTok' : (stream && stream.live === false ? 'Tidak sedang live' : 'Buka di TikTok')}
        </a>
      ) : null}
    </div>
  )
})

export default function TiktokShopLiveNowBoard() {
  const cached = useRef(null)
  if (cached.current === null) cached.current = readCachedLives()
  const [liveNow, setLiveNow] = useState(() => cardsFromLives(cached.current?.lives))
  const [liveLoading, setLiveLoading] = useState(() => !cached.current)
  const [liveMsg, setLiveMsg] = useState('')
  const [liveUpdatedAt, setLiveUpdatedAt] = useState(() => cached.current?.updatedAt || '')
  const [now, setNow] = useState(() => Date.now())
  const [dutyOverrides, setDutyOverrides] = useState(() => mergeHostOverrides([]))
  const [streams, setStreams] = useState({})
  const [unmutedAccount, setUnmutedAccount] = useState('')
  const liveRequest = useRef(0)
  const liveBusy = useRef(false)
  const streamMisses = useRef({})

  async function loadDutyHosts({ force = false } = {}) {
    try {
      await syncLivestreamForm({ force }).catch(() => {})
      invalidateLivestreamCache()
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
      const rows = await fetchLivestreamRows({
        platform: 'Tiktok',
        gte: today,
        lte: today,
        select: 'tanggal,nama_host,brand,jadwal_sesi,created_at',
        force: true,
      })
      setDutyOverrides(mergeHostOverrides(rows || []))
    } catch {
      /* jadwal tetap dipakai kalau laporan harian belum masuk */
    }
  }

  async function fetchLiveNow({ silent = false } = {}) {
    if (silent && liveBusy.current) return
    const requestId = liveRequest.current + 1
    liveRequest.current = requestId
    liveBusy.current = true
    if (!silent) setLiveLoading(true)
    try {
      const res = await fetch('/api/tiktok-shop-live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ mode: 'live' }),
      })
      const data = await res.json()
      if (requestId !== liveRequest.current) return
      if (!res.ok) throw new Error(data.error || 'Gagal menarik live realtime')
      const lives = data.lives || []
      setLiveNow(cardsFromLives(lives))
      setLiveUpdatedAt(data.updatedAt || new Date().toISOString())
      setLiveMsg(data.message || '')
      if (lives.length) writeCachedLives(lives, data.updatedAt || new Date().toISOString())
    } catch (error) {
      if (requestId === liveRequest.current) setLiveMsg(error.message)
    } finally {
      if (requestId === liveRequest.current) {
        liveBusy.current = false
        setLiveLoading(false)
      }
    }
  }

  async function fetchStreams() {
    try {
      const res = await fetch('/api/tiktok-shop-live-stream', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Gagal memuat stream live')
      setStreams((prev) => mergeLiveStreams(prev, data.streams || [], streamMisses.current))
    } catch {
      /* kartu tetap tampil; player pakai cover/fallback */
    }
  }

  useEffect(() => {
    fetchLiveNow({ silent: Boolean(cached.current) })
    fetchStreams()
    loadDutyHosts({ force: true })
  }, [])

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)
    const poll = setInterval(() => {
      if (document.visibilityState === 'hidden') return
      fetchLiveNow({ silent: true })
    }, LIVE_POLL_MS)
    const streamPoll = setInterval(() => {
      if (document.visibilityState === 'hidden') return
      fetchStreams()
    }, STREAM_POLL_MS)
    const duty = setInterval(() => {
      if (document.visibilityState === 'hidden') return
      loadDutyHosts({ force: true })
    }, DUTY_POLL_MS)
    return () => {
      clearInterval(tick)
      clearInterval(poll)
      clearInterval(streamPoll)
      clearInterval(duty)
    }
  }, [])

  const liveUpdatedLabel = liveUpdatedAt
    ? new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(liveUpdatedAt))
    : ''
  const liveCount = Object.values(streams).filter((row) => row.live).length

  return (
    <div className="ds-page">
      <LiveNav />
      <style>{`
        .live-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          align-items: start;
        }
        .live-card {
          min-width: 0;
          padding: 12px;
        }
        .live-frame {
          position: relative;
          width: min(100%, 320px);
          aspect-ratio: 9 / 16;
          margin: 0 auto 12px;
          background: #0B0B0F; /* player chrome, not brand */
          border-radius: 14px;
          overflow: hidden;
        }
        .live-frame iframe,
        .live-frame .live-video,
        .live-frame .live-poster,
        .live-frame .live-empty {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          border: 0;
          background: #000;
          object-fit: cover;
        }
        .live-frame .live-empty {
          display: grid;
          place-items: center;
          color: var(--brand-soft);
          font-size: 12px;
          font-weight: 600;
        }
        .live-badge {
          position: absolute;
          top: 10px;
          left: 10px;
          z-index: 2;
          background: var(--status-danger);
          color: var(--text-inverse);
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.08em;
          border-radius: 999px;
          padding: 4px 8px;
        }
        .live-audio {
          position: absolute;
          left: 10px;
          bottom: 10px;
          z-index: 2;
          display: inline-flex;
          gap: 4px;
          padding: 3px;
          border-radius: 999px;
          background: rgba(37, 10, 51, 0.78);
        }
        .live-audio-btn {
          appearance: none;
          border: 0;
          background: transparent;
          color: var(--kilap-purple-background);
          font: inherit;
          font-size: 11px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          border-radius: 999px;
          padding: 6px 8px;
          cursor: pointer;
        }
        .live-audio-btn.is-active {
          background: var(--bg-widget);
          color: var(--text-primary);
        }
        .live-open {
          position: absolute;
          right: 10px;
          bottom: 10px;
          z-index: 2;
          font-size: 11px;
          font-weight: 700;
          color: #fff;
          text-decoration: none;
          background: rgba(37, 10, 51, 0.72);
          border-radius: 999px;
          padding: 6px 10px;
        }
        .live-actions {
          display: flex;
          gap: 8px;
          margin-top: 12px;
        }
        .live-actions a, .live-actions button {
          flex: 1;
          text-align: center;
          text-decoration: none;
          border-radius: 999px;
          padding: 8px 10px;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }
        @media (max-width: 1279px) {
          .live-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 767px) {
          .live-grid { grid-template-columns: minmax(0, 1fr); }
          .live-frame { width: min(100%, 360px); }
        }
      `}</style>
      <div className="glass-box" style={{ padding: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 14, alignItems: 'center' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{
                width: 8,
                height: 8,
                borderRadius: 99,
                background: liveCount ? 'var(--status-negative)' : 'var(--border-default)',
              }} />
              <p style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Live realtime</p>
              <span style={{
                fontSize: 11,
                fontWeight: 700,
                color: liveCount ? 'var(--status-negative)' : ui.muted,
                background: liveCount ? 'var(--status-negative-bg)' : 'var(--bg-elevated)',
                borderRadius: 999,
                padding: '3px 8px',
              }}>
                {liveCount} on-air
              </span>
            </div>
            {liveUpdatedLabel ? (
              <p style={{ margin: '4px 0 0', fontSize: 12, color: ui.muted }}>
                {liveUpdatedLabel} WIB
              </p>
            ) : null}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href="/livestream/tiktok-shop" style={{
              padding: '8px 14px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              border: '1px solid var(--border-default)',
              color: ui.ink,
              textDecoration: 'none',
              background: 'var(--bg-surface)',
            }}>
              Data omzet
            </Link>
            <button type="button" onClick={() => { fetchLiveNow(); loadDutyHosts({ force: true }) }} disabled={liveLoading} style={{
              padding: '8px 14px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              cursor: liveLoading ? 'default' : 'pointer',
              border: '1px solid var(--status-negative)',
              background: 'var(--bg-surface)',
              color: liveLoading ? 'var(--accent-primary)' : 'var(--status-negative)',
            }}>
              {liveLoading ? 'Memuat...' : 'Refresh'}
            </button>
          </div>
        </div>

        {liveMsg && !liveNow.length && !liveLoading ? (
          <p style={{ margin: 0, fontSize: 13, color: ui.muted }}>{liveMsg}</p>
        ) : (
          <div className="live-grid">
            {TIKTOK_SHOP_ACCOUNTS.map((acc, index) => {
              const account = acc.key
              const live = liveNow.find((row) => handleOf(row).toLowerCase() === account.toLowerCase())
                || previewLive(account)
              const shiftNow = currentRosterShift(account, Math.floor(now / 1000))
              const duty = hostsOnDuty(account, Math.floor(now / 1000), dutyOverrides)
              const hostNow = duty.join(' & ')
              const watchUrl = watchUrlOf(live)
              const workbenchUrl = workbenchUrlOf(live)
              const pending = Boolean(live.pending)
              return (
                <article key={account} className="live-card">
                  <LivePreview
                    live={live}
                    stream={streams[account.toLowerCase()]}
                    index={index}
                    muted={unmutedAccount !== account}
                    onMute={() => setUnmutedAccount('')}
                    onUnmute={() => setUnmutedAccount(account)}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                    <p style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{account}</p>
                    <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--status-negative)', fontVariantNumeric: 'tabular-nums' }}>
                      {pending ? '—' : formatClock(elapsedSeconds(live, now))}
                    </span>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: 13, fontWeight: 700, color: 'var(--status-negative)' }}>
                    {hostNow ? `Host ${hostNow}` : 'Host belum terjadwal'}
                  </p>
                  <p style={{ margin: '2px 0 0', fontSize: 12, color: ui.muted, lineHeight: 1.4 }}>
                    {[live.title, shortShift(shiftNow)].filter(Boolean).join(' · ') || 'Live TikTok Shop'}
                  </p>
                  <div className="live-stats" style={{ marginTop: 12 }}>
                    {[
                      { label: 'GMV', value: pending ? '—' : fmtRp(live.gmv) },
                      { label: 'Pesanan', value: pending ? '—' : fmt(live.orders) },
                      { label: 'Penonton', value: pending ? '—' : fmt(live.viewers) },
                    ].map((metric) => (
                      <div key={metric.label}>
                        <p style={{ margin: 0, fontSize: 10, color: ui.muted, fontWeight: 600 }}>{metric.label}</p>
                        <p style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 800 }}>{metric.value}</p>
                      </div>
                    ))}
                  </div>
                  <p style={{ margin: '8px 0 0', fontSize: 12, color: ui.muted }}>
                    {pending
                      ? 'Mengambil GMV, CTR, dan like...'
                      : `CTR ${fmtPct(live.ctr)} · klik ${fmt(live.clicks)} · like ${fmt(live.likes)}`}
                  </p>
                  <div className="live-actions">
                    {watchUrl ? (
                      <a href={watchUrl} target="_blank" rel="noreferrer" style={{ border: '1px solid var(--border-default)', color: ui.ink, background: 'var(--bg-surface)' }}>
                        TikTok
                      </a>
                    ) : null}
                    {workbenchUrl ? (
                      <a href={workbenchUrl} target="_blank" rel="noreferrer" style={{ border: 0, color: 'var(--primary-foreground)', background: ui.accentGrad }}>
                        Seller Center
                      </a>
                    ) : null}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

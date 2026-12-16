'use client'
import { memo, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react'
import {
  TIKTOK_SHOP_ACCOUNTS,
  currentRosterShift,
  hostsOnDuty,
  mergeHostOverrides,
  shortShiftLabel,
  wibDateOf,
} from '../../lib/tiktokShopLiveRoster'
import {
  dailyReportHost,
  fetchLivestreamRows,
  invalidateLivestreamCache,
  shopeeShiftAt,
} from '../../lib/livestream'
import { syncLivestreamForm } from '../../lib/autoSync'
import LiveNav from './LiveNav'
import ChannelLogo from '../../components/ChannelLogo'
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

function isShopeeLive(live) {
  return String(live?.platform || '').toLowerCase() === 'shopee' || Boolean(live?.sessionId)
}

function cardKeyOf(live) {
  if (isShopeeLive(live)) return `shopee:${live.sessionId || live.marker || handleOf(live)}`
  return handleOf(live).toLowerCase()
}

function watchUrlOf(live) {
  if (live?.watchUrl) return live.watchUrl
  if (isShopeeLive(live) && live?.sessionId) {
    return `https://live.shopee.co.id/share?from=live&session=${live.sessionId}`
  }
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

function sessionLabel(shiftKey) {
  const text = String(shiftKey || '')
  if (!text) return ''
  const labeled = shortShiftLabel(text)
  if (/bawah/i.test(text)) return labeled.startsWith('Bawah') ? labeled : `Bawah ${labeled}`
  if (labeled && labeled !== text) return `Official · ${labeled}`
  const slot = text.match(/Shift\s+\d/)?.[0] || ''
  const hours = text.match(/\(([^)]+)\)/)?.[1] || ''
  const room = /bawah/i.test(text) ? 'Bawah' : 'Official'
  return [room, slot, hours].filter(Boolean).join(' · ')
}

function sessionCaption(shiftKey, officer) {
  const shift = sessionLabel(shiftKey)
  const name = String(officer || '').trim()
  if (!shift && !name) return 'Di luar jam sesi'
  if (!shift) return name
  return name ? `${name} · ${shift}` : shift
}

function addWibDays(iso, days) {
  const date = new Date(`${iso}T12:00:00+07:00`)
  date.setDate(date.getDate() + days)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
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

function cardsFromLives(tiktokLives = [], shopeeLives = []) {
  const byUser = new Map(
    (tiktokLives || [])
      .filter((row) => !isShopeeLive(row))
      .map((row) => [handleOf(row).toLowerCase(), row]),
  )
  const tiktokCards = TIKTOK_SHOP_ACCOUNTS.map((account) => {
    const live = byUser.get(account.key.toLowerCase())
    return live ? { ...live, platform: 'TikTok', pending: false } : previewLive(account.key)
  })
  const shopeeCards = (shopeeLives || [])
    .filter((row) => isShopeeLive(row) || row?.sessionId)
    .map((row) => ({ ...row, platform: 'Shopee', pending: false }))
  return [...tiktokCards, ...shopeeCards]
}

function shopeeStreamFromLive(live) {
  if (!live?.flv && !live?.hls) return null
  return {
    username: cardKeyOf(live),
    live: true,
    hls: live.hls || '',
    flv: live.flv || '',
    preferFlv: Boolean(live.preferFlv || live.flv),
    cover: live.cover || '',
    title: live.title || '',
    viewers: live.viewers,
  }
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
    if (Array.isArray(parsed?.tiktok) || Array.isArray(parsed?.shopee)) {
      return {
        tiktok: parsed.tiktok || [],
        shopee: parsed.shopee || [],
        updatedAt: parsed.updatedAt || '',
      }
    }
    if (!Array.isArray(parsed?.lives) || !parsed.lives.length) return null
    return {
      tiktok: parsed.lives.filter((row) => !isShopeeLive(row)),
      shopee: parsed.lives.filter((row) => isShopeeLive(row)),
      updatedAt: parsed.updatedAt || '',
    }
  } catch {
    return null
  }
}

function writeCachedLives(tiktok, shopee, updatedAt) {
  try {
    window.sessionStorage.setItem(LIVE_CACHE_KEY, JSON.stringify({ tiktok, shopee, updatedAt }))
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
  const frameRef = useRef(null)
  const videoRef = useRef(null)
  const hlsRef = useRef(null)
  const flvRef = useRef(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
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

  useEffect(() => {
    const frame = frameRef.current
    const video = videoRef.current
    function sync() {
      const active = document.fullscreenElement || document.webkitFullscreenElement
      setIsFullscreen(active === frame || Boolean(video?.webkitDisplayingFullscreen))
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    video?.addEventListener('webkitbeginfullscreen', sync)
    video?.addEventListener('webkitendfullscreen', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
      video?.removeEventListener('webkitbeginfullscreen', sync)
      video?.removeEventListener('webkitendfullscreen', sync)
    }
  }, [isLive])

  async function toggleFullscreen() {
    const frame = frameRef.current
    const video = videoRef.current
    if (!frame) return
    const active = document.fullscreenElement || document.webkitFullscreenElement
    try {
      if (active === frame) {
        if (document.exitFullscreen) await document.exitFullscreen()
        else document.webkitExitFullscreen?.()
        return
      }
      if (active) {
        if (document.exitFullscreen) await document.exitFullscreen()
        else document.webkitExitFullscreen?.()
      }
      if (frame.requestFullscreen) {
        await frame.requestFullscreen()
        return
      }
      if (frame.webkitRequestFullscreen) {
        frame.webkitRequestFullscreen()
        return
      }
      video?.webkitEnterFullscreen?.()
    } catch {
      video?.webkitEnterFullscreen?.()
    }
  }

  return (
    <div ref={frameRef} className="live-frame">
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
      {isLive ? <span className="live-badge">Live</span> : null}
      {isLive ? (
        <div className="live-chrome-btns">
          <button
            type="button"
            className={`live-ctrl-btn${muted ? '' : ' is-on'}`}
            aria-label={muted ? 'Nyalakan suara' : 'Matikan suara'}
            title={muted ? 'Nyalakan suara' : 'Matikan suara'}
            onClick={muted ? onUnmute : onMute}
          >
            {muted
              ? <VolumeX size={16} strokeWidth={1.5} aria-hidden="true" />
              : <Volume2 size={16} strokeWidth={1.5} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={`live-ctrl-btn${isFullscreen ? ' is-on' : ''}`}
            aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            title={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            onClick={toggleFullscreen}
          >
            {isFullscreen
              ? <Minimize2 size={16} strokeWidth={1.5} aria-hidden="true" />
              : <Maximize2 size={16} strokeWidth={1.5} aria-hidden="true" />}
          </button>
        </div>
      ) : null}
      {watchUrl ? (
        <a className="live-open" href={watchUrl} target="_blank" rel="noreferrer">
          {isShopeeLive(live)
            ? 'Shopee'
            : (isLive ? 'TikTok' : (stream && stream.live === false ? 'Offline' : 'TikTok'))}
        </a>
      ) : null}
    </div>
  )
})

export default function TiktokShopLiveNowBoard() {
  const cached = useRef(null)
  if (cached.current === null) cached.current = readCachedLives()
  const [liveNow, setLiveNow] = useState(() => cardsFromLives(cached.current?.tiktok, cached.current?.shopee))
  const [liveLoading, setLiveLoading] = useState(() => !cached.current)
  const [liveMsg, setLiveMsg] = useState('')
  const [liveUpdatedAt, setLiveUpdatedAt] = useState(() => cached.current?.updatedAt || '')
  const [now, setNow] = useState(() => Date.now())
  const [dutyOverrides, setDutyOverrides] = useState(() => mergeHostOverrides([]))
  const [dutyRows, setDutyRows] = useState([])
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
        gte: addWibDays(today, -45),
        lte: today,
        select: 'tanggal,nama_host,brand,jadwal_sesi,platform,created_at,bukti_screenshot',
        force: true,
      })
      setDutyRows(rows || [])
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
      const [tiktokRes, shopeeRes] = await Promise.all([
        fetch('/api/tiktok-shop-live-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ mode: 'live' }),
        }),
        fetch('/api/shopee-live-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ mode: 'live' }),
        }),
      ])
      const tiktokData = await tiktokRes.json().catch(() => ({}))
      const shopeeData = await shopeeRes.json().catch(() => ({}))
      if (requestId !== liveRequest.current) return
      if (!tiktokRes.ok && !shopeeRes.ok) {
        throw new Error(tiktokData.error || shopeeData.error || 'Gagal menarik live realtime')
      }
      const tiktokLives = tiktokRes.ok ? (tiktokData.lives || []) : []
      const shopeeLives = shopeeRes.ok ? (shopeeData.lives || []) : []
      setLiveNow(cardsFromLives(tiktokLives, shopeeLives))
      const updatedAt = shopeeData.updatedAt || tiktokData.updatedAt || new Date().toISOString()
      setLiveUpdatedAt(updatedAt)
      const notes = [
        tiktokRes.ok ? tiktokData.message : tiktokData.error,
        shopeeRes.ok ? shopeeData.message : shopeeData.error,
      ].filter(Boolean)
      setLiveMsg(notes.join(' · '))
      writeCachedLives(tiktokLives, shopeeLives, updatedAt)
      setStreams((prev) => mergeLiveStreams(
        prev,
        shopeeLives.map(shopeeStreamFromLive).filter(Boolean),
        streamMisses.current,
      ))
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
    <div className="ds-page live-now-page">
      <LiveNav />
      <style>{`
        .live-now-page { gap: 10px; }
        .live-now-box { padding: 10px 12px; }
        .live-now-head { margin-bottom: 8px; }
        .live-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
          align-items: start;
        }
        .live-card {
          min-width: 0;
          padding: 8px;
        }
        .live-frame {
          /* player chrome sits on video, so it stays the same in both themes */
          --live-chrome: #0B0B0F;
          --live-ink: #FFFFFF;
          --live-scrim: rgba(37, 10, 51, 0.72);
          --live-scrim-strong: rgba(37, 10, 51, 0.88);
          position: relative;
          width: min(100%, calc(min(42dvh, 300px) * 9 / 16));
          height: min(42dvh, 300px);
          aspect-ratio: 9 / 16;
          margin: 0 auto 8px;
          background: var(--live-chrome);
          border-radius: 12px;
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
          font-size: 11px;
          font-weight: 500;
          letter-spacing: 0;
          border-radius: 8px;
          padding: 4px 8px;
        }
        .live-chrome-btns {
          position: absolute;
          left: 10px;
          bottom: 10px;
          z-index: 2;
          display: flex;
          gap: 6px;
        }
        .live-ctrl-btn {
          appearance: none;
          position: relative;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          padding: 0;
          border: 0;
          border-radius: 8px;
          background: var(--live-scrim);
          color: var(--live-ink);
          cursor: pointer;
          transition: transform var(--motion-duration-press) var(--motion-ease);
        }
        .live-ctrl-btn:hover { background: var(--live-scrim-strong); }
        .live-ctrl-btn:active { transform: scale(0.94); }
        .live-ctrl-btn:focus-visible {
          outline: 2px solid var(--live-ink);
          outline-offset: 2px;
        }
        .live-ctrl-btn.is-on,
        .live-ctrl-btn.is-on:hover {
          background: var(--live-ink);
          color: var(--live-chrome);
        }
        .live-frame:fullscreen,
        .live-frame:-webkit-full-screen {
          width: 100%;
          height: 100%;
          max-width: none;
          max-height: none;
          aspect-ratio: auto;
          margin: 0;
          border-radius: 0;
          background: #000;
        }
        .live-frame:fullscreen .live-video,
        .live-frame:-webkit-full-screen .live-video,
        .live-frame:fullscreen .live-poster,
        .live-frame:-webkit-full-screen .live-poster {
          object-fit: contain;
        }
        .live-open {
          position: absolute;
          right: 10px;
          bottom: 10px;
          z-index: 2;
          display: inline-flex;
          align-items: center;
          height: 28px;
          padding: 0 10px;
          font-size: 11px;
          font-weight: 600;
          color: var(--live-ink);
          text-decoration: none;
          background: var(--live-scrim);
          border-radius: 8px;
        }
        .live-card .live-stats {
          margin-top: 6px;
          gap: 6px;
        }
        .live-card .live-stats p { margin: 0; }
        .live-actions {
          display: flex;
          gap: 6px;
          margin-top: 6px;
        }
        .live-actions a, .live-actions button {
          flex: 1;
          text-align: center;
          text-decoration: none;
          border-radius: 8px;
          padding: 5px 8px;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
        }
        @media (max-width: 1279px) {
          .live-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .live-frame {
            width: min(100%, calc(min(38dvh, 280px) * 9 / 16));
            height: min(38dvh, 280px);
          }
        }
        @media (max-width: 767px) {
          .live-grid { grid-template-columns: minmax(0, 1fr); }
          .live-frame {
            width: min(100%, calc(min(48dvh, 360px) * 9 / 16));
            height: min(48dvh, 360px);
          }
        }
      `}</style>
      <div className="glass-box live-now-box">
        <div className="live-now-head" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{
                width: 8,
                height: 8,
                borderRadius: 99,
                background: liveCount ? 'var(--status-negative)' : 'var(--border-default)',
              }} />
              <p className="text-panel-title" style={{ margin: 0 }}>Live Realtime</p>
              <span style={{
                fontSize: 11,
                fontWeight: 500,
                color: liveCount ? 'var(--status-negative)' : ui.muted,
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
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              border: '1px solid var(--border-default)',
              color: ui.ink,
              textDecoration: 'none',
              background: 'var(--bg-surface)',
            }}>
              Data omzet
            </Link>
            <button type="button" onClick={() => { fetchLiveNow(); loadDutyHosts({ force: true }) }} disabled={liveLoading} style={{
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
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
            {liveNow.map((live, index) => {
              const shopee = isShopeeLive(live)
              const account = shopee ? cardKeyOf(live) : handleOf(live)
              const sessionUnix = Math.floor(now / 1000)
              const sessionDate = wibDateOf(sessionUnix)
              const shiftNow = shopee
                ? shopeeShiftAt(sessionUnix, /bawah|pengkilap|zona/i.test(`${live.host || ''} ${live.username || ''}`))
                : currentRosterShift(account, sessionUnix)
              const shiftKey = shiftNow?.key || ''
              const duty = shopee ? [] : hostsOnDuty(account, sessionUnix, dutyOverrides)
              const sheetHost = shiftKey
                ? dailyReportHost(dutyRows, {
                    platform: shopee ? 'shopee' : 'tiktok',
                    shiftKey,
                    date: sessionDate,
                  })
                : ''
              const hostNow = shopee
                ? sheetHost
                : (duty.join(' & ') || sheetHost)
              const shiftText = sessionCaption(shiftKey, hostNow)
              const watchUrl = watchUrlOf(live)
              const workbenchUrl = shopee ? '' : workbenchUrlOf(live)
              const pending = Boolean(live.pending)
              const streamKey = cardKeyOf(live).toLowerCase()
              return (
                <article key={account} className="live-card">
                  <LivePreview
                    live={live}
                    stream={streams[streamKey] || shopeeStreamFromLive(live)}
                    index={index}
                    muted={unmutedAccount !== account}
                    onMute={() => setUnmutedAccount('')}
                    onUnmute={() => setUnmutedAccount(account)}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <ChannelLogo channel={shopee ? 'Shopee' : 'TikTok'} size={16} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {shopee ? (live.host || 'Shopee Live') : account}
                      </span>
                    </p>
                    <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--status-negative)', fontVariantNumeric: 'tabular-nums' }}>
                      {pending ? '—' : formatClock(elapsedSeconds(live, now))}
                    </span>
                  </div>
                  <p style={{ margin: '2px 0 0', fontSize: 12, fontWeight: 600, color: 'var(--status-negative)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {live.title && live.title !== hostNow
                      ? live.title
                      : (hostNow ? `Host ${hostNow}` : 'Host belum terjadwal')}
                  </p>
                  <p style={{ margin: '1px 0 0', fontSize: 11, color: ui.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {shiftText}
                  </p>
                  <div className="live-stats">
                    {[
                      { label: 'GMV', value: pending ? '—' : fmtRp(live.gmv) },
                      { label: 'Pesanan', value: pending ? '—' : fmt(live.orders) },
                      { label: 'Penonton', value: pending ? '—' : fmt(live.viewers) },
                    ].map((metric) => (
                      <div key={metric.label}>
                        <p style={{ fontSize: 10, color: ui.muted, fontWeight: 500 }}>{metric.label}</p>
                        <p style={{ fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{metric.value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="live-actions">
                    {watchUrl ? (
                      <a href={watchUrl} target="_blank" rel="noreferrer" style={{ border: '1px solid var(--border-default)', color: ui.ink, background: 'var(--bg-surface)' }}>
                        {shopee ? 'Shopee' : 'TikTok'}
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

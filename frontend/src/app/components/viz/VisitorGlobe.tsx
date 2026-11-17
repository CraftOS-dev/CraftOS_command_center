// @ts-nocheck
/**
 * VisitorGlobe — the Mission globe wired to live PostHog visitor data.
 *
 * Fetches unique visitor locations (GeoIP) from GET /xapi/mission/visitors,
 * scales each city into a Globe marker weighted by visitor count, and renders
 * the rotating globe with a caption + top-locations legend. Refreshes every
 * 5 minutes; the backend caches for 15 min so PostHog is never hammered.
 * Degrades to a bare globe with a status line when there is no data.
 */

import { useEffect, useMemo, useState } from 'react'
import { FiMapPin } from 'react-icons/fi'

import { Globe } from './Globe'
import type { GlobeMarker } from './Globe'
import { api } from '../../api'
import type { VisitorMap } from '../../types'

export function VisitorGlobe({ size = 360 }: { size?: number }) {
  const [data, setData] = useState<VisitorMap | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading')

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const d = await api.visitorMap()
        if (!cancelled) {
          setData(d)
          setState('ok')
        }
      } catch {
        if (!cancelled) setState('error')
      }
    }
    load()
    const t = window.setInterval(load, 5 * 60 * 1000)
    return () => {
      cancelled = true
      window.clearInterval(t)
    }
  }, [])

  const raw = data?.markers || []
  // Rebuilt only when the data changes, not on every render.
  const markers: GlobeMarker[] = useMemo(() => {
    const list = data?.markers || []
    const max = list.reduce((m, x) => Math.max(m, x.visitors || 1), 1)
    return list.map((x) => ({
      lat: x.lat,
      lon: x.lon,
      label: x.label,
      weight: Math.min(2.4, 0.7 + 1.5 * Math.sqrt((x.visitors || 1) / max)),
    }))
  }, [data])
  const hasData = markers.length > 0

  let caption: string
  if (state === 'loading') caption = 'Live visitor map — loading…'
  else if (state === 'error') caption = 'Live visitor map — unavailable'
  else if (!hasData) caption = 'Live visitor map — no visitor location data yet'
  else {
    const when = data?.syncedAt ? new Date(data.syncedAt).toLocaleTimeString() : ''
    caption =
      `${(data?.total ?? 0).toLocaleString()} unique visitors · ${markers.length} location${markers.length === 1 ? '' : 's'} · last ${data?.windowDays ?? 30} days` +
      (when ? ` · updated ${when}` : '') +
      (data?.stale ? ' · showing last known' : '')
  }

  const top = raw.slice(0, 5)

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 'var(--space-3)',
        padding: 'var(--space-3) 0',
        height: '100%',
      }}
    >
      <Globe size={size} markers={markers} />

      <div
        style={{
          fontSize: 11,
          textTransform: 'uppercase',
          letterSpacing: 1.2,
          color: 'var(--text-muted)',
          textAlign: 'center',
        }}
      >
        {caption}
      </div>

      {hasData && (
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', justifyContent: 'center', maxWidth: 520 }}>
          {top.map((m, i) => (
            <span
              key={`${m.label}-${m.country}-${i}`}
              title={`${m.label}${m.country ? ', ' + m.country : ''} — ${m.visitors} unique`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 10px',
                borderRadius: 999,
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-primary)',
                fontSize: 'var(--font-size-xs)',
                color: 'var(--text-secondary)',
              }}
            >
              <FiMapPin size={11} style={{ color: 'var(--color-primary)' }} />
              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{m.label || m.country || 'Unknown'}</span>
              <span style={{ color: 'var(--text-muted)' }}>{m.visitors.toLocaleString()}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

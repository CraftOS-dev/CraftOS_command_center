// @ts-nocheck
import { useEffect, useMemo, useState } from 'react'
import { FiActivity, FiSearch } from 'react-icons/fi'

import { Card, EmptyState, Input } from '../ui'
import { FilterPills } from '../common/FilterPills'
import { PageHeader } from '../common/PageHeader'
import { StatusBadge } from '../common/StatusBadge'
import { Sparkline } from '../../charts'
import { api } from '../../api'
import { isSensitiveActivity, usePresentation } from '../../presentation'
import type { ActivityLogEntry } from '../../types'

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'info', label: 'Info' },
  { value: 'success', label: 'Success' },
  { value: 'warning', label: 'Warning' },
  { value: 'error', label: 'Error' },
]

export function Activity() {
  const [allRows, setRows] = useState<ActivityLogEntry[]>([])
  const { on: presenting } = usePresentation()
  const rows = useMemo(() => (presenting ? allRows.filter((r) => !isSensitiveActivity(r.kind)) : allRows), [allRows, presenting])
  const [loading, setLoading] = useState(true)
  const [statusPill, setStatusPill] = useState<string>('all')
  const [actor, setActor] = useState('')
  const [kind, setKind] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listActivity({ limit: 500 }))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
    const t = window.setInterval(load, 20_000)
    return () => window.clearInterval(t)
  }, [])

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (statusPill !== 'all' && r.status !== statusPill) return false
      if (actor && !r.actor.toLowerCase().includes(actor.toLowerCase())) return false
      if (kind && !r.kind.toLowerCase().includes(kind.toLowerCase())) return false
      return true
    })
  }, [rows, statusPill, actor, kind])

  // Event-rate sparkline: count per 5-min bucket for last 4 hours
  const rate = useMemo(() => {
    const buckets = new Array(48).fill(0) // 4h × 12 buckets/hour = 48
    const now = Date.now()
    const cutoff = now - 4 * 3600_000
    rows.forEach((e) => {
      const t = new Date(e.createdAt).getTime()
      if (t < cutoff) return
      const idx = 47 - Math.floor((now - t) / (5 * 60_000))
      if (idx >= 0 && idx < buckets.length) buckets[idx] += 1
    })
    return buckets
  }, [rows])

  // Group consecutive entries by same actor
  const grouped = useMemo(() => {
    const groups: { actor: string; items: ActivityLogEntry[] }[] = []
    filtered.forEach((e) => {
      const last = groups[groups.length - 1]
      if (last && last.actor === e.actor) last.items.push(e)
      else groups.push({ actor: e.actor, items: [e] })
    })
    return groups
  }, [filtered])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader title="Activity" subtitle="Every action by users + CraftBot agents. Refreshes every 20s." />

      <Card padding="md">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
              Event rate · last 4 hours
            </div>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>5-minute buckets</div>
          </div>
          <Sparkline values={rate} width={320} height={48} stroke="var(--color-primary)" fill="var(--color-primary)" />
        </div>
      </Card>

      <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <FilterPills value={statusPill} onChange={setStatusPill} options={STATUS_OPTIONS} />
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative' }}>
            <Input value={actor} onChange={(e) => setActor(e.target.value)} placeholder="Filter by actor" style={{ width: 180, paddingLeft: 28 }} />
            <FiSearch size={13} style={{ position: 'absolute', left: 8, top: 9, color: 'var(--text-muted)' }} />
          </div>
          <Input value={kind} onChange={(e) => setKind(e.target.value)} placeholder="Filter by kind" style={{ width: 220 }} />
        </div>
      </div>

      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading…</div>
        </Card>
      ) : grouped.length === 0 ? (
        <EmptyState
          icon={<FiActivity size={32} />}
          title={rows.length === 0 ? 'No activity yet' : 'No matches'}
          message={rows.length === 0 ? 'Trigger a workflow or run a sync — events will land here.' : 'Clear filters to see more.'}
        />
      ) : (
        <Card padding="none" style={{ overflow: 'hidden' }}>
          {grouped.map((g, idx) => (
            <div
              key={idx}
              style={{
                padding: 'var(--space-3) var(--space-4)',
                borderTop: idx > 0 ? '1px solid var(--border-secondary)' : undefined,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
                <strong style={{ color: 'var(--color-primary)' }}>{g.actor}</strong>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {g.items.length} event{g.items.length === 1 ? '' : 's'} · {new Date(g.items[0].createdAt).toLocaleTimeString()}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {g.items.map((e) => (
                  <div
                    key={e.id}
                    style={{
                      display: 'grid',
                      // time · status badge · kind · summary — each in its own
                      // column so a long kind can never bleed under the summary
                      gridTemplateColumns: '86px 78px 170px minmax(0, 1fr)',
                      gap: 'var(--space-2)',
                      alignItems: 'center',
                      fontSize: 'var(--font-size-sm)',
                    }}
                  >
                    <span style={{ color: 'var(--text-muted)', fontSize: 11, fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>
                      {new Date(e.createdAt).toLocaleTimeString()}
                    </span>
                    <StatusBadge status={e.status} />
                    <button
                      onClick={() => setKind(e.kind)}
                      title={`${e.kind} — click to filter`}
                      style={{
                        fontSize: 11,
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-muted)',
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        textAlign: 'left',
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {e.kind}
                    </button>
                    <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={e.summary}>
                      {e.summary || '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}

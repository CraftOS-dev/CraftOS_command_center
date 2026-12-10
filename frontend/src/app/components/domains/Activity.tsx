// @ts-nocheck
/**
 * Activity: every change, sign-in and sync in the app, newest first.
 *
 *   toolbar   search, source switch (people / AI agent / scheduler), issues
 *             only, and chips for an active kind or day filter
 *   chart     the last 30 days stacked by source; hover a day for its
 *             breakdown, click it to show only that day in the feed
 *   feed      day sections with sticky headers; a run of the same job by the
 *             same actor folds into one row; click a row for its details;
 *             older entries load as the feed scrolls
 *
 * Filtering and paging run on the server (activity.list), so a filter covers
 * the whole log, not only what is loaded.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FiActivity, FiAlertTriangle, FiChevronRight, FiClock, FiCpu, FiSearch, FiX, FiXCircle } from 'react-icons/fi'

import { Button, Card, EmptyState } from '../ui'
import { PageHeader } from '../common/PageHeader'
import { Legend, Tooltip, fmtDay, fmtInt, niceTicks, useWidth } from '../metrics/charts'
import { api } from '../../api'
import { isSensitiveActivity, usePresentation } from '../../presentation'
import type { ActivityDay, ActivityLogEntry } from '../../types'

const PAGE = 100
const DAYS = 30
const REFRESH_MS = 20_000
const RUN_MIN = 3

// Chart and marks share one color per source. Bottom of the stack first.
const SOURCES = [
  { key: 'people', label: 'People', color: 'var(--mx-c1)' },
  { key: 'agent', label: 'AI agent', color: 'var(--mx-c2)' },
  { key: 'scheduler', label: 'Scheduler', color: 'var(--mx-s0)' },
]
const SOURCE = Object.fromEntries(SOURCES.map((s) => [s.key, s]))
const STACK = ['scheduler', 'agent', 'people']

const ACTOR_NAMES: Record<string, string> = {
  scheduler: 'Scheduler',
  system: 'System',
  agent: 'AI agent',
  'a2app-cli': 'AI agent (CLI)',
  guest: 'Guest',
}
const actorName = (a: string) => ACTOR_NAMES[a] || a

// ── time ────────────────────────────────────────────────────────────────────
const pad2 = (n: number) => String(n).padStart(2, '0')
const dayKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const localDay = (iso: string) => dayKey(new Date(iso))
const dayStart = (key: string) => new Date(`${key}T00:00:00`)
const dayEnd = (key: string) => {
  const d = dayStart(key)
  d.setDate(d.getDate() + 1)
  return d
}
const tzOffset = () => -new Date().getTimezoneOffset()

function dayTitle(key: string): string {
  const today = dayKey(new Date())
  const y = new Date()
  y.setDate(y.getDate() - 1)
  if (key === today) return 'Today'
  if (key === dayKey(y)) return 'Yesterday'
  const d = dayStart(key)
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  })
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const fullTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })

function ago(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h} h ago`
  return `${Math.round(h / 24)} days ago`
}

// ── page ────────────────────────────────────────────────────────────────────

export function Activity() {
  const { on: presenting } = usePresentation()
  const [source, setSource] = useState('all')
  const [issues, setIssues] = useState(false)
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('')
  const [day, setDay] = useState<string | null>(null)

  const [rows, setRows] = useState<ActivityLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [failed, setFailed] = useState(false)
  const [days, setDays] = useState<ActivityDay[] | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [openRuns, setOpenRuns] = useState<Record<string, boolean>>({})

  // Debounce typing into the search box.
  useEffect(() => {
    const t = window.setTimeout(() => setQ(search.trim()), 250)
    return () => window.clearTimeout(t)
  }, [search])

  const filtered = source !== 'all' || issues || !!q || !!kind || !!day
  const params = useCallback(
    (cursor?: string) => {
      const p: any = { limit: PAGE }
      if (source !== 'all') p.source = source
      if (issues) p.issues = true
      if (q) p.q = q
      if (kind) p.kind = kind
      if (day) {
        p.since = dayStart(day).toISOString()
        p.before = dayEnd(day).toISOString()
      }
      if (cursor) p.before = cursor
      return p
    },
    [source, issues, q, kind, day],
  )

  // A response for older filters must never land in the list.
  const gen = useRef(0)
  useEffect(() => {
    const mine = ++gen.current
    setLoading(true)
    setRows([])
    setOpenId(null)
    setOpenRuns({})
    api
      .listActivity(params())
      .then((r) => {
        if (gen.current !== mine) return
        setRows(r)
        setHasMore(r.length === PAGE)
        setFailed(false)
      })
      .catch(() => gen.current === mine && setFailed(true))
      .finally(() => gen.current === mine && setLoading(false))
  }, [params])

  const loadMore = useCallback(() => {
    if (loading || loadingMore || !hasMore || !rows.length) return
    const mine = gen.current
    setLoadingMore(true)
    api
      .listActivity(params(rows[rows.length - 1].createdAt))
      .then((r) => {
        if (gen.current !== mine) return
        setRows((prev) => {
          const seen = new Set(prev.map((x) => x.id))
          return prev.concat(r.filter((x) => !seen.has(x.id)))
        })
        setHasMore(r.length === PAGE)
      })
      .catch(() => {})
      .finally(() => setLoadingMore(false))
  }, [loading, loadingMore, hasMore, rows, params])

  // New entries arrive at the top; the chart follows.
  useEffect(() => {
    const refresh = () => {
      const mine = gen.current
      api
        .listActivity(params())
        .then((r) => {
          if (gen.current !== mine) return
          setRows((prev) => {
            const seen = new Set(prev.map((x) => x.id))
            const fresh = r.filter((x) => !seen.has(x.id))
            return fresh.length ? fresh.concat(prev).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) : prev
          })
        })
        .catch(() => {})
      api
        .activityDaily(DAYS, tzOffset())
        .then((d) => setDays(d.days))
        .catch(() => {})
    }
    const t = window.setInterval(refresh, REFRESH_MS)
    return () => window.clearInterval(t)
  }, [params])
  useEffect(() => {
    api
      .activityDaily(DAYS, tzOffset())
      .then((d) => setDays(d.days))
      .catch(() => setDays([]))
  }, [])

  // Load older entries when the end of the feed scrolls into view.
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((es) => es.some((x) => x.isIntersecting) && loadMore(), { rootMargin: '400px' })
    io.observe(el)
    return () => io.disconnect()
  }, [loadMore])

  const visible = useMemo(() => (presenting ? rows.filter((r) => !isSensitiveActivity(r.kind)) : rows), [rows, presenting])

  // Day sections; consecutive entries with the same actor and kind group up.
  const sections = useMemo(() => {
    const out: { day: string; groups: { id: string; entries: ActivityLogEntry[] }[] }[] = []
    for (const e of visible) {
      const d = localDay(e.createdAt)
      let sec = out[out.length - 1]
      if (!sec || sec.day !== d) {
        sec = { day: d, groups: [] }
        out.push(sec)
      }
      const g = sec.groups[sec.groups.length - 1]
      if (g && g.entries[0].actor === e.actor && g.entries[0].kind === e.kind) g.entries.push(e)
      else sec.groups.push({ id: e.id, entries: [e] })
    }
    return out
  }, [visible])

  const byDay = useMemo(() => Object.fromEntries((days || []).map((d) => [d.day, d])), [days])
  const dayCount = (key: string): number | null => {
    const d = byDay[key]
    if (!d || q || kind || presenting) return null
    if (issues) return source === 'all' ? d.issues : null
    if (source !== 'all') return d[source]
    return d.people + d.agent + d.scheduler
  }

  const clearFilters = () => {
    setSource('all')
    setIssues(false)
    setSearch('')
    setQ('')
    setKind('')
    setDay(null)
  }
  const pickKind = (k: string) => setKind((cur) => (cur === k ? '' : k))
  const toggleRun = (id: string) => setOpenRuns((m) => ({ ...m, [id]: !m[id] }))
  const toggleEntry = (id: string) => setOpenId((cur) => (cur === id ? null : id))

  return (
    <div className="act-page">
      <PageHeader title="Activity" subtitle="Every change, sign-in and sync in the app, newest first." />

      <div className="act-toolbar">
        <label className="act-search">
          <FiSearch size={14} aria-hidden />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search activity" aria-label="Search activity" />
          {search && (
            <button type="button" className="act-search-clear" onClick={() => setSearch('')} aria-label="Clear search">
              <FiX size={13} />
            </button>
          )}
        </label>
        <div className="mx-range" role="group" aria-label="Source">
          {[{ key: 'all', label: 'All' }, ...SOURCES].map((s) => (
            <button key={s.key} type="button" className={source === s.key ? 'is-on' : ''} aria-pressed={source === s.key} onClick={() => setSource(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
        <button type="button" className={`act-toggle${issues ? ' is-on' : ''}`} aria-pressed={issues} onClick={() => setIssues((v) => !v)}>
          <FiAlertTriangle size={13} aria-hidden />
          Issues only
        </button>
        {kind && (
          <button type="button" className="act-chip" onClick={() => setKind('')} title="Remove this filter">
            <span className="act-chip-key">Kind</span>
            {kind}
            <FiX size={12} aria-hidden />
          </button>
        )}
        {day && (
          <button type="button" className="act-chip" onClick={() => setDay(null)} title="Remove this filter">
            <span className="act-chip-key">Day</span>
            {dayTitle(day)}
            <FiX size={12} aria-hidden />
          </button>
        )}
      </div>

      <Card padding="md">
        <ChartHeader days={days} />
        <DayChart days={days} source={source} selected={day} onSelect={(d) => setDay((cur) => (cur === d ? null : d))} />
      </Card>

      {loading ? (
        <div className="act-feed">
          <div className="act-more">Loading activity…</div>
        </div>
      ) : failed && !rows.length ? (
        <EmptyState icon={<FiActivity size={32} />} title="Activity could not load" message="Check that you are signed in as an admin, then reload the page." />
      ) : !sections.length ? (
        filtered ? (
          <EmptyState
            icon={<FiSearch size={32} />}
            title="No matching activity"
            message="Nothing in the log matches these filters."
            action={
              <Button size="sm" variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState icon={<FiActivity size={32} />} title="No activity yet" message="Changes, sign-ins and syncs will show up here as they happen." />
        )
      ) : (
        <div className="act-feed">
          {sections.map((sec) => {
            const n = dayCount(sec.day)
            return (
              <section key={sec.day} aria-label={dayTitle(sec.day)}>
                <div className="act-day">
                  <span>{dayTitle(sec.day)}</span>
                  {n !== null && <span className="act-day-count">{fmtInt(n)} {n === 1 ? 'event' : 'events'}</span>}
                </div>
                {sec.groups.map((g) =>
                  g.entries.length >= RUN_MIN ? (
                    <RunRow
                      key={g.id}
                      entries={g.entries}
                      open={!!openRuns[g.id]}
                      onToggle={() => toggleRun(g.id)}
                      openId={openId}
                      onToggleEntry={toggleEntry}
                      onKind={pickKind}
                    />
                  ) : (
                    g.entries.map((e) => (
                      <EntryRow key={e.id} e={e} open={openId === e.id} onToggle={() => toggleEntry(e.id)} onKind={pickKind} />
                    ))
                  ),
                )}
              </section>
            )
          })}
          <div ref={sentinel} className="act-more">
            {loadingMore ? 'Loading older activity…' : hasMore ? '' : 'No older activity.'}
          </div>
        </div>
      )}
    </div>
  )
}

// ── feed rows ───────────────────────────────────────────────────────────────

function SourceMark({ e }: { e: ActivityLogEntry }) {
  const s = SOURCE[e.source] || SOURCE.people
  return (
    <span className="act-mark" style={{ '--act-c': s.color } as any} title={s.label}>
      {e.source === 'agent' ? <FiCpu size={12} /> : e.source === 'scheduler' ? <FiClock size={12} /> : (actorName(e.actor)[0] || '?').toUpperCase()}
    </span>
  )
}

function StatusMark({ status }: { status: string }) {
  if (status !== 'error' && status !== 'warning') return null
  return (
    <span className={`act-status is-${status}`}>
      {status === 'error' ? <FiXCircle size={13} aria-hidden /> : <FiAlertTriangle size={13} aria-hidden />}
      {status === 'error' ? 'Error' : 'Warning'}
    </span>
  )
}

function rowKeys(onToggle: () => void) {
  return (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault()
      onToggle()
    }
  }
}

function KindButton({ kind, onKind }: { kind: string; onKind: (k: string) => void }) {
  return (
    <button
      type="button"
      className="act-kind"
      title={`Show only ${kind}`}
      onClick={(ev) => {
        ev.stopPropagation()
        onKind(kind)
      }}
    >
      {kind}
    </button>
  )
}

function EntryRow({ e, open, onToggle, onKind, nested = false }) {
  return (
    <>
      <div
        className={`act-row${open ? ' is-open' : ''}${nested ? ' is-nested' : ''}`}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={onToggle}
        onKeyDown={rowKeys(onToggle)}
      >
        <span className="act-time">{clock(e.createdAt)}</span>
        {nested ? <span /> : <SourceMark e={e} />}
        <span className="act-body">
          <span className="act-who" title={e.actor}>
            {nested ? '' : actorName(e.actor)}
          </span>
          <span className="act-what">
            <StatusMark status={e.status} />
            <span className="act-summary">{e.summary || e.kind}</span>
          </span>
        </span>
        {nested ? <span /> : <KindButton kind={e.kind} onKind={onKind} />}
      </div>
      {open && <Details e={e} />}
    </>
  )
}

function RunRow({ entries, open, onToggle, openId, onToggleEntry, onKind }) {
  const latest = entries[0]
  const oldest = entries[entries.length - 1]
  const problems = entries.filter((x) => x.status === 'error' || x.status === 'warning').length
  return (
    <>
      <div className={`act-row is-run${open ? ' is-open' : ''}`} role="button" tabIndex={0} aria-expanded={open} onClick={onToggle} onKeyDown={rowKeys(onToggle)}>
        <span className="act-time">{clock(latest.createdAt)}</span>
        <SourceMark e={latest} />
        <span className="act-body">
          <span className="act-who" title={latest.actor}>
            {actorName(latest.actor)}
          </span>
          <span className="act-what">
            <StatusMark status={latest.status} />
            <span className="act-summary">{latest.summary || latest.kind}</span>
            <span className="act-count">
              <FiChevronRight size={13} className={open ? 'is-open' : ''} aria-hidden />
              {entries.length} times, {clock(oldest.createdAt)} to {clock(latest.createdAt)}
              {problems > 0 && problems < entries.length && `, ${problems} with issues`}
            </span>
          </span>
        </span>
        <KindButton kind={latest.kind} onKind={onKind} />
      </div>
      {open && (
        <div className="act-run">
          {entries.map((e) => (
            <EntryRow key={e.id} e={e} nested open={openId === e.id} onToggle={() => onToggleEntry(e.id)} onKind={onKind} />
          ))}
        </div>
      )}
    </>
  )
}

function Details({ e }: { e: ActivityLogEntry }) {
  const payload = e.payload && typeof e.payload === 'object' && Object.keys(e.payload).length ? JSON.stringify(e.payload, null, 2) : ''
  const name = actorName(e.actor)
  return (
    <div className="act-details">
      <dl>
        <dt>Time</dt>
        <dd>
          {fullTime(e.createdAt)} <span className="act-dim">({ago(e.createdAt)})</span>
        </dd>
        <dt>By</dt>
        <dd>
          {name}
          {name !== e.actor && <span className="act-dim"> ({e.actor})</span>}
        </dd>
        <dt>Kind</dt>
        <dd className="act-mono">{e.kind}</dd>
        <dt>Status</dt>
        <dd>{e.status.charAt(0).toUpperCase() + e.status.slice(1)}</dd>
        {e.target && (
          <>
            <dt>Target</dt>
            <dd className="act-mono">{e.target}</dd>
          </>
        )}
        <dt>Message</dt>
        <dd>{e.summary || 'None'}</dd>
      </dl>
      {payload && <pre className="act-payload">{payload}</pre>}
    </div>
  )
}

// ── chart ───────────────────────────────────────────────────────────────────

function ChartHeader({ days }: { days: ActivityDay[] | null }) {
  const total = (days || []).reduce((s, d) => s + d.people + d.agent + d.scheduler, 0)
  const issues = (days || []).reduce((s, d) => s + d.issues, 0)
  return (
    <div className="act-chart-head">
      <div>
        <div className="act-chart-title">Last {DAYS} days</div>
        <div className="act-chart-sub">
          {days === null
            ? 'Loading…'
            : `${fmtInt(total)} ${total === 1 ? 'event' : 'events'}${issues ? `, ${fmtInt(issues)} ${issues === 1 ? 'warning or error' : 'warnings or errors'}` : ', no warnings or errors'}`}
        </div>
      </div>
      <Legend items={[...SOURCES].map((s) => ({ label: s.label, color: s.color, kind: 'rect' }))} />
    </div>
  )
}

function DayChart({ days, source, selected, onSelect }: { days: ActivityDay[] | null; source: string; selected: string | null; onSelect: (d: string) => void }) {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const H = 132
  const list = days || []
  if (!list.length) return <div ref={ref} className="mx-chart" style={{ height: H }} />

  const totals = list.map((d) => d.people + d.agent + d.scheduler)
  const ticks = niceTicks(0, Math.max(4, ...totals), 3)
  const yMax = ticks[ticks.length - 1] || 1
  const tickLabels = ticks.map(fmtInt)
  const padL = Math.max(...tickLabels.map((t) => t.length)) * 7 + 10
  const padT = 8
  const padB = 22
  const W = Math.max(width, 200)
  const innerW = W - padL
  const innerH = H - padT - padB
  const slot = innerW / list.length
  const barW = Math.max(4, Math.min(18, slot - 4))
  const yOf = (v: number) => padT + innerH - (v / yMax) * innerH
  const every = Math.max(1, Math.ceil(list.length / Math.max(2, Math.floor(innerW / 64))))
  const today = dayKey(new Date())

  const bar = (x: number, top: number, bottom: number, round: boolean) => {
    const h = bottom - top
    const r = round ? Math.min(4, h, barW / 2) : 0
    return `M${x},${bottom}V${top + r}Q${x},${top} ${x + r},${top}H${x + barW - r}Q${x + barW},${top} ${x + barW},${top + r}V${bottom}Z`
  }

  const move = (dir: number) => setHover((h) => Math.max(0, Math.min(list.length - 1, (h === null ? list.length - 1 : h) + dir)))
  const hd = hover === null ? null : list[hover]

  return (
    <div ref={ref} className="mx-chart act-chart" style={{ height: H }}>
      {width > 0 && (
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          tabIndex={0}
          role="img"
          aria-label={`Activity per day for the last ${list.length} days, by source`}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault()
              move(e.key === 'ArrowLeft' ? -1 : 1)
            } else if ((e.key === 'Enter' || e.key === ' ') && hover !== null) {
              e.preventDefault()
              onSelect(list[hover].day)
            } else if (e.key === 'Escape') setHover(null)
          }}
        >
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={padL} x2={W} y1={yOf(t)} y2={yOf(t)} stroke={t === 0 ? 'var(--text-muted)' : 'var(--border-secondary)'} strokeWidth={1} />
              <text x={padL - 8} y={yOf(t) + 4} textAnchor="end" className="act-axis">
                {tickLabels[i]}
              </text>
            </g>
          ))}
          {list.map((d, i) => {
            const x = padL + i * slot + (slot - barW) / 2
            const topKey = [...STACK].reverse().find((k) => d[k] > 0)
            const faded = selected && selected !== d.day
            let base = 0
            const segs = []
            STACK.forEach((k, j) => {
              const v = d[k]
              if (!v) return
              let bottom = yOf(base) - (base > 0 ? 1 : 0)
              let top = yOf(base + v) + (k === topKey ? 0 : 1)
              if (bottom - top < 2) top = bottom - 2
              base += v
              const dim = faded || (source !== 'all' && source !== k)
              segs.push(<path key={k} d={bar(x, top, bottom, k === topKey)} fill={SOURCE[k].color} opacity={dim ? 0.25 : 1} />)
            })
            return (
              <g key={d.day} className="act-slot" onPointerEnter={() => setHover(i)} onClick={() => onSelect(d.day)}>
                <rect x={padL + i * slot} y={padT} width={slot} height={innerH} fill={hover === i || selected === d.day ? 'var(--mx-hover-band)' : 'transparent'} />
                {segs}
                {((i % every === 0 && list.length - 1 - i >= every) || i === list.length - 1) && (
                  <text x={padL + i * slot + slot / 2} y={H - 6} textAnchor="middle" className="act-axis">
                    {d.day === today ? 'Today' : fmtDay(d.day)}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      )}
      {hd && (
        <Tooltip
          x={padL + hover * slot + slot / 2}
          y={padT}
          width={W}
          title={dayTitle(hd.day)}
          rows={[
            ...[...SOURCES].map((s) => ({ color: s.color, kind: 'rect', label: s.label, value: fmtInt(hd[s.key]) })),
            ...(hd.issues ? [{ color: 'var(--color-error)', kind: 'rect', label: hd.issues === 1 ? 'warning or error' : 'warnings or errors', value: fmtInt(hd.issues) }] : []),
          ]}
        />
      )}
    </div>
  )
}

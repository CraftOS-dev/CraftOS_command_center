// @ts-nocheck
/**
 * Mission Control — at-a-glance status of the startup.
 *
 * Layout (desktop):
 *   ┌──────────────┬──────────────┬───────────────┐
 *   │ Runway       │ MRR          │ GitHub stars  │
 *   ├──────────────┴────────┬─────┴───────────────┤
 *   │ Today's announcement  │ Calendar             │
 *   ├───────────────────────┴─────────────────────┤
 *   │ Product roadmap (placeholder)               │
 *   ├─────────────────────────────────────────────┤
 *   │ Visitor globe (Google Analytics, upcoming)  │
 *   └─────────────────────────────────────────────┘
 */

import { useEffect, useState } from 'react'
import {
  FiArrowDown,
  FiArrowUp,
  FiDollarSign,
  FiEdit2,
  FiMap,
  FiSpeaker,
  FiStar,
  FiTrendingUp,
  FiCalendar,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, Textarea } from '../ui'
import { AreaChart, Sparkline } from '../../charts'
import { PageHeader } from '../common/PageHeader'
import { CompanyOsSyncBadge } from '../common/CompanyOsSyncBadge'
import { MissionCalendar } from '../viz/MissionCalendar'
import { VisitorGlobe } from '../viz/VisitorGlobe'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import type { MissionOverview, RoadmapItem, RoadmapStatus } from '../../types'
import { canEdit, canAccessDomain, isInvestor } from '../../access'
import { OpsTasksTab } from './Operations'
import { PresentationToggle, Sensitive } from '../../presentation'

const $ = (n: number) => `$${Math.round(n).toLocaleString()}`
const $k = (n: number) => (n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`)

export function Mission({ onOpenTodos }: { onOpenTodos?: () => void }) {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [o, setO] = useState<MissionOverview | null>(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    try {
      setO(await api.missionOverview())
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load Mission Control')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    const t = window.setInterval(load, 30_000)
    return () => window.clearInterval(t)
  }, [])

  if (loading && !o) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)' }}>Loading Mission Control…</div>
      </Card>
    )
  }
  if (!o) return null

  const runwaySeries = o.series.accounts.map((a) => a.runway ?? 0)
  const mrrSeries = o.series.revenue.map((r) => r.mrr)
  const months = o.series.accounts.map((a) => a.month.slice(2))

  const mrrPrev = mrrSeries.length >= 2 ? mrrSeries[mrrSeries.length - 2] : 0
  const mrrDelta = o.money.mrr - mrrPrev
  // Only claim a percentage when there is a real baseline to compare against
  const mrrTrend =
    mrrPrev > 0 && mrrDelta !== 0
      ? { value: `${mrrDelta > 0 ? '+' : ''}${((mrrDelta / mrrPrev) * 100).toFixed(1)}% vs last month`, up: mrrDelta > 0 }
      : undefined

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Mission Control"
        subtitle={`Updated ${new Date(o.asOf).toLocaleTimeString()} · ${o.today}`}
        actions={
          // Investor accounts see the page without the team's repo sync and presentation controls.
          isInvestor(user) ? undefined : (
            <>
              <CompanyOsSyncBadge />
              <PresentationToggle />
            </>
          )
        }
      />

      {/* ROW 1 — Runway, MRR, GitHub stars */}
      <div
        style={{
          display: 'grid',
          gap: 'var(--space-4)',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
        }}
      >
        <Sensitive>
        <Card padding="md">
          <TileHeader icon={FiTrendingUp} title="Runway" delta={`${o.money.runwayMonths.toFixed(1)} mo`} />
          <div style={{ marginTop: 8 }}>
            <AreaChart
              values={runwaySeries.length ? runwaySeries : [o.money.runwayMonths]}
              labels={months}
              height={120}
              stroke={o.money.runwayMonths < 6 ? 'var(--color-warning)' : 'var(--color-success)'}
              fill={o.money.runwayMonths < 6 ? 'var(--color-warning)' : 'var(--color-success)'}
              threshold={{ value: 6, label: '6mo floor', color: 'var(--color-warning)' }}
              yFormat={(v) => `${v.toFixed(1)}mo`}
              zeroBaseline
            />
          </div>
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 4 }}>
            Cash {$(o.money.cashBalance)} · Burn {$k(o.money.monthlyBurn)}/mo
          </div>
        </Card>

        <Card padding="md">
          <TileHeader icon={FiDollarSign} title="MRR" delta={$(o.money.mrr)} trend={mrrTrend} />
          <div style={{ marginTop: 8, display: 'flex', alignItems: 'flex-end', gap: 'var(--space-3)' }}>
            <Sparkline
              values={mrrSeries.length ? mrrSeries : [o.money.mrr]}
              width={200}
              height={48}
              stroke="var(--color-primary)"
              fill="var(--color-primary)"
            />
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
              {o.money.customers} customer{o.money.customers === 1 ? '' : 's'}
              <br />
              ARR {$(o.money.arr)}
            </div>
          </div>
        </Card>
        </Sensitive>

        <Card padding="md">
          <TileHeader
            icon={FiStar}
            title={o.githubStars?.repo ? `Stars · ${o.githubStars.repo}` : 'GitHub stars'}
            delta={o.githubStars?.stars != null ? o.githubStars.stars.toLocaleString() : '—'}
          />
          {o.githubStars ? (
            <div style={{ marginTop: 8 }}>
              {o.githubStars.series.length > 1 ? (
                <Sparkline
                  values={o.githubStars.series.map((s) => s.stars)}
                  width={240}
                  height={48}
                  stroke="var(--color-primary)"
                  fill="var(--color-primary)"
                />
              ) : (
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                  Collecting history — the trend appears after a few syncs.
                </div>
              )}
              {o.githubStars.updatedAt && (
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 4 }}>
                  Synced {new Date(o.githubStars.updatedAt).toLocaleTimeString()}
                </div>
              )}
            </div>
          ) : (
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 8 }}>
              Set <code>github_stars_repo</code> (owner/repo) in Settings to track a repository.
            </div>
          )}
        </Card>
      </div>

      {/* ROW 2 — Today's announcement, spanning a full row above the calendar */}
      <AnnouncementCard
        announcement={o.announcement}
        canWrite={canWrite}
        onSaved={load}
      />

      {/* ROW 3 — Live visitor globe (announcement's former spot) + Calendar */}
      <div
        style={{
          display: 'grid',
          gap: 'var(--space-4)',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          alignItems: 'stretch',
        }}
      >
        <VisitorGlobe size={300} />
        <Card padding="lg">
          <TileHeader icon={FiCalendar} title="Calendar" />
          <div style={{ marginTop: 'var(--space-2)' }}>
            <MissionCalendar />
          </div>
        </Card>
      </div>

      {/* Operations preview shares the full board's records and editor. */}
      {canAccessDomain(user, 'operations') && (
        <Card padding="md">
          <OpsTasksTab snapshot onSeeMore={onOpenTodos} />
        </Card>
      )}

      {/* ROW 5 — Roadmap overview */}
      <RoadmapOverviewCard />
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Announcement card — one announcement per day, inline-editable by operators
// ────────────────────────────────────────────────────────────────────────────

function AnnouncementCard({
  announcement,
  canWrite,
  onSaved,
}: {
  announcement: MissionOverview['announcement']
  canWrite: boolean
  onSaved: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    if (!draft.trim()) return
    setSaving(true)
    try {
      await api.postAnnouncement(draft.trim())
      setEditing(false)
      await onSaved()
      toast.success('Announcement posted')
    } catch (e: any) {
      toast.error(e?.message || 'Post failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card padding="lg">
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <TileHeader icon={FiSpeaker} title="Today's announcement" />
        {canWrite && !editing && (
          <Button
            variant="ghost"
            size="sm"
            icon={<FiEdit2 size={13} />}
            onClick={() => {
              setDraft(announcement?.content || '')
              setEditing(true)
            }}
          >
            {announcement ? 'Edit' : 'Post'}
          </Button>
        )}
      </div>

      {editing ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', marginTop: 'var(--space-2)' }}>
          <Textarea
            rows={4}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="What should the team know today?"
            hint="One announcement per day — posting again replaces it"
            autoFocus
          />
          <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" loading={saving} onClick={save}>
              Post
            </Button>
          </div>
        </div>
      ) : announcement ? (
        <div style={{ marginTop: 'var(--space-2)' }}>
          <div
            style={{
              fontSize: 'var(--font-size-xl)',
              fontWeight: 600,
              lineHeight: 1.45,
              color: 'var(--text-primary)',
              whiteSpace: 'pre-wrap',
            }}
          >
            {announcement.content}
          </div>
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 'var(--space-3)' }}>
            {announcement.author || 'system'} · {announcement.forDate}
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-muted)', marginTop: 'var(--space-2)' }}>
          Nothing announced today.
        </div>
      )}
    </Card>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Roadmap overview card — read-only summary for Mission Control
// ────────────────────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<RoadmapStatus, string> = {
  planned: 'Planned',
  in_progress: 'In Progress',
  done: 'Done',
  cut: 'Cut',
}

const STATUS_COLOR: Record<RoadmapStatus, string> = {
  planned: 'var(--color-primary)',
  in_progress: 'var(--color-warning)',
  done: 'var(--color-success)',
  cut: 'var(--text-muted)',
}

function RoadmapOverviewCard() {
  const [items, setItems] = useState<RoadmapItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const data = await api.listRoadmap()
        if (!cancelled) setItems(data)
      } catch {
        // silently ignore — overview card is best-effort
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [])

  const counts = (['planned', 'in_progress', 'done', 'cut'] as RoadmapStatus[]).map((s) => ({
    status: s,
    count: items.filter((i) => i.status === s).length,
  }))

  const inProgress = items.filter((i) => i.status === 'in_progress')
  const planned = items.filter((i) => i.status === 'planned').slice(0, 5)

  return (
    <Card padding="lg">
      <TileHeader icon={FiMap} title="Roadmap" />

      {loading ? (
        <div style={{ marginTop: 'var(--space-3)', color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>
          Loading roadmap…
        </div>
      ) : items.length === 0 ? (
        <div
          style={{
            marginTop: 'var(--space-3)',
            border: '1px dashed var(--border-secondary)',
            padding: 'var(--space-6) var(--space-4)',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: 'var(--font-size-sm)',
          }}
        >
          No roadmap items yet — add milestones in Strategy → Roadmap.
        </div>
      ) : (
        <div style={{ marginTop: 'var(--space-3)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          {/* Status summary pills */}
          <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
            {counts.filter((c) => c.count > 0).map(({ status, count }) => (
              <div
                key={status}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: 'var(--bg-secondary)',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 600,
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: STATUS_COLOR[status],
                    flexShrink: 0,
                  }}
                />
                <span style={{ color: 'var(--text-secondary)' }}>{STATUS_LABEL[status]}</span>
                <span style={{ color: 'var(--text-primary)' }}>{count}</span>
              </div>
            ))}
          </div>

          {/* In-progress items */}
          {inProgress.length > 0 && (
            <div>
              <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)', marginBottom: 'var(--space-2)' }}>
                In Progress
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
                {inProgress.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'var(--space-2)',
                      padding: '4px 10px',
                      fontSize: 'var(--font-size-sm)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: STATUS_COLOR.in_progress, flexShrink: 0 }} />
                    <span style={{ flex: 1 }}>{item.title}</span>
                    {item.quarter && (
                      <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', flexShrink: 0 }}>
                        {item.quarter}
                      </span>
                    )}
                    {item.owner && (
                      <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', flexShrink: 0 }}>
                        · {item.owner}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Upcoming planned items */}
          {planned.length > 0 && (
            <div>
              <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)', marginBottom: 'var(--space-2)' }}>
                Upcoming
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
                {planned.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'var(--space-2)',
                      padding: '4px 10px',
                      fontSize: 'var(--font-size-sm)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: STATUS_COLOR.planned, flexShrink: 0 }} />
                    <span style={{ flex: 1 }}>{item.title}</span>
                    {item.quarter && (
                      <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', flexShrink: 0 }}>
                        {item.quarter}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', borderTop: '1px solid var(--border-secondary)', paddingTop: 'var(--space-2)' }}>
            Full roadmap in Strategy → Roadmap
          </div>
        </div>
      )}
    </Card>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Shared tile header
// ────────────────────────────────────────────────────────────────────────────

function TileHeader({
  icon: Icon,
  title,
  delta,
  trend,
}: {
  icon: any
  title: string
  delta?: string
  trend?: { value: string; up: boolean }
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-2)' }}>
      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 11,
            textTransform: 'uppercase',
            letterSpacing: 0.6,
            color: 'var(--text-muted)',
            fontWeight: 700,
          }}
        >
          <Icon size={12} />
          <span>{title}</span>
        </div>
        {delta && (
          <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.1, marginTop: 2 }}>
            {delta}
          </div>
        )}
      </div>
      {trend && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 'var(--font-size-xs)',
            color: trend.up ? 'var(--color-success)' : 'var(--color-error)',
          }}
        >
          {trend.up ? <FiArrowUp size={12} /> : <FiArrowDown size={12} />} {trend.value}
        </span>
      )}
    </div>
  )
}

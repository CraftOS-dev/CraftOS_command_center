// @ts-nocheck
/**
 * Operations > Metrics / KPIs: the company's live numbers as charts.
 *
 * Data comes from /xapi/metrics/dashboard (lib_metrics.js): Stripe MRR and
 * customers by month, the cash ledger (cash, burn, runway), GitHub stars per
 * product repo, social followers, craftbot.live traffic from PostHog and the
 * CRM mirror. The metrics_snapshot job records a daily history every hour, so
 * the page is never older than the last sync; each source shows when it last
 * synced, Refresh re-syncs all of them now, and the page re-reads every minute.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiAlertTriangle,
  FiArrowDownRight,
  FiArrowUpRight,
  FiBarChart2,
  FiCheckCircle,
  FiClock,
  FiDatabase,
  FiList,
  FiRefreshCw,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button } from '../ui'
import { PageHeader } from '../common/PageHeader'
import { api } from '../../api'
import { usePresentation } from '../../presentation'
import {
  BarList,
  Columns,
  DataTable,
  Legend,
  Spark,
  StackRows,
  TimeChart,
  fmtCompact,
  fmtDay,
  fmtInt,
  fmtMonth,
  fmtUsd,
} from '../metrics/charts'

const RANGES = [
  { days: 30, label: '30D', name: 'Last 30 days' },
  { days: 90, label: '90D', name: 'Last 90 days' },
  { days: 180, label: '6M', name: 'Last 6 months' },
  { days: 365, label: '1Y', name: 'Last 12 months' },
  { days: 0, label: 'All', name: 'All history' },
]
const RANGE_KEY = 'ccc-metrics-range'
const POLL_MS = 60_000

const PRIMARY = 'var(--color-primary)'
const CAT = ['var(--mx-c1)', 'var(--mx-c2)', 'var(--mx-c3)', 'var(--mx-c4)', 'var(--mx-c5)', 'var(--mx-c6)']
const STAGES = [
  { key: 'Researching', color: 'var(--mx-s0)' },
  { key: 'Verified', color: 'var(--mx-s1)' },
  { key: 'Contacted', color: 'var(--mx-s2)' },
  { key: 'Replied', color: 'var(--mx-s3)' },
  { key: 'Qualified', color: 'var(--mx-s4)' },
  { key: 'Accepted', color: 'var(--mx-s5)' },
  { key: 'Declined', color: 'var(--mx-s-declined)' },
]

function ago(iso: string): string {
  if (!iso) return 'never'
  const t = Date.parse(iso.length === 10 ? `${iso}T00:00:00Z` : iso)
  if (isNaN(t)) return iso
  const s = Math.max(0, (Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

const pct = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : null)
const signed = (v: number, f = fmtInt) => (v > 0 ? `+${f(v)}` : v < 0 ? `-${f(Math.abs(v))}` : f(0))
const countryName = (() => {
  let dn = null
  try {
    dn = new Intl.DisplayNames(['en'], { type: 'region' })
  } catch {
    /* older engines: show codes */
  }
  return (code: string) => {
    try {
      return (dn && code && dn.of(code.toUpperCase())) || code || 'Unknown'
    } catch {
      return code || 'Unknown'
    }
  }
})()

const readRange = () => {
  try {
    const v = Number(localStorage.getItem(RANGE_KEY))
    return RANGES.some((r) => r.days === v) && localStorage.getItem(RANGE_KEY) !== null ? v : 90
  } catch {
    return 90
  }
}

export function MetricsTab() {
  const [days, setDays] = useState<number>(readRange)
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const daysRef = useRef(days)
  daysRef.current = days

  const load = useCallback(async () => {
    setLoading(true)
    const want = daysRef.current
    try {
      const d = await api.metricsDashboard(want)
      if (want === daysRef.current) {
        setData(d)
        setError('')
      }
    } catch (e: any) {
      setError(e?.message || 'Could not load the metrics')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [days, load])

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, POLL_MS)
    const onFocus = () => load()
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [load])

  const pickRange = (d: number) => {
    setDays(d)
    try {
      localStorage.setItem(RANGE_KEY, String(d))
    } catch {
      /* private mode */
    }
  }

  const refresh = async () => {
    setRefreshing(true)
    try {
      const d = await api.metricsRefresh(daysRef.current)
      setData(d)
      const failed = (d.refresh || []).filter((r) => !r.ok)
      const partial = (d.sources || []).filter((s) => s.state === 'error')
      if (failed.length || partial.length) toast.warn(`Synced with issues: ${partial.map((s) => s.label).join(', ') || failed.map((r) => r.name).join(', ')}`)
      else toast.success('All sources synced')
    } catch (e: any) {
      toast.error(e?.message || 'Refresh failed')
    } finally {
      setRefreshing(false)
    }
  }

  const rangeName = RANGES.find((r) => r.days === days)?.name || ''
  const { on: presenting } = usePresentation()

  return (
    <div className="mx-page">
      <PageHeader
        title="Metrics / KPIs"
        subtitle={
          presenting
            ? 'Live from GitHub, PostHog, the social accounts and the CRM.'
            : 'Live from Stripe, GitHub, PostHog, the social accounts, the CRM and the cash ledger.'
        }
        actions={
          <div className="mx-actions">
            <div className="mx-range" role="radiogroup" aria-label="Date range">
              {RANGES.map((r) => (
                <button
                  key={r.days}
                  type="button"
                  role="radio"
                  aria-checked={days === r.days}
                  title={r.name}
                  className={days === r.days ? 'is-on' : ''}
                  onClick={() => pickRange(r.days)}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <Button size="sm" variant="secondary" icon={<FiRefreshCw size={13} className={refreshing ? 'mx-spin' : ''} />} onClick={refresh} disabled={refreshing}>
              {refreshing ? 'Syncing…' : 'Refresh'}
            </Button>
          </div>
        }
      />

      {!data ? (
        <div className="mx-card mx-loading">{error || 'Loading metrics…'}</div>
      ) : (
        <div className={loading && !refreshing ? 'mx-body is-dim' : refreshing ? 'mx-body is-dim' : 'mx-body'}>
          <Sources sources={presenting ? data.sources.filter((s) => s.key !== 'stripe' && s.key !== 'cash') : data.sources} />
          <KpiTiles d={data} rangeName={rangeName} presenting={presenting} />
          {!presenting && <RevenueSection d={data} />}
          <CommunitySection d={data} rangeName={rangeName} />
          <WebSection d={data} rangeName={rangeName} />
          <PipelineSection d={data} rangeName={rangeName} />
        </div>
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Freshness of every source
// ────────────────────────────────────────────────────────────────────────────

const STATE_UI = {
  fresh: { icon: FiCheckCircle, color: 'var(--color-success)', word: 'Synced' },
  stale: { icon: FiClock, color: 'var(--color-warning)', word: 'Overdue, last sync' },
  error: { icon: FiAlertTriangle, color: 'var(--color-error)', word: 'Failed' },
  running: { icon: FiRefreshCw, color: 'var(--text-muted)', word: 'Syncing' },
  pending: { icon: FiClock, color: 'var(--text-muted)', word: 'Waiting for first sync' },
  ledger: { icon: FiDatabase, color: 'var(--text-muted)', word: 'Last entry' },
}

function Sources({ sources }: { sources: any[] }) {
  return (
    <div className="mx-sources" aria-label="Data sources">
      {sources.map((s) => {
        const ui = STATE_UI[s.state] || STATE_UI.pending
        const Icon = ui.icon
        const when = s.state === 'pending' ? '' : s.state === 'ledger' ? (s.lastRunAt ? fmtDay(s.lastRunAt) : 'none') : ago(s.lastRunAt)
        return (
          <span key={s.key} className="mx-source" title={s.error || `${s.label}: ${ui.word.toLowerCase()} ${when}`}>
            <Icon size={13} style={{ color: ui.color, flexShrink: 0 }} />
            <strong>{s.label}</strong>
            <span>
              {ui.word}
              {when ? ` ${when}` : ''}
            </span>
          </span>
        )
      })}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// KPI tiles
// ────────────────────────────────────────────────────────────────────────────

export function Delta({ value, text, goodWhenUp = true }: { value: number | null; text: string; goodWhenUp?: boolean }) {
  if (value === null || value === undefined || isNaN(value)) return <span className="mx-delta">{text}</span>
  const up = value > 0
  const flat = value === 0
  const good = flat ? null : up === goodWhenUp
  const Icon = up ? FiArrowUpRight : FiArrowDownRight
  return (
    <span className="mx-delta">
      {!flat && <Icon size={13} style={{ color: good ? 'var(--color-success)' : 'var(--color-error)' }} aria-hidden="true" />}
      {text}
    </span>
  )
}

export function Tile({ label, value, delta, sub, spark }: { label: string; value: string; delta?: any; sub?: string; spark?: number[] }) {
  return (
    <div className="mx-tile">
      <div className="mx-tile-label">{label}</div>
      <div className="mx-tile-value">{value}</div>
      <div className="mx-tile-foot">
        {delta}
        {sub && <span className="mx-tile-sub">{sub}</span>}
      </div>
      {spark && spark.length > 1 && <Spark values={spark} />}
    </div>
  )
}

/** Sum of every platform's followers per day, for days where all of them have a value. */
function followerTotals(social: any[]) {
  const withSeries = social.filter((s) => s.series.length)
  if (!withSeries.length) return []
  const maps = withSeries.map((s) => new Map(s.series.map((p) => [p.day, p.value])))
  const days = Array.from(new Set(withSeries.flatMap((s) => s.series.map((p) => p.day)))).sort()
  return days.filter((d) => maps.every((m) => m.has(d))).map((d) => ({ day: d, value: maps.reduce((a, m) => a + m.get(d), 0) }))
}

function webWindow(daysArr: any[]) {
  const v = daysArr.map((d) => d.visitors)
  const last = v.slice(-7)
  const prev = v.slice(-14, -7)
  const avg = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null)
  return { last: avg(last), prev: avg(prev) }
}

function KpiTiles({ d, rangeName, presenting }: { d: any; rangeName: string; presenting: boolean }) {
  const months = d.revenue.all
  const cur = months[months.length - 1]
  const prev = months[months.length - 2]
  const main = d.github.repos.find((r) => r.repo === d.github.mainRepo) || d.github.repos[0]
  const totals = followerTotals(d.social)
  const followers = d.social.reduce((s, x) => s + (x.followers || 0), 0)
  const web = webWindow(d.web.days)
  const runway = d.cash.runwayMonths
  const below = runway !== null && runway < d.cash.runwayAlert
  const mrrPct = cur && prev ? pct(cur.mrr, prev.mrr) : null

  return (
    <div className={`mx-tiles${presenting ? ' is-three' : ''}`}>
      {!presenting && (
      <>
      <Tile
        label="MRR"
        value={cur ? fmtUsd(cur.mrr) : '–'}
        delta={<Delta value={mrrPct} text={mrrPct === null ? 'No earlier month' : `${signed(mrrPct, (v) => v.toFixed(1))}% vs ${fmtMonth(prev.month)}`} />}
        spark={months.map((m) => m.mrr)}
      />
      <Tile
        label="Paying customers"
        value={cur ? fmtInt(cur.customers) : '–'}
        delta={<Delta value={cur && prev ? cur.customers - prev.customers : null} text={cur && prev ? `${signed(cur.customers - prev.customers)} vs ${fmtMonth(prev.month)}` : 'No earlier month'} />}
        spark={months.map((m) => m.customers)}
      />
      <Tile
        label="Runway"
        value={runway === null ? '–' : `${runway} mo`}
        delta={
          <span className="mx-delta">
            {below && <FiAlertTriangle size={13} style={{ color: 'var(--color-error)' }} aria-hidden="true" />}
            {below ? `Below the ${d.cash.runwayAlert}-month alert` : `Alert at ${d.cash.runwayAlert} months`}
          </span>
        }
        sub={`Cash ${fmtUsd(d.cash.cashNow, true)}`}
        spark={d.cash.months.map((m) => m.runway).filter((v) => v !== null)}
      />
      </>
      )}
      <Tile
        label="CraftBot stars"
        value={main && main.stars !== null ? fmtInt(main.stars) : '–'}
        delta={<Delta value={main ? main.change : null} text={main && main.change !== null ? `${signed(main.change)} · ${rangeName.toLowerCase()}` : 'No history yet'} />}
        spark={main ? main.series.map((p) => p.value) : []}
      />
      <Tile
        label="Visitors a day"
        value={web.last === null ? '–' : fmtInt(web.last)}
        delta={
          <Delta
            value={web.last !== null && web.prev !== null ? web.last - web.prev : null}
            text={web.last === null ? 'Waiting for PostHog' : web.prev === null ? '7-day average' : `${signed(pct(web.last, web.prev) || 0, (v) => v.toFixed(0))}% vs the 7 days before`}
          />
        }
        spark={d.web.days.map((x) => x.visitors)}
      />
      <Tile
        label="Social followers"
        value={fmtInt(followers)}
        delta={
          <Delta
            value={totals.length > 1 ? totals[totals.length - 1].value - totals[0].value : null}
            text={totals.length > 1 ? `${signed(totals[totals.length - 1].value - totals[0].value)} since ${fmtDay(totals[0].day)}` : `${d.social.length} platforms`}
          />
        }
        spark={totals.map((p) => p.value)}
      />
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Chart card: title, headline figure, chart or table
// ────────────────────────────────────────────────────────────────────────────

function Card({ title, figure, note, legend, table, children, className = '' }: any) {
  const [asTable, setAsTable] = useState(false)
  return (
    <section className={`mx-card ${className}`}>
      <header className="mx-card-head">
        <div style={{ minWidth: 0 }}>
          <h3 className="mx-card-title">{title}</h3>
          {(figure || note) && (
            <div className="mx-card-figure">
              {figure && <span className="mx-figure">{figure}</span>}
              {note && <span className="mx-note">{note}</span>}
            </div>
          )}
        </div>
        {table && (
          <button
            type="button"
            className="mx-icon-btn"
            aria-pressed={asTable}
            title={asTable ? 'Show as chart' : 'Show as table'}
            aria-label={asTable ? 'Show as chart' : 'Show as table'}
            onClick={() => setAsTable(!asTable)}
          >
            {asTable ? <FiBarChart2 size={14} /> : <FiList size={14} />}
          </button>
        )}
      </header>
      {legend && !asTable && legend}
      {asTable && table ? <DataTable columns={table.columns} rows={table.rows} /> : children}
    </section>
  )
}

function Section({ title, children }: any) {
  return (
    <div className="mx-section">
      <h2 className="mx-section-title">{title}</h2>
      <div className="mx-grid">{children}</div>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Revenue and cash
// ────────────────────────────────────────────────────────────────────────────

function RevenueSection({ d }: { d: any }) {
  const months = d.revenue.months
  const cur = months[months.length - 1]
  const labels = months.map((m, i) => fmtMonth(m.month, i === 0 || m.month.endsWith('-01')))
  const tips = months.map((m) => fmtMonth(m.month, true))
  const cash = d.cash.months
  const runway = d.cash.runwayMonths
  const alert = d.cash.runwayAlert
  const scale = Math.max(alert * 2, runway || 0, 1)
  const below = runway !== null && runway < alert

  return (
    <Section title="Revenue and cash">
      <Card
        title="Monthly recurring revenue"
        figure={cur ? fmtUsd(cur.mrr) : '–'}
        note={cur ? `ARR ${fmtUsd(cur.arr)} · Stripe` : 'Stripe'}
        table={{ columns: ['Month', 'MRR', 'Customers', 'ARR'], rows: months.map((m) => [fmtMonth(m.month, true), fmtUsd(m.mrr), fmtInt(m.customers), fmtUsd(m.arr)]) }}
      >
        <Columns labels={labels} tipLabels={tips} series={[{ key: 'mrr', label: 'MRR', color: PRIMARY, values: months.map((m) => m.mrr) }]} format={(v) => fmtUsd(v, true)} ariaLabel="Monthly recurring revenue by month" />
      </Card>
      <Card
        title="Paying customers"
        figure={cur ? fmtInt(cur.customers) : '–'}
        note="Active Stripe subscriptions"
        table={{ columns: ['Month', 'Customers'], rows: months.map((m) => [fmtMonth(m.month, true), fmtInt(m.customers)]) }}
      >
        <Columns labels={labels} tipLabels={tips} series={[{ key: 'customers', label: 'Customers', color: PRIMARY, values: months.map((m) => m.customers) }]} ariaLabel="Paying customers by month" />
      </Card>
      <Card
        title="Cash at month end"
        figure={fmtUsd(d.cash.cashNow)}
        note={`Average burn ${fmtUsd(d.cash.avgMonthlyBurn)} a month`}
        table={{ columns: ['Month', 'Income', 'Expense', 'Cash'], rows: cash.map((m) => [fmtMonth(m.month, true), fmtUsd(m.income), fmtUsd(m.expense), fmtUsd(m.cash)]) }}
      >
        <Columns
          labels={cash.map((m, i) => fmtMonth(m.month, i === 0 || m.month.endsWith('-01')))}
          tipLabels={cash.map((m) => fmtMonth(m.month, true))}
          series={[{ key: 'cash', label: 'Cash', color: PRIMARY, values: cash.map((m) => m.cash) }]}
          format={(v) => fmtUsd(v, true)}
          ariaLabel="Cash at the end of each month"
        />
      </Card>
      <Card
        title="Runway"
        figure={runway === null ? '–' : `${runway} months`}
        note="Cash divided by the average monthly burn"
        table={{ columns: ['Month', 'Runway (months)'], rows: cash.map((m) => [fmtMonth(m.month, true), m.runway === null ? '–' : String(m.runway)]) }}
      >
        <div className="mx-meter" role="meter" aria-valuemin={0} aria-valuemax={scale} aria-valuenow={runway || 0} aria-label="Runway in months">
          <span className="mx-meter-fill" style={{ width: `${Math.max(0, Math.min(1, (runway || 0) / scale)) * 100}%`, background: below ? 'var(--color-error)' : PRIMARY }} />
          <span className="mx-meter-mark" style={{ left: `${(alert / scale) * 100}%` }} />
        </div>
        <div className="mx-meter-scale">
          <span>0</span>
          <span style={{ left: `${(alert / scale) * 100}%` }}>Alert {alert} mo</span>
          <span>{fmtInt(scale)} mo</span>
        </div>
        <div className={`mx-status${below ? ' is-bad' : ''}`}>
          {below ? <FiAlertTriangle size={14} /> : <FiCheckCircle size={14} />}
          {below ? `Below the ${alert}-month alert. Cash on hand is ${fmtUsd(d.cash.cashNow)}.` : `Above the ${alert}-month alert.`}
        </div>
      </Card>
    </Section>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Community: GitHub and social
// ────────────────────────────────────────────────────────────────────────────

function CommunitySection({ d, rangeName }: { d: any; rangeName: string }) {
  const repos = d.github.repos
  const main = repos.find((r) => r.repo === d.github.mainRepo) || repos[0]
  const totalStars = repos.reduce((s, r) => s + (r.stars || 0), 0)
  const social = d.social
  const colorOf = (i: number) => CAT[i % CAT.length]
  const totals = followerTotals(social)
  const followers = social.reduce((s, x) => s + (x.followers || 0), 0)
  const socialSeries = social.filter((s) => s.series.length).map((s) => ({ key: s.platform, label: s.label, color: colorOf(social.indexOf(s)), points: s.series }))

  return (
    <Section title="Community">
      <Card
        title="GitHub stars, CraftBot"
        figure={main && main.stars !== null ? fmtInt(main.stars) : '–'}
        note={main && main.series.length ? `${signed(main.change || 0)} since ${fmtDay(main.series[0].day)}` : rangeName}
        table={main ? { columns: ['Date', 'Stars'], rows: main.series.slice().reverse().map((p) => [fmtDay(p.day, true), fmtInt(p.value)]) } : null}
      >
        <TimeChart series={main ? [{ key: 'stars', label: 'Stars', color: PRIMARY, points: main.series }] : []} zeroBase={false} ariaLabel="CraftBot GitHub stars per day" />
      </Card>
      <Card
        title="Stars by repository"
        figure={fmtInt(totalStars)}
        note={`${repos.length} product repositories`}
        table={{ columns: ['Repository', 'Stars', `Change, ${rangeName.toLowerCase()}`], rows: repos.map((r) => [r.repo, r.stars === null ? '–' : fmtInt(r.stars), r.change === null ? '–' : signed(r.change)]) }}
      >
        <BarList
          rows={repos
            .filter((r) => r.stars !== null)
            .sort((a, b) => b.stars - a.stars)
            .map((r) => ({ label: r.name, value: r.stars, note: r.change ? signed(r.change) : '', href: `https://github.com/${r.repo}` }))}
          empty="No star counts yet."
        />
      </Card>
      <Card
        title="Social followers"
        figure={fmtInt(followers)}
        note={totals.length > 1 ? `${signed(totals[totals.length - 1].value - totals[0].value)} since ${fmtDay(totals[0].day)}` : 'All platforms'}
        legend={socialSeries.length > 1 ? <Legend items={socialSeries.map((s) => ({ label: s.label, color: s.color }))} /> : null}
        table={{
          columns: ['Date', ...socialSeries.map((s) => s.label)],
          rows: Array.from(new Set(socialSeries.flatMap((s) => s.points.map((p) => p.day))))
            .sort()
            .reverse()
            .map((day) => [fmtDay(day, true), ...socialSeries.map((s) => {
              const p = s.points.find((x) => x.day === day)
              return p ? fmtInt(p.value) : '–'
            })]),
        }}
      >
        <TimeChart series={socialSeries} ariaLabel="Followers per platform per day" />
      </Card>
      <Card
        title="Followers by platform"
        figure={`${social.length}`}
        note="Platforms with followers"
        table={{ columns: ['Platform', 'Handle', 'Followers'], rows: social.map((s) => [s.label, s.handle || '–', fmtInt(s.followers)]) }}
      >
        <BarList rows={social.map((s, i) => ({ label: s.label, value: s.followers, color: colorOf(i), href: s.url || undefined, note: s.handle }))} />
      </Card>
    </Section>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Website (craftbot.live via PostHog)
// ────────────────────────────────────────────────────────────────────────────

function WebSection({ d, rangeName }: { d: any; rangeName: string }) {
  const days = d.web.days
  const source = d.sources.find((s) => s.key === 'posthog') || {}
  const waiting = source.state === 'error' ? `PostHog sync failed: ${source.error}` : 'No PostHog data yet. The first sync runs within the hour.'
  const web = webWindow(days)
  const totalViews = days.reduce((s, x) => s + x.pageviews, 0)
  const totalNew = days.reduce((s, x) => s + x.newVisitors, 0)
  const rows = days.slice().reverse().map((x) => [fmtDay(x.day, true), fmtInt(x.visitors), fmtInt(x.newVisitors), fmtInt(x.pageviews)])
  const table = { columns: ['Date', 'Visitors', 'New visitors', 'Page views'], rows }
  const visitorSeries = [
    { key: 'visitors', label: 'Visitors', color: CAT[0], points: days.map((x) => ({ day: x.day, value: x.visitors })) },
    { key: 'new', label: 'New visitors', color: CAT[1], points: days.map((x) => ({ day: x.day, value: x.newVisitors })) },
  ]
  return (
    <Section title="Website, craftbot.live">
      <Card
        title="Visitors per day"
        figure={web.last === null ? '–' : fmtInt(web.last)}
        note={web.last === null ? 'PostHog' : `7-day average · ${fmtInt(totalNew)} new visitors, ${rangeName.toLowerCase()}`}
        legend={days.length ? <Legend items={visitorSeries.map((s) => ({ label: s.label, color: s.color }))} /> : null}
        table={table}
      >
        <TimeChart series={days.length ? visitorSeries : []} empty={waiting} ariaLabel="Unique visitors and new visitors per day" />
      </Card>
      <Card
        title="Top countries"
        note="Unique visitors, last 30 days"
        table={{ columns: ['Country', 'Visitors'], rows: d.web.countries.map((c) => [countryName(c.country), fmtInt(c.visitors)]) }}
      >
        <BarList rows={d.web.countries.map((c) => ({ label: countryName(c.country), value: c.visitors }))} empty={waiting} />
      </Card>
      <Card title="Page views per day" figure={fmtCompact(totalViews)} note={rangeName} table={table}>
        <TimeChart series={days.length ? [{ key: 'pv', label: 'Page views', color: PRIMARY, points: days.map((x) => ({ day: x.day, value: x.pageviews })) }] : []} area empty={waiting} ariaLabel="Page views per day" />
      </Card>
      <Card
        title="Top events"
        note="Event count, last 30 days"
        table={{ columns: ['Event', 'Count', 'People'], rows: d.web.events.map((e) => [e.event, fmtInt(e.count), fmtInt(e.people)]) }}
      >
        <BarList rows={d.web.events.map((e) => ({ label: e.event, value: e.count, note: `${fmtInt(e.people)} people` }))} format={fmtCompact} empty={waiting} />
      </Card>
    </Section>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Pipeline (CRM)
// ────────────────────────────────────────────────────────────────────────────

function PipelineSection({ d, rangeName }: { d: any; rangeName: string }) {
  const crm = d.crm
  const count = (s: string) => (crm.statuses.find((x) => x.status === s) || {}).count || 0
  const reached = count('Contacted') + count('Replied') + count('Accepted') + count('Declined')
  const responses = count('Replied') + count('Accepted') + count('Declined')
  const weekly = crm.weekly
  const stageKeys = STAGES.map((s) => ({ key: s.key, label: s.key, color: s.color }))

  return (
    <Section title="Pipeline">
      <Card
        title="Relationships by stage"
        figure={fmtInt(crm.total)}
        note={`Stage mix of each of the ${crm.tracks.length} CRM tracks`}
        legend={<Legend items={STAGES.map((s) => ({ label: s.key, color: s.color, kind: 'rect' }))} />}
        table={{ columns: ['Track', ...STAGES.map((s) => s.key), 'Total'], rows: crm.tracks.map((t) => [t.label, ...STAGES.map((s) => fmtInt(t.statuses[s.key] || 0)), fmtInt(t.total)]) }}
      >
        <StackRows rows={crm.tracks.map((t) => ({ label: t.label, parts: t.statuses }))} keys={stageKeys} normalize />
      </Card>
      <Card
        title="Responses"
        figure={reached ? `${((responses / reached) * 100).toFixed(1)}%` : '–'}
        note={`${fmtInt(responses)} responses from ${fmtInt(reached)} contacted`}
        table={{ columns: ['Stage', 'Relationships'], rows: crm.statuses.map((s) => [s.status, fmtInt(s.count)]) }}
      >
        <BarList rows={STAGES.map((s) => ({ label: s.key, value: count(s.key), color: s.color }))} />
      </Card>
      <Card
        title="Outreach per week"
        figure={fmtInt(weekly.reduce((s, w) => s + w.contacted, 0))}
        note={`Contacted, ${rangeName.toLowerCase()}, by last contact date`}
        legend={weekly.length ? <Legend items={[{ label: 'Contacted', color: CAT[0], kind: 'rect' }, { label: 'Verified', color: CAT[2], kind: 'rect' }]} /> : null}
        table={{ columns: ['Week of', 'Contacted', 'Verified'], rows: weekly.slice().reverse().map((w) => [fmtDay(w.week, true), fmtInt(w.contacted), fmtInt(w.verified)]) }}
        className="mx-span-2"
      >
        <Columns
          labels={weekly.map((w) => fmtDay(w.week))}
          tipLabels={weekly.map((w) => `Week of ${fmtDay(w.week, true)}`)}
          series={[
            { key: 'contacted', label: 'Contacted', color: CAT[0], values: weekly.map((w) => w.contacted) },
            { key: 'verified', label: 'Verified', color: CAT[2], values: weekly.map((w) => w.verified) },
          ]}
          labelLast={false}
          ariaLabel="Relationships contacted and verified per week"
        />
      </Card>
    </Section>
  )
}

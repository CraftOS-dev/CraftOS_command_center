// @ts-nocheck
/**
 * Investor dashboard: the page investor accounts open, and the team's preview
 * of it. Every figure comes from the app's own sources (lib_investor.js), so it
 * always agrees with Money, Mission and Metrics.
 *
 *   Period          one switch (30 days, 90 days, 12 months, all) drives every
 *                   tile, the explorer and its table
 *   Key numbers     grouped tiles (revenue, cash, users, community); clicking a
 *                   tile opens it in the explorer
 *   Explorer        the selected metric over the period, as a chart or a table,
 *                   with a plain summary and a CSV download
 *   Funnel          the last 30 days from website visit to a created instance
 *   Countries       where website visitors came from (last 30 days)
 *   Roadmap, goals and team; data freshness
 *
 * Three presentations of the same page:
 *   owner       inside the app for the team (Refresh, Save as PDF, Investor mode)
 *   presenting  Investor mode: the whole app is this page (Save as PDF, Exit)
 *   account     an investor's own account, inside the investor shell
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { FiDownload, FiLogOut, FiMaximize2, FiPrinter, FiRefreshCw } from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button } from '../ui'
import { PageHeader } from '../common/PageHeader'
import { api } from '../../api'
import { useInvestorMode } from '../../investorMode'
import { useCachedState } from '../../services/queryCache'
import { BarList, ChartEmpty, Columns, DataTable, Spark, TimeChart, Tooltip, dayMs, fmtDay, fmtInt, fmtMonth, fmtUsd, niceTicks, useWidth } from '../metrics/charts'
import { Delta } from './OperationsMetrics'

const POLL_MS = 60_000
const PRIMARY = 'var(--color-primary)'
const DONE = 'var(--color-success)'
const NOW = 'var(--color-warning)'
const NEXT = 'var(--color-primary)'

const pct = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : null)
const signed = (v: number, f = fmtInt) => (v > 0 ? `+${f(v)}` : v < 0 ? `-${f(Math.abs(v))}` : f(0))
const fmtPct = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`
const fmtQuarter = (q: string) => (/^\d{4}-Q[1-4]$/.test(q || '') ? `${q.slice(5)} ${q.slice(0, 4)}` : q || '')
const fmtMonths = (v: number) => (v <= 0 ? '0 mo' : `${v.toFixed(v >= 10 ? 0 : 1)} mo`)

function addMonths(month: string, n: number): string {
  let y = Number(month.slice(0, 4))
  let m = Number(month.slice(5, 7)) - 1 + n
  y += Math.floor(m / 12)
  m = ((m % 12) + 12) % 12
  return `${y}-${String(m + 1).padStart(2, '0')}`
}

function addDays(day: string, n: number): string {
  return new Date(dayMs(day) + n * 86400000).toISOString().slice(0, 10)
}

function ago(iso: string): string {
  const t = Date.parse(iso.length === 10 ? `${iso}T00:00:00Z` : iso)
  if (isNaN(t)) return iso
  const s = Math.max(0, (Date.now() - t) / 1000)
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

const readPref = (key: string, fallback: string) => {
  try {
    return localStorage.getItem(key) || fallback
  } catch {
    return fallback
  }
}
const writePref = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* private mode: the choice lasts for this visit */
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Periods and series arithmetic
// ────────────────────────────────────────────────────────────────────────────

const PERIODS = [
  { key: '30d', label: '30D', name: 'last 30 days', days: 30 },
  { key: '90d', label: '90D', name: 'last 90 days', days: 90 },
  { key: '12m', label: '12M', name: 'last 12 months', days: 365 },
  { key: 'all', label: 'All', name: 'all time', days: 0 },
]

type Point = { day: string; value: number }
type Bucket = { key: string; label: string; tip: string; value: number }

/** The period's window: first day (inclusive), its length, and the first month. */
function windowOf(period, today: string) {
  const p = PERIODS.find((x) => x.key === period) || PERIODS[1]
  const since = p.days ? addDays(today, -(p.days - 1)) : '0000-00-00'
  return { ...p, since, sinceMonth: since.slice(0, 7) }
}

/** Monthly rows inside the window; at least the last two, so a change can be read. */
function monthsIn(rows: any[], w) {
  const inside = rows.filter((r) => r.month >= w.sinceMonth)
  return inside.length >= 2 ? inside : rows.slice(-2)
}

const pointsIn = (pts: Point[], from: string, to = '9999-12-31') => pts.filter((p) => p.day >= from && p.day <= to)

function weekOf(day: string) {
  const t = new Date(dayMs(day))
  const dow = (t.getUTCDay() + 6) % 7
  return addDays(day, -dow)
}

/** Daily points grouped by day, week or month; sum (counts) or average per day. */
function bucketize(pts: Point[], gran: 'day' | 'week' | 'month', agg: 'sum' | 'avg'): Bucket[] {
  const groups = new Map<string, number[]>()
  pts.forEach((p) => {
    const k = gran === 'day' ? p.day : gran === 'week' ? weekOf(p.day) : p.day.slice(0, 7)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(p.value)
  })
  return Array.from(groups.entries())
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([k, vals], i, arr) => {
      const sum = vals.reduce((s, v) => s + v, 0)
      const value = agg === 'avg' ? sum / vals.length : sum
      const first = i === 0
      if (gran === 'month') return { key: k, label: fmtMonth(k, first || k.endsWith('-01')), tip: fmtMonth(k, true), value }
      if (gran === 'week') return { key: k, label: fmtDay(k), tip: `Week of ${fmtDay(k, true)}`, value }
      return { key: k, label: fmtDay(k), tip: fmtDay(k, true), value }
    })
}

const granOf = (w) => (w.days && w.days <= 31 ? 'day' : w.days && w.days <= 92 ? 'week' : 'month')

// ────────────────────────────────────────────────────────────────────────────
// Metrics: one definition per tile, read for the current period
// ────────────────────────────────────────────────────────────────────────────

const GROUPS = [
  { key: 'revenue', label: 'Revenue' },
  { key: 'cash', label: 'Cash' },
  { key: 'users', label: 'Users' },
  { key: 'community', label: 'Community' },
]

/**
 * Every metric answers, for a window: its headline value, a delta line, the
 * sparkline, the explorer chart, the table rows and a one-sentence summary.
 */
function buildMetrics(d, w) {
  const out = []
  const today = d.today || new Date().toISOString().slice(0, 10)
  const usd = (v) => fmtUsd(v)
  const usdC = (v) => fmtUsd(v, true)

  // ---- Revenue: monthly rows from Stripe --------------------------------
  const monthly = (key, group, label, pick, format, extra = {}) => {
    const rows = monthsIn(d.revenue, w).map((m) => ({ month: m.month, value: pick(m) })).filter((r) => r.value !== null)
    const cur = rows[rows.length - 1]
    const first = rows[0]
    const change = cur && first && rows.length > 1 ? pct(cur.value, first.value) : null
    out.push({
      key, group, label, format,
      value: cur ? format(cur.value) : '–',
      empty: !rows.length,
      delta: (
        <Delta
          value={change}
          goodWhenUp={extra.goodWhenUp !== false}
          text={change === null ? (cur ? fmtMonth(cur.month, true) : 'No Stripe data yet') : `${fmtPct(change)} since ${fmtMonth(first.month, true)}`}
        />
      ),
      sub: extra.sub ? extra.sub(cur) : undefined,
      spark: rows.map((r) => r.value),
      chart: { type: 'columns', buckets: rows.map((r, i) => ({ key: r.month, label: fmtMonth(r.month, i === 0 || r.month.endsWith('-01')), tip: fmtMonth(r.month, true), value: r.value })) },
      table: { head: ['Month', label], rows: rows.map((r) => [fmtMonth(r.month, true), format(r.value)]), csv: rows.map((r) => [r.month, r.value]) },
      summary:
        !cur ? 'No Stripe revenue has been recorded yet.'
        : rows.length < 2 ? `${label} is ${format(cur.value)} in ${fmtMonth(cur.month, true)}.`
        : `${label} ${cur.value > first.value ? 'rose' : cur.value < first.value ? 'fell' : 'held'} from ${format(first.value)} in ${fmtMonth(first.month, true)} to ${format(cur.value)} in ${fmtMonth(cur.month, true)}${change === null ? '' : ` (${fmtPct(change)})`}.`,
    })
  }
  const lastRev = d.revenue[d.revenue.length - 1]
  monthly('mrr', 'revenue', 'MRR', (m) => m.mrr, usd, { sub: () => (lastRev ? `ARR ${usdC(lastRev.arr)}` : undefined) })
  monthly('customers', 'revenue', 'Paying customers', (m) => m.customers, fmtInt)
  monthly('arpa', 'revenue', 'Revenue per customer', (m) => (m.customers ? m.mrr / m.customers : null), usd, { sub: () => 'MRR per paying customer' })

  // ---- Cash: the ledger, month-end balances and money in and out ---------
  const c = d.cash
  const cm = monthsIn(c.months, w)
  const prevEnd = c.months.length >= 2 ? c.months[c.months.length - 2] : null
  const runway = c.runwayMonths
  const known = runway !== null && runway !== undefined
  const cashSummary = `${fmtUsd(c.cashNow)} on hand. Net burn averaged ${fmtUsd(c.avgMonthlyBurn)} a month over the last 3 closed months. ${
    !known ? 'Runway needs a closed month of spending.' : runway > 0 ? `At that rate, cash lasts about ${fmtMonths(runway)}, until around ${fmtMonth(c.cashOutMonth, true)}.` : 'Cash on hand is below zero.'
  }`
  const cashTable = { head: ['Month', 'Cash at month end', 'Money in', 'Money out'], rows: cm.map((m) => [fmtMonth(m.month, true), fmtUsd(m.cash), fmtUsd(m.income), fmtUsd(m.expense)]), csv: cm.map((m) => [m.month, m.cash, m.income, m.expense]), csvHead: ['month', 'cash', 'money_in', 'money_out'] }
  out.push({
    key: 'cash', group: 'cash', label: 'Cash on hand', format: usd,
    value: fmtUsd(c.cashNow),
    empty: !c.months.length,
    delta: <Delta value={prevEnd ? c.cashNow - prevEnd.cash : null} text={!prevEnd ? 'Cash ledger' : c.cashNow === prevEnd.cash ? `Unchanged since ${fmtMonth(prevEnd.month)} end` : `${signed(c.cashNow - prevEnd.cash, usdC)} since ${fmtMonth(prevEnd.month)} end`} />,
    spark: cm.map((m) => m.cash),
    chart: { type: 'runway', months: cm },
    table: cashTable,
    summary: cashSummary,
  })
  out.push({
    key: 'burn', group: 'cash', label: 'Net burn', format: usd,
    value: fmtUsd(c.avgMonthlyBurn),
    empty: !c.months.length,
    delta: <span className="mx-delta">Average of the last 3 closed months</span>,
    spark: cm.map((m) => m.netBurn),
    chart: { type: 'columns', buckets: cm.map((m, i) => ({ key: m.month, label: fmtMonth(m.month, i === 0 || m.month.endsWith('-01')), tip: fmtMonth(m.month, true), value: m.netBurn })) },
    table: { head: ['Month', 'Net burn', 'Money in', 'Money out'], rows: cm.map((m) => [fmtMonth(m.month, true), fmtUsd(m.netBurn), fmtUsd(m.income), fmtUsd(m.expense)]), csv: cm.map((m) => [m.month, m.netBurn, m.income, m.expense]), csvHead: ['month', 'net_burn', 'money_in', 'money_out'] },
    summary: c.months.length ? `Net burn (money out minus money in) averaged ${fmtUsd(c.avgMonthlyBurn)} a month over the last 3 closed months.` : 'No cash ledger entries yet.',
  })
  out.push({
    key: 'runway', group: 'cash', label: 'Runway', format: fmtMonths,
    value: !known ? '–' : fmtMonths(runway),
    empty: !known,
    delta: <span className="mx-delta">{!known ? 'Needs a closed month of spending' : runway > 0 ? `Cash out around ${fmtMonth(c.cashOutMonth, true)}` : 'Cash on hand is below zero'}</span>,
    chart: { type: 'runway', months: cm },
    table: cashTable,
    summary: cashSummary,
  })

  // ---- Users: daily product and website series ---------------------------
  const flow = (key, label, pts: Point[], agg: 'sum' | 'avg', noun: string) => {
    const inside = pointsIn(pts, w.since, today)
    const total = inside.reduce((s, p) => s + p.value, 0)
    const avg = inside.length ? total / inside.length : 0
    const headline = agg === 'avg' ? avg : total
    // The previous window of the same length, when the history covers it.
    let prev = null
    if (w.days && pts.length && pts[0].day <= addDays(w.since, -w.days)) {
      const before = pointsIn(pts, addDays(w.since, -w.days), addDays(w.since, -1))
      const sum = before.reduce((s, p) => s + p.value, 0)
      prev = agg === 'avg' ? (before.length ? sum / before.length : null) : sum
    }
    const change = prev !== null ? pct(headline, prev) : null
    const gran = granOf(w)
    const buckets = bucketize(inside, gran, agg)
    const fmtV = agg === 'avg' ? (v) => (v < 10 ? v.toFixed(1) : fmtInt(v)) : fmtInt
    const per = gran === 'day' ? 'Day' : gran === 'week' ? 'Week of' : 'Month'
    out.push({
      key, group: 'users', label, format: fmtV,
      value: inside.length ? fmtV(headline) : '–',
      empty: !inside.length,
      delta: (
        <Delta
          value={change === null ? null : headline - prev}
          text={!inside.length ? 'No data yet' : change === null ? (prev === 0 && headline > 0 ? 'None in the period before' : w.days ? 'No earlier period to compare' : `Since ${fmtDay(inside[0].day, true)}`) : `${fmtPct(change)} vs the ${w.days} days before`}
        />
      ),
      sub: agg === 'avg' ? 'Average a day' : undefined,
      spark: buckets.map((b) => b.value),
      chart: agg === 'avg'
        ? { type: 'area', points: gran === 'day' ? inside : buckets.map((b) => ({ day: gran === 'month' ? `${b.key}-01` : b.key, value: b.value })) }
        : { type: 'columns', buckets },
      table: {
        head: [per, agg === 'avg' ? `${label} (average a day)` : label],
        rows: buckets.map((b) => [b.tip, fmtV(b.value)]),
        csv: buckets.map((b) => [b.key, agg === 'avg' ? Math.round(b.value * 10) / 10 : b.value]),
      },
      summary: !inside.length
        ? `No ${noun} have been recorded yet. The hourly sync collects them from PostHog.`
        : `${agg === 'avg' ? `${fmtV(avg)} ${noun} a day on average` : `${fmtInt(total)} ${noun}`} over the ${w.days ? w.name : `period since ${fmtDay(inside[0].day, true)}`}${
            change === null ? '' : `, ${change >= 0 ? `${fmtPct(change).slice(1)} more` : `${fmtPct(-change).slice(1)} fewer`} than the ${w.days} days before`
          }.`,
    })
  }
  flow('visitors', 'Website visitors', d.series.visitors, 'avg', 'visitors')
  flow('signups', 'Signups', d.series.signups, 'sum', 'signups')
  flow('instances', 'Instances created', d.series.instances, 'sum', 'instances created')
  flow('waitlist', 'Waitlist joins', d.series.waitlist, 'sum', 'waitlist joins')

  // ---- Community: running totals ------------------------------------------
  const stock = (key, label, noun, pts: Point[], latest, sub) => {
    const inside = pointsIn(pts, w.since, today)
    const first = inside[0]
    const lastV = latest !== null && latest !== undefined ? latest : inside.length ? inside[inside.length - 1].value : null
    const change = first && lastV !== null && inside.length > 1 ? lastV - first.value : null
    out.push({
      key, group: 'community', label, format: fmtInt,
      value: lastV === null ? '–' : fmtInt(lastV),
      empty: lastV === null,
      delta: <Delta value={change} text={change === null ? 'No history yet' : `${signed(change)} since ${fmtDay(first.day, true)}`} />,
      sub,
      spark: inside.map((p) => p.value),
      chart: { type: 'line', points: inside },
      table: { head: ['Day', label], rows: inside.slice().reverse().map((p) => [fmtDay(p.day, true), fmtInt(p.value)]), csv: inside.map((p) => [p.day, p.value]) },
      summary: lastV === null ? `No ${noun} recorded yet.` : `${fmtInt(lastV)} ${noun}${change === null ? '' : `, ${change >= 0 ? `${fmtInt(change)} more` : `${fmtInt(-change)} fewer`} than on ${fmtDay(first.day, true)}`}.`,
    })
  }
  const gh = d.github
  stock('stars', gh.mainName ? `${gh.mainName} GitHub stars` : 'GitHub stars', gh.mainName ? `GitHub stars on ${gh.mainName}` : 'GitHub stars', d.series.stars, gh.stars, gh.repoCount > 1 ? `${fmtInt(gh.totalStars)} across ${gh.repoCount} repos` : undefined)
  const platformNames = d.community.platforms.map((p) => p.label)
  const followerNoun = platformNames.length ? `followers across ${platformNames.length > 1 ? `${platformNames.slice(0, -1).join(', ')} and ${platformNames[platformNames.length - 1]}` : platformNames[0]}` : 'followers'
  stock('followers', 'Followers', followerNoun, d.series.followers, d.community.followers || null, d.community.platforms.map((p) => `${p.label} ${fmtInt(p.followers)}`).join(' · ') || undefined)
  return out
}

// ────────────────────────────────────────────────────────────────────────────
// Page
// ────────────────────────────────────────────────────────────────────────────

export function InvestorView({ mode = 'owner' }: { mode?: 'owner' | 'presenting' | 'account' }) {
  const presenting = mode === 'presenting'
  const account = mode === 'account'
  const { enter, exit } = useInvestorMode()
  const [d, setD] = useCachedState<any>('investor-overview', null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [period, setPeriod] = useState(() => readPref('ccc-iv-period', '90d'))
  const [metric, setMetric] = useState(() => readPref('ccc-iv-metric', 'mrr'))

  const load = useCallback(async () => {
    try {
      setD(await api.investorOverview())
      setError('')
    } catch (e: any) {
      setError(e?.message || 'Could not load the investor dashboard')
    }
  }, [])

  useEffect(() => {
    load()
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

  // Save as PDF prints this page alone: the app's chrome is dropped by the
  // print styles while this page is on screen.
  useEffect(() => {
    document.body.classList.add('iv-printable')
    return () => document.body.classList.remove('iv-printable')
  }, [])

  const pickPeriod = (p: string) => {
    setPeriod(p)
    writePref('ccc-iv-period', p)
  }
  const pickMetric = (m: string) => {
    setMetric(m)
    writePref('ccc-iv-metric', m)
  }

  const refresh = async () => {
    setRefreshing(true)
    try {
      const r = await api.metricsRefresh(90)
      await load()
      const failed = (r.refresh || []).filter((x) => !x.ok)
      if (failed.length) toast.warn(`Synced with issues: ${failed.map((x) => x.name).join(', ')}`)
      else toast.success('All sources synced')
    } catch (e: any) {
      toast.error(e?.message || 'Refresh failed')
    } finally {
      setRefreshing(false)
    }
  }

  const w = useMemo(() => windowOf(period, d?.today || new Date().toISOString().slice(0, 10)), [period, d?.today])
  const metrics = useMemo(() => (d ? buildMetrics(d, w) : []), [d, w])
  const selected = metrics.find((m) => m.key === metric) || metrics[0]

  const asOf = d ? new Date(d.asOf).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : ''
  const company = d?.company || ''
  const periodSwitch = (
    <div className="mx-range" role="radiogroup" aria-label="Period">
      {PERIODS.map((p) => (
        <button key={p.key} type="button" role="radio" aria-checked={period === p.key} title={p.name[0].toUpperCase() + p.name.slice(1)} className={period === p.key ? 'is-on' : ''} onClick={() => pickPeriod(p.key)}>
          {p.label}
        </button>
      ))}
    </div>
  )
  const subtitle = [company, asOf ? `As of ${asOf}` : ''].filter(Boolean).join(' · ')

  return (
    <div className={`iv-page iv-print-root${refreshing ? ' is-dim' : ''}`}>
      {presenting ? (
        <div className="iv-bar">
          <div className="iv-brand">
            <div className="iv-brand-name">{company || 'Investor dashboard'}</div>
            <div className="iv-brand-sub">{[company ? 'Investor dashboard' : '', asOf ? `As of ${asOf}` : ''].filter(Boolean).join(' · ')}</div>
          </div>
          <div className="iv-actions iv-no-print">
            {periodSwitch}
            <Button size="sm" variant="secondary" icon={<FiPrinter size={13} />} onClick={() => window.print()}>
              Save as PDF
            </Button>
            <Button size="sm" variant="ghost" icon={<FiLogOut size={13} />} onClick={exit}>
              Exit investor mode
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="iv-no-print">
            <PageHeader
              title="Investor dashboard"
              subtitle={subtitle}
              actions={
                <div className="mx-actions">
                  {periodSwitch}
                  {!account && (
                    <Button size="sm" variant="secondary" icon={<FiRefreshCw size={13} className={refreshing ? 'mx-spin' : ''} />} onClick={refresh} disabled={refreshing}>
                      {refreshing ? 'Syncing…' : 'Refresh'}
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" icon={<FiPrinter size={13} />} onClick={() => window.print()} disabled={!d}>
                    Save as PDF
                  </Button>
                  {!account && (
                    <Button size="sm" icon={<FiMaximize2 size={13} />} onClick={enter}>
                      Investor mode
                    </Button>
                  )}
                </div>
              }
            />
          </div>
          <div className="iv-bar iv-print-only">
            <div className="iv-brand">
              <div className="iv-brand-name">{company || 'Investor dashboard'}</div>
              <div className="iv-brand-sub">{[company ? 'Investor dashboard' : '', asOf ? `As of ${asOf}` : '', w.name ? `Period: ${w.name}` : ''].filter(Boolean).join(' · ')}</div>
            </div>
          </div>
        </>
      )}

      {!d ? (
        <div className="mx-card mx-loading">{error || 'Loading the investor dashboard…'}</div>
      ) : (
        <>
          <UpdateCard u={d.update} />
          <KeyNumbers metrics={metrics} selected={selected?.key} onSelect={pickMetric} />
          {selected && <Explorer m={selected} w={w} d={d} />}
          <div className="iv-grid-2">
            <FunnelCard f={d.funnel} />
            <CountriesCard countries={d.countries} />
          </div>
          <RoadmapSection r={d.roadmap} />
          {d.team.length ? (
            <div className="iv-split">
              <GoalsCard g={d.goals} />
              <TeamCard team={d.team} />
            </div>
          ) : (
            <GoalsCard g={d.goals} />
          )}
          <Sources sources={d.sources} />
        </>
      )}
    </div>
  )
}

/** Investor mode: the whole app is the Investor dashboard. */
export function InvestorModeShell() {
  return (
    <div className="iv-shell">
      <div className="iv-shell-inner">
        <InvestorView mode="presenting" />
      </div>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Key numbers: grouped, clickable tiles
// ────────────────────────────────────────────────────────────────────────────

function KeyNumbers({ metrics, selected, onSelect }) {
  return (
    <div className="iv-groups">
      {GROUPS.map((g) => {
        const tiles = metrics.filter((m) => m.group === g.key)
        if (!tiles.length) return null
        return (
          <section key={g.key} className="iv-group" aria-label={g.label}>
            <h2 className="iv-group-title">{g.label}</h2>
            <div className="iv-group-tiles">
              {tiles.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  className={`mx-tile iv-tile${selected === m.key ? ' is-on' : ''}`}
                  aria-pressed={selected === m.key}
                  title={`Show ${m.label} in the chart below`}
                  onClick={() => onSelect(m.key)}
                >
                  <span className="mx-tile-label">{m.label}</span>
                  <span className="mx-tile-value">{m.value}</span>
                  <span className="mx-tile-foot">
                    {m.delta}
                    {m.sub && <span className="mx-tile-sub">{m.sub}</span>}
                  </span>
                  {m.spark && m.spark.length > 1 ? <Spark values={m.spark} /> : <span className="iv-tile-spacer" aria-hidden="true" />}
                </button>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Explorer: the selected metric over the period
// ────────────────────────────────────────────────────────────────────────────

function Explorer({ m, w, d }) {
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const groupLabel = (GROUPS.find((g) => g.key === m.group) || {}).label || ''
  const download = () => {
    const head = m.table.csvHead || [m.table.head[0].toLowerCase().replace(/\s+/g, '_'), m.key]
    const lines = [head.join(',')].concat(m.table.csv.map((r) => r.map((c) => (typeof c === 'string' && /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')))
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${m.key}-${w.key}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <section className="mx-card iv-explorer" aria-label={`${m.label} over the ${w.name}`}>
      <header className="mx-card-head">
        <div style={{ minWidth: 0 }}>
          <h3 className="mx-card-title">
            {m.label}
            <span className="iv-explorer-scope">
              {groupLabel} · {w.name}
            </span>
          </h3>
          <div className="mx-card-figure">
            <span className="mx-figure">{m.value}</span>
            {m.delta}
          </div>
        </div>
        <div className="mx-actions iv-no-print">
          <div className="mx-range" role="radiogroup" aria-label="Show as">
            <button type="button" role="radio" aria-checked={view === 'chart'} className={view === 'chart' ? 'is-on' : ''} onClick={() => setView('chart')}>
              Chart
            </button>
            <button type="button" role="radio" aria-checked={view === 'table'} className={view === 'table' ? 'is-on' : ''} onClick={() => setView('table')}>
              Table
            </button>
          </div>
          <button type="button" className="mx-icon-btn" title="Download as CSV" aria-label={`Download ${m.label} as CSV`} onClick={download} disabled={!m.table.csv.length}>
            <FiDownload size={14} />
          </button>
        </div>
      </header>
      <p className="iv-explorer-summary">{m.summary}</p>
      <div key={`${m.key}-${w.key}-${view}`} className="iv-explorer-body">
        {view === 'table' ? (
          m.table.rows.length ? <DataTable columns={m.table.head} rows={m.table.rows} /> : <ChartEmpty height={120} message="No data in this period yet." />
        ) : (
          <ExplorerChart m={m} d={d} />
        )}
      </div>
    </section>
  )
}

function ExplorerChart({ m, d }) {
  const ch = m.chart
  const H = 280
  if (ch.type === 'runway') {
    const c = d.cash
    return <RunwayChart months={ch.months} cashNow={c.cashNow} burn={c.avgMonthlyBurn} runway={c.runwayMonths} currentMonth={c.currentMonth} height={H} />
  }
  if (ch.type === 'columns') {
    return (
      <Columns
        labels={ch.buckets.map((b) => b.label)}
        tipLabels={ch.buckets.map((b) => b.tip)}
        series={[{ key: m.key, label: m.label, color: PRIMARY, values: ch.buckets.map((b) => b.value) }]}
        format={m.format}
        height={H}
        empty="No data in this period yet."
        ariaLabel={`${m.label} over the period`}
      />
    )
  }
  return (
    <TimeChart
      series={ch.points.length ? [{ key: m.key, label: m.label, color: PRIMARY, points: ch.points }] : []}
      area={ch.type === 'area'}
      zeroBase={ch.type === 'area'}
      format={m.format}
      height={H}
      empty="No data in this period yet."
      ariaLabel={`${m.label} over the period`}
    />
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Funnel and countries (last 30 days)
// ────────────────────────────────────────────────────────────────────────────

function FunnelCard({ f }) {
  const steps = f?.steps || []
  const top = steps.length ? steps[0].people : 0
  return (
    <section className="mx-card">
      <header className="mx-card-head">
        <div style={{ minWidth: 0 }}>
          <h3 className="mx-card-title">From visit to instance</h3>
          <div className="mx-note">People per step in the last {f?.days || 30} days{f?.at ? `, updated ${ago(f.at)}` : ''}</div>
        </div>
      </header>
      <BarList
        rows={steps.map((s, i) => ({
          label: s.label,
          value: s.people,
          note: i && top ? `${((s.people / top) * 100).toFixed(s.people / top < 0.1 ? 1 : 0)}%` : undefined,
        }))}
        empty="No website or product events in the last 30 days."
      />
      {steps.length > 0 && <div className="mx-note">Percentages are of website visitors.</div>}
    </section>
  )
}

let regionNames = null
function countryName(code: string) {
  try {
    if (!regionNames) regionNames = new Intl.DisplayNames(['en'], { type: 'region' })
    return regionNames.of(code) || code
  } catch {
    return code
  }
}

function CountriesCard({ countries }) {
  const rows = countries || []
  return (
    <section className="mx-card">
      <header className="mx-card-head">
        <div style={{ minWidth: 0 }}>
          <h3 className="mx-card-title">Where visitors come from</h3>
          <div className="mx-note">Website visitors by country, last 30 days</div>
        </div>
      </header>
      <BarList rows={rows.map((c) => ({ label: countryName(c.country), value: c.visitors }))} color="var(--mx-c1)" empty="No visitor locations yet." />
    </section>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Latest update
// ────────────────────────────────────────────────────────────────────────────
function UpdateCard({ u }: { u: any }) {
  if (!u || (!u.highlights.trim() && !u.asks.trim())) return null
  const period = /^\d{4}-\d{2}$/.test(u.periodMonth) ? fmtMonth(u.periodMonth, true) : u.periodMonth
  return (
    <section className="mx-card">
      <header className="mx-card-head">
        <div style={{ minWidth: 0 }}>
          <h3 className="mx-card-title">{u.title || 'Latest update'}</h3>
          {period && <div className="mx-note">{period}</div>}
        </div>
      </header>
      <div className="iv-update-cols">
        {u.highlights.trim() && (
          <div>
            <div className="iv-label">Highlights</div>
            <div className="iv-text">{u.highlights.trim()}</div>
          </div>
        )}
        {u.asks.trim() && (
          <div>
            <div className="iv-label">Asks</div>
            <div className="iv-text">{u.asks.trim()}</div>
          </div>
        )}
      </div>
    </section>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Cash and runway chart
// ────────────────────────────────────────────────────────────────────────────

/**
 * Month-end cash (solid) and the straight line from today's cash to zero at the
 * current burn (dashed), shown up to 24 months ahead.
 */
function RunwayChart({ months, cashNow, burn, runway, currentMonth, height = 240 }: any) {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  if (!months.length) {
    return (
      <div ref={ref}>
        <ChartEmpty height={height} message="No cash ledger entries yet." />
      </div>
    )
  }
  const nowIdx = months.length - 1
  const projecting = runway !== null && runway !== undefined && runway > 0 && cashNow > 0 && burn > 0
  const horizon = projecting ? Math.min(runway, 24) : 0
  const last = nowIdx + (projecting ? Math.max(3, Math.ceil(horizon)) : 0)
  const monthAt = (i: number) => (i <= nowIdx ? months[i].month : addMonths(currentMonth, i - nowIdx))
  const valueAt = (i: number) => (i <= nowIdx ? months[i].cash : i - nowIdx <= horizon ? Math.max(0, cashNow - burn * (i - nowIdx)) : null)

  const values = months.map((m) => m.cash).concat(projecting ? [cashNow, 0] : [])
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4)
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]
  const tickLabels = ticks.map((t) => fmtUsd(t, true))
  const padL = Math.max(...tickLabels.map((t) => t.length)) * 7 + 12
  const padR = 16
  const padT = 22
  const padB = 26
  const W = Math.max(width, 200)
  const innerW = Math.max(10, W - padL - padR)
  const innerH = height - padT - padB
  const xOf = (i: number) => padL + (last === 0 ? innerW / 2 : (i / last) * innerW)
  const yOf = (v: number) => padT + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH
  const base = yOf(Math.max(yMin, Math.min(0, yMax)))

  const line = months.map((m, i) => `${i ? 'L' : 'M'}${xOf(i).toFixed(1)},${yOf(m.cash).toFixed(1)}`).join('')
  const area = `${line}L${xOf(nowIdx).toFixed(1)},${base}L${xOf(0).toFixed(1)},${base}Z`
  const endI = nowIdx + horizon
  const endV = Math.max(0, cashNow - burn * horizon)
  const cashOut = projecting && runway <= 24
  const cashOutMonth = cashOut ? fmtMonth(addMonths(currentMonth, Math.floor(runway)), true) : ''

  const everyNth = Math.max(1, Math.ceil((last + 1) / Math.max(2, Math.floor(innerW / 64))))
  // Years on January labels; on the first label only when no January is shown.
  const shown = Array.from({ length: last + 1 }, (_, i) => i).filter(
    (i) => i === nowIdx || (i % everyNth === 0 && Math.abs(i - nowIdx) >= Math.max(1, everyNth / 2)),
  )
  const janShown = shown.some((i) => i !== nowIdx && monthAt(i).endsWith('-01'))
  const hoverValue = hover !== null ? valueAt(hover) : null

  return (
    <div ref={ref} className="mx-chart" style={{ height }}>
      {width > 0 && (
        <svg
          width={W}
          height={height}
          viewBox={`0 0 ${W} ${height}`}
          tabIndex={0}
          role="img"
          aria-label={`Cash at the end of each month${cashOut ? `, projected to reach zero around ${cashOutMonth}` : ''}`}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            const i = Math.round(((e.clientX - r.left - padL) / innerW) * last)
            setHover(Math.max(0, Math.min(last, i)))
          }}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault()
              const cur = hover === null ? nowIdx : hover
              setHover(Math.max(0, Math.min(last, cur + (e.key === 'ArrowLeft' ? -1 : 1))))
            } else if (e.key === 'Escape') setHover(null)
          }}
        >
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={padL} x2={padL + innerW} y1={yOf(t)} y2={yOf(t)} stroke={t === 0 ? 'var(--text-muted)' : 'var(--border-secondary)'} strokeWidth={1} />
              <text x={padL - 8} y={yOf(t) + 4} textAnchor="end" className="iv-axis">
                {tickLabels[i]}
              </text>
            </g>
          ))}
          {/* Every nth month plus "Now"; a month label too close to "Now" is dropped. */}
          {shown.map((i) => (
            <text key={i} x={xOf(i)} y={height - 6} textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'} className={i === nowIdx ? 'iv-axis is-now' : 'iv-axis'}>
              {i === nowIdx ? 'Now' : fmtMonth(monthAt(i), monthAt(i).endsWith('-01') || (i === 0 && !janShown))}
            </text>
          ))}
          <path d={area} fill={PRIMARY} opacity={0.1} />
          <path d={line} fill="none" stroke={PRIMARY} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {projecting && (
            <path
              d={`M${xOf(nowIdx).toFixed(1)},${yOf(cashNow).toFixed(1)}L${xOf(endI).toFixed(1)},${yOf(endV).toFixed(1)}`}
              fill="none"
              stroke="var(--text-muted)"
              strokeWidth={2}
              strokeDasharray="5 4"
              strokeLinecap="round"
            />
          )}
          <circle cx={xOf(nowIdx)} cy={yOf(cashNow)} r={4} fill={PRIMARY} stroke="var(--bg-secondary)" strokeWidth={2} />
          {cashOut && (
            <g>
              <circle cx={xOf(endI)} cy={yOf(0)} r={4} fill="var(--text-muted)" stroke="var(--bg-secondary)" strokeWidth={2} />
              <text x={xOf(endI) + (xOf(endI) > padL + innerW - 120 ? -8 : 8)} y={yOf(0) - 8} textAnchor={xOf(endI) > padL + innerW - 120 ? 'end' : 'start'} className="iv-axis is-strong">
                Cash out {cashOutMonth}
              </text>
            </g>
          )}
          {hover !== null && hoverValue !== null && (
            <g pointerEvents="none">
              <line x1={xOf(hover)} x2={xOf(hover)} y1={padT} y2={padT + innerH} stroke="var(--text-muted)" strokeWidth={1} />
              <circle cx={xOf(hover)} cy={yOf(hoverValue)} r={4} fill={hover <= nowIdx ? PRIMARY : 'var(--text-muted)'} stroke="var(--bg-secondary)" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
      {hover !== null && hoverValue !== null && (
        <Tooltip
          x={xOf(hover)}
          y={padT}
          width={W}
          title={fmtMonth(monthAt(hover), true)}
          rows={[{ color: hover <= nowIdx ? PRIMARY : 'var(--text-muted)', label: hover < nowIdx ? 'Cash at month end' : hover === nowIdx ? 'Cash now' : 'Projected', value: fmtUsd(hoverValue) }]}
        />
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Roadmap
// ────────────────────────────────────────────────────────────────────────────

/** One row per product: progress, then what shipped, what is in progress, what is next. */
function RoadmapSection({ r }: { r: any }) {
  if (!r.products.length) return null
  const later = fmtQuarter(r.nextQuarter)
  return (
    <section className="iv-section">
      <h2 className="mx-section-title">Roadmap, {fmtQuarter(r.quarter)}</h2>
      <div className="mx-card iv-rm">
        <div className="iv-rm-row iv-rm-head" aria-hidden="true">
          <span>Product</span>
          <span>Shipped this quarter</span>
          <span>In progress</span>
          <span>Next</span>
        </div>
        {r.products.map((p) => (
          <div key={p.name} className="iv-rm-row">
            <div className="iv-rm-name">
              <div className="iv-rm-title">{p.name}</div>
              <div className="mx-note">{p.quarterTotal ? `${p.done} of ${p.quarterTotal} shipped` : 'Nothing scheduled this quarter'}</div>
              {p.quarterTotal > 0 && (
                <div className="mx-meter iv-meter" role="meter" aria-valuemin={0} aria-valuemax={p.quarterTotal} aria-valuenow={p.done} aria-label={`${p.name}: shipped this quarter`}>
                  <span className="mx-meter-fill" style={{ width: `${(p.done / p.quarterTotal) * 100}%`, background: DONE }} />
                </div>
              )}
            </div>
            <RoadmapCell label="Shipped this quarter" color={DONE} items={p.shipped} more={p.shippedMore} />
            <RoadmapCell label="In progress" color={NOW} items={p.now} more={p.nowMore} />
            <RoadmapCell label={p.nextIsLater ? `Next, ${later}` : 'Next'} note={p.nextIsLater ? later : ''} color={NEXT} items={p.next} more={p.nextMore} />
          </div>
        ))}
      </div>
    </section>
  )
}

function RoadmapCell({ label, note, color, items, more }: { label: string; note?: string; color: string; items: string[]; more: number }) {
  return (
    <div className="iv-rm-cell">
      <div className="iv-label iv-rm-cell-label">{label}</div>
      {note && <div className="iv-rm-note">{note}</div>}
      {items.length ? (
        <ul className="iv-list">
          {items.map((t, i) => (
            <li key={i}>
              <span className="iv-dot" style={{ background: color }} aria-hidden="true" />
              <span>{t}</span>
            </li>
          ))}
          {more > 0 && <li className="iv-more">and {more} more</li>}
        </ul>
      ) : (
        <span className="iv-none" aria-label="None">
          –
        </span>
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Goals and team
// ────────────────────────────────────────────────────────────────────────────

function GoalsCard({ g }: { g: any }) {
  return (
    <section className="mx-card">
      <h3 className="mx-card-title">Goals, {fmtQuarter(g.period)}</h3>
      {!g.objectives.length && <div className="mx-note">No goals set for this quarter.</div>}
      {g.objectives.map((o, oi) => (
        <div key={oi} className="iv-goal">
          <div className="iv-goal-title">{o.title}</div>
          {o.keyResults.map((k, ki) => {
            const span = k.target - k.start
            const frac = span ? Math.max(0, Math.min(1, (k.current - k.start) / span)) : 0
            const unit = k.metric && k.metric.toLowerCase() !== 'count' ? ` ${k.metric.toLowerCase()}` : ''
            return (
              <div key={ki} className="iv-kr">
                <div className="iv-kr-head">
                  <span>{k.title}</span>
                  <span className="iv-kr-num">
                    {fmtInt(k.current)} of {fmtInt(k.target)}
                    {unit}
                  </span>
                </div>
                <div className="mx-meter iv-meter" role="meter" aria-valuemin={k.start} aria-valuemax={k.target} aria-valuenow={k.current} aria-label={k.title}>
                  <span className="mx-meter-fill" style={{ width: `${frac * 100}%`, background: PRIMARY }} />
                </div>
              </div>
            )
          })}
        </div>
      ))}
    </section>
  )
}

function TeamCard({ team }: { team: any[] }) {
  return (
    <section className="mx-card">
      <div>
        <h3 className="mx-card-title">Team</h3>
        <div className="mx-note">{team.length === 1 ? '1 person' : `${team.length} people`}</div>
      </div>
      <ul className="iv-team">
        {team.map((m, i) => (
          <li key={i}>
            <span className="iv-team-name">{m.name}</span>
            {m.role && <span className="iv-team-role">{m.role}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Freshness
// ────────────────────────────────────────────────────────────────────────────

function Sources({ sources }: { sources: any[] }) {
  return (
    <div className="mx-sources iv-sources" aria-label="Data sources">
      <span>Data from</span>
      {sources.map((s) => (
        <span key={s.key} className="mx-source">
          <strong>{s.label}</strong>
          <span>{s.state === 'ledger' ? (s.lastRunAt ? `last entry ${fmtDay(s.lastRunAt)}` : 'no entries') : s.lastRunAt ? `updated ${ago(s.lastRunAt)}` : 'not synced yet'}</span>
        </span>
      ))}
    </div>
  )
}

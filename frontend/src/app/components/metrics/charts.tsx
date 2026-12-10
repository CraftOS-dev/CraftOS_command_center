// @ts-nocheck
/**
 * Charts for Operations > Metrics / KPIs. Hand-rolled SVG/HTML, sized to the
 * real container width (text never scales with the drawing), with the hover
 * layer built in:
 *
 *   TimeChart   daily lines (one or more series), optional area wash; a
 *               crosshair snaps to the nearest day and one tooltip lists every
 *               series; arrow keys move it when the chart has focus
 *   Columns     categories (months, weeks) with one or more grouped series; the
 *               whole slot is the hit target
 *   StackRows   one horizontal stacked bar per row on a shared scale
 *   BarList     ranked horizontal bars with the value at the tip
 *   Spark       stat-tile trend line
 *
 * Marks follow one spec: 2px lines, 10% area wash, bars at most 24px with a 4px
 * rounded data end, 2px surface gaps, hairline solid grid, text in text tokens.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

// ────────────────────────────────────────────────────────────────────────────
// Formats
// ────────────────────────────────────────────────────────────────────────────

export const fmtInt = (v: number) => (v === null || v === undefined || isNaN(v) ? '–' : Math.round(v).toLocaleString('en-US'))

export function fmtCompact(v: number): string {
  if (v === null || v === undefined || isNaN(v)) return '–'
  const a = Math.abs(v)
  const trim = (s: string) => s.replace(/\.0$/, '')
  if (a >= 1e6) return `${trim((v / 1e6).toFixed(a >= 1e7 ? 0 : 1))}M`
  if (a >= 1e4) return `${trim((v / 1e3).toFixed(a >= 1e5 ? 0 : 1))}K`
  return fmtInt(v)
}

export function fmtUsd(v: number, compact = false): string {
  if (v === null || v === undefined || isNaN(v)) return '–'
  const sign = v < 0 ? '-' : ''
  const a = Math.abs(v)
  if (compact && a >= 1e4) return `${sign}$${fmtCompact(a)}`
  return `${sign}$${a.toLocaleString('en-US', { maximumFractionDigits: a < 100 && a % 1 ? 2 : 0 })}`
}

const pad2 = (n: number) => String(n).padStart(2, '0')
export const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`)
export function fmtDay(d: string, withYear = false): string {
  const t = new Date(dayMs(d))
  return t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' })
}
export function fmtMonth(m: string, withYear = false): string {
  const t = new Date(`${m}-01T00:00:00Z`)
  return t.toLocaleDateString('en-US', { month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' })
}

// ────────────────────────────────────────────────────────────────────────────
// Shared pieces
// ────────────────────────────────────────────────────────────────────────────

function useWidth(): [any, number] {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const set = () => setW(Math.floor(el.getBoundingClientRect().width))
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

/** 3-6 round ticks covering [min, max]. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!isFinite(min) || !isFinite(max)) return [0, 1]
  if (min === max) {
    const d = Math.abs(min) || 1
    min -= d * 0.5
    max += d * 0.5
  }
  const raw = (max - min) / count
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const out = []
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v / step) * step)
  return out
}

const AXIS = { fontSize: 12, fill: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }

export type TipRow = { color?: string; kind?: 'line' | 'rect'; label: string; value: string }

/** One tooltip: values lead, series names follow, keyed by a short line. */
export function Tooltip({ x, y, width, title, rows }: { x: number; y: number; width: number; title: string; rows: TipRow[] }) {
  const w = 190
  const left = x + 14 + w > width ? Math.max(0, x - 14 - w) : x + 14
  return (
    <div className="mx-tip" style={{ left, top: Math.max(0, y) }} role="status">
      <div className="mx-tip-title">{title}</div>
      {rows.map((r, i) => (
        <div key={i} className="mx-tip-row">
          {r.color && <span className={r.kind === 'rect' ? 'mx-key-rect' : 'mx-key-line'} style={{ background: r.color }} />}
          <strong>{r.value}</strong>
          <span>{r.label}</span>
        </div>
      ))}
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string; kind?: 'line' | 'rect' }[] }) {
  return (
    <div className="mx-legend">
      {items.map((it) => (
        <span key={it.label} className="mx-legend-item">
          <span className={it.kind === 'rect' ? 'mx-key-rect' : 'mx-key-line'} style={{ background: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  )
}

export function ChartEmpty({ height, message }: { height: number; message: string }) {
  return (
    <div className="mx-empty" style={{ height }}>
      {message}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// TimeChart
// ────────────────────────────────────────────────────────────────────────────

export type TimeSeries = { key: string; label: string; color: string; points: { day: string; value: number }[] }

export function TimeChart({
  series,
  height = 220,
  format = fmtInt,
  zeroBase = true,
  area = false,
  empty = 'No data in this range yet.',
  ariaLabel,
}: {
  series: TimeSeries[]
  height?: number
  format?: (v: number) => string
  zeroBase?: boolean
  area?: boolean
  empty?: string
  ariaLabel?: string
}) {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const live = series.filter((s) => s.points.length)
  const days = useMemo(() => {
    const set = new Set<string>()
    live.forEach((s) => s.points.forEach((p) => set.add(p.day)))
    return Array.from(set).sort()
  }, [series])
  const byDay = useMemo(
    () => live.map((s) => {
      const m = new Map<string, number>()
      s.points.forEach((p) => m.set(p.day, p.value))
      return m
    }),
    [series],
  )

  if (!days.length) {
    return (
      <div ref={ref}>
        <ChartEmpty height={height} message={empty} />
      </div>
    )
  }

  const values = live.flatMap((s) => s.points.map((p) => p.value))
  let lo = Math.min(...values)
  let hi = Math.max(...values)
  if (zeroBase) lo = Math.min(0, lo)
  else {
    const padV = (hi - lo) * 0.15 || Math.max(1, Math.abs(hi) * 0.05)
    lo -= padV
    hi += padV
  }
  const ticks = niceTicks(lo, hi, 4)
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]
  const tickLabels = ticks.map(format)
  const padL = Math.max(...tickLabels.map((t) => t.length)) * 7 + 12
  const showEnd = live.length <= 4
  const padR = showEnd ? Math.max(...live.map((s) => format(s.points[s.points.length - 1].value).length)) * 7 + 14 : 12
  const padT = 10
  const padB = 26
  const W = Math.max(width, 160)
  const innerW = Math.max(10, W - padL - padR)
  const innerH = height - padT - padB
  const t0 = dayMs(days[0])
  const t1 = dayMs(days[days.length - 1])
  const xOf = (d: string) => padL + (t1 === t0 ? innerW / 2 : ((dayMs(d) - t0) / (t1 - t0)) * innerW)
  const yOf = (v: number) => padT + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH
  const xs = days.map(xOf)

  const paths = live.map((s) => {
    const pts = s.points.map((p) => [xOf(p.day), yOf(p.value)])
    return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
  })
  const base = yOf(Math.max(yMin, Math.min(0, yMax)))

  // End labels only when they cannot collide.
  const ends = live.map((s) => {
    const p = s.points[s.points.length - 1]
    return { y: yOf(p.value), x: xOf(p.day), text: format(p.value), color: s.color }
  })
  const sortedY = ends.map((e) => e.y).sort((a, b) => a - b)
  const endsFit = showEnd && sortedY.every((y, i) => i === 0 || y - sortedY[i - 1] >= 14)

  const span = (t1 - t0) / 86400000
  const nTicks = Math.max(2, Math.min(6, Math.floor(innerW / 90)))
  const xTickIdx = days.length <= nTicks ? days.map((_, i) => i) : Array.from({ length: nTicks }, (_, i) => Math.round((i * (days.length - 1)) / (nTicks - 1)))

  const nearest = (px: number) => {
    let best = 0
    let bestD = Infinity
    for (let i = 0; i < xs.length; i++) {
      const d = Math.abs(xs[i] - px)
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    return best
  }
  const hDay = hover !== null ? days[hover] : null

  return (
    <div ref={ref} className="mx-chart" style={{ height }}>
      {width > 0 && (
        <svg
          width={W}
          height={height}
          viewBox={`0 0 ${W} ${height}`}
          tabIndex={0}
          role="img"
          aria-label={ariaLabel}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            setHover(nearest(e.clientX - r.left))
          }}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault()
              const cur = hover === null ? days.length - 1 : hover
              setHover(Math.max(0, Math.min(days.length - 1, cur + (e.key === 'ArrowLeft' ? -1 : 1))))
            } else if (e.key === 'Escape') setHover(null)
          }}
        >
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={padL} x2={padL + innerW} y1={yOf(t)} y2={yOf(t)} stroke="var(--border-secondary)" strokeWidth={1} />
              <text x={padL - 8} y={yOf(t) + 4} textAnchor="end" style={AXIS}>
                {tickLabels[i]}
              </text>
            </g>
          ))}
          {xTickIdx.map((i) => (
            <text key={i} x={xs[i]} y={height - 6} textAnchor={i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'} style={AXIS}>
              {fmtDay(days[i], span > 300 && (i === 0 || i === days.length - 1))}
            </text>
          ))}
          {area && live.length === 1 && live[0].points.length > 1 && (
            <path
              d={`${paths[0]}L${xOf(live[0].points[live[0].points.length - 1].day).toFixed(1)},${base}L${xOf(live[0].points[0].day).toFixed(1)},${base}Z`}
              fill={live[0].color}
              opacity={0.1}
            />
          )}
          {live.map((s, i) => (
            <path key={s.key} d={paths[i]} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {ends.map((e, i) => (
            <circle key={i} cx={e.x} cy={e.y} r={4} fill={e.color} stroke="var(--bg-secondary)" strokeWidth={2} />
          ))}
          {endsFit &&
            ends.map((e, i) => (
              <text key={i} x={e.x + 8} y={e.y + 4} style={{ ...AXIS, fill: 'var(--text-primary)', fontWeight: 600 }}>
                {e.text}
              </text>
            ))}
          {hDay && (
            <g pointerEvents="none">
              <line x1={xs[hover]} x2={xs[hover]} y1={padT} y2={padT + innerH} stroke="var(--text-muted)" strokeWidth={1} />
              {live.map((s, i) =>
                byDay[i].has(hDay) ? (
                  <circle key={s.key} cx={xs[hover]} cy={yOf(byDay[i].get(hDay))} r={4} fill={s.color} stroke="var(--bg-secondary)" strokeWidth={2} />
                ) : null,
              )}
            </g>
          )}
        </svg>
      )}
      {hDay && (
        <Tooltip
          x={xs[hover]}
          y={padT}
          width={W}
          title={fmtDay(hDay, true)}
          rows={live
            .map((s, i) => (byDay[i].has(hDay) ? { color: s.color, label: s.label, value: format(byDay[i].get(hDay)) } : null))
            .filter(Boolean)}
        />
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Columns
// ────────────────────────────────────────────────────────────────────────────

export type ColumnSeries = { key: string; label: string; color: string; values: (number | null)[] }

export function Columns({
  labels,
  tipLabels,
  series,
  height = 200,
  format = fmtInt,
  labelLast = true,
  empty = 'No data in this range yet.',
  ariaLabel,
}: {
  labels: string[]
  tipLabels?: string[]
  series: ColumnSeries[]
  height?: number
  format?: (v: number) => string
  labelLast?: boolean
  empty?: string
  ariaLabel?: string
}) {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  if (!labels.length) {
    return (
      <div ref={ref}>
        <ChartEmpty height={height} message={empty} />
      </div>
    )
  }
  const vals = series.flatMap((s) => s.values.filter((v) => v !== null && v !== undefined))
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals), 4)
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]
  const tickLabels = ticks.map(format)
  const padL = Math.max(...tickLabels.map((t) => t.length)) * 7 + 12
  const padR = 8
  const padT = 18
  const padB = 26
  const W = Math.max(width, 160)
  const innerW = Math.max(10, W - padL - padR)
  const innerH = height - padT - padB
  const yOf = (v: number) => padT + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH
  const zero = yOf(0)
  const slot = innerW / labels.length
  const n = series.length
  const barW = Math.max(3, Math.min(24, (slot * 0.62 - 2 * (n - 1)) / n))
  const groupW = n * barW + (n - 1) * 2
  const everyNth = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(innerW / 56))))

  const barPath = (x: number, v: number) => {
    const top = yOf(v)
    const h = Math.abs(zero - top)
    const r = Math.min(4, h, barW / 2)
    if (h < 0.5) return ''
    if (v >= 0) return `M${x},${zero}V${top + r}Q${x},${top} ${x + r},${top}H${x + barW - r}Q${x + barW},${top} ${x + barW},${top + r}V${zero}Z`
    return `M${x},${zero}V${top - r}Q${x},${top} ${x + r},${top}H${x + barW - r}Q${x + barW},${top} ${x + barW},${top - r}V${zero}Z`
  }

  return (
    <div ref={ref} className="mx-chart" style={{ height }}>
      {width > 0 && (
        <svg
          width={W}
          height={height}
          viewBox={`0 0 ${W} ${height}`}
          tabIndex={0}
          role="img"
          aria-label={ariaLabel}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault()
              const cur = hover === null ? labels.length - 1 : hover
              setHover(Math.max(0, Math.min(labels.length - 1, cur + (e.key === 'ArrowLeft' ? -1 : 1))))
            } else if (e.key === 'Escape') setHover(null)
          }}
        >
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={padL} x2={padL + innerW} y1={yOf(t)} y2={yOf(t)} stroke={t === 0 ? 'var(--text-muted)' : 'var(--border-secondary)'} strokeWidth={1} />
              <text x={padL - 8} y={yOf(t) + 4} textAnchor="end" style={AXIS}>
                {tickLabels[i]}
              </text>
            </g>
          ))}
          {labels.map((lab, i) => {
            const gx = padL + i * slot + (slot - groupW) / 2
            return (
              <g key={i} onPointerEnter={() => setHover(i)}>
                <rect x={padL + i * slot} y={padT} width={slot} height={innerH} fill={hover === i ? 'var(--mx-hover-band)' : 'transparent'} />
                {series.map((s, k) => {
                  const v = s.values[i]
                  if (v === null || v === undefined) return null
                  return <path key={s.key} d={barPath(gx + k * (barW + 2), v)} fill={s.color} />
                })}
                {labelLast && n === 1 && i === labels.length - 1 && series[0].values[i] !== null && (
                  <text
                    x={gx + barW / 2}
                    y={series[0].values[i] >= 0 ? yOf(series[0].values[i]) - 6 : yOf(series[0].values[i]) + 14}
                    textAnchor="middle"
                    style={{ ...AXIS, fill: 'var(--text-primary)', fontWeight: 600 }}
                  >
                    {format(series[0].values[i])}
                  </text>
                )}
                {(i % everyNth === 0 || i === labels.length - 1) && (
                  <text x={padL + i * slot + slot / 2} y={height - 6} textAnchor="middle" style={AXIS}>
                    {lab}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      )}
      {hover !== null && (
        <Tooltip
          x={padL + hover * slot + slot / 2}
          y={padT}
          width={W}
          title={(tipLabels || labels)[hover]}
          rows={series
            .filter((s) => s.values[hover] !== null && s.values[hover] !== undefined)
            .map((s) => ({ color: s.color, kind: 'rect', label: s.label, value: format(s.values[hover]) }))}
        />
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// StackRows: one stacked bar per row, shared scale
// ────────────────────────────────────────────────────────────────────────────

export function StackRows({
  rows,
  keys,
  format = fmtInt,
  normalize = false,
}: {
  rows: { label: string; parts: Record<string, number> }[]
  keys: { key: string; label: string; color: string }[]
  format?: (v: number) => string
  /** Every row spans the full width (its own mix), the count sits at the end. */
  normalize?: boolean
}) {
  const [tip, setTip] = useState<{ x: number; y: number; row: number } | null>(null)
  const [ref, width] = useWidth()
  const totals = rows.map((r) => keys.reduce((s, k) => s + (r.parts[k.key] || 0), 0))
  const max = Math.max(1, ...totals)
  return (
    <div ref={ref} className="mx-stack" onPointerLeave={() => setTip(null)}>
      {rows.map((r, i) => (
        <div
          key={r.label}
          className={`mx-stack-row${tip && tip.row === i ? ' is-hover' : ''}`}
          onPointerMove={(e) => {
            const box = ref.current.getBoundingClientRect()
            setTip({ x: e.clientX - box.left, y: e.clientY - box.top - 10, row: i })
          }}
        >
          <span className="mx-stack-label">{r.label}</span>
          <span className="mx-stack-track">
            <span className="mx-stack-bar" style={{ width: normalize ? (totals[i] ? '100%' : '0') : `${(totals[i] / max) * 100}%` }}>
              {keys
                .filter((k) => r.parts[k.key])
                .map((k) => (
                  <span key={k.key} className="mx-stack-seg" style={{ flexGrow: r.parts[k.key], background: k.color }} />
                ))}
            </span>
          </span>
          <span className="mx-stack-total">{format(totals[i])}</span>
        </div>
      ))}
      {tip && (
        <Tooltip
          x={tip.x}
          y={tip.y}
          width={width}
          title={`${rows[tip.row].label} · ${format(totals[tip.row])}`}
          rows={keys
            .filter((k) => rows[tip.row].parts[k.key])
            .map((k) => ({
              color: k.color,
              kind: 'rect',
              label: k.label,
              value: normalize
                ? `${format(rows[tip.row].parts[k.key])} · ${Math.round((rows[tip.row].parts[k.key] / (totals[tip.row] || 1)) * 100)}%`
                : format(rows[tip.row].parts[k.key]),
            }))}
        />
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// BarList: ranked horizontal bars
// ────────────────────────────────────────────────────────────────────────────

export function BarList({
  rows,
  format = fmtInt,
  color = 'var(--color-primary)',
  empty = 'No data yet.',
}: {
  rows: { label: string; value: number; note?: string; href?: string; color?: string }[]
  format?: (v: number) => string
  color?: string
  empty?: string
}) {
  if (!rows.length) return <ChartEmpty height={120} message={empty} />
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="mx-bars">
      {rows.map((r) => (
        <div key={r.label} className="mx-bar-row" title={`${r.label}: ${format(r.value)}${r.note ? ` (${r.note})` : ''}`}>
          <span className="mx-bar-label">
            {r.href ? (
              <a href={r.href} target="_blank" rel="noreferrer">
                {r.label}
              </a>
            ) : (
              r.label
            )}
          </span>
          <span className="mx-bar-track">
            <span className="mx-bar-fill" style={{ width: `${Math.max(r.value > 0 ? 1.5 : 0, (r.value / max) * 100)}%`, background: r.color || color }} />
          </span>
          <span className="mx-bar-value">
            {format(r.value)}
            {r.note && <span className="mx-bar-note">{r.note}</span>}
          </span>
        </div>
      ))}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Spark: stat-tile trend
// ────────────────────────────────────────────────────────────────────────────

export function Spark({ values, height = 30 }: { values: number[]; height?: number }) {
  const [ref, width] = useWidth()
  const pts = values.filter((v) => v !== null && v !== undefined && !isNaN(v))
  return (
    <div ref={ref} style={{ height }}>
      {width > 0 && pts.length > 1 && (() => {
        const lo = Math.min(...pts)
        const hi = Math.max(...pts)
        const x = (i: number) => 4 + (i / (pts.length - 1)) * (width - 8)
        const y = (v: number) => 4 + (height - 8) - ((v - lo) / (hi - lo || 1)) * (height - 8)
        const d = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
        return (
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
            <path d={d} fill="none" stroke="var(--text-muted)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1])} r={3.5} fill="var(--color-primary)" stroke="var(--bg-secondary)" strokeWidth={2} />
          </svg>
        )
      })()}
    </div>
  )
}

/** A table view of any chart's data. */
export function DataTable({ columns, rows }: { columns: string[]; rows: (string | number)[][] }) {
  return (
    <div className="mx-table-wrap">
      <table className="mx-table">
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th key={i} style={{ textAlign: i ? 'right' : 'left' }}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} style={{ textAlign: j ? 'right' : 'left' }}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export { useWidth }

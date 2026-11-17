// @ts-nocheck
/**
 * Hand-rolled SVG chart toolkit. No external chart libs.
 *
 * Pieces:
 *   <Sparkline />          tiny inline line
 *   <AreaChart />          line + area fill, axis optional
 *   <LineChart />          like AreaChart with multiple series
 *   <StackedBarChart />    vertical bars stacked by series
   *   <Donut />              pie-with-hole + center label
 *   <Gauge />              half-circle progress vs threshold
 *   <ProgressRing />       full circle progress
  *   <ContribHeatmap />     GitHub-style activity over last N days
 *   <DotTimeline />        row of success/fail dots
 */

import { CSSProperties, ReactNode } from 'react'

// ────────────────────────────────────────────────────────────────────────────
// Sparkline
// ────────────────────────────────────────────────────────────────────────────

interface SparklineProps {
  values: number[]
  width?: number
  height?: number
  stroke?: string
  fill?: string
  /** Show a circle at the last point. */
  marker?: boolean
}

export function Sparkline({
  values,
  width = 120,
  height = 32,
  stroke = 'var(--color-primary)',
  fill = 'transparent',
  marker = true,
}: SparklineProps) {
  if (!values.length) {
    return <svg width={width} height={height} aria-hidden />
  }
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const stepX = values.length <= 1 ? 0 : width / (values.length - 1)
  const points = values.map((v, i) => {
    const x = i * stepX
    const y = height - ((v - min) / range) * (height - 4) - 2
    return [x, y]
  })
  const path = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const area = `${path} L${width},${height} L0,${height} Z`
  return (
    <svg width={width} height={height} aria-hidden style={{ display: 'block' }}>
      {fill !== 'transparent' && <path d={area} fill={fill} opacity={0.18} />}
      <path d={path} stroke={stroke} strokeWidth={1.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {marker && points.length > 0 && (
        <circle cx={points[points.length - 1][0]} cy={points[points.length - 1][1]} r={2.5} fill={stroke} />
      )}
    </svg>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Line / Area
// ────────────────────────────────────────────────────────────────────────────

interface AreaChartProps {
  values: number[]
  labels?: string[]
  height?: number
  stroke?: string
  fill?: string
  threshold?: { value: number; label?: string; color?: string }
  yFormat?: (v: number) => string
  zeroBaseline?: boolean
}

export function AreaChart({
  values,
  labels,
  height = 160,
  stroke = 'var(--color-primary)',
  fill = 'var(--color-primary)',
  threshold,
  yFormat,
  zeroBaseline = false,
}: AreaChartProps) {
  if (!values.length) return <EmptyChart height={height} message="no data" />
  const padL = 36
  const padR = 8
  const padT = 12
  const padB = 18
  const width = 720
  const innerW = width - padL - padR
  const innerH = height - padT - padB

  const min = zeroBaseline ? 0 : Math.min(...values, threshold?.value ?? Infinity)
  const max = Math.max(...values, threshold?.value ?? -Infinity)
  const range = max - min || 1
  const stepX = values.length <= 1 ? 0 : innerW / (values.length - 1)
  const points = values.map((v, i) => {
    const x = padL + i * stepX
    const y = padT + innerH - ((v - min) / range) * innerH
    return [x, y]
  })
  const path = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const area = `${path} L${padL + innerW},${padT + innerH} L${padL},${padT + innerH} Z`

  // y ticks (3)
  const ticks = [min, min + range / 2, max]
  const yPx = (v: number) => padT + innerH - ((v - min) / range) * innerH

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
      {ticks.map((t, i) => (
        <g key={i}>
          <line
            x1={padL}
            x2={padL + innerW}
            y1={yPx(t)}
            y2={yPx(t)}
            stroke="var(--border-secondary)"
            strokeDasharray="2 3"
          />
          <text x={padL - 6} y={yPx(t) + 3} fontSize="10" fill="var(--text-muted)" textAnchor="end">
            {yFormat ? yFormat(t) : Math.round(t).toLocaleString()}
          </text>
        </g>
      ))}
      <path d={area} fill={fill} opacity={0.16} />
      <path d={path} stroke={stroke} strokeWidth={1.8} fill="none" />
      {threshold && (
        <g>
          <line
            x1={padL}
            x2={padL + innerW}
            y1={yPx(threshold.value)}
            y2={yPx(threshold.value)}
            stroke={threshold.color || 'var(--color-warning)'}
            strokeDasharray="4 4"
            strokeWidth={1.2}
          />
          {threshold.label && (
            <text
              x={padL + innerW - 4}
              y={yPx(threshold.value) - 4}
              fontSize="10"
              fill={threshold.color || 'var(--color-warning)'}
              textAnchor="end"
            >
              {threshold.label}
            </text>
          )}
        </g>
      )}
      {points.map(([x, y], i) =>
        i === points.length - 1 ? <circle key={i} cx={x} cy={y} r={3} fill={stroke} /> : null,
      )}
      {labels && labels.length > 0 && (
        <g>
          {labels.map((lab, i) => {
            if (labels.length > 8 && i % Math.ceil(labels.length / 6) !== 0 && i !== labels.length - 1) return null
            const [x] = points[i]
            return (
              <text key={i} x={x} y={height - 4} fontSize="10" fill="var(--text-muted)" textAnchor="middle">
                {lab}
              </text>
            )
          })}
        </g>
      )}
    </svg>
  )
}

interface LineChartProps {
  series: { label: string; color: string; values: number[] }[]
  labels?: string[]
  height?: number
  yFormat?: (v: number) => string
}

export function LineChart({ series, labels, height = 180, yFormat }: LineChartProps) {
  if (!series.length || !series[0].values.length) return <EmptyChart height={height} message="no data" />
  const padL = 40
  const padR = 8
  const padT = 12
  const padB = 28
  const width = 720
  const innerW = width - padL - padR
  const innerH = height - padT - padB
  const all = series.flatMap((s) => s.values)
  const min = Math.min(...all)
  const max = Math.max(...all)
  const range = max - min || 1
  const n = series[0].values.length
  const stepX = n <= 1 ? 0 : innerW / (n - 1)
  const yPx = (v: number) => padT + innerH - ((v - min) / range) * innerH

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
      {[0, 0.5, 1].map((p, i) => {
        const v = min + p * range
        const y = yPx(v)
        return (
          <g key={i}>
            <line x1={padL} x2={padL + innerW} y1={y} y2={y} stroke="var(--border-secondary)" strokeDasharray="2 3" />
            <text x={padL - 6} y={y + 3} fontSize="10" fill="var(--text-muted)" textAnchor="end">
              {yFormat ? yFormat(v) : Math.round(v).toLocaleString()}
            </text>
          </g>
        )
      })}
      {series.map((s) => {
        const d = s.values
          .map((v, i) => `${i === 0 ? 'M' : 'L'}${(padL + i * stepX).toFixed(1)},${yPx(v).toFixed(1)}`)
          .join(' ')
        return <path key={s.label} d={d} stroke={s.color} strokeWidth={1.8} fill="none" />
      })}
      {labels &&
        labels.map((l, i) => {
          if (labels.length > 8 && i % Math.ceil(labels.length / 6) !== 0 && i !== labels.length - 1) return null
          return (
            <text
              key={i}
              x={padL + i * stepX}
              y={height - 8}
              fontSize="10"
              fill="var(--text-muted)"
              textAnchor="middle"
            >
              {l}
            </text>
          )
        })}
      <g transform={`translate(${padL}, 4)`}>
        {series.map((s, i) => (
          <g key={s.label} transform={`translate(${i * 90}, 0)`}>
            <rect x={0} y={2} width={8} height={2} fill={s.color} />
            <text x={12} y={6} fontSize="10" fill="var(--text-secondary)">
              {s.label}
            </text>
          </g>
        ))}
      </g>
    </svg>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Stacked vertical bars (e.g. New/Churn/Expansion per month)
// ────────────────────────────────────────────────────────────────────────────

interface StackedBarsProps {
  labels: string[]
  series: { label: string; color: string; values: number[] }[]
  height?: number
  yFormat?: (v: number) => string
  /** Allow negative segments (drawn downward). */
  allowNegative?: boolean
}

export function StackedBarChart({ labels, series, height = 200, yFormat, allowNegative = false }: StackedBarsProps) {
  if (!labels.length || !series.length) return <EmptyChart height={height} message="no data" />
  const padL = 40
  const padR = 8
  const padT = 12
  const padB = 28
  const width = 720
  const innerW = width - padL - padR
  const innerH = height - padT - padB
  const n = labels.length
  const bw = Math.min(40, (innerW / n) * 0.7)
  const gap = innerW / n

  let posMax = 0
  let negMin = 0
  for (let i = 0; i < n; i++) {
    let pos = 0
    let neg = 0
    series.forEach((s) => {
      const v = s.values[i] || 0
      if (v >= 0 || !allowNegative) pos += v
      else neg += v
    })
    if (pos > posMax) posMax = pos
    if (neg < negMin) negMin = neg
  }
  const fullRange = posMax - negMin || 1
  const zeroY = padT + innerH * (posMax / fullRange)
  const yPx = (v: number) => zeroY - (v / fullRange) * innerH
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
      {[posMax, posMax / 2, 0, negMin / 2, negMin]
        .filter((v, i, arr) => i === 0 || v !== arr[i - 1])
        .map((v, i) => (
          <g key={i}>
            <line
              x1={padL}
              x2={padL + innerW}
              y1={yPx(v)}
              y2={yPx(v)}
              stroke={v === 0 ? 'var(--border-primary)' : 'var(--border-secondary)'}
              strokeDasharray={v === 0 ? undefined : '2 3'}
            />
            <text x={padL - 6} y={yPx(v) + 3} fontSize="10" fill="var(--text-muted)" textAnchor="end">
              {yFormat ? yFormat(v) : Math.round(v).toLocaleString()}
            </text>
          </g>
        ))}
      {labels.map((l, i) => {
        let posAcc = 0
        let negAcc = 0
        const cx = padL + i * gap + gap / 2 - bw / 2
        return (
          <g key={i}>
            {series.map((s) => {
              const v = s.values[i] || 0
              if (v >= 0 || !allowNegative) {
                posAcc += v
                const y1 = yPx(posAcc)
                const y2 = yPx(posAcc - v)
                return <rect key={s.label} x={cx} y={y1} width={bw} height={y2 - y1} fill={s.color} />
              } else {
                negAcc += v
                const y1 = yPx(negAcc - v)
                const y2 = yPx(negAcc)
                return <rect key={s.label} x={cx} y={y1} width={bw} height={y2 - y1} fill={s.color} opacity={0.85} />
              }
            })}
            <text x={cx + bw / 2} y={height - 8} fontSize="10" fill="var(--text-muted)" textAnchor="middle">
              {l}
            </text>
          </g>
        )
      })}
      <g transform={`translate(${padL}, 2)`}>
        {series.map((s, i) => (
          <g key={s.label} transform={`translate(${i * 90}, 0)`}>
            <rect x={0} y={2} width={8} height={8} fill={s.color} rx={1.5} />
            <text x={14} y={9} fontSize="10" fill="var(--text-secondary)">
              {s.label}
            </text>
          </g>
        ))}
      </g>
    </svg>
  )
}

// ────────────────────────────────────────────────────────────────────────────

interface HorizontalBarsProps {
  rows: { label: string; current: number; previous?: number; color?: string }[]
  height?: number
  format?: (n: number) => string
}

export function HorizontalBars({ rows, format }: HorizontalBarsProps) {
  if (!rows.length) return <EmptyChart height={120} message="no data" />
  const max = Math.max(...rows.flatMap((r) => [r.current, r.previous ?? 0]))
  const rowH = 28
  const padX = 100
  const width = 720
  const barW = width - padX - 80
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${rows.length * rowH + 8}`} style={{ display: 'block' }}>
      {rows.map((r, i) => {
        const y = i * rowH + 4
        const cw = max === 0 ? 0 : (r.current / max) * barW
        const pw = r.previous != null && max !== 0 ? (r.previous / max) * barW : 0
        return (
          <g key={r.label}>
            <text x={padX - 8} y={y + 12} fontSize="11" fill="var(--text-primary)" textAnchor="end">
              {r.label}
            </text>
            {pw > 0 && <rect x={padX} y={y + 4} width={pw} height={6} fill="var(--text-muted)" opacity={0.4} />}
            <rect x={padX} y={y + 12} width={cw} height={10} fill={r.color || 'var(--color-primary)'} />
            <text x={padX + Math.max(cw, pw) + 6} y={y + 18} fontSize="11" fill="var(--text-secondary)">
              {format ? format(r.current) : r.current}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

// ────────────────────────────────────────────────────────────────────────────

interface FunnelProps {
  stages: { label: string; count: number }[]
}

export function FunnelChart({ stages }: FunnelProps) {
  if (!stages.length) return <EmptyChart height={140} message="no funnel data" />
  const max = stages[0].count || 1
  const width = 720
  const rowH = 56
  const labelW = 130
  const barW = width - labelW - 100
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${stages.length * rowH + 12}`} style={{ display: 'block' }}>
      {stages.map((s, i) => {
        const w = max === 0 ? 0 : (s.count / max) * barW
        const x = labelW + (barW - w) / 2
        const y = i * rowH + 4
        const next = stages[i + 1]
        const dropPct = next && s.count > 0 ? Math.round(((s.count - next.count) / s.count) * 100) : null
        return (
          <g key={s.label}>
            <text x={labelW - 12} y={y + rowH / 2 + 4} fontSize="13" fill="var(--text-primary)" textAnchor="end">
              {s.label}
            </text>
            <rect x={x} y={y + 6} width={w} height={rowH - 16} rx={0} fill="var(--color-primary)" opacity={0.85 - i * 0.08} />
            <text
              x={x + w / 2}
              y={y + rowH / 2 + 5}
              fontSize="13"
              fontWeight={700}
              fill="white"
              textAnchor="middle"
              style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.35)', strokeWidth: 0.5 }}
            >
              {s.count.toLocaleString()}
            </text>
            {dropPct !== null && i < stages.length - 1 && (
              <text x={labelW + barW + 12} y={y + rowH - 6} fontSize="11" fill="var(--text-muted)">
                ↓ {dropPct}% drop-off
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Donut
// ────────────────────────────────────────────────────────────────────────────

interface DonutProps {
  size?: number
  thickness?: number
  segments: { label: string; value: number; color: string }[]
  center?: ReactNode
}

export function Donut({ size = 140, thickness = 18, segments, center }: DonutProps) {
  const r = size / 2 - thickness / 2
  const cx = size / 2
  const cy = size / 2
  const total = segments.reduce((s, x) => s + x.value, 0) || 1
  let acc = 0
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--bg-tertiary)" strokeWidth={thickness} />
        {segments.map((seg, i) => {
          const frac = seg.value / total
          const start = acc / total
          acc += seg.value
          const len = 2 * Math.PI * r
          const dash = frac * len
          const offset = -start * len
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={seg.color}
              strokeWidth={thickness}
              strokeDasharray={`${dash} ${len - dash}`}
              strokeDashoffset={offset}
              transform={`rotate(-90 ${cx} ${cy})`}
            />
          )
        })}
      </svg>
      {center && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          {center}
        </div>
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Gauge (half-circle vs threshold)
// ────────────────────────────────────────────────────────────────────────────

interface GaugeProps {
  value: number
  threshold: number
  format?: (n: number) => string
  size?: number
  label?: string
}

export function Gauge({ value, threshold, format, size = 160, label }: GaugeProps) {
  // viewBox height = size/2 + 28 (room for the arc, the big value text inside
  // the arc, and a small caption below). cy sits near the bottom of the
  // viewBox so the half-circle curls up into the upper half.
  const r = size / 2 - 8
  const cx = size / 2
  const vbH = size / 2 + 28
  const cy = vbH - 18 // baseline of the arc, leaving room for the caption underneath
  const safeThreshold = threshold > 0 ? threshold : 0
  const pct = safeThreshold > 0 ? Math.max(0, Math.min(1, value / safeThreshold)) : 0
  const fillColor = pct < 0.6 ? 'var(--color-success)' : pct < 0.85 ? 'var(--color-warning)' : 'var(--color-error)'
  const circumference = Math.PI * r
  const dash = pct * circumference
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <svg width={size} height={vbH} viewBox={`0 0 ${size} ${vbH}`}>
        {/* Track */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          stroke="var(--bg-tertiary)"
          strokeWidth={12}
          fill="none"
          strokeLinecap="round"
        />
        {/* Filled portion */}
        {dash > 0 && (
          <path
            d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
            stroke={fillColor}
            strokeWidth={12}
            fill="none"
            strokeDasharray={`${dash} ${circumference - dash}`}
            strokeLinecap="round"
          />
        )}
        {/* Value centred inside the arc */}
        <text
          x={cx}
          y={cy - 16}
          fontSize="22"
          fontWeight={700}
          fill="var(--text-primary)"
          textAnchor="middle"
        >
          {format ? format(value) : value}
        </text>
        {/* "of XXX" caption just below the arc baseline */}
        <text x={cx} y={cy + 14} fontSize="10" fill="var(--text-muted)" textAnchor="middle">
          of {format ? format(safeThreshold) : safeThreshold}
        </text>
      </svg>
      {label && (
        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.6, fontWeight: 600 }}>
          {label}
        </div>
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Progress ring (full circle)
// ────────────────────────────────────────────────────────────────────────────

interface ProgressRingProps {
  pct: number
  size?: number
  thickness?: number
  color?: string
  label?: string
  sublabel?: string
}

export function ProgressRing({ pct, size = 80, thickness = 8, color = 'var(--color-primary)', label, sublabel }: ProgressRingProps) {
  const r = size / 2 - thickness / 2
  const cx = size / 2
  const cy = size / 2
  const c = 2 * Math.PI * r
  const dash = (Math.max(0, Math.min(100, pct)) / 100) * c
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--bg-tertiary)" strokeWidth={thickness} />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={thickness}
          strokeDasharray={`${dash} ${c - dash}`}
          strokeDashoffset={c / 4}
          strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy})`}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>{label ?? `${Math.round(pct)}%`}</div>
        {sublabel && <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{sublabel}</div>}
      </div>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────

interface HeatmapProps {
  rows: string[]
  cols: string[]
  /** values[rowIdx][colIdx] = intensity 0..1 (or undefined for "no data" gray) */
  values: (number | undefined)[][]
  /** Color ramp from 0..1 — defaults to primary */
  color?: (intensity: number) => string
  cellSize?: number
  title?: string
  /** Optional click handler. */
  onCell?: (rowIdx: number, colIdx: number) => void
  /** Optional cell label, e.g. cost or count. */
  cellLabel?: (rowIdx: number, colIdx: number) => string | null
}

export function Heatmap({
  rows,
  cols,
  values,
  color = (i) => `rgba(255,79,24,${0.15 + i * 0.85})`,
  cellSize = 28,
  onCell,
  cellLabel,
}: HeatmapProps) {
  const rowLabelW = 110
  return (
    <div style={{ overflowX: 'auto' }}>
      <div style={{ display: 'inline-grid', gap: 2, gridTemplateColumns: `${rowLabelW}px repeat(${cols.length}, ${cellSize}px)` }}>
        <div />
        {cols.map((c) => (
          <div key={c} style={{ fontSize: 10, color: 'var(--text-muted)', textAlign: 'center', padding: '2px 0', textTransform: 'uppercase' }}>
            {c}
          </div>
        ))}
        {rows.map((row, ri) => (
          <RowRender
            key={row}
            row={row}
            ri={ri}
            cols={cols}
            values={values}
            color={color}
            cellSize={cellSize}
            onCell={onCell}
            cellLabel={cellLabel}
            rowLabelW={rowLabelW}
          />
        ))}
      </div>
    </div>
  )
}

function RowRender({
  row,
  ri,
  cols,
  values,
  color,
  cellSize,
  onCell,
  cellLabel,
  rowLabelW,
}: {
  row: string
  ri: number
  cols: string[]
  values: (number | undefined)[][]
  color: (i: number) => string
  cellSize: number
  onCell?: (r: number, c: number) => void
  cellLabel?: (r: number, c: number) => string | null
  rowLabelW: number
}) {
  return (
    <>
      <div
        style={{
          width: rowLabelW,
          fontSize: 11,
          padding: '0 6px',
          textAlign: 'right',
          color: 'var(--text-secondary)',
          alignSelf: 'center',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
        title={row}
      >
        {row}
      </div>
      {cols.map((_, ci) => {
        const v = values[ri]?.[ci]
        const label = cellLabel ? cellLabel(ri, ci) : null
        return (
          <div
            key={ci}
            onClick={onCell ? () => onCell(ri, ci) : undefined}
            title={label ?? undefined}
            style={{
              width: cellSize,
              height: cellSize,
              background: v == null ? 'var(--bg-tertiary)' : color(v),
              borderRadius: 0,
              cursor: onCell ? 'pointer' : 'default',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 9,
              color: v != null && v > 0.5 ? 'white' : 'var(--text-muted)',
            }}
          >
            {label}
          </div>
        )
      })}
    </>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// ContribHeatmap — GitHub-style activity grid for last N days
// ────────────────────────────────────────────────────────────────────────────

interface ContribHeatmapProps {
  days: { date: string; count: number }[] // most recent last, ordered
  cellSize?: number
  weeks?: number
}

export function ContribHeatmap({ days, cellSize = 10, weeks = 12 }: ContribHeatmapProps) {
  const total = weeks * 7
  // pad to multiple of 7 from the right
  const padded = days.slice(-total)
  const max = Math.max(1, ...padded.map((d) => d.count))
  // build columns of 7
  const cols: { count: number; date: string }[][] = []
  for (let w = 0; w < weeks; w++) {
    const col: { count: number; date: string }[] = []
    for (let d = 0; d < 7; d++) {
      const i = w * 7 + d
      col.push(padded[i] || { count: 0, date: '' })
    }
    cols.push(col)
  }
  return (
    <div style={{ display: 'flex', gap: 2 }}>
      {cols.map((col, ci) => (
        <div key={ci} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {col.map((d, di) => {
            const intensity = max === 0 ? 0 : d.count / max
            const bg =
              d.count === 0
                ? 'var(--bg-tertiary)'
                : `rgba(255,79,24,${0.18 + intensity * 0.82})`
            return (
              <div
                key={di}
                title={`${d.date || ''}: ${d.count} msg`}
                style={{ width: cellSize, height: cellSize, borderRadius: 0, background: bg }}
              />
            )
          })}
        </div>
      ))}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// DotTimeline — row of success/fail/in-progress dots
// ────────────────────────────────────────────────────────────────────────────

interface DotTimelineProps {
  items: { status: string; label?: string; url?: string }[]
  size?: number
  onClick?: (idx: number) => void
}

const DOT_COLOR: Record<string, string> = {
  success: 'var(--color-success)',
  failure: 'var(--color-error)',
  cancelled: 'var(--text-muted)',
  in_progress: 'var(--color-warning)',
  queued: 'var(--text-muted)',
}

export function DotTimeline({ items, size = 10, onClick }: DotTimelineProps) {
  if (!items.length) return <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>no runs</div>
  return (
    <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
      {items.map((it, i) => (
        <span
          key={i}
          title={`${it.status}${it.label ? ` · ${it.label}` : ''}`}
          onClick={onClick ? () => onClick(i) : undefined}
          style={{
            width: size,
            height: size,
            borderRadius: 0,
            background: DOT_COLOR[it.status] || 'var(--text-muted)',
            cursor: onClick ? 'pointer' : 'default',
            opacity: it.status === 'queued' ? 0.4 : 1,
          }}
        />
      ))}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// EmptyChart placeholder
// ────────────────────────────────────────────────────────────────────────────

function EmptyChart({ height, message }: { height: number; message: string }) {
  return (
    <div
      style={{
        height,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-muted)',
        fontSize: 12,
        border: '1px dashed var(--border-secondary)',
        borderRadius: 0,
      }}
    >
      {message}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Misc helpers re-exported for convenience
// ────────────────────────────────────────────────────────────────────────────

export function ChartFrame({ title, action, children, height }: { title?: string; action?: ReactNode; children: ReactNode; height?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minHeight: height }}>
      {(title || action) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          {title && (
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
              {title}
            </div>
          )}
          {action}
        </div>
      )}
      <div style={{ position: 'relative' }}>{children}</div>
    </div>
  )
}

export const CHART_PALETTE = {
  primary: 'var(--color-primary)',
  accent: 'var(--color-info)',
  success: 'var(--color-success)',
  warning: 'var(--color-warning)',
  error: 'var(--color-error)',
  muted: 'var(--text-muted)',
}

export function ChartSwatch({ color, label, value, style }: { color: string; label: string; value?: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)', ...style }}>
      <span style={{ width: 10, height: 10, borderRadius: 0, background: color, display: 'inline-block' }} />
      <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
      {value !== undefined && <strong style={{ color: 'var(--text-primary)' }}>{value}</strong>}
    </div>
  )
}

// @ts-nocheck
/**
 * Month calendar grid. Used by Content calendar and the 1:1 strip.
 * Click any day → onPickDate fires.
 */

import { ReactNode, useMemo } from 'react'
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi'

import { Button } from '../ui'

interface CalendarMonthProps<T> {
  month: string // YYYY-MM
  items: T[]
  /** Map an item to its date string (YYYY-MM-DD) and the pill we render for it. */
  getDate: (item: T) => string
  renderItem: (item: T) => ReactNode
  onChangeMonth?: (newMonth: string) => void
  onPickDate?: (date: string) => void
  /** Fires when the "+N more" affordance of an overflowing day is clicked. */
  onShowMore?: (date: string, items: T[]) => void
  /** Max pills per cell before collapsing into "+N more". */
  maxVisible?: number
  /** Optional: highlight a single day, e.g. "today". */
  highlightToday?: boolean
}

export function CalendarMonth<T>({
  month,
  items,
  getDate,
  renderItem,
  onChangeMonth,
  onPickDate,
  onShowMore,
  maxVisible = 3,
  highlightToday = true,
}: CalendarMonthProps<T>) {
  const [y, m] = month.split('-').map((n) => parseInt(n, 10))
  const firstOfMonth = new Date(y, m - 1, 1)
  const last = new Date(y, m, 0)
  const startWeekday = (firstOfMonth.getDay() + 6) % 7 // Mon=0
  const days = last.getDate()
  const cells = startWeekday + days
  const rows = Math.ceil(cells / 7)
  const today = new Date()
  const isToday = (d: number) =>
    highlightToday && today.getFullYear() === y && today.getMonth() === m - 1 && today.getDate() === d

  const grouped = useMemo(() => {
    const g: Record<string, T[]> = {}
    items.forEach((it) => {
      const d = getDate(it)
      if (!d) return
      ;(g[d] ||= []).push(it)
    })
    return g
  }, [items, getDate])

  const monthLabel = firstOfMonth.toLocaleString(undefined, { month: 'long', year: 'numeric' })
  const changeMonth = (delta: number) => {
    if (!onChangeMonth) return
    const next = new Date(y, m - 1 + delta, 1)
    const ns = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`
    onChangeMonth(ns)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontWeight: 700, fontSize: 'var(--font-size-base)' }}>{monthLabel}</div>
        {onChangeMonth && (
          <div style={{ display: 'flex', gap: 4 }}>
            <Button size="sm" variant="ghost" icon={<FiChevronLeft size={14} />} onClick={() => changeMonth(-1)} />
            <Button size="sm" variant="ghost" onClick={() => onChangeMonth(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`)}>
              Today
            </Button>
            <Button size="sm" variant="ghost" icon={<FiChevronRight size={14} />} onClick={() => changeMonth(1)} />
          </div>
        )}
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: 2,
          fontSize: 11,
          color: 'var(--text-muted)',
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          fontWeight: 600,
        }}
      >
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} style={{ padding: '4px 6px' }}>
            {d}
          </div>
        ))}
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gridTemplateRows: `repeat(${rows}, 116px)`,
          gap: 4,
          border: '1px solid var(--border-primary)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
          background: 'var(--border-primary)',
        }}
      >
        {Array.from({ length: rows * 7 }).map((_, idx) => {
          const d = idx - startWeekday + 1
          const inMonth = d >= 1 && d <= days
          const dateStr = inMonth ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : ''
          const cellItems = inMonth ? grouped[dateStr] || [] : []
          const visibleItems = cellItems.slice(0, maxVisible)
          const overflow = cellItems.length - visibleItems.length
          return (
            <div
              key={idx}
              onClick={(e) => {
                // Clicks on (or around) pills must never read as "add on this
                // day" — only genuinely empty cell space picks the date.
                const target = e.target as HTMLElement
                if (target.closest?.('[data-cal-item]')) return
                if (inMonth && onPickDate) onPickDate(dateStr)
              }}
              style={{
                background: 'var(--bg-secondary)',
                padding: '6px 8px',
                cursor: inMonth && onPickDate ? 'pointer' : 'default',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                outline: isToday(d) ? '2px solid var(--color-primary)' : undefined,
                outlineOffset: -2,
                opacity: inMonth ? 1 : 0.35,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: isToday(d) ? 700 : 500,
                  color: isToday(d) ? 'var(--color-primary)' : 'var(--text-secondary)',
                }}
              >
                {inMonth ? d : ''}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, overflow: 'hidden' }}>
                {visibleItems.map((it, i) => (
                  <div key={i} data-cal-item style={{ minWidth: 0 }}>
                    {renderItem(it)}
                  </div>
                ))}
                {overflow > 0 && (
                  <button
                    data-cal-item
                    onClick={(e) => {
                      e.stopPropagation()
                      onShowMore?.(dateStr, cellItems)
                    }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      padding: '1px 2px',
                      textAlign: 'left',
                      fontSize: 11,
                      fontWeight: 600,
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      fontFamily: 'var(--font-sans)',
                    }}
                  >
                    +{overflow} more
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// @ts-nocheck
/**
 * MiniCalendar — "less but better" month view.
 *
 * Mirrors the reference: oversized day numeral, month/year block, weekday on
 * the right, then a Monday-first dot grid — filled ink dots for elapsed days,
 * the orange accent for today, thin outlined circles for days still to come.
 */

import { useState } from 'react'
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi'

const WEEKDAY_HEADER = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export function MiniCalendar() {
  const today = new Date()
  const [viewYear, setViewYear] = useState(today.getFullYear())
  const [viewMonth, setViewMonth] = useState(today.getMonth())

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth())
  }

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  // Monday-first column index of the 1st
  const firstCol = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7

  const todayKey = today.getFullYear() * 10000 + today.getMonth() * 100 + today.getDate()
  const dayState = (day: number): 'past' | 'today' | 'future' => {
    const key = viewYear * 10000 + viewMonth * 100 + day
    if (key === todayKey) return 'today'
    return key < todayKey ? 'past' : 'future'
  }

  const cells: (number | null)[] = [
    ...Array.from({ length: firstCol }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      {/* Oversized date header */}
      <div>
        <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 1, letterSpacing: -2, color: 'var(--text-primary)' }}>
          {today.getDate()}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 'var(--space-3)' }}>
          <div>
            <div style={{ fontSize: 'var(--font-size-lg)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1.5, color: 'var(--text-primary)' }}>
              {MONTHS[today.getMonth()]}
            </div>
            <div style={{ fontSize: 'var(--font-size-lg)', color: 'var(--text-muted)', letterSpacing: 1 }}>
              {today.getFullYear()}
            </div>
          </div>
          <div style={{ fontSize: 'var(--font-size-lg)', color: 'var(--text-secondary)' }}>
            {today.toLocaleDateString(undefined, { weekday: 'short' })}
          </div>
        </div>
      </div>

      {/* Month navigation */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
        <NavButton onClick={() => shiftMonth(-1)} aria="Previous month">
          <FiChevronLeft size={14} />
        </NavButton>
        <NavButton onClick={() => shiftMonth(1)} aria="Next month">
          <FiChevronRight size={14} />
        </NavButton>
        {(viewYear !== today.getFullYear() || viewMonth !== today.getMonth()) && (
          <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.8 }}>
            {MONTHS[viewMonth]} {viewYear}
          </span>
        )}
      </div>

      {/* Dot grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 'var(--space-2)', justifyItems: 'center' }}>
        {WEEKDAY_HEADER.map((d, i) => (
          <div
            key={`${d}-${i}`}
            style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', letterSpacing: 0.8, paddingBottom: 2 }}
          >
            {d}
          </div>
        ))}
        {cells.map((day, i) => {
          if (day === null) return <div key={`pad-${i}`} />
          const state = dayState(day)
          return (
            <div
              key={day}
              title={`${MONTHS[viewMonth]} ${day}`}
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 12,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                background:
                  state === 'today'
                    ? 'var(--color-primary)'
                    : state === 'past'
                    ? 'var(--text-primary)'
                    : 'transparent',
                color:
                  state === 'today'
                    ? '#FFFFFF'
                    : state === 'past'
                    ? 'var(--bg-secondary)'
                    : 'var(--text-muted)',
                border: state === 'future' ? '1.5px solid var(--border-secondary)' : 'none',
                transition: 'var(--transition-fast)',
              }}
            >
              {day}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function NavButton({ children, onClick, aria }: { children: React.ReactNode; onClick: () => void; aria: string }) {
  return (
    <button
      onClick={onClick}
      aria-label={aria}
      style={{
        width: 28,
        height: 28,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        border: '1px solid var(--border-primary)',
        borderRadius: 0,
        color: 'var(--text-secondary)',
        cursor: 'pointer',
        transition: 'var(--transition-fast)',
      }}
    >
      {children}
    </button>
  )
}

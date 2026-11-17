// @ts-nocheck
/**
 * Vertical timeline with dot markers. Used for Decisions and Investor updates.
 */

import { ReactNode } from 'react'

interface VerticalTimelineProps<T> {
  items: T[]
  getDate: (item: T) => string
  getDotColor?: (item: T) => string
  renderRow: (item: T) => ReactNode
}

export function VerticalTimeline<T>({ items, getDate, getDotColor, renderRow }: VerticalTimelineProps<T>) {
  if (!items.length) return null
  return (
    <div style={{ position: 'relative', paddingLeft: 96 }}>
      {/* Vertical rail */}
      <div
        style={{
          position: 'absolute',
          left: 80,
          top: 8,
          bottom: 8,
          width: 2,
          background: 'var(--border-secondary)',
        }}
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        {items.map((it, i) => (
          <div key={i} style={{ position: 'relative' }}>
            <div
              style={{
                position: 'absolute',
                left: -22,
                top: 14,
                fontSize: 11,
                color: 'var(--text-muted)',
                width: 70,
                textAlign: 'right',
              }}
            >
              {getDate(it) || '—'}
            </div>
            <div
              style={{
                position: 'absolute',
                left: 1.5,
                top: 14,
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: getDotColor ? getDotColor(it) : 'var(--color-primary)',
                border: '2px solid var(--bg-primary)',
                boxShadow: '0 0 0 2px var(--border-primary)',
              }}
            />
            {renderRow(it)}
          </div>
        ))}
      </div>
    </div>
  )
}

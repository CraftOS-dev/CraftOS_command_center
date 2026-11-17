// @ts-nocheck
/**
 * Form layout helpers — shared structure for every add/edit modal.
 *
 * FormSection: uppercase micro-label (+ optional hint) grouping related
 * fields, separated by a hairline when stacked.
 * FormRow: responsive multi-column row for short related fields; collapses
 * on narrow viewports via auto-fit.
 */

import { ReactNode } from 'react'

export function FormSection({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <div>
        <div
          style={{
            fontSize: 11,
            textTransform: 'uppercase',
            letterSpacing: 0.8,
            fontWeight: 700,
            color: 'var(--text-muted)',
            paddingBottom: 6,
            borderBottom: '1px solid var(--border-secondary)',
          }}
        >
          {title}
        </div>
        {hint && (
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 6 }}>
            {hint}
          </div>
        )}
      </div>
      {children}
    </div>
  )
}

export function FormRow({
  children,
  minColumnWidth = 140,
}: {
  children: ReactNode
  minColumnWidth?: number
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(auto-fit, minmax(${minColumnWidth}px, 1fr))`,
        gap: 'var(--space-3)',
        alignItems: 'start',
      }}
    >
      {children}
    </div>
  )
}

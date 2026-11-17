// @ts-nocheck
/**
 * Grid-row list pattern. Use inside a <Card padding="none"> with <ListRow>
 * children — each row is its own grid, with hover background and a bottom
 * divider. Matches the newsletter-tool subscriber-list look.
 */

import { CSSProperties, ReactNode, useState } from 'react'

interface ListRowProps {
  /** CSS grid-template-columns spec. */
  columns: string
  /** Optional row click handler — adds cursor:pointer and hover treatment. */
  onClick?: () => void
  /** When provided, rendered to the right of the row on hover (Edit/Delete etc). */
  actions?: ReactNode
  /** Visual emphasis (e.g. selected row in a master/detail). */
  selected?: boolean
  children: ReactNode
  style?: CSSProperties
}

export function ListRow({ columns, onClick, actions, selected, children, style }: ListRowProps) {
  const [hover, setHover] = useState(false)
  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={onClick}
      style={{
        display: 'grid',
        gridTemplateColumns: actions ? `${columns} auto` : columns,
        gap: 'var(--space-3)',
        alignItems: 'center',
        padding: '10px var(--space-4)',
        background: selected
          ? 'var(--color-primary-subtle)'
          : hover && onClick
          ? 'var(--bg-tertiary)'
          : 'transparent',
        borderBottom: '1px solid var(--border-secondary)',
        cursor: onClick ? 'pointer' : 'default',
        transition: 'background var(--transition-fast)',
        fontSize: 'var(--font-size-sm)',
        color: 'var(--text-primary)',
        ...style,
      }}
    >
      {children}
      {actions && (
        <div
          style={{
            display: 'flex',
            gap: 4,
            justifyContent: 'flex-end',
            opacity: hover ? 1 : 0.35,
            transition: 'opacity var(--transition-fast)',
          }}
        >
          {actions}
        </div>
      )}
    </div>
  )
}

/** Header row above a list. Same grid columns as the rows below it. */
export function ListHeader({ columns, children }: { columns: string; children: ReactNode }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `${columns} auto`,
        gap: 'var(--space-3)',
        alignItems: 'center',
        padding: '8px var(--space-4)',
        background: 'var(--bg-tertiary)',
        borderBottom: '1px solid var(--border-primary)',
        fontSize: 11,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
        color: 'var(--text-muted)',
        fontWeight: 600,
      }}
    >
      {children}
      <span />
    </div>
  )
}

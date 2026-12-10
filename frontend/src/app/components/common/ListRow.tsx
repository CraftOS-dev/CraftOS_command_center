// @ts-nocheck
/**
 * Grid-row list pattern, inside a <Card padding="none">:
 *
 *   <ListTable columns="minmax(0, 1fr) 140px">
 *     <ListHeader>…</ListHeader>
 *     <ListRow actions={…}>…</ListRow>
 *   </ListTable>
 *
 * ListTable owns the columns (plus a last one for row actions). The header and
 * every row are subgrids of it, so each column is sized once for the whole
 * table and a header label always sits over its column, whatever any row
 * holds. Rows have a hover background and a bottom divider.
 */

import { CSSProperties, ReactNode, useState } from 'react'

/** The table: `columns` is a CSS grid-template-columns spec for the data
 *  columns; a last auto column holds row actions. */
export function ListTable({ columns, children, style }: { columns: string; children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `${columns} auto`, columnGap: 'var(--space-3)', ...style }}>
      {children}
    </div>
  )
}

interface ListRowProps {
  /** Optional row click handler — adds cursor:pointer and hover treatment. */
  onClick?: () => void
  /** When provided, rendered in the actions column, brighter on hover (Edit/Delete etc). */
  actions?: ReactNode
  /** Visual emphasis (e.g. selected row in a master/detail). */
  selected?: boolean
  children: ReactNode
  style?: CSSProperties
}

const ROW_SPAN: CSSProperties = { display: 'grid', gridTemplateColumns: 'subgrid', gridColumn: '1 / -1', alignItems: 'center' }

export function ListRow({ onClick, actions, selected, children, style }: ListRowProps) {
  const [hover, setHover] = useState(false)
  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={onClick}
      style={{
        ...ROW_SPAN,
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
            gridColumn: '-2 / -1',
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

/** Header row above a list: one label per data column. */
export function ListHeader({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        ...ROW_SPAN,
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
    </div>
  )
}

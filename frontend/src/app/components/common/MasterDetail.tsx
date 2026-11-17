// @ts-nocheck
/**
 * Two-column master/detail layout — list on the left, pane on the right.
 * Collapses to single-column stacked below ~960 px wide.
 */

import { ReactNode } from 'react'

import { useViewport } from '../../hooks/useViewport'

interface MasterDetailProps {
  leftWidth?: number
  master: ReactNode
  detail: ReactNode
}

export function MasterDetail({ leftWidth = 280, master, detail }: MasterDetailProps) {
  const { width } = useViewport()
  const stacked = width < 960
  return (
    <div
      style={{
        display: 'grid',
        gap: 'var(--space-3)',
        gridTemplateColumns: stacked ? 'minmax(0, 1fr)' : `${leftWidth}px minmax(0, 1fr)`,
        alignItems: 'flex-start',
      }}
    >
      {master}
      {detail}
    </div>
  )
}

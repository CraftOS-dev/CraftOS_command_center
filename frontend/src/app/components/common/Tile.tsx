// @ts-nocheck
/**
 * Compact big-number tile used across Mission Control and domain summary rows.
 * Built on the preset Card so border/radius/shadow stay consistent app-wide.
 */

import { ReactNode, useState } from 'react'
import type { IconType } from 'react-icons'

import { Card } from '../ui'

interface TileProps {
  label: string
  value: ReactNode
  delta?: ReactNode
  sub?: ReactNode
  icon?: IconType
  accent?: 'default' | 'success' | 'warning' | 'error' | 'primary'
  onClick?: () => void
}

const ACCENT_COLOR: Record<NonNullable<TileProps['accent']>, string> = {
  default: 'var(--text-primary)',
  success: 'var(--color-success)',
  warning: 'var(--color-warning)',
  error: 'var(--color-error)',
  primary: 'var(--color-primary)',
}

export function Tile({ label, value, delta, sub, icon: Icon, accent = 'default', onClick }: TileProps) {
  const [hover, setHover] = useState(false)
  return (
    <Card
      padding="md"
      style={{
        cursor: onClick ? 'pointer' : 'default',
        transition: 'box-shadow var(--transition-fast), transform var(--transition-fast)',
        boxShadow: hover && onClick ? 'inset 0 0 0 1px var(--text-primary)' : 'none',
      }}
    >
      <div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onClick={onClick}
        style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 11,
            textTransform: 'uppercase',
            letterSpacing: 0.6,
            color: 'var(--text-muted)',
            fontWeight: 600,
          }}
        >
          {Icon && <Icon size={12} />}
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {label}
          </span>
        </div>
        <div
          style={{
            fontSize: 22,
            fontWeight: 700,
            color: ACCENT_COLOR[accent],
            lineHeight: 1.1,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {value}
        </div>
        {delta !== undefined && (
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)' }}>{delta}</div>
        )}
        {sub !== undefined && (
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{sub}</div>
        )}
      </div>
    </Card>
  )
}

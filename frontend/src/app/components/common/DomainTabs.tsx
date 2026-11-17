// @ts-nocheck
import { ReactNode, useState } from 'react'

export interface TabSpec {
  key: string
  label: string
  render: () => ReactNode
}

/** Lightweight tab strip used by every multi-entity domain page. */
export function DomainTabs({ title, tabs }: { title: string; tabs: TabSpec[] }) {
  const [active, setActive] = useState(tabs[0]?.key)
  const current = tabs.find((t) => t.key === active) || tabs[0]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', minWidth: 0 }}>
      <div style={{ fontSize: 22, fontWeight: 700 }}>{title}</div>
      <div
        style={{
          display: 'flex',
          gap: 'var(--space-1)',
          borderBottom: '1px solid var(--border-primary)',
          overflowX: 'auto',
        }}
      >
        {tabs.map((t) => {
          const isActive = t.key === active
          return (
            <button
              key={t.key}
              onClick={() => setActive(t.key)}
              style={{
                background: 'transparent',
                border: 'none',
                borderBottom: isActive ? '2px solid var(--color-primary)' : '2px solid transparent',
                color: isActive ? 'var(--color-primary)' : 'var(--text-secondary)',
                padding: 'var(--space-2) var(--space-3)',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: isActive ? 600 : 500,
                whiteSpace: 'nowrap',
              }}
            >
              {t.label}
            </button>
          )
        })}
      </div>
      <div
        key={current?.key}
        style={{ minWidth: 0, animation: 'pageIn 240ms var(--ease-out-expo)' }}
      >
        {current?.render()}
      </div>
    </div>
  )
}

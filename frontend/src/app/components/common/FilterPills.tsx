// @ts-nocheck
/**
 * Pill-style filter strip. Active pill inverts to text-primary bg with bg-primary
 * text, matching the Campaigns filter pattern in newsletter-tool.
 */

export interface PillOption<T extends string = string> {
  value: T
  label: string
  count?: number
}

interface FilterPillsProps<T extends string> {
  options: PillOption<T>[]
  value: T
  onChange: (v: T) => void
}

export function FilterPills<T extends string>({ options, value, onChange }: FilterPillsProps<T>) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            style={{
              border: active ? '1px solid var(--text-primary)' : '1px solid var(--border-primary)',
              background: active ? 'var(--text-primary)' : 'transparent',
              color: active ? 'var(--bg-primary)' : 'var(--text-secondary)',
              padding: '5px 12px',
              borderRadius: 0,
              fontSize: 'var(--font-size-xs)',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'var(--transition-fast)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            {opt.label}
            {opt.count !== undefined && (
              <span style={{ opacity: 0.7, fontWeight: 500 }}>{opt.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

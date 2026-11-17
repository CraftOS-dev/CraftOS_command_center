// @ts-nocheck
/**
 * Inline single-line composer with optional secondary fields revealed inline.
 * Replaces "+ New → opens a form" — you type the title where it belongs.
 */

import { ReactNode, useState } from 'react'
import { FiPlus } from 'react-icons/fi'

import { Button, Input } from '../ui'

interface InlineComposerProps {
  placeholder: string
  /** Called when the user presses enter or clicks the primary button. */
  onSubmit: (title: string) => void | Promise<void>
  /** Additional fields revealed once the user starts typing. */
  extra?: ReactNode
  /** Button label override. Default: "Add". */
  cta?: string
  /** Disables submit until non-empty title. */
  required?: boolean
  size?: 'sm' | 'md'
  /** Render the composer collapsed into a single button until clicked. */
  collapsible?: boolean
  /** Auto-focus on mount. */
  autoFocus?: boolean
}

export function InlineComposer({
  placeholder,
  onSubmit,
  extra,
  cta = 'Add',
  required = true,
  size = 'md',
  collapsible = false,
  autoFocus = false,
}: InlineComposerProps) {
  const [value, setValue] = useState('')
  const [open, setOpen] = useState(!collapsible)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    const v = value.trim()
    if (required && !v) return
    setBusy(true)
    try {
      await onSubmit(v)
      setValue('')
      if (collapsible) setOpen(false)
    } finally {
      setBusy(false)
    }
  }

  if (collapsible && !open) {
    // `inline-block` so the button doesn't stretch to fill flex/grid parents.
    return (
      <span style={{ display: 'inline-block' }}>
        <Button size={size} variant="secondary" icon={<FiPlus size={14} />} onClick={() => setOpen(true)}>
          {placeholder}
        </Button>
      </span>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 520 }}>
      <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
        <Input
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit()
            if (e.key === 'Escape' && collapsible) setOpen(false)
          }}
          placeholder={placeholder}
          style={{ flex: 1 }}
        />
        <Button size={size} onClick={submit} loading={busy} icon={<FiPlus size={14} />}>
          {cta}
        </Button>
        {collapsible && (
          <Button size={size} variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        )}
      </div>
      {extra}
    </div>
  )
}

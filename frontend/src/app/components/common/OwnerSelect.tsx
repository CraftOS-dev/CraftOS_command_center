// @ts-nocheck
/**
 * OwnerSelect — the standard "Owner" field: a dropdown of existing member
 * usernames with a "None" option. Legacy free-text values that don't match
 * a user stay selectable (marked) instead of being silently dropped.
 */

import { useEffect, useState } from 'react'

import { Select } from '../ui'
import { api } from '../../api'
import { cached } from '../../services/queryCache'

interface OwnerSelectProps {
  value: string
  onChange: (owner: string) => void
  label?: string
  hint?: string
}

/** Member usernames (cached 5 min), the list every owner/assignee field offers. */
export function useMemberNames(): string[] {
  const [names, setNames] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false
    cached('auth:usernames', () => api.listUsernames(), 300_000)
      .then((n) => {
        if (!cancelled) setNames(n)
      })
      .catch(() => {
        /* dropdown still offers None + the current value */
      })
    return () => {
      cancelled = true
    }
  }, [])

  return names
}

/** Options for an owner-style field: the empty choice, a kept legacy value, then members. */
export function memberOptions(names: string[], value: string, emptyLabel = 'None') {
  const options = [{ value: '', label: emptyLabel }]
  if (value && !names.includes(value)) {
    options.push({ value, label: `${value} (not a member)` })
  }
  options.push(...names.map((n) => ({ value: n, label: n })))
  return options
}

export function OwnerSelect({ value, onChange, label = 'Owner', hint }: OwnerSelectProps) {
  const names = useMemberNames()
  const options = memberOptions(names, value)

  return (
    <Select
      label={label}
      hint={hint}
      value={value}
      options={options}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

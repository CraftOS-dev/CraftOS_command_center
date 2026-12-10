// @ts-nocheck
/**
 * Presentation mode: for demos, sensitive data is not rendered at all, so each
 * layout closes up as if it were never there (no blur, no masks, no gaps).
 *
 * Toggled by the eye button on the Mission Control header; remembered per
 * browser (localStorage) so a reload during a demo stays in presentation mode,
 * and kept in step across open tabs.
 *
 * What it hides (keep this list in step with the call sites):
 *   - the Money domain (sidebar entry and page)
 *   - the Investor view (sidebar entry and page)
 *   - Mission Control: the Runway and MRR tiles
 *   - Operations > Metrics / KPIs: the MRR, customers and runway tiles, the
 *     "Revenue and cash" section, and the Stripe and cash-ledger sources
 *   - Operations > Data room (Gdrive): fundraising documents
 *   - People > Hiring funnel: the candidate salary expectation
 *   - Activity: financial events (SENSITIVE_ACTIVITY_PREFIXES)
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { FiEye, FiEyeOff } from 'react-icons/fi'

const KEY = 'ccc-presentation'

/** Activity event kinds that carry money figures. */
export const SENSITIVE_ACTIVITY_PREFIXES = ['revenue.', 'reimbursement.', 'cashflow.', 'cash_flow.', 'payroll.', 'invoice.', 'captable.', 'cap_table.', 'investor_update.']
export const isSensitiveActivity = (kind: string) => SENSITIVE_ACTIVITY_PREFIXES.some((p) => String(kind || '').startsWith(p))

const read = () => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

const Ctx = createContext<{ on: boolean; toggle: () => void }>({ on: false, toggle: () => {} })

export function PresentationProvider({ children }: { children: any }) {
  const [on, setOn] = useState(read)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) setOn(e.newValue === '1')
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  const toggle = useCallback(() => {
    setOn((prev) => {
      const next = !prev
      try {
        localStorage.setItem(KEY, next ? '1' : '0')
      } catch {
        /* private mode: this tab still switches */
      }
      return next
    })
  }, [])
  return <Ctx.Provider value={{ on, toggle }}>{children}</Ctx.Provider>
}

/** { on, toggle }: on = presentation mode (sensitive data hidden). */
export const usePresentation = () => useContext(Ctx)

/** Renders its children only outside presentation mode. */
export function Sensitive({ children }: { children: any }) {
  const { on } = usePresentation()
  return on ? null : children
}

/** The eye button: open eye = everything shown, crossed eye = presentation mode. */
export function PresentationToggle() {
  const { on, toggle } = usePresentation()
  const label = on ? 'Show sensitive data' : 'Presentation mode: hide sensitive data'
  return (
    <button type="button" className={`presentation-toggle${on ? ' is-on' : ''}`} onClick={toggle} title={label} aria-label={label} aria-pressed={on}>
      {on ? <FiEyeOff size={16} /> : <FiEye size={16} />}
    </button>
  )
}

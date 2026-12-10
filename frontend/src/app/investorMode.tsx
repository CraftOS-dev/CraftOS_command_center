// @ts-nocheck
/**
 * Investor mode: the whole app becomes the Investor view. No sidebar, no other
 * page, no editing; only the one summary page an investor looks at, with Save
 * as PDF and Exit at the top.
 *
 * Entered from the Investor view's header; remembered per browser
 * (localStorage) so a reload in a meeting stays in investor mode, and kept in
 * step across open tabs. It is a view mode, not a login: anyone at this
 * browser can exit it.
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react'

const KEY = 'ccc-investor-mode'

const read = () => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

const write = (on: boolean) => {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* private mode: this tab still switches */
  }
}

const Ctx = createContext<{ on: boolean; enter: () => void; exit: () => void }>({ on: false, enter: () => {}, exit: () => {} })

export function InvestorModeProvider({ children }: { children: any }) {
  const [on, setOn] = useState(read)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) setOn(e.newValue === '1')
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  const enter = useCallback(() => {
    write(true)
    setOn(true)
    window.scrollTo(0, 0)
  }, [])
  const exit = useCallback(() => {
    write(false)
    setOn(false)
  }, [])
  return <Ctx.Provider value={{ on, enter, exit }}>{children}</Ctx.Provider>
}

/** { on, enter, exit }: on = the app shows only the Investor view. */
export const useInvestorMode = () => useContext(Ctx)

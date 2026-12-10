// @ts-nocheck
/**
 * Investor shell: what an investor account sees. A slim top bar (company name,
 * the three pages, the account menu) above Mission, Strategy and the Investor
 * dashboard. No sidebar, no internal pages, nothing editable; the server
 * enforces the same limits (lib_auth.js).
 */

import { useEffect, useState } from 'react'
import { FiHome, FiPieChart, FiTarget } from 'react-icons/fi'

import { api } from '../api'
import { INVESTOR_DOMAINS } from '../access'
import { UserMenu } from './auth/UserMenu'
import { InvestorView } from './domains/InvestorView'
import { Mission } from './domains/Mission'
import { Strategy } from './domains/Strategy'

const TABS = [
  { id: 'mission', label: 'Mission', icon: FiHome },
  { id: 'strategy', label: 'Strategy', icon: FiTarget },
  { id: 'investor', label: 'Investor dashboard', icon: FiPieChart },
]

function fromHash(): string {
  const h = window.location.hash.replace('#/', '')
  return INVESTOR_DOMAINS.includes(h) ? h : 'mission'
}

export function InvestorShell() {
  const [current, setCurrent] = useState(fromHash)
  const [company, setCompany] = useState('')

  useEffect(() => {
    window.location.hash = `#/${current}`
  }, [current])

  useEffect(() => {
    const onHash = () => setCurrent(fromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // The company name for the bar, from the same data the dashboard reads.
  useEffect(() => {
    api.investorOverview().then((d) => setCompany(d?.company || '')).catch(() => {})
  }, [])

  return (
    <div className="ivs">
      <header className="ivs-bar iv-no-print">
        <div className="ivs-bar-inner">
          <div className="ivs-brand">
            <span className="ivs-name">{company || 'Company overview'}</span>
            <span className="ivs-tag">Investor access</span>
          </div>
          <nav className="ivs-tabs" aria-label="Pages">
            {TABS.map((t) => {
              const Icon = t.icon
              const on = current === t.id
              return (
                <button key={t.id} type="button" className={`ivs-tab${on ? ' is-on' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => setCurrent(t.id)}>
                  <Icon size={14} aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              )
            })}
          </nav>
          <div className="ivs-user">
            <UserMenu collapsed />
          </div>
        </div>
      </header>
      <main className="ivs-main">
        <div key={current} className="ivs-page">
          {current === 'mission' && <Mission />}
          {current === 'strategy' && <Strategy />}
          {current === 'investor' && <InvestorView mode="account" />}
        </div>
      </main>
    </div>
  )
}

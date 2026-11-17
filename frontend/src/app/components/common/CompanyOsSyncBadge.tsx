// @ts-nocheck
/**
 * CompanyOsSyncBadge — a clickable pill showing how in-sync the app's copy of
 * the company OS repo (<app>/data/company_os) is with its GitHub remote.
 *
 * On mount it reads local git state (fast, no network). Clicking runs the
 * FULL sync: commit local changes, rebase onto the remote, push — then shows
 * the fresh state. A pull conflict aborts safely and reports here.
 */

import { useCallback, useEffect, useState } from 'react'
import { FiGitBranch, FiRefreshCw } from 'react-icons/fi'
import { toast } from 'react-toastify'
import { api } from '../../api'
import type { CompanyOsStatus } from '../../types'

interface View {
  color: string
  label: string
  tooltip: string
}

function deriveView(s: CompanyOsStatus | null, busy: boolean, failed: boolean): View {
  if (!s && busy) return { color: 'var(--text-muted)', label: 'Checking…', tooltip: 'Checking company OS sync status…' }
  if (failed || !s) return { color: 'var(--color-error)', label: 'Unavailable', tooltip: 'Could not reach the sync status endpoint.' }
  if (!s.present) {
    return {
      color: 'var(--text-muted)',
      label: 'Not connected',
      tooltip: 'No company OS repo found at data/company_os. Clone it to enable sync.',
    }
  }
  if (s.error) return { color: 'var(--color-error)', label: 'Unavailable', tooltip: `Repo found but git could not be read: ${s.error}` }

  const detail: string[] = []
  if (s.branch) detail.push(`Branch: ${s.branch}`)
  if (s.commit?.sha) detail.push(`Commit: ${s.commit.sha} ${s.commit.subject || ''}`.trim())
  if (s.remote) detail.push(`Remote: ${s.remote}`)
  if (s.fetchError) detail.push(`Fetch failed: ${s.fetchError} (showing last known state)`)
  detail.push(`Checked: ${new Date(s.checkedAt).toLocaleString()}${s.fetched ? ' (fetched)' : ''}`)
  detail.push('Click to fetch and re-check.')
  const tip = detail.join('\n')

  if (s.dirty) {
    return { color: 'var(--color-warning)', label: `Uncommitted ${s.dirtyCount}`, tooltip: `${s.dirtyCount} uncommitted change(s) in the working tree.\n\n${tip}` }
  }
  if (s.ahead > 0 && s.behind > 0) {
    return { color: 'var(--color-warning)', label: `Diverged ↓${s.behind} ↑${s.ahead}`, tooltip: `Local and remote have diverged.\n\n${tip}` }
  }
  if (s.behind > 0) {
    return { color: 'var(--color-warning)', label: `${s.behind} behind`, tooltip: `${s.behind} commit(s) behind the remote — pull to update.\n\n${tip}` }
  }
  if (s.ahead > 0) {
    return { color: 'var(--color-primary)', label: `${s.ahead} ahead`, tooltip: `${s.ahead} local commit(s) not pushed.\n\n${tip}` }
  }
  if (!s.hasUpstream) {
    return { color: 'var(--text-muted)', label: 'No upstream', tooltip: `Branch has no upstream to compare against.\n\n${tip}` }
  }
  return { color: 'var(--color-success)', label: 'Synced', tooltip: `In sync with the remote.\n\n${tip}` }
}

export function CompanyOsSyncBadge() {
  const [status, setStatus] = useState<CompanyOsStatus | null>(null)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)

  const check = useCallback(async (fetchRemote: boolean) => {
    setBusy(true)
    setFailed(false)
    try {
      const data = fetchRemote ? await api.companyOsSync() : await api.companyOsStatus()
      setStatus(data)
      if (fetchRemote && data?.sync) {
        const s = data.sync
        if (!s.ok) {
          toast.error(s.error || 'Repo sync failed')
        } else {
          const bits = []
          if (s.committed) bits.push('committed local changes')
          if (s.pulled) bits.push(`pulled ${s.pulled}`)
          if (s.pushed) bits.push(`pushed ${s.pushed}`)
          toast.success(bits.length ? `Repo synced: ${bits.join(', ')}` : 'Repo already in sync')
        }
      }
    } catch (e: any) {
      setFailed(true)
      if (fetchRemote) toast.error(e?.message || 'Sync failed')
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    check(false)
  }, [check])

  const v = deriveView(status, busy, failed)

  return (
    <button
      type="button"
      onClick={() => check(true)}
      disabled={busy}
      title={v.tooltip}
      aria-label={`Company OS sync: ${v.label}. Click to re-check.`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '5px 12px',
        borderRadius: 999,
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-primary)',
        color: 'var(--text-secondary)',
        cursor: busy ? 'default' : 'pointer',
        fontFamily: 'var(--font-sans)',
        fontSize: 'var(--font-size-xs)',
        fontWeight: 600,
        lineHeight: 1,
        opacity: busy ? 0.7 : 1,
        transition: 'var(--transition-fast)',
      }}
    >
      <span
        aria-hidden
        style={{ width: 8, height: 8, borderRadius: '50%', background: v.color, flexShrink: 0 }}
      />
      <FiGitBranch size={13} style={{ color: 'var(--text-muted)' }} />
      <span style={{ color: 'var(--text-muted)' }}>Company OS</span>
      <span style={{ color: 'var(--text-primary)' }}>{v.label}</span>
      <FiRefreshCw
        size={12}
        style={{
          color: 'var(--text-muted)',
          flexShrink: 0,
          animation: busy ? 'craftos-spin 0.8s linear infinite' : 'none',
        }}
      />
      <style>{'@keyframes craftos-spin { to { transform: rotate(360deg); } }'}</style>
    </button>
  )
}

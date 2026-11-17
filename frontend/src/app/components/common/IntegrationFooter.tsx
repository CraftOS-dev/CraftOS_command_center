// @ts-nocheck
/**
 * Bottom-of-sidebar integration status rows.
 * Mirrors the StatusRow pattern in newsletter-tool Sidebar.tsx.
 *
 * One row per integration the app cares about. We rely on the cached
 * IntegrationStatusCache that the scheduler keeps fresh.
 */

import { useEffect, useState } from 'react'
import {
  FiBookOpen,
  FiCloud,
  FiCpu,
  FiDollarSign,
  FiGithub,
  FiMessageSquare,
} from 'react-icons/fi'
import type { IconType } from 'react-icons'

import { api } from '../../api'

interface IntegrationFooterProps {
  collapsed?: boolean
}

const WATCH: { id: string; label: string; icon: IconType }[] = [
  { id: 'google_workspace', label: 'Google / Gdrive', icon: FiCloud },
  { id: 'notion', label: 'Notion', icon: FiBookOpen },
  { id: 'discord', label: 'Discord', icon: FiMessageSquare },
  { id: 'github', label: 'GitHub', icon: FiGithub },
  { id: 'stripe', label: 'Stripe', icon: FiDollarSign },
]

export function IntegrationFooter({ collapsed = false }: IntegrationFooterProps) {
  const [statusMap, setStatusMap] = useState<Record<string, boolean>>({})
  const [bridgeUp, setBridgeUp] = useState<boolean | null>(null)

  useEffect(() => {
    let cancelled = false
    const refresh = async () => {
      try {
        const live = await api.fetchIntegrationStatusLive()
        if (cancelled) return
        setBridgeUp(live.bridgeAvailable)
        const map: Record<string, boolean> = {}
        for (const it of live.integrations || []) {
          if (it.integrationId) map[it.integrationId] = !!it.connected
        }
        setStatusMap(map)
      } catch {
        if (!cancelled) {
          setBridgeUp(false)
        }
      }
    }
    refresh()
    const timer = window.setInterval(refresh, 60_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  return (
    <div
      style={{
        padding: collapsed ? 'var(--space-2)' : 'var(--space-3)',
        borderTop: '1px solid var(--border-primary)',
        display: 'flex',
        flexDirection: 'column',
        gap: collapsed ? 6 : 'var(--space-2)',
        fontSize: 'var(--font-size-xs)',
        color: 'var(--text-muted)',
      }}
    >
      {!collapsed && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <FiCpu size={12} />
          <span style={{ flex: 1 }}>CraftBot bridge</span>
          <Dot connected={bridgeUp === true} />
        </div>
      )}
      {WATCH.map((it) => (
        <Row key={it.id} icon={it.icon} label={it.label} connected={!!statusMap[it.id]} collapsed={collapsed} />
      ))}
    </div>
  )
}

function Row({
  icon: Icon,
  label,
  connected,
  collapsed,
}: {
  icon: IconType
  label: string
  connected: boolean
  collapsed: boolean
}) {
  if (collapsed) {
    return (
      <div
        title={`${label} — ${connected ? 'connected' : 'not connected'}`}
        style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 4 }}
      >
        <Icon size={14} />
        <Dot connected={connected} size={6} />
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <Icon size={12} />
      <span style={{ flex: 1 }}>{label}</span>
      <Dot connected={connected} />
    </div>
  )
}

function Dot({ connected, size = 8 }: { connected: boolean; size?: number }) {
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: connected ? 'var(--color-success)' : 'var(--color-gray-500)',
        flexShrink: 0,
      }}
      aria-label={connected ? 'connected' : 'not connected'}
    />
  )
}

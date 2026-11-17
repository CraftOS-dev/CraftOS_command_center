// @ts-nocheck
/**
 * Workflows — one-click automations over the command center's data.
 *
 * Cards follow the same visual language as the rest of the app: sharp
 * corners, category accent, uppercase micro-labels, run history dots,
 * and a run viewer that renders the markdown result properly.
 */

import { useEffect, useMemo, useState } from 'react'
import {
  FiAlertTriangle,
  FiBox,
  FiBookOpen,
  FiDollarSign,
  FiPlay,
  FiStar,
  FiTarget,
  FiTrendingUp,
  FiUsers,
  FiZap,
} from 'react-icons/fi'
import type { IconType } from 'react-icons'
import { toast } from 'react-toastify'

import { Button, Card, EmptyState } from '../ui'
import { DomainTabs } from '../common/DomainTabs'
import { Markdown } from '../common/Markdown'
import { PageHeader } from '../common/PageHeader'
import { SlidePanel } from '../common/SlidePanel'
import { StatusBadge } from '../common/StatusBadge'
import { DotTimeline } from '../../charts'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import type { Workflow, WorkflowRun } from '../../types'
import { canLLM } from '../../access'
import { LoopsTab } from './WorkflowLoops'

const CATEGORY_META: Record<string, { label: string; icon: IconType; tint: string }> = {
  growth: { label: 'Growth', icon: FiTrendingUp, tint: '#FF4F18' },
  people: { label: 'People', icon: FiUsers, tint: '#A855F7' },
  product: { label: 'Product', icon: FiBox, tint: '#3B82F6' },
  money: { label: 'Money', icon: FiDollarSign, tint: '#22C55E' },
  strategy: { label: 'Strategy', icon: FiTarget, tint: '#EAB308' },
  knowledge: { label: 'Knowledge', icon: FiBookOpen, tint: '#0EA5E9' },
  general: { label: 'General', icon: FiZap, tint: '#737373' },
}

const CATEGORY_ORDER = ['growth', 'product', 'people', 'money', 'strategy', 'knowledge', 'general']

function relTime(iso: string | null | undefined): string {
  if (!iso) return 'never'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return 'never'
  const mins = Math.floor((Date.now() - t) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

export function Workflows() {
  return (
    <DomainTabs
      title="Workflows"
      tabs={[
        { key: 'workflows', label: 'Workflows', render: () => <WorkflowsTab /> },
        { key: 'loops', label: 'Loops', render: () => <LoopsTab /> },
      ]}
    />
  )
}

function WorkflowsTab() {
  const { user } = useAuth()
  const canTrigger = canLLM(user)
  const [wfs, setWfs] = useState<Workflow[]>([])
  const [runs, setRuns] = useState<WorkflowRun[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedRun, setSelectedRun] = useState<WorkflowRun | null>(null)
  const [triggering, setTriggering] = useState<number | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const [a, b] = await Promise.all([api.listWorkflows(), api.listWorkflowRuns({ limit: 120 })])
      setWfs(a)
      setRuns(b)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
    const t = window.setInterval(load, 15_000)
    return () => window.clearInterval(t)
  }, [])

  const trigger = async (w: Workflow) => {
    setTriggering(w.id)
    try {
      const run = await api.triggerWorkflow(w.id, {})
      toast.success(`Triggered ${w.name}`)
      setSelectedRun(run)
      await load()
    } catch (e: any) {
      toast.error(e?.message || 'Trigger failed')
    } finally {
      setTriggering(null)
    }
  }

  const runsByKey = useMemo(() => {
    const m: Record<string, WorkflowRun[]> = {}
    runs.forEach((r) => {
      ;(m[r.workflowKey] ||= []).push(r)
    })
    Object.values(m).forEach((arr) => arr.sort((a, b) => a.id - b.id))
    return m
  }, [runs])

  // Quick triggers: top 3 most-run workflows
  const quickTriggers = useMemo(() => {
    const counts: Record<string, number> = {}
    runs.forEach((r) => (counts[r.workflowKey] = (counts[r.workflowKey] || 0) + 1))
    return wfs
      .filter((w) => w.enabled && (counts[w.key] || 0) > 0)
      .sort((a, b) => (counts[b.key] || 0) - (counts[a.key] || 0))
      .slice(0, 3)
  }, [wfs, runs])

  const grouped = useMemo(() => {
    const g: Record<string, Workflow[]> = {}
    wfs.forEach((w) => {
      ;(g[w.category || 'general'] ||= []).push(w)
    })
    return Object.entries(g).sort(
      (a, b) => CATEGORY_ORDER.indexOf(a[0]) - CATEGORY_ORDER.indexOf(b[0]),
    )
  }, [wfs])

  const selectedWf = selectedRun ? wfs.find((w) => w.key === selectedRun.workflowKey) : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Workflows"
        subtitle="One-click automations over your data — digests, sweeps, alerts and drafts. Runs complete right here; results open in a panel."
      />

      {canTrigger && quickTriggers.length > 0 && (
        <Card padding="md">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-3)',
              flexWrap: 'wrap',
            }}
          >
            <div
              style={{
                fontSize: 11,
                textTransform: 'uppercase',
                letterSpacing: 0.6,
                color: 'var(--text-muted)',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <FiStar size={11} /> Most used
            </div>
            <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
              {quickTriggers.map((w) => (
                <Button
                  key={w.id}
                  size="sm"
                  variant="secondary"
                  icon={<FiPlay size={12} />}
                  onClick={() => trigger(w)}
                  loading={triggering === w.id}
                >
                  {w.name}
                </Button>
              ))}
            </div>
          </div>
        </Card>
      )}

      {loading && wfs.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading…</div>
        </Card>
      ) : wfs.length === 0 ? (
        <EmptyState icon={<FiZap size={32} />} title="No workflows registered" message="Built-ins bootstrap on backend startup." />
      ) : (
        grouped.map(([cat, items]) => {
          const meta = CATEGORY_META[cat] || CATEGORY_META.general
          const CatIcon = meta.icon
          return (
            <div key={cat} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11,
                  textTransform: 'uppercase',
                  letterSpacing: 0.6,
                  color: 'var(--text-muted)',
                  fontWeight: 700,
                }}
              >
                <CatIcon size={12} style={{ color: meta.tint }} />
                {meta.label}
                <span style={{ fontWeight: 500 }}>· {items.length}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 'var(--space-3)' }}>
                {items.map((w) => (
                  <WorkflowCard
                    key={w.id}
                    w={w}
                    tint={meta.tint}
                    recent={runsByKey[w.key] || []}
                    canTrigger={canTrigger}
                    triggering={triggering === w.id}
                    onTrigger={() => trigger(w)}
                    onSelectRun={(r) => setSelectedRun(r)}
                  />
                ))}
              </div>
            </div>
          )
        })
      )}

      <SlidePanel
        open={!!selectedRun}
        onClose={() => setSelectedRun(null)}
        title={selectedWf?.name || selectedRun?.workflowKey || ''}
        subtitle={
          selectedRun
            ? `Run #${selectedRun.id} · by ${selectedRun.triggeredBy} · ${relTime(selectedRun.startedAt)}`
            : undefined
        }
        width={640}
        footer={
          <Button variant="ghost" onClick={() => setSelectedRun(null)}>
            Close
          </Button>
        }
      >
        {selectedRun && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <StatusBadge status={selectedRun.status} />
              {selectedRun.finishedAt && (
                <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                  finished {relTime(selectedRun.finishedAt)}
                </span>
              )}
            </div>
            {selectedRun.error && (
              <div
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'flex-start',
                  color: 'var(--color-error)',
                  padding: '10px 12px',
                  border: '1px solid var(--color-error)',
                  fontSize: 'var(--font-size-xs)',
                }}
              >
                <FiAlertTriangle size={14} style={{ marginTop: 1, flexShrink: 0 }} />
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)' }}>{selectedRun.error}</pre>
              </div>
            )}
            {selectedRun.resultMd ? (
              <Markdown source={selectedRun.resultMd} />
            ) : (
              <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>
                {selectedRun.status === 'running' || selectedRun.status === 'pending'
                  ? 'Still running…'
                  : 'No result text.'}
              </div>
            )}
          </div>
        )}
      </SlidePanel>
    </div>
  )
}

function WorkflowCard({
  w,
  tint,
  recent,
  canTrigger,
  triggering,
  onTrigger,
  onSelectRun,
}: {
  w: Workflow
  tint: string
  recent: WorkflowRun[]
  canTrigger: boolean
  triggering: boolean
  onTrigger: () => void
  onSelectRun: (r: WorkflowRun) => void
}) {
  const last = recent[recent.length - 1]
  const dots = recent.slice(-14).map((r) => ({
    status:
      r.status === 'success'
        ? 'success'
        : r.status === 'error'
          ? 'failure'
          : r.status === 'running'
            ? 'in_progress'
            : 'queued',
    label: `#${r.id} · ${relTime(r.startedAt)}`,
  }))

  return (
    <Card
      padding="none"
      style={{
        display: 'flex',
        flexDirection: 'column',
        opacity: w.enabled ? 1 : 0.55,
        borderTop: `2px solid ${tint}`,
      }}
    >
      <div style={{ padding: 'var(--space-3) var(--space-4)', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
        <div style={{ fontWeight: 700, fontSize: 'var(--font-size-base)' }}>{w.name}</div>
        <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-secondary)', lineHeight: 1.55, flex: 1 }}>
          {w.description}
        </div>
        {w.sideEffects.length > 0 && (
          <div
            style={{
              fontSize: 11,
              color: 'var(--text-muted)',
              display: 'flex',
              gap: 4,
              alignItems: 'center',
            }}
          >
            <FiAlertTriangle size={11} style={{ color: 'var(--color-warning)' }} />
            side effects: {w.sideEffects.join(', ').replace(/_/g, ' ')}
          </div>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--space-2)',
          padding: '10px var(--space-4)',
          borderTop: '1px solid var(--border-secondary)',
          background: 'var(--bg-secondary)',
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          {last ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
              <button
                onClick={() => onSelectRun(last)}
                title="Open the latest result"
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  fontFamily: 'var(--font-sans)',
                  fontSize: 11,
                  color: 'var(--text-muted)',
                }}
              >
                Last run {relTime(last.startedAt)} ·{' '}
                <span
                  style={{
                    color:
                      last.status === 'success'
                        ? 'var(--color-success)'
                        : last.status === 'error'
                          ? 'var(--color-error)'
                          : 'var(--text-secondary)',
                    fontWeight: 600,
                  }}
                >
                  {last.status}
                </span>
              </button>
              <DotTimeline items={dots} onClick={(idx) => onSelectRun(recent.slice(-14)[idx])} />
            </div>
          ) : (
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Never run</span>
          )}
        </div>
        {canTrigger && (
          <Button size="sm" icon={<FiPlay size={12} />} onClick={onTrigger} loading={triggering} disabled={!w.enabled}>
            Run
          </Button>
        )}
      </div>
    </Card>
  )
}

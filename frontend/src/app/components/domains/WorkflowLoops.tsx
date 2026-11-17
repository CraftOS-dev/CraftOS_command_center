// @ts-nocheck
/**
 * Workflows > Loops, the company_os operating loops as living automations.
 *
 * The md files in operations/operating-loops/ are the source of truth (typed
 * YAML frontmatter -> `loops` mirror via the workbook watcher). Here you can:
 *   - see every loop with cadence / agent / activation / last + next run
 *   - open one as a WorkflowLoop graph (Roadmap-style canvas, steps as cards)
 *   - start a run and WATCH the agent walk the loop step by step
 *   - decide founder gates (approve / reject drafts) to resume a parked run
 *   - add a new loop or edit a loop's spec, written back to the md file
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiArrowLeft,
  FiCheck,
  FiClock,
  FiEdit2,
  FiFileText,
  FiPlay,
  FiPlus,
  FiRefreshCw,
  FiRepeat,
  FiSquare,
  FiTrash2,
  FiX,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, EmptyState, Input, Select, Textarea } from '../ui'
import { FormRow, FormSection } from '../common/FormLayout'
import { Markdown } from '../common/Markdown'
import { PageHeader } from '../common/PageHeader'
import { SlidePanel } from '../common/SlidePanel'
import { WorkflowLoop, RUN_STATE_COLOR, STEP_KIND_COLOR } from '../viz/WorkflowLoop'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import { canLLM, isAdmin } from '../../access'
import type { Loop, LoopRun } from '../../types'

const AGENTS = ['growth-agent', 'analytics-agent', 'relations-agent', 'codex', 'founder', 'agent']
const KINDS = ['read', 'analyze', 'draft', 'gate', 'write', 'report']
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

const RUN_STATUS_COLOR: Record<string, string> = {
  pending: '#737373',
  running: '#3B82F6',
  waiting_approval: '#F59E0B',
  success: '#22C55E',
  error: '#EF4444',
  cancelled: '#737373',
}

const wd3 = (w: string) => (w ? w.charAt(0).toUpperCase() + w.slice(1, 3) : '')

function cadenceLabel(loop: Loop): string {
  const c = loop.cadence || []
  if (!c.length) return 'manual'
  return c
    .map((e) => {
      const base = e.daily ? 'Daily' : e.monthly_day ? `${e.monthly_day}. of month` : wd3(e.weekday || '')
      return `${base} ${e.time}${e.scope && e.scope !== 'full' ? ` (${e.scope})` : ''}`
    })
    .join(' · ')
}

function relTime(iso: string | null | undefined): string {
  if (!iso) return 'never'
  const t = new Date(String(iso).replace(' ', 'T')).getTime()
  if (Number.isNaN(t)) return 'never'
  const mins = Math.floor((Date.now() - t) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

function StatusChip({ status }: { status: string }) {
  const tint = RUN_STATUS_COLOR[status] || '#737373'
  return (
    <span
      style={{
        background: tint,
        color: 'white',
        padding: '1px 8px',
        fontSize: 10,
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        whiteSpace: 'nowrap',
      }}
    >
      {status.replace('_', ' ')}
    </span>
  )
}

const ACTIVE_STATUSES = ['pending', 'running', 'waiting_approval']
const isActiveRun = (r: LoopRun | undefined | null) => !!r && ACTIVE_STATUSES.includes(r.status)

// ────────────────────────────────────────────────────────────────────────────
// Loops tab, card grid
// ────────────────────────────────────────────────────────────────────────────

export function LoopsTab() {
  const { user } = useAuth()
  const canRun = canLLM(user)
  const admin = isAdmin(user)
  const [loops, setLoops] = useState<Loop[]>([])
  const [runs, setRuns] = useState<LoopRun[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [syncing, setSyncing] = useState(false)

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([api.listLoops(), api.listLoopRuns({ limit: 80 })])
      setLoops(a)
      setRuns(b)
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (selectedKey) return
    load()
    const t = window.setInterval(load, 20_000)
    return () => window.clearInterval(t)
  }, [load, selectedKey])

  const lastRunByKey = useMemo(() => {
    const m: Record<string, LoopRun> = {}
    runs.forEach((r) => {
      if (!m[r.loopKey]) m[r.loopKey] = r
    })
    return m
  }, [runs])

  const start = async (loop: Loop) => {
    try {
      await api.startLoop(loop.loopKey)
      toast.success(`Started ${loop.name}`)
      setSelectedKey(loop.loopKey)
    } catch (e: any) {
      toast.error(e?.message || 'Start failed')
    }
  }

  const syncRepo = async () => {
    setSyncing(true)
    try {
      await api.crmImport()
      toast.success('Re-imported from the repo')
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setSyncing(false)
    }
  }

  if (selectedKey) {
    return (
      <LoopDetail
        loopKey={selectedKey}
        onBack={() => {
          setSelectedKey(null)
          setLoading(true)
          load()
        }}
      />
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Loops"
        subtitle="The operating loops from operations/operating-loops/, each md file is one loop; the app mirrors its frontmatter, runs it step by step, and parks at founder gates. Edits here write back to the md files."
        actions={
          <>
            {canRun && (
              <Button size="sm" variant="secondary" icon={<FiRefreshCw size={13} />} loading={syncing} onClick={syncRepo}>
                Sync from repo
              </Button>
            )}
            {admin && (
              <Button size="sm" icon={<FiPlus size={14} />} onClick={() => setCreating(true)}>
                Add loop
              </Button>
            )}
          </>
        }
      />

      {loading && loops.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading loops…</div>
        </Card>
      ) : loops.length === 0 ? (
        <EmptyState
          icon={<FiRepeat size={32} />}
          title="No loops mirrored yet"
          message="Restart the app (migration + import) or hit Sync from repo, the operating-loops md files will appear here."
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 'var(--space-3)' }}>
          {loops.map((loop) => (
            <LoopCard
              key={loop.loopKey}
              loop={loop}
              lastRun={lastRunByKey[loop.loopKey]}
              canRun={canRun}
              onOpen={() => setSelectedKey(loop.loopKey)}
              onStart={() => start(loop)}
            />
          ))}
        </div>
      )}

      <LoopSpecPanel
        open={creating}
        mode="create"
        onClose={() => setCreating(false)}
        onSaved={async (key) => {
          setCreating(false)
          await load()
          if (key) setSelectedKey(key)
        }}
      />
    </div>
  )
}

function LoopCard({ loop, lastRun, canRun, onOpen, onStart }) {
  const active = isActiveRun(lastRun)
  const startable = canRun && loop.activation === 'active' && !active
  return (
    <div onClick={onOpen} style={{ cursor: 'pointer' }}>
      <Card padding="md">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>
          {String(loop.number).padStart(2, '0')}
        </span>
        <div style={{ fontWeight: 700, fontSize: 'var(--font-size-base)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {loop.name}
        </div>
        {loop.activation === 'active' ? (
          active ? <StatusChip status={lastRun.status} /> : null
        ) : (
          <span
            title={loop.activationCondition}
            style={{
              border: '1px solid var(--border-primary)',
              color: loop.activation === 'conditional' ? '#F59E0B' : 'var(--text-muted)',
              padding: '1px 8px',
              fontSize: 10,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: 0.5,
            }}
          >
            {loop.activation}
          </span>
        )}
      </div>
      <div style={{ marginTop: 6, fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>
        <span>{loop.agent}</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <FiClock size={11} /> {cadenceLabel(loop)}
        </span>
      </div>
      {/* step kind strip, a miniature of the loop */}
      <div style={{ display: 'flex', gap: 2, marginTop: 10 }}>
        {(loop.steps || []).map((s) => (
          <span key={s.id} title={`${s.title} (${s.kind})`} style={{ flex: 1, height: 6, background: STEP_KIND_COLOR[s.kind] || '#737373', opacity: 0.85 }} />
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', marginTop: 10, gap: 8 }}>
        <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', flex: 1 }}>
          {lastRun ? (
            <>
              <span style={{ color: RUN_STATUS_COLOR[lastRun.status] || 'var(--text-muted)' }}>●</span> {lastRun.status.replace('_', ' ')} · {relTime(lastRun.startedAt)}
            </>
          ) : (
            'never ran'
          )}
        </span>
        {startable && (
          <Button
            size="sm"
            variant="secondary"
            icon={<FiPlay size={12} />}
            onClick={(e) => {
              e.stopPropagation()
              onStart()
            }}
          >
            Start
          </Button>
        )}
        </div>
      </Card>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Loop detail, graph + live run + approvals + history
// ────────────────────────────────────────────────────────────────────────────

function LoopDetail({ loopKey, onBack }: { loopKey: string; onBack: () => void }) {
  const { user } = useAuth()
  const canRun = canLLM(user)
  const admin = isAdmin(user)
  const [loop, setLoop] = useState<Loop | null>(null)
  const [runs, setRuns] = useState<LoopRun[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null)
  const [viewRun, setViewRun] = useState<LoopRun | null>(null)
  const [editing, setEditing] = useState(false)
  const [showSource, setShowSource] = useState(false)
  const [decisions, setDecisions] = useState<Record<string, string>>({})
  const advancing = useRef(false)
  const layoutTimer = useRef<any>(null)
  const loopIdRef = useRef<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [ls, rs] = await Promise.all([api.listLoops(), api.listLoopRuns({ loop_key: loopKey, limit: 25 })])
      const L = ls.find((x) => x.loopKey === loopKey) || null
      setLoop(L)
      loopIdRef.current = L ? L.id : null
      setRuns(rs)
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setLoading(false)
    }
  }, [loopKey])

  useEffect(() => {
    load()
  }, [load])

  const activeRun = useMemo(() => runs.find((r) => isActiveRun(r)) || null, [runs])
  const displayRun = activeRun || runs[0] || null

  // Reset gate decisions whenever a different run/approval set arrives.
  useEffect(() => {
    if (activeRun?.status === 'waiting_approval') {
      const init: Record<string, string> = {}
      for (const a of activeRun.approvals || []) init[a.id] = a.decision !== 'pending' ? a.decision : ''
      setDecisions(init)
    }
  }, [activeRun?.id, activeRun?.status, (activeRun?.approvals || []).length])

  // WATCH: while a run is executing, advance one step every few seconds, this
  // is what makes the graph "walk". The cron does the same for unattended runs.
  useEffect(() => {
    if (!activeRun || activeRun.status !== 'running' || !canRun) return
    const t = window.setInterval(async () => {
      if (advancing.current) return
      advancing.current = true
      try {
        const r = await api.advanceLoopRun(activeRun.id)
        setRuns((rs) => {
          const rest = rs.filter((x) => x.id !== r.id)
          return [r, ...rest]
        })
      } catch {
        /* transient, next tick retries */
      } finally {
        advancing.current = false
      }
    }, 3500)
    return () => window.clearInterval(t)
  }, [activeRun?.id, activeRun?.status, canRun])

  // Gentle refresh while parked/idle so external changes (cron, other tab) show.
  useEffect(() => {
    if (activeRun?.status === 'running') return
    const t = window.setInterval(load, 12_000)
    return () => window.clearInterval(t)
  }, [load, activeRun?.status])

  const stepStates = useMemo(() => {
    if (!displayRun) return null
    const m: Record<string, string> = {}
    for (const s of displayRun.stepStates || []) m[s.id] = s.status
    return m
  }, [displayRun])

  const onLayoutChange = (next) => {
    setLoop((l) => (l ? { ...l, layout: next } : l))
    if (layoutTimer.current) window.clearTimeout(layoutTimer.current)
    layoutTimer.current = window.setTimeout(() => {
      const id = loopIdRef.current
      if (id) api.saveLoopLayout(id, next).catch((e: any) => toast.error(e?.message))
    }, 700)
  }

  const start = async () => {
    if (!loop) return
    try {
      const r = await api.startLoop(loop.loopKey)
      setRuns((rs) => [r, ...rs.filter((x) => x.id !== r.id)])
      toast.success('Loop started')
    } catch (e: any) {
      toast.error(e?.message || 'Start failed')
    }
  }

  const cancel = async () => {
    if (!activeRun) return
    try {
      const r = await api.cancelLoopRun(activeRun.id)
      setRuns((rs) => [r, ...rs.filter((x) => x.id !== r.id)])
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const submitDecisions = async () => {
    if (!activeRun) return
    const list = Object.entries(decisions)
      .filter(([, d]) => d === 'approved' || d === 'rejected')
      .map(([id, decision]) => ({ id, decision }))
    try {
      const r = await api.approveLoopRun(activeRun.id, list)
      setRuns((rs) => [r, ...rs.filter((x) => x.id !== r.id)])
      toast.success('Decisions applied, loop resumed')
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  if (loading && !loop) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)' }}>Loading loop…</div>
      </Card>
    )
  }
  if (!loop) {
    return (
      <EmptyState
        icon={<FiRepeat size={32} />}
        title="Loop not found"
        message="It may have been removed from the repo."
        action={<Button onClick={onBack}>Back to loops</Button>}
      />
    )
  }

  const selectedStepState = selectedStepId && displayRun ? (displayRun.stepStates || []).find((s) => s.id === selectedStepId) : null
  const pendingCount = Object.values(decisions).filter((d) => d !== 'approved' && d !== 'rejected').length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title={`${String(loop.number).padStart(2, '0')} · ${loop.name}`}
        subtitle={`${loop.agent} · ${cadenceLabel(loop)}${loop.nextDueAt ? ` · next due ${relTime(loop.nextDueAt) === 'never' ? loop.nextDueAt.slice(0, 16) : loop.nextDueAt.slice(0, 16)}` : ''}${
          loop.activation !== 'active' ? ` · ${loop.activation}${loop.activationCondition ? `: ${loop.activationCondition}` : ''}` : ''
        } · source ${loop.sourceFile}`}
        actions={
          <>
            <Button size="sm" variant="ghost" icon={<FiArrowLeft size={13} />} onClick={onBack}>
              All loops
            </Button>
            <Button size="sm" variant="ghost" icon={<FiFileText size={13} />} onClick={() => setShowSource(true)}>
              Source md
            </Button>
            {admin && (
              <Button size="sm" variant="secondary" icon={<FiEdit2 size={13} />} onClick={() => setEditing(true)}>
                Edit loop
              </Button>
            )}
            {activeRun ? (
              canRun && (
                <Button size="sm" variant="ghost" icon={<FiSquare size={12} />} onClick={cancel}>
                  Cancel run
                </Button>
              )
            ) : (
              canRun &&
              loop.activation === 'active' && (
                <Button size="sm" icon={<FiPlay size={13} />} onClick={start}>
                  Start loop
                </Button>
              )
            )}
          </>
        }
      />

      {/* Live banner */}
      {displayRun && (
        <Card padding="sm">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 'var(--font-size-sm)' }}>
            <StatusChip status={displayRun.status} />
            <span style={{ color: 'var(--text-secondary)' }}>
              {displayRun.status === 'running' && `Executing "${(displayRun.stepStates[displayRun.stepIndex] || {}).title || displayRun.currentStep}"…`}
              {displayRun.status === 'waiting_approval' && 'Parked at the founder gate, decide the items below to resume.'}
              {displayRun.status === 'success' && `Finished ${relTime(displayRun.finishedAt)} · ${displayRun.stepStates.filter((s) => s.status === 'done').length}/${displayRun.stepStates.length} steps`}
              {displayRun.status === 'error' && `Failed: ${displayRun.error?.slice(0, 160)}`}
              {displayRun.status === 'cancelled' && `Cancelled ${relTime(displayRun.finishedAt)}`}
            </span>
            <span style={{ marginLeft: 'auto', fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
              {displayRun.scope !== 'full' ? `scope ${displayRun.scope} · ` : ''}started {relTime(displayRun.startedAt)} by {displayRun.triggeredBy}
            </span>
            {displayRun.resultMd && (
              <Button size="sm" variant="ghost" onClick={() => setViewRun(displayRun)}>
                Report
              </Button>
            )}
          </div>
        </Card>
      )}

      <WorkflowLoop
        loop={loop}
        stepStates={stepStates}
        selectedStepId={selectedStepId}
        onSelectStep={setSelectedStepId}
        canEdit
        onLayoutChange={onLayoutChange}
        height={470}
      />

      {/* Founder gate */}
      {activeRun?.status === 'waiting_approval' && (
        <Card padding="md">
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: '#F59E0B', fontWeight: 700, marginBottom: 8 }}>
            Founder gate, {(activeRun.approvals || []).length} item(s)
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            {(activeRun.approvals || []).map((a) => (
              <div key={a.id} style={{ border: '1px solid var(--border-secondary)', padding: 'var(--space-3)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ fontWeight: 600, flex: 1 }}>{a.title}</div>
                  {(a.track || a.file) && (
                    <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      {a.track ? `${a.track} · ${a.record_id}` : a.file}
                    </span>
                  )}
                  <Button
                    size="sm"
                    variant={decisions[a.id] === 'approved' ? 'primary' : 'ghost'}
                    icon={<FiCheck size={12} />}
                    onClick={() => setDecisions((d) => ({ ...d, [a.id]: 'approved' }))}
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant={decisions[a.id] === 'rejected' ? 'secondary' : 'ghost'}
                    icon={<FiX size={12} />}
                    onClick={() => setDecisions((d) => ({ ...d, [a.id]: 'rejected' }))}
                  >
                    Reject
                  </Button>
                </div>
                {a.body && (
                  <div style={{ marginTop: 8, fontSize: 'var(--font-size-sm)' }}>
                    <Markdown source={a.body} />
                  </div>
                )}
                {a.updates && (
                  <div style={{ marginTop: 6, fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                    → {Object.entries(a.updates).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'var(--space-3)', gap: 8, alignItems: 'center' }}>
            {pendingCount > 0 && <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{pendingCount} undecided</span>}
            <Button disabled={pendingCount > 0 || !canRun} onClick={submitDecisions}>
              Apply decisions + resume
            </Button>
          </div>
        </Card>
      )}

      {/* Selected step output */}
      {selectedStepState && (selectedStepState.output_md || selectedStepState.summary) && (
        <Card padding="md">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
              Step output · {selectedStepState.title}
            </div>
            <span style={{ fontSize: 'var(--font-size-xs)', color: RUN_STATE_COLOR[selectedStepState.status] || 'var(--text-muted)' }}>
              {selectedStepState.status}
              {selectedStepState.summary ? `, ${selectedStepState.summary}` : ''}
            </span>
          </div>
          {selectedStepState.output_md ? (
            <Markdown source={selectedStepState.output_md} />
          ) : (
            <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>No output yet.</div>
          )}
        </Card>
      )}

      {/* Run history */}
      <Card padding="md">
        <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700, marginBottom: 8 }}>
          Run history
        </div>
        {runs.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>This loop has not run from the app yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {runs.map((r) => (
              <div
                key={r.id}
                onClick={() => setViewRun(r)}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '110px 1fr 130px 110px',
                  gap: 'var(--space-2)',
                  alignItems: 'center',
                  padding: '6px 4px',
                  borderTop: '1px dashed var(--border-secondary)',
                  fontSize: 'var(--font-size-sm)',
                  cursor: 'pointer',
                }}
              >
                <StatusChip status={r.status} />
                <span style={{ color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {(r.stepStates || []).filter((s) => s.status === 'done').length}/{(r.stepStates || []).length} steps
                  {r.approvals?.length ? ` · ${r.approvals.filter((a) => a.decision === 'approved').length}/${r.approvals.length} approved` : ''}
                  {r.scope !== 'full' ? ` · ${r.scope}` : ''}
                </span>
                <span style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)' }}>{relTime(r.startedAt)}</span>
                <span style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)', textAlign: 'right' }}>{r.triggeredBy}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Run viewer */}
      <SlidePanel
        open={!!viewRun}
        onClose={() => setViewRun(null)}
        title={viewRun ? `${viewRun.loopName} · ${viewRun.status.replace('_', ' ')}` : ''}
        subtitle={viewRun ? `started ${relTime(viewRun.startedAt)} by ${viewRun.triggeredBy}` : ''}
      >
        {viewRun && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            {viewRun.error && <div style={{ color: '#EF4444', fontSize: 'var(--font-size-sm)' }}>{viewRun.error}</div>}
            {viewRun.resultMd ? (
              <Markdown source={viewRun.resultMd} />
            ) : (
              (viewRun.stepStates || []).map((s) => (
                <div key={s.id}>
                  <div style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)', color: RUN_STATE_COLOR[s.status] || 'var(--text-primary)' }}>
                    {s.title}, {s.status}
                  </div>
                  {s.output_md && (
                    <div style={{ marginTop: 4 }}>
                      <Markdown source={s.output_md} />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </SlidePanel>

      {/* Source md viewer */}
      <SlidePanel open={showSource} onClose={() => setShowSource(false)} title={loop.sourceFile} subtitle="The loop's md body (frontmatter is shown structured on the cards).">
        <Markdown source={loop.bodyMd || '_empty_'} />
      </SlidePanel>

      <LoopSpecPanel
        open={editing}
        mode="edit"
        loop={loop}
        onClose={() => setEditing(false)}
        onSaved={async () => {
          setEditing(false)
          await load()
          toast.success('Loop updated (md written back)')
        }}
      />
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Create / edit, the typed spec form (writes back to the md frontmatter)
// ────────────────────────────────────────────────────────────────────────────

function cadenceToRows(cadence) {
  return (cadence || []).map((c) => ({
    mode: c.daily ? 'daily' : c.monthly_day ? 'monthly' : 'weekly',
    weekday: c.weekday || 'monday',
    monthlyDay: c.monthly_day || 1,
    time: c.time || '09:00',
    scope: c.scope || 'full',
  }))
}

function rowsToCadence(rows) {
  return rows.map((r) => {
    const base = { time: r.time || '09:00', scope: r.scope || 'full' }
    if (r.mode === 'daily') return { daily: true, ...base }
    if (r.mode === 'monthly') return { monthly_day: Number(r.monthlyDay) || 1, ...base }
    return { weekday: r.weekday || 'monday', ...base }
  })
}

const DEFAULT_STEPS = [
  { id: 'read', title: 'Read state', kind: 'read', owner: 'agent' },
  { id: 'analyze', title: 'Analyze findings', kind: 'analyze', owner: 'agent' },
  { id: 'draft', title: 'Draft proposals', kind: 'draft', owner: 'agent' },
  { id: 'approve', title: 'Founder: approve', kind: 'gate', owner: 'founder' },
  { id: 'write', title: 'Apply approved changes', kind: 'write', owner: 'agent' },
  { id: 'report', title: 'Report', kind: 'report', owner: 'agent' },
]

function LoopSpecPanel({ open, mode, loop, onClose, onSaved }: { open: boolean; mode: 'create' | 'edit'; loop?: Loop; onClose: () => void; onSaved: (key?: string) => void }) {
  const editing = mode === 'edit'
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [agent, setAgent] = useState('agent')
  const [activation, setActivation] = useState('active')
  const [condition, setCondition] = useState('')
  const [stateRefs, setStateRefs] = useState('')
  const [cadRows, setCadRows] = useState([])
  const [steps, setSteps] = useState(DEFAULT_STEPS)
  const [instruction, setInstruction] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    if (editing && loop) {
      setName(loop.name)
      setAgent(loop.agent || 'agent')
      setActivation(loop.activation || 'active')
      setCondition(loop.activationCondition || '')
      setStateRefs((loop.stateRefs || []).join('\n'))
      setCadRows(cadenceToRows(loop.cadence))
      setSteps((loop.steps || []).map((s) => ({ ...s })))
    } else {
      setName('')
      setGoal('')
      setAgent('agent')
      setActivation('active')
      setCondition('')
      setStateRefs('')
      setCadRows([{ mode: 'weekly', weekday: 'monday', monthlyDay: 1, time: '09:00', scope: 'full' }])
      setSteps(DEFAULT_STEPS.map((s) => ({ ...s })))
      setInstruction('')
    }
  }, [open, editing, loop])

  const submit = async () => {
    if (!name.trim()) return toast.error('Name is required')
    if (!steps.length) return toast.error('At least one step is required')
    const spec: any = {
      name: name.trim(),
      agent,
      activation,
      activation_condition: condition.trim(),
      cadence: rowsToCadence(cadRows),
      state: stateRefs.split('\n').map((x) => x.trim()).filter(Boolean),
      steps: steps.map((s) => ({ id: s.id, title: s.title, kind: s.kind, owner: s.owner })),
    }
    setSaving(true)
    try {
      if (editing && loop) {
        await api.updateLoopSpec(loop.loopKey, spec)
        onSaved()
      } else {
        spec.goal = goal.trim()
        spec.instruction = instruction.trim()
        const created = await api.createLoop(spec)
        toast.success(`Created ${created?.loopKey || 'loop'}`)
        onSaved(created?.loopKey)
      }
    } catch (e: any) {
      toast.error(e?.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      title={editing ? `Edit · ${loop?.name || ''}` : 'New loop'}
      subtitle={
        editing
          ? 'Rewrites the md file frontmatter only, the prose body (instruction, run log) is preserved.'
          : 'Creates operations/operating-loops/loop-NN-<slug>.md in the company_os repo (uncommitted, as usual).'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {editing ? 'Save to md' : 'Create loop'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
        <FormSection title="Basics">
          <Input label="Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Content Pipeline" autoFocus />
          {!editing && <Textarea label="Goal" rows={2} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="What outcome does one iteration produce?" />}
          <FormRow>
            <Select label="Agent" value={agent} options={AGENTS.map((a) => ({ value: a, label: a }))} onChange={(e) => setAgent(e.target.value)} />
            <Select
              label="Activation"
              value={activation}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'conditional', label: 'Conditional' },
                { value: 'paused', label: 'Paused' },
              ]}
              onChange={(e) => setActivation(e.target.value)}
            />
          </FormRow>
          {activation === 'conditional' && (
            <Input label="Activation condition" value={condition} onChange={(e) => setCondition(e.target.value)} placeholder="e.g. 20 paid users" />
          )}
        </FormSection>

        <FormSection title="Cadence" hint="When the scheduler auto-starts a run. Empty = manual only.">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {cadRows.map((r, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '90px 110px 76px 1fr auto', gap: 6, alignItems: 'center' }}>
                <Select
                  value={r.mode}
                  options={[
                    { value: 'weekly', label: 'Weekly' },
                    { value: 'daily', label: 'Daily' },
                    { value: 'monthly', label: 'Monthly' },
                  ]}
                  onChange={(e) => setCadRows((rows) => rows.map((x, j) => (j === i ? { ...x, mode: e.target.value } : x)))}
                />
                {r.mode === 'weekly' ? (
                  <Select
                    value={r.weekday}
                    options={WEEKDAYS.map((w) => ({ value: w, label: wd3(w) }))}
                    onChange={(e) => setCadRows((rows) => rows.map((x, j) => (j === i ? { ...x, weekday: e.target.value } : x)))}
                  />
                ) : r.mode === 'monthly' ? (
                  <Input type="number" value={String(r.monthlyDay)} onChange={(e) => setCadRows((rows) => rows.map((x, j) => (j === i ? { ...x, monthlyDay: e.target.value } : x)))} />
                ) : (
                  <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', textAlign: 'center' }}>every day</span>
                )}
                <Input type="time" value={r.time} onChange={(e) => setCadRows((rows) => rows.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))} />
                <Input value={r.scope} onChange={(e) => setCadRows((rows) => rows.map((x, j) => (j === i ? { ...x, scope: e.target.value } : x)))} placeholder="scope (full)" />
                <Button size="sm" variant="ghost" icon={<FiTrash2 size={12} />} onClick={() => setCadRows((rows) => rows.filter((_, j) => j !== i))} />
              </div>
            ))}
            <Button
              size="sm"
              variant="ghost"
              icon={<FiPlus size={12} />}
              onClick={() => setCadRows((rows) => [...rows, { mode: 'weekly', weekday: 'monday', monthlyDay: 1, time: '09:00', scope: 'full' }])}
            >
              Add cadence
            </Button>
          </div>
        </FormSection>

        <FormSection title="State files" hint="Repo-relative paths the loop reads/writes (one per line). external: prefix for files outside company_os.">
          <Textarea rows={4} value={stateRefs} onChange={(e) => setStateRefs(e.target.value)} placeholder={'growth/SIGNALS.md\ngrowth/crm/content-creators-affiliate-partners-crm.xlsx'} style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--font-size-xs)' }} />
        </FormSection>

        <FormSection title="Steps" hint="Executed in order; gate steps park the run for founder approval.">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {steps.map((s, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 100px 100px auto auto', gap: 6, alignItems: 'center' }}>
                <Input value={s.title} onChange={(e) => setSteps((ss) => ss.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} placeholder="Step title" />
                <Select
                  value={s.kind}
                  options={KINDS.map((k) => ({ value: k, label: k }))}
                  onChange={(e) =>
                    setSteps((ss) =>
                      ss.map((x, j) => (j === i ? { ...x, kind: e.target.value, owner: e.target.value === 'gate' ? 'founder' : x.owner } : x)),
                    )
                  }
                />
                <Select
                  value={s.owner}
                  options={[
                    { value: 'agent', label: 'agent' },
                    { value: 'founder', label: 'founder' },
                  ]}
                  onChange={(e) => setSteps((ss) => ss.map((x, j) => (j === i ? { ...x, owner: e.target.value } : x)))}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={i === 0}
                  onClick={() =>
                    setSteps((ss) => {
                      const next = [...ss]
                      ;[next[i - 1], next[i]] = [next[i], next[i - 1]]
                      return next
                    })
                  }
                >
                  ↑
                </Button>
                <Button size="sm" variant="ghost" icon={<FiTrash2 size={12} />} onClick={() => setSteps((ss) => ss.filter((_, j) => j !== i))} />
              </div>
            ))}
            <Button
              size="sm"
              variant="ghost"
              icon={<FiPlus size={12} />}
              onClick={() => setSteps((ss) => [...ss, { id: `step-${ss.length + 1}`, title: 'New step', kind: 'read', owner: 'agent' }])}
            >
              Add step
            </Button>
          </div>
        </FormSection>

        {!editing && (
          <FormSection title="Instruction" hint="The prompt the agent runs each iteration (stored in the md body).">
            <Textarea
              rows={8}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Run one iteration of this loop. Read the state files first…"
              style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--font-size-xs)' }}
            />
          </FormSection>
        )}
        {editing && (
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
            The instruction prompt and the rest of the document live in the md body, open "Source md" to read it; edit the file directly for prose changes (the watcher re-imports within ~2 minutes).
          </div>
        )}
      </div>
    </SlidePanel>
  )
}

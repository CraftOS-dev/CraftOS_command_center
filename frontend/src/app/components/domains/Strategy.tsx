// @ts-nocheck
import { confirm } from '../common/confirm'
import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import {
  FiColumns,
  FiCornerDownRight,
  FiEdit2,
  FiPlus,
  FiTarget,
  FiTrash2,
  FiGithub,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, EmptyState, Input, Select, Textarea } from '../ui'
import { DomainTabs } from '../common/DomainTabs'
import { PageHeader } from '../common/PageHeader'
import { OwnerSelect } from '../common/OwnerSelect'
import { SlidePanel } from '../common/SlidePanel'
import { StatusBadge } from '../common/StatusBadge'
import { FilterPills } from '../common/FilterPills'
import { FormRow, FormSection } from '../common/FormLayout'
import { NodeGraph } from '../viz/NodeGraph'
import { InlineComposer } from '../viz/InlineComposer'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import type { KeyResult, Objective, RoadmapItem, RoadmapStatus } from '../../types'
import { canEdit } from '../../access'

export function Strategy() {
  return (
    <DomainTabs
      title="Strategy"
      tabs={[
        { key: 'okrs', label: 'OKRs', render: () => <OKRs /> },
        { key: 'roadmap', label: 'Roadmap', render: () => <RoadmapTab /> },
        { key: 'gtm', label: 'Go-to-market', render: () => <GtmRoadmapTab /> },
      ]}
    />
  )
}

// ────────────────────────────────────────────────────────────────────────────
// OKRs — quarter strip + stacked bars + KR sliders
// ────────────────────────────────────────────────────────────────────────────

function OKRs() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [objs, setObjs] = useState<Objective[]>([])
  const [loading, setLoading] = useState(true)
  const [editingKR, setEditingKR] = useState<KeyResult | null>(null)
  const [addingKRfor, setAddingKRfor] = useState<Objective | null>(null)
  const [krForm, setKrForm] = useState<{ title: string; metric: string; startValue: number; targetValue: number; currentValue: number }>({
    title: '',
    metric: '',
    startValue: 0,
    targetValue: 100,
    currentValue: 0,
  })

  const load = async () => {
    setLoading(true)
    try {
      setObjs(await api.listObjectives())
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const createObjective = async (title: string) => {
    if (!title.trim()) return
    try {
      await api.createObjective({ title: title.trim(), period: currentQuarter(), status: 'active' })
      await load()
      toast.success('Objective added')
    } catch (e: any) {
      toast.error(e?.message)
    }
  }
  const updateKR = async () => {
    if (!editingKR) return
    try {
      await api.updateKeyResult(editingKR.id, {
        title: krForm.title,
        metric: krForm.metric,
        currentValue: krForm.currentValue,
      } as any)
      setEditingKR(null)
      await load()
      toast.success('Saved')
    } catch (e: any) {
      toast.error(e?.message)
    }
  }
  const createKR = async () => {
    if (!addingKRfor) return
    if (!krForm.title.trim()) return
    try {
      await api.createKeyResult({
        title: krForm.title.trim(),
        metric: krForm.metric,
        start_value: krForm.startValue,
        target_value: krForm.targetValue,
        current_value: krForm.currentValue,
        objective_id: addingKRfor.id,
      } as any)
      setAddingKRfor(null)
      setKrForm({ title: '', metric: '', startValue: 0, targetValue: 100, currentValue: 0 })
      await load()
      toast.success('Key result added')
    } catch (e: any) {
      toast.error(e?.message)
    }
  }
  const deleteObjective = async (o: Objective) => {
    if (!await confirm(`Delete "${o.title}" and all its KRs?`)) return
    try {
      await api.deleteObjective(o.id)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }
  const deleteKR = async (kr: KeyResult) => {
    try {
      await api.deleteKeyResult(kr.id)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const quarter = currentQuarter()
  const weeksThroughQuarter = weeksThroughQuarterFn()
  const avgProgress = objs.length === 0 ? 0 : Math.round(objs.reduce((s, o) => s + o.progress, 0) / objs.length)
  const onPace = avgProgress >= weeksThroughQuarter * 100

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="OKRs"
        subtitle={canWrite ? `Objectives for ${quarter}. Drag the slider on a KR to update progress; the parent bar updates immediately.` : `Objectives for ${quarter}.`}
      />

      {/* Quarter pace strip */}
      <Card padding="md">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
            Quarter pace
          </div>
          <div style={{ fontSize: 'var(--font-size-xs)', color: onPace ? 'var(--color-success)' : 'var(--color-warning)' }}>
            {onPace ? 'On pace' : 'Behind'} — {Math.round(weeksThroughQuarter * 100)}% of quarter elapsed, {avgProgress}% OKR completion
          </div>
        </div>
        <div
          style={{
            position: 'relative',
            height: 10,
            background: 'var(--bg-tertiary)',
            borderRadius: 0,
            marginTop: 6,
            overflow: 'hidden',
          }}
        >
          <div style={{ width: `${weeksThroughQuarter * 100}%`, height: '100%', background: 'var(--text-muted)', opacity: 0.5 }} title="elapsed" />
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: `${avgProgress}%`,
              height: '100%',
              background: 'var(--color-primary)',
            }}
            title={`${avgProgress}% completion`}
          />
        </div>
      </Card>

      {canWrite && (
        <InlineComposer placeholder="What outcome do you want this quarter?" cta="Add objective" onSubmit={createObjective} collapsible />
      )}

      {loading && objs.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading objectives…</div>
        </Card>
      ) : objs.length === 0 ? (
        <EmptyState icon={<FiTarget size={32} />} title="No objectives yet" message="Add the first outcome you want to ship this quarter." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          {objs.map((o) => (
            <ObjectiveCard
              key={o.id}
              obj={o}
              canWrite={canWrite}
              onAddKR={() => {
                setKrForm({ title: '', metric: '', startValue: 0, targetValue: 100, currentValue: 0 })
                setAddingKRfor(o)
              }}
              onEditKR={(kr) => {
                setKrForm({
                  title: kr.title,
                  metric: kr.metric,
                  startValue: kr.startValue,
                  targetValue: kr.targetValue,
                  currentValue: kr.currentValue,
                })
                setEditingKR(kr)
              }}
              onDelete={() => deleteObjective(o)}
              onDeleteKR={deleteKR}
              onSliderChange={async (kr, v) => {
                try {
                  await api.updateKeyResult(kr.id, { currentValue: v } as any)
                  await load()
                } catch (e: any) {
                  toast.error(e?.message)
                }
              }}
            />
          ))}
        </div>
      )}

      <SlidePanel
        open={!!addingKRfor}
        onClose={() => setAddingKRfor(null)}
        title={addingKRfor ? `Key result for "${addingKRfor.title}"` : ''}
        subtitle="Progress is computed from start → current → target."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddingKRfor(null)}>
              Cancel
            </Button>
            <Button onClick={createKR}>Add key result</Button>
          </>
        }
      >
        <KRForm form={krForm} setForm={setKrForm} />
      </SlidePanel>

      <SlidePanel
        open={!!editingKR}
        onClose={() => setEditingKR(null)}
        title={editingKR ? `Edit "${editingKR.title}"` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditingKR(null)}>
              Cancel
            </Button>
            <Button onClick={updateKR}>Save</Button>
          </>
        }
      >
        <KRForm form={krForm} setForm={setKrForm} editing />
      </SlidePanel>
    </div>
  )
}

function KRForm({ form, setForm, editing }: { form: any; setForm: any; editing?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <Input
        label="Title"
        required
        value={form.title}
        onChange={(e) => setForm({ ...form, title: e.target.value })}
        placeholder="e.g. MRR > $10k"
        hint="A measurable outcome, not a task"
        autoFocus
      />
      <Input
        label="Metric"
        value={form.metric}
        onChange={(e) => setForm({ ...form, metric: e.target.value })}
        placeholder="e.g. USD, %, count"
        hint="Unit shown next to the progress bar — optional"
      />
      <div>
        <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: editing ? '1fr 1fr 1fr' : '1fr 1fr' }}>
          <Input label="Start" type="number" value={String(form.startValue)} onChange={(e) => setForm({ ...form, startValue: Number(e.target.value) })} />
          {editing && (
            <Input label="Current" type="number" value={String(form.currentValue)} onChange={(e) => setForm({ ...form, currentValue: Number(e.target.value) })} />
          )}
          <Input label="Target" type="number" value={String(form.targetValue)} onChange={(e) => setForm({ ...form, targetValue: Number(e.target.value) })} />
        </div>
        <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 6 }}>
          Progress = (current - start) / (target - start)
        </div>
      </div>
    </div>
  )
}

function ObjectiveCard({
  obj,
  canWrite,
  onAddKR,
  onEditKR,
  onDelete,
  onDeleteKR,
  onSliderChange,
}: {
  obj: Objective
  canWrite: boolean
  onAddKR: () => void
  onEditKR: (kr: KeyResult) => void
  onDelete: () => void
  onDeleteKR: (kr: KeyResult) => void
  onSliderChange: (kr: KeyResult, v: number) => void
}) {
  return (
    <Card padding="md">
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
        <FiTarget size={16} style={{ color: 'var(--color-primary)' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 'var(--font-size-base)' }}>{obj.title}</div>
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
            {obj.period} · owner {obj.owner || '—'} · {obj.progress}% overall
          </div>
        </div>
        <StatusBadge status={obj.status} />
        {canWrite && (
          <>
            <Button size="sm" variant="ghost" icon={<FiPlus size={13} />} onClick={onAddKR}>
              KR
            </Button>
            <Button size="sm" variant="ghost" icon={<FiTrash2 size={13} />} onClick={onDelete} />
          </>
        )}
      </div>
      <div style={{ marginTop: 'var(--space-2)', marginBottom: 'var(--space-2)' }}>
        {obj.keyResults.length === 0 ? (
          <div style={{ height: 8, background: 'var(--bg-tertiary)', borderRadius: 0 }} />
        ) : (
          <div style={{ display: 'flex', height: 12, background: 'var(--bg-tertiary)', borderRadius: 0, overflow: 'hidden', gap: 2 }}>
            {obj.keyResults.map((kr) => (
              <div
                key={kr.id}
                title={`${kr.title}: ${kr.progress}%`}
                style={{
                  flex: 1,
                  background: `linear-gradient(90deg, var(--color-primary) 0 ${kr.progress}%, var(--bg-tertiary) ${kr.progress}% 100%)`,
                }}
              />
            ))}
          </div>
        )}
      </div>
      {obj.keyResults.length === 0 ? (
        <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
          No key results yet — add at least one measurable outcome.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {obj.keyResults.map((kr) => (
            <KRRow
              key={kr.id}
              kr={kr}
              canWrite={canWrite}
              onEdit={() => onEditKR(kr)}
              onDelete={() => onDeleteKR(kr)}
              onSlider={(v) => onSliderChange(kr, v)}
            />
          ))}
        </div>
      )}
    </Card>
  )
}

function KRRow({
  kr,
  canWrite,
  onEdit,
  onDelete,
  onSlider,
}: {
  kr: KeyResult
  canWrite: boolean
  onEdit: () => void
  onDelete: () => void
  onSlider: (v: number) => void
}) {
  const [val, setVal] = useState<number>(kr.currentValue)
  useEffect(() => setVal(kr.currentValue), [kr.currentValue])
  const span = kr.targetValue - kr.startValue || 1
  const sliderMin = Math.min(kr.startValue, kr.targetValue)
  const sliderMax = Math.max(kr.startValue, kr.targetValue)
  const step = Math.max(0.1, Math.abs(span) / 100)
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '16px minmax(0, 1.4fr) minmax(120px, 1fr) 100px auto',
        gap: 'var(--space-2)',
        alignItems: 'center',
        padding: '4px var(--space-1)',
        borderTop: '1px dashed var(--border-secondary)',
        fontSize: 'var(--font-size-sm)',
      }}
    >
      <FiCornerDownRight size={12} style={{ color: 'var(--text-muted)' }} />
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{kr.title}</span>
      {canWrite ? (
        <input
          type="range"
          min={sliderMin}
          max={sliderMax}
          step={step}
          value={val}
          onChange={(e) => setVal(Number(e.target.value))}
          onMouseUp={() => onSlider(val)}
          onTouchEnd={() => onSlider(val)}
          style={{ flex: 1, accentColor: 'var(--color-primary)' }}
        />
      ) : (
        <div style={{ height: 4, background: 'var(--bg-tertiary)', borderRadius: 0 }}>
          <div style={{ width: `${kr.progress}%`, height: '100%', background: 'var(--color-primary)' }} />
        </div>
      )}
      <span style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)', textAlign: 'right' }}>
        {val.toLocaleString()} / {kr.targetValue.toLocaleString()} {kr.metric}
      </span>
      {canWrite ? (
        <span style={{ display: 'flex', gap: 4 }}>
          <Button size="sm" variant="ghost" icon={<FiEdit2 size={12} />} onClick={onEdit} />
          <Button size="sm" variant="ghost" icon={<FiTrash2 size={12} />} onClick={onDelete} />
        </span>
      ) : (
        <span />
      )}
    </div>
  )
}

export function currentQuarter() {
  const d = new Date()
  const q = Math.floor(d.getMonth() / 3) + 1
  return `${d.getFullYear()}-Q${q}`
}
function weeksThroughQuarterFn() {
  const d = new Date()
  const qStartMonth = Math.floor(d.getMonth() / 3) * 3
  const qStart = new Date(d.getFullYear(), qStartMonth, 1)
  const qEnd = new Date(d.getFullYear(), qStartMonth + 3, 1)
  return Math.max(0, Math.min(1, (d.getTime() - qStart.getTime()) / (qEnd.getTime() - qStart.getTime())))
}

// ────────────────────────────────────────────────────────────────────────────
// Roadmap canvases — the company roadmap and the GTM rollout share one
// NodeGraph canvas (RoadmapCanvas); rows are roadmap_items scoped by
// product_id ('' = company, 'gtm' = go-to-market, PB id = a product's).
// ────────────────────────────────────────────────────────────────────────────

export const STATUS_COLOR: Record<RoadmapStatus, string> = {
  planned: '#737373',
  in_progress: '#3B82F6',
  done: '#22C55E',
  cut: '#EF4444',
}

function RoadmapTab() {
  return (
    <RoadmapCanvas
      title="Roadmap"
      subtitle="Drag cards to arrange; drag the orange port onto another card to link a prerequisite. Double-click a title to rename, use the pencil for details. Double-click empty canvas to add."
      entityLabel="milestone"
      newItemTitle="New milestone"
      autoLayout
    />
  )
}

// GTM work-week dividers: the same draggable columns as the product roadmaps,
// persisted in app_settings since the GTM roadmap has no product row to carry
// them. Defaults express the diagram's three phases as ISO work weeks
// (Apr 2026 = WW 14, Sep = WW 36, Dec = WW 49), matching the seeded columns.
const GTM_DIVIDERS_KEY = 'gtm_roadmap_dividers'
const GTM_DEFAULT_DIVIDERS = [
  { id: 'gtm-ww-14', label: 'WW 14', x: 40 },
  { id: 'gtm-ww-36', label: 'WW 36', x: 360 },
  { id: 'gtm-ww-49', label: 'WW 49', x: 680 },
]

/** ISO 8601 week number (new "WW n" dividers continue from it). */
function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
}

function GtmRoadmapTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [dividers, setDividers] = useState(GTM_DEFAULT_DIVIDERS)

  // Stored layout wins over the defaults once the user has customized it.
  useEffect(() => {
    let alive = true
    api
      .listSettings()
      .then((rows) => {
        if (!alive) return
        const row = rows.find((r) => r.key === GTM_DIVIDERS_KEY)
        if (!row || !row.value) return
        try {
          const parsed = JSON.parse(row.value)
          if (Array.isArray(parsed)) setDividers(parsed)
        } catch {
          /* bad JSON: keep defaults */
        }
      })
      .catch(() => {
        /* settings are admin-only: non-admins keep the default columns */
      })
    return () => {
      alive = false
    }
  }, [])

  const saveDividers = (next: { id: string; label: string; x: number }[]) => {
    const sorted = [...next].sort((a, b) => a.x - b.x)
    setDividers(sorted)
    api
      .upsertSetting(GTM_DIVIDERS_KEY, JSON.stringify(sorted), 'Work-week divider layout on the Strategy > Go-to-market roadmap')
      .catch((e: any) => toast.error(e?.message))
  }

  const addDivider = () => {
    // Place after the rightmost divider; label continues the WW sequence.
    const rightmost = Math.max(120, ...dividers.map((d) => d.x + 480))
    const wwNumbers = dividers
      .map((d) => /ww\s*(\d+)/i.exec(d.label)?.[1])
      .filter(Boolean)
      .map(Number)
    const nextWw = wwNumbers.length > 0 ? Math.max(...wwNumbers) + 1 : isoWeek(new Date())
    saveDividers([...dividers, { id: `ww-${Date.now()}`, label: `WW ${nextWw}`, x: rightmost }])
  }

  return (
    <RoadmapCanvas
      scope="gtm"
      title="Go-to-market"
      subtitle="The GTM rollout from market-and-customers/gtm-roadmap (12 motions, baseline ~¥4.75M/year), split into work-week columns like the product roadmaps. Drag a WW label (or its dashed line) to move the boundary, double-click the label to rename, drag cards between columns as plans shift."
      entityLabel="GTM motion"
      newItemTitle="New GTM motion"
      dividers={dividers}
      onDividersChange={canWrite ? saveDividers : undefined}
      extraActions={
        canWrite ? (
          <Button icon={<FiColumns size={14} />} variant="secondary" onClick={addDivider}>
            Add work week
          </Button>
        ) : undefined
      }
    />
  )
}

function RoadmapCanvas({
  scope,
  title,
  subtitle,
  entityLabel,
  newItemTitle,
  autoLayout = false,
  dividers,
  onDividersChange,
  extraActions,
}: {
  scope?: string
  title: string
  subtitle: string
  entityLabel: string
  newItemTitle: string
  autoLayout?: boolean
  dividers?: { id: string; label: string; x: number }[]
  onDividersChange?: (next: { id: string; label: string; x: number }[]) => void
  extraActions?: ReactNode
}) {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [rows, setRows] = useState<RoadmapItem[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  // Selection only highlights; the details modal opens exclusively from the
  // pencil button on a card (editingId), so dragging can never pop it open.
  const [editingId, setEditingId] = useState<number | null>(null)
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const [editForm, setEditForm] = useState<Partial<RoadmapItem>>({})

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listRoadmap(scope as any))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  // Sync editForm when the edited node changes (or the underlying row updates).
  useEffect(() => {
    if (editingId == null) return
    const r = rows.find((x) => x.id === editingId)
    if (r) setEditForm(r)
  }, [editingId, rows])

  const visible = useMemo(
    () => (statusFilter === 'all' ? rows : rows.filter((r) => r.status === statusFilter)),
    [rows, statusFilter],
  )

  // Convert rows → graph nodes
  const graphNodes = useMemo(
    () =>
      visible.map((r) => ({
        id: r.id,
        x: r.posX || 0,
        y: r.posY || 0,
        parentIds: (r.prerequisiteIds || []).filter((pid) => visible.some((v) => v.id === pid)),
        raw: r,
      })),
    [visible],
  )

  // ─── Mutations ───────────────────────────────────────────────────────
  const onMoveNode = useCallback(
    async (id: number, x: number, y: number) => {
      try {
        await api.updateRoadmap(id, { posX: x, posY: y } as any)
        setRows((rs) => rs.map((r) => (r.id === id ? { ...r, posX: x, posY: y } : r)))
      } catch (e: any) {
        toast.error(e?.message)
      }
    },
    [],
  )
  const onConnect = useCallback(
    async (parentId: number, childId: number) => {
      // Detect cycle: walk parents of parent; if childId is reached, refuse.
      if (createsCycle(rows, parentId, childId)) {
        toast.error('That would create a cycle')
        return
      }
      const child = rows.find((r) => r.id === childId)
      if (!child) return
      const next = Array.from(new Set([...(child.prerequisiteIds || []), parentId]))
      try {
        await api.updateRoadmap(childId, { prerequisiteIds: next } as any)
        setRows((rs) => rs.map((r) => (r.id === childId ? { ...r, prerequisiteIds: next } : r)))
      } catch (e: any) {
        toast.error(e?.message)
      }
    },
    [rows],
  )
  const onDisconnect = useCallback(
    async (parentId: number, childId: number) => {
      const child = rows.find((r) => r.id === childId)
      if (!child) return
      const next = (child.prerequisiteIds || []).filter((p) => p !== parentId)
      try {
        await api.updateRoadmap(childId, { prerequisiteIds: next } as any)
        setRows((rs) => rs.map((r) => (r.id === childId ? { ...r, prerequisiteIds: next } : r)))
      } catch (e: any) {
        toast.error(e?.message)
      }
    },
    [rows],
  )
  const onAddAt = useCallback(
    async (x: number, y: number) => {
      try {
        const created = await api.createRoadmap({
          title: newItemTitle,
          status: 'planned',
          quarter: currentQuarter(),
          posX: x,
          posY: y,
          ...(scope ? { productId: scope } : {}),
        } as any)
        await load()
        // Drop straight into inline rename on the fresh card
        setSelectedIds([created.id])
        setRenamingId(created.id)
      } catch (e: any) {
        toast.error(e?.message)
      }
    },
    [scope, newItemTitle],
  )
  const changeStatus = useCallback(
    async (id: number, status: RoadmapStatus) => {
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)))
      try {
        await api.updateRoadmap(id, { status } as any)
      } catch (e: any) {
        toast.error(e?.message)
        await load()
      }
    },
    [],
  )
  const commitRename = useCallback(
    async (id: number, title: string) => {
      setRenamingId(null)
      const trimmed = title.trim()
      const row = rows.find((r) => r.id === id)
      if (!row || !trimmed || trimmed === row.title) return
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, title: trimmed } : r)))
      try {
        await api.updateRoadmap(id, { title: trimmed } as any)
      } catch (e: any) {
        toast.error(e?.message)
        await load()
      }
    },
    [rows],
  )
  const onAutoLayout = useCallback(async () => {
    if (!visible.length) return
    const idSet = new Set(visible.map((n) => n.id))
    // Compute depth as longest path from a root (no prereq inside the visible set).
    const depthCache: Record<number, number> = {}
    const visit = (id: number, stack: Set<number>): number => {
      if (depthCache[id] !== undefined) return depthCache[id]
      if (stack.has(id)) return 0
      stack.add(id)
      const node = visible.find((n) => n.id === id)
      if (!node) return 0
      const parents = (node.prerequisiteIds || []).filter((p) => idSet.has(p))
      const d = parents.length === 0 ? 0 : Math.max(...parents.map((p) => visit(p, stack))) + 1
      stack.delete(id)
      depthCache[id] = d
      return d
    }
    visible.forEach((n) => visit(n.id, new Set()))
    const cols: Record<number, RoadmapItem[]> = {}
    visible.forEach((n) => {
      const d = depthCache[n.id] ?? 0
      ;(cols[d] ||= []).push(n)
    })
    const COL_W = 280
    const ROW_H = 120
    const updates: { id: number; x: number; y: number }[] = []
    Object.keys(cols)
      .map(Number)
      .sort((a, b) => a - b)
      .forEach((d) => {
        cols[d].forEach((n, i) => {
          updates.push({ id: n.id, x: d * COL_W + 40, y: i * ROW_H + 40 })
        })
      })
    // Optimistic local
    setRows((rs) =>
      rs.map((r) => {
        const u = updates.find((x) => x.id === r.id)
        return u ? { ...r, posX: u.x, posY: u.y } : r
      }),
    )
    try {
      await Promise.all(updates.map((u) => api.updateRoadmap(u.id, { posX: u.x, posY: u.y } as any)))
      toast.success('Auto-laid-out')
    } catch (e: any) {
      toast.error(e?.message)
      await load()
    }
  }, [visible])
  const onDeleteSelected = useCallback(async () => {
    const targets = rows.filter((x) => selectedIds.includes(x.id))
    if (!targets.length) return
    if (!await confirm(targets.length === 1 ? `Delete ${entityLabel} "${targets[0].title}"?` : `Delete ${targets.length} ${entityLabel}s?`)) return
    try {
      for (const r of targets) await api.deleteRoadmap(r.id)
      setSelectedIds([])
      await load()
    } catch (e: any) {
      toast.error(e?.message)
      await load()
    }
  }, [selectedIds, rows])

  const editingItem = editingId != null ? rows.find((r) => r.id === editingId) || null : null

  // Shown in the page header and again in the canvas's full-screen bar.
  const headerActions = (
    <>
      {extraActions}
      <FilterPills
        options={[
          { value: 'all', label: 'All' },
          { value: 'planned', label: 'Planned' },
          { value: 'in_progress', label: 'In progress' },
          { value: 'done', label: 'Done' },
          { value: 'cut', label: 'Cut' },
        ]}
        value={statusFilter}
        onChange={setStatusFilter}
      />
    </>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader title={title} subtitle={subtitle} actions={headerActions} />
      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading roadmap…</div>
        </Card>
      ) : (
        <NodeGraph
          nodes={graphNodes}
          selectedIds={selectedIds}
          height={640}
          nodeWidth={220}
          nodeHeight={92}
          canEdit={canWrite}
          entityLabel={entityLabel}
          title={title}
          headerActions={headerActions}
          dividers={dividers}
          onDividersChange={onDividersChange}
          renderNode={({ node, width, height, selected, hover }) => {
            const r = (node as any).raw as RoadmapItem
            return (
              <MilestoneCard
                r={r}
                width={width}
                height={height}
                selected={selected}
                hover={hover}
                canEdit={canWrite}
                renaming={renamingId === r.id}
                onStartRename={() => canWrite && setRenamingId(r.id)}
                onCommitRename={(title) => commitRename(r.id, title)}
                onCancelRename={() => setRenamingId(null)}
                onEdit={() => setEditingId(r.id)}
                onChangeStatus={(s) => changeStatus(r.id, s)}
              />
            )
          }}
          edgeColor={(_, child) => {
            const r = (child as any).raw as RoadmapItem
            return STATUS_COLOR[r.status as RoadmapStatus] || '#737373'
          }}
          onMove={onMoveNode}
          onConnect={onConnect}
          onDisconnect={onDisconnect}
          onSelect={setSelectedIds}
          onAddAt={canWrite ? onAddAt : undefined}
          onAutoLayout={autoLayout && canWrite && visible.length > 0 ? onAutoLayout : undefined}
          onDeleteSelected={onDeleteSelected}
        />
      )}

      <SlidePanel
        open={!!editingItem}
        onClose={() => setEditingId(null)}
        title={editingItem ? `${entityLabel.charAt(0).toUpperCase() + entityLabel.slice(1)} · ${editingItem.title}` : ''}
        subtitle={editingItem ? `${editingItem.quarter || '—'} · status ${editingItem.status}` : ''}
        footer={
          canWrite && editingItem ? (
            <>
              <Button
                variant="ghost"
                onClick={async () => {
                  if (!editingItem) return
                  if (!await confirm(`Delete "${editingItem.title}"?`)) return
                  await api.deleteRoadmap(editingItem.id)
                  setEditingId(null)
                  setSelectedIds([])
                  await load()
                }}
              >
                Delete
              </Button>
              <Button
                onClick={async () => {
                  if (!editingItem) return
                  try {
                    await api.updateRoadmap(editingItem.id, editForm as any)
                    await load()
                    setEditingId(null)
                    toast.success('Saved')
                  } catch (e: any) {
                    toast.error(e?.message)
                  }
                }}
              >
                Save
              </Button>
            </>
          ) : null
        }
      >
        {editingItem && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
            <FormSection title="Basics">
              <Input
                label="Title"
                required
                value={editForm.title ?? ''}
                onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                placeholder="e.g. Onboarding revamp"
              />
              <Textarea
                label="Description"
                rows={4}
                value={editForm.description ?? ''}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                placeholder="What ships when this milestone is done?"
              />
            </FormSection>
            <FormSection title="Schedule">
              <FormRow>
                <Input
                  label="Quarter"
                  value={editForm.quarter ?? ''}
                  onChange={(e) => setEditForm({ ...editForm, quarter: e.target.value })}
                  placeholder="2026-Q3"
                  hint="Swimlane it appears in"
                />
                <Input
                  label="Target date"
                  type="date"
                  value={editForm.targetDate ?? ''}
                  onChange={(e) => setEditForm({ ...editForm, targetDate: e.target.value })}
                  hint="Optional hard deadline"
                />
              </FormRow>
              <Select
                label="Status"
                value={editForm.status ?? 'planned'}
                options={[
                  { value: 'planned', label: 'Planned' },
                  { value: 'in_progress', label: 'In progress' },
                  { value: 'done', label: 'Done' },
                  { value: 'cut', label: 'Cut' },
                ]}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value as RoadmapStatus })}
              />
            </FormSection>
            <FormSection title="Ownership">
              <OwnerSelect
                value={editForm.owner ?? ''}
                onChange={(owner) => setEditForm({ ...editForm, owner })}
                hint="Who drives this?"
              />
            </FormSection>
            <PrereqList
              all={rows}
              selectedId={editingItem.id}
              parents={editingItem.prerequisiteIds || []}
              onRemove={(pid) => onDisconnect(pid, editingItem.id)}
              onSelectNode={(id) => {
                setSelectedIds([id])
                setEditingId(id)
              }}
            />
            <div
              style={{
                fontSize: 11,
                color: 'var(--text-muted)',
                paddingTop: 'var(--space-2)',
                borderTop: '1px dashed var(--border-secondary)',
              }}
            >
              Position: ({Math.round(editingItem.posX)}, {Math.round(editingItem.posY)}) · id {editingItem.id}
            </div>
          </div>
        )}
      </SlidePanel>
    </div>
  )
}

export function MilestoneCard({
  r,
  width,
  height,
  selected,
  hover = false,
  canEdit = false,
  renaming = false,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onEdit,
  onChangeStatus,
}: {
  r: RoadmapItem
  width: number
  height: number
  selected: boolean
  hover?: boolean
  canEdit?: boolean
  renaming?: boolean
  onStartRename?: () => void
  onCommitRename?: (title: string) => void
  onCancelRename?: () => void
  onEdit?: () => void
  onChangeStatus?: (status: RoadmapStatus) => void
}) {
  const tint = STATUS_COLOR[r.status as RoadmapStatus] || '#737373'
  return (
    <div
      style={{
        width,
        height,
        position: 'relative',
        background: 'var(--bg-primary)',
        border: `1.5px solid ${selected ? 'var(--color-primary)' : 'var(--border-primary)'}`,
        borderRadius: 0,
        boxShadow: selected ? '0 4px 12px rgba(255, 79, 24, 0.25)' : '0 2px 6px rgba(0,0,0,0.2)',
        display: 'flex',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      <div style={{ width: 4, background: tint }} />
      {canEdit && (hover || selected) && !renaming && (
        <button
          title="Edit details"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onEdit?.()
          }}
          style={{
            position: 'absolute',
            top: 4,
            right: 4,
            width: 22,
            height: 22,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--bg-tertiary)',
            border: '1px solid var(--border-primary)',
            borderRadius: 0,
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            padding: 0,
          }}
        >
          <FiEdit2 size={11} />
        </button>
      )}
      <div style={{ flex: 1, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        {renaming ? (
          <input
            autoFocus
            defaultValue={r.title}
            onFocus={(e) => e.currentTarget.select()}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onCommitRename?.(e.currentTarget.value)
              if (e.key === 'Escape') onCancelRename?.()
            }}
            onBlur={(e) => onCommitRename?.(e.currentTarget.value)}
            style={{
              width: '100%',
              fontWeight: 600,
              fontSize: 13,
              fontFamily: 'var(--font-sans)',
              color: 'var(--text-primary)',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--color-primary)',
              borderRadius: 0,
              padding: '2px 6px',
              outline: 'none',
            }}
          />
        ) : (
          <div
            onDoubleClick={(e) => {
              if (!canEdit) return
              e.stopPropagation()
              onStartRename?.()
            }}
            title={canEdit ? 'Double-click to rename' : undefined}
            style={{
              fontWeight: 600,
              fontSize: 13,
              color: 'var(--text-primary)',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical' as any,
              overflow: 'hidden',
              lineHeight: 1.2,
              paddingRight: canEdit && (hover || selected) ? 22 : 0,
            }}
          >
            {r.title || 'Untitled'}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>
          {canEdit && onChangeStatus ? (
            <select
              value={r.status}
              title="Change status"
              onMouseDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onChangeStatus(e.target.value as RoadmapStatus)}
              style={{
                appearance: 'none',
                WebkitAppearance: 'none',
                background: tint,
                color: 'white',
                padding: '1px 6px',
                border: 'none',
                borderRadius: 0,
                fontSize: 10,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: 0.5,
                fontFamily: 'var(--font-sans)',
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              <option value="planned">Planned</option>
              <option value="in_progress">In progress</option>
              <option value="done">Done</option>
              <option value="cut">Cut</option>
            </select>
          ) : (
            <span
              style={{
                background: tint,
                color: 'white',
                padding: '1px 6px',
                borderRadius: 0,
                fontSize: 10,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              {r.status.replace('_', ' ')}
            </span>
          )}
          {r.githubRef && (
            <span
              title={r.githubRef.startsWith('pr:') ? `Tied to PR #${r.githubRef.slice(3)}` : `Tied to issue #${r.githubRef.split(':')[1] || ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--text-secondary)' }}
            >
              <FiGithub size={10} />#{r.githubRef.split(':')[1] || ''}
            </span>
          )}
          {r.targetDate && <span>{r.targetDate}</span>}
          {!r.targetDate && r.quarter && <span>{r.quarter}</span>}
          {r.owner && (
            <span style={{ marginLeft: 'auto', maxWidth: 70, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {r.owner}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export function PrereqList({
  all,
  selectedId,
  parents,
  onRemove,
  onSelectNode,
}: {
  all: RoadmapItem[]
  selectedId: number
  parents: number[]
  onRemove: (parentId: number) => void
  onSelectNode: (id: number) => void
}) {
  if (parents.length === 0) {
    return (
      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
        No prerequisites. Drag a port between two cards to connect them.
      </div>
    )
  }
  const map = new Map(all.map((r) => [r.id, r] as const))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
        Prerequisites
      </div>
      {parents.map((pid) => {
        const p = map.get(pid)
        if (!p) return null
        return (
          <div
            key={pid}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-2)',
              padding: '4px 8px',
              borderRadius: 0,
              background: 'var(--bg-tertiary)',
              fontSize: 'var(--font-size-sm)',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 0,
                background: STATUS_COLOR[p.status as RoadmapStatus] || '#737373',
                flexShrink: 0,
              }}
            />
            <button
              onClick={() => onSelectNode(p.id)}
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                color: 'var(--text-primary)',
                padding: 0,
              }}
            >
              {p.title}
            </button>
            <Button size="sm" variant="ghost" icon={<FiTrash2 size={12} />} onClick={() => onRemove(pid)}>
              Remove
            </Button>
          </div>
        )
      })}
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
        These must finish before <strong>this</strong> can ship.{' '}
        <span style={{ opacity: 0.7 }}>(node #{selectedId})</span>
      </div>
    </div>
  )
}

export function createsCycle(rows: RoadmapItem[], parentId: number, childId: number): boolean {
  // If parentId is reachable from childId via prerequisites chain → cycle.
  if (parentId === childId) return true
  const map = new Map(rows.map((r) => [r.id, r] as const))
  const visited = new Set<number>()
  const stack = [parentId]
  while (stack.length) {
    const id = stack.pop()!
    if (id === childId) return true
    if (visited.has(id)) continue
    visited.add(id)
    const r = map.get(id)
    if (!r) continue
    ;(r.prerequisiteIds || []).forEach((pid) => stack.push(pid))
  }
  return false
}

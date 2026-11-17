// @ts-nocheck
/**
 * Product > Development Cycle, the team's versioned release workflow,
 * ported from the Notion template:
 *
 *   Start a cycle for Vx.x.x (due date + person in charge) → work through the
 *   prioritized feature/ticket/bug list (high / medium / low / on hold,
 *   stacked vertically; every item carries todo → in progress → done and an
 *   assignee) → walk the FIXED 15-step release checklist (same every release,
 *   seeded per cycle) → mark released → start the next cycle.
 *
 * Items are drag-and-drop: drag the grip to reorder within a priority, or drop
 * into another priority section to re-prioritize (order_idx + priority saved).
 *
 * Notes support attachments: upload, link, or PASTE an image straight into
 * the Notes field of a cycle or an item.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { MdDragIndicator } from 'react-icons/md'
import {
  FiArrowLeft,
  FiCalendar,
  FiCheck,
  FiCheckCircle,
  FiEdit2,
  FiPaperclip,
  FiPlus,
  FiTag,
  FiTrash2,
  FiUser,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { confirm } from '../common/confirm'
import { Button, Card, EmptyState, Input, Select } from '../ui'
import { FormRow, FormSection } from '../common/FormLayout'
import { Markdown } from '../common/Markdown'
import { NotesEditor } from '../common/NotesEditor'
import { RichEditor } from '../common/RichEditor'
import { PageHeader } from '../common/PageHeader'
import { OwnerSelect, memberOptions, useMemberNames } from '../common/OwnerSelect'
import { SlidePanel } from '../common/SlidePanel'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import { useCachedState } from '../../services/queryCache'
import { canEdit } from '../../access'
import type { CycleItem, DevCycle } from '../../types'

const PRIORITIES = [
  { key: 'high', label: 'High', color: '#EF4444' },
  { key: 'medium', label: 'Medium', color: '#F59E0B' },
  { key: 'low', label: 'Low', color: '#3B82F6' },
  { key: 'hold', label: 'On hold', color: '#737373' },
]

const KIND_COLOR = { feature: '#22C55E', ticket: '#3B82F6', bug: '#EF4444' }
const KINDS = ['feature', 'ticket', 'bug']

const ITEM_STATUS = [
  { key: 'review', label: 'Review', color: '#A855F7' },
  { key: 'todo', label: 'To do', color: '#737373' },
  { key: 'in_progress', label: 'In progress', color: '#F59E0B' },
  { key: 'done', label: 'Done', color: '#22C55E' },
]
const NEXT_STATUS = { todo: 'in_progress', in_progress: 'review', review: 'done', done: 'todo' }

/** Droppable id of a whole priority section (lets items land in an empty one). */
const SECTION = 'section:'

/** order_idx = position within its priority, in display order. */
function renumber(list: CycleItem[]): CycleItem[] {
  const next: Record<string, number> = {}
  return list.map((it) => {
    next[it.priority] = (next[it.priority] ?? -1) + 1
    return it.orderIdx === next[it.priority] ? it : { ...it, orderIdx: next[it.priority] }
  })
}

const today = () => new Date().toISOString().slice(0, 10)

/** V1.4.3 -> V1.4.4 (bumps the last numeric run; keeps everything else). */
function suggestNextVersion(latest: string): string {
  const m = /^(.*?)(\d+)(\D*)$/.exec(latest || '')
  if (!m) return ''
  return `${m[1]}${Number(m[2]) + 1}${m[3]}`
}

/** Inline media in a markdown note: counts ![img](…) and [file](…) tokens. */
const mediaCount = (notes: string) => ((notes || '').match(/\]\(/g) || []).length

function StatusChip({ status, dueDate }: { status: string; dueDate?: string }) {
  const overdue = status === 'active' && dueDate && dueDate < today()
  const tint = status === 'released' ? '#22C55E' : overdue ? '#EF4444' : '#3B82F6'
  const label = status === 'released' ? 'released' : overdue ? 'overdue' : 'active'
  return (
    <span style={{ background: tint, color: 'white', padding: '1px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>
      {label}
    </span>
  )
}

function ProgressBar({ done, total, color }: { done: number; total: number; color?: string }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: 1, height: 6, background: 'var(--bg-tertiary)' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color || 'var(--color-primary)' }} />
      </div>
      <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>
        {done}/{total}
      </span>
    </div>
  )
}

/** The tri-state control on every item row: empty (todo), half-filled (in progress), check (done). */
function ItemStatusButton({ status, canWrite, onCycle }: { status: string; canWrite: boolean; onCycle: () => void }) {
  const meta = ITEM_STATUS.find((s) => s.key === status) || ITEM_STATUS[0]
  return (
    <button
      type="button"
      title={`${meta.label}${canWrite ? ', click to change' : ''}`}
      onClick={onCycle}
      disabled={!canWrite}
      style={{
        width: 18,
        height: 18,
        flexShrink: 0,
        border: `2px solid ${meta.color}`,
        background: status === 'done' ? meta.color : status === 'in_progress' ? `linear-gradient(90deg, ${meta.color} 0 50%, transparent 50% 100%)` : 'transparent',
        color: 'white',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: canWrite ? 'pointer' : 'default',
        padding: 0,
      }}
    >
      {status === 'done' && <FiCheck size={12} />}
    </button>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Tab, cycle list + start button
// ────────────────────────────────────────────────────────────────────────────

export function DevCycleTab({ productId }: { productId: number | null }) {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [cycles, setCycles] = useCachedState<DevCycle[]>(`devcycles:${productId}`, [])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)

  const load = useCallback(async () => {
    if (productId == null) return
    try {
      setCycles(await api.listDevCycles(productId))
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setLoading(false)
    }
  }, [productId])

  useEffect(() => {
    setSelectedId(null)
    setLoading(true)
    load()
  }, [load])

  if (productId == null) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Select a product in the sidebar to see its development cycles.</div>
      </Card>
    )
  }

  const selected = selectedId ? cycles.find((c) => c.id === selectedId) : null
  if (selected) {
    return <CycleDetail cycle={selected} canWrite={canWrite} onBack={() => setSelectedId(null)} onChanged={load} />
  }

  const active = cycles.filter((c) => c.status !== 'released')
  const released = cycles.filter((c) => c.status === 'released')
  const latestVersion = cycles.length ? cycles[0].version : ''

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Development cycles"
        subtitle="One cycle per version: due date, person in charge, the prioritized item list, and the fixed 15-step release checklist. Release it, then start the next one."
        actions={
          canWrite ? (
            <Button size="sm" icon={<FiPlus size={14} />} onClick={() => setStarting(true)}>
              Start development cycle
            </Button>
          ) : undefined
        }
      />

      {loading && cycles.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading cycles…</div>
        </Card>
      ) : cycles.length === 0 ? (
        <EmptyState
          icon={<FiTag size={32} />}
          title="No development cycles yet"
          message="Start the first cycle, define the version, due date and person in charge."
          action={canWrite ? <Button icon={<FiPlus size={14} />} onClick={() => setStarting(true)}>Start development cycle</Button> : undefined}
        />
      ) : (
        <>
          {active.map((c) => (
            <CycleCard key={c.id} cycle={c} onOpen={() => setSelectedId(c.id)} />
          ))}
          {released.length > 0 && (
            <>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
                Released
              </div>
              {released.map((c) => (
                <CycleCard key={c.id} cycle={c} onOpen={() => setSelectedId(c.id)} />
              ))}
            </>
          )}
        </>
      )}

      <CyclePanel
        open={starting}
        mode="create"
        productId={productId}
        suggestedVersion={suggestNextVersion(latestVersion)}
        onClose={() => setStarting(false)}
        onSaved={async (id) => {
          setStarting(false)
          await load()
          if (id) setSelectedId(id)
        }}
      />
    </div>
  )
}

function CycleCard({ cycle, onOpen }: { cycle: DevCycle; onOpen: () => void }) {
  const steps = cycle.releaseChecklist || []
  const stepsDone = steps.filter((s) => s.done).length
  return (
    <div onClick={onOpen} style={{ cursor: 'pointer' }}>
      <Card padding="md">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{cycle.version}</div>
          <StatusChip status={cycle.status} dueDate={cycle.dueDate} />
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)' }}>
            <FiUser size={11} /> {cycle.owner || 'unassigned'}
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 'var(--font-size-xs)',
              color: cycle.status === 'active' && cycle.dueDate && cycle.dueDate < today() ? '#EF4444' : 'var(--text-secondary)',
            }}
          >
            <FiCalendar size={11} /> {cycle.dueDate || 'no due date'}
          </span>
          <div style={{ flex: 1, minWidth: 200, maxWidth: 360, marginLeft: 'auto' }}>
            <ProgressBar done={stepsDone} total={steps.length} color={stepsDone === steps.length && steps.length > 0 ? '#22C55E' : undefined} />
          </div>
          <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
            {cycle.status === 'released' ? `released ${(cycle.releasedAt || '').slice(0, 10)}` : `started ${(cycle.startedAt || '').slice(0, 10)}`}
          </span>
        </div>
      </Card>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Cycle detail, vertical priority sections + release checklist
// ────────────────────────────────────────────────────────────────────────────

function CycleDetail({ cycle: initial, canWrite, onBack, onChanged }) {
  const [cycle, setCycle] = useState<DevCycle>(initial)
  const [items, setItems] = useCachedState<CycleItem[]>(`cycle-items:${initial.id}`, [])
  const [editing, setEditing] = useState(false)
  const [openItem, setOpenItem] = useState<CycleItem | null>(null)
  const [startingNext, setStartingNext] = useState(false)
  const members = useMemberNames()

  useEffect(() => {
    setCycle(initial)
  }, [initial])

  const loadItems = useCallback(async () => {
    try {
      setItems(await api.listCycleItems(cycle.id))
    } catch (e: any) {
      toast.error(e?.message)
    }
  }, [cycle.id])
  useEffect(() => {
    loadItems()
  }, [loadItems])

  const itemsDone = items.filter((i) => i.status === 'done').length
  const itemsActive = items.filter((i) => i.status === 'in_progress').length
  const steps = cycle.releaseChecklist || []
  const stepsDone = steps.filter((s) => s.done).length
  const allStepsDone = steps.length > 0 && stepsDone === steps.length

  const cycleItemStatus = async (it: CycleItem) => {
    const next = NEXT_STATUS[it.status] || 'todo'
    setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, status: next } : x)))
    try {
      await api.updateCycleItem(it.id, { status: next })
    } catch (e: any) {
      toast.error(e?.message)
      await loadItems()
    }
  }

  const assignItem = async (it: CycleItem, assignee: string) => {
    setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, assignee } : x)))
    try {
      await api.updateCycleItem(it.id, { assignee })
    } catch (e: any) {
      toast.error(e?.message)
      await loadItems()
    }
  }

  // ── Drag and drop ──────────────────────────────────────────────────────────
  // While dragging, crossing into another section moves the item there in
  // local state (so that list opens a gap); on drop the final order is
  // renumbered and only the items whose priority/position changed are saved.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const beforeDrag = useRef<CycleItem[] | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const sectionOf = (id: string, list: CycleItem[]) =>
    id.startsWith(SECTION) ? id.slice(SECTION.length) : list.find((i) => i.id === id)?.priority

  const onDragStart = ({ active }) => {
    beforeDrag.current = items
    setActiveId(String(active.id))
  }

  const onDragOver = ({ active, over }) => {
    if (!over) return
    setItems((list) => {
      const from = sectionOf(String(active.id), list)
      const to = sectionOf(String(over.id), list)
      if (!from || !to || from === to) return list
      const moving = list.find((i) => i.id === active.id)
      const rest = list.filter((i) => i.id !== active.id)
      let at = rest.findIndex((i) => i.id === over.id) // just above the hovered item
      if (at < 0) {
        const last = rest.map((i) => i.priority).lastIndexOf(to) // the section itself: at its end
        at = last >= 0 ? last + 1 : rest.length
      }
      return [...rest.slice(0, at), { ...moving, priority: to }, ...rest.slice(at)]
    })
  }

  const onDragEnd = async ({ active, over }) => {
    setActiveId(null)
    const before = beforeDrag.current
    beforeDrag.current = null
    if (!before) return
    if (!over) {
      setItems(before)
      return
    }
    let list = items
    const a = list.findIndex((i) => i.id === active.id)
    const b = list.findIndex((i) => i.id === over.id)
    if (a >= 0 && b >= 0 && a !== b && list[a].priority === list[b].priority) list = arrayMove(list, a, b)
    const next = renumber(list)
    setItems(next)
    const was = new Map(before.map((i) => [i.id, i]))
    const changed = next.filter((i) => was.get(i.id)?.priority !== i.priority || was.get(i.id)?.orderIdx !== i.orderIdx)
    if (!changed.length) return
    try {
      await Promise.all(changed.map((i) => api.updateCycleItem(i.id, { priority: i.priority, orderIdx: i.orderIdx })))
    } catch (e: any) {
      toast.error(e?.message)
      await loadItems()
    }
  }

  const activeItem = activeId ? items.find((i) => i.id === activeId) : null

  const addItem = async (priority: string, title: string, kind: string) => {
    if (!title.trim()) return
    try {
      await api.createCycleItem({
        cycleId: cycle.id,
        productId: cycle.productId,
        title: title.trim(),
        kind,
        priority,
        status: 'todo',
        orderIdx: items.filter((i) => i.priority === priority).length,
      })
      await loadItems()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const toggleStep = async (stepId: string) => {
    const next = steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s))
    setCycle((c) => ({ ...c, releaseChecklist: next }))
    try {
      const saved = await api.updateDevCycle(cycle.id, { releaseChecklist: next })
      setCycle(saved)
      onChanged()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const markReleased = async () => {
    if (!allStepsDone && !(await confirm(`Only ${stepsDone}/${steps.length} release steps are done. Mark ${cycle.version} as released anyway?`))) return
    try {
      const saved = await api.updateDevCycle(cycle.id, { status: 'released' })
      setCycle(saved)
      onChanged()
      toast.success(`${cycle.version} released`)
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const deleteCycle = async () => {
    if (!(await confirm(`Delete cycle ${cycle.version} and its ${items.length} item(s)?`))) return
    try {
      for (const it of items) await api.deleteCycleItem(it.id)
      await api.deleteDevCycle(cycle.id)
      onChanged()
      onBack()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  if (openItem) {
    return (
      <CycleItemPage
        cycle={cycle}
        item={openItem}
        canWrite={canWrite}
        orderAtEnd={(p: string) => items.filter((i) => i.priority === p && i.id !== openItem.id).length}
        onBack={() => setOpenItem(null)}
        onItemChanged={(saved) => {
          setOpenItem(saved)
          setItems((xs) => xs.map((x) => (x.id === saved.id ? { ...x, ...saved } : x)))
        }}
        onItemDeleted={async () => {
          setOpenItem(null)
          await loadItems()
        }}
      />
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title={`${cycle.version} · Development cycle`}
        subtitle={`${cycle.owner ? `${cycle.owner} in charge · ` : ''}${cycle.dueDate ? `due ${cycle.dueDate} · ` : ''}started ${(cycle.startedAt || '').slice(0, 10)}${cycle.status === 'released' ? ` · released ${(cycle.releasedAt || '').slice(0, 10)}` : ''}`}
        actions={
          <>
            <Button size="sm" variant="ghost" icon={<FiArrowLeft size={13} />} onClick={onBack}>
              All cycles
            </Button>
            {canWrite && (
              <Button size="sm" variant="secondary" icon={<FiEdit2 size={13} />} onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
            {canWrite && cycle.status !== 'released' && (
              <Button size="sm" icon={<FiCheckCircle size={13} />} onClick={markReleased} variant={allStepsDone ? 'primary' : 'secondary'}>
                Mark released
              </Button>
            )}
            {canWrite && cycle.status === 'released' && (
              <Button size="sm" icon={<FiPlus size={13} />} onClick={() => setStartingNext(true)}>
                Start next cycle
              </Button>
            )}
          </>
        }
      />

      {/* Summary strip */}
      <Card padding="sm">
        <div style={{ display: 'flex', gap: 'var(--space-5)', alignItems: 'center', flexWrap: 'wrap' }}>
          <StatusChip status={cycle.status} dueDate={cycle.dueDate} />
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)', marginBottom: 3 }}>
              Items{itemsActive > 0 ? ` · ${itemsActive} in progress` : ''}
            </div>
            <ProgressBar done={itemsDone} total={items.length} />
          </div>
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)', marginBottom: 3 }}>Release checklist</div>
            <ProgressBar done={stepsDone} total={steps.length} color={allStepsDone ? '#22C55E' : undefined} />
          </div>
        </div>
        {cycle.notes && (
          <div style={{ marginTop: 8, borderTop: '1px dashed var(--border-secondary)', paddingTop: 8 }}>
            <Markdown source={cycle.notes} />
          </div>
        )}
      </Card>

      {/* Priority sections, stacked vertically, full width; items drag between them */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          if (beforeDrag.current) setItems(beforeDrag.current)
          beforeDrag.current = null
          setActiveId(null)
        }}
      >
        {PRIORITIES.map((p) => (
          <PrioritySection
            key={p.key}
            priority={p}
            items={items.filter((i) => i.priority === p.key)}
            canWrite={canWrite}
            members={members}
            dragging={!!activeId}
            onCycleStatus={cycleItemStatus}
            onAssign={assignItem}
            onEdit={setOpenItem}
            onAdd={(title, kind) => addItem(p.key, title, kind)}
          />
        ))}
        <DragOverlay>{activeItem ? <ItemRowPreview it={activeItem} /> : null}</DragOverlay>
      </DndContext>

      {/* Release checklist */}
      <Card padding="md">
        <div style={{ display: 'flex', alignItems: 'baseline', marginBottom: 8 }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
            Release checklist
          </div>
          <span style={{ marginLeft: 'auto', fontSize: 'var(--font-size-xs)', color: allStepsDone ? '#22C55E' : 'var(--text-muted)' }}>
            {stepsDone}/{steps.length}
            {allStepsDone ? ' · ready to release' : ''}
          </span>
        </div>
        <div>
          {steps.map((s, i) => (
            <label
              key={s.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 0',
                borderBottom: i < steps.length - 1 ? '1px dashed var(--border-secondary)' : 'none',
                fontSize: 'var(--font-size-sm)',
                cursor: canWrite ? 'pointer' : 'default',
                color: s.done ? 'var(--text-muted)' : 'var(--text-primary)',
                textDecoration: s.done ? 'line-through' : 'none',
              }}
              onClick={(e) => {
                e.preventDefault()
                if (canWrite) toggleStep(s.id)
              }}
            >
              <input type="checkbox" checked={s.done} readOnly style={{ accentColor: '#22C55E' }} />
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)', width: 18, textAlign: 'right' }}>{i + 1}.</span>
              {s.title}
            </label>
          ))}
        </div>
      </Card>

      {/* Edit cycle */}
      <CyclePanel
        open={editing}
        mode="edit"
        cycle={cycle}
        onClose={() => setEditing(false)}
        onSaved={async () => {
          setEditing(false)
          onChanged()
        }}
        onDelete={deleteCycle}
      />

      {/* Start next cycle (prefilled from this one) */}
      <CyclePanel
        open={startingNext}
        mode="create"
        productId={cycle.productId}
        suggestedVersion={suggestNextVersion(cycle.version)}
        defaultOwner={cycle.owner}
        onClose={() => setStartingNext(false)}
        onSaved={async () => {
          setStartingNext(false)
          onChanged()
          onBack()
        }}
      />

      {/* Cycle item details are shown as a dedicated page view (not a modal) when an item is opened. */}
    </div>
  )
}

function PrioritySection({ priority, items, canWrite, members, dragging, onCycleStatus, onAssign, onEdit, onAdd }) {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState('feature')
  const { setNodeRef, isOver } = useDroppable({ id: SECTION + priority.key, disabled: !canWrite })
  const done = items.filter((i) => i.status === 'done').length
  const inProgress = items.filter((i) => i.status === 'in_progress').length

  const submit = () => {
    if (title.trim()) {
      onAdd(title, kind)
      setTitle('')
    }
  }

  return (
    <Card padding="md">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
        <span style={{ width: 9, height: 9, background: priority.color, display: 'inline-block' }} />
        <span style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, fontWeight: 700 }}>{priority.label}</span>
        {inProgress > 0 && <span style={{ fontSize: 'var(--font-size-xs)', color: '#F59E0B' }}>{inProgress} in progress</span>}
        <span style={{ marginLeft: 'auto', fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
          {done}/{items.length}
        </span>
      </div>

      <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <div
          ref={setNodeRef}
          style={{
            minHeight: 30,
            outline: dragging && isOver ? `1px dashed ${priority.color}` : 'none',
            outlineOffset: 2,
          }}
        >
          {items.length === 0 && (
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', padding: '6px 0' }}>
              {dragging ? `Drop here to make it ${priority.label.toLowerCase()} priority` : 'Nothing here yet.'}
            </div>
          )}
          {items.map((it) => (
            <ItemRow
              key={it.id}
              it={it}
              canWrite={canWrite}
              members={members}
              onCycleStatus={onCycleStatus}
              onAssign={onAssign}
              onEdit={onEdit}
            />
          ))}
        </div>
      </SortableContext>

      {canWrite && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 110px auto', gap: 8, marginTop: 10 }}>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={`Add a ${priority.label.toLowerCase()} priority item…`}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit()
            }}
          />
          <Select value={kind} options={KINDS.map((k) => ({ value: k, label: k }))} onChange={(e) => setKind(e.target.value)} />
          <Button size="sm" variant="secondary" icon={<FiPlus size={13} />} onClick={submit}>
            Add
          </Button>
        </div>
      )}
    </Card>
  )
}

function KindBadge({ kind }: { kind: string }) {
  const color = KIND_COLOR[kind] || '#737373'
  return (
    <span
      title={kind}
      style={{
        border: `1px solid ${color}`,
        color,
        padding: '0px 6px',
        fontSize: 10,
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: 0.4,
        flexShrink: 0,
      }}
    >
      {kind}
    </span>
  )
}

/** Compact inline assignee picker on an item row (same member list as Owner fields). */
function AssigneeSelect({ value, members, disabled, onChange }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, width: 132, flexShrink: 0 }}>
      <FiUser size={11} style={{ color: value ? 'var(--text-secondary)' : 'var(--text-muted)', flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <Select
          aria-label="Assignee"
          title="Assignee"
          value={value || ''}
          disabled={disabled}
          options={memberOptions(members, value || '', 'Unassigned')}
          onChange={(e) => onChange(e.target.value)}
          style={{
            height: 24,
            padding: '0 20px 0 6px',
            fontSize: 11,
            backgroundPosition: 'right 6px center',
            backgroundSize: '9px 6px',
            color: value ? 'var(--text-primary)' : 'var(--text-muted)',
            cursor: disabled ? 'default' : 'pointer',
          }}
        />
      </div>
    </span>
  )
}

const rowStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '6px 0',
  borderBottom: '1px dashed var(--border-secondary)',
  fontSize: 'var(--font-size-sm)',
}

function ItemRow({ it, canWrite, members, onCycleStatus, onAssign, onEdit }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: it.id,
    disabled: !canWrite,
  })
  const st = ITEM_STATUS.find((s) => s.key === it.status) || ITEM_STATUS[0]
  return (
    <div
      ref={setNodeRef}
      style={{ ...rowStyle, transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.35 : 1 }}
    >
      {canWrite && (
        <button
          ref={setActivatorNodeRef}
          type="button"
          title="Drag to reorder, or drop into another priority"
          aria-label={`Move ${it.title}`}
          {...attributes}
          {...listeners}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            padding: 0,
            margin: '0 -4px 0 -2px',
            background: 'none',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: isDragging ? 'grabbing' : 'grab',
            touchAction: 'none',
            flexShrink: 0,
          }}
        >
          <MdDragIndicator size={16} />
        </button>
      )}
      <ItemStatusButton status={it.status} canWrite={canWrite} onCycle={() => onCycleStatus(it)} />
      <KindBadge kind={it.kind} />
      <span
        onClick={() => onEdit({ ...it })}
        style={{
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          cursor: canWrite ? 'pointer' : 'default',
          color: it.status === 'done' ? 'var(--text-muted)' : 'var(--text-primary)',
          textDecoration: it.status === 'done' ? 'line-through' : 'none',
        }}
      >
        {it.title}
      </span>
      {mediaCount(it.notes) > 0 && (
        <span title="Inline files/images in the notes" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
          <FiPaperclip size={11} /> {mediaCount(it.notes)}
        </span>
      )}
      <AssigneeSelect value={it.assignee} members={members} disabled={!canWrite} onChange={(v) => onAssign(it, v)} />
      <span style={{ fontSize: 11, color: st.color, flexShrink: 0, width: 78 }}>{st.label}</span>
      {canWrite && (
        <FiEdit2 size={12} style={{ color: 'var(--text-muted)', cursor: 'pointer', flexShrink: 0 }} onClick={() => onEdit({ ...it })} />
      )}
    </div>
  )
}

/** What follows the pointer while an item is dragged. */
function ItemRowPreview({ it }: { it: CycleItem }) {
  return (
    <div
      style={{
        ...rowStyle,
        padding: '6px 10px',
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-primary)',
        boxShadow: 'var(--shadow-lg)',
        cursor: 'grabbing',
      }}
    >
      <MdDragIndicator size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
      <KindBadge kind={it.kind} />
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</span>
      {it.assignee && <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{it.assignee}</span>}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Cycle item details page (replaces the old modal)
// ────────────────────────────────────────────────────────────────────────────

function CycleItemPage({
  cycle,
  item,
  canWrite,
  orderAtEnd,
  onBack,
  onItemChanged,
  onItemDeleted,
}: {
  cycle: DevCycle
  item: CycleItem
  canWrite: boolean
  orderAtEnd: (priority: string) => number
  onBack: () => void
  onItemChanged: (next: CycleItem) => void
  onItemDeleted: () => void
}) {
  const [draft, setDraft] = useState<CycleItem | null>(null)
  const [saving, setSaving] = useState(false)
  const editorApiRef = useRef<{ getMarkdown: () => string } | null>(null)

  useEffect(() => {
    setDraft(item ? { ...item, attachments: item.attachments || [] } : null)
  }, [item])

  if (!draft) return null

  const save = async () => {
    if (!canWrite) return
    if (!draft.title?.trim()) return toast.error('Title is required')
    setSaving(true)
    try {
      const notes = editorApiRef.current ? editorApiRef.current.getMarkdown() : (draft.notes || '')
      const saved = await api.updateCycleItem(draft.id, {
        title: draft.title,
        kind: draft.kind,
        priority: draft.priority,
        status: draft.status,
        assignee: draft.assignee || '',
        notes,
        // a new priority puts it at the end of that section
        ...(draft.priority !== item.priority ? { orderIdx: orderAtEnd(draft.priority) } : {}),
      })
      toast.success('Cycle item saved')
      onItemChanged(saved)
    } catch (e: any) {
      toast.error(e?.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const del = async () => {
    if (!canWrite) return
    if (!(await confirm(`Delete cycle item "${draft.title || 'Untitled'}"?`))) return
    try {
      await api.deleteCycleItem(draft.id)
      toast.success('Cycle item deleted')
      onItemDeleted()
    } catch (e: any) {
      toast.error(e?.message || 'Delete failed')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title={draft.title || 'Cycle item'}
        subtitle={`${cycle.version} · Development cycle`}
        actions={
          <>
            <Button size="sm" variant="ghost" icon={<FiArrowLeft size={13} />} onClick={onBack}>
              Back to cycle
            </Button>
            {canWrite && (
              <>
                <Button size="sm" variant="ghost" icon={<FiTrash2 size={13} />} onClick={del}>
                  Delete
                </Button>
                <Button size="sm" loading={saving} onClick={save}>
                  Save
                </Button>
              </>
            )}
          </>
        }
      />

      <Card padding="md">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <Input label="Title" required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <FormRow>
            <Select
              label="Status"
              value={draft.status}
              options={ITEM_STATUS.map((s) => ({ value: s.key, label: s.label }))}
              onChange={(e) => setDraft({ ...draft, status: e.target.value })}
            />
            <Select label="Kind" value={draft.kind} options={KINDS.map((k) => ({ value: k, label: k }))} onChange={(e) => setDraft({ ...draft, kind: e.target.value })} />
            <Select
              label="Priority"
              value={draft.priority}
              options={PRIORITIES.map((p) => ({ value: p.key, label: p.label }))}
              onChange={(e) => setDraft({ ...draft, priority: e.target.value })}
            />
          </FormRow>
          <OwnerSelect label="Assignee" value={draft.assignee || ''} onChange={(assignee) => setDraft({ ...draft, assignee })} />
          <RichEditor
            docKey={`cycle-item-${draft.id}`}
            value={draft.notes || ''}
            apiRef={(api) => { editorApiRef.current = api }}
            minHeight={300}
          />
        </div>
      </Card>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Legacy modal editor (unused, kept for reference)
// ────────────────────────────────────────────────────────────────────────────

function ItemPanel({ item, canWrite, orderAtEnd, onClose, onSaved }) {
  const [draft, setDraft] = useState<CycleItem | null>(null)
  useEffect(() => {
    setDraft(item ? { ...item, attachments: item.attachments || [] } : null)
  }, [item])

  if (!draft) return <SlidePanel open={false} onClose={onClose} title="" />

  return (
    <SlidePanel
      open={!!item}
      onClose={onClose}
      title={draft.title || 'Item'}
      subtitle="Paste an image into Notes to attach it."
      footer={
        canWrite ? (
          <>
            <Button
              variant="ghost"
              icon={<FiTrash2 size={13} />}
              onClick={async () => {
                await api.deleteCycleItem(draft.id)
                onSaved()
              }}
            >
              Delete
            </Button>
            <Button
              onClick={async () => {
                try {
                  await api.updateCycleItem(draft.id, {
                    title: draft.title,
                    kind: draft.kind,
                    priority: draft.priority,
                    status: draft.status,
                    assignee: draft.assignee || '',
                    notes: draft.notes,
                    // a new priority puts it at the end of that section
                    ...(draft.priority !== item.priority ? { orderIdx: orderAtEnd(draft.priority) } : {}),
                  })
                  onSaved()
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
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <Input label="Title" required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <FormRow>
          <Select
            label="Status"
            value={draft.status}
            options={ITEM_STATUS.map((s) => ({ value: s.key, label: s.label }))}
            onChange={(e) => setDraft({ ...draft, status: e.target.value })}
          />
          <Select label="Kind" value={draft.kind} options={KINDS.map((k) => ({ value: k, label: k }))} onChange={(e) => setDraft({ ...draft, kind: e.target.value })} />
          <Select
            label="Priority"
            value={draft.priority}
            options={PRIORITIES.map((p) => ({ value: p.key, label: p.label }))}
            onChange={(e) => setDraft({ ...draft, priority: e.target.value })}
          />
        </FormRow>
        <OwnerSelect label="Assignee" value={draft.assignee || ''} onChange={(assignee) => setDraft({ ...draft, assignee })} />
        <NotesEditor
          value={draft.notes || ''}
          onChange={(notes) => setDraft({ ...draft, notes })}
          rows={8}
          placeholder="Context, repro steps, links… paste screenshots and they render inline with the text"
        />
      </div>
    </SlidePanel>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Create / edit cycle panel
// ────────────────────────────────────────────────────────────────────────────

function CyclePanel({ open, mode, productId, cycle, suggestedVersion = '', defaultOwner = '', onClose, onSaved, onDelete }) {
  const editing = mode === 'edit'
  const [version, setVersion] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [owner, setOwner] = useState('')
  const [notes, setNotes] = useState('')
  const [status, setStatus] = useState('active')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    if (editing && cycle) {
      setVersion(cycle.version)
      setDueDate(cycle.dueDate || '')
      setOwner(cycle.owner || '')
      setNotes(cycle.notes || '')
      setStatus(cycle.status || 'active')
    } else {
      setVersion(suggestedVersion || '')
      setDueDate('')
      setOwner(defaultOwner || '')
      setNotes('')
      setStatus('active')
    }
  }, [open, editing, cycle, suggestedVersion, defaultOwner])

  const submit = async () => {
    if (!version.trim()) return toast.error('Version is required')
    setSaving(true)
    try {
      if (editing && cycle) {
        await api.updateDevCycle(cycle.id, { version: version.trim(), dueDate, owner, notes, status })
        toast.success('Cycle updated')
        onSaved()
      } else {
        const created = await api.createDevCycle({ productId, version: version.trim(), dueDate, owner, notes })
        toast.success(`Development cycle ${created.version} started`)
        onSaved(created.id)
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
      title={editing ? `Edit · ${cycle?.version || ''}` : 'Start a development cycle'}
      subtitle={editing ? 'Paste an image into Notes to attach it.' : 'Defines the version; the 15-step release checklist is created automatically.'}
      footer={
        <>
          {editing && onDelete && (
            <Button variant="ghost" icon={<FiTrash2 size={13} />} onClick={onDelete}>
              Delete cycle
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {editing ? 'Save' : 'Start cycle'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <FormSection title="Version">
          <Input label="Version" required value={version} onChange={(e) => setVersion(e.target.value)} placeholder="V1.4.4" autoFocus hint={!editing && suggestedVersion ? 'Suggested from the last cycle' : undefined} />
        </FormSection>
        <FormSection title="Plan">
          <FormRow>
            <Input label="Due date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            <OwnerSelect label="Person in charge" value={owner} onChange={setOwner} />
          </FormRow>
          <NotesEditor
            value={notes}
            onChange={setNotes}
            rows={5}
            placeholder="Focus of this cycle… paste screenshots and they render inline"
          />
          {editing && (
            <Select
              label="Status"
              value={status}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'released', label: 'Released' },
              ]}
              onChange={(e) => setStatus(e.target.value)}
            />
          )}
        </FormSection>
      </div>
    </SlidePanel>
  )
}

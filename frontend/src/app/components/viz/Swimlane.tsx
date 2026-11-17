// @ts-nocheck
/**
 * Swimlane grid (Gantt-style). Used by Roadmap and Contracts.
 *
 * Columns are time buckets (quarters, months, weeks); rows are themes/owners.
 * Items are placed in their (bucket, lane) cell. Drag any item across cells —
 * onMove fires with the new bucket and lane.
 */

import { ReactNode, useMemo, useState } from 'react'
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'

export interface SwimItem<B extends string, L extends string> {
  id: string | number
  bucket: B
  lane: L
}

interface SwimlaneProps<B extends string, L extends string, T extends SwimItem<B, L>> {
  buckets: { key: B; label: string; today?: boolean }[]
  lanes: { key: L; label: string }[]
  items: T[]
  renderItem: (item: T) => ReactNode
  /** Compact mode renders cells smaller (e.g. for embedded contracts gantt) */
  cellHeight?: number
  bucketWidth?: number
  laneLabelWidth?: number
  onMove: (id: T['id'], to: { bucket: B; lane: L }) => void
  /** Click an empty (bucket, lane) cell to invoke this — used for inline create. */
  onEmptyClick?: (bucket: B, lane: L) => void
}

export function Swimlane<B extends string, L extends string, T extends SwimItem<B, L>>({
  buckets,
  lanes,
  items,
  renderItem,
  cellHeight = 64,
  bucketWidth = 160,
  laneLabelWidth = 120,
  onMove,
  onEmptyClick,
}: SwimlaneProps<B, L, T>) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const [active, setActive] = useState<string | number | null>(null)

  const grid = useMemo(() => {
    const map: Record<string, T[]> = {}
    lanes.forEach((l) =>
      buckets.forEach((b) => {
        map[`${l.key}::${b.key}`] = []
      }),
    )
    items.forEach((it) => {
      const k = `${it.lane}::${it.bucket}`
      if (map[k]) map[k].push(it)
    })
    return map
  }, [buckets, lanes, items])

  const onDragEnd = (e: DragEndEvent) => {
    setActive(null)
    const { active: a, over } = e
    if (!over) return
    const id = a.id
    const [lane, bucket] = String(over.id).split('::') as [L, B]
    const cur = items.find((it) => String(it.id) === String(id))
    if (cur && (cur.bucket !== bucket || cur.lane !== lane)) {
      onMove(id as T['id'], { bucket, lane })
    }
  }

  return (
    <DndContext sensors={sensors} onDragStart={(e) => setActive(e.active.id)} onDragEnd={onDragEnd}>
      <div style={{ overflowX: 'auto', border: '1px solid var(--border-primary)', borderRadius: 'var(--radius-lg)' }}>
        <div style={{ display: 'inline-grid', gridTemplateColumns: `${laneLabelWidth}px repeat(${buckets.length}, ${bucketWidth}px)` }}>
          {/* Header row */}
          <div style={{ background: 'var(--bg-tertiary)', borderRight: '1px solid var(--border-primary)', borderBottom: '1px solid var(--border-primary)' }} />
          {buckets.map((b) => (
            <div
              key={b.key}
              style={{
                background: 'var(--bg-tertiary)',
                borderRight: '1px solid var(--border-primary)',
                borderBottom: '1px solid var(--border-primary)',
                padding: '8px 10px',
                fontSize: 11,
                textTransform: 'uppercase',
                letterSpacing: 0.6,
                color: b.today ? 'var(--color-primary)' : 'var(--text-muted)',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {b.today && <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--color-primary)' }} />}
              {b.label}
            </div>
          ))}
          {/* Lanes */}
          {lanes.map((lane) => (
            <LaneRow
              key={lane.key}
              lane={lane}
              buckets={buckets}
              grid={grid}
              renderItem={renderItem}
              cellHeight={cellHeight}
              onEmptyClick={onEmptyClick}
              active={active}
            />
          ))}
        </div>
      </div>
    </DndContext>
  )
}

function LaneRow<B extends string, L extends string, T extends SwimItem<B, L>>({
  lane,
  buckets,
  grid,
  renderItem,
  cellHeight,
  onEmptyClick,
  active,
}: {
  lane: { key: L; label: string }
  buckets: { key: B; label: string; today?: boolean }[]
  grid: Record<string, T[]>
  renderItem: (it: T) => ReactNode
  cellHeight: number
  onEmptyClick?: (bucket: B, lane: L) => void
  active: string | number | null
}) {
  return (
    <>
      <div
        style={{
          background: 'var(--bg-secondary)',
          borderRight: '1px solid var(--border-primary)',
          borderBottom: '1px solid var(--border-secondary)',
          padding: '6px 10px',
          fontSize: 'var(--font-size-sm)',
          fontWeight: 600,
          color: 'var(--text-primary)',
          display: 'flex',
          alignItems: 'center',
          minHeight: cellHeight,
        }}
      >
        {lane.label}
      </div>
      {buckets.map((b) => (
        <DropCell
          key={b.key}
          lane={lane}
          bucket={b}
          cellHeight={cellHeight}
          items={grid[`${lane.key}::${b.key}`] || []}
          renderItem={renderItem}
          onEmptyClick={onEmptyClick}
          active={active}
        />
      ))}
    </>
  )
}

function DropCell<B extends string, L extends string, T extends SwimItem<B, L>>({
  lane,
  bucket,
  cellHeight,
  items,
  renderItem,
  onEmptyClick,
  active,
}: {
  lane: { key: L; label: string }
  bucket: { key: B; label: string; today?: boolean }
  cellHeight: number
  items: T[]
  renderItem: (it: T) => ReactNode
  onEmptyClick?: (bucket: B, lane: L) => void
  active: string | number | null
}) {
  const id = `${lane.key}::${bucket.key}`
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <div
      ref={setNodeRef}
      onClick={() => items.length === 0 && onEmptyClick?.(bucket.key, lane.key)}
      style={{
        borderRight: '1px solid var(--border-secondary)',
        borderBottom: '1px solid var(--border-secondary)',
        padding: '6px 6px',
        background: isOver ? 'var(--color-primary-subtle)' : bucket.today ? 'rgba(255,79,24,0.04)' : 'transparent',
        minHeight: cellHeight,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        cursor: items.length === 0 && onEmptyClick ? 'pointer' : 'default',
        transition: 'background var(--transition-fast)',
      }}
    >
      {items.map((it) => (
        <SwimItemEl key={it.id} id={it.id} hidden={String(active) === String(it.id)}>
          {renderItem(it)}
        </SwimItemEl>
      ))}
    </div>
  )
}

function SwimItemEl({ id, hidden, children }: { id: string | number; hidden: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: String(id) })
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{
        cursor: 'grab',
        opacity: isDragging || hidden ? 0 : 1,
        transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined,
      }}
    >
      {children}
    </div>
  )
}

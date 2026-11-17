// @ts-nocheck
/**
 * Generic drag-and-drop kanban board. Used by Sprint, Hiring, Experiments.
 *
 * Pass it columns + items; it owns the @dnd-kit sensors and emits onMove
 * when a card crosses a column boundary.
 */

import { ReactNode, useMemo, useState } from 'react'
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'

export interface BoardColumn<C extends string> {
  key: C
  label: string
  tint?: string
  /** Soft WIP limit. When exceeded shows a warning badge. */
  wipLimit?: number
}

export interface BoardItem<C extends string> {
  id: string | number
  column: C
}

interface DnDBoardProps<C extends string, T extends BoardItem<C>> {
  columns: BoardColumn<C>[]
  items: T[]
  /** Renders the inside of a card (uses DraggableCard wrapper to handle drag). */
  renderCard: (item: T) => ReactNode
  /** Optional header content per column (e.g. count + add input). */
  renderColumnHeader?: (col: BoardColumn<C>, count: number) => ReactNode
  /** Optional footer (e.g. quick-add). */
  renderColumnFooter?: (col: BoardColumn<C>) => ReactNode
  onMove: (id: T['id'], from: C, to: C) => void
  minColumnWidth?: number
  /** Terminal states rendered as wide drop bars beneath the board (e.g.
      Hired / Rejected) instead of full columns. */
  terminalZones?: BoardColumn<C>[]
}

export function DnDBoard<C extends string, T extends BoardItem<C>>({
  columns,
  items,
  renderCard,
  renderColumnHeader,
  renderColumnFooter,
  onMove,
  minColumnWidth = 240,
  terminalZones,
}: DnDBoardProps<C, T>) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const [activeId, setActiveId] = useState<string | number | null>(null)

  const itemsByColumn = useMemo(() => {
    const map: Record<string, T[]> = {}
    columns.forEach((c) => (map[c.key] = []))
    items.forEach((it) => {
      if (map[it.column]) map[it.column].push(it)
    })
    return map
  }, [columns, items])

  const onDragStart = (e: DragStartEvent) => setActiveId(e.active.id)
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null)
    const { active, over } = e
    if (!over) return
    const sourceCol = items.find((it) => String(it.id) === String(active.id))?.column
    const targetCol = String(over.id) as C
    if (sourceCol && sourceCol !== targetCol) {
      onMove(active.id as T['id'], sourceCol, targetCol)
    }
  }

  const activeItem = activeId != null ? items.find((it) => String(it.id) === String(activeId)) : null

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd}>
      <div
        style={{
          display: 'grid',
          gap: 'var(--space-3)',
          gridTemplateColumns: `repeat(auto-fit, minmax(${minColumnWidth}px, 1fr))`,
          alignItems: 'flex-start',
        }}
      >
        {columns.map((c) => (
          <Column key={c.key} col={c} count={itemsByColumn[c.key].length}>
            {renderColumnHeader ? (
              renderColumnHeader(c, itemsByColumn[c.key].length)
            ) : (
              <DefaultColHeader col={c} count={itemsByColumn[c.key].length} />
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minHeight: 12 }}>
              {itemsByColumn[c.key].map((it) => (
                <DraggableCard key={it.id} id={it.id}>
                  {renderCard(it)}
                </DraggableCard>
              ))}
            </div>
            {renderColumnFooter?.(c)}
          </Column>
        ))}
      </div>
      {terminalZones && terminalZones.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${terminalZones.length}, 1fr)`,
            gap: 'var(--space-3)',
            marginTop: 'var(--space-3)',
          }}
        >
          {terminalZones.map((z) => (
            <TerminalZone key={z.key} col={z} dragging={activeId != null} />
          ))}
        </div>
      )}
      <DragOverlay>
        {activeItem ? (
          <div style={{ pointerEvents: 'none', transform: 'rotate(-1deg)', opacity: 0.95 }}>{renderCard(activeItem)}</div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}

function Column<C extends string>({
  col,
  count,
  children,
}: {
  col: BoardColumn<C>
  count: number
  children: ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id: col.key })
  const overLimit = col.wipLimit != null && count > col.wipLimit
  return (
    <div
      ref={setNodeRef}
      style={{
        background: 'var(--bg-secondary)',
        border: `1px solid ${isOver ? 'var(--color-primary)' : 'var(--border-primary)'}`,
        borderRadius: 'var(--radius-lg)',
        padding: 'var(--space-3)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-2)',
        transition: 'border-color var(--transition-fast)',
        outline: overLimit ? '1px solid var(--color-warning)' : undefined,
      }}
    >
      {children}
    </div>
  )
}

function TerminalZone<C extends string>({ col, dragging }: { col: BoardColumn<C>; dragging: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: col.key })
  return (
    <div
      ref={setNodeRef}
      style={{
        border: `1.5px dashed ${isOver ? col.tint || 'var(--color-primary)' : 'var(--border-secondary)'}`,
        background: isOver ? 'var(--bg-tertiary)' : 'transparent',
        padding: 'var(--space-3)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        fontSize: 11,
        textTransform: 'uppercase',
        letterSpacing: 0.8,
        fontWeight: 700,
        color: isOver ? 'var(--text-primary)' : 'var(--text-muted)',
        opacity: dragging || isOver ? 1 : 0.65,
        transition: 'var(--transition-fast)',
        minHeight: 44,
      }}
    >
      <span style={{ width: 8, height: 8, background: col.tint }} />
      {col.label}
      <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>— drop here</span>
    </div>
  )
}

function DefaultColHeader<C extends string>({ col, count }: { col: BoardColumn<C>; count: number }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        fontSize: 11,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
        color: 'var(--text-muted)',
        fontWeight: 700,
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {col.tint && <span style={{ width: 8, height: 8, borderRadius: 0, background: col.tint }} />}
        {col.label}
      </span>
      <span>{count}</span>
    </div>
  )
}

function DraggableCard({ id, children }: { id: string | number; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: String(id) })
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{
        opacity: isDragging ? 0 : 1,
        transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined,
        cursor: 'grab',
      }}
    >
      {children}
    </div>
  )
}

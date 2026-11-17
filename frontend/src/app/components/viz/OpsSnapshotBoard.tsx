import { useState, type ReactNode } from 'react'
import { DndContext, PointerSensor, KeyboardSensor, DragOverlay, useSensor, useSensors, useDroppable, pointerWithin, closestCenter, type DragEndEvent, type CollisionDetection } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import type { BoardColumn } from './DnDBoard'
import type { OpsTaskStatus } from '../../types'

type Item = { id: string | number; column: OpsTaskStatus; raw: { title: string } }
interface Props {
  columns: BoardColumn<OpsTaskStatus>[]
  items: Item[]
  renderCard: (item: Item) => ReactNode
  renderColumnHeader: (column: BoardColumn<OpsTaskStatus>, count: number) => ReactNode
  onReorder: (id: string | number, to: OpsTaskStatus, beforeId: string | number | null) => void
  onEdit: (item: Item) => void
  onSeeMore?: () => void
  limitPerColumn?: number
  disabled?: boolean
}
const collision: CollisionDetection = args => {
  const candidates = args.droppableContainers.filter(x => x.id !== args.active.id)
  const hits = pointerWithin({ ...args, droppableContainers: candidates })
  if (args.pointerCoordinates) {
    const cards = hits.filter(x => String(x.id).startsWith('task:'))
    return cards.length ? cards : hits
  }
  return closestCenter({ ...args, droppableContainers: candidates })
}

/** Both Operations and Mission use this board; only the visible-card limit differs. */
export function OpsTaskBoard({ columns, items, renderCard, renderColumnHeader, onReorder, onEdit, onSeeMore, limitPerColumn = Infinity, disabled = false }: Props) {
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const [activeId, setActiveId] = useState<string | null>(null)
  const activeItem = items.find(x => `task:${x.id}` === activeId)
  const end = ({ active, over, activatorEvent, delta }: DragEndEvent) => {
    setActiveId(null)
    if (disabled) return
    const id = String(active.id).replace(/^task:/, '')
    const source = items.find(x => String(x.id) === id)
    const keyboard = activatorEvent.type.startsWith('key')
    // Immediate activation supports single-motion drags. A stationary release is a click.
    if (!keyboard && Math.hypot(delta.x, delta.y) < 4) { if (source) onEdit(source); return }
    if (!over || active.id === over.id) return
    const target = items.find(x => `task:${x.id}` === String(over.id))
    const to = target?.column || columns.find(c => `column:${c.key}` === String(over.id))?.key
    if (!to) return
    const destination = items.filter(x => x.column === to && String(x.id) !== id)
    let beforeId: string | number | null = null
    if (target) {
      const after = keyboard
        ? source?.column === to && items.indexOf(source) < items.indexOf(target)
        : active.rect.current.translated && active.rect.current.translated.top + active.rect.current.translated.height / 2 > over.rect.top + over.rect.height / 2
      const index = destination.findIndex(x => x.id === target.id)
      beforeId = destination[index + (after ? 1 : 0)]?.id ?? null
    } else {
      const visibleOthers = items.filter(x => x.column === to).slice(0, limitPerColumn).filter(x => String(x.id) !== id).length
      beforeId = destination[visibleOthers]?.id ?? null
    }
    onReorder(id, to, beforeId)
  }
  return <DndContext sensors={sensors} collisionDetection={collision} onDragStart={e => setActiveId(String(e.active.id))} onDragCancel={() => setActiveId(null)} onDragEnd={end}>
    <div data-ops-task-board style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 'var(--space-3)', alignItems: 'start' }}>
      {columns.map(column => {
        const all = items.filter(x => x.column === column.key)
        const shown = all.slice(0, limitPerColumn)
        return <TaskColumn key={column.key} column={column}>
          {renderColumnHeader(column, all.length)}
          <SortableContext items={shown.map(x => `task:${x.id}`)} strategy={verticalListSortingStrategy}>
            {shown.map(item => <TaskCard key={item.id} item={item} disabled={disabled} onEdit={() => onEdit(item)}>{renderCard(item)}</TaskCard>)}
          </SortableContext>
          {!all.length && <div style={{ color: 'var(--text-muted)', fontSize: 12, padding: '12px 0' }}>No tasks · drop here</div>}
          {all.length > shown.length && <button type="button" onClick={onSeeMore} style={{ border: 0, background: 'none', color: 'var(--color-primary)', padding: '6px 0', textAlign: 'left', cursor: 'pointer', fontSize: 12 }}>+{all.length - shown.length} more in {column.label}</button>}
        </TaskColumn>
      })}
    </div>
    <DragOverlay dropAnimation={null}>{activeItem ? <div data-task-drag-preview aria-hidden style={{ pointerEvents: 'none', transform: 'rotate(-1deg)', opacity: 0.95, boxShadow: 'var(--shadow-lg)' }}>{renderCard(activeItem)}</div> : null}</DragOverlay>
  </DndContext>
}
function TaskColumn({ column, children }: { column: BoardColumn<OpsTaskStatus>; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `column:${column.key}` })
  return <section ref={setNodeRef} aria-label={`${column.label} tasks`} data-task-column={column.key} style={{ minWidth: 0, minHeight: 140, background: 'var(--bg-secondary)', border: `1px solid ${isOver ? 'var(--color-primary)' : 'var(--border-primary)'}`, borderRadius: 'var(--radius-lg)', padding: 'var(--space-3)', display: 'flex', flexDirection: 'column', gap: 6 }}>{children}</section>
}
function TaskCard({ item, disabled, onEdit, children }: { item: Item; disabled: boolean; onEdit: () => void; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, isDragging, isOver } = useSortable({ id: `task:${item.id}`, disabled })
  return <div ref={setNodeRef} {...attributes} {...listeners} aria-label={`Edit ${item.raw.title}`} data-task-id={item.id}
    onPointerDown={e => { if (!(e.target as HTMLElement).closest('a,button,input,select,textarea')) listeners?.onPointerDown?.(e) }}
    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onEdit() } else listeners?.onKeyDown?.(e) }}
    onClick={disabled ? onEdit : undefined}
    title="Click to edit; drag the card to move or reorder. Keyboard: Enter to edit, Space and arrows to drag."
    style={{ position: 'relative', minWidth: 0, opacity: isDragging ? 0.25 : 1, outline: isOver ? '2px solid var(--color-primary)' : undefined, cursor: disabled ? 'pointer' : 'grab', touchAction: 'pan-y' }}>{children}</div>
}

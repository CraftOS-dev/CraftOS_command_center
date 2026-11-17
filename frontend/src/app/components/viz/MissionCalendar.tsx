// @ts-nocheck
/**
 * MissionCalendar — interactive month view wired to real data.
 *
 * Sources:
 *   • roadmap_items.target_date  (YYYY-MM-DD) → purple dot
 *   • compliance_items.due_date  (YYYY-MM-DD) → red dot
 *   • calendar_events.event_date (YYYY-MM-DD) → blue dot (custom)
 *
 * Interactions:
 *   • Click a date → shows event list for that day below the grid
 *   • "+ Add event" button → modal to create a custom calendar_event
 */

import { useState, useEffect, useCallback } from 'react'
import { FiChevronLeft, FiChevronRight, FiPlus, FiX, FiCalendar, FiAlertCircle, FiMap } from 'react-icons/fi'
import { authService } from '../../services/AuthService'
import { useBackdropClose } from '../../hooks/useBackdropClose'
import { toast } from 'react-toastify'

const WEEKDAY_HEADER = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

type CalEvent = {
  id: string
  date: string // YYYY-MM-DD
  title: string
  type: 'roadmap' | 'compliance' | 'custom'
  description?: string
  sourceId?: string
}

const BACKEND_URL = (window as any).__CRAFTBOT_BACKEND_URL__ || window.location.origin

async function pbGet(path: string) {
  const resp = await authService.authFetch(`${BACKEND_URL}${path}`)
  if (!resp.ok) throw new Error(`${resp.status} ${resp.statusText}`)
  return resp.json()
}

async function pbPost(path: string, body: unknown) {
  const resp = await authService.authFetch(`${BACKEND_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!resp.ok) {
    let detail = `${resp.status} ${resp.statusText}`
    try { const j = await resp.json(); detail = j.message || detail } catch {}
    throw new Error(detail)
  }
  return resp.json()
}

async function pbDelete(path: string) {
  const resp = await authService.authFetch(`${BACKEND_URL}${path}`, { method: 'DELETE' })
  if (!resp.ok) throw new Error(`${resp.status} ${resp.statusText}`)
}

async function fetchAllEvents(): Promise<CalEvent[]> {
  const events: CalEvent[] = []

  // Roadmap items with target_date
  try {
    const r = await pbGet('/api/collections/roadmap_items/records?perPage=500&filter=target_date!%3D%22%22')
    for (const item of r.items || []) {
      if (item.target_date) {
        events.push({
          id: `roadmap-${item.id}`,
          date: item.target_date,
          title: item.title,
          type: 'roadmap',
          description: item.description,
          sourceId: item.id,
        })
      }
    }
  } catch (e) {
    console.warn('Failed to fetch roadmap_items', e)
  }

  // Compliance items with due_date
  try {
    const r = await pbGet('/api/collections/compliance_items/records?perPage=500&filter=due_date!%3D%22%22')
    for (const item of r.items || []) {
      if (item.due_date) {
        events.push({
          id: `compliance-${item.id}`,
          date: item.due_date,
          title: item.name,
          type: 'compliance',
          description: item.notes,
          sourceId: item.id,
        })
      }
    }
  } catch (e) {
    console.warn('Failed to fetch compliance_items', e)
  }

  // Custom calendar events
  try {
    const r = await pbGet('/api/collections/calendar_events/records?perPage=500&sort=event_date')
    for (const item of r.items || []) {
      if (item.event_date) {
        events.push({
          id: `custom-${item.id}`,
          date: item.event_date,
          title: item.title,
          type: 'custom',
          description: item.description,
          sourceId: item.id,
        })
      }
    }
  } catch (e) {
    console.warn('Failed to fetch calendar_events', e)
  }

  return events
}

const TYPE_COLOR: Record<string, string> = {
  roadmap: 'var(--color-primary)',
  compliance: 'var(--color-error, #ef4444)',
  custom: 'var(--color-success, #22c55e)',
}

const TYPE_ICON: Record<string, any> = {
  roadmap: FiMap,
  compliance: FiAlertCircle,
  custom: FiCalendar,
}

const TYPE_LABEL: Record<string, string> = {
  roadmap: 'Roadmap',
  compliance: 'Compliance',
  custom: 'Event',
}

export function MissionCalendar() {
  const today = new Date()
  const [viewYear, setViewYear] = useState(today.getFullYear())
  const [viewMonth, setViewMonth] = useState(today.getMonth())
  const [events, setEvents] = useState<CalEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [showDayModal, setShowDayModal] = useState(false)
  const [showAddModal, setShowAddModal] = useState(false)
  const [addDate, setAddDate] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const evts = await fetchAllEvents()
      setEvents(evts)
    } catch (e) {
      console.error('Calendar load error', e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth())
  }

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const firstCol = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7

  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

  const dateKey = (day: number) =>
    `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`

  // Build a map: dateKey → event types present
  const eventMap = new Map<string, Set<string>>()
  for (const ev of events) {
    if (!eventMap.has(ev.date)) eventMap.set(ev.date, new Set())
    eventMap.get(ev.date)!.add(ev.type)
  }

  const cells: (number | null)[] = [
    ...Array.from({ length: firstCol }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  const selectedEvents = selectedDate ? events.filter((e) => e.date === selectedDate) : []

  const handleDayClick = (day: number) => {
    const dk = dateKey(day)
    setSelectedDate(dk)
    setShowDayModal(true)
  }

  const openAddModal = (date?: string) => {
    setAddDate(date || todayKey)
    setShowAddModal(true)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      {/* Oversized date header */}
      <div>
        <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 1, letterSpacing: -2, color: 'var(--text-primary)' }}>
          {today.getDate()}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 'var(--space-3)' }}>
          <div>
            <div style={{ fontSize: 'var(--font-size-lg)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1.5, color: 'var(--text-primary)' }}>
              {MONTHS[today.getMonth()]}
            </div>
            <div style={{ fontSize: 'var(--font-size-lg)', color: 'var(--text-muted)', letterSpacing: 1 }}>
              {today.getFullYear()}
            </div>
          </div>
          <div style={{ fontSize: 'var(--font-size-lg)', color: 'var(--text-secondary)' }}>
            {today.toLocaleDateString(undefined, { weekday: 'short' })}
          </div>
        </div>
      </div>

      {/* Month navigation */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
        <NavButton onClick={() => shiftMonth(-1)} aria="Previous month">
          <FiChevronLeft size={14} />
        </NavButton>
        <NavButton onClick={() => shiftMonth(1)} aria="Next month">
          <FiChevronRight size={14} />
        </NavButton>
        <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.8 }}>
          {MONTHS[viewMonth]} {viewYear}
        </span>
        {loading && (
          <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>loading…</span>
        )}
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
        {(['roadmap', 'compliance', 'custom'] as const).map((t) => (
          <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-muted)' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: TYPE_COLOR[t], display: 'inline-block' }} />
            {TYPE_LABEL[t]}
          </div>
        ))}
      </div>

      {/* Dot grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 'var(--space-1)', justifyItems: 'center' }}>
        {WEEKDAY_HEADER.map((d, i) => (
          <div
            key={`${d}-${i}`}
            style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', letterSpacing: 0.8, paddingBottom: 2 }}
          >
            {d}
          </div>
        ))}
        {cells.map((day, i) => {
          if (day === null) return <div key={`pad-${i}`} />
          const dk = dateKey(day)
          const isToday = dk === todayKey
          const isSelected = dk === selectedDate
          const types = eventMap.get(dk)
          const hasEvents = types && types.size > 0
          const todayNum = today.getFullYear() * 10000 + today.getMonth() * 100 + today.getDate()
          const dayNum = viewYear * 10000 + viewMonth * 100 + day
          const isPast = dayNum < todayNum

          return (
            <div
              key={day}
              onClick={() => handleDayClick(day)}
              title={`${MONTHS[viewMonth]} ${day}${hasEvents ? ` · ${types!.size} event(s)` : ''}`}
              style={{
                width: 32,
                height: 36,
                borderRadius: 4,
                boxSizing: 'border-box',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                fontSize: 12,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                cursor: 'pointer',
                background: isSelected
                  ? 'var(--color-primary)'
                  : isToday
                  ? 'var(--color-primary)'
                  : isPast
                  ? 'var(--text-primary)'
                  : 'transparent',
                color: isSelected || isToday
                  ? '#FFFFFF'
                  : isPast
                  ? 'var(--bg-secondary)'
                  : 'var(--text-muted)',
                border: (!isToday && !isSelected && !isPast) ? '1.5px solid var(--border-secondary)' : 'none',
                transition: 'var(--transition-fast)',
                opacity: isSelected ? 0.9 : 1,
              }}
            >
              <span>{day}</span>
              {hasEvents && (
                <div style={{ display: 'flex', gap: 2 }}>
                  {Array.from(types!).slice(0, 3).map((t) => (
                    <span
                      key={t}
                      style={{
                        width: 4, height: 4, borderRadius: '50%',
                        background: isSelected || isToday || isPast ? 'rgba(255,255,255,0.8)' : TYPE_COLOR[t],
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Day events modal */}
      {showDayModal && selectedDate && (
        <DayModal
          date={selectedDate}
          events={selectedEvents}
          onClose={() => setShowDayModal(false)}
          onAddEvent={() => openAddModal(selectedDate)}
          onDeleted={load}
        />
      )}

      {/* Add event modal */}
      {showAddModal && (
        <AddEventModal
          initialDate={addDate}
          onClose={() => setShowAddModal(false)}
          onSaved={async () => {
            setShowAddModal(false)
            await load()
          }}
        />
      )}
    </div>
  )
}

// ─── Delete button for custom events ─────────────────────────────────────────
function DeleteEventButton({ sourceId, onDeleted }: { sourceId: string; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false)
  const del = async () => {
    if (!confirm('Delete this event?')) return
    setBusy(true)
    try {
      await pbDelete(`/api/collections/calendar_events/records/${sourceId}`)
      toast.success('Event deleted')
      onDeleted()
    } catch (e: any) {
      toast.error(e?.message || 'Delete failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <button
      onClick={del}
      disabled={busy}
      title="Delete event"
      style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 2, flexShrink: 0 }}
    >
      <FiX size={13} />
    </button>
  )
}

// ─── Add event modal ──────────────────────────────────────────────────────────
function AddEventModal({
  initialDate,
  onClose,
  onSaved,
}: {
  initialDate: string
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(initialDate)
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const backdrop = useBackdropClose(onClose)

  const save = async () => {
    if (!title.trim() || !date) return
    setSaving(true)
    try {
      await pbPost('/api/collections/calendar_events/records', {
        title: title.trim(),
        event_date: date,
        description: description.trim(),
        event_type: 'custom',
      })
      toast.success('Event added')
      await onSaved()
    } catch (e: any) {
      toast.error(e?.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1010,
        background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      {...backdrop}
    >
      <div
        style={{
          background: 'var(--bg-primary)', borderRadius: 8,
          padding: 'var(--space-5)', width: 360, maxWidth: '90vw',
          display: 'flex', flexDirection: 'column', gap: 'var(--space-3)',
          boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 'var(--font-size-base)', fontWeight: 700, color: 'var(--text-primary)' }}>Add Calendar Event</div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
            <FiX size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.6 }}>Title *</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Event title"
            autoFocus
            style={{
              padding: '8px 10px', borderRadius: 4, border: '1px solid var(--border-primary)',
              background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: 'var(--font-size-sm)',
              outline: 'none',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.6 }}>Date *</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            style={{
              padding: '8px 10px', borderRadius: 4, border: '1px solid var(--border-primary)',
              background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: 'var(--font-size-sm)',
              outline: 'none',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.6 }}>Description</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional notes"
            rows={3}
            style={{
              padding: '8px 10px', borderRadius: 4, border: '1px solid var(--border-primary)',
              background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: 'var(--font-size-sm)',
              outline: 'none', resize: 'vertical', fontFamily: 'inherit',
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            style={{
              padding: '7px 16px', borderRadius: 4, border: '1px solid var(--border-primary)',
              background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 'var(--font-size-sm)',
            }}
          >
            Cancel
          </button>
          <button
            onClick={save}
            disabled={saving || !title.trim() || !date}
            style={{
              padding: '7px 16px', borderRadius: 4, border: 'none',
              background: 'var(--color-primary)', color: '#fff', cursor: 'pointer', fontSize: 'var(--font-size-sm)',
              fontWeight: 600, opacity: (saving || !title.trim() || !date) ? 0.6 : 1,
            }}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Day events modal ────────────────────────────────────────────────────────
function DayModal({
  date,
  events,
  onClose,
  onAddEvent,
  onDeleted,
}: {
  date: string
  events: CalEvent[]
  onClose: () => void
  onAddEvent: () => void
  onDeleted: () => void
}) {
  const label = new Date(date + 'T00:00:00').toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric',
  })
  const backdrop = useBackdropClose(onClose)
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      {...backdrop}
    >
      <div
        style={{
          background: 'var(--bg-primary)', borderRadius: 8,
          padding: 'var(--space-5)', width: 400, maxWidth: '92vw', maxHeight: '80vh',
          display: 'flex', flexDirection: 'column', gap: 'var(--space-3)',
          boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ fontSize: 'var(--font-size-base)', fontWeight: 700, color: 'var(--text-primary)' }}>
            {label}
          </div>
          <button
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 2 }}
          >
            <FiX size={16} />
          </button>
        </div>

        {/* Event list */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
          {events.length === 0 ? (
            <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-muted)', padding: 'var(--space-2) 0' }}>
              No events on this day.
            </div>
          ) : (
            events.map((ev) => {
              const Icon = TYPE_ICON[ev.type]
              return (
                <div
                  key={ev.id}
                  style={{
                    display: 'flex', alignItems: 'flex-start', gap: 'var(--space-2)',
                    padding: 'var(--space-2)', borderRadius: 4,
                    background: 'var(--bg-secondary)',
                    borderLeft: `3px solid ${TYPE_COLOR[ev.type]}`,
                  }}
                >
                  <Icon size={13} style={{ color: TYPE_COLOR[ev.type], marginTop: 2, flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {ev.title}
                    </div>
                    {ev.description && (
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 2 }}>
                        {ev.description.slice(0, 120)}{ev.description.length > 120 ? '…' : ''}
                      </div>
                    )}
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2, textTransform: 'uppercase', letterSpacing: 0.6 }}>
                      {TYPE_LABEL[ev.type]}
                    </div>
                  </div>
                  {ev.type === 'custom' && (
                    <DeleteEventButton sourceId={ev.sourceId!} onDeleted={onDeleted} />
                  )}
                </div>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div style={{ flexShrink: 0, borderTop: '1px solid var(--border-primary)', paddingTop: 'var(--space-3)' }}>
          <button
            onClick={onAddEvent}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '8px 16px', borderRadius: 4,
              background: 'var(--color-primary)', color: '#fff',
              border: 'none', cursor: 'pointer', fontSize: 'var(--font-size-sm)', fontWeight: 600,
              width: '100%', justifyContent: 'center',
            }}
          >
            <FiPlus size={14} /> Add Event
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Nav button ───────────────────────────────────────────────────────────────
function NavButton({ children, onClick, aria }: { children: React.ReactNode; onClick: () => void; aria: string }) {
  return (
    <button
      onClick={onClick}
      aria-label={aria}
      style={{
        width: 28, height: 28,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        background: 'transparent', border: '1px solid var(--border-primary)',
        borderRadius: 0, color: 'var(--text-secondary)', cursor: 'pointer',
        transition: 'var(--transition-fast)',
      }}
    >
      {children}
    </button>
  )
}

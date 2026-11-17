// @ts-nocheck
/**
 * Operations > Meetings: the meeting notes in the company_os repo
 * (operations/meetings/*.md), as a list of every meeting beside the open one.
 *
 * The open meeting IS the editor, like Knowledge > Notes: the title, the
 * properties (date, participants, purpose, source) and the body (RichEditor)
 * autosave straight into the repo file. The backend keeps the repo's meeting
 * record format, so a note edited here reads the same as one written by hand,
 * and renames the file when the date or title changes.
 *
 * Edits made outside the app (an agent through the CLI, a git pull) show up on
 * the next list poll; the open meeting reloads when it has no unsaved changes.
 */

import { forwardRef, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { FiCalendar, FiExternalLink, FiFileText, FiPlus, FiSearch, FiTarget, FiTrash2, FiUsers } from 'react-icons/fi'
import { toast } from 'react-toastify'

import { confirm } from '../common/confirm'
import { Button, Card, EmptyState, Input } from '../ui'
import { MasterDetail } from '../common/MasterDetail'
import { PageHeader } from '../common/PageHeader'
import { RichEditor } from '../common/RichEditor'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import { isAdmin } from '../../access'
import type { Meeting, MeetingSummary } from '../../types'
import { snippetOf } from './RepoDocPage'

const DIR = 'operations/meetings'
const TEMPLATE_PATH = `${DIR}/_template.md`
const DRAFT = '__draft__'
const POLL_MS = 15_000
const SAVE_DELAY_MS = 1200
const FIELDS = ['title', 'date', 'timezone', 'participants', 'purpose', 'source']

const pad = (n: number) => String(n).padStart(2, '0')
const todayKey = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const parseDay = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}
const dayLabel = (iso: string) => {
  const d = parseDay(iso)
  return d ? d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : 'No date'
}
const monthLabel = (iso: string) => {
  const d = parseDay(iso)
  return d ? d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : 'No date'
}
const isUrl = (s: string) => /^https?:\/\/\S+$/i.test((s || '').trim())

const summaryOf = (m: Meeting): MeetingSummary => {
  const { body, ...rest } = m
  return { ...rest, excerpt: (body || '').slice(0, 600) }
}

/** The repo template's section headings, as the body of a new meeting. */
async function newMeetingBody(): Promise<string> {
  try {
    const md = (await api.companyDoc(TEMPLATE_PATH)).md || ''
    return md
      .split('\n')
      .filter((l) => /^##\s/.test(l))
      .join('\n\n')
  } catch {
    return ''
  }
}

export function MeetingsTab() {
  const { user } = useAuth()
  const canWrite = isAdmin(user)
  const [list, setList] = useState<MeetingSummary[] | null>(null)
  const [draft, setDraft] = useState<{ date: string; body: string } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [openKey, setOpenKey] = useState(0)
  const [search, setSearch] = useState('')
  const editorRef = useRef<{ flush: () => Promise<void> } | null>(null)
  const selectedRef = useRef<string | null>(null)
  selectedRef.current = selected
  // Bumped by every local save/delete: a poll that started before one is stale.
  const genRef = useRef(0)

  const load = useCallback(async () => {
    const gen = genRef.current
    try {
      const rows = await api.listMeetings()
      if (gen !== genRef.current) return
      setList(rows)
      if (!selectedRef.current && rows[0]) {
        setSelected(rows[0].name)
        setOpenKey((k) => k + 1)
      }
    } catch (e: any) {
      setList((prev) => prev || [])
      if (!selectedRef.current) toast.error(e?.message || 'Could not load meetings')
    }
  }, [])

  useEffect(() => {
    load()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, POLL_MS)
    const onFocus = () => load()
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [load])

  const open = async (name: string) => {
    if (name === selected) return
    await editorRef.current?.flush()
    if (draft) setDraft(null)
    setSelected(name)
    setOpenKey((k) => k + 1)
  }

  const startNew = async () => {
    await editorRef.current?.flush()
    setDraft({ date: todayKey(), body: await newMeetingBody() })
    setSelected(DRAFT)
    setOpenKey((k) => k + 1)
  }

  // A save answers with the meeting as stored: replace its row (or the draft),
  // following a rename.
  const onSaved = useCallback((m: Meeting, prevName: string | null) => {
    genRef.current += 1
    setList((rows) => {
      const rest = (rows || []).filter((r) => r.name !== prevName && r.name !== m.name)
      return [summaryOf(m), ...rest].sort((a, b) => {
        const ka = `${a.date || a.name.slice(0, 10)}\u0000${a.name}`
        const kb = `${b.date || b.name.slice(0, 10)}\u0000${b.name}`
        return ka < kb ? 1 : ka > kb ? -1 : 0
      })
    })
    setDraft(null)
    setSelected(m.name)
  }, [])

  const onDeleted = useCallback(
    (name: string | null) => {
      const rows = list || []
      const i = rows.findIndex((r) => r.name === name)
      const rest = rows.filter((r) => r.name !== name)
      const next = rest[Math.min(Math.max(i, 0), rest.length - 1)] || null
      genRef.current += 1
      setList(rest)
      setDraft(null)
      setSelected(next ? next.name : null)
      setOpenKey((k) => k + 1)
    },
    [list],
  )

  const q = search.trim().toLowerCase()
  const visible = useMemo(
    () =>
      (list || []).filter(
        (m) => !q || `${m.title} ${m.participants} ${m.purpose} ${m.excerpt}`.toLowerCase().includes(q),
      ),
    [list, q],
  )

  const groups = useMemo(() => {
    const out: { label: string; rows: MeetingSummary[] }[] = []
    for (const m of visible) {
      const label = monthLabel(m.date)
      if (!out.length || out[out.length - 1].label !== label) out.push({ label, rows: [] })
      out[out.length - 1].rows.push(m)
    }
    return out
  }, [visible])

  const newButton = canWrite ? (
    <Button size="sm" icon={<FiPlus size={14} />} onClick={startNew}>
      New meeting
    </Button>
  ) : undefined

  const current = selected && selected !== DRAFT ? (list || []).find((m) => m.name === selected) : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Meetings"
        subtitle="Meeting notes, stored in the company OS repo under operations/meetings/."
        actions={
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <FiSearch
                size={13}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search meetings"
                style={{ paddingLeft: 30, width: 220 }}
              />
            </div>
            {newButton}
          </div>
        }
      />

      {list === null ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>Loading meetings…</div>
        </Card>
      ) : list.length === 0 && !draft ? (
        <EmptyState icon={<FiCalendar size={32} />} title="No meeting notes yet" action={newButton} />
      ) : (
        <MasterDetail
          leftWidth={300}
          master={
            <Card padding="none" style={{ overflow: 'hidden' }}>
              {draft && (
                <MeetingRow
                  title=""
                  meta={dayLabel(draft.date)}
                  active={selected === DRAFT}
                  onClick={() => {}}
                />
              )}
              {groups.map((g) => (
                <div key={g.label}>
                  <div className="mt-group">{g.label}</div>
                  {g.rows.map((m) => (
                    <MeetingRow
                      key={m.name}
                      title={m.title}
                      meta={[dayLabel(m.date), m.participants].filter(Boolean).join(' · ')}
                      snippet={snippetOf(m.excerpt)}
                      active={m.name === selected}
                      onClick={() => open(m.name)}
                    />
                  ))}
                </div>
              ))}
              {q && visible.length === 0 && (
                <div style={{ padding: 'var(--space-3)', fontSize: 'var(--font-size-sm)', color: 'var(--text-muted)' }}>
                  No meetings match "{search.trim()}".
                </div>
              )}
            </Card>
          }
          detail={
            selected ? (
              <MeetingEditor
                key={openKey}
                initialName={selected === DRAFT ? null : selected}
                draft={selected === DRAFT ? draft : null}
                externalMtime={current ? current.mtime : 0}
                canWrite={canWrite}
                onSaved={onSaved}
                onDeleted={onDeleted}
                apiRef={(a) => {
                  editorRef.current = a
                }}
              />
            ) : (
              <Card padding="lg">
                <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>No meeting selected.</div>
              </Card>
            )
          }
        />
      )}
    </div>
  )
}

function MeetingRow({
  title,
  meta,
  snippet,
  active,
  onClick,
}: {
  title: string
  meta: string
  snippet?: string
  active: boolean
  onClick: () => void
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      className={`mt-row${active ? ' is-active' : ''}`}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick()
        }
      }}
    >
      <div className={`mt-row-title${title ? '' : ' is-empty'}`}>{title || 'Untitled meeting'}</div>
      <div className="mt-row-meta">{meta}</div>
      {snippet && <div className="mt-row-meta">{snippet}</div>}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// The open meeting: title, properties and body, autosaved into the repo file
// ────────────────────────────────────────────────────────────────────────────

function MeetingEditor({
  initialName,
  draft,
  externalMtime,
  canWrite,
  onSaved,
  onDeleted,
  apiRef,
}: {
  /** File name of an existing meeting; null for a new one (draft). */
  initialName: string | null
  draft: { date: string; body: string } | null
  /** The list's mtime for this file; a change made elsewhere reloads the page. */
  externalMtime: number
  canWrite: boolean
  onSaved: (m: Meeting, prevName: string | null) => void
  onDeleted: (name: string | null) => void
  apiRef: (a: { flush: () => Promise<void> } | null) => void
}) {
  const blank = { title: '', date: draft ? draft.date : '', timezone: 'JST', participants: '', purpose: '', source: '' }
  const [fields, setFields] = useState<Record<string, string>>(blank)
  const [body, setBody] = useState(draft ? draft.body : '')
  const [docKey, setDocKey] = useState(initialName || `draft-${Date.now()}`)
  const [loaded, setLoaded] = useState(!initialName)
  const [name, setName] = useState<string | null>(initialName)
  const [saving, setSaving] = useState(false)
  const [dirtyUi, setDirtyUi] = useState(false)
  const [savedAt, setSavedAt] = useState('')

  const editorApi = useRef<{ getMarkdown: () => string } | null>(null)
  const nameRef = useRef<string | null>(initialName)
  const fieldsRef = useRef<Record<string, string>>(blank)
  const bodyRef = useRef(draft ? draft.body : '')
  const mtimeRef = useRef(0)
  const dirtyRef = useRef(false)
  const savingRef = useRef<Promise<void> | null>(null)
  const pendingRef = useRef(false)
  const timerRef = useRef<any>(null)
  const titleRef = useRef<HTMLTextAreaElement>(null)

  const apply = (m: Meeting) => {
    const f: Record<string, string> = {}
    for (const k of FIELDS) f[k] = m[k] || ''
    fieldsRef.current = f
    setFields(f)
    bodyRef.current = m.body || ''
    setBody(m.body || '')
    setDocKey(`${m.name}:${m.mtime}`)
    mtimeRef.current = m.mtime
    setLoaded(true)
  }

  // Load an existing meeting, once: a save that creates or renames the file
  // keeps this editor (and the caret) as it is.
  useEffect(() => {
    if (!initialName) return
    let alive = true
    api.getMeeting(initialName).then(
      (m) => alive && apply(m),
      (e) => alive && toast.error(e?.message || 'Could not load the meeting'),
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Changed on disk by someone else (an agent, a git pull): reload when clean.
  useEffect(() => {
    const n = nameRef.current
    if (!n || !externalMtime || !mtimeRef.current || externalMtime === mtimeRef.current) return
    if (dirtyRef.current || savingRef.current) return
    api.getMeeting(n).then(
      (m) => {
        if (m.mtime === mtimeRef.current || dirtyRef.current || savingRef.current) return
        apply(m)
      },
      () => {},
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalMtime])

  const saveNow = useCallback(async (): Promise<void> => {
    if (!canWrite) return
    if (savingRef.current) {
      pendingRef.current = true
      return savingRef.current
    }
    const run = (async () => {
      dirtyRef.current = false
      setSaving(true)
      const prevName = nameRef.current
      const content = editorApi.current ? editorApi.current.getMarkdown() : bodyRef.current
      try {
        const res = await api.saveMeeting({
          ...(prevName ? { name: prevName } : {}),
          ...fieldsRef.current,
          body: content,
        })
        nameRef.current = res.meeting.name
        mtimeRef.current = res.meeting.mtime
        bodyRef.current = content
        setName(res.meeting.name)
        setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
        if (!dirtyRef.current) setDirtyUi(false)
        onSaved(res.meeting, prevName)
      } catch (e: any) {
        dirtyRef.current = true
        setDirtyUi(true)
        toast.error(e?.message || 'Save failed')
      }
    })()
    savingRef.current = run
    try {
      await run
    } finally {
      savingRef.current = null
      setSaving(false)
    }
    if (pendingRef.current) {
      pendingRef.current = false
      if (dirtyRef.current) await saveNow()
    }
  }, [canWrite, onSaved])

  const markDirty = useCallback(() => {
    if (!canWrite) return
    dirtyRef.current = true
    setDirtyUi(true)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => saveNow(), SAVE_DELAY_MS)
  }, [canWrite, saveNow])

  const flush = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (savingRef.current) await savingRef.current
    if (dirtyRef.current) await saveNow()
  }, [saveNow])

  useEffect(() => {
    apiRef({ flush })
    return () => apiRef(null)
  }, [apiRef, flush])

  const setField = (key: string, value: string) => {
    const next = { ...fieldsRef.current, [key]: value }
    fieldsRef.current = next
    setFields(next)
    markDirty()
  }

  // Warn when closing the tab with unsaved changes; save on unmount.
  useEffect(() => {
    const onBeforeUnload = (e: any) => {
      if (dirtyRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      if (timerRef.current) clearTimeout(timerRef.current)
      if (dirtyRef.current) saveNow()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!initialName && canWrite) titleRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const remove = async () => {
    const n = nameRef.current
    if (!n) {
      dirtyRef.current = false
      onDeleted(null)
      return
    }
    const label = fieldsRef.current.title || n
    const ok = await confirm({
      title: 'Delete meeting',
      message: `Delete "${label}"? This removes ${DIR}/${n} from the repo.`,
      confirmLabel: 'Delete',
    })
    if (!ok) return
    if (timerRef.current) clearTimeout(timerRef.current)
    if (savingRef.current) await savingRef.current
    try {
      await api.deleteMeeting(n)
      dirtyRef.current = false
      toast.success('Meeting deleted')
      onDeleted(n)
    } catch (e: any) {
      toast.error(e?.message || 'Delete failed')
    }
  }

  const onKeyDown = (e: any) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      flush()
    }
  }

  const status = saving ? 'Saving…' : dirtyUi ? 'Unsaved changes' : savedAt ? `Saved ${savedAt}` : name ? '' : 'New meeting'

  return (
    <Card padding="lg">
      {!loaded ? (
        <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>Loading meeting…</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div className="mt-topbar">
            <span className="mt-path" title={name ? `${DIR}/${name}` : ''}>
              <FiFileText size={12} /> {name ? `${DIR}/${name}` : `${DIR}/`}
            </span>
            <span className={`mt-status${saving || dirtyUi ? ' is-busy' : ''}`}>{status}</span>
            {canWrite && (
              <Button size="sm" variant="ghost" icon={<FiTrash2 size={13} />} onClick={remove}>
                Delete
              </Button>
            )}
          </div>

          <AutoText
            ref={titleRef}
            className="mt-title"
            value={fields.title}
            onChange={(v) => setField('title', v)}
            onKeyDown={onKeyDown}
            readOnly={!canWrite}
            placeholder="Untitled meeting"
            aria-label="Meeting title"
          />

          <div className="mt-props">
            <PropRow icon={<FiCalendar size={13} />} label="Date">
              <input
                type="date"
                className="mt-input mt-date"
                value={fields.date}
                onChange={(e) => setField('date', e.target.value)}
                onKeyDown={onKeyDown}
                readOnly={!canWrite}
                aria-label="Meeting date"
              />
              <input
                className="mt-input mt-tz"
                value={fields.timezone}
                onChange={(e) => setField('timezone', e.target.value)}
                onKeyDown={onKeyDown}
                readOnly={!canWrite}
                placeholder="Timezone"
                aria-label="Timezone"
              />
            </PropRow>
            <PropRow icon={<FiUsers size={13} />} label="Participants">
              <AutoText
                className="mt-input"
                value={fields.participants}
                onChange={(v) => setField('participants', v)}
                onKeyDown={onKeyDown}
                readOnly={!canWrite}
                placeholder="Empty"
                aria-label="Participants"
              />
            </PropRow>
            <PropRow icon={<FiTarget size={13} />} label="Purpose">
              <AutoText
                className="mt-input"
                value={fields.purpose}
                onChange={(v) => setField('purpose', v)}
                onKeyDown={onKeyDown}
                readOnly={!canWrite}
                placeholder="Empty"
                aria-label="Purpose"
              />
            </PropRow>
            <PropRow icon={<FiExternalLink size={13} />} label="Source notes">
              <AutoText
                className="mt-input"
                value={fields.source}
                onChange={(v) => setField('source', v)}
                onKeyDown={onKeyDown}
                readOnly={!canWrite}
                placeholder="Empty"
                aria-label="Source notes or recording"
              />
              {isUrl(fields.source) && (
                <a className="mt-open" href={fields.source.trim()} target="_blank" rel="noreferrer" title="Open link">
                  <FiExternalLink size={13} />
                </a>
              )}
            </PropRow>
          </div>

          <RichEditor
            docKey={docKey}
            value={body}
            editable={canWrite}
            minHeight={360}
            placeholder="Write the meeting notes."
            onDirty={markDirty}
            onRequestSave={flush}
            apiRef={(a) => {
              editorApi.current = a
            }}
          />
        </div>
      )}
    </Card>
  )
}

/**
 * One-line value that wraps instead of scrolling sideways: a textarea that
 * grows with its text. The repo format keeps each value on one line, so Enter
 * never inserts a newline.
 */
const AutoText = forwardRef(function AutoText(
  { value, onChange, onKeyDown, ...rest }: { value: string; onChange: (v: string) => void; onKeyDown?: (e: any) => void; [k: string]: any },
  outerRef: any,
) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fit = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  }, [])
  useLayoutEffect(fit, [value, fit])
  useEffect(() => {
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [fit])
  return (
    <textarea
      {...rest}
      ref={(el) => {
        ref.current = el
        if (typeof outerRef === 'function') outerRef(el)
        else if (outerRef) outerRef.current = el
      }}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\r?\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.preventDefault()
        onKeyDown?.(e)
      }}
    />
  )
})

function PropRow({ icon, label, children }: { icon: any; label: string; children: any }) {
  return (
    <div className="mt-prop">
      <span className="mt-prop-label">
        {icon}
        {label}
      </span>
      <div className="mt-prop-value">{children}</div>
    </div>
  )
}

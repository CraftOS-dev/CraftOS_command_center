// @ts-nocheck
import { confirm } from '../common/confirm'
/**
 * Growth — content engine.
 *
 *   Pipeline — kanban over the content lifecycle (Idea → Brief → Draft →
 *              Review → Scheduled → Published), with an agent-fed idea
 *              column, a repurposing tree, and engagement metrics on
 *              published pieces (synced from X by the scheduler).
 *   Calendar — month view over the same items, colored by channel.
 */

import { useEffect, useMemo, useState } from 'react'
import {
  FiCornerDownRight,
  FiEye,
  FiHeart,
  FiMessageCircle,
  FiPlus,
  FiRepeat,
  FiTrendingUp,
  FiZap,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, Input, Select, Textarea } from '../ui'
import { DomainTabs } from '../common/DomainTabs'
import { FilterPills } from '../common/FilterPills'
import { FormRow, FormSection } from '../common/FormLayout'
import { PageHeader } from '../common/PageHeader'
import { OwnerSelect } from '../common/OwnerSelect'
import { SlidePanel } from '../common/SlidePanel'
import { StatusBadge } from '../common/StatusBadge'
import { CalendarMonth } from '../viz/CalendarMonth'
import { DnDBoard } from '../viz/DnDBoard'
import { ResearchTab } from './GrowthResearch'
import { SnsTab } from './GrowthSns'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import type { ContentChannel, ContentItem, ContentStatus } from '../../types'
import { canEdit, canLLM } from '../../access'

export function Growth() {
  return (
    <DomainTabs
      title="Growth"
      tabs={[
        { key: 'pipeline', label: 'Pipeline', render: () => <PipelineTab /> },
        { key: 'calendar', label: 'Calendar', render: () => <CalendarTab /> },
        { key: 'research', label: 'Research', render: () => <ResearchTab /> },
        { key: 'sns', label: 'SNS', render: () => <SnsTab /> },
      ]}
    />
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Shared bits
// ────────────────────────────────────────────────────────────────────────────

const CHANNEL_TINT: Record<ContentChannel, string> = {
  blog: '#FF4F18',
  x: '#1D9BF0',
  linkedin: '#0A66C2',
  youtube: '#FF0000',
  newsletter: '#22C55E',
  other: '#737373',
}

const CHANNEL_OPTIONS = [
  { value: 'blog', label: 'Blog' },
  { value: 'x', label: 'X / Twitter' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'newsletter', label: 'Newsletter' },
  { value: 'other', label: 'Other' },
]

const STAGE_COLUMNS: { key: ContentStatus; label: string; tint: string }[] = [
  { key: 'idea', label: 'Idea', tint: '#737373' },
  { key: 'brief', label: 'Brief', tint: '#A855F7' },
  { key: 'draft', label: 'Draft', tint: '#3B82F6' },
  { key: 'review', label: 'Review', tint: '#EAB308' },
  { key: 'scheduled', label: 'Scheduled', tint: '#0EA5E9' },
  { key: 'published', label: 'Published', tint: '#22C55E' },
]

const STATUS_OPTIONS = STAGE_COLUMNS.map((s) => ({ value: s.key, label: s.label }))

const REFRESH_DUE_DAYS = 90

function daysSince(dateStr: string): number | null {
  if (!dateStr) return null
  const t = new Date(dateStr).getTime()
  if (Number.isNaN(t)) return null
  return Math.floor((Date.now() - t) / 86_400_000)
}

function refreshDue(it: ContentItem): boolean {
  if (it.status !== 'published') return false
  const d = daysSince(it.publishDate)
  return d != null && d >= REFRESH_DUE_DAYS
}

function ChannelChip({ channel }: { channel: ContentChannel }) {
  return (
    <span
      style={{
        background: CHANNEL_TINT[channel] || '#737373',
        color: 'white',
        fontSize: 10,
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        padding: '1px 6px',
      }}
    >
      {channel}
    </span>
  )
}

function PerfChips({ it }: { it: ContentItem }) {
  const p = it.performance
  if (!p) return null
  const chip = (icon: React.ReactNode, n: number) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
      {icon}
      {n >= 1000 ? `${(n / 1000).toFixed(1)}k` : n}
    </span>
  )
  return (
    <span style={{ display: 'inline-flex', gap: 8, fontSize: 11, color: 'var(--text-muted)' }}>
      {p.impressions > 0 && chip(<FiEye size={11} />, p.impressions)}
      {chip(<FiHeart size={11} />, p.likes)}
      {chip(<FiMessageCircle size={11} />, p.replies)}
      {chip(<FiRepeat size={11} />, p.reposts)}
    </span>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Pipeline — the content lifecycle board
// ────────────────────────────────────────────────────────────────────────────

function PipelineTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [rows, setRows] = useState<ContentItem[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<ContentItem | null>(null)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<Partial<ContentItem>>({})

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listContent())
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const childCount = useMemo(() => {
    const m = new Map<number, number>()
    rows.forEach((r) => {
      if (r.parentId != null) m.set(r.parentId, (m.get(r.parentId) || 0) + 1)
    })
    return m
  }, [rows])

  const topPerformers = useMemo(
    () =>
      rows
        .filter((r) => r.status === 'published' && r.performance)
        .sort(
          (a, b) =>
            (b.performance!.impressions || b.performance!.likes * 50) -
            (a.performance!.impressions || a.performance!.likes * 50),
        )
        .slice(0, 3),
    [rows],
  )

  const move = async (id: number, _from: ContentStatus, to: ContentStatus) => {
    const prev = rows
    const item = rows.find((r) => r.id === id)
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status: to } : r)))
    try {
      await api.updateContent(id, { status: to } as any)
      await load()
      // Scheduled without a date is invisible on the calendar — fix it now
      if (to === 'scheduled' && item && !item.publishDate) {
        setEditing({ ...item, status: to })
        setForm({ ...item, status: to })
        setAdding(false)
        toast.info('Pick a publish date so it lands on the calendar')
      }
    } catch (e: any) {
      setRows(prev)
      toast.error(e?.message)
    }
  }

  const openItem = (it: ContentItem) => {
    setEditing(it)
    setForm({ ...it })
    setAdding(false)
  }

  const board = rows.map((r) => ({ id: r.id, column: r.status, raw: r }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Content pipeline"
        subtitle="Ideas land on the left (yours or agent-captured), ship out on the right. Published pieces with an X link pick up engagement metrics automatically."
        actions={
          canWrite ? (
            <Button
              icon={<FiPlus size={14} />}
              onClick={() => {
                setEditing(null)
                setForm({ status: 'idea', channel: 'blog' })
                setAdding(true)
              }}
            >
              Add content
            </Button>
          ) : undefined
        }
      />

      {topPerformers.length > 0 && (
        <Card padding="md">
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
              marginBottom: 'var(--space-2)',
            }}
          >
            <FiTrendingUp size={12} />
            Top performers — worth repurposing
          </div>
          {topPerformers.map((it) => (
            <div
              key={it.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 0',
                borderTop: '1px dashed var(--border-secondary)',
                fontSize: 'var(--font-size-sm)',
              }}
            >
              <ChannelChip channel={it.channel} />
              <button
                onClick={() => openItem(it)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-sans)',
                  fontSize: 'var(--font-size-sm)',
                  fontWeight: 600,
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  textAlign: 'left',
                }}
              >
                {it.title}
              </button>
              <PerfChips it={it} />
              {canWrite && (
                <Button size="sm" variant="ghost" icon={<FiRepeat size={12} />} onClick={() => openItem(it)}>
                  Repurpose
                </Button>
              )}
            </div>
          ))}
        </Card>
      )}

      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading…</div>
        </Card>
      ) : (
        <DnDBoard
          columns={STAGE_COLUMNS}
          items={board}
          minColumnWidth={200}
          renderCard={(b) => {
            const it = (b as any).raw as ContentItem
            const kids = childCount.get(it.id) || 0
            const agentSourced = it.source && it.source !== 'manual' && it.source !== 'repurposed'
            return (
              <div
                onClick={(e) => {
                  e.stopPropagation()
                  openItem(it)
                }}
                style={{
                  background: 'var(--bg-tertiary)',
                  border: '1px solid var(--border-secondary)',
                  borderRadius: 0,
                  padding: '8px 10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ChannelChip channel={it.channel} />
                  {it.parentId != null && (
                    <span title="Derived from a pillar piece" style={{ color: 'var(--text-muted)', display: 'inline-flex' }}>
                      <FiCornerDownRight size={11} />
                    </span>
                  )}
                  {refreshDue(it) && (
                    <span
                      title={`Published ${daysSince(it.publishDate)} days ago — consider refreshing`}
                      style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-warning)', textTransform: 'uppercase', marginLeft: 'auto' }}
                    >
                      refresh due
                    </span>
                  )}
                </div>
                <div style={{ fontWeight: 500, fontSize: 'var(--font-size-sm)', marginTop: 5, lineHeight: 1.3 }}>
                  {it.title}
                </div>
                {agentSourced && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4, fontSize: 10, color: 'var(--text-muted)', border: '1px dashed var(--border-secondary)', padding: '0 5px' }}>
                    <FiZap size={9} /> {it.source}
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, fontSize: 11, color: 'var(--text-muted)' }}>
                  <span>{it.publishDate || it.owner || '—'}</span>
                  <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                    {kids > 0 && (
                      <span title={`${kids} derivative(s)`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <FiRepeat size={10} /> {kids}
                      </span>
                    )}
                    <PerfChips it={it} />
                  </span>
                </div>
              </div>
            )
          }}
          onMove={move}
        />
      )}

      <ContentModal
        open={!!editing || adding}
        editing={editing}
        form={form}
        setForm={setForm}
        rows={rows}
        canWrite={canWrite}
        onClose={() => {
          setEditing(null)
          setAdding(false)
        }}
        onChanged={load}
        onOpenItem={openItem}
      />
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Calendar — month view over the same pipeline
// ────────────────────────────────────────────────────────────────────────────

function CalendarTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [rows, setRows] = useState<ContentItem[]>([])
  const [loading, setLoading] = useState(true)
  const [month, setMonth] = useState<string>(new Date().toISOString().slice(0, 7))
  const [channelFilter, setChannelFilter] = useState<string>('all')
  const [editing, setEditing] = useState<ContentItem | null>(null)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<Partial<ContentItem>>({})
  const [dayView, setDayView] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listContent())
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const visible = useMemo(
    () => (channelFilter === 'all' ? rows : rows.filter((r) => r.channel === channelFilter)),
    [rows, channelFilter],
  )
  const itemDate = (it: ContentItem) => it.publishDate || (it.createdAt || '').slice(0, 10)
  const dayItems = useMemo(
    () => (dayView ? visible.filter((r) => itemDate(r) === dayView) : []),
    [dayView, visible],
  )

  const openItem = (it: ContentItem) => {
    setEditing(it)
    setForm({ ...it })
    setAdding(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Calendar"
        subtitle="Every piece shows on the grid: solid pill = publish date set, dashed pill = undated (sits on its creation day). Click a day to schedule, a pill to edit."
        actions={
          <FilterPills
            value={channelFilter}
            onChange={setChannelFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'blog', label: 'Blog' },
              { value: 'x', label: 'X' },
              { value: 'linkedin', label: 'LinkedIn' },
              { value: 'youtube', label: 'YT' },
              { value: 'newsletter', label: 'NL' },
            ]}
          />
        }
      />
      <Card padding="md">
        <CalendarMonth
          month={month}
          items={visible}
          getDate={itemDate}
          onShowMore={(date) => setDayView(date)}
          onChangeMonth={setMonth}
          onPickDate={
            canWrite
              ? (date) => {
                  setEditing(null)
                  setForm({ title: '', publishDate: date, channel: 'blog', status: 'scheduled' })
                  setAdding(true)
                }
              : undefined
          }
          renderItem={(it) => {
            const dated = !!it.publishDate
            return (
              <div
                onClick={(e) => {
                  e.stopPropagation()
                  openItem(it)
                }}
                title={
                  dated
                    ? `${it.channel} · ${it.status} · ${it.title}`
                    : `${it.channel} · ${it.status} · ${it.title} — no publish date yet (shown on its creation day)`
                }
                style={{
                  background: dated ? CHANNEL_TINT[it.channel] : 'transparent',
                  color: dated ? 'white' : 'var(--text-secondary)',
                  border: dated ? 'none' : `1.5px dashed ${CHANNEL_TINT[it.channel]}`,
                  fontSize: 11,
                  padding: dated ? '2px 6px' : '1px 5px',
                  borderRadius: 0,
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  cursor: 'pointer',
                  opacity: it.status === 'published' ? 0.7 : 1,
                }}
              >
                {it.title}
              </div>
            )
          }}
        />
      </Card>
      {loading && rows.length === 0 && <div style={{ color: 'var(--text-muted)' }}>Loading…</div>}

      <SlidePanel
        open={!!dayView}
        onClose={() => setDayView(null)}
        title={dayView ? new Date(dayView).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) : ''}
        subtitle={`${dayItems.length} piece(s) on this day`}
        width={460}
        footer={
          canWrite && dayView ? (
            <Button
              icon={<FiPlus size={14} />}
              onClick={() => {
                const date = dayView
                setDayView(null)
                setEditing(null)
                setForm({ title: '', publishDate: date, channel: 'blog', status: 'scheduled' })
                setAdding(true)
              }}
            >
              Add on this day
            </Button>
          ) : undefined
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {dayItems.map((it) => (
            <button
              key={it.id}
              onClick={() => {
                setDayView(null)
                openItem(it)
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 0',
                borderTop: '1px dashed var(--border-secondary)',
                background: 'transparent',
                border: 'none',
                borderBottom: 'none',
                cursor: 'pointer',
                fontFamily: 'var(--font-sans)',
                fontSize: 'var(--font-size-sm)',
                color: 'var(--text-primary)',
                textAlign: 'left',
                width: '100%',
              }}
            >
              <ChannelChip channel={it.channel} />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>
                {it.title}
              </span>
              <StatusBadge status={it.status} />
            </button>
          ))}
        </div>
      </SlidePanel>

      <ContentModal
        open={!!editing || adding}
        editing={editing}
        form={form}
        setForm={setForm}
        rows={rows}
        canWrite={canWrite}
        onClose={() => {
          setEditing(null)
          setAdding(false)
        }}
        onChanged={load}
        onOpenItem={openItem}
      />
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Shared editor modal — piece details, draft body, repurposing tree
// ────────────────────────────────────────────────────────────────────────────

const REPURPOSE_CHANNELS: ContentChannel[] = ['x', 'linkedin', 'newsletter', 'blog', 'youtube']

function ContentModal({
  open,
  editing,
  form,
  setForm,
  rows,
  canWrite,
  onClose,
  onChanged,
  onOpenItem,
}: {
  open: boolean
  editing: ContentItem | null
  form: Partial<ContentItem>
  setForm: (f: Partial<ContentItem>) => void
  rows: ContentItem[]
  canWrite: boolean
  onClose: () => void
  onChanged: () => Promise<void>
  onOpenItem: (it: ContentItem) => void
}) {
  const [selChannels, setSelChannels] = useState<ContentChannel[]>([])
  const [repurposing, setRepurposing] = useState(false)
  const { user } = useAuth()
  // Repurposing pre-writes drafts with the LLM — operator and above only
  const canRepurpose = canLLM(user)

  useEffect(() => {
    if (open) setSelChannels([])
  }, [open, editing?.id])

  const children = editing ? rows.filter((r) => r.parentId === editing.id) : []
  const parent = editing?.parentId != null ? rows.find((r) => r.id === editing.parentId) : null

  const submit = async () => {
    if (!form.title?.trim()) return void toast.error('Title required')
    try {
      if (editing) await api.updateContent(editing.id, form)
      else await api.createContent(form)
      toast.success(editing ? 'Saved' : 'Added to pipeline')
      onClose()
      await onChanged()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const repurpose = async () => {
    if (!editing || selChannels.length === 0) return
    setRepurposing(true)
    try {
      const res = await api.repurposeContent(editing.id, selChannels)
      toast.success(
        res.llm
          ? `Drafted ${res.created.length} channel version(s)`
          : `Created ${res.created.length} placeholder draft(s) — LLM offline`,
      )
      setSelChannels([])
      await onChanged()
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setRepurposing(false)
    }
  }

  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      width={640}
      title={editing ? 'Edit content' : 'Add content'}
      subtitle={
        editing?.source && editing.source !== 'manual'
          ? `Source: ${editing.source}`
          : 'One entry per piece of content, tracked through the pipeline.'
      }
      footer={
        <>
          {editing && canWrite && (
            <Button
              variant="ghost"
              onClick={async () => {
                if (!editing) return
                if (!await confirm(`Delete "${editing.title}"?`)) return
                await api.deleteContent(editing.id)
                onClose()
                await onChanged()
              }}
            >
              Delete
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {canWrite && <Button onClick={submit}>{editing ? 'Save' : 'Add'}</Button>}
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
        <FormSection title="Piece">
          <Input
            label="Title"
            required
            value={form.title ?? ''}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            autoFocus={!editing}
            placeholder="e.g. Launch post: Living UI marketplace"
          />
          <FormRow>
            <Select
              label="Channel"
              value={form.channel ?? 'blog'}
              options={CHANNEL_OPTIONS}
              onChange={(e) => setForm({ ...form, channel: e.target.value as any })}
            />
            <Select
              label="Stage"
              value={form.status ?? 'idea'}
              options={STATUS_OPTIONS}
              onChange={(e) => setForm({ ...form, status: e.target.value as any })}
            />
          </FormRow>
          <FormRow>
            <Input
              label="Publish date"
              type="date"
              value={form.publishDate ?? ''}
              onChange={(e) => setForm({ ...form, publishDate: e.target.value })}
            />
            <OwnerSelect
              value={form.owner ?? ''}
              onChange={(owner) => setForm({ ...form, owner })}
              hint="Who writes it?"
            />
          </FormRow>
        </FormSection>

        <FormSection title="Content">
          <Textarea
            label="Draft body"
            rows={7}
            value={form.body ?? ''}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
            placeholder="The working draft lives here — repurposing uses it as source material"
          />
          <Textarea
            label="Summary"
            rows={2}
            value={form.summary ?? ''}
            onChange={(e) => setForm({ ...form, summary: e.target.value })}
            placeholder="One-paragraph gist; used by the daily digest"
          />
          <Input
            label="URL"
            value={form.url ?? ''}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
            placeholder="https://…"
            hint="Once published. X/Twitter links get engagement metrics synced hourly"
          />
        </FormSection>

        {editing && (parent || children.length > 0 || canWrite) && (
          <FormSection
            title="Repurpose"
            hint="Spawn channel-specific drafts from this piece — the LLM pre-writes each one from the body above."
          >
            {parent && (
              <button
                onClick={() => onOpenItem(parent)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  color: 'var(--text-secondary)',
                  fontFamily: 'var(--font-sans)',
                  fontSize: 'var(--font-size-xs)',
                }}
              >
                <FiCornerDownRight size={12} style={{ transform: 'rotate(180deg)' }} />
                Derived from: <strong style={{ color: 'var(--text-primary)' }}>{parent.title}</strong>
              </button>
            )}

            {canWrite && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {REPURPOSE_CHANNELS.filter((c) => c !== editing.channel).map((c) => {
                  const on = selChannels.includes(c)
                  return (
                    <button
                      key={c}
                      onClick={() =>
                        setSelChannels(on ? selChannels.filter((x) => x !== c) : [...selChannels, c])
                      }
                      style={{
                        padding: '3px 10px',
                        fontSize: 'var(--font-size-xs)',
                        fontFamily: 'var(--font-sans)',
                        fontWeight: 600,
                        border: `1px solid ${on ? CHANNEL_TINT[c] : 'var(--border-primary)'}`,
                        background: on ? CHANNEL_TINT[c] : 'transparent',
                        color: on ? 'white' : 'var(--text-secondary)',
                        cursor: 'pointer',
                        transition: 'var(--transition-fast)',
                      }}
                    >
                      {c}
                    </button>
                  )
                })}
                <span title={canRepurpose ? undefined : 'Requires operator role — drafting uses the LLM'}>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<FiRepeat size={12} />}
                    loading={repurposing}
                    disabled={selChannels.length === 0 || !canRepurpose}
                    onClick={repurpose}
                  >
                    Generate drafts
                  </Button>
                </span>
              </div>
            )}

            {children.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {children.map((c) => (
                  <div
                    key={c.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '5px 0',
                      borderTop: '1px dashed var(--border-secondary)',
                      fontSize: 'var(--font-size-sm)',
                    }}
                  >
                    <ChannelChip channel={c.channel} />
                    <button
                      onClick={() => onOpenItem(c)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        color: 'var(--text-primary)',
                        fontFamily: 'var(--font-sans)',
                        fontSize: 'var(--font-size-sm)',
                        flex: 1,
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        textAlign: 'left',
                      }}
                    >
                      {c.title}
                    </button>
                    <StatusBadge status={c.status} />
                  </div>
                ))}
              </div>
            )}
          </FormSection>
        )}
      </div>
    </SlidePanel>
  )
}

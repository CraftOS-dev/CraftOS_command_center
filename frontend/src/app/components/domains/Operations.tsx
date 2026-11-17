// @ts-nocheck
import { confirm } from '../common/confirm'
import { useEffect, useMemo, useState } from 'react'
import {
  FiBarChart2,
  FiCalendar,
  FiCheck,
  FiCheckSquare,
  FiCloud,
  FiExternalLink,
  FiLifeBuoy,
  FiPlus,
  FiSearch,
  FiShield,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, EmptyState, Input, Select, Textarea } from '../ui'
import { DomainTabs } from '../common/DomainTabs'
import { FilterPills } from '../common/FilterPills'
import { PageHeader } from '../common/PageHeader'
import { OwnerSelect } from '../common/OwnerSelect'
import { SlidePanel } from '../common/SlidePanel'
import { FormRow } from '../common/FormLayout'
import { StatusBadge } from '../common/StatusBadge'
import { AttachmentBadges, AttachmentsEditor } from '../common/Attachments'
import { OpsTaskBoard } from '../viz/OpsSnapshotBoard'
import { MeetingsTab } from './OperationsMeetings'
import { MetricsTab } from './OperationsMetrics'
import { usePresentation } from '../../presentation'
import { ProgressRing } from '../../charts'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import type {
  ComplianceItem,
  ComplianceStatus,
  GdriveDataRoomItem,
  OpsTask,
  OpsTaskPriority,
  OpsTaskStatus,
  SupportCase,
} from '../../types'
import { canEdit } from '../../access'

export function Operations() {
  const { on: presenting } = usePresentation()
  return (
    <DomainTabs
      title="Operations"
      tabs={[
        { key: 'todos', label: 'Todo list', render: () => <OpsTasksTab /> },
        { key: 'compliance', label: 'Compliance', render: () => <ComplianceTab /> },
        { key: 'dataroom', label: 'Data room (Gdrive)', render: () => <DataRoomTab /> },
        { key: 'metrics', label: 'Metrics / KPIs', render: () => <MetricsTab /> },
        { key: 'support', label: 'Customer support', render: () => <SupportTab /> },
        { key: 'meetings', label: 'Meetings', render: () => <MeetingsTab /> },
      ].filter((t) => !(presenting && t.key === 'dataroom'))}
    />
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Compliance — category progress rings + checklist
// ────────────────────────────────────────────────────────────────────────────

function ComplianceTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [rows, setRows] = useState<ComplianceItem[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<ComplianceItem | null>(null)
  const [form, setForm] = useState<Partial<ComplianceItem>>({})

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listCompliance())
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const categories = useMemo(() => Array.from(new Set(rows.map((r) => r.category || 'general'))), [rows])
  const byCat: Record<string, ComplianceItem[]> = {}
  rows.forEach((r) => {
    ;(byCat[r.category || 'general'] ||= []).push(r)
  })
  const ringPct = (cat: string) => {
    const arr = byCat[cat] || []
    if (arr.length === 0) return 0
    const done = arr.filter((i) => i.status === 'done').length
    return Math.round((done / arr.length) * 100)
  }
  const overall = rows.length === 0 ? 0 : Math.round((rows.filter((r) => r.status === 'done').length / rows.length) * 100)

  const toggle = async (item: ComplianceItem) => {
    const next: ComplianceStatus = item.status === 'done' ? 'todo' : 'done'
    try {
      await api.updateCompliance(item.id, { status: next } as any)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const submit = async () => {
    if (!form.name?.trim()) return toast.error('Name required')
    try {
      if (editing) await api.updateCompliance(editing.id, form)
      else await api.createCompliance(form)
      setEditing(null)
      setForm({})
      await load()
      toast.success(editing ? 'Updated' : 'Added')
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Compliance"
        subtitle="Categories at a glance. Toggle an item by clicking its circle."
        actions={
          canWrite ? (
            <Button
              size="sm"
              icon={<FiPlus size={14} />}
              onClick={() => {
                setEditing(null)
                setForm({ name: '', category: categories[0] || 'general', status: 'todo' })
              }}
            >
              Add item
            </Button>
          ) : undefined
        }
      />
      {canWrite && form.name !== undefined && !editing && (
        <Card padding="md">
          <div style={{ display: 'grid', gap: 'var(--space-2)', gridTemplateColumns: '2fr 1fr 1fr auto' }}>
            <Input label="Item" required value={form.name ?? ''} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Enable MFA for all admins" autoFocus />
            <Input label="Category" value={form.category ?? ''} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="security / privacy / legal" />
            <Input label="Due" type="date" value={form.dueDate ?? ''} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            <div style={{ display: 'flex', gap: 6, alignItems: 'end' }}>
              <Button onClick={submit}>Add</Button>
              <Button variant="ghost" onClick={() => setForm({})}>Cancel</Button>
            </div>
          </div>
        </Card>
      )}

      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState icon={<FiShield size={32} />} title="No compliance items" message="Add SOC2-lite / GDPR / vendor review items to track them here." />
      ) : (
        <>
          <Card padding="md">
            <div style={{ display: 'flex', gap: 'var(--space-4)', alignItems: 'center', flexWrap: 'wrap' }}>
              <ProgressRing pct={overall} size={88} thickness={10} label={`${overall}%`} sublabel={`${rows.length} item(s)`} />
              {categories.map((cat) => (
                <ProgressRing key={cat} pct={ringPct(cat)} size={72} thickness={8} label={`${ringPct(cat)}%`} sublabel={cat} />
              ))}
            </div>
          </Card>
          {categories.map((cat) => (
            <Card key={cat} padding="md">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>{cat}</div>
                <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                  {byCat[cat].filter((i) => i.status === 'done').length} / {byCat[cat].length}
                </span>
              </div>
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column' }}>
                {byCat[cat].map((it) => (
                  <div
                    key={it.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '24px 1fr 120px 100px 100px auto',
                      gap: 'var(--space-2)',
                      alignItems: 'center',
                      padding: '6px 0',
                      borderTop: '1px dashed var(--border-secondary)',
                      fontSize: 'var(--font-size-sm)',
                    }}
                  >
                    <button
                      onClick={() => canWrite && toggle(it)}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        border: it.status === 'done' ? 'none' : '2px solid var(--text-muted)',
                        background: it.status === 'done' ? 'var(--color-success)' : 'transparent',
                        color: 'white',
                        cursor: canWrite ? 'pointer' : 'default',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 0,
                      }}
                    >
                      {it.status === 'done' && <FiCheck size={11} />}
                    </button>
                    <span style={{ textDecoration: it.status === 'done' ? 'line-through' : 'none', color: it.status === 'done' ? 'var(--text-muted)' : 'var(--text-primary)' }}>{it.name}</span>
                    <span style={{ color: 'var(--text-muted)' }}>{it.dueDate || ''}</span>
                    <span style={{ color: 'var(--text-muted)' }}>{it.owner || ''}</span>
                    <StatusBadge status={it.status} />
                    {canWrite && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditing(it)
                          setForm({ ...it })
                        }}
                      >
                        Edit
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </>
      )}

      <SlidePanel
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? `Edit ${editing.name}` : 'Compliance item'}
        subtitle="Check it off from the list; track owner and due date here."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={async () => {
                if (!editing) return
                if (!await confirm('Delete item?')) return
                await api.deleteCompliance(editing.id)
                setEditing(null)
                await load()
              }}
            >
              Delete
            </Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={submit}>Save</Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <Input label="Item" required value={form.name ?? ''} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Enable MFA for all admins" />
          <Input
            label="Category"
            value={form.category ?? ''}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            placeholder="security / privacy / legal / vendor"
            hint="Free text — items group by category on the page"
          />
          <FormRow>
            <Select
              label="Status"
              value={form.status ?? 'todo'}
              options={[
                { value: 'todo', label: 'Todo' },
                { value: 'in_progress', label: 'In progress' },
                { value: 'done', label: 'Done' },
                { value: 'blocked', label: 'Blocked' },
                { value: 'na', label: 'N/A' },
              ]}
              onChange={(e) => setForm({ ...form, status: e.target.value as any })}
            />
            <Input label="Due" type="date" value={form.dueDate ?? ''} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            <OwnerSelect value={form.owner ?? ''} onChange={(owner) => setForm({ ...form, owner })} />
          </FormRow>
          <Textarea label="Notes" rows={3} value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Evidence links, auditor context, blockers…" />
        </div>
      </SlidePanel>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Data room — list with file-type icons
// ────────────────────────────────────────────────────────────────────────────

function DataRoomTab() {
  const [rows, setRows] = useState<GdriveDataRoomItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listDataRoom())
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const visible = rows
    .filter((r) => !search.trim() || r.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (a.modifiedAt < b.modifiedAt ? 1 : -1))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader title="Data room" subtitle="Mirror of the configured Gdrive folder. Click to open in Gdrive." />
      <div style={{ position: 'relative', maxWidth: 360 }}>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search files…" style={{ paddingLeft: 30 }} />
        <FiSearch size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)', pointerEvents: 'none' }} />
      </div>
      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading…</div>
        </Card>
      ) : visible.length === 0 ? (
        <EmptyState icon={<FiCloud size={32} />} title="Nothing in the data room" message="Configure gdrive_data_room_folder_id in Settings, then wait a sync." />
      ) : (
        <Card padding="none">
          {visible.map((f) => (
            <div
              key={f.id}
              onClick={() => f.webViewLink && window.open(f.webViewLink, '_blank', 'noopener')}
              style={{
                display: 'grid',
                gridTemplateColumns: '32px 1fr 160px 110px 90px auto',
                gap: 'var(--space-2)',
                alignItems: 'center',
                padding: '10px var(--space-4)',
                borderTop: '1px solid var(--border-secondary)',
                cursor: f.webViewLink ? 'pointer' : 'default',
                fontSize: 'var(--font-size-sm)',
              }}
            >
              <FileGlyph mime={f.mimeType} />
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</span>
              <span style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)' }}>{shortMime(f.mimeType)}</span>
              <span style={{ color: 'var(--text-muted)' }}>{(f.modifiedAt || '').slice(0, 10)}</span>
              <span>{f.sizeBytes ? `${Math.round(f.sizeBytes / 1024)} KB` : '—'}</span>
              {f.webViewLink && <FiExternalLink size={13} style={{ color: 'var(--text-muted)' }} />}
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}

function FileGlyph({ mime }: { mime: string }) {
  const m = mime || ''
  const tint = m.includes('spreadsheet')
    ? '#22C55E'
    : m.includes('document')
    ? '#3B82F6'
    : m.includes('pdf')
    ? '#EF4444'
    : m.includes('image')
    ? '#A855F7'
    : m.includes('folder')
    ? '#EAB308'
    : 'var(--text-muted)'
  return (
    <div
      style={{
        width: 24,
        height: 24,
        borderRadius: 0,
        background: tint,
        opacity: 0.9,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'white',
        fontSize: 10,
        fontWeight: 700,
      }}
    >
      {m.includes('folder') ? '/' : m.split('/').pop()?.slice(0, 2).toUpperCase() || '·'}
    </div>
  )
}

function shortMime(m: string) {
  if (!m) return '—'
  if (m.includes('spreadsheet')) return 'Sheet'
  if (m.includes('document')) return 'Doc'
  if (m.includes('pdf')) return 'PDF'
  if (m.includes('image')) return 'Image'
  if (m.includes('folder')) return 'Folder'
  return m.split('/').pop() || m
}

// ────────────────────────────────────────────────────────────────────────────
// Customer support — mirror of operations/customer-support/cases.xlsx
// ────────────────────────────────────────────────────────────────────────────

const CASE_STATUSES = ['open', 'in_progress', 'waiting', 'closed']

function SupportTab() {
  const [rows, setRows] = useState<SupportCase[]>([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState('all')
  const [editing, setEditing] = useState<SupportCase | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState<any>({})
  const [saving, setSaving] = useState(false)

  const load = async () => {
    try {
      setRows(await api.listSupportCases())
    } catch {
      /* empty state below */
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const statuses = useMemo(() => {
    const c: Record<string, number> = {}
    rows.forEach((r) => {
      const s = r.status || 'open'
      c[s] = (c[s] || 0) + 1
    })
    return Object.keys(c).sort().map((s) => ({ value: s, label: s, count: c[s] }))
  }, [rows])

  const visible = rows.filter((r) => status === 'all' || (r.status || 'open') === status)

  const openCreate = () => {
    setEditing(null)
    setForm({ problem: '', product: 'CraftBot Live', accountId: '', priority: 'P2', owner: '', status: 'open', nextAction: '', dueDate: '', resolution: '' })
    setCreating(true)
  }
  const openEdit = (r: SupportCase) => {
    setCreating(false)
    setForm({ problem: r.problem, product: r.product, accountId: r.accountId, priority: r.priority, owner: r.owner, status: r.status || 'open', nextAction: r.nextAction, dueDate: r.dueDate, resolution: r.resolution })
    setEditing(r)
  }

  const submit = async () => {
    if (!String(form.problem || '').trim()) return toast.error('Problem description required')
    setSaving(true)
    try {
      if (editing) {
        const res = await api.updateSupportCase(editing.id, form)
        toast.success(res.changed > 0 ? `Saved to ${res.file}` : 'No changes to save')
      } else {
        const res = await api.createSupportCase(form)
        toast.success(`Ticket ${res.id} added to ${res.file}`)
      }
      setEditing(null)
      setCreating(false)
      await load()
    } catch (e: any) {
      toast.error(e?.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const removeCase = async () => {
    if (!editing) return
    if (!await confirm(`Delete ticket ${editing.caseId}? This removes the row from cases.xlsx.`)) return
    try {
      await api.deleteSupportCase(editing.id)
      toast.success(`${editing.caseId} deleted`)
      setEditing(null)
      await load()
    } catch (e: any) {
      toast.error(e?.message || 'Delete failed')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Customer support"
        subtitle="Tickets live in operations/customer-support/cases.xlsx — edits here write into the workbook."
        actions={
          <Button size="sm" icon={<FiPlus size={14} />} onClick={openCreate}>
            New ticket
          </Button>
        }
      />
      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<FiLifeBuoy size={32} />}
          title="No support cases"
          message="Open the first ticket with “New ticket” — it is written straight into cases.xlsx."
          action={
            <Button size="sm" icon={<FiPlus size={14} />} onClick={openCreate}>
              New ticket
            </Button>
          }
        />
      ) : (
        <>
          <FilterPills options={[{ value: 'all', label: 'All', count: rows.length }, ...statuses]} value={status} onChange={setStatus} />
          <Card padding="none">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
                <thead>
                  <tr style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)' }}>
                    {['ID', 'Product', 'Reported', 'Problem', 'Priority', 'Status', 'Owner', 'Next action', 'Due'].map((h) => (
                      <th key={h} style={{ textAlign: 'left', padding: '8px var(--space-3)', whiteSpace: 'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => (
                    <tr key={r.id} onClick={() => openEdit(r)} style={{ borderTop: '1px solid var(--border-secondary)', cursor: 'pointer' }}>
                      <td style={{ padding: '8px var(--space-3)', fontFamily: 'var(--font-mono)', fontSize: 'var(--font-size-xs)' }}>{r.caseId}</td>
                      <td style={{ padding: '8px var(--space-3)', color: 'var(--text-muted)' }}>{r.product}</td>
                      <td style={{ padding: '8px var(--space-3)', color: 'var(--text-muted)' }}>{r.reportedDate}</td>
                      <td style={{ padding: '8px var(--space-3)', maxWidth: 340, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.problem}</td>
                      <td style={{ padding: '8px var(--space-3)', color: 'var(--text-muted)' }}>{r.priority}</td>
                      <td style={{ padding: '8px var(--space-3)' }}><StatusBadge status={r.status || 'open'} /></td>
                      <td style={{ padding: '8px var(--space-3)', color: 'var(--text-muted)' }}>{r.owner}</td>
                      <td style={{ padding: '8px var(--space-3)', color: 'var(--text-muted)', maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.nextAction}</td>
                      <td style={{ padding: '8px var(--space-3)', color: 'var(--text-muted)' }}>{r.dueDate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <SlidePanel
        open={creating || !!editing}
        onClose={() => {
          setCreating(false)
          setEditing(null)
        }}
        title={editing ? `Ticket ${editing.caseId}` : 'New ticket'}
        subtitle="Writes straight into operations/customer-support/cases.xlsx"
        footer={
          <>
            {editing && (
              <Button variant="ghost" onClick={removeCase}>
                Delete
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => {
                setCreating(false)
                setEditing(null)
              }}
            >
              Cancel
            </Button>
            <Button onClick={submit} loading={saving}>
              {editing ? 'Save to workbook' : 'Create ticket'}
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <Textarea
            label="Problem"
            required
            rows={3}
            value={form.problem ?? ''}
            onChange={(e) => setForm({ ...form, problem: e.target.value })}
            placeholder="What is the customer reporting?"
          />
          <FormRow>
            <Input label="Product" value={form.product ?? ''} onChange={(e) => setForm({ ...form, product: e.target.value })} />
            <Input label="Account ID" value={form.accountId ?? ''} onChange={(e) => setForm({ ...form, accountId: e.target.value })} />
          </FormRow>
          <FormRow>
            <Select
              label="Priority"
              value={form.priority ?? 'P2'}
              options={[{ value: 'P1', label: 'P1 — urgent' }, { value: 'P2', label: 'P2 — normal' }, { value: 'P3', label: 'P3 — low' }]}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            />
            <Select
              label="Status"
              value={form.status ?? 'open'}
              options={CASE_STATUSES.map((s) => ({ value: s, label: s.replace('_', ' ') }))}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            />
            <Input label="Owner" value={form.owner ?? ''} onChange={(e) => setForm({ ...form, owner: e.target.value })} />
          </FormRow>
          <FormRow>
            <Input label="Next action" value={form.nextAction ?? ''} onChange={(e) => setForm({ ...form, nextAction: e.target.value })} />
            <Input label="Due date" type="date" value={form.dueDate ?? ''} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          </FormRow>
          <Textarea label="Resolution" rows={2} value={form.resolution ?? ''} onChange={(e) => setForm({ ...form, resolution: e.target.value })} placeholder="Filled when the ticket is resolved" />
        </div>
      </SlidePanel>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Todo list: company-operations task board, modeled on the Product Sprint
// board but app-native (no product scope, no story points). Drag cards across
// columns; each task carries a priority, owner, due date and attachments.
// ────────────────────────────────────────────────────────────────────────────

const OPS_COLUMNS: { key: OpsTaskStatus; label: string; tint: string }[] = [
  { key: 'todo', label: 'Todo', tint: '#737373' },
  { key: 'doing', label: 'Doing', tint: '#3B82F6' },
  { key: 'review', label: 'Review', tint: '#EAB308' },
  { key: 'done', label: 'Done', tint: '#22C55E' },
]

const OPS_PRIORITIES: { key: OpsTaskPriority; label: string; tint: string }[] = [
  { key: 'high', label: 'High', tint: '#EF4444' },
  { key: 'medium', label: 'Medium', tint: '#F59E0B' },
  { key: 'low', label: 'Low', tint: '#3B82F6' },
]
const opsPriorityTint = (p: string) => OPS_PRIORITIES.find((x) => x.key === p)?.tint || 'var(--text-muted)'

function opsDueMeta(dueDate: string, status: OpsTaskStatus): { label: string; overdue: boolean } | null {
  if (!dueDate) return null
  const due = new Date(`${dueDate}T00:00:00`)
  if (isNaN(due.getTime())) return { label: dueDate, overdue: false }
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000)
  const overdue = days < 0 && status !== 'done'
  let label = dueDate
  if (status !== 'done') {
    if (days === 0) label = 'due today'
    else if (days === 1) label = 'due tomorrow'
    else if (days < 0) label = `${Math.abs(days)}d overdue`
    else if (days <= 7) label = `in ${days}d`
  }
  return { label, overdue }
}

export function OpsTasksTab({ snapshot = false, onSeeMore }: { snapshot?: boolean; onSeeMore?: () => void } = {}) {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [items, setItems] = useState<OpsTask[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<OpsTask | null>(null)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<Partial<OpsTask>>({})
  const [search, setSearch] = useState('')
  const [ownerFilter, setOwnerFilter] = useState('all')
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const tasks = await api.listOpsTasks()
      setItems(tasks.sort((a, b) => (a.orderIdx || 0) - (b.orderIdx || 0) || String(a.id).localeCompare(String(b.id))))
      setLoadError('')
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load tasks')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
    const refresh = () => load()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  const owners = useMemo(
    () => Array.from(new Set(items.map((i) => i.owner).filter(Boolean))).sort(),
    [items],
  )
  const q = search.trim().toLowerCase()
  const visible = items.filter(
    (it) =>
      (ownerFilter === 'all' || it.owner === ownerFilter) &&
      (!q || `${it.title} ${it.description}`.toLowerCase().includes(q)),
  )

  const stats = useMemo(() => {
    const counts: Record<OpsTaskStatus, number> = { todo: 0, doing: 0, review: 0, done: 0 }
    items.forEach((it) => {
      counts[it.status] = (counts[it.status] || 0) + 1
    })
    const total = counts.todo + counts.doing + counts.review + counts.done
    const open = total - counts.done
    const overdue = items.filter((it) => opsDueMeta(it.dueDate, it.status)?.overdue).length
    return { counts, total, open, overdue }
  }, [items])

  const pct = stats.total > 0 ? Math.round((stats.counts.done / stats.total) * 100) : 0

  const reorder = async (id: string | number, to: OpsTaskStatus, beforeId: string | number | null) => {
    if (!canWrite || saving) return
    const target = items.find(x => String(x.id) === String(id))
    if (!target) return
    const destination = items.filter(x => x.status === to && String(x.id) !== String(id))
    const index = beforeId == null ? destination.length : destination.findIndex(x => String(x.id) === String(beforeId))
    const at = index < 0 ? destination.length : index
    const previous = destination[at - 1]?.orderIdx
    const next = destination[at]?.orderIdx
    const orderIdx = previous == null ? (next == null ? 0 : next - 1) : next == null ? previous + 1 : (previous + next) / 2
    setSaving(true)
    try {
      // Usually one write; normalize just the target column only when ranks collide.
      if ((previous != null && next != null && next - previous < 0.000001) || !Number.isFinite(orderIdx)) {
        destination.splice(at, 0, target)
        for (const [i, task] of destination.entries()) await api.updateOpsTask(task.id, { status: to, orderIdx: i * 10 })
      } else await api.updateOpsTask(target.id, { status: to, orderIdx })
      await load()
      toast.success('Task moved')
    } catch (e: any) {
      await load()
      toast.error(e?.message || 'Move failed. Please retry.')
    } finally { setSaving(false) }
  }

  const submit = async () => {
    if (!canWrite || saving) return
    if (!form.title?.trim()) {
      toast.error('Title required')
      return
    }
    try {
      setSaving(true)
      const fields = { title: form.title.trim(), description: form.description ?? '', status: form.status ?? 'todo', priority: form.priority ?? 'medium', owner: form.owner ?? '', dueDate: form.dueDate ?? '', attachments: form.attachments ?? [] }
      if (editing) await api.updateOpsTask(editing.id, fields as any)
      else await api.createOpsTask(form as any)
      setEditing(null)
      setAdding(false)
      await load()
      toast.success(editing ? 'Saved' : 'Task added')
    } catch (e: any) {
      toast.error(e?.message || 'Save failed. Please retry.')
    } finally { setSaving(false) }
  }

  const board = visible.map((it) => ({ id: it.id, column: it.status, raw: it }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      {snapshot ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'start', flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 13, letterSpacing: 0.8, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 8 }}><FiCheckSquare size={15} /> Operations · Todo list</h2>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{stats.open} open · {stats.counts.done} done · {stats.total} total. Showing up to 3 per column.</p>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>Click to edit. Drag any card to move or reorder.</p>
          </div>
          <Button variant="secondary" size="sm" onClick={onSeeMore}>See more →</Button>
        </div>
      ) : <PageHeader
        title="Todo list"
        subtitle="Company-operations tasks. Click to edit. Drag any card to move or reorder."
        actions={
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <FiSearch size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tasks…"
                style={{ paddingLeft: 30, width: 200 }}
              />
            </div>
            {owners.length > 0 && (
              <Select
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value)}
                options={[{ value: 'all', label: 'All owners' }, ...owners.map((o) => ({ value: o, label: o }))]}
                style={{ width: 150 }}
              />
            )}
            {canWrite && (
              <Button
                icon={<FiPlus size={14} />}
                onClick={() => {
                  setEditing(null)
                  setForm({ status: 'todo', priority: 'medium' })
                  setAdding(true)
                }}
              >
                Add task
              </Button>
            )}
          </div>
        }
      />}

      {/* Progress strip */}
      {!snapshot && <Card padding="md">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 'var(--space-4)', flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
              Completed
            </div>
            <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.1, marginTop: 2 }}>{pct}%</div>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 2 }}>
              {stats.counts.done} of {stats.total} done · {stats.open} open
              {stats.overdue > 0 && (
                <span style={{ color: 'var(--color-danger)', fontWeight: 700 }}> · {stats.overdue} overdue</span>
              )}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', height: 10, gap: 2, background: 'var(--bg-tertiary)', overflow: 'hidden', marginTop: 12 }}>
          {OPS_COLUMNS.map((c) => {
            const w = stats.total ? (stats.counts[c.key] / stats.total) * 100 : 0
            if (w === 0) return null
            return <div key={c.key} style={{ width: `${w}%`, background: c.tint }} title={`${c.label}: ${stats.counts[c.key]}`} />
          })}
        </div>
        <div style={{ display: 'flex', gap: 14, marginTop: 6, fontSize: 11, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
          {OPS_COLUMNS.map((c) => (
            <span key={c.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, background: c.tint }} />
              {c.label} {stats.counts[c.key]}
            </span>
          ))}
        </div>
      </Card>}

      {loadError && <div role="alert" style={{ color: 'var(--color-error)', fontSize: 13 }}>{loadError} <Button variant="ghost" size="sm" onClick={load}>Retry</Button></div>}
      {loading && items.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading…</div>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<FiCheckSquare size={32} />}
          title="No tasks yet"
          message="Add the first operations task: renewals, filings, vendor follow-ups, onboarding, anything the company needs to get done."
          action={
            canWrite ? (
              <Button
                size="sm"
                icon={<FiPlus size={14} />}
                onClick={() => {
                  setEditing(null)
                  setForm({ status: 'todo', priority: 'medium' })
                  setAdding(true)
                }}
              >
                Add task
              </Button>
            ) : undefined
          }
        />
      ) : (
        <OpsTaskBoard
          columns={OPS_COLUMNS}
          limitPerColumn={snapshot ? 3 : undefined}
          onEdit={(it) => { const task = it.raw as OpsTask; setEditing(task); setForm({ ...task }) }}
          onReorder={reorder}
          onSeeMore={onSeeMore}
          disabled={!canWrite || saving}
          items={board}
          renderColumnHeader={(col, count) => (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, background: col.tint }} />
                {col.label}
              </span>
              <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{count}</span>
            </div>
          )}
          renderCard={(it) => {
            const r = (it as any).raw as OpsTask
            const due = opsDueMeta(r.dueDate, r.status)
            return (
              <div
                style={{
                  background: 'var(--bg-tertiary)',
                  border: '1px solid var(--border-secondary)',
                  borderRadius: 0,
                  padding: '8px 10px',
                  overflowWrap: 'anywhere',
                  minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <span
                    title={`${r.priority} priority`}
                    style={{ width: 7, height: 7, borderRadius: '50%', background: opsPriorityTint(r.priority), flexShrink: 0 }}
                  />
                  <span style={{ fontWeight: 500, fontSize: 'var(--font-size-sm)', lineHeight: 1.3 }}>{r.title}</span>
                </div>
                {r.description && (
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {r.description}
                  </div>
                )}
                <AttachmentBadges attachments={r.attachments} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
                  {r.owner ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-muted)', minWidth: 0 }}>
                      <span
                        aria-hidden
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          background: 'var(--bg-primary)',
                          border: '1px solid var(--border-primary)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 9,
                          fontWeight: 700,
                          color: 'var(--text-secondary)',
                          flexShrink: 0,
                        }}
                      >
                        {r.owner.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                      </span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.owner}</span>
                    </span>
                  ) : (
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Unassigned</span>
                  )}
                  {due && (
                    <span
                      style={{
                        marginLeft: 'auto',
                        fontSize: 11,
                        fontWeight: due.overdue ? 700 : 400,
                        color: due.overdue ? 'var(--color-danger)' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <FiCalendar size={11} /> {due.label}
                    </span>
                  )}
                </div>
              </div>
            )
          }}
        />
      )}

      <SlidePanel
        open={!!editing || adding}
        onClose={() => {
          setEditing(null)
          setAdding(false)
        }}
        title={editing ? `Edit "${editing.title}"` : 'Add task'}
        subtitle={
          editing
            ? 'Cards move across the board; edit the details here.'
            : 'New tasks land in Todo unless you pick another column.'
        }
        footer={
          <>
            {editing && canWrite && !snapshot && (
              <Button
                variant="ghost"
                onClick={async () => {
                  if (!editing) return
                  if (!await confirm(`Delete "${editing.title}"?`)) return
                  await api.deleteOpsTask(editing.id)
                  setEditing(null)
                  await load()
                }}
              >
                Delete
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => {
                setEditing(null)
                setAdding(false)
              }}
            >
              Cancel
            </Button>
            {canWrite && <Button loading={saving} onClick={submit}>{editing ? 'Save' : 'Add task'}</Button>}
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <Input
            label="Title"
            required
            value={form.title ?? ''}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g. Renew company domain before it lapses"
            autoFocus
          />
          <Textarea
            label="Description"
            rows={3}
            value={form.description ?? ''}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Context, links, acceptance criteria…"
          />
          <FormRow>
            <Select
              label="Status"
              value={form.status ?? 'todo'}
              options={OPS_COLUMNS.map((c) => ({ value: c.key, label: c.label }))}
              onChange={(e) => setForm({ ...form, status: e.target.value as OpsTaskStatus })}
            />
            <Select
              label="Priority"
              value={form.priority ?? 'medium'}
              options={OPS_PRIORITIES.map((p) => ({ value: p.key, label: p.label }))}
              onChange={(e) => setForm({ ...form, priority: e.target.value as OpsTaskPriority })}
            />
          </FormRow>
          <FormRow>
            <OwnerSelect
              value={form.owner ?? ''}
              onChange={(owner) => setForm({ ...form, owner })}
            />
            <Input
              label="Due date"
              type="date"
              value={form.dueDate ?? ''}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
            />
          </FormRow>
          <AttachmentsEditor
            value={form.attachments ?? []}
            onChange={(attachments) => setForm({ ...form, attachments })}
          />
        </div>
      </SlidePanel>
    </div>
  )
}

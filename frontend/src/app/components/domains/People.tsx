// @ts-nocheck
import { confirm } from '../common/confirm'
import { useEffect, useRef, useState } from 'react'
import {
  FiArrowLeft,
  FiCalendar,
  FiCamera,
  FiEdit2,
  FiLock,
  FiMail,
  FiMessageSquare,
  FiPlus,
  FiRotateCcw,
  FiSearch,
  FiStar,
  FiTrash2,
  FiUserPlus,
  FiUsers,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, EmptyState, Input, Select, Textarea } from '../ui'
import { DomainTabs } from '../common/DomainTabs'
import { ListRow } from '../common/ListRow'
import { Markdown } from '../common/Markdown'
import { NotesEditor } from '../common/NotesEditor'
import { PageHeader } from '../common/PageHeader'
import { SlidePanel } from '../common/SlidePanel'
import { StatusBadge } from '../common/StatusBadge'
import { ContribHeatmap } from '../../charts'
import { AttachmentBadges, AttachmentsEditor } from '../common/Attachments'
import { FormRow, FormSection } from '../common/FormLayout'
import { DnDBoard } from '../viz/DnDBoard'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import { usePresentation } from '../../presentation'
import type { Candidate, CandidateStage, TeamMember } from '../../types'
import { canEdit, canEditMember, isAdmin } from '../../access'

export function People() {
  return (
    <DomainTabs
      title="People"
      tabs={[
        { key: 'team', label: 'Team', render: () => <TeamTab /> },
        { key: 'candidates', label: 'Hiring funnel', render: () => <CandidatesTab /> },
      ]}
    />
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Team roster — card grid with Discord contribution heatmap
// ────────────────────────────────────────────────────────────────────────────

function TeamTab() {
  const { user } = useAuth()
  const admin = isAdmin(user)
  const [rows, setRows] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState<Partial<TeamMember>>({})

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listTeamMembers())
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const openCreate = () => {
    setForm({ name: '', status: 'active' })
    setCreating(true)
  }
  const submit = async () => {
    if (!form.name?.trim()) return toast.error('Name required')
    try {
      await api.createTeamMember(form)
      toast.success('Member added')
      setCreating(false)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  // Clicking a teammate opens their full profile page instead of a modal.
  const selected = selectedId != null ? rows.find((m) => m.id === selectedId) : null
  if (selected) {
    return (
      <TeamMemberPage
        member={selected}
        user={user}
        onBack={() => setSelectedId(null)}
        onChanged={load}
        onDeleted={() => {
          setSelectedId(null)
          load()
        }}
      />
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Team"
        subtitle="Roster + Discord activity (last 4 weeks). Click a teammate to open their profile page."
        actions={
          admin ? (
            <Button size="sm" icon={<FiUserPlus size={14} />} onClick={openCreate}>
              Invite teammate
            </Button>
          ) : undefined
        }
      />

      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading team…</div>
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<FiUsers size={32} />}
          title="No team members yet"
          message="Add the first teammate to start tracking activity and 1:1s."
          action={
            admin ? (
              <Button size="sm" icon={<FiUserPlus size={14} />} onClick={openCreate}>
                Invite teammate
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 'var(--space-3)' }}>
          {rows.map((m) => (
            <MemberCard key={m.id} member={m} onOpen={() => setSelectedId(m.id)} />
          ))}
        </div>
      )}

      <SlidePanel
        open={creating}
        onClose={() => setCreating(false)}
        title="Invite teammate"
        subtitle="Set the account email so they can edit their own page, and the Discord id so activity attributes to them."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button onClick={submit}>Add member</Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
          <FormSection title="Identity">
            <FormRow>
              <Input
                label="Name"
                required
                value={form.name ?? ''}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Alex Chen"
                autoFocus
              />
              <Input
                label="Role title"
                value={form.roleTitle ?? ''}
                onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
                placeholder="e.g. Founding engineer"
              />
            </FormRow>
          </FormSection>
          <FormSection title="Contact" hint="The email links this teammate to their login so they can edit their own page; the Discord id powers the activity heatmap.">
            <FormRow>
              <Input
                label="Email"
                type="email"
                value={form.email ?? ''}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="alex@company.com"
              />
              <Input
                label="Discord user id"
                value={form.discordId ?? ''}
                onChange={(e) => setForm({ ...form, discordId: e.target.value })}
                placeholder="e.g. 302847556811234567"
                hint="Numeric id, not the username"
              />
            </FormRow>
          </FormSection>
          <FormSection title="Work">
            <Textarea
              label="Current focus"
              rows={3}
              value={form.focus ?? ''}
              onChange={(e) => setForm({ ...form, focus: e.target.value })}
              placeholder="What are they heads-down on right now?"
            />
            <Select
              label="Status"
              value={form.status ?? 'active'}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'on_leave', label: 'On leave' },
                { value: 'departed', label: 'Departed' },
              ]}
              onChange={(e) => setForm({ ...form, status: e.target.value as any })}
            />
          </FormSection>
        </div>
      </SlidePanel>
    </div>
  )
}

// Renders the uploaded profile picture, or initials on a tinted disc when there
// is none. Shared by the roster grid and the profile page.
function MemberAvatar({ member, size = 36 }: { member: TeamMember; size?: number }) {
  const initials = (member.name || '?').split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase()
  if (member.avatar) {
    return (
      <img
        src={member.avatar}
        alt={member.name}
        style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', background: 'var(--bg-tertiary)', flexShrink: 0, display: 'block' }}
      />
    )
  }
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: 'var(--color-primary-light)',
        color: 'var(--color-primary)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 700,
        fontSize: size >= 56 ? 20 : 'var(--font-size-sm)',
        flexShrink: 0,
      }}
    >
      {initials}
    </div>
  )
}

// Avatar with a camera button overlay to upload / change the photo.
function EditableAvatar({
  member,
  canWrite,
  uploading,
  onPick,
}: {
  member: TeamMember
  canWrite: boolean
  uploading: boolean
  onPick: (file: File) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const size = 56
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <MemberAvatar member={member} size={size} />
      {canWrite && (
        <>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onPick(f)
              if (fileRef.current) fileRef.current.value = ''
            }}
          />
          <button
            type="button"
            title={member.avatar ? 'Change photo' : 'Upload photo'}
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            style={{
              position: 'absolute',
              right: -3,
              bottom: -3,
              width: 24,
              height: 24,
              borderRadius: '50%',
              background: 'var(--color-primary)',
              color: '#fff',
              border: '2px solid var(--bg-secondary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: uploading ? 'default' : 'pointer',
              padding: 0,
              opacity: uploading ? 0.6 : 1,
            }}
          >
            <FiCamera size={12} />
          </button>
        </>
      )}
    </div>
  )
}

function MemberCard({ member, onOpen }: { member: TeamMember; onOpen: () => void }) {
  const [hover, setHover] = useState(false)
  const days = (member.discordDaily28d?.length ?? 0) > 0 ? member.discordDaily28d : Array.from({ length: 28 }, () => ({ date: '', count: 0 }))
  return (
    <Card
      padding="md"
      style={{
        cursor: 'pointer',
        transition: 'box-shadow var(--transition-fast)',
        boxShadow: hover ? 'inset 0 0 0 1px var(--text-primary)' : 'none',
      }}
    >
      <div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onClick={onOpen}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}
      >
        <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
          <MemberAvatar member={member} size={36} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600 }}>{member.name}</div>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{member.roleTitle || '—'}</div>
          </div>
          <StatusBadge status={member.status} />
        </div>
        {member.focus && (
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)' }}>{member.focus}</div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
            <span>Discord activity (28d)</span>
            <span>{member.discordMsgCount7d} last 7d</span>
          </div>
          <ContribHeatmap days={days} weeks={4} cellSize={11} />
        </div>
      </div>
    </Card>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Team member page: full profile + a free-form Notion-style page (notes,
// inline images/files). Editing (profile + page) is gated to the app owner
// (admin) or the teammate whose account email matches; see canEditMember /
// people_ext.pb.js. Everyone with People access can view.
// ────────────────────────────────────────────────────────────────────────────

function TeamMemberPage({
  member: initial,
  user,
  onBack,
  onChanged,
  onDeleted,
}: {
  member: TeamMember
  user: any
  onBack: () => void
  onChanged: () => void
  onDeleted: () => void
}) {
  const canWrite = canEditMember(user, initial)
  const admin = isAdmin(user)
  const [member, setMember] = useState<TeamMember>(initial)
  const [page, setPage] = useState(initial.page || '')
  const [savingPage, setSavingPage] = useState(false)
  const [editingProfile, setEditingProfile] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)

  useEffect(() => {
    setMember(initial)
    setPage(initial.page || '')
  }, [initial])

  const dirty = page !== (member.page || '')

  const savePage = async () => {
    setSavingPage(true)
    try {
      const saved = await api.updateTeamMember(member.id, { page })
      setMember(saved)
      setPage(saved.page || '')
      onChanged()
      toast.success('Page saved')
    } catch (e: any) {
      toast.error(e?.message || 'Save failed')
    } finally {
      setSavingPage(false)
    }
  }

  const remove = async () => {
    if (!(await confirm(`Remove ${member.name} from the team?`))) return
    try {
      await api.deleteTeamMember(member.id)
      toast.success(`${member.name} removed`)
      onDeleted()
    } catch (e: any) {
      toast.error(e?.message || 'Delete failed')
    }
  }

  const uploadAvatar = async (file: File) => {
    setUploadingAvatar(true)
    try {
      const up = await api.uploadFile(file)
      if (up.kind !== 'image') {
        toast.error('Please choose an image file')
        return
      }
      const saved = await api.updateTeamMember(member.id, { avatar: up.url })
      setMember(saved)
      onChanged()
      toast.success('Profile picture updated')
    } catch (e: any) {
      toast.error(e?.message || 'Upload failed')
    } finally {
      setUploadingAvatar(false)
    }
  }

  const removeAvatar = async () => {
    try {
      const saved = await api.updateTeamMember(member.id, { avatar: '' })
      setMember(saved)
      onChanged()
      toast.success('Profile picture removed')
    } catch (e: any) {
      toast.error(e?.message || 'Remove failed')
    }
  }

  const days = (member.discordDaily28d?.length ?? 0) > 0 ? member.discordDaily28d : Array.from({ length: 28 }, () => ({ date: '', count: 0 }))
  const firstName = (member.name || '').split(/\s+/)[0] || 'this teammate'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title={member.name}
        subtitle={member.roleTitle || 'Team member'}
        actions={
          <>
            <Button size="sm" variant="ghost" icon={<FiArrowLeft size={13} />} onClick={onBack}>
              All team
            </Button>
            {canWrite && (
              <Button size="sm" variant="secondary" icon={<FiEdit2 size={13} />} onClick={() => setEditingProfile(true)}>
                Edit profile
              </Button>
            )}
            {admin && (
              <Button size="sm" variant="ghost" icon={<FiTrash2 size={13} />} onClick={remove}>
                Remove
              </Button>
            )}
          </>
        }
      />

      {/* Profile card */}
      <Card padding="md">
        <div style={{ display: 'flex', gap: 'var(--space-4)', alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <EditableAvatar member={member} canWrite={canWrite} uploading={uploadingAvatar} onPick={uploadAvatar} />
            {canWrite && member.avatar && (
              <button
                type="button"
                onClick={removeAvatar}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0, fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', fontFamily: 'var(--font-sans)' }}
              >
                Remove
              </button>
            )}
          </div>
          <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 18, fontWeight: 700 }}>{member.name}</span>
              <StatusBadge status={member.status} />
            </div>
            <div style={{ color: 'var(--text-secondary)' }}>{member.roleTitle || 'No role title'}</div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 'var(--font-size-sm)', color: 'var(--text-muted)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <FiMail size={12} /> {member.email || 'no email'}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <FiMessageSquare size={12} /> {member.discordId || 'no discord id'}
              </span>
            </div>
            {member.focus && <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-primary)' }}>{member.focus}</div>}
          </div>
          <div style={{ minWidth: 220 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginBottom: 4 }}>
              <span>Discord activity (28d)</span>
              <span>{member.discordMsgCount7d} last 7d</span>
            </div>
            <ContribHeatmap days={days} weeks={4} cellSize={12} />
          </div>
        </div>
      </Card>

      {/* Free-form page */}
      <Card padding="md">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 'var(--space-3)' }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700, flex: 1 }}>
            Page
          </div>
          {canWrite && dirty && (
            <Button size="sm" loading={savingPage} onClick={savePage}>
              Save page
            </Button>
          )}
          {!canWrite && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
              <FiLock size={11} /> Only {firstName} or the owner can edit
            </span>
          )}
        </div>
        {canWrite ? (
          <NotesEditor
            label=""
            value={page}
            onChange={setPage}
            rows={16}
            placeholder="A free page for notes, docs, links, anything. Paste or drop screenshots and they render inline with the text."
          />
        ) : page.trim() ? (
          <Markdown source={page} />
        ) : (
          <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>This page is empty.</div>
        )}
      </Card>

      <MemberProfilePanel
        open={editingProfile}
        member={member}
        canEditEmail={admin}
        onClose={() => setEditingProfile(false)}
        onSaved={(saved) => {
          setMember(saved)
          setEditingProfile(false)
          onChanged()
        }}
      />
    </div>
  )
}

function MemberProfilePanel({
  open,
  member,
  canEditEmail,
  onClose,
  onSaved,
}: {
  open: boolean
  member: TeamMember
  canEditEmail: boolean
  onClose: () => void
  onSaved: (saved: TeamMember) => void
}) {
  const [form, setForm] = useState<Partial<TeamMember>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) setForm({ ...member })
  }, [open, member])

  const submit = async () => {
    if (!form.name?.trim()) return toast.error('Name required')
    setSaving(true)
    try {
      const body: any = {
        name: form.name,
        roleTitle: form.roleTitle,
        discordId: form.discordId,
        focus: form.focus,
        status: form.status,
      }
      // Email is the account link: only the owner (admin) can change it, so a
      // teammate can't accidentally lock themselves out of their own page.
      if (canEditEmail) body.email = form.email
      const saved = await api.updateTeamMember(member.id, body)
      toast.success('Profile updated')
      onSaved(saved)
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
      title={`Edit ${member.name}`}
      subtitle="Profile details. The free-form page is edited directly on the profile."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            Save changes
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
        <FormSection title="Identity">
          <FormRow>
            <Input
              label="Name"
              required
              value={form.name ?? ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Alex Chen"
              autoFocus
            />
            <Input
              label="Role title"
              value={form.roleTitle ?? ''}
              onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
              placeholder="e.g. Founding engineer"
            />
          </FormRow>
        </FormSection>
        <FormSection title="Contact">
          <FormRow>
            <Input
              label="Email"
              type="email"
              value={form.email ?? ''}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              disabled={!canEditEmail}
              placeholder="alex@company.com"
              hint={canEditEmail ? 'Links this teammate to their login account' : 'Only the app owner can change the account email'}
            />
            <Input
              label="Discord user id"
              value={form.discordId ?? ''}
              onChange={(e) => setForm({ ...form, discordId: e.target.value })}
              placeholder="e.g. 302847556811234567"
              hint="Numeric id, not the username"
            />
          </FormRow>
        </FormSection>
        <FormSection title="Work">
          <Textarea
            label="Current focus"
            rows={3}
            value={form.focus ?? ''}
            onChange={(e) => setForm({ ...form, focus: e.target.value })}
            placeholder="What are they heads-down on right now?"
          />
          <Select
            label="Status"
            value={form.status ?? 'active'}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'on_leave', label: 'On leave' },
              { value: 'departed', label: 'Departed' },
            ]}
            onChange={(e) => setForm({ ...form, status: e.target.value as any })}
          />
        </FormSection>
      </div>
    </SlidePanel>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Candidates — hiring pipeline (active-stage board + terminal drop zones)
// ────────────────────────────────────────────────────────────────────────────

const STAGE_TINT: Record<CandidateStage, string> = {
  applied: '#737373',
  screen: '#3B82F6',
  interview: '#0EA5E9',
  offer: '#EAB308',
  hired: '#22C55E',
  rejected: '#EF4444',
}

const ACTIVE_COLUMNS: { key: CandidateStage; label: string; tint: string }[] = [
  { key: 'applied', label: 'Applied', tint: STAGE_TINT.applied },
  { key: 'screen', label: 'Screen', tint: STAGE_TINT.screen },
  { key: 'interview', label: 'Interview', tint: STAGE_TINT.interview },
  { key: 'offer', label: 'Offer', tint: STAGE_TINT.offer },
]

const ACTIVE_KEYS: CandidateStage[] = ['applied', 'screen', 'interview', 'offer']

function daysInStage(c: Candidate): number {
  const since = c.stageChangedAt || c.createdAt
  if (!since) return 0
  return Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 86_400_000))
}

function CandidatesTab() {
  const { user } = useAuth()
  const { on: presenting } = usePresentation()
  const canWrite = canEdit(user)
  const [rows, setRows] = useState<Candidate[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<Candidate | null>(null)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<Partial<Candidate>>({})
  const [search, setSearch] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listCandidates())
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const q = search.trim().toLowerCase()
  const matches = (c: Candidate) =>
    !q || `${c.name} ${c.role} ${c.source}`.toLowerCase().includes(q)

  // Active board items — stalest first inside each column
  const items = rows
    .filter((c) => ACTIVE_KEYS.includes(c.stage) && matches(c))
    .sort((a, b) => daysInStage(b) - daysInStage(a))
    .map((r) => ({ id: r.id, column: r.stage, raw: r }))

  const hired = rows.filter((c) => c.stage === 'hired' && matches(c))
  const rejected = rows.filter((c) => c.stage === 'rejected' && matches(c))
  const activeCount = rows.filter((c) => ACTIVE_KEYS.includes(c.stage)).length

  const moveStage = async (id: number, to: CandidateStage) => {
    const prev = rows
    setRows((rs) =>
      rs.map((r) =>
        r.id === id ? { ...r, stage: to, stageChangedAt: new Date().toISOString() } : r,
      ),
    )
    try {
      await api.updateCandidate(id, { stage: to } as any)
      await load()
    } catch (e: any) {
      setRows(prev)
      toast.error(e?.message)
    }
  }

  const openEdit = (c: Candidate) => {
    setEditing(c)
    setForm({ ...c })
  }

  const submit = async () => {
    if (!form.name?.trim()) return toast.error('Name required')
    try {
      if (editing) await api.updateCandidate(editing.id, form)
      else await api.createCandidate(form)
      setEditing(null)
      setAdding(false)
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
        title="Hiring pipeline"
        subtitle="Drag candidates through the stages; drop on Hired or Rejected to close them out. Stalest candidates float to the top of each column."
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
                placeholder="Search name, role, source…"
                style={{ paddingLeft: 30, width: 240 }}
              />
            </div>
            {canWrite && (
              <Button
                icon={<FiPlus size={14} />}
                onClick={() => {
                  setEditing(null)
                  setForm({ stage: 'applied' })
                  setAdding(true)
                }}
              >
                Add new candidate
              </Button>
            )}
          </div>
        }
      />

      {/* Funnel summary strip */}
      <Card padding="md">
        <FunnelStrip rows={rows} activeCount={activeCount} hired={hired.length} rejected={rejected.length} />
      </Card>

      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
        </Card>
      ) : (
        <DnDBoard
          columns={ACTIVE_COLUMNS}
          items={items}
          minColumnWidth={230}
          terminalZones={
            canWrite
              ? [
                  { key: 'hired', label: 'Hired', tint: STAGE_TINT.hired },
                  { key: 'rejected', label: 'Rejected', tint: STAGE_TINT.rejected },
                ]
              : undefined
          }
          renderColumnHeader={(col, count) => (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, background: col.tint }} />
                  {col.label}
                </span>
                <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{count}</span>
              </div>
            </div>
          )}
          renderCard={(it) => {
            const r = (it as any).raw as Candidate
            return <CandidateCard c={r} onOpen={() => openEdit(r)} />
          }}
          onMove={(id, _from, to) => moveStage(id as number, to)}
        />
      )}

      {/* Terminal archives */}
      {(hired.length > 0 || rejected.length > 0) && (
        <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
          <TerminalList
            title="Hired"
            tint={STAGE_TINT.hired}
            items={hired}
            canWrite={canWrite}
            onOpen={openEdit}
            onReopen={(c) => moveStage(c.id, 'screen')}
          />
          <TerminalList
            title="Rejected"
            tint={STAGE_TINT.rejected}
            items={rejected}
            canWrite={canWrite}
            onOpen={openEdit}
            onReopen={(c) => moveStage(c.id, 'screen')}
          />
        </div>
      )}

      <SlidePanel
        open={!!editing || adding}
        onClose={() => {
          setEditing(null)
          setAdding(false)
        }}
        title={editing ? `Edit ${editing.name}` : 'Add candidate'}
        subtitle="Track them through the pipeline; drag between stages on the board."
        footer={
          <>
            {editing && (
              <Button
                variant="ghost"
                onClick={async () => {
                  if (!editing) return
                  if (!await confirm(`Remove ${editing.name}?`)) return
                  await api.deleteCandidate(editing.id)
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
            <Button onClick={submit}>{editing ? 'Save' : 'Add candidate'}</Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
          <FormSection title="Candidate">
            <FormRow>
              <Input
                label="Name"
                required
                value={form.name ?? ''}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Jamie Park"
                autoFocus
              />
              <Input
                label="Role"
                value={form.role ?? ''}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                placeholder="e.g. ML engineer"
              />
            </FormRow>
            <StarPicker
              value={form.rating ?? 0}
              onChange={(rating) => setForm({ ...form, rating })}
            />
          </FormSection>
          <FormSection title="Contact">
            <FormRow>
              <Input
                label="Email"
                type="email"
                value={form.email ?? ''}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="jamie@example.com"
              />
              <Input
                label="Link"
                value={form.link ?? ''}
                onChange={(e) => setForm({ ...form, link: e.target.value })}
                placeholder="LinkedIn / GitHub / portfolio URL"
              />
            </FormRow>
          </FormSection>
          <FormSection title="Pipeline">
            <FormRow>
              <Select
                label="Stage"
                value={form.stage ?? 'applied'}
                options={(['applied', 'screen', 'interview', 'offer', 'hired', 'rejected'] as CandidateStage[]).map((s) => ({
                  value: s,
                  label: s.charAt(0).toUpperCase() + s.slice(1),
                }))}
                onChange={(e) => setForm({ ...form, stage: e.target.value as CandidateStage })}
              />
              <Input
                label="Interview date"
                type="date"
                value={form.interviewDate ?? ''}
                onChange={(e) => setForm({ ...form, interviewDate: e.target.value })}
                hint="Next scheduled touchpoint"
              />
            </FormRow>
            <Input
              label="Next action"
              value={form.nextAction ?? ''}
              onChange={(e) => setForm({ ...form, nextAction: e.target.value })}
              placeholder="e.g. Send take-home exercise"
              hint="The one thing that moves them forward"
            />
            {!presenting && (
              <Input
                label="Salary expectation"
                value={form.salaryExpectation ?? ''}
                onChange={(e) => setForm({ ...form, salaryExpectation: e.target.value })}
                placeholder="e.g. $140k + equity"
              />
            )}
          </FormSection>
          <FormSection title="Context">
            <Input
              label="Source"
              value={form.source ?? ''}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
              placeholder="referral / LinkedIn / inbound"
            />
            <Textarea
              label="Notes"
              rows={3}
              value={form.notes ?? ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Interview impressions, timing, flags…"
            />
            {form.stage === 'rejected' && (
              <Textarea
                label="Rejection reason"
                rows={2}
                value={form.rejectionReason ?? ''}
                onChange={(e) => setForm({ ...form, rejectionReason: e.target.value })}
                placeholder="Keep it factual — future-you will search this"
              />
            )}
            <AttachmentsEditor
              value={form.attachments ?? []}
              onChange={(attachments) => setForm({ ...form, attachments })}
            />
          </FormSection>
        </div>
      </SlidePanel>
    </div>
  )
}

// ── pipeline building blocks ────────────────────────────────────────────────

function FunnelStrip({
  rows,
  activeCount,
  hired,
  rejected,
}: {
  rows: Candidate[]
  activeCount: number
  hired: number
  rejected: number
}) {
  const counts = ACTIVE_COLUMNS.map((c) => rows.filter((r) => r.stage === c.key).length)
  const total = Math.max(1, counts.reduce((s, n) => s + n, 0))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
          Pipeline · {activeCount} active
        </div>
        <div style={{ display: 'flex', gap: 12, fontSize: 'var(--font-size-xs)' }}>
          <span style={{ color: STAGE_TINT.hired, fontWeight: 600 }}>{hired} hired</span>
          <span style={{ color: 'var(--text-muted)' }}>{rejected} rejected</span>
        </div>
      </div>
      <div style={{ display: 'flex', height: 14, background: 'var(--bg-tertiary)', overflow: 'hidden' }}>
        {ACTIVE_COLUMNS.map((c, i) =>
          counts[i] === 0 ? null : (
            <div
              key={c.key}
              title={`${c.label}: ${counts[i]}`}
              style={{ width: `${(counts[i] / total) * 100}%`, background: c.tint, borderRight: '1px solid var(--bg-primary)' }}
            />
          ),
        )}
      </div>
      <div style={{ display: 'flex', gap: 14, fontSize: 11, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
        {ACTIVE_COLUMNS.map((c, i) => {
          const prev = i > 0 ? counts[i - 1] : null
          const conv = prev != null && prev > 0 ? Math.round((counts[i] / prev) * 100) : null
          return (
            <span key={c.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, background: c.tint }} />
              {c.label} {counts[i]}
              {conv != null && <span style={{ opacity: 0.7 }}>({conv}% of prev)</span>}
            </span>
          )
        })}
      </div>
    </div>
  )
}

function CandidateCard({ c, onOpen }: { c: Candidate; onOpen: () => void }) {
  const days = daysInStage(c)
  const staleColor = days >= 14 ? 'var(--color-error)' : days >= 7 ? 'var(--color-warning)' : 'var(--text-muted)'
  const tint = STAGE_TINT[c.stage] || '#737373'
  const today = new Date().toISOString().slice(0, 10)
  const interviewSoon = c.interviewDate && c.interviewDate >= today
  const interviewOverdue = c.interviewDate && c.interviewDate < today
  const initials = c.name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  return (
    <div
      onClick={(e) => {
        e.stopPropagation()
        onOpen()
      }}
      style={{
        background: 'var(--bg-tertiary)',
        border: '1px solid var(--border-secondary)',
        borderRadius: 0,
        padding: '8px 10px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span
          aria-hidden
          style={{
            width: 24,
            height: 24,
            borderRadius: '50%',
            background: tint,
            color: 'white',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 10,
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          {initials}
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {c.name}
          </div>
          {c.role && (
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {c.role}
            </div>
          )}
        </div>
        {c.rating > 0 && <StarRow rating={c.rating} />}
      </div>
      {c.nextAction && (
        <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)', marginTop: 6 }}>
          → {c.nextAction}
        </div>
      )}
      <AttachmentBadges attachments={c.attachments} />
      {c.interviewDate && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            marginTop: 6,
            fontSize: 11,
            color: interviewOverdue ? 'var(--color-error)' : interviewSoon ? 'var(--color-primary)' : 'var(--text-muted)',
            fontWeight: 600,
          }}
        >
          <FiCalendar size={11} /> {c.interviewDate}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
        <span style={{ fontSize: 11, color: staleColor, fontWeight: days >= 7 ? 600 : 400 }}>{days}d in stage</span>
        {c.source && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.source}</span>}
      </div>
    </div>
  )
}

function StarRow({ rating }: { rating: number }) {
  return (
    <span style={{ display: 'inline-flex', gap: 1, flexShrink: 0 }} title={`${rating}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <FiStar
          key={i}
          size={10}
          style={{
            color: i <= rating ? 'var(--color-primary)' : 'var(--border-secondary)',
            fill: i <= rating ? 'var(--color-primary)' : 'none',
          }}
        />
      ))}
    </span>
  )
}

function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 'var(--font-size-sm)', fontWeight: 500, color: 'var(--text-primary)' }}>Rating</span>
      <div style={{ display: 'flex', gap: 4 }}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            title={`${i}/5${i === value ? ' — click again to clear' : ''}`}
            onClick={() => onChange(i === value ? 0 : i)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 2, display: 'inline-flex' }}
          >
            <FiStar
              size={18}
              style={{
                color: i <= value ? 'var(--color-primary)' : 'var(--border-secondary)',
                fill: i <= value ? 'var(--color-primary)' : 'none',
                transition: 'var(--transition-fast)',
              }}
            />
          </button>
        ))}
      </div>
      <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
        Overall signal so far — shows on the card
      </span>
    </div>
  )
}

function TerminalList({
  title,
  tint,
  items,
  canWrite,
  onOpen,
  onReopen,
}: {
  title: string
  tint: string
  items: Candidate[]
  canWrite: boolean
  onOpen: (c: Candidate) => void
  onReopen: (c: Candidate) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <Card padding="md">
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          width: '100%',
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          padding: 0,
          fontSize: 11,
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          color: 'var(--text-muted)',
          fontWeight: 700,
          fontFamily: 'var(--font-sans)',
        }}
      >
        <span style={{ width: 8, height: 8, background: tint }} />
        {title} ({items.length})
        <span style={{ marginLeft: 'auto', fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>
          {open ? 'hide' : 'show'}
        </span>
      </button>
      {open && (
        <div style={{ marginTop: 'var(--space-2)', display: 'flex', flexDirection: 'column' }}>
          {items.map((c) => (
            <div
              key={c.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 0',
                borderTop: '1px dashed var(--border-secondary)',
                fontSize: 'var(--font-size-sm)',
              }}
            >
              <button
                onClick={() => onOpen(c)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-sans)',
                  fontSize: 'var(--font-size-sm)',
                  fontWeight: 600,
                  textAlign: 'left',
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {c.name}
                {c.role && <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}> · {c.role}</span>}
              </button>
              {c.rating > 0 && <StarRow rating={c.rating} />}
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {(c.stageChangedAt || c.updatedAt || '').slice(0, 10)}
              </span>
              {canWrite && (
                <Button size="sm" variant="ghost" icon={<FiRotateCcw size={12} />} onClick={() => onReopen(c)} title="Move back into the pipeline (Screen)">
                  Reopen
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

// silence unused
void ListRow

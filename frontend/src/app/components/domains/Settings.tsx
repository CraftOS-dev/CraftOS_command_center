// @ts-nocheck
import { confirm } from '../common/confirm'
import { useEffect, useState } from 'react'
import { FiCheck, FiCopy, FiLink, FiPlay, FiServer, FiShield, FiUserPlus, FiUserX } from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, EmptyState, Input, Modal, Select } from '../ui'
import { DomainTabs } from '../common/DomainTabs'
import { ListHeader, ListRow, ListTable } from '../common/ListRow'
import { PageHeader } from '../common/PageHeader'
import { SavedFlash } from '../common/SavedFlash'
import { StatusBadge } from '../common/StatusBadge'
import { DotTimeline } from '../../charts'
import { api } from '../../api'
import type { AppSetting, IntegrationStatusItem, SyncJob } from '../../types'
import type { AuthUser, SetupLink, UserRole } from '../../auth_types'

const KNOWN: { key: string; description: string; placeholder?: string }[] = [
  { key: 'discord_guild_id', description: 'Discord server (guild) id used for the pulse sync.', placeholder: 'e.g. 1098765432101234567' },
  { key: 'gdrive_data_room_folder_id', description: 'Gdrive folder id used for the data-room listing (from the folder URL).', placeholder: 'e.g. 1AbCdEfGhIjKlMnOpQrStUv' },
  { key: 'github_stars_repo', description: 'Repository whose star count Mission Control tracks (synced hourly). Empty = falls back to the first product’s bound repo.', placeholder: 'owner/repo' },
  { key: 'research_refresh_days', description: 'Auto re-run Growth research topics whose last report is older than this many days. 0 disables auto-refresh.', placeholder: '7' },
  { key: 'runway_alert_months', description: 'Operations > Metrics flags runway below this many months.', placeholder: '6' },
]

// Human explanations for the scheduler's job names (Sync jobs tab).
const JOB_INFO: Record<string, string> = {
  integration_status: 'Checks which CraftBot integrations are connected for the Integrations tab.',
  stripe_revenue: 'Pulls MRR / ARR from Stripe into Money and Mission Control.',
  discord_pulse: 'Reads Discord activity per team member for the People page pulse.',
  gdrive_data_room: 'Lists the investor data-room folder from Google Drive (Operations).',
  github_stars: 'Snapshots the GitHub star count for the Mission Control metric.',
  content_performance: 'Syncs X engagement metrics onto published Growth content.',
  research_refresh: 'Re-runs Growth research topics whose last report is older than research_refresh_days.',
}

export function Settings() {
  return (
    <DomainTabs
      title="Settings"
      tabs={[
        { key: 'app', label: 'App settings', render: () => <AppSettingsTab /> },
        { key: 'sync', label: 'Sync jobs', render: () => <SyncJobsTab /> },
        { key: 'integrations', label: 'Integrations', render: () => <IntegrationsTab /> },
        { key: 'users', label: 'Users & roles', render: () => <UsersTab /> },
      ]}
    />
  )
}

function AppSettingsTab() {
  const [rows, setRows] = useState<AppSetting[]>([])
  const [loading, setLoading] = useState(true)
  const [edited, setEdited] = useState<Record<string, string>>({})
  const [flash, setFlash] = useState<Record<string, boolean>>({})

  const load = async () => {
    setLoading(true)
    try {
      const r = await api.listSettings()
      setRows(r)
      const merged: Record<string, string> = {}
      KNOWN.forEach((k) => {
        merged[k.key] = r.find((x) => x.key === k.key)?.value || ''
      })
      r.forEach((x) => {
        if (!(x.key in merged)) merged[x.key] = x.value
      })
      setEdited(merged)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const save = async (key: string) => {
    try {
      await api.upsertSetting(key, edited[key] || '')
      setFlash((f) => ({ ...f, [key]: true }))
      window.setTimeout(() => setFlash((f) => ({ ...f, [key]: false })), 1500)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }
  const customKeys = rows.map((r) => r.key).filter((k) => !KNOWN.some((s) => s.key === k))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <PageHeader title="App settings" subtitle="Configure the integrations the scheduler depends on. Admin-only." />
      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
        </Card>
      ) : (
        <Card padding="none" style={{ overflow: 'hidden' }}>
          {KNOWN.map((s, idx) => (
            <div
              key={s.key}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) 280px auto',
                gap: 'var(--space-3)',
                alignItems: 'center',
                padding: '12px var(--space-4)',
                borderTop: idx > 0 ? '1px solid var(--border-secondary)' : 'none',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <code
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 'var(--font-size-xs)',
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                    }}
                  >
                    {s.key}
                  </code>
                  <SavedFlash visible={!!flash[s.key]} />
                </div>
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 2 }}>
                  {s.description}
                </div>
              </div>
              <Input
                value={edited[s.key] || ''}
                onChange={(e) => setEdited({ ...edited, [s.key]: e.target.value })}
                placeholder={s.placeholder}
                onKeyDown={(e) => e.key === 'Enter' && save(s.key)}
              />
              <Button size="sm" icon={<FiCheck size={13} />} onClick={() => save(s.key)}>
                Save
              </Button>
            </div>
          ))}
        </Card>
      )}
      {customKeys.length > 0 && (
        <Card padding="md">
          <div
            style={{
              fontSize: 11,
              textTransform: 'uppercase',
              letterSpacing: 0.6,
              color: 'var(--text-muted)',
              fontWeight: 700,
              marginBottom: 'var(--space-2)',
            }}
          >
            Custom settings
          </div>
          {customKeys.map((k) => (
            <div
              key={k}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) 280px auto',
                gap: 'var(--space-2)',
                alignItems: 'center',
                marginBottom: 6,
              }}
            >
              <code style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--font-size-xs)' }}>{k}</code>
              <Input value={edited[k] || ''} onChange={(e) => setEdited({ ...edited, [k]: e.target.value })} />
              <Button size="sm" onClick={() => save(k)}>
                Save
              </Button>
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}

function SyncJobsTab() {
  const [rows, setRows] = useState<SyncJob[]>([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listSyncJobs())
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const update = async (j: SyncJob, body: Partial<SyncJob>) => {
    try {
      await api.updateSyncJob(j.id, body)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <PageHeader title="Sync jobs" subtitle="Background syncs the scheduler runs. The dot strip shows the last 10 runs (success/fail)." />
      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading…</div>
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState icon={<FiPlay size={32} />} title="No sync jobs" message="Restart the backend; default jobs bootstrap on startup." />
      ) : (
        <Card padding="none" style={{ overflow: 'hidden' }}>
          {rows.map((j, idx) => {
            const dots = j.lastRunAt
              ? [{ status: j.lastStatus === 'success' ? 'success' : j.lastStatus === 'error' ? 'failure' : 'in_progress' }]
              : []
            return (
              <div
                key={j.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) 90px 90px 120px 60px',
                  gap: 'var(--space-3)',
                  alignItems: 'center',
                  padding: '10px var(--space-4)',
                  borderTop: idx > 0 ? '1px solid var(--border-secondary)' : 'none',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)' }} title={JOB_INFO[j.name]}>
                    {j.name}
                  </div>
                  {JOB_INFO[j.name] && (
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {JOB_INFO[j.name]}
                    </div>
                  )}
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    every {j.intervalMin} min · last {j.lastRunAt || 'never'}
                    {j.lastError && ` · ${j.lastError.slice(0, 60)}`}
                  </div>
                </div>
                <Input
                  type="number"
                  defaultValue={j.intervalMin}
                  onBlur={(e) => {
                    const v = Number(e.target.value)
                    if (!Number.isNaN(v) && v !== j.intervalMin) update(j, { intervalMin: v })
                  }}
                />
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 'var(--font-size-xs)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <input type="checkbox" checked={j.enabled} onChange={(e) => update(j, { enabled: e.target.checked })} />
                  Enabled
                </label>
                <StatusBadge status={j.lastStatus === 'idle' ? 'default' : j.lastStatus} />
                <DotTimeline items={dots} />
              </div>
            )
          })}
        </Card>
      )}
    </div>
  )
}

function IntegrationsTab() {
  const [rows, setRows] = useState<IntegrationStatusItem[]>([])
  const [bridge, setBridge] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const [cache, live] = await Promise.all([
        api.listIntegrationStatus(),
        api.fetchIntegrationStatusLive().catch(() => ({ bridgeAvailable: false, integrations: [] as IntegrationStatusItem[] })),
      ])
      setBridge(live.bridgeAvailable)
      setRows(live.integrations.length ? live.integrations : cache)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <PageHeader title="Integrations" subtitle="Live status of the CraftBot integration bridge." />
      <Card padding="md">
        <div style={{ fontSize: 'var(--font-size-sm)' }}>
          Bridge: <StatusBadge status={bridge === true ? 'success' : 'error'} />
        </div>
      </Card>
      {loading ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState icon={<FiServer size={32} />} title="No integrations reported" message="The bridge returned no integrations — check CraftBot." />
      ) : (
        <Card padding="none" style={{ overflow: 'hidden' }}>
          <ListTable columns="minmax(180px, 1fr) 140px">
            <ListHeader>
              <span>Integration</span>
              <span>Status</span>
            </ListHeader>
            {rows.map((it, i) => (
              <ListRow key={(it.integrationId || String(i))}>
                <span style={{ textTransform: 'capitalize' }}>
                  {(it.integrationId || 'unknown').replace(/_/g, ' ')}
                </span>
                <StatusBadge status={it.connected ? 'success' : 'default'} />
              </ListRow>
            ))}
          </ListTable>
        </Card>
      )}
    </div>
  )
}

const ROLE_OPTIONS = [
  { value: 'investor', label: 'Investor' },
  { value: 'viewer', label: 'Viewer' },
  { value: 'editor', label: 'Editor' },
  { value: 'operator', label: 'Operator' },
  { value: 'admin', label: 'Admin' },
]

const ROLE_LEGEND: { role: string; desc: string }[] = [
  { role: 'Investor', desc: 'Mission, Strategy and the Investor dashboard only. Cannot edit or trigger anything.' },
  { role: 'Viewer', desc: 'Mission dashboard only. Cannot edit or trigger anything.' },
  { role: 'Editor', desc: 'All work pages with full create/edit/delete. No LLM-powered actions.' },
  { role: 'Operator', desc: 'Editor + LLM triggers (research, repurposing, digests). No admin pages.' },
  { role: 'Admin', desc: 'Everything, plus Money / Operations / Activity / Settings, join approvals and roles.' },
]

const SHARE_KEY = 'ccc-share-link'
const readShare = () => {
  try {
    return localStorage.getItem(SHARE_KEY) || ''
  } catch {
    return ''
  }
}
const isLoopback = () => /^(127\.|localhost$|\[::1\]$)/.test(window.location.hostname)

/** "Dec 12" style date, or '' */
const shortDate = (iso?: string | null) => {
  if (!iso) return ''
  const t = Date.parse(iso.length <= 19 && !iso.endsWith('Z') ? `${iso}Z` : iso)
  return isNaN(t) ? '' : new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

function lastVisit(u: AuthUser) {
  if (!u.isActive) return 'Deactivated'
  if (u.lastSeen) return shortDate(u.lastSeen)
  if (u.linkExpiresAt) return 'Invited, not signed in'
  return 'Never'
}

function UsersTab() {
  const [users, setUsers] = useState<AuthUser[]>([])
  const [loading, setLoading] = useState(true)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [issued, setIssued] = useState<{ user: AuthUser; link: SetupLink } | null>(null)
  const load = async () => {
    setLoading(true)
    try {
      setUsers(await api.listUsers())
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const pending = users.filter((u) => u.role === 'pending' && u.isActive)
  const members = users.filter((u) => u.role !== 'pending')

  const approve = async (u: AuthUser, role: UserRole) => {
    try {
      await api.approveUser(u.id, role)
      toast.success(`${u.username} joined as ${role}`)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }
  const reject = async (u: AuthUser) => {
    if (!await confirm(`Reject ${u.username}'s request to join?`)) return
    try {
      await api.rejectUser(u.id)
      toast.success(`${u.username} rejected`)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }
  const setRole = async (u: AuthUser, role: UserRole) => {
    try {
      await api.setUserRole(u.id, role)
      toast.success(`${u.username} → ${role}`)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }
  const deactivate = async (u: AuthUser) => {
    if (!await confirm(`Deactivate ${u.username}? They can no longer sign in.`)) return
    try {
      await api.deactivateUser(u.id)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }
  const newLink = async (u: AuthUser) => {
    try {
      const r = await api.userSetupLink(u.id)
      setIssued(r)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const cols = 'minmax(130px, 1fr) minmax(170px, 1.2fr) 130px 150px'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <PageHeader
        title="Users & roles"
        subtitle="Invite people, approve join requests and manage roles. The last admin cannot be demoted."
        actions={
          <Button size="sm" icon={<FiUserPlus size={13} />} onClick={() => setInviteOpen(true)}>
            Invite
          </Button>
        }
      />

      {pending.length > 0 && (
        <Card padding="md" style={{ borderLeft: '3px solid var(--color-primary)' }}>
          <div
            style={{
              fontSize: 11,
              textTransform: 'uppercase',
              letterSpacing: 0.6,
              fontWeight: 700,
              color: 'var(--color-primary)',
              marginBottom: 'var(--space-2)',
            }}
          >
            Waiting for approval ({pending.length})
          </div>
          {pending.map((u) => (
            <PendingRow key={u.id} user={u} onApprove={approve} onReject={reject} />
          ))}
        </Card>
      )}

      {loading && users.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading…</div>
        </Card>
      ) : members.length === 0 ? (
        <EmptyState icon={<FiShield size={32} />} title="No users yet" message="Invite someone to get started." />
      ) : (
        <Card padding="none" style={{ overflow: 'hidden' }}>
          <ListTable columns={cols}>
          <ListHeader>
            <span>Name</span>
            <span>Email</span>
            <span>Role</span>
            <span>Last visit</span>
          </ListHeader>
          {members.map((u) => (
            <ListRow
              key={u.id}
              actions={
                <>
                  <Button size="sm" variant="ghost" icon={<FiLink size={13} />} onClick={() => newLink(u)} title="A one-time link to set a password: to invite again or reset a forgotten password">
                    Setup link
                  </Button>
                  {u.isActive && (
                    <Button size="sm" variant="ghost" icon={<FiUserX size={13} />} onClick={() => deactivate(u)}>
                      Deactivate
                    </Button>
                  )}
                </>
              }
            >
              <span style={{ fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere', opacity: u.isActive ? 1 : 0.6 }}>{u.username}</span>
              <span style={{ color: 'var(--text-secondary)', minWidth: 0, overflowWrap: 'anywhere' }}>{u.email}</span>
              <Select value={u.role} options={ROLE_OPTIONS} onChange={(e) => setRole(u, e.target.value as UserRole)} aria-label={`Role of ${u.username}`} />
              <span style={{ color: u.isActive ? 'var(--text-secondary)' : 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>{lastVisit(u)}</span>
            </ListRow>
          ))}
          </ListTable>
        </Card>
      )}

      <Card padding="md">
        <div
          style={{
            fontSize: 11,
            textTransform: 'uppercase',
            letterSpacing: 0.6,
            fontWeight: 700,
            color: 'var(--text-muted)',
            marginBottom: 'var(--space-2)',
          }}
        >
          What each role can do
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 'var(--font-size-sm)' }}>
          {ROLE_LEGEND.map((r) => (
            <div key={r.role} style={{ display: 'flex', gap: 10 }}>
              <span style={{ fontWeight: 700, minWidth: 72 }}>{r.role}</span>
              <span style={{ color: 'var(--text-secondary)' }}>{r.desc}</span>
            </div>
          ))}
        </div>
      </Card>

      <InviteModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        onCreated={async (r) => {
          setInviteOpen(false)
          setIssued(r)
          await load()
        }}
      />
      <LinkModal issued={issued} onClose={() => setIssued(null)} />
    </div>
  )
}

/** Name, email and role: creates the account and its one-time setup link. */
function InviteModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (r: { user: AuthUser; link: SetupLink }) => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRoleChoice] = useState<UserRole>('investor')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (open) {
      setName('')
      setEmail('')
      setRoleChoice('investor')
    }
  }, [open])
  const submit = async () => {
    if (!email.trim()) return
    setSaving(true)
    try {
      onCreated(await api.createUser({ email: email.trim(), username: name.trim(), role }))
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the account')
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invite someone"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} disabled={!email.trim()} onClick={submit}>
            Create invite link
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jane Smith" autoFocus />
        <Input label="Email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="jane@fund.com" onKeyDown={(e) => e.key === 'Enter' && submit()} />
        <Select label="Account type" value={role} options={ROLE_OPTIONS} onChange={(e) => setRoleChoice(e.target.value as UserRole)} hint={ROLE_LEGEND.find((r) => r.role.toLowerCase() === role)?.desc} />
      </div>
    </Modal>
  )
}

/** The one-time link, built on the address the person will use. */
function LinkModal({ issued, onClose }: { issued: { user: AuthUser; link: SetupLink } | null; onClose: () => void }) {
  const [share, setShare] = useState(readShare)
  const local = isLoopback()
  if (!issued) return null
  const fragment = issued.link.path.replace(/^\//, '')
  const base = share.trim() ? share.trim().replace(/#.*$/, '') : window.location.origin + '/'
  const url = base + fragment
  const remember = (v: string) => {
    setShare(v)
    try {
      localStorage.setItem(SHARE_KEY, v)
    } catch {
      /* the link still builds for this visit */
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copied')
    } catch {
      toast.error('Copy failed: select the link and copy it')
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`Setup link for ${issued.user.username}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Done
          </Button>
          <Button icon={<FiCopy size={13} />} onClick={copy}>
            Copy link
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', fontSize: 'var(--font-size-sm)' }}>
        <div style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          Send this link to {issued.user.email}. It works once, expires on {shortDate(issued.link.expiresAt)}, and lets them choose their own password.
          {issued.user.role === 'investor' ? ' As an investor they see Mission, Strategy and the Investor dashboard only.' : ''}
        </div>
        <Input label="Link" value={url} readOnly onFocus={(e) => e.target.select()} />
        {(local || share) && (
          <Input
            label="Public share link"
            value={share}
            onChange={(e) => remember(e.target.value)}
            placeholder="Paste the app's public share link from CraftBot"
            hint={local ? 'This address only opens on this computer. For someone elsewhere, paste the app’s public share link from CraftBot and the link above updates.' : 'The link above is built on this address.'}
          />
        )}
      </div>
    </Modal>
  )
}

function PendingRow({
  user,
  onApprove,
  onReject,
}: {
  user: AuthUser
  onApprove: (u: AuthUser, role: UserRole) => void
  onReject: (u: AuthUser) => void
}) {
  const [role, setRoleChoice] = useState<UserRole>('viewer')
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 0',
        borderTop: '1px dashed var(--border-secondary)',
        fontSize: 'var(--font-size-sm)',
        flexWrap: 'wrap',
      }}
    >
      <span style={{ fontWeight: 600 }}>{user.username}</span>
      <span style={{ color: 'var(--text-secondary)', flex: 1, minWidth: 140 }}>{user.email}</span>
      <div style={{ width: 130 }}>
        <Select
          value={role}
          options={ROLE_OPTIONS}
          onChange={(e) => setRoleChoice(e.target.value as UserRole)}
        />
      </div>
      <Button size="sm" onClick={() => onApprove(user, role)}>
        Approve
      </Button>
      <Button size="sm" variant="ghost" onClick={() => onReject(user)}>
        Reject
      </Button>
    </div>
  )
}

// @ts-nocheck
/**
 * Growth > SNS: every company social account with its platform logo, profile
 * link and metrics (followers + 7-day change + trend, content count, latest
 * post). Each account says which metrics sync by themselves (autoFields, see
 * lib_sns.js): Discord and YouTube fully, LinkedIn followers from its public
 * page. Everything else is entered by hand and marked with when it was saved.
 */

import { useEffect, useState } from 'react'
import { FiAlertCircle, FiEdit2, FiExternalLink, FiRefreshCw } from 'react-icons/fi'
import { FaDiscord, FaFacebook, FaLinkedin, FaTiktok, FaXTwitter, FaYoutube } from 'react-icons/fa6'
import { toast } from 'react-toastify'

import { Button, Card, Input, Textarea } from '../ui'
import { FormRow, FormSection } from '../common/FormLayout'
import { PageHeader } from '../common/PageHeader'
import { SlidePanel } from '../common/SlidePanel'
import { Sparkline } from '../../charts'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import { canEdit } from '../../access'
import type { SnsAccount, SnsPlatform } from '../../types'

// Brand marks. X and TikTok are black-on-white brands, so they follow the
// theme's text color to stay visible in dark mode.
const PLATFORMS: Record<
  SnsPlatform,
  { name: string; Icon: any; color: string; followers: string; posts?: string }
> = {
  facebook: { name: 'Facebook', Icon: FaFacebook, color: '#1877F2', followers: 'Followers', posts: 'Posts' },
  linkedin: { name: 'LinkedIn', Icon: FaLinkedin, color: '#0A66C2', followers: 'Followers', posts: 'Posts' },
  youtube: { name: 'YouTube', Icon: FaYoutube, color: '#FF0000', followers: 'Subscribers', posts: 'Videos' },
  x: { name: 'X', Icon: FaXTwitter, color: 'var(--text-primary)', followers: 'Followers', posts: 'Posts' },
  discord: { name: 'Discord', Icon: FaDiscord, color: '#5865F2', followers: 'Members' },
  tiktok: { name: 'TikTok', Icon: FaTiktok, color: 'var(--text-primary)', followers: 'Followers', posts: 'Videos' },
}

const fmt = (n: number) => (Number(n) || 0).toLocaleString()

/** "just now", "5m ago", "3h ago", "12d ago", else the date. */
function relTime(iso: string): string {
  if (!iso) return ''
  const t = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso).getTime()
  if (isNaN(t)) return iso
  const s = Math.max(0, (Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 45) return `${Math.floor(s / 86400)}d ago`
  return new Date(t).toISOString().slice(0, 10)
}

/** Follower change versus the snapshot closest to 7 days ago. */
function weekDelta(a: SnsAccount): number | null {
  const s = a.series || []
  if (s.length < 2) return null
  const cutoff = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)
  const base = s.find((p) => p.day >= cutoff) || s[0]
  if (base === s[s.length - 1]) return null
  return a.followers - base.followers
}

function PlatformLogo({ platform, size = 40 }: { platform: SnsPlatform; size?: number }) {
  const p = PLATFORMS[platform]
  const Icon = p.Icon
  return (
    <div
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: '1px solid var(--border-secondary)',
        background: 'var(--bg-primary)',
      }}
    >
      <Icon size={size * 0.55} color={p.color} />
    </div>
  )
}

export function SnsTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [accounts, setAccounts] = useState<SnsAccount[] | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [editing, setEditing] = useState<SnsAccount | null>(null)

  const load = async () => {
    try {
      setAccounts(await api.listSnsAccounts())
    } catch (e: any) {
      toast.error(e?.message || 'Could not load SNS accounts')
      setAccounts([])
    }
  }
  useEffect(() => {
    load()
  }, [])

  const sync = async () => {
    setSyncing(true)
    try {
      const next = await api.syncSns()
      setAccounts(next)
      const failed = next.filter((a) => a.source === 'auto' && a.syncError)
      if (failed.length) toast.warn(`Synced, but ${failed.map((a) => PLATFORMS[a.platform].name).join(', ')} failed`)
      else toast.success('SNS metrics synced')
    } catch (e: any) {
      toast.error(e?.message || 'Sync failed')
    } finally {
      setSyncing(false)
    }
  }

  const list = accounts || []
  const recorded = list.filter((a) => a.metricsAt)
  const audience = recorded.reduce((sum, a) => sum + (a.followers || 0), 0)
  const lastSync = list.map((a) => a.syncedAt).filter(Boolean).sort().pop() || ''

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="SNS"
        subtitle="Our social accounts. Discord, YouTube and LinkedIn followers sync automatically every 6 hours; X, Facebook and TikTok are updated by hand."
        actions={
          canWrite ? (
            <Button size="sm" variant="secondary" icon={<FiRefreshCw size={13} />} loading={syncing} onClick={sync}>
              Sync now
            </Button>
          ) : undefined
        }
      />

      {accounts === null ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading accounts…</div>
        </Card>
      ) : (
        <>
          <Card padding="md">
            <div style={{ display: 'flex', gap: 'var(--space-6)', flexWrap: 'wrap', alignItems: 'baseline' }}>
              <Stat label="Total audience" value={fmt(audience)} hint={`across ${recorded.length} of ${list.length} accounts with numbers`} />
              <Stat label="Accounts" value={String(list.length)} hint="platforms tracked" />
              <Stat label="Last auto-sync" value={lastSync ? relTime(lastSync) : 'Never'} hint="Discord, YouTube, LinkedIn" />
            </div>
          </Card>

          <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))' }}>
            {list.map((a) => (
              <AccountCard key={a.id} a={a} canWrite={canWrite} onEdit={() => setEditing(a)} />
            ))}
          </div>
        </>
      )}

      <EditPanel
        account={editing}
        onClose={() => setEditing(null)}
        onSaved={(next) => {
          setAccounts(next)
          setEditing(null)
        }}
      />
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.15 }}>{value}</div>
      {hint && <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{hint}</div>}
    </div>
  )
}

/** Which metrics of this account are synced vs entered by hand. */
function fieldSources(a: SnsAccount) {
  const auto = (f: string) => (a.autoFields || []).includes(f as any)
  const p = PLATFORMS[a.platform]
  return {
    auto,
    manualFollowers: !auto('followers'),
    manualPosts: !!p.posts && !auto('posts'),
    manualLastPost: a.platform !== 'discord' && !auto('last_post'),
  }
}

function AccountCard({ a, canWrite, onEdit }: { a: SnsAccount; canWrite: boolean; onEdit: () => void }) {
  const p = PLATFORMS[a.platform]
  const delta = weekDelta(a)
  const values = (a.series || []).map((s) => s.followers)
  const hasNumbers = !!a.metricsAt
  const src = fieldSources(a)
  const postsKnown = src.auto('posts') ? hasNumbers : !!a.manualAt
  const hasManualFields = src.manualFollowers || src.manualPosts || src.manualLastPost

  return (
    <Card padding="md">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', height: '100%' }}>
        {/* Identity */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
          <PlatformLogo platform={a.platform} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700 }}>{p.name}</div>
            <a
              href={a.url}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', textDecoration: 'none', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {a.handle || a.url.replace(/^https?:\/\/(www\.)?/, '')}
            </a>
          </div>
          <Button size="sm" variant="ghost" icon={<FiExternalLink size={13} />} onClick={() => window.open(a.url, '_blank', 'noreferrer')}>
            Open
          </Button>
        </div>

        {/* Headline metric */}
        {hasNumbers ? (
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 'var(--space-3)' }}>
            <div>
              <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>{fmt(a.followers)}</div>
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 4 }}>
                {p.followers}
                {delta !== null && (
                  <span
                    style={{
                      marginLeft: 8,
                      fontWeight: 700,
                      color: delta > 0 ? 'var(--color-success)' : delta < 0 ? 'var(--color-error)' : 'var(--text-muted)',
                    }}
                  >
                    {delta > 0 ? `+${fmt(delta)}` : fmt(delta)} this week
                  </span>
                )}
              </div>
            </div>
            {values.length >= 2 && <Sparkline values={values} width={120} height={36} stroke={p.color} />}
          </div>
        ) : (
          <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-muted)', padding: '6px 0' }}>
            {a.source === 'auto' ? 'No numbers yet. Press Sync now to fetch them.' : 'No numbers recorded yet.'}
          </div>
        )}

        {/* Secondary metrics */}
        {(hasNumbers || a.manualAt) && (
          <div style={{ display: 'flex', gap: 'var(--space-5)', flexWrap: 'wrap', fontSize: 'var(--font-size-sm)' }}>
            {p.posts && <Metric label={p.posts} value={postsKnown ? fmt(a.posts) : 'Not recorded'} muted={!postsKnown} />}
            {a.platform === 'youtube' && hasNumbers && <Metric label="Total views" value={fmt(a.views)} />}
            {a.platform === 'discord' && hasNumbers && <Metric label="Online now" value={fmt(a.online)} />}
          </div>
        )}

        {/* Latest post */}
        {a.platform !== 'discord' && (
          <div style={{ fontSize: 'var(--font-size-sm)', borderTop: '1px dashed var(--border-secondary)', paddingTop: 'var(--space-2)' }}>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)', fontWeight: 700, marginBottom: 2 }}>
              Last post{a.lastPostAt ? ` · ${relTime(a.lastPostAt)}` : ''}
            </div>
            {a.lastPostTitle || a.lastPostUrl ? (
              a.lastPostUrl ? (
                <a href={a.lastPostUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--color-primary)', textDecoration: 'none' }}>
                  {a.lastPostTitle || 'View post'}
                </a>
              ) : (
                <span>{a.lastPostTitle}</span>
              )
            ) : (
              <span style={{ color: 'var(--text-muted)' }}>{a.lastPostAt ? 'Posted' : 'Not recorded'}</span>
            )}
          </div>
        )}

        {/* Source + freshness */}
        <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--font-size-xs)' }}>
          {a.source === 'auto' ? (
            a.syncError ? (
              <span title={a.syncError} style={{ color: 'var(--color-error)', display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <FiAlertCircle size={12} style={{ flexShrink: 0 }} /> Sync failed: {a.syncError}
              </span>
            ) : (
              <span title={a.sourceNote} style={{ color: 'var(--color-success)' }}>
                ● Auto-synced{a.syncedAt ? ` ${relTime(a.syncedAt)}` : ''}
              </span>
            )
          ) : (
            <span title={a.sourceNote} style={{ color: 'var(--text-muted)' }}>
              Manual{a.manualAt ? ` · updated ${relTime(a.manualAt)}` : ''}
            </span>
          )}
          {canWrite && (
            <Button size="sm" variant="ghost" icon={<FiEdit2 size={12} />} onClick={onEdit} style={{ marginLeft: 'auto' }}>
              {hasManualFields ? 'Update numbers' : 'Edit'}
            </Button>
          )}
        </div>
      </div>
    </Card>
  )
}

function Metric({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return (
    <div>
      <div style={{ fontWeight: muted ? 400 : 700, color: muted ? 'var(--text-muted)' : 'var(--text-primary)' }}>{value}</div>
      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{label}</div>
    </div>
  )
}

function EditPanel({
  account,
  onClose,
  onSaved,
}: {
  account: SnsAccount | null
  onClose: () => void
  onSaved: (next: SnsAccount[]) => void
}) {
  const [form, setForm] = useState<any>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!account) return
    setForm({
      handle: account.handle,
      url: account.url,
      notes: account.notes,
      followers: account.metricsAt ? String(account.followers) : '',
      posts: account.manualAt || account.autoFields.includes('posts') ? String(account.posts) : '',
      lastPostAt: (account.lastPostAt || '').slice(0, 10),
      lastPostTitle: account.lastPostTitle,
      lastPostUrl: account.lastPostUrl,
    })
  }, [account])

  if (!account) return <SlidePanel open={false} onClose={onClose} title="" />
  const p = PLATFORMS[account.platform]
  const src = fieldSources(account)
  const manualMetrics = src.manualFollowers || src.manualPosts

  const save = async () => {
    setSaving(true)
    try {
      const body: any = { handle: form.handle, url: form.url, notes: form.notes }
      if (src.manualFollowers) body.followers = form.followers
      if (src.manualPosts) body.posts = form.posts
      if (src.manualLastPost) {
        Object.assign(body, { lastPostAt: form.lastPostAt, lastPostTitle: form.lastPostTitle, lastPostUrl: form.lastPostUrl })
      }
      onSaved(await api.updateSnsAccount(account.id, body))
      toast.success(`${p.name} updated`)
    } catch (e: any) {
      toast.error(e?.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SlidePanel
      open={!!account}
      onClose={onClose}
      title={`${p.name}`}
      subtitle={account.sourceNote}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
        {manualMetrics && (
          <FormSection
            title="Metrics"
            hint={
              src.manualFollowers
                ? "Copy these from the platform. Saving records today's numbers so the trend line builds up over time."
                : `${p.followers} sync automatically; enter the rest from the platform.`
            }
          >
            <FormRow>
              {src.manualFollowers && (
                <Input label={p.followers} type="number" min={0} value={form.followers ?? ''} onChange={(e) => setForm({ ...form, followers: e.target.value })} />
              )}
              {src.manualPosts && (
                <Input label={p.posts} type="number" min={0} value={form.posts ?? ''} onChange={(e) => setForm({ ...form, posts: e.target.value })} />
              )}
            </FormRow>
          </FormSection>
        )}
        {src.manualLastPost && (
          <FormSection title="Last post">
            <FormRow>
              <Input label="Posted on" type="date" value={form.lastPostAt ?? ''} onChange={(e) => setForm({ ...form, lastPostAt: e.target.value })} />
              <Input label="Title / summary" value={form.lastPostTitle ?? ''} onChange={(e) => setForm({ ...form, lastPostTitle: e.target.value })} />
            </FormRow>
            <Input label="Post link" value={form.lastPostUrl ?? ''} onChange={(e) => setForm({ ...form, lastPostUrl: e.target.value })} placeholder="https://…" />
          </FormSection>
        )}
        <FormSection title="Profile">
          <FormRow>
            <Input
              label="Handle"
              value={form.handle ?? ''}
              onChange={(e) => setForm({ ...form, handle: e.target.value })}
              hint={account.platform === 'youtube' ? 'The @handle used to sync the channel' : undefined}
            />
            <Input label="Profile link" value={form.url ?? ''} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          </FormRow>
          <Textarea label="Notes" rows={3} value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Posting cadence, who runs it, goals…" />
        </FormSection>
      </div>
    </SlidePanel>
  )
}

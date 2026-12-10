// @ts-nocheck
import { confirm } from '../common/confirm'
/**
 * Product domain — one product line at a time (selected in the sidebar):
 *   Dashboard   — GitHub repo overview: stars, README, open PRs and issues
 *   GitHub board— kanban over live GitHub issues/PRs (drag to close/reopen)
 *   Sprint      — internal task board with points progress and velocity
 *   Ideas       — idea funnel (backed by the experiments API)
 */

import { useEffect, useMemo, useState } from 'react'
import {
  FiAlertCircle,
  FiAlertTriangle,
  FiEdit2,
  FiExternalLink,
  FiGitBranch,
  FiGitPullRequest,
  FiMessageSquare,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiStar,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, EmptyState, Input, Select, Textarea } from '../ui'
import { DomainTabs } from '../common/DomainTabs'
import { FormRow, FormSection } from '../common/FormLayout'
import { AttachmentBadges, AttachmentsEditor } from '../common/Attachments'
import { Markdown } from '../common/Markdown'
import { PageHeader } from '../common/PageHeader'
import { OwnerSelect } from '../common/OwnerSelect'
import { SlidePanel } from '../common/SlidePanel'
import { Tile } from '../common/Tile'
import { DnDBoard } from '../viz/DnDBoard'
import { Sparkline } from '../../charts'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import { cached, invalidateCache, useCachedState } from '../../services/queryCache'
import { canEdit } from '../../access'
import { ProductRoadmapTab } from './ProductRoadmap'
import { DevCycleTab } from './DevCycle'
import type {
  Experiment,
  ExpStatus,
  GithubIssue,
  GithubIssueList,
  GithubOverview,
  GithubPull,
  GithubPullList,
  Product as ProductInfo,
  SprintItem,
  SprintStatus,
} from '../../types'

export function Product({
  productId,
  productName,
  onProductsChanged,
}: {
  productId: number | null
  productName: string
  onProductsChanged?: () => void
}) {
  return (
    <DomainTabs
      key={productId ?? 'all'}
      title={productName ? `Product · ${productName}` : 'Product'}
      tabs={[
        { key: 'dashboard', label: 'Dashboard', render: () => <DashboardTab productId={productId} onProductsChanged={onProductsChanged} /> },
        { key: 'roadmap', label: 'Roadmap', render: () => <ProductRoadmapTab productId={productId} productName={productName} /> },
        { key: 'board', label: 'GitHub board', render: () => <GithubBoardTab productId={productId} /> },
        { key: 'cycle', label: 'Development Cycle', render: () => <DevCycleTab productId={productId} /> },
        { key: 'sprint', label: 'Sprint', render: () => <SprintTab productId={productId} /> },
        { key: 'ideas', label: 'Ideas', render: () => <IdeasTab productId={productId} /> },
      ]}
    />
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Shared bits
// ────────────────────────────────────────────────────────────────────────────

function daysAgo(iso: string): string {
  if (!iso) return ''
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  return d <= 0 ? 'today' : `${d}d`
}

/**
 * A refused GitHub read (rate limit, outage) never replaces data already
 * shown: the panel keeps its last good copy, just not updated.
 */
const lastGood = (prev: any, next: any) => (next && next.available === false && prev && prev.available ? prev : next)

function ghUnavailableMessage(reason?: string): string {
  if (reason === 'bridge_unavailable') return 'GitHub integration is unavailable — connect GitHub in CraftBot.'
  if (reason && reason.startsWith('github_404')) return 'GitHub returned 404 — check the repo binding (owner/repo, and access).'
  if (reason && reason.startsWith('github_')) return `GitHub returned an error (${reason.replace('github_', '')}).`
  return 'GitHub data unavailable.'
}

function RepoBinder({
  productId,
  current,
  onBound,
  onCancel,
}: {
  productId: number
  current: string
  onBound: () => void
  onCancel?: () => void
}) {
  const [draft, setDraft] = useState(current)
  const [saving, setSaving] = useState(false)
  const save = async () => {
    setSaving(true)
    try {
      await api.updateProduct(productId, { github_repo: draft.trim() })
      invalidateCache(`gh:${productId}:`)
      toast.success(draft.trim() ? 'Repo bound' : 'Repo unbound')
      onBound()
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'flex-end', maxWidth: 480 }}>
      <div style={{ flex: 1 }}>
        <Input
          label="GitHub repository"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="owner/repo"
          hint="owner/repo — pasting a full GitHub URL works too"
          onKeyDown={(e) => e.key === 'Enter' && save()}
          autoFocus
        />
      </div>
      <Button loading={saving} onClick={save}>Save</Button>
      {onCancel && (
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Dashboard — repo stats, README, open PRs + issues
// ────────────────────────────────────────────────────────────────────────────

function DashboardTab({
  productId,
  onProductsChanged,
}: {
  productId: number | null
  onProductsChanged?: () => void
}) {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [prod, setProd] = useCachedState<ProductInfo | null>(productId == null ? null : `product:${productId}`, null)
  const [overview, setOverview] = useCachedState<GithubOverview | null>(productId == null ? null : `gh:${productId}:overview`, null)
  const [issues, setIssues] = useCachedState<GithubIssueList | null>(productId == null ? null : `gh:${productId}:issues`, null)
  const [pulls, setPulls] = useCachedState<GithubPullList | null>(productId == null ? null : `gh:${productId}:pulls`, null)
  const [loading, setLoading] = useState(true)
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState<{ name: string; description: string; githubRepo: string }>({
    name: '',
    description: '',
    githubRepo: '',
  })

  const load = async () => {
    if (productId == null) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const p = await api.getProduct(productId)
      setProd(p)
      if (p.githubRepo) {
        const [o, i, pr] = await Promise.all([
          cached(`gh:${productId}:overview`, () => api.productGithubOverview(productId), 180_000),
          cached(`gh:${productId}:issues`, () => api.productGithubIssues(productId), 90_000),
          cached(`gh:${productId}:pulls`, () => api.productGithubPulls(productId), 90_000),
        ])
        setOverview((prev) => lastGood(prev, o))
        setIssues((prev) => lastGood(prev, i))
        setPulls((prev) => lastGood(prev, pr))
      } else {
        setOverview(null)
        setIssues(null)
        setPulls(null)
      }
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId])

  if (productId == null) {
    return <EmptyState title="No product selected" message="Create a product with the + button in the sidebar." />
  }
  if (loading && !prod) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)' }}>Loading dashboard…</div>
      </Card>
    )
  }
  if (!prod) return null

  const ghOk = overview?.available

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title={prod.name}
        subtitle={
          ghOk
            ? overview?.description || overview?.repo
            : prod.githubRepo
            ? prod.githubRepo
            : 'No GitHub repository bound yet.'
        }
        actions={
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            {ghOk && overview?.url && (
              <Button
                variant="secondary"
                size="sm"
                icon={<FiExternalLink size={13} />}
                onClick={() => window.open(overview.url, '_blank', 'noreferrer')}
              >
                Open on GitHub
              </Button>
            )}
            {canWrite && (
              <Button
                variant="ghost"
                size="sm"
                icon={<FiEdit2 size={13} />}
                onClick={() => {
                  setEditForm({ name: prod.name, description: prod.description, githubRepo: prod.githubRepo })
                  setEditOpen(true)
                }}
              >
                Edit product
              </Button>
            )}
          </div>
        }
      />

      {canWrite && !prod.githubRepo && (
        <Card padding="md">
          <RepoBinder productId={productId} current="" onBound={load} />
        </Card>
      )}

      {!prod.githubRepo && !canWrite && (
        <EmptyState title="No repository bound" message="Ask an operator to bind a GitHub repo to this product." />
      )}

      {prod.githubRepo && overview && !overview.available && (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>
            {ghUnavailableMessage(overview.reason)}
          </div>
        </Card>
      )}

      {ghOk && (
        <>
          {/* Stat tiles */}
          <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
            <Tile
              icon={FiStar}
              label="Stars"
              value={(overview!.stars ?? 0).toLocaleString()}
              accent="primary"
              onClick={() => window.open(`${overview!.url}/stargazers`, '_blank', 'noreferrer')}
            />
            <Tile
              icon={FiGitBranch}
              label="Forks"
              value={(overview!.forks ?? 0).toLocaleString()}
              onClick={() => window.open(`${overview!.url}/forks`, '_blank', 'noreferrer')}
            />
            <Tile
              icon={FiAlertCircle}
              label="Open issues"
              value={String(issues?.open?.length ?? 0)}
              onClick={() => window.open(`${overview!.url}/issues`, '_blank', 'noreferrer')}
            />
            <Tile
              icon={FiGitPullRequest}
              label="Open PRs"
              value={String(pulls?.open?.length ?? 0)}
              onClick={() => window.open(`${overview!.url}/pulls`, '_blank', 'noreferrer')}
            />
          </div>

          {/* PRs + Issues lists */}
          <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
            <Card padding="md">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <SectionLabel icon={FiGitPullRequest}>Open pull requests</SectionLabel>
                <ViewAllLink href={`${overview!.url}/pulls`} />
              </div>
              {(pulls?.open?.length ?? 0) === 0 ? (
                <Hint>No open pull requests.</Hint>
              ) : (
                pulls!.open.slice(0, 8).map((pr) => <PullRow key={pr.number} pr={pr} />)
              )}
            </Card>
            <Card padding="md">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <SectionLabel icon={FiAlertCircle}>Open issues</SectionLabel>
                <ViewAllLink href={`${overview!.url}/issues`} />
              </div>
              {(issues?.open?.length ?? 0) === 0 ? (
                <Hint>No open issues.</Hint>
              ) : (
                issues!.open.slice(0, 8).map((it) => <IssueRow key={it.number} issue={it} />)
              )}
            </Card>
          </div>

          {/* README */}
          <Card padding="lg">
            <SectionLabel>README</SectionLabel>
            {overview!.readme ? (
              <div style={{ maxHeight: 560, overflowY: 'auto', marginTop: 'var(--space-2)', paddingRight: 'var(--space-2)' }}>
                <Markdown
                  source={overview!.readme}
                  assetBase={`https://raw.githubusercontent.com/${overview!.repo}/${overview!.defaultBranch}/`}
                  linkBase={`https://github.com/${overview!.repo}/blob/${overview!.defaultBranch}/`}
                />
              </div>
            ) : (
              <Hint>This repository has no README.</Hint>
            )}
          </Card>
        </>
      )}

      <SlidePanel
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Edit ${prod.name}`}
        subtitle="Rename the product, adjust its repo binding, or delete it."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={async () => {
                if (!await confirm(`Delete product "${prod.name}"? This cannot be undone.`)) return
                try {
                  await api.deleteProduct(productId)
                  invalidateCache(`gh:${productId}:`)
                  toast.success('Product deleted')
                  setEditOpen(false)
                  onProductsChanged?.()
                } catch (e: any) {
                  toast.error(e?.message || 'Delete failed')
                }
              }}
            >
              Delete
            </Button>
            <Button variant="ghost" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button
              onClick={async () => {
                if (!editForm.name.trim()) {
                  toast.error('Name required')
                  return
                }
                try {
                  await api.updateProduct(productId, {
                    name: editForm.name.trim(),
                    description: editForm.description,
                    github_repo: editForm.githubRepo,
                  })
                  invalidateCache(`gh:${productId}:`)
                  setEditOpen(false)
                  await load()
                  onProductsChanged?.()
                  toast.success('Product updated')
                } catch (e: any) {
                  toast.error(e?.message)
                }
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <Input
            label="Name"
            required
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
            placeholder="e.g. Companion app"
            autoFocus
          />
          <Textarea
            label="Description"
            rows={2}
            value={editForm.description}
            onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            placeholder="One line on what this product is"
          />
          <Input
            label="GitHub repository"
            value={editForm.githubRepo}
            onChange={(e) => setEditForm({ ...editForm, githubRepo: e.target.value })}
            placeholder="owner/repo"
            hint="owner/repo or a full GitHub URL; clear it to unbind"
          />
        </div>
      </SlidePanel>
    </div>
  )
}

function ViewAllLink({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      style={{
        fontSize: 'var(--font-size-xs)',
        color: 'var(--text-muted)',
        textDecoration: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
      }}
      onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-secondary)')}
      onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
    >
      View all <FiExternalLink size={11} />
    </a>
  )
}

function SectionLabel({ icon: Icon, children }: { icon?: any; children: React.ReactNode }) {
  return (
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
      {Icon && <Icon size={12} />}
      <span>{children}</span>
    </div>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', padding: '4px 0' }}>{children}</div>
}

function PullRow({ pr }: { pr: GithubPull }) {
  return (
    <a
      href={pr.url}
      target="_blank"
      rel="noreferrer"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 0',
        borderTop: '1px dashed var(--border-secondary)',
        textDecoration: 'none',
        color: 'var(--text-primary)',
        fontSize: 'var(--font-size-sm)',
      }}
    >
      <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 'var(--font-size-xs)', flexShrink: 0 }}>
        #{pr.number}
      </span>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pr.title}</span>
      {pr.draft && (
        <span style={{ fontSize: 10, fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', border: '1px solid var(--border-secondary)', padding: '0 5px', flexShrink: 0 }}>
          draft
        </span>
      )}
      <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>{pr.author}</span>
    </a>
  )
}

function IssueRow({ issue }: { issue: GithubIssue }) {
  return (
    <a
      href={issue.url}
      target="_blank"
      rel="noreferrer"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 0',
        borderTop: '1px dashed var(--border-secondary)',
        textDecoration: 'none',
        color: 'var(--text-primary)',
        fontSize: 'var(--font-size-sm)',
      }}
    >
      <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 'var(--font-size-xs)', flexShrink: 0 }}>
        #{issue.number}
      </span>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{issue.title}</span>
      {issue.labels.slice(0, 2).map((l) => (
        <LabelChip key={l.name} name={l.name} color={l.color} />
      ))}
    </a>
  )
}

function LabelChip({ name, color }: { name: string; color: string }) {
  return (
    <span
      style={{
        fontSize: 10,
        border: `1px solid #${color}`,
        color: 'var(--text-secondary)',
        padding: '0 5px',
        whiteSpace: 'nowrap',
        flexShrink: 0,
      }}
    >
      {name}
    </span>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// GitHub board — kanban over live issues / PRs
// ────────────────────────────────────────────────────────────────────────────

type GhCol = 'backlog' | 'progress' | 'review' | 'done'

const GH_COLUMNS: { key: GhCol; label: string; tint: string }[] = [
  { key: 'backlog', label: 'Backlog', tint: '#737373' },
  { key: 'progress', label: 'In progress', tint: '#3B82F6' },
  { key: 'review', label: 'In review', tint: '#A855F7' },
  { key: 'done', label: 'Done', tint: '#22C55E' },
]

interface GhCard {
  id: string
  column: GhCol
  kind: 'issue' | 'pr'
  issue?: GithubIssue
  pr?: GithubPull
}

function GithubBoardTab({ productId }: { productId: number | null }) {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [prod, setProd] = useCachedState<ProductInfo | null>(productId == null ? null : `product:${productId}`, null)
  const [issues, setIssues] = useCachedState<GithubIssueList | null>(productId == null ? null : `gh:${productId}:issues`, null)
  const [pulls, setPulls] = useCachedState<GithubPullList | null>(productId == null ? null : `gh:${productId}:pulls`, null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    if (productId == null) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const p = await api.getProduct(productId)
      setProd(p)
      if (p.githubRepo) {
        const [i, pr] = await Promise.all([
          cached(`gh:${productId}:issues`, () => api.productGithubIssues(productId), 90_000),
          cached(`gh:${productId}:pulls`, () => api.productGithubPulls(productId), 90_000),
        ])
        setIssues((prev) => lastGood(prev, i))
        setPulls((prev) => lastGood(prev, pr))
      }
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId])

  const cards: GhCard[] = useMemo(() => {
    const list: GhCard[] = []
    if (issues?.available) {
      issues.open.forEach((it) =>
        list.push({ id: `i-${it.number}`, column: it.assignee ? 'progress' : 'backlog', kind: 'issue', issue: it }),
      )
      issues.closed.slice(0, 12).forEach((it) =>
        list.push({ id: `i-${it.number}`, column: 'done', kind: 'issue', issue: it }),
      )
    }
    if (pulls?.available) {
      pulls.open.forEach((pr) => list.push({ id: `p-${pr.number}`, column: 'review', kind: 'pr', pr }))
      pulls.closed.slice(0, 8).forEach((pr) => list.push({ id: `p-${pr.number}`, column: 'done', kind: 'pr', pr }))
    }
    return list
  }, [issues, pulls])

  const onMove = async (id: string | number, from: GhCol, to: GhCol) => {
    const card = cards.find((c) => c.id === String(id))
    if (!card || productId == null) return
    if (card.kind === 'pr') {
      toast.info('Pull requests are managed on GitHub — merge or close them there.')
      return
    }
    const num = card.issue!.number
    try {
      if (to === 'done' && from !== 'done') {
        await api.setGithubIssueState(productId, num, 'closed')
        toast.success(`Closed #${num} on GitHub`)
      } else if (from === 'done' && to !== 'done') {
        await api.setGithubIssueState(productId, num, 'open')
        toast.success(`Reopened #${num} on GitHub`)
      } else {
        toast.info('Assign or unassign the issue on GitHub to move it between these columns.')
        return
      }
      invalidateCache(`gh:${productId}:`)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  if (productId == null) {
    return <EmptyState title="No product selected" message="Create a product with the + button in the sidebar." />
  }
  if (loading && !prod) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)' }}>Loading board…</div>
      </Card>
    )
  }
  if (prod && !prod.githubRepo) {
    return (
      <EmptyState
        title="No repository bound"
        message="Bind a GitHub repo on the Dashboard tab — the board mirrors its issues and pull requests."
      />
    )
  }
  if (issues && !issues.available) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>
          {ghUnavailableMessage(issues.reason)}
        </div>
      </Card>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="GitHub board"
        subtitle="Live mirror of the repo: unassigned issues → Backlog, assigned → In progress, open PRs → In review. Drag an issue into Done to close it on GitHub (and out to reopen). Cards open GitHub."
        actions={
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            {prod?.githubRepo && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<FiExternalLink size={13} />}
                  onClick={() => window.open(`https://github.com/${prod.githubRepo}/issues`, '_blank', 'noreferrer')}
                >
                  Issues
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<FiExternalLink size={13} />}
                  onClick={() => window.open(`https://github.com/${prod.githubRepo}/pulls`, '_blank', 'noreferrer')}
                >
                  PRs
                </Button>
              </>
            )}
            <Button
              variant="ghost"
              size="sm"
              icon={<FiRefreshCw size={13} />}
              onClick={() => {
                if (productId != null) invalidateCache(`gh:${productId}:`)
                load()
              }}
            >
              Refresh
            </Button>
          </div>
        }
      />
      <DnDBoard
        columns={GH_COLUMNS}
        items={cards}
        minColumnWidth={250}
        renderCard={(c) => <GhCardView card={c as GhCard} draggable={canWrite} />}
        onMove={(id, from, to) => onMove(id, from as GhCol, to as GhCol)}
      />
    </div>
  )
}

function GhCardView({ card, draggable }: { card: GhCard; draggable: boolean }) {
  const isPr = card.kind === 'pr'
  const title = isPr ? card.pr!.title : card.issue!.title
  const number = isPr ? card.pr!.number : card.issue!.number
  const url = isPr ? card.pr!.url : card.issue!.url
  const who = isPr ? card.pr!.author : card.issue!.assignee || card.issue!.author
  const updated = isPr ? card.pr!.updatedAt : card.issue!.updatedAt
  return (
    <div
      onClick={(e) => {
        e.stopPropagation()
        window.open(url, '_blank', 'noreferrer')
      }}
      title={draggable ? 'Click to open on GitHub · drag to Done to close' : 'Click to open on GitHub'}
      style={{
        background: 'var(--bg-tertiary)',
        border: '1px solid var(--border-secondary)',
        borderRadius: 0,
        padding: '8px 10px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
        {isPr ? (
          <FiGitPullRequest size={12} style={{ color: card.pr!.merged ? '#A855F7' : card.pr!.state === 'open' ? 'var(--color-success)' : 'var(--color-error)' }} />
        ) : (
          <FiAlertCircle size={12} style={{ color: card.issue!.state === 'open' ? 'var(--color-success)' : 'var(--text-muted)' }} />
        )}
        <span style={{ fontFamily: 'var(--font-mono)' }}>#{number}</span>
        {isPr && card.pr!.draft && <span style={{ border: '1px solid var(--border-secondary)', padding: '0 4px', fontSize: 10 }}>draft</span>}
        <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
          {!isPr && card.issue!.comments > 0 && (
            <>
              <FiMessageSquare size={11} /> {card.issue!.comments}
            </>
          )}
        </span>
      </div>
      <div
        style={{
          fontWeight: 500,
          fontSize: 'var(--font-size-sm)',
          marginTop: 4,
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical' as any,
          overflow: 'hidden',
          lineHeight: 1.3,
        }}
      >
        {title}
      </div>
      {!isPr && card.issue!.labels.length > 0 && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
          {card.issue!.labels.slice(0, 3).map((l) => (
            <LabelChip key={l.name} name={l.name} color={l.color} />
          ))}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 11, color: 'var(--text-muted)' }}>
        <span>{who || '—'}</span>
        <span>{daysAgo(updated)}</span>
      </div>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Sprint — points progress + filterable board
// ────────────────────────────────────────────────────────────────────────────

const SPRINT_COLUMNS: { key: SprintStatus; label: string; tint: string; wipLimit?: number }[] = [
  { key: 'backlog', label: 'Backlog', tint: '#737373' },
  { key: 'doing', label: 'Doing', tint: '#3B82F6', wipLimit: 5 },
  { key: 'review', label: 'Review', tint: '#EAB308', wipLimit: 3 },
  { key: 'done', label: 'Done', tint: '#22C55E' },
]

function SprintTab({ productId }: { productId: number | null }) {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [items, setItems] = useCachedState<SprintItem[]>(`sprint:${productId ?? 'all'}`, [])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<SprintItem | null>(null)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<Partial<SprintItem>>({})
  const [search, setSearch] = useState('')
  const [ownerFilter, setOwnerFilter] = useState('all')

  const load = async () => {
    setLoading(true)
    try {
      setItems(await api.listSprintItems(productId ?? undefined))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId])

  const owners = useMemo(
    () => Array.from(new Set(items.map((i) => i.owner).filter(Boolean))).sort(),
    [items],
  )
  const q = search.trim().toLowerCase()
  const visible = items.filter(
    (it) =>
      (ownerFilter === 'all' || it.owner === ownerFilter) &&
      (!q || `${it.title} ${it.description} ${it.sprint}`.toLowerCase().includes(q)),
  )

  const pts = useMemo(() => {
    const per: Record<SprintStatus, number> = { backlog: 0, doing: 0, review: 0, done: 0 }
    const counts: Record<SprintStatus, number> = { backlog: 0, doing: 0, review: 0, done: 0 }
    items.forEach((it) => {
      per[it.status] += it.estimate || 0
      counts[it.status] += 1
    })
    const totalPts = per.backlog + per.doing + per.review + per.done
    const totalCount = counts.backlog + counts.doing + counts.review + counts.done
    return { per, counts, totalPts, totalCount }
  }, [items])

  const pct = pts.totalPts > 0 ? Math.round((pts.per.done / pts.totalPts) * 100) : pts.totalCount > 0 ? Math.round((pts.counts.done / pts.totalCount) * 100) : 0

  const velocity = useMemo(() => {
    const bySprint: Record<string, number> = {}
    items.forEach((it) => {
      if (it.status === 'done') bySprint[it.sprint || 'current'] = (bySprint[it.sprint || 'current'] || 0) + (it.estimate || 1)
    })
    const sprints = Object.keys(bySprint).sort().slice(-6)
    return { values: sprints.map((s) => bySprint[s]), labels: sprints }
  }, [items])

  const move = async (id: number, _from: SprintStatus, to: SprintStatus) => {
    const prev = items
    setItems((rs) => rs.map((r) => (r.id === id ? { ...r, status: to } : r)))
    try {
      await api.updateSprintItem(id, { status: to } as any)
      await load()
    } catch (e: any) {
      setItems(prev)
      toast.error(e?.message)
    }
  }

  const board = visible.map((it) => ({ id: it.id, column: it.status, raw: it }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Sprint"
        subtitle="Drag cards between columns; click a card to edit. Progress and velocity are measured in points."
        actions={
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <FiSearch size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search items…"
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
                  setForm({ status: 'backlog', estimate: 0 })
                  setAdding(true)
                }}
              >
                Add item
              </Button>
            )}
          </div>
        }
      />

      {/* Progress strip */}
      <Card padding="md">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 'var(--space-4)', flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
              Sprint progress
            </div>
            <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.1, marginTop: 2 }}>{pct}%</div>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 2 }}>
              {pts.per.done} of {pts.totalPts} pts · {pts.counts.done} of {pts.totalCount} items done
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
              Velocity · pts per sprint
            </div>
            {velocity.values.length > 0 ? (
              <Sparkline values={velocity.values} width={200} height={36} stroke="var(--color-primary)" fill="var(--color-primary)" />
            ) : (
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 4 }}>
                Completes appear once items are done
              </div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', height: 10, gap: 2, background: 'var(--bg-tertiary)', overflow: 'hidden', marginTop: 12 }}>
          {SPRINT_COLUMNS.map((c) => {
            const w = pts.totalPts ? (pts.per[c.key] / pts.totalPts) * 100 : 0
            if (w === 0) return null
            return <div key={c.key} style={{ width: `${w}%`, background: c.tint }} title={`${c.label}: ${pts.per[c.key]}pt`} />
          })}
        </div>
        <div style={{ display: 'flex', gap: 14, marginTop: 6, fontSize: 11, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
          {SPRINT_COLUMNS.map((c) => (
            <span key={c.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, background: c.tint }} />
              {c.label} {pts.counts[c.key]} · {pts.per[c.key]}pt
            </span>
          ))}
        </div>
      </Card>

      {loading && items.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading…</div>
        </Card>
      ) : (
        <DnDBoard
          columns={SPRINT_COLUMNS}
          items={board}
          renderColumnHeader={(col, count) => {
            const over = col.wipLimit != null && count > col.wipLimit
            return (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, background: col.tint }} />
                  {col.label}
                </span>
                <span
                  style={{
                    fontSize: 'var(--font-size-xs)',
                    color: over ? 'var(--color-warning)' : 'var(--text-muted)',
                    display: 'inline-flex',
                    gap: 4,
                    alignItems: 'center',
                  }}
                >
                  {over && <FiAlertTriangle size={11} />}
                  {count}
                  {col.wipLimit != null && ` / ${col.wipLimit}`}
                </span>
              </div>
            )
          }}
          renderCard={(it) => {
            const r = (it as any).raw as SprintItem
            return (
              <div
                onClick={(e) => {
                  e.stopPropagation()
                  setEditing(r)
                  setForm({ ...r })
                }}
                style={{
                  background: 'var(--bg-tertiary)',
                  border: '1px solid var(--border-secondary)',
                  borderRadius: 0,
                  padding: '8px 10px',
                }}
              >
                <div style={{ fontWeight: 500, fontSize: 'var(--font-size-sm)', lineHeight: 1.3 }}>{r.title}</div>
                {r.description && (
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>—</span>
                  )}
                  <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>{daysAgo(r.updatedAt)}</span>
                  {r.estimate > 0 && (
                    <span style={{ fontSize: 11, background: 'var(--bg-primary)', border: '1px solid var(--border-primary)', padding: '0 6px', fontWeight: 600 }}>
                      {r.estimate}pt
                    </span>
                  )}
                </div>
              </div>
            )
          }}
          onMove={move}
        />
      )}

      <SlidePanel
        open={!!editing || adding}
        onClose={() => {
          setEditing(null)
          setAdding(false)
        }}
        title={editing ? `Edit "${editing.title}"` : 'Add sprint item'}
        subtitle={
          editing
            ? 'Cards move across the board; edit the details here.'
            : 'New items land in Backlog unless you pick another status.'
        }
        footer={
          <>
            {editing && (
              <Button
                variant="ghost"
                onClick={async () => {
                  if (!editing) return
                  if (!await confirm(`Delete "${editing.title}"?`)) return
                  await api.deleteSprintItem(editing.id)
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
            <Button
              onClick={async () => {
                if (!form.title?.trim()) {
                  toast.error('Title required')
                  return
                }
                try {
                  if (editing) {
                    await api.updateSprintItem(editing.id, form as any)
                  } else {
                    await api.createSprintItem({ ...form, product_id: productId } as any)
                  }
                  setEditing(null)
                  setAdding(false)
                  await load()
                  toast.success(editing ? 'Saved' : 'Added to board')
                } catch (e: any) {
                  toast.error(e?.message)
                }
              }}
            >
              {editing ? 'Save' : 'Add item'}
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <Input
            label="Title"
            required
            value={form.title ?? ''}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g. Fix scheduler race on startup"
            autoFocus
          />
          <Textarea
            label="Description"
            rows={3}
            value={form.description ?? ''}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Context, acceptance criteria, links…"
          />
          <FormRow>
            <Select
              label="Status"
              value={form.status ?? 'backlog'}
              options={SPRINT_COLUMNS.map((c) => ({ value: c.key, label: c.label }))}
              onChange={(e) => setForm({ ...form, status: e.target.value as SprintStatus })}
            />
            <OwnerSelect
              value={form.owner ?? ''}
              onChange={(owner) => setForm({ ...form, owner })}
            />
          </FormRow>
          <FormRow>
            <Input
              label="Sprint label"
              value={form.sprint ?? ''}
              onChange={(e) => setForm({ ...form, sprint: e.target.value })}
              placeholder="e.g. 2026-W28"
            />
            <Input
              label="Estimate"
              type="number"
              value={String(form.estimate ?? 0)}
              onChange={(e) => setForm({ ...form, estimate: Number(e.target.value) })}
              hint="Story points"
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

// ────────────────────────────────────────────────────────────────────────────
// Ideas — idea funnel. Backed by the experiments API/model; the statuses are
// relabeled: planned=Idea, running=Exploring, shipped=Validated, killed=Dropped.
// ────────────────────────────────────────────────────────────────────────────

const IDEA_COLUMNS: { key: ExpStatus; label: string; tint: string }[] = [
  { key: 'planned', label: 'Idea', tint: '#737373' },
  { key: 'running', label: 'Exploring', tint: '#3B82F6' },
  { key: 'shipped', label: 'Validated', tint: '#22C55E' },
  { key: 'killed', label: 'Dropped', tint: '#EF4444' },
]

function IdeasTab({ productId }: { productId: number | null }) {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [rows, setRows] = useCachedState<Experiment[]>(`ideas:${productId ?? 'all'}`, [])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<Experiment | null>(null)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<Partial<Experiment>>({})

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listExperiments(productId ?? undefined))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId])

  const items = rows.map((r) => ({ id: r.id, column: r.status, raw: r }))

  const move = async (id: number, _from: ExpStatus, to: ExpStatus) => {
    const prev = rows
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status: to } : r)))
    try {
      await api.updateExperiment(id, { status: to } as any)
      await load()
    } catch (e: any) {
      setRows(prev)
      toast.error(e?.message)
    }
  }

  const submit = async () => {
    if (!form.name?.trim()) {
      toast.error('Name required')
      return
    }
    try {
      if (editing) await api.updateExperiment(editing.id, form)
      else await api.createExperiment({ ...form, product_id: productId } as any)
      setEditing(null)
      setAdding(false)
      setForm({})
      await load()
      toast.success(editing ? 'Saved' : 'Idea added')
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Ideas"
        subtitle="Capture ideas, drag them right as they prove out — or drop the ones that don't."
        actions={
          canWrite ? (
            <Button
              icon={<FiPlus size={14} />}
              onClick={() => {
                setEditing(null)
                setForm({ status: 'planned' })
                setAdding(true)
              }}
            >
              Add idea
            </Button>
          ) : undefined
        }
      />

      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading…</div>
        </Card>
      ) : (
        <DnDBoard
          columns={IDEA_COLUMNS}
          items={items}
          minColumnWidth={230}
          renderCard={(it) => {
            const r = (it as any).raw as Experiment
            return (
              <div
                onClick={(e) => {
                  e.stopPropagation()
                  setEditing(r)
                  setForm({ ...r })
                }}
                style={{
                  background: 'var(--bg-tertiary)',
                  border: '1px solid var(--border-secondary)',
                  borderRadius: 0,
                  padding: '8px 10px',
                }}
              >
                <div style={{ fontWeight: 500, fontSize: 'var(--font-size-sm)', lineHeight: 1.3 }}>{r.name}</div>
                {r.hypothesis && (
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' as any, overflow: 'hidden' }}>
                    {r.hypothesis}
                  </div>
                )}
                <AttachmentBadges attachments={r.attachments} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, fontSize: 11, color: 'var(--text-muted)' }}>
                  <span>{r.owner || '—'}</span>
                  <span>{daysAgo(r.updatedAt)}</span>
                </div>
              </div>
            )
          }}
          onMove={move}
        />
      )}

      <SlidePanel
        open={!!editing || adding}
        onClose={() => {
          setEditing(null)
          setAdding(false)
        }}
        title={editing ? `Edit "${editing.name}"` : 'Add idea'}
        subtitle="Pitch it, decide how you'd know it works, and attach anything useful."
        footer={
          <>
            {editing && (
              <Button
                variant="ghost"
                onClick={async () => {
                  if (!editing) return
                  if (!await confirm(`Delete "${editing.name}"?`)) return
                  await api.deleteExperiment(editing.id)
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
            <Button onClick={submit}>{editing ? 'Save' : 'Add idea'}</Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
          <FormSection title="Idea">
            <Input
              label="Name"
              required
              value={form.name ?? ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Living UI template marketplace"
              autoFocus
            />
            <Textarea
              label="Pitch"
              rows={3}
              value={form.hypothesis ?? ''}
              onChange={(e) => setForm({ ...form, hypothesis: e.target.value })}
              placeholder="Why is this worth exploring? Who is it for?"
            />
          </FormSection>
          <FormSection title="Evaluation">
            <FormRow>
              <Input
                label="Success metric"
                value={form.metric ?? ''}
                onChange={(e) => setForm({ ...form, metric: e.target.value })}
                placeholder="e.g. 20 installs in week one"
              />
              <Select
                label="Status"
                value={form.status ?? 'planned'}
                options={IDEA_COLUMNS.map((c) => ({ value: c.key, label: c.label }))}
                onChange={(e) => setForm({ ...form, status: e.target.value as ExpStatus })}
              />
            </FormRow>
            <OwnerSelect
              value={form.owner ?? ''}
              onChange={(owner) => setForm({ ...form, owner })}
              hint="Who champions this?"
            />
          </FormSection>
          <FormSection title="Outcome" hint="Fill these in when the idea is validated or dropped.">
            <Textarea
              label="Outcome"
              rows={3}
              value={form.result ?? ''}
              onChange={(e) => setForm({ ...form, result: e.target.value })}
              placeholder="What did you learn, with numbers if you have them"
            />
            <Input
              label="Decided at"
              type="date"
              value={form.decidedAt ?? ''}
              onChange={(e) => setForm({ ...form, decidedAt: e.target.value })}
            />
          </FormSection>
          <FormSection title="References">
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

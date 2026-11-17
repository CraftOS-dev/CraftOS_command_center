// @ts-nocheck
/**
 * Knowledge > SOPs: the company's standard operating procedures, stored IN the
 * company_os repo at operations/sops/ (one markdown file per SOP; the repo's
 * README defines operations/ as the home of SOPs).
 *
 * The list groups SOPs by category with status and review health. Opening one
 * gives the Notion-style page (RepoDocPage) with a properties bar: category,
 * owner, status and the review cycle (last_reviewed + review_cadence_days,
 * the same review frontmatter the control-center docs use). New SOPs start
 * from operations/sops/_template.md, which is editable in the repo.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { FiBookOpen, FiCheckCircle, FiPlus, FiSearch, FiUser } from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, EmptyState, Input, Select } from '../ui'
import { FilterPills } from '../common/FilterPills'
import { OwnerSelect } from '../common/OwnerSelect'
import { PageHeader } from '../common/PageHeader'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import { canEdit } from '../../access'
import type { RepoDoc } from '../../types'
import { RepoDocPage, deslug, snippetOf } from './RepoDocPage'

const TEMPLATE_PATH = 'operations/sops/_template.md'
const DEFAULT_CADENCE = 90
const UNCATEGORIZED = 'Uncategorized'

const SOP_STATUS = [
  { key: 'active', label: 'Active', color: '#22C55E' },
  { key: 'draft', label: 'Draft', color: '#F59E0B' },
  { key: 'archived', label: 'Archived', color: '#737373' },
]
const statusOf = (meta: Record<string, string>) =>
  SOP_STATUS.find((s) => s.key === meta.status) || SOP_STATUS[1]

const pad = (n: number) => String(n).padStart(2, '0')
const todayKey = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Review health from last_reviewed + review_cadence_days. */
function reviewInfo(meta: Record<string, string>) {
  const cadence = Number(meta.review_cadence_days) > 0 ? Number(meta.review_cadence_days) : DEFAULT_CADENCE
  const last = meta.last_reviewed || ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(last)) {
    return { cadence, state: 'never', label: 'Never reviewed', color: 'var(--text-muted)' }
  }
  const today = new Date(`${todayKey()}T00:00:00`).getTime()
  const age = Math.round((today - new Date(`${last}T00:00:00`).getTime()) / 86_400_000)
  const dueIn = cadence - age
  if (dueIn < 0) return { cadence, state: 'overdue', label: `Review overdue by ${-dueIn}d`, color: '#EF4444' }
  if (dueIn <= 14) return { cadence, state: 'soon', label: `Review due in ${dueIn}d`, color: '#F59E0B' }
  return { cadence, state: 'ok', label: `Reviewed ${last}`, color: 'var(--text-muted)' }
}

/** Active SOPs that were never reviewed or are past their review date. */
const needsReview = (s: RepoDoc) =>
  statusOf(s.meta).key === 'active' && ['never', 'overdue'].includes(reviewInfo(s.meta).state)

function StatusChip({ meta }: { meta: Record<string, string> }) {
  const st = statusOf(meta)
  return (
    <span
      style={{
        border: `1px solid ${st.color}`,
        color: st.color,
        padding: '0 6px',
        fontSize: 10,
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: 0.4,
        flexShrink: 0,
      }}
    >
      {st.label}
    </span>
  )
}

export function SopsTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [sops, setSops] = useState<RepoDoc[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [creating, setCreating] = useState<{ body: string } | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')

  const load = useCallback(async () => {
    try {
      setSops(await api.listRepoDocs('sop'))
    } catch (e: any) {
      toast.error(e?.message || 'Could not load SOPs')
      setSops([])
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const categories = useMemo(
    () => Array.from(new Set((sops || []).map((s) => s.meta.category).filter(Boolean))).sort(),
    [sops],
  )

  const startNew = async () => {
    let body = ''
    try {
      body = (await api.companyDoc(TEMPLATE_PATH)).md || ''
    } catch {
      /* no template in the repo: start from a blank page */
    }
    setCreating({ body })
  }

  if (creating || selected) {
    return (
      <RepoDocPage
        kind="sop"
        name={creating ? null : selected}
        canWrite={canWrite}
        section="SOPs"
        noun="SOP"
        titlePlaceholder="Untitled SOP"
        newBody={creating ? creating.body : ''}
        newMeta={{ status: 'draft', review_cadence_days: String(DEFAULT_CADENCE) }}
        renderProps={(p) => <SopProperties {...p} categories={categories} />}
        onBack={() => {
          setCreating(null)
          setSelected(null)
          load()
        }}
      />
    )
  }

  const all = sops || []
  const counts = {
    all: all.length,
    active: all.filter((s) => statusOf(s.meta).key === 'active').length,
    draft: all.filter((s) => statusOf(s.meta).key === 'draft').length,
    archived: all.filter((s) => statusOf(s.meta).key === 'archived').length,
    review: all.filter(needsReview).length,
  }

  const q = search.trim().toLowerCase()
  const visible = all.filter(
    (s) =>
      (filter === 'all' || (filter === 'review' ? needsReview(s) : statusOf(s.meta).key === filter)) &&
      (!q || `${s.title} ${s.excerpt} ${s.meta.owner || ''} ${s.meta.category || ''}`.toLowerCase().includes(q)),
  )

  // Group by category; within a group: active, draft, archived, then title.
  const groups: Record<string, RepoDoc[]> = {}
  for (const s of visible) (groups[s.meta.category || UNCATEGORIZED] ||= []).push(s)
  const order = (s: RepoDoc) => SOP_STATUS.findIndex((x) => x.key === statusOf(s.meta).key)
  const groupNames = Object.keys(groups).sort((a, b) =>
    a === UNCATEGORIZED ? 1 : b === UNCATEGORIZED ? -1 : a.localeCompare(b),
  )
  for (const g of groupNames) {
    groups[g].sort((a, b) => order(a) - order(b) || (a.title || a.name).localeCompare(b.title || b.name))
  }

  const newButton = canWrite ? (
    <Button size="sm" icon={<FiPlus size={14} />} onClick={startNew}>
      New SOP
    </Button>
  ) : undefined

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="SOPs"
        subtitle="Standard operating procedures, stored in the company OS repo (operations/sops/). Open one to read or edit it in place."
        actions={
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <FiSearch size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SOPs…"
                style={{ paddingLeft: 30, width: 220 }}
              />
            </div>
            {newButton}
          </div>
        }
      />

      {sops === null ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading SOPs…</div>
        </Card>
      ) : all.length === 0 ? (
        <EmptyState
          icon={<FiBookOpen size={32} />}
          title="No SOPs yet"
          message="Write the first standard operating procedure. It starts from the repo's SOP template and is saved as markdown in operations/sops/."
          action={newButton}
        />
      ) : (
        <>
          <FilterPills
            options={[
              { value: 'all', label: 'All', count: counts.all },
              { value: 'active', label: 'Active', count: counts.active },
              { value: 'draft', label: 'Draft', count: counts.draft },
              { value: 'archived', label: 'Archived', count: counts.archived },
              { value: 'review', label: 'Needs review', count: counts.review },
            ]}
            value={filter}
            onChange={setFilter}
          />

          {groupNames.length === 0 && (
            <Card padding="lg">
              <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>No SOPs match this filter.</div>
            </Card>
          )}

          {groupNames.map((g) => (
            <Card key={g} padding="none">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 8,
                  padding: '10px var(--space-4)',
                  fontSize: 11,
                  textTransform: 'uppercase',
                  letterSpacing: 0.6,
                  color: 'var(--text-muted)',
                  fontWeight: 700,
                }}
              >
                {g}
                <span style={{ fontWeight: 500 }}>{groups[g].length}</span>
              </div>
              {groups[g].map((s) => {
                const rv = reviewInfo(s.meta)
                const snippet = snippetOf(s.excerpt)
                return (
                  <div
                    key={s.name}
                    onClick={() => setSelected(s.name)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'var(--space-3)',
                      padding: '11px var(--space-4)',
                      borderTop: '1px solid var(--border-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    <StatusChip meta={s.meta} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.title || deslug(s.name)}
                      </div>
                      {snippet && (
                        <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {snippet}
                        </div>
                      )}
                    </div>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)', flexShrink: 0, width: 130, overflow: 'hidden', whiteSpace: 'nowrap' }}>
                      <FiUser size={11} /> {s.meta.owner || 'No owner'}
                    </span>
                    <span style={{ fontSize: 'var(--font-size-xs)', color: rv.color, flexShrink: 0, width: 150, textAlign: 'right', fontWeight: rv.state === 'overdue' ? 700 : 400 }}>
                      {statusOf(s.meta).key === 'archived' ? `Updated ${(s.updatedAt || '').slice(0, 10)}` : rv.label}
                    </span>
                  </div>
                )
              })}
            </Card>
          ))}
        </>
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// SOP properties bar: category, owner, status, review cycle
// ────────────────────────────────────────────────────────────────────────────

function SopProperties({
  meta,
  setField,
  canWrite,
  categories,
}: {
  meta: Record<string, string>
  setField: (key: string, value: string) => void
  canWrite: boolean
  categories: string[]
}) {
  const rv = reviewInfo(meta)
  const st = statusOf(meta)
  const cadence = meta.review_cadence_days || String(DEFAULT_CADENCE)

  const reviewLine = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 'var(--font-size-xs)' }}>
      <span style={{ color: rv.color, fontWeight: rv.state === 'overdue' ? 700 : 500 }}>{rv.label}</span>
      <span style={{ color: 'var(--text-muted)' }}>· reviewed every {rv.cadence} days</span>
      {canWrite && (
        <Button size="sm" variant="secondary" icon={<FiCheckCircle size={12} />} onClick={() => setField('last_reviewed', todayKey())}>
          Mark reviewed today
        </Button>
      )}
    </div>
  )

  if (!canWrite) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 'var(--space-3)', borderBottom: '1px solid var(--border-secondary)' }}>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: 'var(--font-size-sm)', color: 'var(--text-secondary)' }}>
          <StatusChip meta={meta} />
          <span>{meta.category || UNCATEGORIZED}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <FiUser size={12} /> {meta.owner || 'No owner'}
          </span>
        </div>
        {reviewLine}
      </div>
    )
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-3)',
        padding: 'var(--space-3)',
        border: '1px solid var(--border-secondary)',
        background: 'var(--bg-primary)',
      }}
    >
      <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <Input
          label="Category"
          value={meta.category || ''}
          onChange={(e) => setField('category', e.target.value)}
          placeholder="e.g. Finance"
          list="sop-categories"
        />
        <datalist id="sop-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <OwnerSelect value={meta.owner || ''} onChange={(owner) => setField('owner', owner)} />
        <Select
          label="Status"
          value={st.key}
          options={SOP_STATUS.map((s) => ({ value: s.key, label: s.label }))}
          onChange={(e) => setField('status', e.target.value)}
        />
        <Input
          label="Last reviewed"
          type="date"
          value={meta.last_reviewed || ''}
          onChange={(e) => setField('last_reviewed', e.target.value)}
        />
        <Input
          label="Review every (days)"
          type="number"
          min={1}
          value={cadence}
          onChange={(e) => setField('review_cadence_days', e.target.value.replace(/\D/g, ''))}
        />
      </div>
      {reviewLine}
    </div>
  )
}

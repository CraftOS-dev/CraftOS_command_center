// @ts-nocheck
/**
 * Relationships — the six company-OS CRM workbooks, surfaced.
 *
 * SINGLE-WORKBOOK MODEL (2026-09-23): one row per relationship. The row owns
 * identity, research, AND live state — Status, Last Contact Date, Relationship
 * Outcome, Next Action, Next Action Date, Do Not Contact are standardized
 * columns across all six workbooks. The old per-track pipeline/initiative
 * trackers were merged into the contact rows and retired.
 *
 * Layout:
 *   ┌───────────────────────────────────────────────────────────┐
 *   │ Relationship engine — Loop 07 control panel               │
 *   │ (per-track funnel viz · live/overdue/due-soon · controls) │
 *   ├───────────────────────────────────────────────────────────┤
 *   │ [Investors][Product leads][Developers][Creators][…tabs]   │
 *   │ one relationships table per track                         │
 *   └───────────────────────────────────────────────────────────┘
 *
 * TWO-WAY: edits write into the Excel workbook FIRST (409 if it is open in
 * Excel), then the mirror. Workbook edits flow back via the watcher (~2 min).
 */
import { useEffect, useMemo, useState } from 'react'
import {
  FiAlertTriangle,
  FiBookOpen,
  FiClock,
  FiDownload,
  FiExternalLink,
  FiMessageCircle,
  FiPlus,
  FiRefreshCw,
  FiShare2,
  FiUsers,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, Checkbox, EmptyState, Input, Select, Textarea } from '../ui'
import { FilterPills } from '../common/FilterPills'
import { FormRow } from '../common/FormLayout'
import { Markdown } from '../common/Markdown'
import { SlidePanel } from '../common/SlidePanel'
import { api } from '../../api'
import type { CrmPipelineSummary, CrmRecord, CrmTrackSummary } from '../../types'

const TRACKS = [
  { track: '01-investors-seed-us', label: 'Investors' },
  { track: '02-leads-craftbot-live', label: 'Product leads' },
  { track: '03-developers-oss', label: 'Developers' },
  { track: '04-creators-commission', label: 'Creators' },
  { track: '05-collaborators-reach', label: 'Strategic' },
  { track: '06-enterprise-direct', label: 'Services' },
]
// Only the creators workbook has an Email column.
const CREATOR_TRACK = '04-creators-commission'

// Canonical relationship funnel (loop 07 vocabulary), earliest → latest.
const STAGE_ORDER = ['Researching', 'Verified', 'Contacted', 'Replied', 'Qualified', 'Accepted', 'Declined']
const STAGE_COLOR: Record<string, string> = {
  Researching: '#737373',
  Verified: '#3B82F6',
  Contacted: '#F59E0B',
  Replied: '#A855F7',
  Qualified: '#14B8A6',
  Accepted: '#22C55E',
  Declined: '#EF4444',
}
const stageColor = (s: string) => STAGE_COLOR[s] || 'var(--text-muted)'

const withCurrent = (options: string[], current: string) =>
  (current && !options.includes(current) ? [current, ...options] : options).map((v) => ({ value: v, label: v || '—' }))

function StageChip({ stage, count }: { stage: string; count?: number }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '2px 8px',
        fontSize: 11,
        fontWeight: 600,
        color: 'var(--text-primary)',
        background: 'var(--bg-tertiary)',
        border: '1px solid var(--border-secondary)',
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: stageColor(stage), flexShrink: 0 }} />
      {stage || '—'}
      {count !== undefined && <span style={{ opacity: 0.65 }}>{count}</span>}
    </span>
  )
}

export function Relationships() {
  const [summary, setSummary] = useState<CrmPipelineSummary | null>(null)
  const [active, setActive] = useState(TRACKS[0].track)
  const [loopOpen, setLoopOpen] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  const loadSummary = async () => {
    try {
      setSummary(await api.crmPipelineSummary())
    } catch {
      /* panel simply shows n/a */
    }
  }
  useEffect(() => {
    loadSummary()
  }, [reloadKey])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', minWidth: 0 }}>
      <div style={{ fontSize: 22, fontWeight: 700 }}>Relationships</div>

      <PipelinePanel
        summary={summary}
        active={active}
        onSelectTrack={setActive}
        onOpenLoop={() => setLoopOpen(true)}
        onChanged={() => setReloadKey((k) => k + 1)}
      />

      {/* Track tabs (below the engine panel) */}
      <div style={{ display: 'flex', gap: 'var(--space-1)', borderBottom: '1px solid var(--border-primary)', overflowX: 'auto' }}>
        {TRACKS.map((t) => {
          const isActive = t.track === active
          const st = summary?.tracks.find((x) => x.track === t.track)
          return (
            <button
              key={t.track}
              onClick={() => setActive(t.track)}
              style={{
                background: 'transparent',
                border: 'none',
                borderBottom: isActive ? '2px solid var(--color-primary)' : '2px solid transparent',
                color: isActive ? 'var(--color-primary)' : 'var(--text-secondary)',
                padding: 'var(--space-2) var(--space-3)',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: isActive ? 600 : 500,
                whiteSpace: 'nowrap',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {t.label}
              {st ? <span style={{ fontSize: 11, opacity: 0.65 }}>{st.records}</span> : null}
            </button>
          )
        })}
      </div>

      <div key={active + reloadKey} style={{ minWidth: 0, animation: 'pageIn 240ms var(--ease-out-expo)' }}>
        <TrackTab track={active} onMutated={loadSummary} />
      </div>

      <SlidePanel
        open={loopOpen}
        onClose={() => setLoopOpen(false)}
        title={summary?.loop.name || 'Loop 07 — CRM Follow-Ups'}
        subtitle="operations/operating-loops — the automation that maintains these CRMs"
      >
        <LoopDoc path={summary?.loop.file || 'operations/operating-loops/loop-07-outreach-followups.md'} />
      </SlidePanel>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Relationship engine — the automation-pipeline control panel
// ────────────────────────────────────────────────────────────────────────────

function PipelinePanel({
  summary,
  active,
  onSelectTrack,
  onOpenLoop,
  onChanged,
}: {
  summary: CrmPipelineSummary | null
  active: string
  onSelectTrack: (t: string) => void
  onOpenLoop: () => void
  onChanged: () => void
}) {
  const [syncing, setSyncing] = useState(false)
  const [importing, setImporting] = useState(false)

  const syncRepo = async () => {
    setSyncing(true)
    try {
      const st = await api.companyOsSync()
      if (st?.sync && !st.sync.ok) {
        toast.error(st.sync.error || 'Repo sync failed')
      } else {
        const s = st?.sync
        const bits = []
        if (s?.committed) bits.push('committed local changes')
        if (s?.pulled) bits.push(`pulled ${s.pulled}`)
        if (s?.pushed) bits.push(`pushed ${s.pushed}`)
        toast.success(bits.length ? `Repo synced: ${bits.join(', ')}` : 'Repo already in sync')
      }
      onChanged()
    } catch (e: any) {
      toast.error(e?.message || 'Sync failed')
    } finally {
      setSyncing(false)
    }
  }

  const reimport = async () => {
    setImporting(true)
    try {
      const r = await api.crmImport()
      if (r?.ok) {
        toast.success(`Re-imported: ${Object.entries(r.counts || {}).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(' · ')}`)
      } else {
        toast.error(r?.error || (r?.errors || []).join('; ') || 'Import reported errors')
      }
      onChanged()
    } catch (e: any) {
      toast.error(e?.message || 'Import failed')
    } finally {
      setImporting(false)
    }
  }

  const totals = summary?.totals
  const loop = summary?.loop

  return (
    <Card padding="md">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        {/* Header: loop identity + controls */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'center', flex: 1, minWidth: 260 }}>
            <div
              aria-hidden
              style={{
                width: 38,
                height: 38,
                background: 'var(--color-primary)',
                color: 'white',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <FiShare2 size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 'var(--font-size-base)' }}>Relationship engine</div>
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                {loop ? (
                  <>
                    <button
                      onClick={onOpenLoop}
                      style={{ background: 'none', border: 'none', padding: 0, color: 'var(--color-primary)', cursor: 'pointer', fontSize: 'inherit', fontWeight: 600 }}
                    >
                      {loop.name}
                    </button>
                    {' · '}{loop.cadence} · {loop.maintainer}
                  </>
                ) : (
                  'Loading engine state…'
                )}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
            <Button size="sm" variant="ghost" icon={<FiBookOpen size={13} />} onClick={onOpenLoop}>
              View loop
            </Button>
            <Button size="sm" variant="ghost" icon={<FiRefreshCw size={13} />} onClick={syncRepo} loading={syncing}>
              Sync repo
            </Button>
            <Button size="sm" icon={<FiDownload size={13} />} onClick={reimport} loading={importing}>
              Re-import workbooks
            </Button>
          </div>
        </div>

        {loop && (
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)', borderLeft: '3px solid var(--border-primary)', paddingLeft: 10 }}>
            {loop.rule} One row per relationship — status, next action and outcome live on the row. App edits write
            straight back into the workbook; workbook edits appear here within ~2 minutes.
          </div>
        )}

        {/* Totals strip */}
        <div style={{ display: 'flex', gap: 'var(--space-4)', flexWrap: 'wrap', alignItems: 'center' }}>
          <PanelStat icon={FiUsers} label="Relationships" value={totals ? totals.records : '—'} />
          <PanelStat
            icon={FiMessageCircle}
            label="Live conversations"
            value={totals ? totals.active : '—'}
            tone={totals && totals.active > 0 ? 'var(--color-primary)' : undefined}
          />
          <PanelStat
            icon={FiAlertTriangle}
            label="Overdue actions"
            value={totals ? totals.overdue : '—'}
            tone={totals && totals.overdue > 0 ? 'var(--color-warning)' : undefined}
          />
          <PanelStat icon={FiClock} label="Due in 7 days" value={totals ? totals.dueSoon : '—'} />
          <div style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>
            {summary?.lastImportAt
              ? `Workbooks mirrored ${String(summary.lastImportAt).slice(0, 16).replace('T', ' ')} UTC`
              : 'Not imported yet — press “Re-import workbooks”'}
          </div>
        </div>

        {/* Per-track funnel: stacked status bar + counts; click selects the tab */}
        <div
          style={{
            display: 'grid',
            gap: 'var(--space-2)',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          }}
        >
          {(summary?.tracks || TRACKS.map((t) => ({ ...t, records: 0, statuses: {}, active: 0, overdue: 0, dueSoon: 0, doNotContact: 0 }) as CrmTrackSummary)).map((t) => (
            <TrackFunnelCard key={t.track} t={t} active={t.track === active} onClick={() => onSelectTrack(t.track)} />
          ))}
        </div>

        {/* Stage legend */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {STAGE_ORDER.map((s) => (
            <span key={s} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, color: 'var(--text-muted)' }}>
              <span style={{ width: 8, height: 8, background: stageColor(s), display: 'inline-block' }} />
              {s}
            </span>
          ))}
        </div>
      </div>
    </Card>
  )
}

function PanelStat({ icon: Icon, label, value, tone }: { icon: any; label: string; value: any; tone?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <Icon size={14} style={{ color: tone || 'var(--text-muted)' }} />
      <span style={{ fontSize: 18, fontWeight: 700, color: tone || 'var(--text-primary)' }}>{value}</span>
      <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{label}</span>
    </div>
  )
}

function TrackFunnelCard({ t, active, onClick }: { t: CrmTrackSummary; active: boolean; onClick: () => void }) {
  const total = Math.max(1, t.records)
  const known = STAGE_ORDER.filter((s) => (t.statuses[s] || 0) > 0)
  const other = t.records - known.reduce((a, s) => a + (t.statuses[s] || 0), 0)
  return (
    <div
      onClick={onClick}
      role="button"
      style={{
        border: active ? '1px solid var(--color-primary)' : '1px solid var(--border-secondary)',
        background: active ? 'var(--color-primary-subtle, var(--bg-tertiary))' : 'var(--bg-secondary)',
        padding: '10px 12px',
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontWeight: 700, fontSize: 'var(--font-size-sm)', color: active ? 'var(--color-primary)' : 'var(--text-primary)' }}>
          {t.label}
        </span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {t.records} rec{t.active > 0 ? ` · ${t.active} live` : ''}
        </span>
      </div>
      {/* stacked status bar */}
      <div style={{ display: 'flex', height: 8, width: '100%', background: 'var(--bg-tertiary)', overflow: 'hidden' }}>
        {STAGE_ORDER.map((s) => {
          const c = t.statuses[s] || 0
          if (!c) return null
          return <div key={s} title={`${s}: ${c}`} style={{ width: `${(c / total) * 100}%`, background: stageColor(s) }} />
        })}
        {other > 0 && <div title={`Other: ${other}`} style={{ width: `${(other / total) * 100}%`, background: 'var(--border-primary)' }} />}
      </div>
      <div style={{ display: 'flex', gap: 8, fontSize: 10, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
        {known.slice(0, 3).map((s) => (
          <span key={s}>{s} {t.statuses[s]}</span>
        ))}
        {t.overdue > 0 && <span style={{ color: 'var(--color-warning)', fontWeight: 700 }}>{t.overdue} overdue</span>}
        {t.dueSoon > 0 && <span>{t.dueSoon} due soon</span>}
      </div>
    </div>
  )
}

function LoopDoc({ path }: { path: string }) {
  const [md, setMd] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    api.companyDoc(path).then(
      (d) => alive && setMd(d.md),
      () => alive && setMd('_Could not load the loop document._'),
    )
    return () => {
      alive = false
    }
  }, [path])
  return md === null ? <div style={{ color: 'var(--text-muted)' }}>Loading…</div> : <Markdown source={md} />
}

// ────────────────────────────────────────────────────────────────────────────
// Per-track tab — one relationships table (editable rows)
// ────────────────────────────────────────────────────────────────────────────

function TrackTab({ track, onMutated }: { track: string; onMutated: () => void }) {
  const [records, setRecords] = useState<CrmRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [selected, setSelected] = useState<CrmRecord | null>(null)
  const [adding, setAdding] = useState(false)

  const load = async () => {
    try {
      setRecords(await api.listCrmRecords(track))
    } catch {
      /* empty state below */
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    setLoading(true)
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track])

  const statuses = useMemo(() => {
    const c: Record<string, number> = {}
    records.forEach((r) => {
      const s = r.status || 'Unknown'
      c[s] = (c[s] || 0) + 1
    })
    const known = STAGE_ORDER.filter((s) => c[s])
    const rest = Object.keys(c).filter((s) => !STAGE_ORDER.includes(s)).sort()
    return [...known, ...rest].map((s) => ({ value: s, label: s, count: c[s] }))
  }, [records])

  const visible = records.filter((r) => {
    if (status !== 'all' && (r.status || 'Unknown') !== status) return false
    const q = search.trim().toLowerCase()
    if (!q) return true
    return [r.recordId, r.name, r.organization, r.role, r.market, r.owner, r.whyFit, r.nextAction, r.outcome]
      .some((v) => String(v || '').toLowerCase().includes(q))
  })

  const srcFile = records[0]?.sourceFile

  if (loading && records.length === 0) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading…</div>
      </Card>
    )
  }

  if (!loading && records.length === 0) {
    return (
      <>
        <EmptyState
          icon={<FiUsers size={32} />}
          title="No CRM rows imported yet"
          message="Press “Re-import workbooks” in the Relationship engine panel above to mirror the Excel CRMs here, or add the first relationship directly."
          action={
            <Button size="sm" icon={<FiPlus size={14} />} onClick={() => setAdding(true)}>
              Add relationship
            </Button>
          }
        />
        <AddRecordPanel
          open={adding}
          track={track}
          onClose={() => setAdding(false)}
          onCreated={() => {
            setAdding(false)
            load()
            onMutated()
          }}
        />
      </>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <div style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'center', flexWrap: 'wrap' }}>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, org, next action…"
          style={{ maxWidth: 300 }}
        />
        <FilterPills
          options={[{ value: 'all', label: 'All', count: records.length }, ...statuses]}
          value={status}
          onChange={setStatus}
        />
        <div style={{ marginLeft: 'auto' }}>
          <Button size="sm" icon={<FiPlus size={14} />} onClick={() => setAdding(true)}>
            Add relationship
          </Button>
        </div>
      </div>

      <Card padding="none">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
            <thead>
              <tr style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)' }}>
                <Th>ID</Th><Th>Name</Th><Th>Organization</Th><Th>Market</Th><Th>Pri</Th><Th>Status</Th><Th>Next action</Th><Th>Due</Th><Th>Outcome</Th><Th>Owner</Th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setSelected(r)}
                  style={{ borderTop: '1px solid var(--border-secondary)', cursor: 'pointer' }}
                >
                  <Td mono>{r.recordId}</Td>
                  <Td strong>{r.name}</Td>
                  <Td muted style={{ maxWidth: 170 }}>{r.organization}</Td>
                  <Td muted>{r.market}</Td>
                  <Td muted>{r.priority}</Td>
                  <Td><StageChip stage={r.status} /></Td>
                  <Td muted style={{ maxWidth: 260 }}>{r.nextAction || '—'}</Td>
                  <Td muted>{r.nextActionDate || '—'}</Td>
                  <Td muted style={{ maxWidth: 180 }}>{r.outcome || '—'}</Td>
                  <Td muted>{r.owner}</Td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={10} style={{ padding: 'var(--space-4)', color: 'var(--text-muted)', textAlign: 'center' }}>
                    No records match.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {srcFile && (
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Two-way mirror of <code style={{ fontFamily: 'var(--font-mono)' }}>{srcFile}</code> — one row per relationship;
          edits here write into the workbook, workbook edits appear here within ~2 minutes.
        </div>
      )}

      <SlidePanel
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.name}` : ''}
        subtitle={selected ? `${selected.recordId} · ${selected.organization || '—'} · ${selected.market || '—'}` : ''}
      >
        {selected && (
          <RecordDetail
            r={selected}
            onSaved={(rec) => {
              setRecords((rs) => rs.map((x) => (x.id === rec.id ? rec : x)))
              setSelected(rec)
              onMutated()
            }}
          />
        )}
      </SlidePanel>

      <AddRecordPanel
        open={adding}
        track={track}
        onClose={() => setAdding(false)}
        onCreated={() => {
          setAdding(false)
          load()
          onMutated()
        }}
      />
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Add relationship — appends a row to the track's workbook (auto <PFX>-APP-###)
// ────────────────────────────────────────────────────────────────────────────

function AddRecordPanel({
  open,
  track,
  onClose,
  onCreated,
}: {
  open: boolean
  track: string
  onClose: () => void
  onCreated: () => void
}) {
  const hasEmail = track === CREATOR_TRACK
  const empty = {
    name: '', organization: '', role: '', market: '', priority: 'P2', status: 'Researching',
    contactPath: '', sourceUrl: '', email: '', owner: 'Foong', whyFit: '',
    nextAction: '', nextActionDate: '', notes: '',
  }
  const [form, setForm] = useState<any>(empty)
  const [allowDuplicate, setAllowDuplicate] = useState(false)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (open) {
      setForm(empty)
      setAllowDuplicate(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, track])

  const create = async () => {
    if (!form.name.trim()) return toast.error('Name is required')
    setSaving(true)
    try {
      const body: any = { track, allowDuplicate, ...form }
      if (!hasEmail) delete body.email
      const res = await api.createCrmRecord(body)
      toast.success(`${res.id} added to ${res.file}`)
      if ((res.skipped || []).length) toast.warn(`Not in this workbook: ${res.skipped.join(', ')}`)
      onCreated()
    } catch (e: any) {
      toast.error(e?.message || 'Create failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      title="Add relationship"
      subtitle="Appends a row to this track's workbook — the ID is auto-generated, Source is stamped 'Added via Command Center app'."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={create} loading={saving} icon={<FiPlus size={14} />}>Add to workbook</Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <FormRow>
          <Input label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Person or organization" autoFocus />
          <Input label="Organization" value={form.organization} onChange={(e) => setForm({ ...form, organization: e.target.value })} />
        </FormRow>
        <FormRow>
          <Input label="Role / persona" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} placeholder="e.g. Founder / Partner / CTO" />
          <Input label="Market" value={form.market} onChange={(e) => setForm({ ...form, market: e.target.value })} placeholder="e.g. Japan / United States" />
        </FormRow>
        <FormRow>
          <Select
            label="Status"
            value={form.status}
            options={withCurrent(STAGE_ORDER, form.status)}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
          />
          <Select
            label="Priority"
            value={form.priority}
            options={withCurrent(['P1', 'P2', 'P3'], form.priority)}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
          />
          <Input label="Owner" value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} />
        </FormRow>
        <FormRow>
          <Input label="Contact path / handle" value={form.contactPath} onChange={(e) => setForm({ ...form, contactPath: e.target.value })} placeholder="e.g. @handle / email / warm intro" />
          {hasEmail && <Input label="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}
        </FormRow>
        <Input label="Source URL" value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} placeholder="https://…" />
        <Input label="Why it fits" value={form.whyFit} onChange={(e) => setForm({ ...form, whyFit: e.target.value })} placeholder="One line on why this relationship matters" />
        <FormRow>
          <Input label="Next action" value={form.nextAction} onChange={(e) => setForm({ ...form, nextAction: e.target.value })} />
          <Input label="Next action date" type="date" value={form.nextActionDate} onChange={(e) => setForm({ ...form, nextActionDate: e.target.value })} />
        </FormRow>
        <Textarea label="Notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <Checkbox
          label="Add anyway (legitimate cross-CRM duplicate)"
          checked={allowDuplicate}
          onChange={(e) => setAllowDuplicate(e.target.checked)}
        />
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Duplicate guard: the name is checked against all six CRM workbooks first (INDEX rule). If the person already
          exists elsewhere, you'll get the existing ID — tick the box only for a legitimate cross-CRM entry.
        </div>
      </div>
    </SlidePanel>
  )
}

function Th({ children }: { children?: any }) {
  return <th style={{ textAlign: 'left', padding: '8px var(--space-3)', whiteSpace: 'nowrap' }}>{children}</th>
}

function Td({ children, mono, strong, muted, style }: { children?: any; mono?: boolean; strong?: boolean; muted?: boolean; style?: any }) {
  return (
    <td
      style={{
        padding: '8px var(--space-3)',
        color: muted ? 'var(--text-muted)' : 'var(--text-primary)',
        fontFamily: mono ? 'var(--font-mono)' : undefined,
        fontSize: mono ? 'var(--font-size-xs)' : undefined,
        fontWeight: strong ? 600 : undefined,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {children}
    </td>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Record detail — editable relationship state + read-only research context
// ────────────────────────────────────────────────────────────────────────────

function RecordDetail({ r, onSaved }: { r: CrmRecord; onSaved: (rec: CrmRecord) => void }) {
  const hasEmail = r.track === CREATOR_TRACK
  const initial = () => ({
    status: r.status, priority: r.priority, owner: r.owner, contactPath: r.contactPath,
    notes: r.notes, lastContact: r.lastContact, outcome: r.outcome,
    nextAction: r.nextAction, nextActionDate: r.nextActionDate,
    email: r.email, doNotContact: r.doNotContact,
  })
  const [form, setForm] = useState(initial)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setForm(initial())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.id])

  const save = async () => {
    setSaving(true)
    try {
      const body: any = {
        status: form.status, priority: form.priority, owner: form.owner,
        contactPath: form.contactPath, notes: form.notes,
        lastContact: form.lastContact, outcome: form.outcome,
        nextAction: form.nextAction, nextActionDate: form.nextActionDate,
        doNotContact: form.doNotContact,
      }
      if (hasEmail) body.email = form.email
      const res = await api.updateCrmRecord(r.id, body)
      if (res.changed > 0) toast.success(`Saved to ${res.file}`)
      else toast.info('No changes to save')
      if ((res.skipped || []).length) toast.warn(`Not in this workbook: ${res.skipped.join(', ')}`)
      onSaved(res.record)
    } catch (e: any) {
      toast.error(e?.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const link = (url: string, label: string) =>
    url ? (
      <a href={url} target="_blank" rel="noreferrer" style={{ color: 'var(--color-primary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        {label} <FiExternalLink size={11} />
      </a>
    ) : (
      <span style={{ color: 'var(--text-muted)' }}>—</span>
    )

  const readRows: [string, any][] = [
    ['Role', r.role || '—'],
    ['Scores', `${r.qualScore || 0}/25 qual · ${r.evidenceScore || 0}/5 evidence · ${r.reachScore || 0}/5 reach`],
    ['Outreach channel', r.outreachChannel || '—'],
    ['Warm path', r.warmPath || '—'],
    ['Source', link(r.sourceUrl, 'Primary source')],
    ['Secondary', link(r.secondaryUrl, 'Secondary source')],
    ['Verified', r.verifiedDate || '—'],
    ['Next review', r.nextReviewDate || '—'],
  ]
  const extra = Object.entries(r.extra || {})

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', fontSize: 'var(--font-size-sm)' }}>
      {r.whyFit && (
        <div style={{ borderLeft: '3px solid var(--color-primary)', paddingLeft: 10, color: 'var(--text-primary)' }}>
          {r.whyFit}
        </div>
      )}

      {/* Editable relationship state — writes back into the workbook on save */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <FormRow>
          <Select
            label="Status"
            value={form.status}
            options={withCurrent(STAGE_ORDER, form.status)}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
          />
          <Select
            label="Priority"
            value={form.priority}
            options={withCurrent(['P1', 'P2', 'P3'], form.priority)}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
          />
          <Select
            label="Do not contact"
            value={form.doNotContact}
            options={[{ value: '', label: '—' }, { value: 'No', label: 'No' }, { value: 'Yes', label: 'Yes' }]}
            onChange={(e) => setForm({ ...form, doNotContact: e.target.value })}
          />
        </FormRow>
        <FormRow>
          <Input label="Next action" value={form.nextAction} onChange={(e) => setForm({ ...form, nextAction: e.target.value })} />
          <Input label="Next action date" type="date" value={form.nextActionDate} onChange={(e) => setForm({ ...form, nextActionDate: e.target.value })} />
        </FormRow>
        <FormRow>
          <Input label="Last contact" type="date" value={form.lastContact} onChange={(e) => setForm({ ...form, lastContact: e.target.value })} />
          <Input label="Relationship outcome" value={form.outcome} onChange={(e) => setForm({ ...form, outcome: e.target.value })} placeholder="e.g. Accepted / Invited, pending response" />
        </FormRow>
        <FormRow>
          <Input label="Owner" value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} />
          {hasEmail ? (
            <Input label="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          ) : (
            <Input label="Contact path / handle" value={form.contactPath} onChange={(e) => setForm({ ...form, contactPath: e.target.value })} />
          )}
        </FormRow>
        {hasEmail && (
          <Input
            label="Contact path / handle"
            value={form.contactPath}
            onChange={(e) => setForm({ ...form, contactPath: e.target.value })}
          />
        )}
        <Textarea label="Notes" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={save} loading={saving}>Save to workbook</Button>
        </div>
      </div>

      {/* Read-only research context */}
      <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', rowGap: 8, columnGap: 12, borderTop: '1px dashed var(--border-secondary)', paddingTop: 'var(--space-3)' }}>
        {readRows.map(([k, v]) => (
          <div key={k} style={{ display: 'contents' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)', paddingTop: 2 }}>{k}</div>
            <div style={{ minWidth: 0, overflowWrap: 'break-word' }}>{v}</div>
          </div>
        ))}
        {extra.map(([k, v]) => (
          <div key={k} style={{ display: 'contents' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)', paddingTop: 2 }}>{k}</div>
            <div style={{ minWidth: 0, overflowWrap: 'break-word' }}>{String(v)}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

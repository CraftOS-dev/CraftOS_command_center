// @ts-nocheck
import { confirm } from '../common/confirm'
/**
 * Growth > Research — standing research pipelines, one per topic.
 *
 * Each run is a staged deep-research pipeline (plan → sweep → read → analyze
 * → write): the planner picks the venue mix per topic domain, sources are
 * swept over a 28-day window so week-over-week velocity is computed, top
 * documents are actually read, and the report diffs against the previous
 * run. A cross-topic executive Research Summary sits at the top of the tab.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FiClock,
  FiEdit2,
  FiPlus,
  FiSearch,
  FiSend,
  FiTrash2,
  FiTrendingDown,
  FiTrendingUp,
  FiZap,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, Input, Select, Textarea } from '../ui'
import { FormRow, FormSection } from '../common/FormLayout'
import { Markdown } from '../common/Markdown'
import { PageHeader } from '../common/PageHeader'
import { SlidePanel } from '../common/SlidePanel'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import type { ResearchRun, ResearchTopic } from '../../types'
import { canEdit, canLLM } from '../../access'

const SOURCE_LABELS: Record<string, string> = {
  reddit: 'Reddit',
  news: 'News',
  wikipedia: 'Wikipedia',
  youtube: 'YouTube',
  x: 'X',
  hackernews: 'HN',
  github: 'GitHub',
  arxiv: 'arXiv',
  huggingface: 'HF',
}

const STAGE_LABELS: Record<string, string> = {
  planning: 'Planning queries…',
  sweeping: 'Sweeping sources…',
  reading: 'Reading top articles…',
  analyzing: 'Analyzing trends…',
  writing: 'Writing report…',
}

const CHANNEL_OPTIONS = [
  { value: 'blog', label: 'Blog' },
  { value: 'x', label: 'X / Twitter' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'newsletter', label: 'Newsletter' },
  { value: 'other', label: 'Other' },
]

function relTime(iso: string | null): string {
  if (!iso) return 'never'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return 'never'
  const mins = Math.floor((Date.now() - t) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

function RunStatusChip({ run }: { run: ResearchRun | null }) {
  if (!run) {
    return <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Not run yet</span>
  }
  if (run.status === 'running') {
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--color-primary)',
          whiteSpace: 'nowrap',
        }}
      >
        <span
          style={{
            width: 7,
            height: 7,
            background: 'var(--color-primary)',
            animation: 'pulse 1.2s ease-in-out infinite',
          }}
        />
        {STAGE_LABELS[run.stage] || 'Researching…'}
      </span>
    )
  }
  if (run.status === 'failed') {
    return (
      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-error)' }} title={run.error}>
        Failed
      </span>
    )
  }
  return (
    <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
      <FiClock size={11} />
      {relTime(run.finishedAt)}
    </span>
  )
}

/** Top movers from the run's velocity math: "Reddit ▲ +180% w/w". */
function MomentumChips({ run }: { run: ResearchRun }) {
  const chips: { label: string; growth: number }[] = []
  const momentum = run.metrics?.momentum || {}
  for (const [source, m] of Object.entries(momentum)) {
    if (m.growthPct != null && m.current > 0 && Math.abs(m.growthPct) >= 20) {
      chips.push({ label: SOURCE_LABELS[source] || source, growth: m.growthPct })
    }
  }
  for (const w of run.metrics?.wikipedia || []) {
    if (w.growthPct != null && Math.abs(w.growthPct) >= 20) {
      chips.push({ label: 'Wiki views', growth: w.growthPct })
    }
  }
  chips.sort((a, b) => Math.abs(b.growth) - Math.abs(a.growth))
  if (chips.length === 0) return null
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {chips.slice(0, 3).map((c) => {
        const up = c.growth >= 0
        return (
          <span
            key={c.label}
            title={`${c.label}: ${up ? '+' : ''}${c.growth}% week over week`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 10,
              fontWeight: 700,
              padding: '2px 6px',
              color: up ? 'var(--color-success, #22C55E)' : 'var(--color-error)',
              border: `1px solid ${up ? 'var(--color-success, #22C55E)' : 'var(--color-error)'}`,
            }}
          >
            {up ? <FiTrendingUp size={10} /> : <FiTrendingDown size={10} />}
            {c.label} {up ? '+' : ''}
            {c.growth}%
          </span>
        )
      })}
    </div>
  )
}

function CountsRow({ counts }: { counts: Record<string, number> }) {
  const parts = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${SOURCE_LABELS[k] || k} ${n}`)
  if (parts.length === 0) return null
  return <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{parts.join(' · ')}</div>
}

export function ResearchTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  // Research runs are LLM-powered — operator and above only
  const canRun = canLLM(user)

  const [topics, setTopics] = useState<ResearchTopic[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<ResearchTopic | null>(null)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<{ name: string; keywords: string; notes: string }>({
    name: '',
    keywords: '',
    notes: '',
  })
  const [detailId, setDetailId] = useState<number | null>(null)
  const [runs, setRuns] = useState<ResearchRun[]>([])
  const [runId, setRunId] = useState<number | null>(null)
  const [promoting, setPromoting] = useState(false)
  const [promoteForm, setPromoteForm] = useState<{ title: string; channel: string }>({
    title: '',
    channel: 'blog',
  })
  const pollRef = useRef<number | null>(null)

  const load = async () => {
    try {
      setTopics(await api.listResearchTopics())
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const anyRunning = topics.some((t) => t.latestRun?.status === 'running')

  // Poll while a run is in flight so cards flip to "done" on their own.
  useEffect(() => {
    if (!anyRunning) return
    pollRef.current = window.setInterval(async () => {
      await load()
      if (detailId != null) {
        try {
          setRuns(await api.listResearchRuns(detailId))
        } catch {
          /* transient */
        }
      }
    }, 4000)
    return () => {
      if (pollRef.current != null) window.clearInterval(pollRef.current)
    }
  }, [anyRunning, detailId])

  const detail = useMemo(() => topics.find((t) => t.id === detailId) || null, [topics, detailId])
  const currentRun = useMemo(() => {
    if (runId != null) {
      const r = runs.find((x) => x.id === runId)
      if (r) return r
    }
    return runs[0] || detail?.latestRun || null
  }, [runs, runId, detail])

  const openDetail = async (t: ResearchTopic) => {
    setDetailId(t.id)
    setRunId(null)
    setRuns([])
    try {
      setRuns(await api.listResearchRuns(t.id))
    } catch {
      /* panel still shows latestRun */
    }
  }

  const launch = async (t: ResearchTopic) => {
    try {
      await api.runResearch(t.id)
      toast.success(`Research on "${t.name}" started`)
      await load()
      if (detailId === t.id) setRuns(await api.listResearchRuns(t.id))
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const saveTopic = async () => {
    if (!form.name.trim()) {
      toast.error('Give the topic a name')
      return
    }
    try {
      if (editing) {
        await api.updateResearchTopic(editing.id, form)
        toast.success('Topic updated')
      } else {
        const t = await api.createResearchTopic(form)
        if (canRun) {
          await api.runResearch(t.id)
          toast.success('Topic created — first research run started')
        } else {
          toast.success('Topic created — an operator can launch its first run')
        }
      }
      setAdding(false)
      setEditing(null)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const removeTopic = async (t: ResearchTopic) => {
    if (!await confirm(`Delete the "${t.name}" research pipeline and all its reports?`)) return
    try {
      await api.deleteResearchTopic(t.id)
      if (detailId === t.id) setDetailId(null)
      toast.success('Topic deleted')
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const promote = async () => {
    if (!currentRun) return
    try {
      await api.promoteResearchRun(currentRun.id, promoteForm)
      setPromoting(false)
      toast.success('Added to the content pipeline as an idea')
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Research"
        subtitle="Standing research pipelines — one per topic, any topic. Each run plans its queries, sweeps the right venues for the domain, reads the top articles, and measures week-over-week momentum against the previous run."
        actions={
          canWrite ? (
            <div style={{ display: 'flex', gap: 8 }}>
              {canRun && topics.length > 1 && (
                <Button
                  variant="secondary"
                  icon={<FiZap size={14} />}
                  disabled={anyRunning}
                  onClick={async () => {
                    const idle = topics.filter((t) => t.latestRun?.status !== 'running')
                    try {
                      await Promise.all(idle.map((t) => api.runResearch(t.id)))
                      toast.success(`Research sweep — ${idle.length} pipeline(s) launched`)
                      await load()
                    } catch (e: any) {
                      toast.error(e?.message)
                      await load()
                    }
                  }}
                >
                  Run all
                </Button>
              )}
              <Button
                icon={<FiPlus size={14} />}
                onClick={() => {
                  setEditing(null)
                  setForm({ name: '', keywords: '', notes: '' })
                  setAdding(true)
                }}
              >
                Add topic
              </Button>
            </div>
          ) : undefined
        }
      />

      {loading ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading…</div>
        </Card>
      ) : topics.length === 0 ? (
        <Card padding="lg">
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <FiSearch size={22} />
            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>No research pipelines yet</div>
            <div style={{ fontSize: 'var(--font-size-sm)', maxWidth: 440 }}>
              Add a topic — a market, a competitor, a product category, anything. Each topic becomes
              its own pipeline that measures what's accelerating, not just what exists.
            </div>
          </div>
        </Card>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
            gap: 'var(--space-3)',
          }}
        >
          {topics.map((t) => {
            const run = t.latestRun
            const running = run?.status === 'running'
            return (
              <Card key={t.id} padding="md">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <button
                      onClick={() => openDetail(t)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        fontFamily: 'var(--font-sans)',
                        fontSize: 'var(--font-size-base)',
                        fontWeight: 700,
                        color: 'var(--text-primary)',
                        textAlign: 'left',
                        flex: 1,
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {t.name}
                    </button>
                    <RunStatusChip run={run} />
                  </div>

                  {run?.status === 'done' && <MomentumChips run={run} />}

                  {run?.status === 'done' && (run.summary || run.reportMd) && (
                    <div
                      style={{
                        fontSize: 'var(--font-size-sm)',
                        color: 'var(--text-secondary)',
                        lineHeight: 1.5,
                        cursor: 'pointer',
                      }}
                      onClick={() => openDetail(t)}
                    >
                      {run.summary || run.reportMd.slice(0, 180)}
                    </div>
                  )}
                  {run?.status === 'failed' && (
                    <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-error)' }}>
                      {run.error || 'Run failed'}
                    </div>
                  )}

                  <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
                    {run?.status === 'done' && <CountsRow counts={run.counts} />}
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                      <Button size="sm" variant="ghost" onClick={() => openDetail(t)}>
                        Open
                      </Button>
                      {canWrite && (
                        <span title={canRun ? undefined : 'Requires operator role — research runs use the LLM'}>
                          <Button
                            size="sm"
                            icon={<FiZap size={12} />}
                            disabled={running || !canRun}
                            onClick={() => launch(t)}
                          >
                            {running ? 'Running…' : run ? 'Run again' : 'Run'}
                          </Button>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {/* Add / edit topic */}
      <SlidePanel
        open={adding || !!editing}
        onClose={() => {
          setAdding(false)
          setEditing(null)
        }}
        title={editing ? 'Edit research topic' : 'New research topic'}
        subtitle={
          editing
            ? undefined
            : 'Creating a topic starts its first research run immediately.'
        }
        width={480}
        footer={
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button
              variant="ghost"
              onClick={() => {
                setAdding(false)
                setEditing(null)
              }}
            >
              Cancel
            </Button>
            <Button onClick={saveTopic}>{editing ? 'Save changes' : 'Create & run'}</Button>
          </div>
        }
      >
        <FormSection
          title="Topic"
          hint="Anything you want a standing pulse on — a market, a competitor, a product category. The planner picks the right venues for the domain automatically."
        >
          <Input
            label="Name"
            required
            placeholder="e.g. sugar-free energy drinks"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <Input
            label="Search keywords"
            hint="Optional — seeds the query planner. Defaults to the topic name."
            placeholder="e.g. energy drink launch sales"
            value={form.keywords}
            onChange={(e) => setForm((f) => ({ ...f, keywords: e.target.value }))}
          />
          <Textarea
            label="What to look for"
            hint="Given to the researcher as context — angles, metrics or competitors you care about."
            placeholder="e.g. new entrants, pricing moves, what flavors are trending"
            rows={3}
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          />
        </FormSection>
      </SlidePanel>

      {/* Topic detail — report viewer + run history */}
      <SlidePanel
        open={!!detail}
        onClose={() => setDetailId(null)}
        title={detail?.name || ''}
        subtitle={detail?.keywords ? `Searching: ${detail.keywords}` : undefined}
        width={760}
        footer={
          detail ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', width: '100%' }}>
              {canWrite && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<FiEdit2 size={12} />}
                    onClick={() => {
                      setForm({ name: detail.name, keywords: detail.keywords, notes: detail.notes })
                      setEditing(detail)
                    }}
                  >
                    Edit topic
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<FiTrash2 size={12} />}
                    onClick={() => removeTopic(detail)}
                  >
                    Delete
                  </Button>
                </>
              )}
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                {canWrite && currentRun?.status === 'done' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<FiSend size={12} />}
                    onClick={() => {
                      setPromoteForm({ title: `Content from research: ${detail.name}`, channel: 'blog' })
                      setPromoting(true)
                    }}
                  >
                    Send to pipeline
                  </Button>
                )}
                {canWrite && (
                  <span title={canRun ? undefined : 'Requires operator role — research runs use the LLM'}>
                    <Button
                      size="sm"
                      icon={<FiZap size={12} />}
                      disabled={detail.latestRun?.status === 'running' || !canRun}
                      onClick={() => launch(detail)}
                    >
                      {detail.latestRun?.status === 'running' ? 'Running…' : 'Run again'}
                    </Button>
                  </span>
                )}
              </div>
            </div>
          ) : undefined
        }
      >
        {detail && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            {runs.length > 1 && (
              <Select
                label="Run"
                options={runs.map((r) => ({
                  value: String(r.id),
                  label: `${new Date(r.createdAt).toLocaleString()} — ${r.status}`,
                }))}
                value={String(currentRun?.id ?? '')}
                onChange={(e) => setRunId(Number(e.target.value))}
              />
            )}

            {!currentRun && (
              <div style={{ color: 'var(--text-muted)' }}>
                No runs yet — launch one to get the first report.
              </div>
            )}
            {currentRun?.status === 'running' && (
              <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    background: 'var(--color-primary)',
                    animation: 'pulse 1.2s ease-in-out infinite',
                  }}
                />
                {STAGE_LABELS[currentRun.stage] || 'Researching…'} This pipeline plans, sweeps,
                reads and analyzes — usually a few minutes.
              </div>
            )}
            {currentRun?.status === 'failed' && (
              <div style={{ color: 'var(--color-error)' }}>{currentRun.error || 'Run failed'}</div>
            )}
            {currentRun?.status === 'done' && (
              <>
                {currentRun.summary && (
                  <div
                    style={{
                      padding: '10px 14px',
                      background: 'var(--bg-tertiary)',
                      borderLeft: '3px solid var(--color-primary)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        textTransform: 'uppercase',
                        letterSpacing: 0.6,
                        color: 'var(--text-muted)',
                        fontWeight: 700,
                        marginBottom: 4,
                      }}
                    >
                      Research summary
                    </div>
                    <div style={{ fontSize: 'var(--font-size-sm)', lineHeight: 1.6, color: 'var(--text-primary)' }}>
                      {currentRun.summary}
                    </div>
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <MomentumChips run={currentRun} />
                  <CountsRow counts={currentRun.counts} />
                  {currentRun.metrics?.newSinceLastRun != null && (
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {currentRun.metrics.newSinceLastRun} new since last run
                    </span>
                  )}
                </div>
                <Markdown source={currentRun.reportMd} />
              </>
            )}
          </div>
        )}
      </SlidePanel>

      {/* Promote a report into the content pipeline */}
      <SlidePanel
        open={promoting}
        onClose={() => setPromoting(false)}
        title="Send to content pipeline"
        subtitle="Creates an Idea card carrying the full report as its working draft."
        width={440}
        footer={
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button variant="ghost" onClick={() => setPromoting(false)}>
              Cancel
            </Button>
            <Button icon={<FiSend size={13} />} onClick={promote}>
              Create idea
            </Button>
          </div>
        }
      >
        <FormSection title="Idea">
          <Input
            label="Title"
            required
            value={promoteForm.title}
            onChange={(e) => setPromoteForm((f) => ({ ...f, title: e.target.value }))}
          />
          <FormRow>
            <Select
              label="Channel"
              options={CHANNEL_OPTIONS}
              value={promoteForm.channel}
              onChange={(e) => setPromoteForm((f) => ({ ...f, channel: e.target.value }))}
            />
          </FormRow>
        </FormSection>
      </SlidePanel>
    </div>
  )
}

// @ts-nocheck
import { confirm } from '../common/confirm'
import { useEffect, useRef, useState } from 'react'
import { FiBookOpen, FiCommand, FiHelpCircle, FiSend, FiTrash2, FiUser, FiZap } from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, EmptyState, Textarea } from '../ui'
import { DomainTabs } from '../common/DomainTabs'
import { FilterPills } from '../common/FilterPills'
import { Markdown } from '../common/Markdown'
import { MasterDetail } from '../common/MasterDetail'
import { PageHeader } from '../common/PageHeader'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import type { CompanyDoc, KnowledgeDigest, KnowledgeQA } from '../../types'
import { canEdit, canLLM } from '../../access'
import { RepoBrowserTab } from './RepoBrowser'
import { NotesTab } from './KnowledgeNotes'
import { SopsTab } from './KnowledgeSops'

export function Knowledge() {
  return (
    <DomainTabs
      title="Knowledge"
      tabs={[
        { key: 'command', label: 'Command center', render: () => <CommandCenterTab /> },
        { key: 'notes', label: 'Notes', render: () => <NotesTab /> },
        { key: 'sops', label: 'SOPs', render: () => <SopsTab /> },
        { key: 'repo', label: 'Repo', render: () => <RepoBrowserTab /> },
        { key: 'digests', label: 'Daily digests', render: () => <DigestsTab /> },
        { key: 'qa', label: 'Q&A', render: () => <QATab /> },
      ]}
    />
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Command center — the operating cadence docs from company_os/control-center
// ────────────────────────────────────────────────────────────────────────────

const CC_DOCS = [
  { key: 'stage-gates.md', label: 'Stage gates' },
  { key: 'current-priorities.md', label: 'Priorities' },
  { key: 'facts-and-metrics.md', label: 'Facts & metrics' },
  { key: 'open-questions.md', label: 'Open questions' },
  { key: 'decision-log.md', label: 'Decision log' },
  { key: 'weekly-review.md', label: 'Weekly review' },
  { key: 'metric-inventory.md', label: 'Metric inventory' },
  { key: 'agent-tasks.md', label: 'Agent tasks' },
]

function CommandCenterTab() {
  const [active, setActive] = useState(CC_DOCS[0].key)
  const [docs, setDocs] = useState<Record<string, CompanyDoc | 'error'>>({})

  useEffect(() => {
    if (docs[active]) return
    let alive = true
    api.companyDoc(`control-center/${active}`).then(
      (d) => alive && setDocs((m) => ({ ...m, [active]: d })),
      () => alive && setDocs((m) => ({ ...m, [active]: 'error' })),
    )
    return () => {
      alive = false
    }
  }, [active])

  const doc = docs[active]
  const fm = doc && doc !== 'error' ? doc.frontmatter || {} : {}
  const freshness = (() => {
    const last = fm.last_reviewed
    if (!last) return null
    const cadence = Number(fm.review_cadence_days) || 0
    const days = Math.floor((Date.now() - new Date(last).getTime()) / 86400000)
    const overdue = cadence > 0 && days > cadence
    return { last, days, cadence, overdue, owner: fm.owner || '' }
  })()

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Command center"
        subtitle="control-center/ — the current operating truth of CraftOS. Read-only mirror of the company OS repo."
      />
      <FilterPills options={CC_DOCS.map((d) => ({ value: d.key, label: d.label }))} value={active} onChange={setActive} />
      <Card padding="md">
        {freshness && (
          <div
            style={{
              display: 'flex',
              gap: 'var(--space-2)',
              alignItems: 'center',
              marginBottom: 'var(--space-3)',
              fontSize: 'var(--font-size-xs)',
              color: freshness.overdue ? 'var(--color-warning)' : 'var(--text-muted)',
            }}
          >
            <span
              aria-hidden
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: freshness.overdue ? 'var(--color-warning)' : 'var(--color-success)',
              }}
            />
            {freshness.overdue ? 'Review overdue' : 'Fresh'} — reviewed {freshness.last} ({freshness.days}d ago)
            {freshness.cadence ? ` · cadence ${freshness.cadence}d` : ''}
            {freshness.owner ? ` · owner ${freshness.owner}` : ''}
          </div>
        )}
        {!doc ? (
          <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
        ) : doc === 'error' ? (
          <EmptyState
            icon={<FiCommand size={32} />}
            title="Document unavailable"
            message="Could not read this file from data/company_os — sync the repo from Mission Control and retry."
          />
        ) : (
          <Markdown source={doc.md} />
        )}
      </Card>
    </div>
  )
}

function DigestsTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  // Digest generation runs the LLM — operator and above only
  const canGenerate = canLLM(user)
  const [rows, setRows] = useState<KnowledgeDigest[]>([])
  const [selected, setSelected] = useState<KnowledgeDigest | null>(null)
  const [generating, setGenerating] = useState(false)

  const load = async () => {
    try {
      const list = await api.listDigests()
      setRows(list)
      if (!selected && list[0]) setSelected(list[0])
    } catch {
      /* ignore */
    }
  }
  useEffect(() => {
    load()
  }, [])

  const generate = async () => {
    setGenerating(true)
    try {
      const d = await api.createDigest()
      setSelected(d)
      await load()
      toast.success('Digest generated')
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setGenerating(false)
    }
  }
  const remove = async (d: KnowledgeDigest) => {
    if (!await confirm(`Delete digest for ${d.forDate}?`)) return
    try {
      await api.deleteDigest(d.id)
      if (selected?.id === d.id) setSelected(null)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const streak = (() => {
    const dates = new Set(rows.map((r) => r.forDate))
    let n = 0
    const cursor = new Date()
    while (true) {
      const key = cursor.toISOString().slice(0, 10)
      if (dates.has(key)) {
        n += 1
        cursor.setDate(cursor.getDate() - 1)
      } else {
        break
      }
    }
    return n
  })()

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Daily digests"
        subtitle="LLM-composed summaries blending recent activity + decisions."
        actions={
          canGenerate ? (
            <Button size="sm" icon={<FiZap size={14} />} onClick={generate} loading={generating}>
              Generate today's digest
            </Button>
          ) : undefined
        }
      />
      <Card padding="md">
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
          <div style={{ fontSize: 24, fontWeight: 700, color: streak > 0 ? 'var(--color-primary)' : 'var(--text-muted)' }}>{streak}</div>
          <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-muted)' }}>
            {streak === 0 ? 'Generate a digest to start a streak' : 'day streak — keep it going'}
          </div>
        </div>
      </Card>
      {rows.length === 0 ? (
        <EmptyState
          icon={<FiBookOpen size={32} />}
          title="No digests yet"
          message="Generate the first one to see what the LLM pulls together."
          action={
            canGenerate ? (
              <Button size="sm" icon={<FiZap size={14} />} onClick={generate} loading={generating}>
                Generate digest
              </Button>
            ) : undefined
          }
        />
      ) : (
        <MasterDetail
          master={
            <Card padding="none" style={{ overflow: 'hidden' }}>
              {rows.map((d) => {
                const isSelected = selected?.id === d.id
                return (
                  <div
                    key={d.id}
                    onClick={() => setSelected(d)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderBottom: '1px solid var(--border-secondary)',
                      cursor: 'pointer',
                      background: isSelected ? 'var(--color-primary-subtle)' : 'transparent',
                      borderLeft: `3px solid ${isSelected ? 'var(--color-primary)' : 'transparent'}`,
                      fontSize: 'var(--font-size-sm)',
                    }}
                  >
                    <span style={{ color: isSelected ? 'var(--color-primary)' : 'var(--text-primary)' }}>{d.forDate}</span>
                    {canWrite && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<FiTrash2 size={13} />}
                        onClick={(e) => {
                          e.stopPropagation()
                          remove(d)
                        }}
                      />
                    )}
                  </div>
                )
              })}
            </Card>
          }
          detail={
            selected ? (
              <Card padding="md">
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 'var(--space-3)' }}>
                  <h2 style={{ margin: 0, fontSize: 'var(--font-size-lg)', fontWeight: 700 }}>Digest — {selected.forDate}</h2>
                  <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{selected.sources.length} source(s)</span>
                </div>
                <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'var(--font-sans)', fontSize: 'var(--font-size-sm)', color: 'var(--text-primary)', margin: 0 }}>
                  {selected.contentMd}
                </pre>
              </Card>
            ) : (
              <Card padding="lg">
                <div style={{ color: 'var(--text-muted)' }}>Select a digest on the left.</div>
              </Card>
            )
          }
        />
      )}
    </div>
  )
}

function QATab() {
  const { user } = useAuth()
  // Q&A answers are LLM-composed — operator and above only
  const canAsk = canLLM(user)
  const [rows, setRows] = useState<KnowledgeQA[]>([])
  const [loadingState, setLoadingState] = useState(true)
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const scroller = useRef<HTMLDivElement | null>(null)

  const load = async () => {
    setLoadingState(true)
    try {
      setRows(await api.listQa())
    } finally {
      setLoadingState(false)
    }
  }
  useEffect(() => {
    load()
  }, [])
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [rows.length])

  const ask = async () => {
    const q = question.trim()
    if (!q) return
    setAsking(true)
    try {
      await api.askQa(q)
      setQuestion('')
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    } finally {
      setAsking(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader title="Q&A" subtitle="Ask anything about your recent activity. Answers cite the source rows." />
      <Card padding="none" style={{ display: 'flex', flexDirection: 'column', minHeight: 380 }}>
        <div ref={scroller} style={{ flex: 1, overflowY: 'auto', padding: 'var(--space-4)' }}>
          {loadingState && rows.length === 0 ? (
            <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
          ) : rows.length === 0 ? (
            <EmptyState icon={<FiHelpCircle size={32} />} title="Ask a question" message={`Try "what did we decide last week?" or "summarise this month's wins"`} />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              {rows.slice().reverse().map((qa) => <QAEntry key={qa.id} qa={qa} />)}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)', padding: 'var(--space-3)', borderTop: '1px solid var(--border-primary)', background: 'var(--bg-secondary)' }}>
          <Textarea value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={canAsk ? 'Ask anything…' : 'Requires operator role — answers are LLM-composed'} rows={2} style={{ flex: 1 }} disabled={!canAsk} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) ask() }} />
          <span title={canAsk ? undefined : 'Requires operator role — answers are LLM-composed'}>
            <Button onClick={ask} loading={asking} disabled={!canAsk} icon={<FiSend size={14} />}>Ask</Button>
          </span>
        </div>
      </Card>
    </div>
  )
}

function QAEntry({ qa }: { qa: KnowledgeQA }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
      <div
        style={{
          alignSelf: 'flex-end',
          maxWidth: '80%',
          background: 'var(--color-primary-light)',
          color: 'var(--text-primary)',
          padding: '8px 12px',
          borderRadius: 0,
          fontSize: 'var(--font-size-sm)',
          display: 'flex',
          gap: 6,
          alignItems: 'flex-start',
        }}
      >
        <FiUser size={14} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>{qa.question}</span>
      </div>
      <div
        style={{
          alignSelf: 'flex-start',
          maxWidth: '90%',
          background: 'var(--bg-tertiary)',
          color: 'var(--text-primary)',
          padding: '10px 14px',
          borderRadius: 0,
        }}
      >
        <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'var(--font-sans)', fontSize: 'var(--font-size-sm)', margin: 0 }}>{qa.answerMd}</pre>
        {qa.citations.length > 0 && (
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 6, borderTop: '1px dashed var(--border-secondary)', paddingTop: 4 }}>
            cited: {qa.citations.map((c) => `${c.kind}#${c.id}`).join(', ')}
          </div>
        )}
      </div>
      <div style={{ alignSelf: 'flex-end', fontSize: 11, color: 'var(--text-muted)' }}>
        {qa.askedBy} · {new Date(qa.askedAt).toLocaleString()}
      </div>
    </div>
  )
}

// @ts-nocheck
import { confirm } from '../common/confirm'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FiArrowDownLeft,
  FiArrowUpRight,
  FiDollarSign,
  FiEdit2,
  FiFileText,
  FiPlus,
  FiTrash2,
  FiTrendingUp,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, EmptyState, Input, Select, Textarea } from '../ui'
import { DomainTabs } from '../common/DomainTabs'
import { PageHeader } from '../common/PageHeader'
import { SlidePanel } from '../common/SlidePanel'
import { StatusBadge } from '../common/StatusBadge'
import { Tile } from '../common/Tile'
import {
  AreaChart,
  ChartSwatch,
  Donut,
  Sparkline,
  StackedBarChart,
} from '../../charts'
import { VerticalTimeline } from '../viz/VerticalTimeline'
import { FilterPills } from '../common/FilterPills'
import { FormRow } from '../common/FormLayout'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import { canEdit } from '../../access'
import type {
  CapTableEntry,
  CashFlowEntry,
  CashFlowKind,
  CashFlowSummary,
  FinancialPlanRow,
  InvestorUpdate,
  PayrollEntry,
  ReimbursementEntry,
  Revenue,
} from '../../types'

const $ = (n: number) => `$${Math.round(n).toLocaleString()}`
const $k = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`)
const yen = (n: number) => `¥${Math.round(n).toLocaleString()}`

export function Money() {
  return (
    <DomainTabs
      title="Money"
      tabs={[
        { key: 'overview', label: 'Overview', render: () => <OverviewTab /> },
        { key: 'cashflow', label: 'Cash flow', render: () => <CashFlowTab /> },
        { key: 'revenue', label: 'Revenue (Stripe)', render: () => <RevenueTab /> },
        { key: 'captable', label: 'Cap table', render: () => <CapTableTab /> },
        { key: 'payroll', label: 'Payroll', render: () => <PayrollTab /> },
        { key: 'reimburse', label: 'Reimbursements', render: () => <ReimbursementsTab /> },
        { key: 'planning', label: 'Financial planning', render: () => <PlanningTab /> },
        { key: 'investor', label: 'Investor updates', render: () => <InvestorTab /> },
      ]}
    />
  )
}

// Shared bits for the company-OS mirror tabs (cap table / payroll / reimburse / plan)
const MIRROR_HINT = 'Read-only mirror of the company OS workbook — edit the Excel file and changes appear here within ~2 minutes (the workbook watcher), or press “Re-import workbooks” on the Relationships page.'

function MirrorNote({ file }: { file?: string }) {
  return (
    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
      {MIRROR_HINT}
      {file ? (
        <>
          {' '}Source: <code style={{ fontFamily: 'var(--font-mono)' }}>{file}</code>
        </>
      ) : null}
    </div>
  )
}

function SectionLabel({ children }: { children: any }) {
  return (
    <div style={{ padding: '10px var(--space-4)', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
      {children}
    </div>
  )
}

function MTh({ children, right }: { children?: any; right?: boolean }) {
  return <th style={{ textAlign: right ? 'right' : 'left', padding: '8px var(--space-3)', whiteSpace: 'nowrap' }}>{children}</th>
}

function MTd({ children, right, mono, strong, muted, style }: { children?: any; right?: boolean; mono?: boolean; strong?: boolean; muted?: boolean; style?: any }) {
  return (
    <td
      style={{
        padding: '8px var(--space-3)',
        textAlign: right ? 'right' : 'left',
        color: muted ? 'var(--text-muted)' : 'var(--text-primary)',
        fontFamily: mono ? 'var(--font-mono)' : undefined,
        fontSize: mono ? 'var(--font-size-xs)' : undefined,
        fontWeight: strong ? 600 : undefined,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {children}
    </td>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Cap table — money/corporate/cap-table.xlsx
// ────────────────────────────────────────────────────────────────────────────

const HOLDER_COLORS = ['#F97316', '#3B82F6', '#22C55E', '#A855F7', '#14B8A6', '#EAB308', '#EF4444', '#737373']

function CapTableTab() {
  const [rows, setRows] = useState<CapTableEntry[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    api.listCapTable()
      .then((r) => alive && setRows(r))
      .catch(() => {})
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [])

  const holders = rows.filter((r) => r.kind === 'holder')
  const inputs = rows.filter((r) => r.kind === 'financing_input')
  const outputs = rows.filter((r) => r.kind === 'financing_output')
  const totalFd = holders.reduce((a, h) => a + h.totalFd, 0)

  if (loading && rows.length === 0) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
      </Card>
    )
  }
  if (holders.length === 0) {
    return (
      <EmptyState
        icon={<FiFileText size={32} />}
        title="Cap table not imported yet"
        message="Press “Re-import workbooks” on the Relationships page to mirror money/corporate/cap-table.xlsx here."
      />
    )
  }

  const fmtFinVal = (r: CapTableEntry) => {
    if (r.valueText) return r.valueText
    const v = r.valueNum
    if (/price|valuation|money|raised/i.test(r.label)) return `$${v.toLocaleString()}`
    return v.toLocaleString()
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader title="Cap table" subtitle="Fully-diluted ownership · CraftOS K.K." />
      <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 2fr) minmax(260px, 1fr)' }}>
        <Card padding="none">
          <SectionLabel>Holders</SectionLabel>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
              <thead>
                <tr style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)' }}>
                  <MTh>Holder</MTh><MTh>Category</MTh><MTh right>Common</MTh><MTh right>Total FD</MTh><MTh right>% FD</MTh>
                </tr>
              </thead>
              <tbody>
                {holders.map((h, i) => (
                  <tr key={h.id} style={{ borderTop: '1px solid var(--border-secondary)' }}>
                    <MTd strong>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ width: 9, height: 9, background: HOLDER_COLORS[i % HOLDER_COLORS.length], display: 'inline-block', flexShrink: 0 }} />
                        {h.holder}
                      </span>
                    </MTd>
                    <MTd muted>{h.category}</MTd>
                    <MTd right muted>{h.common.toLocaleString()}</MTd>
                    <MTd right>{h.totalFd.toLocaleString()}</MTd>
                    <MTd right strong>{(h.pctFd * 100).toFixed(1)}%</MTd>
                  </tr>
                ))}
                <tr style={{ borderTop: '1px solid var(--border-primary)' }}>
                  <MTd strong>TOTAL</MTd>
                  <MTd />
                  <MTd right strong>{holders.reduce((a, h) => a + h.common, 0).toLocaleString()}</MTd>
                  <MTd right strong>{totalFd.toLocaleString()}</MTd>
                  <MTd right strong>100%</MTd>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
        <Card padding="md">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-3)' }}>
            <Donut
              size={180}
              thickness={22}
              segments={holders.filter((h) => h.totalFd > 0).map((h, i) => ({
                label: h.holder,
                value: h.totalFd,
                color: HOLDER_COLORS[i % HOLDER_COLORS.length],
              }))}
              center={
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 20, fontWeight: 700 }}>{totalFd.toLocaleString()}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>FD shares</div>
                </div>
              }
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
              {holders.filter((h) => h.totalFd > 0).map((h, i) => (
                <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--font-size-xs)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
                    <span style={{ width: 8, height: 8, background: HOLDER_COLORS[i % HOLDER_COLORS.length], display: 'inline-block' }} />
                    {h.holder}
                  </span>
                  <span style={{ fontWeight: 600 }}>{(h.pctFd * 100).toFixed(1)}%</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {(inputs.length > 0 || outputs.length > 0) && (
        <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
          {[{ title: 'Financing model — inputs', list: inputs }, { title: 'Financing model — outputs', list: outputs }].map((sec) =>
            sec.list.length ? (
              <Card key={sec.title} padding="none">
                <SectionLabel>{sec.title}</SectionLabel>
                {sec.list.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 'var(--space-3)',
                      padding: '8px var(--space-4)',
                      borderTop: '1px solid var(--border-secondary)',
                      fontSize: 'var(--font-size-sm)',
                    }}
                  >
                    <span style={{ color: 'var(--text-muted)' }}>{r.label}</span>
                    <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{fmtFinVal(r)}</span>
                  </div>
                ))}
              </Card>
            ) : null,
          )}
        </div>
      )}
      <MirrorNote file="money/corporate/cap-table.xlsx" />
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Payroll — money/payroll/** payslips
// ────────────────────────────────────────────────────────────────────────────

function PayrollTab() {
  const [rows, setRows] = useState<PayrollEntry[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    api.listPayroll()
      .then((r) => alive && setRows(r))
      .catch(() => {})
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [])

  if (loading && rows.length === 0) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
      </Card>
    )
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<FiFileText size={32} />}
        title="No payroll entries"
        message="Press “Re-import workbooks” on the Relationships page to mirror money/payroll/ here."
      />
    )
  }

  // Group by period, newest first (blank periods last).
  const periods = Array.from(new Set(rows.map((r) => r.period || '—'))).sort().reverse()
  const parsed = rows.filter((r) => r.totalEarnings > 0 || r.netPay > 0)
  const totalNet = parsed.reduce((a, r) => a + r.netPay, 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Payroll"
        subtitle={`${parsed.length} parsed payslip(s) · ${yen(totalNet)} net paid across ${periods.length} period(s)`}
      />
      <Card padding="none">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
            <thead>
              <tr style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)' }}>
                <MTh>Period</MTh><MTh>Employee</MTh><MTh right>Base</MTh><MTh right>Gross</MTh><MTh right>Deductions</MTh><MTh right>Net pay</MTh><MTh>File</MTh>
              </tr>
            </thead>
            <tbody>
              {periods.flatMap((p) =>
                rows
                  .filter((r) => (r.period || '—') === p)
                  .map((r) => (
                    <tr key={r.id} style={{ borderTop: '1px solid var(--border-secondary)' }}>
                      <MTd mono>{r.period || '—'}</MTd>
                      <MTd strong>{r.employee || '—'}</MTd>
                      <MTd right muted>{r.baseSalary ? yen(r.baseSalary) : '—'}</MTd>
                      <MTd right muted>{r.totalEarnings ? yen(r.totalEarnings) : '—'}</MTd>
                      <MTd right muted>{r.totalEarnings ? yen(r.totalDeductions) : '—'}</MTd>
                      <MTd right strong>{r.netPay ? yen(r.netPay) : '—'}</MTd>
                      <MTd>
                        <a
                          href={api.companyAssetUrl(r.file)}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: 'var(--color-primary)', fontSize: 'var(--font-size-xs)' }}
                        >
                          {r.file.split('/').pop()}
                        </a>
                        {r.notes ? <span style={{ color: 'var(--text-muted)', fontSize: 10 }}> · {r.notes}</span> : null}
                      </MTd>
                    </tr>
                  )),
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <MirrorNote file="money/payroll/" />
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Reimbursements — submit claims with receipts, admin approves, approved
// claims land in Cash flow. Repo files (money/reimbursements/**) stay a
// read-only mirror alongside.
// ────────────────────────────────────────────────────────────────────────────

const CLAIM_STATUS_COLOR: Record<string, string> = {
  pending: '#F59E0B',
  approved: '#22C55E',
  rejected: '#EF4444',
  paid: '#3B82F6',
  submitted: '#737373',
}

function ClaimStatus({ status }: { status: string }) {
  const tint = CLAIM_STATUS_COLOR[status] || '#737373'
  return (
    <span style={{ background: tint, color: 'white', padding: '1px 8px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, whiteSpace: 'nowrap' }}>
      {status}
    </span>
  )
}

const money = (r: { total: number; currency: string }) => (r.currency === 'USD' ? $(r.total) : yen(r.total))

const claimId = (r: ReimbursementEntry) => (r.origin === 'app' ? r.claimKey : (r.file || r.claimKey).split('/').pop())

/** Awaiting a decision: app claims at `pending`, repo claims still at `submitted`.
 *  Zero-amount rows (receipts without a claim form) are never decidable. */
const decidable = (r: ReimbursementEntry) =>
  r.total > 0 && (r.origin === 'app' ? r.status === 'pending' : r.status === 'submitted' || !r.status)

const receiptHref = (rc: { url?: string; file?: string }) => (rc.file ? api.companyAssetUrl(rc.file) : rc.url || '#')

function ReimbursementsTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const admin = (user?.role ?? '') === 'admin'
  const [rows, setRows] = useState<ReimbursementEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<ReimbursementEntry | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const load = async () => {
    try {
      setRows(await api.listReimbursements())
    } catch {
      /* admin-only list; ignore */
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const decide = async (r: ReimbursementEntry, decision: 'approved' | 'rejected', note = '') => {
    try {
      await api.decideReimbursement(r.id, decision, note)
      toast.success(decision === 'approved' ? `${r.claimKey} approved — recorded in cash flow` : `${r.claimKey} rejected`)
      setSelected(null)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const remove = async (r: ReimbursementEntry) => {
    if (!await confirm(`Delete claim ${r.claimKey}?${r.cashFlowId ? ' Its cash-flow entry will be removed too.' : ''}`)) return
    try {
      await api.deleteReimbursement(r.id)
      setSelected(null)
      await load()
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  if (loading && rows.length === 0) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
      </Card>
    )
  }

  const claims = [...rows].sort((a, b) => ((a.submitted || '') < (b.submitted || '') ? 1 : -1))
  const pending = claims.filter(decidable)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Reimbursements"
        subtitle="Submit a claim with its receipts; an admin approves or rejects it, and every approved claim is recorded as an expense in Cash flow (so burn and runway include it). Repo claim files and their folder receipts appear here as one list."
        actions={
          canWrite ? (
            <Button size="sm" icon={<FiPlus size={14} />} onClick={() => setSubmitting(true)}>
              Submit claim
            </Button>
          ) : undefined
        }
      />

      {/* Undecided claims — the admin work queue (app + repo) */}
      {pending.length > 0 && (
        <Card padding="none">
          <SectionLabel>Awaiting decision ({pending.length})</SectionLabel>
          {pending.map((r) => (
            <div
              key={r.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-3)',
                padding: '10px var(--space-4)',
                borderTop: '1px solid var(--border-secondary)',
                fontSize: 'var(--font-size-sm)',
              }}
            >
              <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => setSelected(r)}>
                <div style={{ fontWeight: 600 }}>{r.purpose}</div>
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                  {claimId(r)} · {r.employee || '—'} · {r.submitted || r.period || '—'} · {(r.receipts || []).length} receipt(s)
                </div>
              </div>
              <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{money(r)}</span>
              {admin && (
                <>
                  <Button size="sm" icon={<FiArrowDownLeft size={12} />} onClick={() => decide(r, 'approved')}>
                    Approve
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => decide(r, 'rejected')}>
                    Reject
                  </Button>
                </>
              )}
            </div>
          ))}
        </Card>
      )}

      {/* All claims — app submissions and repo claim files together */}
      <Card padding="none">
        <SectionLabel>Claims</SectionLabel>
        {claims.length === 0 ? (
          <div style={{ padding: 'var(--space-4)', color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>
            No claims yet — press “Submit claim”.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
              <thead>
                <tr style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)' }}>
                  <MTh>ID</MTh><MTh>Submitted</MTh><MTh>Employee</MTh><MTh>Purpose</MTh><MTh right>Total</MTh><MTh>Receipts</MTh><MTh>Status</MTh><MTh>Cash flow</MTh><MTh>Source</MTh>
                </tr>
              </thead>
              <tbody>
                {claims.map((r) => (
                  <tr key={r.id} onClick={() => setSelected(r)} style={{ borderTop: '1px solid var(--border-secondary)', cursor: 'pointer' }}>
                    <MTd mono>{claimId(r)}</MTd>
                    <MTd mono>{r.submitted || r.period || '—'}</MTd>
                    <MTd strong>{r.employee || '—'}</MTd>
                    <MTd muted style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.purpose || '—'}</MTd>
                    <MTd right strong>{r.total > 0 ? money(r) : '—'}</MTd>
                    <MTd muted>{(r.receipts || []).length || '—'}</MTd>
                    <MTd><ClaimStatus status={r.status} /></MTd>
                    <MTd muted>{r.cashFlowId ? '✓ recorded' : '—'}</MTd>
                    <MTd>
                      {r.origin === 'app' ? (
                        <span style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>app</span>
                      ) : (
                        <a href={api.companyAssetUrl(r.file)} target="_blank" rel="noreferrer" style={{ color: 'var(--color-primary)', fontSize: 'var(--font-size-xs)' }} onClick={(e) => e.stopPropagation()}>
                          {r.file.split('/').pop()}
                        </a>
                      )}
                    </MTd>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
        Repo claim forms under <code style={{ fontFamily: 'var(--font-mono)' }}>money/reimbursements/</code> keep their receipts (same folder) attached to the claim row.
        Approving any claim creates the matching expense entry on the Cash flow tab.
      </div>

      <ClaimDetailPanel
        claim={selected}
        admin={admin}
        onClose={() => setSelected(null)}
        onDecide={decide}
        onDelete={remove}
      />

      <SubmitClaimPanel
        open={submitting}
        user={user}
        onClose={() => setSubmitting(false)}
        onSaved={async () => {
          setSubmitting(false)
          await load()
        }}
      />
    </div>
  )
}

function ClaimDetailPanel({ claim, admin, onClose, onDecide, onDelete }) {
  const [note, setNote] = useState('')
  useEffect(() => {
    setNote('')
  }, [claim?.id])
  if (!claim) return <SlidePanel open={false} onClose={onClose} title="" />
  const isApp = claim.origin === 'app'
  const canDecide = admin && decidable(claim)
  return (
    <SlidePanel
      open={!!claim}
      onClose={onClose}
      title={claim.purpose || 'Expense claim'}
      subtitle={`${claimId(claim)} · ${claim.employee || '—'} · ${claim.period || claim.submitted || '—'} · ${claim.total > 0 ? money(claim) : 'no amount'}`}
      footer={
        canDecide || (isApp && admin) ? (
          <>
            {isApp && admin && (
              <Button variant="ghost" icon={<FiTrash2 size={13} />} onClick={() => onDelete(claim)}>
                Delete
              </Button>
            )}
            {canDecide && (
              <>
                <Button variant="secondary" onClick={() => onDecide(claim, 'rejected', note)}>
                  Reject
                </Button>
                <Button onClick={() => onDecide(claim, 'approved', note)}>Approve + record</Button>
              </>
            )}
          </>
        ) : null
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ClaimStatus status={claim.status} />
          {claim.cashFlowId && <span style={{ fontSize: 'var(--font-size-xs)', color: '#22C55E' }}>recorded in cash flow</span>}
          {claim.decidedAt && (
            <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
              decided by {claim.approvedBy} · {claim.decidedAt.slice(0, 16)}
            </span>
          )}
        </div>
        {claim.decisionNote && (
          <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-secondary)', borderLeft: '3px solid var(--border-primary)', paddingLeft: 10 }}>
            {claim.decisionNote}
          </div>
        )}
        {claim.notes && <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-secondary)' }}>{claim.notes}</div>}

        {(claim.receipts || []).length > 0 && (
          <div>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700, marginBottom: 8 }}>
              Receipts
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
              {claim.receipts.map((rc, i) =>
                rc.kind === 'image' ? (
                  <a key={i} href={receiptHref(rc)} target="_blank" rel="noreferrer" title={rc.name}>
                    <img src={receiptHref(rc)} alt={rc.name} style={{ width: 120, height: 120, objectFit: 'cover', border: '1px solid var(--border-primary)' }} />
                  </a>
                ) : (
                  <a
                    key={i}
                    href={receiptHref(rc)}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 10px', border: '1px solid var(--border-primary)', color: 'var(--color-primary)', fontSize: 'var(--font-size-sm)' }}
                  >
                    <FiFileText size={14} /> {rc.name}
                  </a>
                ),
              )}
            </div>
          </div>
        )}

        {canDecide && (
          <Textarea label="Decision note (optional)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Shown on the claim after deciding" />
        )}

        {!isApp &&
          ((claim.items || []).length > 0 ? (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
              <thead>
                <tr style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)' }}>
                  <MTh>Date</MTh><MTh>Item</MTh><MTh>Route</MTh><MTh right>Amount</MTh>
                </tr>
              </thead>
              <tbody>
                {claim.items.map((it, i) => (
                  <tr key={i} style={{ borderTop: '1px solid var(--border-secondary)' }}>
                    <MTd mono>{it.date}</MTd>
                    <MTd>{it.description || it.category}</MTd>
                    <MTd muted>{it.from || it.to ? `${it.from} → ${it.to}` : '—'}</MTd>
                    <MTd right strong>{yen(it.amount)}</MTd>
                  </tr>
                ))}
                <tr style={{ borderTop: '1px solid var(--border-primary)' }}>
                  <MTd strong>Total</MTd><MTd /><MTd />
                  <MTd right strong>{yen(claim.total)}</MTd>
                </tr>
              </tbody>
            </table>
          ) : (
            <div style={{ color: 'var(--text-muted)' }}>No line items parsed.</div>
          ))}
        {!isApp && claim.file && (
          <a href={api.companyAssetUrl(claim.file)} target="_blank" rel="noreferrer" style={{ color: 'var(--color-primary)', fontSize: 'var(--font-size-sm)' }}>
            Open source file
          </a>
        )}
      </div>
    </SlidePanel>
  )
}

function SubmitClaimPanel({ open, user, onClose, onSaved }) {
  const [purpose, setPurpose] = useState('')
  const [total, setTotal] = useState('')
  const [currency, setCurrency] = useState('JPY')
  const [submitted, setSubmitted] = useState('')
  const [period, setPeriod] = useState('')
  const [department, setDepartment] = useState('')
  const [notes, setNotes] = useState('')
  const [receipts, setReceipts] = useState<{ url: string; name: string; kind: string }[]>([])
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setPurpose('')
    setTotal('')
    setCurrency('JPY')
    setSubmitted(new Date().toISOString().slice(0, 10))
    setPeriod('')
    setDepartment('')
    setNotes('')
    setReceipts([])
  }, [open])

  const addFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setUploading(true)
    try {
      for (const f of Array.from(files).slice(0, 5 - receipts.length)) {
        const up = await api.uploadFile(f)
        setReceipts((rs) => [...rs, up])
      }
    } catch (e: any) {
      toast.error(e?.message || 'Upload failed')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const submit = async () => {
    const amount = Number(total)
    if (!purpose.trim()) return toast.error('Purpose is required')
    if (!isFinite(amount) || amount <= 0) return toast.error('Enter a positive amount')
    if (receipts.length === 0 && !await confirm('Submit without a receipt?')) return
    setSaving(true)
    try {
      const created = await api.createReimbursement({
        purpose: purpose.trim(),
        total: amount,
        currency,
        submitted,
        period,
        department,
        notes,
        receipts,
      })
      toast.success(`Submitted ${created.claimKey} — pending approval`)
      onSaved()
    } catch (e: any) {
      toast.error(e?.message || 'Submit failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      title="Submit a reimbursement claim"
      subtitle={`Submitted as ${user?.username || 'you'} — an admin approves it, then it lands in Cash flow.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            Submit claim
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <Input label="Purpose" required value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="e.g. Client dinner — Tokyo meetup" autoFocus />
        <FormRow>
          <Input label="Amount" required type="number" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="12000" />
          <Select
            label="Currency"
            value={currency}
            options={[
              { value: 'JPY', label: '¥ JPY' },
              { value: 'USD', label: '$ USD' },
            ]}
            onChange={(e) => setCurrency(e.target.value)}
          />
        </FormRow>
        <FormRow>
          <Input label="Expense date" type="date" value={submitted} onChange={(e) => setSubmitted(e.target.value)} />
          <Input label="Department" value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="optional" />
        </FormRow>
        <Textarea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the approver should know — optional" />

        <div>
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700, marginBottom: 6 }}>
            Receipts ({receipts.length}/5)
          </div>
          <input ref={fileRef} type="file" multiple accept="image/*,.pdf" style={{ display: 'none' }} onChange={(e) => addFiles(e.target.files)} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', alignItems: 'center' }}>
            {receipts.map((rc, i) => (
              <span
                key={i}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 8px', border: '1px solid var(--border-primary)', fontSize: 'var(--font-size-xs)' }}
              >
                {rc.kind === 'image' ? <img src={rc.url} alt={rc.name} style={{ width: 26, height: 26, objectFit: 'cover' }} /> : <FiFileText size={13} />}
                <span style={{ maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rc.name}</span>
                <span style={{ cursor: 'pointer', color: 'var(--text-muted)' }} onClick={() => setReceipts((rs) => rs.filter((_, j) => j !== i))}>
                  ×
                </span>
              </span>
            ))}
            {receipts.length < 5 && (
              <Button size="sm" variant="secondary" loading={uploading} onClick={() => fileRef.current?.click()}>
                Add receipt
              </Button>
            )}
          </div>
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 6 }}>
            Images or PDFs, up to 10 MB each.
          </div>
        </div>
      </div>
    </SlidePanel>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Financial planning — forecast model + assumptions
// ────────────────────────────────────────────────────────────────────────────

function PlanningTab() {
  const [rows, setRows] = useState<FinancialPlanRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    api.listFinancialPlan()
      .then((r) => alive && setRows(r))
      .catch(() => {})
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [])

  const months = rows.filter((r) => r.kind === 'month').sort((a, b) => (a.month < b.month ? -1 : 1))
  const assumptions = rows.filter((r) => r.kind === 'assumption')

  if (loading && rows.length === 0) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
      </Card>
    )
  }
  if (months.length === 0) {
    return (
      <EmptyState
        icon={<FiTrendingUp size={32} />}
        title="No forecast imported"
        message="Press “Re-import workbooks” on the Relationships page to mirror the financial-planning model here."
      />
    )
  }

  const endCash = months.map((m) => m.openingCash + m.netCashFlow)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Financial planning"
        subtitle="Target-case forecast (planning model, JPY) — not audited financials."
      />
      <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
        <Card padding="md">
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700, marginBottom: 8 }}>
            Projected cash (end of month, JPY)
          </div>
          <AreaChart
            values={endCash}
            labels={months.map((m) => m.month.slice(2))}
            height={150}
            yFormat={(v) => `¥${(v / 1000000).toFixed(1)}M`}
            zeroBaseline
          />
        </Card>
        <Card padding="md">
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700, marginBottom: 8 }}>
            MRR ramp (USD)
          </div>
          <AreaChart
            values={months.map((m) => m.mrrUsd)}
            labels={months.map((m) => m.month.slice(2))}
            height={150}
            stroke="var(--color-success)"
            fill="var(--color-success)"
            yFormat={(v) => `$${(v / 1000).toFixed(0)}k`}
            zeroBaseline
          />
        </Card>
      </div>

      <Card padding="none">
        <SectionLabel>Monthly forecast</SectionLabel>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
            <thead>
              <tr style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)' }}>
                <MTh>Month</MTh><MTh right>MRR (USD)</MTh><MTh right>Revenue</MTh><MTh right>OpEx</MTh><MTh right>Op P/L</MTh><MTh right>VC in</MTh><MTh right>Net CF</MTh><MTh right>End cash</MTh>
              </tr>
            </thead>
            <tbody>
              {months.map((m, i) => (
                <tr key={m.id} style={{ borderTop: '1px solid var(--border-secondary)' }}>
                  <MTd mono>{m.month}</MTd>
                  <MTd right muted>${m.mrrUsd.toLocaleString()}</MTd>
                  <MTd right muted>{yen(m.revenueJpy)}</MTd>
                  <MTd right muted>{yen(m.totalOpex)}</MTd>
                  <MTd right style={{ color: m.opProfit < 0 ? 'var(--color-danger)' : 'var(--color-success)' }}>{yen(m.opProfit)}</MTd>
                  <MTd right muted>{m.vcFunding ? yen(m.vcFunding) : '—'}</MTd>
                  <MTd right muted>{yen(m.netCashFlow)}</MTd>
                  <MTd right strong>{yen(endCash[i])}</MTd>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {assumptions.length > 0 && (
        <Card padding="none">
          <SectionLabel>Assumptions</SectionLabel>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
              <thead>
                <tr style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)' }}>
                  <MTh>Assumption</MTh><MTh>Value</MTh><MTh>Unit</MTh><MTh>Source</MTh><MTh>Status</MTh>
                </tr>
              </thead>
              <tbody>
                {assumptions.map((a) => (
                  <tr key={a.id} style={{ borderTop: '1px solid var(--border-secondary)' }}>
                    <MTd>{a.name}</MTd>
                    <MTd strong style={{ whiteSpace: 'normal' }}>{a.value}</MTd>
                    <MTd muted>{a.unit}</MTd>
                    <MTd muted style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.source}</MTd>
                    <MTd muted>{a.status}</MTd>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <MirrorNote file="money/financial-planning/models/" />
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Overview — single dashboard with runway projection
// ────────────────────────────────────────────────────────────────────────────

function OverviewTab() {
  const [summary, setSummary] = useState<CashFlowSummary | null>(null)
  const [revenue, setRevenue] = useState<Revenue[]>([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const [s, r] = await Promise.all([
        api.cashFlowSummary(),
        api.listRevenues(),
      ])
      setSummary(s)
      setRevenue(r)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const latestRev = revenue[0]

  // Runway projection: extend the cash line forward at avg burn until zero
  const projection = useMemo(() => {
    if (!summary || !summary.series.length) return { values: [], labels: [] }
    const burn = summary.avgMonthlyBurn || 0
    const history = summary.series.map((p) => ({ month: p.month, cash: p.cash }))
    const last = history[history.length - 1]
    if (!last) return { values: [], labels: [] }
    const out: { month: string; cash: number }[] = [...history]
    if (burn > 0) {
      const steps = Math.min(24, Math.ceil(last.cash / burn))
      let cash = last.cash
      for (let i = 1; i <= steps; i++) {
        const d = new Date(last.month + '-01')
        d.setMonth(d.getMonth() + i)
        cash = Math.max(0, cash - burn)
        out.push({ month: d.toISOString().slice(0, 7), cash })
      }
    }
    return {
      values: out.map((x) => x.cash),
      labels: out.map((x) => x.month.slice(2)),
    }
  }, [summary])

  const mrrSeries = revenue
    .slice()
    .sort((a, b) => (a.periodMonth < b.periodMonth ? -1 : 1))
    .map((r) => r.mrr)

  if (loading && !summary && !revenue.length) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
      </Card>
    )
  }

  const runway = summary?.runwayMonths ?? null
  const runwayAccent =
    runway != null && runway < 3 ? 'error' : runway != null && runway < 6 ? 'warning' : 'default'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader title="Money overview" subtitle="Single screen on the company's financial health." />

      <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        <Tile
          icon={FiDollarSign}
          label="Cash"
          value={summary ? $(summary.cashNow) : '—'}
          sub={summary ? `as of ${summary.asOf}` : 'no entries'}
        />
        <Tile
          icon={FiTrendingUp}
          label="Avg burn / mo"
          value={summary ? $(summary.avgMonthlyBurn) : '—'}
          sub="trailing 3 closed months"
        />
        <Tile
          icon={FiTrendingUp}
          label="Runway"
          value={runway != null ? `${runway.toFixed(1)} mo` : '—'}
          accent={runwayAccent as any}
        />
        <Tile
          icon={FiDollarSign}
          label="MRR"
          value={latestRev ? $(latestRev.mrr) : '—'}
          sub={latestRev ? `${latestRev.customerCount} customers` : 'no Stripe sync'}
          accent="primary"
        />
        <Tile icon={FiDollarSign} label="ARR" value={latestRev ? $(latestRev.arr) : '—'} />
      </div>

      <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))' }}>
        <Card padding="md">
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
            Runway projection
          </div>
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 2 }}>
            Cash trend, projected forward at {summary ? $(summary.avgMonthlyBurn) : '$0'}/mo (avg of last 3 closed months).
          </div>
          <div style={{ marginTop: 8 }}>
            {projection.values.length > 0 ? (
              <AreaChart
                values={projection.values}
                labels={projection.labels}
                height={200}
                stroke="var(--color-primary)"
                fill="var(--color-primary)"
                yFormat={(v) => $k(v)}
                zeroBaseline
              />
            ) : (
              <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 'var(--space-4)' }}>
                Log income or an expense in Cash flow to draw the trend.
              </div>
            )}
          </div>
        </Card>

        <Card padding="md">
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
            MRR · last {mrrSeries.length} months
          </div>
          <div style={{ marginTop: 8 }}>
            {mrrSeries.length > 0 ? (
              <AreaChart values={mrrSeries} height={160} stroke="var(--color-primary)" fill="var(--color-primary)" yFormat={(v) => $k(v)} zeroBaseline />
            ) : (
              <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 'var(--space-4)' }}>
                No revenue rows yet — Stripe sync will populate this.
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Cash flow — every dollar in and out, visualized
// ────────────────────────────────────────────────────────────────────────────

const CASH_PALETTE = ['#FF4F18', '#3B82F6', '#22C55E', '#EAB308', '#EF4444', '#A855F7', '#06B6D4', '#F472B6']

function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

function fmtDate(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso + 'T00:00:00')
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function CurrencyToggle({ cur, onChange }: { cur: 'usd' | 'jpy'; onChange: (c: 'usd' | 'jpy') => void }) {
  const opts: Array<'usd' | 'jpy'> = ['usd', 'jpy']
  return (
    <div style={{ display: 'inline-flex', border: '1px solid var(--border-primary)', borderRadius: 6, overflow: 'hidden' }}>
      {opts.map((o) => (
        <button key={o} type="button" onClick={() => onChange(o)} style={{
          padding: '4px 12px', fontSize: 'var(--font-size-xs)', fontWeight: 600, cursor: 'pointer', border: 'none',
          background: cur === o ? 'var(--color-primary)' : 'transparent',
          color: cur === o ? '#fff' : 'var(--text-secondary)',
        }}>{o.toUpperCase()}</button>
      ))}
    </div>
  )
}

function CashFlowTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [summary, setSummary] = useState<CashFlowSummary | null>(null)
  const [entries, setEntries] = useState<CashFlowEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | CashFlowKind>('all')
  const [cur, setCur] = useState<'usd' | 'jpy'>('usd')
  const [editing, setEditing] = useState<CashFlowEntry | null>(null)
  const [editForm, setEditForm] = useState<Partial<CashFlowEntry>>({})

  // Quick-add composer state — kept right here so adding an entry is one row of typing.
  const [draft, setDraft] = useState<Partial<CashFlowEntry>>({
    kind: 'expense',
    amount: undefined as any,
    category: '',
    description: '',
    occurredAt: todayIso(),
  })
  const amountRef = useRef<HTMLInputElement | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const [s, list] = await Promise.all([api.cashFlowSummary(cur), api.listCashFlow()])
      setSummary(s)
      setEntries(list)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [cur])

  const fmtc = (n: number) => (cur === 'jpy' ? `¥${Math.round(n).toLocaleString()}` : `$${Math.round(n).toLocaleString()}`)
  const amtOf = (en: CashFlowEntry) => (cur === 'jpy' ? (en.amountJpy ?? 0) : en.amount)

  const visible = useMemo(
    () => (filter === 'all' ? entries : entries.filter((e) => e.kind === filter)),
    [entries, filter],
  )
  const grouped = useMemo(() => {
    const byDay = new Map<string, CashFlowEntry[]>()
    visible.forEach((e) => {
      const k = e.occurredAt || 'unknown'
      const bucket = byDay.get(k) ?? []
      bucket.push(e)
      byDay.set(k, bucket)
    })
    return Array.from(byDay.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1))
  }, [visible])

  const categoryOptions = useMemo(() => {
    if (!summary) return []
    return draft.kind === 'income' ? summary.incomeCategories : summary.expenseCategories
  }, [summary, draft.kind])

  const editCategoryOptions = useMemo(() => {
    if (!summary) return []
    return editForm.kind === 'income' ? summary.incomeCategories : summary.expenseCategories
  }, [summary, editForm.kind])

  const seriesLabels = summary?.series.map((s) => s.month.slice(2)) || []
  const cashLineValues = summary?.series.map((s) => s.cash) || []
  const stackedSeries = useMemo(
    () => [
      {
        label: 'Income',
        color: 'var(--color-success)',
        values: summary?.series.map((s) => s.income) || [],
      },
      {
        label: 'Expense',
        color: 'var(--color-error)',
        values: summary?.series.map((s) => -s.expense) || [],
      },
    ],
    [summary],
  )

  const donutSegments = useMemo(() => {
    if (!summary) return []
    return summary.topCategoriesMtd.map((c, i) => ({
      label: c.category,
      value: c.amount,
      color: CASH_PALETTE[i % CASH_PALETTE.length],
    }))
  }, [summary])

  const submitDraft = async () => {
    if (!canWrite) return
    const amt = Number(draft.amount)
    if (!amt || amt <= 0) {
      toast.error('Enter an amount')
      amountRef.current?.focus()
      return
    }
    try {
      await api.createCashFlow({
        kind: draft.kind || 'expense',
        amount: amt,
        currency: cur.toUpperCase(),
        category: (draft.category || 'other').trim() || 'other',
        description: (draft.description || '').trim(),
        occurredAt: draft.occurredAt || todayIso(),
      })
      setDraft({
        kind: draft.kind,
        amount: undefined as any,
        category: '',
        description: '',
        occurredAt: draft.occurredAt || todayIso(),
      })
      amountRef.current?.focus()
      await load()
    } catch (e: any) {
      toast.error(e?.message || 'Could not save')
    }
  }

  const submitEdit = async () => {
    if (!editing) return
    const amt = Number(editForm.amount)
    if (!amt || amt <= 0) return toast.error('Enter an amount')
    try {
      await api.updateCashFlow(editing.id, {
        ...editForm,
        amount: amt,
        category: (editForm.category || 'other').trim() || 'other',
        description: (editForm.description || '').trim(),
      })
      setEditing(null)
      await load()
      toast.success('Updated')
    } catch (e: any) {
      toast.error(e?.message || 'Could not save')
    }
  }

  const incomeCount = entries.filter((e) => e.kind === 'income').length
  const expenseCount = entries.filter((e) => e.kind === 'expense').length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Cash flow"
        subtitle="Log every dollar in or out. Cash, burn and runway above are computed from this."
        actions={<CurrencyToggle cur={cur} onChange={setCur} />}
      />

      <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <Tile icon={FiDollarSign} label="Cash on hand" value={summary ? fmtc(summary.cashNow) : '—'} sub={summary ? `as of ${summary.asOf}` : ''} accent="primary" />
        <Tile icon={FiArrowDownLeft} label="Income MTD" value={summary ? fmtc(summary.mtdIncome) : '—'} sub={summary ? `${incomeCount} income entries` : ''} />
        <Tile icon={FiArrowUpRight} label="Expense MTD" value={summary ? fmtc(summary.mtdExpense) : '—'} sub={summary ? `${expenseCount} expense entries` : ''} />
        <Tile
          icon={FiTrendingUp}
          label="Net MTD"
          value={summary ? `${summary.mtdNet >= 0 ? '+' : '−'}${fmtc(Math.abs(summary.mtdNet))}` : '—'}
          accent={summary && summary.mtdNet < 0 ? 'error' : summary && summary.mtdNet > 0 ? 'primary' : 'default'}
        />
        <Tile
          icon={FiTrendingUp}
          label="Runway"
          value={summary?.runwayMonths != null ? `${summary.runwayMonths.toFixed(1)} mo` : '—'}
          sub={summary ? `at ${fmtc(summary.avgMonthlyBurn)}/mo burn` : ''}
          accent={summary?.runwayMonths != null && summary.runwayMonths < 3 ? 'error' : summary?.runwayMonths != null && summary.runwayMonths < 6 ? 'warning' : 'default'}
        />
      </div>

      <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(260px, 1fr)' }}>
        <Card padding="md">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
              Cash flow · last 12 months
            </span>
            <div style={{ display: 'flex', gap: 12 }}>
              <ChartSwatch color="var(--color-success)" label="Income" />
              <ChartSwatch color="var(--color-error)" label="Expense" />
              <ChartSwatch color="var(--color-primary)" label="Cash" />
            </div>
          </div>
          {summary && summary.series.length > 0 ? (
            <>
              <StackedBarChart
                labels={seriesLabels}
                series={stackedSeries}
                height={180}
                yFormat={(v) => $k(v)}
                allowNegative
              />
              <div style={{ marginTop: 6 }}>
                <Sparkline values={cashLineValues} width={720} height={56} stroke="var(--color-primary)" />
              </div>
            </>
          ) : (
            <EmptyState title="No cash flow yet" message="Log your first entry below — the chart updates instantly." />
          )}
        </Card>
        <Card padding="md">
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
            Expense mix · MTD
          </div>
          {donutSegments.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <Donut
                segments={donutSegments}
                center={
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 18, fontWeight: 700 }}>{summary ? fmtc(summary.mtdExpense) : ''}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.6 }}>spent</div>
                  </div>
                }
              />
              <div style={{ display: 'grid', gap: 4, width: '100%' }}>
                {donutSegments.map((s) => (
                  <div key={s.label} style={{ display: 'grid', gridTemplateColumns: '10px 1fr auto', alignItems: 'center', gap: 8, fontSize: 'var(--font-size-sm)' }}>
                    <span style={{ width: 10, height: 10, borderRadius: 0, background: s.color }} />
                    <span style={{ textTransform: 'capitalize' }}>{s.label}</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-secondary)' }}>{fmtc(s.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 'var(--space-4)', fontSize: 'var(--font-size-sm)' }}>
              No expenses logged this month.
            </div>
          )}
        </Card>
      </div>

      {canWrite && (
        <Card padding="md">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, kind: 'expense', category: '' })}
              style={{
                padding: '4px 10px',
                borderRadius: 0,
                border: '1px solid ' + (draft.kind === 'expense' ? 'var(--color-error)' : 'var(--border-secondary)'),
                background: draft.kind === 'expense' ? 'rgba(239,68,68,0.12)' : 'transparent',
                color: draft.kind === 'expense' ? 'var(--color-error)' : 'var(--text-secondary)',
                fontSize: 'var(--font-size-sm)',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <FiArrowUpRight size={13} /> Money out
            </button>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, kind: 'income', category: '' })}
              style={{
                padding: '4px 10px',
                borderRadius: 0,
                border: '1px solid ' + (draft.kind === 'income' ? 'var(--color-success)' : 'var(--border-secondary)'),
                background: draft.kind === 'income' ? 'rgba(34,197,94,0.12)' : 'transparent',
                color: draft.kind === 'income' ? 'var(--color-success)' : 'var(--text-secondary)',
                fontSize: 'var(--font-size-sm)',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <FiArrowDownLeft size={13} /> Money in
            </button>
            <div style={{ flex: 1 }} />
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>↵ to save</span>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submitDraft()
            }}
            style={{
              display: 'grid',
              gap: 'var(--space-2)',
              gridTemplateColumns: '120px 1.5fr 140px 130px auto',
              alignItems: 'end',
            }}
          >
            <Input
              ref={amountRef as any}
              label="Amount"
              required
              type="number"
              value={draft.amount == null ? '' : String(draft.amount)}
              onChange={(e) => setDraft({ ...draft, amount: e.target.value === '' ? (undefined as any) : Number(e.target.value) })}
              placeholder="0"
            />
            <Input
              label="Description"
              required
              value={draft.description ?? ''}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder={draft.kind === 'income' ? 'e.g. Acme — Q2 invoice' : 'e.g. Anthropic API'}
            />
            <Select
              label="Category"
              value={draft.category ?? ''}
              options={[{ value: '', label: '—' }, ...categoryOptions.map((c) => ({ value: c, label: c }))]}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
            />
            <Input
              label="Date"
              type="date"
              value={draft.occurredAt ?? todayIso()}
              onChange={(e) => setDraft({ ...draft, occurredAt: e.target.value })}
            />
            <Button type="submit" icon={<FiPlus size={13} />}>Add</Button>
          </form>
        </Card>
      )}

      <FilterPills
        value={filter}
        onChange={(v) => setFilter(v as 'all' | CashFlowKind)}
        options={[
          { value: 'all', label: 'All', count: entries.length },
          { value: 'income', label: 'Income', count: incomeCount },
          { value: 'expense', label: 'Expense', count: expenseCount },
        ]}
      />

      {loading && entries.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
        </Card>
      ) : grouped.length === 0 ? (
        <EmptyState
          icon={<FiDollarSign size={32} />}
          title="No entries"
          message={canWrite ? 'Use the row above to log income or an expense.' : 'No cash flow has been recorded yet.'}
        />
      ) : (
        <Card padding="none">
          {grouped.map(([day, list]) => {
            const dayNet = list.reduce(
              (s, e) => s + (e.kind === 'income' ? amtOf(e) : -amtOf(e)),
              0,
            )
            return (
              <div key={day}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    padding: '8px var(--space-4)',
                    background: 'var(--bg-tertiary)',
                    fontSize: 11,
                    textTransform: 'uppercase',
                    letterSpacing: 0.6,
                    color: 'var(--text-muted)',
                    fontWeight: 600,
                    borderTop: '1px solid var(--border-secondary)',
                  }}
                >
                  <span>{fmtDate(day)} · {day}</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums', color: dayNet >= 0 ? 'var(--color-success)' : 'var(--color-error)' }}>
                    {dayNet >= 0 ? '+' : '−'}{fmtc(Math.abs(dayNet))}
                  </span>
                </div>
                {list.map((e) => (
                  <div
                    key={e.id}
                    onClick={
                      canWrite
                        ? () => {
                            setEditing(e)
                            setEditForm({ ...e })
                          }
                        : undefined
                    }
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '22px 1fr 110px 110px',
                      gap: 'var(--space-3)',
                      alignItems: 'center',
                      padding: '8px var(--space-4)',
                      borderTop: '1px solid var(--border-secondary)',
                      cursor: canWrite ? 'pointer' : 'default',
                      fontSize: 'var(--font-size-sm)',
                    }}
                  >
                    <span
                      title={e.kind}
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: '50%',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background:
                          e.kind === 'income' ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)',
                        color: e.kind === 'income' ? 'var(--color-success)' : 'var(--color-error)',
                      }}
                    >
                      {e.kind === 'income' ? <FiArrowDownLeft size={12} /> : <FiArrowUpRight size={12} />}
                    </span>
                    <span>
                      <span style={{ fontWeight: 500 }}>{e.description || <span style={{ color: 'var(--text-muted)' }}>(no description)</span>}</span>
                    </span>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: 0,
                        background: 'var(--bg-tertiary)',
                        color: 'var(--text-secondary)',
                        fontSize: 11,
                        textTransform: 'capitalize',
                        justifySelf: 'start',
                      }}
                    >
                      {e.category || 'other'}
                    </span>
                    <span
                      style={{
                        textAlign: 'right',
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        color: e.kind === 'income' ? 'var(--color-success)' : 'var(--text-primary)',
                      }}
                    >
                      {e.kind === 'income' ? '+' : '−'}{fmtc(amtOf(e))}
                    </span>
                  </div>
                ))}
              </div>
            )
          })}
        </Card>
      )}

      <SlidePanel
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? 'Edit entry' : ''}
        subtitle={editing ? `${editing.kind === 'income' ? 'Income' : 'Expense'} · ${editing.occurredAt}` : undefined}
        footer={
          <>
            <Button
              variant="ghost"
              icon={<FiTrash2 size={13} />}
              onClick={async () => {
                if (!editing) return
                if (!await confirm('Delete this entry?')) return
                await api.deleteCashFlow(editing.id)
                setEditing(null)
                await load()
                toast.success('Deleted')
              }}
            >
              Delete
            </Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
            <Button icon={<FiEdit2 size={13} />} onClick={submitEdit}>Save</Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <FormRow>
            <Select
              label="Kind"
              value={editForm.kind ?? 'expense'}
              options={[
                { value: 'expense', label: 'Expense — money out' },
                { value: 'income', label: 'Income — money in' },
              ]}
              onChange={(e) => setEditForm({ ...editForm, kind: e.target.value as CashFlowKind, category: '' })}
            />
            <Input
              label="Amount (USD)"
              required
              type="number"
              value={editForm.amount == null ? '' : String(editForm.amount)}
              onChange={(e) => setEditForm({ ...editForm, amount: e.target.value === '' ? (undefined as any) : Number(e.target.value) })}
              placeholder="0.00"
            />
            <Input
              label="Date"
              type="date"
              value={editForm.occurredAt ?? ''}
              onChange={(e) => setEditForm({ ...editForm, occurredAt: e.target.value })}
            />
          </FormRow>
          <Input
            label="Description"
            required
            value={editForm.description ?? ''}
            onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            placeholder={editForm.kind === 'income' ? 'e.g. Acme — Q2 invoice' : 'e.g. Anthropic API'}
          />
          <Select
            label="Category"
            value={editForm.category ?? ''}
            options={[{ value: '', label: '—' }, ...editCategoryOptions.map((c) => ({ value: c, label: c }))]}
            onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
            hint="Groups the month-to-date breakdown"
          />
        </div>
      </SlidePanel>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Revenue — MRR line + customer-count sparkline (Stripe-synced)
// ────────────────────────────────────────────────────────────────────────────

function RevenueTab() {
  const [rows, setRows] = useState<Revenue[]>([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listRevenues())
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const sorted = useMemo(() => rows.slice().sort((a, b) => (a.periodMonth < b.periodMonth ? -1 : 1)), [rows])
  const labels = sorted.map((r) => r.periodMonth.slice(2))
  const mrr = sorted.map((r) => r.mrr)
  const customers = sorted.map((r) => r.customerCount)
  const latest = sorted[sorted.length - 1]
  const prev = sorted[sorted.length - 2]
  const mrrDelta = latest && prev ? latest.mrr - prev.mrr : 0
  const mrrPct = latest && prev && prev.mrr ? (mrrDelta / prev.mrr) * 100 : 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Revenue (Stripe)"
        subtitle="Synced by the background scheduler every 60 minutes. Read-only."
      />
      <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <Tile icon={FiDollarSign} label="MRR" value={latest ? $(latest.mrr) : '—'} sub={latest && `${mrrPct >= 0 ? '+' : ''}${mrrPct.toFixed(1)}% MoM`} accent="primary" />
        <Tile icon={FiDollarSign} label="ARR" value={latest ? $(latest.arr) : '—'} />
        <Tile icon={FiTrendingUp} label="Customers" value={latest ? String(latest.customerCount) : '—'} />
      </div>
      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState icon={<FiDollarSign size={32} />} title="No Stripe data yet" message="The scheduler will fill this in once Stripe is connected." />
      ) : (
        <>
          <Card padding="md">
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
              MRR over {sorted.length} months
            </div>
            <AreaChart values={mrr} labels={labels} height={180} stroke="var(--color-primary)" fill="var(--color-primary)" yFormat={(v) => $k(v)} zeroBaseline />
          </Card>
          <Card padding="md">
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--text-muted)', fontWeight: 700 }}>
              Customer count
            </div>
            <Sparkline values={customers} width={720} height={48} stroke="var(--color-info)" />
          </Card>
        </>
      )}
    </div>
  )
}


// ────────────────────────────────────────────────────────────────────────────
// Investor updates — vertical timeline
// ────────────────────────────────────────────────────────────────────────────

function InvestorTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [rows, setRows] = useState<InvestorUpdate[]>([])
  const [loading, setLoading] = useState(true)
  const [composerOpen, setComposerOpen] = useState(false)
  const [editing, setEditing] = useState<InvestorUpdate | null>(null)
  const [form, setForm] = useState<Partial<InvestorUpdate>>({})

  const load = async () => {
    setLoading(true)
    try {
      setRows(await api.listInvestorUpdates())
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])

  const submit = async () => {
    if (!form.periodMonth?.trim()) return toast.error('Period required')
    try {
      if (editing) await api.updateInvestorUpdate(editing.id, form)
      else await api.createInvestorUpdate(form)
      setComposerOpen(false)
      setEditing(null)
      await load()
      toast.success(editing ? 'Saved' : 'Update added')
    } catch (e: any) {
      toast.error(e?.message)
    }
  }

  const sorted = rows.slice().sort((a, b) => (a.periodMonth < b.periodMonth ? 1 : -1))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Investor updates"
        subtitle="One update per month. Trigger the 'Investor update draft' workflow to auto-compose from current numbers."
        actions={
          canWrite ? (
            <Button
              size="sm"
              icon={<FiPlus size={14} />}
              onClick={() => {
                setEditing(null)
                setForm({ periodMonth: new Date().toISOString().slice(0, 7), title: 'Monthly Update', status: 'draft' })
                setComposerOpen(true)
              }}
            >
              Compose update
            </Button>
          ) : undefined
        }
      />
      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
        </Card>
      ) : sorted.length === 0 ? (
        <EmptyState icon={<FiFileText size={32} />} title="No updates yet" message="Draft this month's update." />
      ) : (
        <VerticalTimeline
          items={sorted}
          getDate={(u) => u.periodMonth}
          getDotColor={(u) => (u.status === 'sent' ? 'var(--color-success)' : 'var(--color-info)')}
          renderRow={(u) => (
            <Card padding="md" style={{ cursor: canWrite ? 'pointer' : 'default' }}>
              <div
                onClick={() => {
                  if (canWrite) {
                    setEditing(u)
                    setForm({ ...u })
                    setComposerOpen(true)
                  }
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                  <div style={{ flex: 1, fontWeight: 700 }}>{u.title || 'Update'}</div>
                  <StatusBadge status={u.status} />
                </div>
                {u.draftMd && (
                  <pre
                    style={{
                      marginTop: 6,
                      whiteSpace: 'pre-wrap',
                      fontFamily: 'var(--font-sans)',
                      fontSize: 'var(--font-size-sm)',
                      color: 'var(--text-secondary)',
                      maxHeight: 220,
                      overflow: 'hidden',
                    }}
                  >
                    {u.draftMd}
                  </pre>
                )}
              </div>
            </Card>
          )}
        />
      )}

      <SlidePanel
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        title={editing ? `Edit ${editing.periodMonth}` : 'New investor update'}
        width={720}
        footer={
          <>
            {editing && (
              <Button
                variant="ghost"
                onClick={async () => {
                  if (!editing) return
                  if (!await confirm('Delete this update?')) return
                  await api.deleteInvestorUpdate(editing.id)
                  setComposerOpen(false)
                  setEditing(null)
                  await load()
                }}
              >
                Delete
              </Button>
            )}
            <Button variant="ghost" onClick={() => setComposerOpen(false)}>Cancel</Button>
            <Button onClick={submit}>{editing ? 'Save' : 'Save draft'}</Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr 110px', gap: 'var(--space-2)' }}>
            <Input label="Period" required value={form.periodMonth ?? ''} onChange={(e) => setForm({ ...form, periodMonth: e.target.value })} placeholder="YYYY-MM" />
            <Input label="Title" value={form.title ?? ''} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Monthly update" />
            <Select
              label="Status"
              value={form.status ?? 'draft'}
              options={[
                { value: 'draft', label: 'Draft' },
                { value: 'sent', label: 'Sent' },
              ]}
              onChange={(e) => setForm({ ...form, status: e.target.value as any })}
            />
          </div>
          <Textarea
            label="Draft (markdown)"
            rows={14}
            value={form.draftMd ?? ''}
            onChange={(e) => setForm({ ...form, draftMd: e.target.value })}
            placeholder="# Investor Update…"
            hint="Tip: the 'investor_update_draft' workflow pre-fills this with the month's numbers"
          />
          <Textarea label="Highlights" rows={3} value={form.highlights ?? ''} onChange={(e) => setForm({ ...form, highlights: e.target.value })} placeholder="One win per line" />
          <Textarea label="Asks" rows={2} value={form.asks ?? ''} onChange={(e) => setForm({ ...form, asks: e.target.value })} placeholder="One ask per line — intros, hires, feedback" />
        </div>
      </SlidePanel>
    </div>
  )
}


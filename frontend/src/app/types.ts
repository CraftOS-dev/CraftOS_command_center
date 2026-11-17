// @ts-nocheck
/**
 * CraftOS Command Center — Type definitions
 *
 * Backend (FastAPI) returns camelCase JSON via to_dict() on every model.
 * Keep these aligned with backend/models.py.
 */

// ----------------------------------------------------------------------------
// App-level
// ----------------------------------------------------------------------------

export interface AppState {
  initialized: boolean
  loading: boolean
  error: string | null
  [key: string]: unknown
}

// ----------------------------------------------------------------------------
// Strategy
// ----------------------------------------------------------------------------

export type ObjectiveStatus = 'active' | 'paused' | 'done' | 'dropped'
export type RoadmapStatus = 'planned' | 'in_progress' | 'done' | 'cut'

export interface KeyResult {
  id: number
  objectiveId: number | null
  title: string
  metric: string
  startValue: number
  currentValue: number
  targetValue: number
  progress: number
  owner: string
  createdAt: string
  updatedAt: string
}

export interface Objective {
  id: number
  title: string
  description: string
  owner: string
  period: string
  status: ObjectiveStatus
  progress: number
  keyResults: KeyResult[]
  createdAt: string
  updatedAt: string
}

export interface RoadmapItem {
  id: number
  title: string
  description: string
  quarter: string
  status: RoadmapStatus
  owner: string
  targetDate: string
  posX: number
  posY: number
  prerequisiteIds: number[]
  productId: number | null
  githubRef: string
  createdAt: string
  updatedAt: string
}

export interface DiagramRef {
  id: number
  name: string
  gdriveFileId: string
  url: string
  description: string
  embedUrl: string
  lastModified: string
  createdAt: string
  updatedAt: string
}

// ----------------------------------------------------------------------------
// People
// ----------------------------------------------------------------------------

export type MemberStatus = 'active' | 'on_leave' | 'departed'
export type CandidateStage = 'applied' | 'screen' | 'interview' | 'offer' | 'hired' | 'rejected'

export interface TeamMember {
  id: number
  name: string
  roleTitle: string
  email: string
  discordId: string
  focus: string
  status: MemberStatus
  /** Free-form Notion-style markdown page (notes, inline images/files). */
  page: string
  /** Profile picture URL (uploaded image); empty = show initials. */
  avatar: string
  discordMsgCount7d: number
  discordLastSeen: string
  discordDaily28d: { date: string; count: number }[]
  createdAt: string
  updatedAt: string
}

export interface Candidate {
  id: number
  name: string
  role: string
  stage: CandidateStage
  nextAction: string
  notes: string
  source: string
  email: string
  link: string
  salaryExpectation: string
  rating: number
  interviewDate: string
  rejectionReason: string
  attachments: Attachment[]
  stageChangedAt: string | null
  createdAt: string
  updatedAt: string
}

// ----------------------------------------------------------------------------
// Product
// ----------------------------------------------------------------------------

export interface Attachment {
  name: string
  url: string
  kind: 'image' | 'file'
}

export interface RoadmapDivider {
  id: string
  label: string
  x: number
}

export interface Product {
  id: number
  name: string
  description: string
  githubRepo: string
  roadmapDividers: RoadmapDivider[]
  createdAt: string
}

export interface GithubOverview {
  available: boolean
  reason?: string
  repo?: string
  url?: string
  description?: string
  stars?: number
  forks?: number
  openIssues?: number
  defaultBranch?: string
  readme?: string
}

export interface GithubIssue {
  number: number
  title: string
  state: string
  isPull: boolean
  assignee: string
  author: string
  labels: { name: string; color: string }[]
  comments: number
  url: string
  updatedAt: string
  closedAt: string
}

export interface GithubPull {
  number: number
  title: string
  state: string
  draft: boolean
  merged: boolean
  author: string
  url: string
  updatedAt: string
  branch: string
}

export interface GithubIssueList {
  available: boolean
  reason?: string
  open: GithubIssue[]
  closed: GithubIssue[]
}

export interface GithubPullList {
  available: boolean
  reason?: string
  open: GithubPull[]
  closed: GithubPull[]
}

export type SprintStatus = 'backlog' | 'doing' | 'review' | 'done'
export type ExpStatus = 'planned' | 'running' | 'shipped' | 'killed'

export interface SprintItem {
  id: number
  productId: number | null
  title: string
  description: string
  status: SprintStatus
  owner: string
  sprint: string
  estimate: number
  orderIdx: number
  attachments: Attachment[]
  createdAt: string
  updatedAt: string
}

// Growth > SNS: one social account per platform. metricsAt is empty until
// numbers are first recorded (synced or entered).
export type SnsPlatform = 'facebook' | 'linkedin' | 'youtube' | 'x' | 'discord' | 'tiktok'

export interface SnsAccount {
  id: string
  platform: SnsPlatform
  handle: string
  url: string
  source: 'auto' | 'manual'
  /** Metrics that sync automatically; every other metric is entered by hand. */
  autoFields: Array<'followers' | 'posts' | 'views' | 'online' | 'last_post'>
  /** Where the numbers come from (shown as a tooltip / panel subtitle). */
  sourceNote: string
  /** When hand-entered metrics were last saved; empty = never entered. */
  manualAt: string
  followers: number
  posts: number
  views: number
  online: number
  lastPostAt: string
  lastPostTitle: string
  lastPostUrl: string
  metricsAt: string
  syncedAt: string
  syncError: string
  notes: string
  series: { day: string; followers: number }[]
}

// App-authored company_os documents (Knowledge > Notes in note/, Knowledge >
// SOPs in operations/sops/). `meta` holds the kind's own frontmatter fields.
export type RepoDocKind = 'note' | 'sop'

export interface RepoDoc {
  name: string
  file: string
  title: string
  meta: Record<string, string>
  createdAt: string
  updatedAt: string
  author: string
  excerpt: string
}

export interface RepoDocSaved {
  ok: boolean
  created: boolean
  name: string
  file: string
  title: string
  meta: Record<string, string>
  createdAt: string
  updatedAt: string
  author: string
}

// Operations > Meetings: one note in operations/meetings/, parsed from the
// repo's meeting record format (# title, property lines, ## sections).
export interface MeetingSummary {
  name: string
  file: string
  title: string
  date: string
  timezone: string
  participants: string
  purpose: string
  source: string
  /** File modification time (ms); changes when anyone edits the file. */
  mtime: number
  excerpt: string
}

export interface Meeting extends Omit<MeetingSummary, 'excerpt'> {
  /** Markdown of every section below the property lines. */
  body: string
}

export interface MeetingSaveBody {
  name?: string
  title: string
  date: string
  timezone: string
  participants: string
  purpose: string
  source: string
  body: string
}

export interface MeetingSaved {
  ok: boolean
  created: boolean
  renamedFrom: string
  meeting: Meeting
}

// Operations todo list: company-wide task board (Operations > Todo list),
// modeled on Sprint but app-native: no product scope, no story points.
export type OpsTaskStatus = 'todo' | 'doing' | 'review' | 'done'
export type OpsTaskPriority = 'high' | 'medium' | 'low'

export interface OpsTask {
  id: number
  title: string
  description: string
  status: OpsTaskStatus
  owner: string
  priority: OpsTaskPriority
  dueDate: string
  orderIdx: number
  attachments: Attachment[]
  createdAt: string
  updatedAt: string
}

export interface Experiment {
  id: number
  productId: number | null
  name: string
  hypothesis: string
  status: ExpStatus
  metric: string
  result: string
  decidedAt: string
  owner: string
  attachments: Attachment[]
  createdAt: string
  updatedAt: string
}

// ----------------------------------------------------------------------------
// Growth
// ----------------------------------------------------------------------------

export type ContentChannel = 'blog' | 'x' | 'linkedin' | 'youtube' | 'newsletter' | 'other'
export type ContentStatus = 'idea' | 'brief' | 'draft' | 'review' | 'scheduled' | 'published'

export interface ContentPerformance {
  likes: number
  replies: number
  reposts: number
  impressions: number
  syncedAt: string
}

export interface ContentItem {
  id: number
  title: string
  channel: ContentChannel
  status: ContentStatus
  publishDate: string
  owner: string
  url: string
  summary: string
  body: string
  parentId: number | null
  source: string
  performance: ContentPerformance | null
  createdAt: string
  updatedAt: string
}

export type ResearchRunStatus = 'running' | 'done' | 'failed'
export type ResearchStage = 'planning' | 'sweeping' | 'reading' | 'analyzing' | 'writing' | 'done'

export interface ResearchSignalItem {
  title: string
  url?: string
  date?: string
  meta?: string
  [key: string]: unknown
}

export interface ResearchMomentum {
  current: number
  weeklyBaseline: number
  growthPct: number | null
  undated: number
}

export interface ResearchWikiVelocity {
  title: string
  views7d: number
  weeklyBaseline: number
  growthPct: number | null
}

export interface ResearchMetrics {
  momentum?: Record<string, ResearchMomentum>
  wikipedia?: ResearchWikiVelocity[]
  starDeltas?: { repo: string; stars: number; delta: number }[]
  newSinceLastRun?: number | null
  newEntities?: string[]
  firstRun?: boolean
  plan?: { domain?: string; queries?: string[] }
}

export interface ResearchRun {
  id: number
  topicId: number
  status: ResearchRunStatus
  stage: ResearchStage
  summary: string
  reportMd: string
  counts: Record<string, number>
  items: Record<string, ResearchSignalItem[]>
  metrics: ResearchMetrics | null
  error: string
  createdAt: string
  finishedAt: string | null
}

export interface ResearchTopic {
  id: number
  name: string
  keywords: string
  notes: string
  lastRunAt: string | null
  createdAt: string
  updatedAt: string
  latestRun: ResearchRun | null
}

// ----------------------------------------------------------------------------
// Money
// ----------------------------------------------------------------------------

export type InvoiceStatus = 'open' | 'sent' | 'paid' | 'overdue' | 'void'
export type UpdateStatus = 'draft' | 'sent'

export interface Account {
  id: number
  periodMonth: string
  cashBalance: number
  monthlyBurn: number
  runwayMonths: number
  notes: string
  createdAt: string
  updatedAt: string
}

export interface Revenue {
  id: number
  periodMonth: string
  mrr: number
  arr: number
  newRevenue: number
  churn: number
  expansion: number
  customerCount: number
  syncedAt: string
}

export interface LLMCostEntry {
  id: number
  periodMonth: string
  vendor: string
  model: string
  cost: number
  tokens: number
  notes: string
  createdAt: string
  updatedAt: string
}

export interface Invoice {
  id: number
  counterparty: string
  amount: number
  dueDate: string
  status: InvoiceStatus
  invoiceNumber: string
  notes: string
  createdAt: string
  updatedAt: string
}

export interface InvestorUpdate {
  id: number
  periodMonth: string
  title: string
  draftMd: string
  highlights: string
  asks: string
  status: UpdateStatus
  sentAt: string
  createdAt: string
  updatedAt: string
}

export type CashFlowKind = 'income' | 'expense'

export interface CashFlowEntry {
  id: number
  occurredAt: string
  kind: CashFlowKind
  amount: number // USD (canonical)
  amountJpy?: number // native JPY
  currency?: string // native currency of the entry ('JPY' | 'USD')
  fxRate?: number // JPY per 1 USD used for this entry
  category: string
  description: string
  createdAt: string
  updatedAt: string
}

export interface CashFlowSeriesPoint {
  month: string
  income: number
  expense: number
  net: number
  cash: number
}

export interface CashFlowSummary {
  asOf: string
  cashNow: number
  mtdIncome: number
  mtdExpense: number
  mtdNet: number
  avgMonthlyBurn: number
  runwayMonths: number | null
  series: CashFlowSeriesPoint[]
  topCategoriesMtd: { category: string; amount: number }[]
  incomeCategories: string[]
  expenseCategories: string[]
  totalEntries: number
  currency?: string // currency the figures are expressed in ('usd' | 'jpy')
}

// ----------------------------------------------------------------------------
// Operations
// ----------------------------------------------------------------------------

export type ComplianceStatus = 'todo' | 'in_progress' | 'done' | 'blocked' | 'na'

export interface ComplianceItem {
  id: number
  name: string
  category: string
  status: ComplianceStatus
  dueDate: string
  owner: string
  notes: string
  createdAt: string
  updatedAt: string
}

export interface GdriveDataRoomItem {
  id: number
  fileId: string
  name: string
  mimeType: string
  webViewLink: string
  modifiedAt: string
  sizeBytes: number
  parentId: string
  syncedAt: string
}

// ----------------------------------------------------------------------------
// Knowledge
// ----------------------------------------------------------------------------

export interface KnowledgeDigest {
  id: number
  forDate: string
  contentMd: string
  sources: { kind: string; id: number; label: string }[]
  createdAt: string
}

export interface KnowledgeQA {
  id: number
  question: string
  answerMd: string
  citations: { kind: string; id: number; label: string }[]
  askedBy: string
  askedAt: string
}

// ----------------------------------------------------------------------------
// Activity / Workflows / Mission / Settings
// ----------------------------------------------------------------------------

export type ActivityStatus = 'info' | 'success' | 'warning' | 'error'

export interface ActivityLogEntry {
  id: number
  actor: string
  kind: string
  target: string
  summary: string
  payload: Record<string, unknown>
  status: ActivityStatus
  createdAt: string
}

export interface Workflow {
  id: number
  key: string
  name: string
  description: string
  category: string
  sideEffects: string[]
  inline: boolean
  enabled: boolean
  isBuiltin: boolean
  createdAt: string
  updatedAt: string
}

export type RunStatus = 'pending' | 'running' | 'success' | 'error'

export interface WorkflowRun {
  id: number
  workflowId: number | null
  workflowKey: string
  triggeredBy: string
  status: RunStatus
  inputPayload: Record<string, unknown>
  outputPayload: Record<string, unknown>
  resultMd: string
  error: string
  startedAt: string
  finishedAt: string
}

// ---- Development cycles (Product > Development Cycle)

export type CyclePriority = 'high' | 'medium' | 'low' | 'hold'
export type CycleItemKind = 'feature' | 'ticket' | 'bug'
export type CycleItemStatus = 'todo' | 'in_progress' | 'review' | 'done'

export interface ReleaseStep {
  id: string
  title: string
  done: boolean
}

export interface DevCycle {
  id: string
  productId: string | null
  version: string
  status: 'active' | 'released'
  dueDate: string
  owner: string
  notes: string
  releaseChecklist: ReleaseStep[]
  attachments: Attachment[]
  startedAt: string
  releasedAt: string
  createdAt: string
}

export interface CycleItem {
  id: string
  cycleId: string
  productId: string | null
  title: string
  kind: CycleItemKind
  priority: CyclePriority
  status: CycleItemStatus
  /** App username of the person assigned; '' = unassigned. */
  assignee: string
  notes: string
  attachments: Attachment[]
  orderIdx: number
  createdAt: string
}

// ---- Operating loops (Workflows > Loops; mirror of company_os operating-loops md files)

export type LoopStepKind = 'read' | 'analyze' | 'draft' | 'gate' | 'write' | 'report'

export interface LoopStep {
  id: string
  title: string
  kind: LoopStepKind
  owner: string
}

export interface LoopCadenceEntry {
  time: string
  scope: string
  weekday?: string
  daily?: boolean
  monthly_day?: number
}

export interface Loop {
  id: string
  loopKey: string
  number: number
  name: string
  agent: string
  activation: 'active' | 'conditional' | 'paused'
  activationCondition: string
  cadence: LoopCadenceEntry[]
  stateRefs: string[]
  steps: LoopStep[]
  layout: Record<string, { x: number; y: number }>
  instruction: string
  bodyMd: string
  sourceFile: string
  nextDueAt: string
  importedAt: string
  updatedAt: string
}

export type LoopRunStatus = 'pending' | 'running' | 'waiting_approval' | 'success' | 'error' | 'cancelled'

export interface LoopStepState {
  id: string
  title: string
  kind: string
  owner: string
  status: 'pending' | 'running' | 'waiting' | 'done' | 'failed'
  summary?: string
  output_md?: string
  started_at?: string
  finished_at?: string
}

export interface LoopApproval {
  id: string
  title: string
  body: string
  decision: 'pending' | 'approved' | 'rejected'
  track?: string
  record_id?: string
  updates?: Record<string, string>
  file?: string
  append?: string
}

export interface LoopRun {
  id: string
  loopId: string
  loopKey: string
  loopName: string
  scope: string
  status: LoopRunStatus
  currentStep: string
  stepIndex: number
  stepStates: LoopStepState[]
  approvals: LoopApproval[]
  resultMd: string
  error: string
  triggeredBy: string
  startedAt: string
  finishedAt: string
  advancedAt: string
  createdAt: string
}

export interface Priority {
  id: number
  title: string
  note: string
  completed: boolean
  orderIdx: number
  owner: string
  createdAt: string
  updatedAt: string
}

export interface AppSetting {
  id: number
  key: string
  value: string
  description: string
  updatedAt: string
}

export interface SyncJob {
  id: number
  name: string
  intervalMin: number
  enabled: boolean
  lastRunAt: string | null
  lastStatus: 'idle' | 'running' | 'success' | 'error'
  lastError: string
  updatedAt: string
}

export interface IntegrationStatusItem {
  id?: number
  integrationId?: string
  connected: boolean
  lastChecked?: string
}

export interface Announcement {
  id: number
  forDate: string
  content: string
  author: string
  createdAt: string
  updatedAt: string
}

export interface GithubStars {
  repo: string
  stars: number | null
  updatedAt: string | null
  series: { date: string; stars: number }[]
}

export interface MissionOverview {
  asOf: string
  today: string
  currentMonth: string
  money: {
    cashBalance: number
    monthlyBurn: number
    runwayMonths: number
    mrr: number
    arr: number
    customers: number
  }
  series: {
    accounts: { month: string; cash: number | null; burn: number | null; runway: number | null }[]
    revenue: { month: string; mrr: number; customers: number }[]
  }
  githubStars: GithubStars | null
  announcement: Announcement | null
}

export type DomainKey =
  | 'mission'
  | 'strategy'
  | 'people'
  | 'product'
  | 'growth'
  | 'relationships'
  | 'money'
  | 'operations'
  | 'knowledge'
  | 'activity'
  | 'workflows'
  | 'settings'

// ── Company OS repo sync ────────────────────────────────────────────────────
// git state of the company OS GitHub repo cloned at <app>/data/company_os.
export interface CompanyOsCommit {
  sha: string
  subject: string
  date: string
}

// ── Live visitor map (PostHog GeoIP) ────────────────────────────────────────
export interface VisitorMarker {
  lat: number
  lon: number
  label: string
  country: string
  visitors: number
}

export interface VisitorMap {
  markers: VisitorMarker[]
  total: number
  windowDays?: number
  source: string
  syncedAt: string
  error?: string | null
  stale?: boolean
}

export interface CompanyOsStatus {
  present: boolean // .git directory exists on disk
  branch?: string | null
  commit?: CompanyOsCommit | null
  dirty: boolean
  dirtyCount: number
  ahead: number // local commits not on the remote-tracking branch
  behind: number // remote commits not in local
  hasUpstream: boolean
  remote?: string | null
  fetched?: boolean // whether a git fetch ran on this call
  fetchError?: string | null
  error?: string | null // repo present but git could not be read
  checkedAt: string
  /** Present on POST /company-os/sync responses: the full commit/pull/push result. */
  sync?: {
    ok: boolean
    error: string | null
    committed: boolean
    pulled: number
    pushed: number
    steps: { name: string; ok: boolean; out: string }[]
  }
}

// ── Company OS documents (read from the repo on disk) ───────────────────────
export interface CompanyDoc {
  path: string
  frontmatter: Record<string, string>
  md: string
}

export interface CompanyDirEntry {
  name: string
  isDir: boolean
}

// ── Relationships (CRM mirror of the six Excel workbooks) ───────────────────
// Single-workbook model (2026-09-23): one row per relationship; the row owns
// identity, research, AND live state (status, next action, outcome).
export interface CrmRecord {
  id: string
  track: string
  recordId: string
  name: string
  organization: string
  role: string
  market: string
  priority: string
  status: string
  contactPath: string
  sourceUrl: string
  secondaryUrl: string
  qualScore: number
  evidenceScore: number
  reachScore: number
  outreachChannel: string
  warmPath: string
  whyFit: string
  owner: string
  verifiedDate: string
  nextReviewDate: string
  lastContact: string
  outcome: string
  nextAction: string
  nextActionDate: string
  email: string
  doNotContact: string
  notes: string
  extra: Record<string, string>
  sourceFile: string
  importedAt: string
}

export interface CrmTrackSummary {
  track: string
  label: string
  records: number
  statuses: Record<string, number>
  active: number // live conversations: any status beyond research, except Declined
  overdue: number
  dueSoon: number
  doNotContact: number
}

export interface CrmPipelineSummary {
  tracks: CrmTrackSummary[]
  totals: { records: number; active: number; overdue: number; dueSoon: number }
  lastImportAt: string | null
  loop: { key: string; name: string; cadence: string; maintainer: string; rule: string; file: string }
}

export interface CrmImportResult {
  ok: boolean
  counts?: Record<string, number>
  errors?: string[]
  error?: string
}

// ── Support cases (operations/customer-support/cases.xlsx mirror) ───────────
export interface SupportCase {
  id: string
  caseId: string
  accountId: string
  product: string
  reportedDate: string
  problem: string
  priority: string
  owner: string
  status: string
  nextAction: string
  dueDate: string
  resolution: string
  source: string
  evidenceDate: string
  importedAt: string
}

// ── Money mirrors (cap table / payroll / reimbursements / financial plan) ───
export interface CapTableEntry {
  id: string
  kind: 'holder' | 'financing_input' | 'financing_output'
  holder: string
  entityType: string
  category: string
  common: number
  seedPref: number
  optionsFd: number
  warrantsFd: number
  totalBasic: number
  pctBasic: number
  totalFd: number
  pctFd: number
  notes: string
  label: string
  valueText: string
  valueNum: number
  importedAt: string
}

export interface PayrollEntry {
  id: string
  period: string
  employee: string
  payDate: string
  baseSalary: number
  allowance: number
  totalEarnings: number
  incomeTax: number
  residentTax: number
  socialInsurance: number
  totalDeductions: number
  netPay: number
  currency: string
  notes: string
  file: string
  importedAt: string
}

export interface ReimbursementItem {
  date: string
  category: string
  description: string
  from: string
  to: string
  amount: number
  notes: string
}

export interface ReceiptRef {
  /** App uploads carry a direct url; repo receipts carry the repo-relative file path. */
  url?: string
  file?: string
  name: string
  kind: 'image' | 'file'
}

export interface ReimbursementEntry {
  id: string
  claimKey: string
  employee: string
  department: string
  submitted: string
  period: string
  purpose: string
  total: number
  currency: string
  status: string
  items: ReimbursementItem[]
  file: string
  importedAt: string
  /** 'repo' = mirrored from money/reimbursements/**; 'app' = submitted here */
  origin: 'repo' | 'app'
  receipts: ReceiptRef[]
  notes: string
  approvedBy: string
  decidedAt: string
  decisionNote: string
  cashFlowId: string
}

export interface FinancialPlanRow {
  id: string
  kind: 'month' | 'assumption'
  month: string
  mrrUsd: number
  revenueJpy: number
  costOfSales: number
  grossProfit: number
  personnel: number
  statutory: number
  professional: number
  businessOperating: number
  totalOpex: number
  opProfit: number
  vcFunding: number
  interest: number
  netCashFlow: number
  openingCash: number
  name: string
  value: string
  unit: string
  source: string
  status: string
  importedAt: string
}

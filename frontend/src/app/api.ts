// @ts-nocheck
/**
 * CraftOS Command Center — API client
 *
 * Thin wrapper around fetch. Uses the auth bearer token from AuthService.
 * Every domain method returns the JSON body as the typed shape from types.ts.
 */

import { authService } from './services/AuthService'
import type {
  Account,
  Announcement,
  ActivityLogEntry,
  AppSetting,
  Candidate,
  CashFlowEntry,
  CashFlowKind,
  CashFlowSummary,
  ComplianceItem,
  ContentItem,
  DiagramRef,
  Experiment,
  GdriveDataRoomItem,
  GithubIssueList,
  GithubOverview,
  GithubPullList,
  IntegrationStatusItem,
  InvestorUpdate,
  KeyResult,
  KnowledgeDigest,
  KnowledgeQA,
  LLMCostEntry,
  MissionOverview,
  Objective,
  Priority,
  Product,
  ResearchRun,
  ResearchTopic,
  Revenue,
  RoadmapItem,
  SprintItem,
  SyncJob,
  TeamMember,
  Workflow,
  WorkflowRun,
  Loop,
  LoopRun,
  DevCycle,
  CycleItem,
  CompanyOsStatus,
  VisitorMap,
  CompanyDoc,
  CompanyDirEntry,
  CrmRecord,
  CrmPipelineSummary,
  CrmImportResult,
  OpsTask,
  RepoDoc,
  RepoDocKind,
  RepoDocSaved,
  Meeting,
  MeetingSaveBody,
  MeetingSaved,
  MeetingSummary,
  SnsAccount,
  SupportCase,
  CapTableEntry,
  PayrollEntry,
  ReimbursementEntry,
  FinancialPlanRow,
} from './types'
import type { AuthUser, UserRole } from './auth_types'

const BACKEND_URL = (window as any).__CRAFTBOT_BACKEND_URL__ || window.location.origin

async function request<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const opts: RequestInit = { method, headers: {} as Record<string, string> }
  if (body !== undefined) {
    ;(opts.headers as Record<string, string>)['Content-Type'] = 'application/json'
    opts.body = JSON.stringify(body)
  }
  const resp = await authService.authFetch(`${BACKEND_URL}/xapi${path}`, opts)
  if (!resp.ok) {
    let detail = `${resp.status} ${resp.statusText}`
    try {
      const j = await resp.json()
      detail = typeof j.detail === 'string' ? j.detail : detail
    } catch {
      /* ignore */
    }
    throw new Error(detail)
  }
  // Some endpoints return no body — treat as empty
  const ct = resp.headers.get('content-type') || ''
  if (!ct.includes('application/json')) return undefined as unknown as T
  return resp.json() as Promise<T>
}

const get = <T>(path: string) => request<T>('GET', path)
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {})
const put = <T>(path: string, body: unknown) => request<T>('PUT', path, body)
const del = <T>(path: string) => request<T>('DELETE', path)

/** Convert camelCase keys to snake_case for backends with snake-cased Pydantic schemas. */
function toSnake(obj: any): any {
  if (obj == null || typeof obj !== 'object' || Array.isArray(obj)) return obj
  const out: any = {}
  for (const [k, v] of Object.entries(obj)) {
    const snake = k.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase())
    out[snake] = v
  }
  return out
}

export const api = {
  /** Multipart upload for card attachments. Returns {url, name, kind}. */
  uploadFile: async (file: File): Promise<{ url: string; name: string; kind: 'image' | 'file' }> => {
    const fd = new FormData()
    fd.append('file', file)
    const resp = await authService.authFetch(`${BACKEND_URL}/xapi/upload`, { method: 'POST', body: fd })
    if (!resp.ok) {
      let detail = `Upload failed (${resp.status})`
      try {
        const j = await resp.json()
        if (typeof j.detail === 'string') detail = j.detail
      } catch {
        /* ignore */
      }
      throw new Error(detail)
    }
    return resp.json()
  },

  // Mission
  missionOverview: () => get<MissionOverview>('/mission/overview'),

  // Company OS repo sync (git state of <app>/data/company_os)
  companyOsStatus: () => get<CompanyOsStatus>('/company-os/status'),
  companyOsSync: () => post<CompanyOsStatus>('/company-os/sync'),

  // Company OS documents/files (read straight from the repo on disk)
  companyDoc: (path: string) => get<CompanyDoc>(`/company-os/doc?path=${encodeURIComponent(path)}`),
  companyList: (dir: string) => get<{ dir: string; entries: CompanyDirEntry[] }>(`/company-os/list?dir=${encodeURIComponent(dir)}`),

  // Growth > SNS accounts
  listSnsAccounts: () => get<SnsAccount[]>('/sns/accounts'),
  updateSnsAccount: (id: string, body: Record<string, unknown>) => put<SnsAccount[]>(`/sns/accounts/${id}`, body),
  syncSns: () => post<SnsAccount[]>('/sns/sync'),

  // App-authored repo documents (Knowledge > Notes / SOPs)
  listRepoDocs: (kind: RepoDocKind) => get<RepoDoc[]>(`/company-os/repo-docs?kind=${kind}`),
  saveRepoDoc: (body: { kind: RepoDocKind; name?: string; title: string; content: string; meta?: Record<string, string> }) =>
    post<RepoDocSaved>('/company-os/repo-doc', body),
  deleteRepoDoc: (kind: RepoDocKind, name: string) =>
    del(`/company-os/repo-doc?kind=${kind}&name=${encodeURIComponent(name)}`),
  companyAssetUrl: (path: string) => `${BACKEND_URL}/xapi/company-os/asset?path=${encodeURIComponent(path)}`,
  companyTree: (dir = '') =>
    get<{ dir: string; entries: { name: string; isDir: boolean; size: number }[] }>(`/company-os/tree?dir=${encodeURIComponent(dir)}`),
  companyRaw: (path: string) =>
    get<{ path: string; name: string; ext: string; size: number; truncated: boolean; content: string }>(`/company-os/raw?path=${encodeURIComponent(path)}`),
  companyFileUrl: (path: string) => `${BACKEND_URL}/xapi/company-os/download?path=${encodeURIComponent(path)}`,

  // Operations > Meetings (operations/meetings/*.md in the repo's meeting record format)
  listMeetings: () => get<MeetingSummary[]>('/company-os/meetings'),
  getMeeting: (name: string) => get<Meeting>(`/company-os/meeting?name=${encodeURIComponent(name)}`),
  saveMeeting: (body: MeetingSaveBody) => post<MeetingSaved>('/company-os/meeting', body),
  deleteMeeting: (name: string) => del(`/company-os/meeting?name=${encodeURIComponent(name)}`),

  // Relationships (CRM mirror; writes flow back into the Excel workbooks)
  listCrmRecords: (track?: string) => get<CrmRecord[]>(`/crm-records${track ? `?track=${encodeURIComponent(track)}` : ''}`),
  crmPipelineSummary: () => get<CrmPipelineSummary>('/crm/pipeline'),
  crmImport: () => post<CrmImportResult>('/crm/import'),
  updateCrmRecord: (id: string, body: Partial<CrmRecord>) =>
    put<{ record: CrmRecord; changed: number; skipped: string[]; file: string }>(`/crm-records/${id}`, body),
  createCrmRecord: (body: Partial<CrmRecord> & { track: string; allowDuplicate?: boolean }) =>
    post<{ record: CrmRecord; id: string; skipped: string[]; file: string }>('/crm-records', body),

  // Operations metrics / support (support writes flow back into cases.xlsx)
  // Operations > Metrics / KPIs (live; lib_metrics.js). days = range, 0 = all history.
  metricsDashboard: (days: number) => get<any>(`/metrics/dashboard?days=${days}`),
  metricsRefresh: (days: number) => post<any>(`/metrics/refresh?days=${days}`),
  listSupportCases: () => get<SupportCase[]>('/support-cases'),
  createSupportCase: (body: Partial<SupportCase>) =>
    post<{ record: SupportCase; id: string; skipped: string[]; file: string }>('/support-cases', body),
  updateSupportCase: (id: string, body: Partial<SupportCase>) =>
    put<{ record: SupportCase; changed: number; skipped: string[]; file: string }>(`/support-cases/${id}`, body),
  deleteSupportCase: (id: string) => del(`/support-cases/${id}`),

  // Money mirrors
  listCapTable: () => get<CapTableEntry[]>('/cap-table'),
  listPayroll: () => get<PayrollEntry[]>('/payroll'),
  listReimbursements: () => get<ReimbursementEntry[]>('/reimbursements'),
  createReimbursement: (body: {
    purpose: string
    total: number
    currency: string
    submitted?: string
    period?: string
    department?: string
    notes?: string
    receipts?: { url: string; name: string; kind: string }[]
  }) => post<ReimbursementEntry>('/reimbursements', body),
  decideReimbursement: (id: string, decision: 'approved' | 'rejected', note = '') =>
    post<ReimbursementEntry>(`/reimbursements/${id}/decide`, { decision, note }),
  deleteReimbursement: (id: string) => del(`/reimbursements/${id}`),
  listFinancialPlan: () => get<FinancialPlanRow[]>('/financial-plan'),

  // Live visitor map (unique visitor locations from PostHog)
  visitorMap: () => get<VisitorMap>('/mission/visitors'),

  // Announcements
  listAnnouncements: (limit = 7) => get<Announcement[]>(`/announcements?limit=${limit}`),
  // Default to today's date (UTC, matching the backend's mission-overview
  // lookup) so posting again the same day REPLACES today's announcement
  // instead of inserting a duplicate — an empty for_date breaks the
  // replace-by-date upsert and collides with the unique index.
  postAnnouncement: (content: string, forDate = '') =>
    post<Announcement>('/announcements', { content, for_date: forDate || new Date().toISOString().slice(0, 10) }),
  deleteAnnouncement: (id: number) => del(`/announcements/${id}`),

  // Priorities
  listPriorities: () => get<Priority[]>('/priorities'),
  createPriority: (body: Partial<Priority>) => post<Priority>('/priorities', body),
  updatePriority: (id: number, body: Partial<Priority>) => put<Priority>(`/priorities/${id}`, body),
  deletePriority: (id: number) => del(`/priorities/${id}`),

  // Strategy: Objectives
  listObjectives: () => get<Objective[]>('/objectives'),
  createObjective: (body: Partial<Objective>) => post<Objective>('/objectives', body),
  updateObjective: (id: number, body: Partial<Objective>) => put<Objective>(`/objectives/${id}`, body),
  deleteObjective: (id: number) => del(`/objectives/${id}`),

  // Strategy: Key Results
  listKeyResults: () => get<KeyResult[]>('/key-results'),
  createKeyResult: (body: Partial<KeyResult> & { objective_id?: number }) => post<KeyResult>('/key-results', body),
  updateKeyResult: (id: number, body: Partial<KeyResult>) => put<KeyResult>(`/key-results/${id}`, body),
  deleteKeyResult: (id: number) => del(`/key-results/${id}`),

  // Strategy: Roadmap
  listRoadmap: (productId?: number | string) =>
    get<RoadmapItem[]>(`/roadmap${productId != null ? `?product_id=${productId}` : ''}`),
  createRoadmap: (body: Partial<RoadmapItem>) => post<RoadmapItem>('/roadmap', toSnake(body)),
  updateRoadmap: (id: number, body: Partial<RoadmapItem>) => put<RoadmapItem>(`/roadmap/${id}`, toSnake(body)),
  deleteRoadmap: (id: number) => del(`/roadmap/${id}`),

  // Strategy: Diagrams
  listDiagrams: () => get<DiagramRef[]>('/diagrams'),
  createDiagram: (body: Partial<DiagramRef>) => post<DiagramRef>('/diagrams', body),
  updateDiagram: (id: number, body: Partial<DiagramRef>) => put<DiagramRef>(`/diagrams/${id}`, body),
  deleteDiagram: (id: number) => del(`/diagrams/${id}`),

  // People
  listTeamMembers: () => get<TeamMember[]>('/team-members'),
  createTeamMember: (body: Partial<TeamMember>) => post<TeamMember>('/team-members', body),
  updateTeamMember: (id: number, body: Partial<TeamMember>) => put<TeamMember>(`/team-members/${id}`, body),
  deleteTeamMember: (id: number) => del(`/team-members/${id}`),

  listCandidates: () => get<Candidate[]>('/candidates'),
  createCandidate: (body: Partial<Candidate>) => post<Candidate>('/candidates', body),
  updateCandidate: (id: number, body: Partial<Candidate>) => put<Candidate>(`/candidates/${id}`, body),
  deleteCandidate: (id: number) => del(`/candidates/${id}`),

  // Product
  listProducts: () => get<Product[]>('/products'),
  getProduct: (id: number) => get<Product>(`/products/${id}`),
  createProduct: (body: { name: string; description?: string; github_repo?: string }) =>
    post<Product>('/products', body),
  updateProduct: (
    id: number,
    body: {
      name?: string
      description?: string
      github_repo?: string
      roadmap_dividers?: { id: string; label: string; x: number }[]
    },
  ) =>
    put<Product>(`/products/${id}`, body),
  deleteProduct: (id: number) => del(`/products/${id}`),

  productGithubOverview: (id: number) => get<GithubOverview>(`/products/${id}/github/overview`),
  productGithubIssues: (id: number) => get<GithubIssueList>(`/products/${id}/github/issues`),
  productGithubPulls: (id: number) => get<GithubPullList>(`/products/${id}/github/pulls`),
  setGithubIssueState: (productId: number, issueNumber: number, state: 'open' | 'closed') =>
    post(`/products/${productId}/github/issues/${issueNumber}/state`, { state }),

  listSprintItems: (productId?: number) =>
    get<SprintItem[]>(`/sprint-items${productId != null ? `?product_id=${productId}` : ''}`),
  createSprintItem: (body: Partial<SprintItem>) => post<SprintItem>('/sprint-items', body),
  updateSprintItem: (id: number, body: Partial<SprintItem>) => put<SprintItem>(`/sprint-items/${id}`, body),
  deleteSprintItem: (id: number) => del(`/sprint-items/${id}`),

  // Operations todo list (company-wide task board)
  listOpsTasks: (status?: string) =>
    get<OpsTask[]>(`/ops-tasks${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  createOpsTask: (body: Partial<OpsTask>) => post<OpsTask>('/ops-tasks', body),
  updateOpsTask: (id: number, body: Partial<OpsTask>) => put<OpsTask>(`/ops-tasks/${id}`, body),
  deleteOpsTask: (id: number) => del(`/ops-tasks/${id}`),

  listExperiments: (productId?: number) =>
    get<Experiment[]>(`/experiments${productId != null ? `?product_id=${productId}` : ''}`),
  createExperiment: (body: Partial<Experiment>) => post<Experiment>('/experiments', body),
  updateExperiment: (id: number, body: Partial<Experiment>) => put<Experiment>(`/experiments/${id}`, body),
  deleteExperiment: (id: number) => del(`/experiments/${id}`),

  // Growth
  listContent: () => get<ContentItem[]>('/content'),
  repurposeContent: (id: number, channels: string[]) =>
    post<{ created: ContentItem[]; llm: boolean }>(`/content/${id}/repurpose`, { channels }),
  createContent: (body: Partial<ContentItem>) => post<ContentItem>('/content', body),
  updateContent: (id: number, body: Partial<ContentItem>) => put<ContentItem>(`/content/${id}`, body),
  deleteContent: (id: number) => del(`/content/${id}`),

  // Growth — research pipelines
  listResearchTopics: () => get<ResearchTopic[]>('/research/topics'),
  createResearchTopic: (body: { name: string; keywords?: string; notes?: string }) =>
    post<ResearchTopic>('/research/topics', body),
  updateResearchTopic: (id: number, body: { name?: string; keywords?: string; notes?: string }) =>
    put<ResearchTopic>(`/research/topics/${id}`, body),
  deleteResearchTopic: (id: number) => del(`/research/topics/${id}`),
  runResearch: (topicId: number) => post<ResearchRun>(`/research/topics/${topicId}/run`),
  listResearchRuns: (topicId: number) => get<ResearchRun[]>(`/research/topics/${topicId}/runs`),
  promoteResearchRun: (runId: number, body: { title?: string; channel?: string }) =>
    post<ContentItem>(`/research/runs/${runId}/promote`, body),

  // Money
  listAccounts: () => get<Account[]>('/accounts'),
  createAccount: (body: Partial<Account>) => post<Account>('/accounts', body),
  updateAccount: (id: number, body: Partial<Account>) => put<Account>(`/accounts/${id}`, body),
  deleteAccount: (id: number) => del(`/accounts/${id}`),

  listRevenues: () => get<Revenue[]>('/revenues'),

  listLlmCosts: () => get<LLMCostEntry[]>('/llm-costs'),
  createLlmCost: (body: Partial<LLMCostEntry>) => post<LLMCostEntry>('/llm-costs', body),
  updateLlmCost: (id: number, body: Partial<LLMCostEntry>) => put<LLMCostEntry>(`/llm-costs/${id}`, body),
  deleteLlmCost: (id: number) => del(`/llm-costs/${id}`),

  // Cash flow — single source of truth for income / expense / runway
  listCashFlow: (kind?: CashFlowKind) =>
    get<CashFlowEntry[]>(`/cash-flow${kind ? `?kind=${kind}` : ''}`),
  cashFlowSummary: (currency?: 'usd' | 'jpy') =>
    get<CashFlowSummary>(`/cash-flow/summary${currency ? `?currency=${currency}` : ''}`),
  createCashFlow: (body: Partial<CashFlowEntry>) =>
    post<CashFlowEntry>('/cash-flow', toSnake(body)),
  updateCashFlow: (id: number, body: Partial<CashFlowEntry>) =>
    put<CashFlowEntry>(`/cash-flow/${id}`, toSnake(body)),
  deleteCashFlow: (id: number) => del(`/cash-flow/${id}`),

  listInvestorUpdates: () => get<InvestorUpdate[]>('/investor-updates'),
  createInvestorUpdate: (body: Partial<InvestorUpdate>) => post<InvestorUpdate>('/investor-updates', body),
  updateInvestorUpdate: (id: number, body: Partial<InvestorUpdate>) => put<InvestorUpdate>(`/investor-updates/${id}`, body),
  deleteInvestorUpdate: (id: number) => del(`/investor-updates/${id}`),

  // Operations
  listCompliance: () => get<ComplianceItem[]>('/compliance-items'),
  createCompliance: (body: Partial<ComplianceItem>) => post<ComplianceItem>('/compliance-items', body),
  updateCompliance: (id: number, body: Partial<ComplianceItem>) => put<ComplianceItem>(`/compliance-items/${id}`, body),
  deleteCompliance: (id: number) => del(`/compliance-items/${id}`),

  listDataRoom: () => get<GdriveDataRoomItem[]>('/data-room'),

  // Knowledge
  listDigests: () => get<KnowledgeDigest[]>('/digests'),
  createDigest: () => post<KnowledgeDigest>('/digests', { for_date: '' }),
  deleteDigest: (id: number) => del(`/digests/${id}`),

  listQa: () => get<KnowledgeQA[]>('/qa'),
  askQa: (question: string) => post<KnowledgeQA>('/qa', { question }),
  deleteQa: (id: number) => del(`/qa/${id}`),

  // Activity
  listActivity: (
    params: { kind?: string; actor?: string; status?: string; limit?: number } = {},
  ) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => v !== undefined && q.set(k, String(v)))
    const qs = q.toString()
    return get<ActivityLogEntry[]>(`/activity${qs ? `?${qs}` : ''}`)
  },

  // Workflows
  listWorkflows: () => get<Workflow[]>('/workflows'),
  triggerWorkflow: (id: number, inputPayload: Record<string, unknown> = {}) =>
    post<WorkflowRun>(`/workflows/${id}/trigger`, { input_payload: inputPayload }),
  listWorkflowRuns: (params: { status?: string; workflow_key?: string; limit?: number } = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => v !== undefined && q.set(k, String(v)))
    const qs = q.toString()
    return get<WorkflowRun[]>(`/workflow-runs${qs ? `?${qs}` : ''}`)
  },

  // Development cycles (Product > Development Cycle)
  listDevCycles: (productId: number | string) => get<DevCycle[]>(`/dev-cycles?product_id=${productId}`),
  createDevCycle: (body: Partial<DevCycle>) => post<DevCycle>('/dev-cycles', toSnake(body)),
  updateDevCycle: (id: string, body: Partial<DevCycle>) => put<DevCycle>(`/dev-cycles/${id}`, toSnake(body)),
  deleteDevCycle: (id: string) => del(`/dev-cycles/${id}`),
  listCycleItems: (cycleId: string) => get<CycleItem[]>(`/cycle-items?cycle_id=${cycleId}`),
  createCycleItem: (body: Partial<CycleItem>) => post<CycleItem>('/cycle-items', toSnake(body)),
  updateCycleItem: (id: string, body: Partial<CycleItem>) => put<CycleItem>(`/cycle-items/${id}`, toSnake(body)),
  deleteCycleItem: (id: string) => del(`/cycle-items/${id}`),

  // Operating loops (Workflows > Loops)
  listLoops: () => get<Loop[]>('/loops'),
  listLoopRuns: (params: { status?: string; loop_key?: string; limit?: number } = {}) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => v !== undefined && q.set(k, String(v)))
    const qs = q.toString()
    return get<LoopRun[]>(`/loop-runs${qs ? `?${qs}` : ''}`)
  },
  startLoop: (key: string, scope = 'full') => post<LoopRun>(`/loops/${key}/start`, { scope }),
  advanceLoopRun: (id: string) => post<LoopRun>(`/loop-runs/${id}/advance`, {}),
  approveLoopRun: (id: string, decisions: { id: string; decision: string }[]) =>
    post<LoopRun>(`/loop-runs/${id}/approve`, { decisions }),
  cancelLoopRun: (id: string) => post<LoopRun>(`/loop-runs/${id}/cancel`, {}),
  saveLoopLayout: (id: string, layout: Record<string, { x: number; y: number }>) =>
    put<Loop>(`/loops/${id}/layout`, { layout }),
  updateLoopSpec: (key: string, spec: Record<string, unknown>) => put<Loop>(`/loops/${key}/spec`, { spec }),
  createLoop: (spec: Record<string, unknown>) => post<Loop>('/loops', { spec }),

  // Settings
  listSettings: () => get<AppSetting[]>('/settings'),
  upsertSetting: (key: string, value: string, description = '') =>
    post<AppSetting>('/settings', { key, value, description }),
  updateSetting: (id: number, body: { value?: string; description?: string }) =>
    put<AppSetting>(`/settings/${id}`, body),
  deleteSetting: (id: number) => del(`/settings/${id}`),

  listSyncJobs: () => get<SyncJob[]>('/sync-jobs'),
  updateSyncJob: (id: number, body: Partial<SyncJob>) => put<SyncJob>(`/sync-jobs/${id}`, body),

  listIntegrationStatus: () => get<IntegrationStatusItem[]>('/integration-cache'),
  fetchIntegrationStatusLive: () =>
    get<{ bridgeAvailable: boolean; integrations: IntegrationStatusItem[] }>('/integrations/status'),

  // Auth admin
  listUsers: () => get<{ users: AuthUser[] }>('/auth/users').then((r) => r.users),
  listUsernames: () => get<{ usernames: string[] }>('/auth/usernames').then((r) => r.usernames),
  listPendingUsers: () => get<{ users: AuthUser[] }>('/auth/pending').then((r) => r.users),
  approveUser: (id: number, role: UserRole) =>
    post<{ user: AuthUser }>(`/auth/users/${id}/approve`, { role }),
  rejectUser: (id: number) => post(`/auth/users/${id}/reject`),
  setUserRole: (id: number, role: UserRole) => put<{ user: AuthUser }>(`/auth/users/${id}/role`, { role }),
  deactivateUser: (id: number) => del(`/auth/users/${id}`),
}

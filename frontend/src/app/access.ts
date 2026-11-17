// @ts-nocheck
/**
 * Access control — the single source of truth for what each role can do.
 * Mirrors backend/auth_middleware.py exactly:
 *
 *   viewer   — Mission dashboard only, read-only everywhere
 *   editor   — all work pages + basic create/update/delete, no LLM triggers
 *   operator — editor + LLM-powered triggers (research runs, repurposing,
 *              digests, Q&A, workflow runs)
 *   admin    — everything + Money / Operations / Activity / Settings + IAM
 *
 * "pending" users have registered but await admin approval.
 */

import type { AuthUser, UserRole } from './auth_types'
import type { DomainKey } from './types'

export const ROLE_RANK: Record<string, number> = {
  pending: -1,
  viewer: 0,
  editor: 1,
  operator: 2,
  admin: 3,
}

const rank = (user?: AuthUser | null): number => ROLE_RANK[user?.role ?? ''] ?? -1

/** Approved member — may see the Mission dashboard. */
export const canView = (user?: AuthUser | null): boolean => rank(user) >= ROLE_RANK.viewer

/** May create/update/delete regular items (editor and above). */
export const canEdit = (user?: AuthUser | null): boolean => rank(user) >= ROLE_RANK.editor

/** May trigger LLM-powered actions (operator and above). */
export const canLLM = (user?: AuthUser | null): boolean => rank(user) >= ROLE_RANK.operator

export const isAdmin = (user?: AuthUser | null): boolean => rank(user) >= ROLE_RANK.admin

/**
 * May edit a specific team member's profile + free-form page. The app owner
 * (admin) can edit anyone; everyone else can edit only the member whose email
 * matches their own account email. Mirrors people_ext.pb.js on the backend.
 */
export const canEditMember = (
  user: AuthUser | null | undefined,
  member: { email?: string } | null | undefined,
): boolean => {
  if (isAdmin(user)) return true
  const ue = (user?.email || '').trim().toLowerCase()
  const me = (member?.email || '').trim().toLowerCase()
  return ue !== '' && me !== '' && ue === me
}

/** Minimum role required to see each page. */
export const DOMAIN_MIN_ROLE: Record<DomainKey, UserRole> = {
  mission: 'viewer',
  strategy: 'editor',
  people: 'editor',
  product: 'editor',
  growth: 'editor',
  relationships: 'editor',
  knowledge: 'editor',
  workflows: 'editor',
  money: 'admin',
  operations: 'admin',
  activity: 'admin',
  settings: 'admin',
}

export const canAccessDomain = (user: AuthUser | null | undefined, domain: DomainKey): boolean =>
  rank(user) >= (ROLE_RANK[DOMAIN_MIN_ROLE[domain] ?? 'admin'] ?? 3)

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  viewer: 'Sees the Mission dashboard only. Cannot edit or trigger anything.',
  editor: 'Works across all pages with full create/edit/delete, but cannot trigger LLM-powered actions.',
  operator: 'Editor plus LLM triggers (research runs, repurposing, digests, workflows). No admin pages.',
  admin: 'Everything, plus Money, Operations, Activity, Settings, join approvals and role management.',
  pending: 'Awaiting admin approval — no access yet.',
}

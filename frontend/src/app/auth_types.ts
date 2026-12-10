// @ts-nocheck
/**
 * Auth TypeScript interfaces.
 *
 * Copy this file into your project's frontend/ directory.
 */

export type UserRole = 'admin' | 'operator' | 'editor' | 'viewer' | 'investor' | 'pending'

export interface AuthUser {
  id: number
  email: string
  username: string
  role: UserRole
  isActive: boolean
  createdAt: string
  /** Last visit (ISO), null when the account has never signed in. */
  lastSeen?: string | null
  /** When the account's unused setup link expires (admin list only). */
  linkExpiresAt?: string | null
}

export interface AuthState {
  user: AuthUser | null
  token: string | null
  isAuthenticated: boolean
  loading: boolean
}

export interface SetupLink {
  token: string
  expiresAt: string
  /** "/#/setup/<token>": append to the app's address. */
  path: string
}

export interface LoginResponse {
  user: AuthUser
  token: string
}

export interface MembershipInfo {
  id: number
  userId: number
  resourceType: string
  resourceId: number
  role: string
  joinedAt: string
  user: AuthUser | null
}

export interface InviteInfo {
  id: number
  code: string
  resourceType: string
  resourceId: number
  defaultRole: string
  isActive: boolean
  maxUses: number | null
  useCount: number
  createdAt: string
}

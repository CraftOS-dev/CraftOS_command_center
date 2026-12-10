// @ts-nocheck
/**
 * Auth Service — handles login, registration, token storage, and authenticated requests.
 *
 * Copy this file into your project's frontend/services/ directory.
 *
 * Usage:
 *   import { authService } from './services/AuthService'
 *   await authService.login('email@example.com', 'password')
 *   const user = await authService.getMe()
 *   authService.logout()
 */

import type { AuthUser, LoginResponse, MembershipInfo, InviteInfo } from '../auth_types'

const TOKEN_KEY = 'auth_token'

class AuthService {
  private backendUrl: string

  constructor() {
    this.backendUrl = (window as any).__CRAFTBOT_BACKEND_URL__ || window.location.origin
  }

  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY)
  }

  private setToken(token: string): void {
    localStorage.setItem(TOKEN_KEY, token)
  }

  private clearToken(): void {
    localStorage.removeItem(TOKEN_KEY)
  }

  isAuthenticated(): boolean {
    return !!this.getToken()
  }

  /**
   * Make an authenticated fetch request. Automatically adds the Bearer token.
   */
  async authFetch(url: string, options: RequestInit = {}): Promise<Response> {
    const token = this.getToken()
    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string> || {}),
    }
    // Never force a JSON content-type on FormData uploads: the browser must set
    // `multipart/form-data; boundary=…` itself, or PocketBase rejects the request
    // ("request Content-Type isn't multipart/form-data"). Only default to JSON
    // when the caller hasn't set a content-type and the body isn't FormData.
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData
    if (!isFormData && !headers['Content-Type'] && !headers['content-type']) {
      headers['Content-Type'] = 'application/json'
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }
    return fetch(url, { ...options, headers })
  }

  async register(email: string, username: string, password: string): Promise<LoginResponse> {
    const resp = await fetch(`${this.backendUrl}/xapi/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, username, password }),
    })
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ detail: 'Registration failed' }))
      throw new Error(err.detail || 'Registration failed')
    }
    const data: LoginResponse = await resp.json()
    this.setToken(data.token)
    return data
  }

  async login(email: string, password: string): Promise<LoginResponse> {
    const resp = await fetch(`${this.backendUrl}/xapi/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ detail: 'Login failed' }))
      throw new Error(err.detail || 'Invalid email or password')
    }
    const data: LoginResponse = await resp.json()
    this.setToken(data.token)
    return data
  }

  async getMe(): Promise<AuthUser | null> {
    const token = this.getToken()
    if (!token) return null
    try {
      const resp = await this.authFetch(`${this.backendUrl}/xapi/auth/me`)
      if (!resp.ok) {
        this.clearToken()
        return null
      }
      const data = await resp.json()
      return data.user
    } catch {
      this.clearToken()
      return null
    }
  }

  logout(): void {
    this.clearToken()
    // Clears the file cookie (images and downloads); the session token is local.
    fetch(`${this.backendUrl}/xapi/auth/logout`, { method: 'POST' }).catch(() => {})
  }

  // ── One-time setup links (invites and password resets) ─────────

  /** Who a setup link is for; throws with the reason when it cannot be used. */
  async setupInfo(token: string): Promise<{ email: string; username: string; role: string; expiresAt: string }> {
    const resp = await fetch(`${this.backendUrl}/xapi/auth/setup?token=${encodeURIComponent(token)}`)
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(data.detail || 'This link cannot be used')
    return data
  }

  /** Sets the password through a setup link and signs in. */
  async completeSetup(token: string, password: string, username?: string): Promise<LoginResponse> {
    const resp = await fetch(`${this.backendUrl}/xapi/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password, username }),
    })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) throw new Error(data.detail || 'Could not set the password')
    this.setToken(data.token)
    return data
  }

  // ── Profile ──────────────────────────────────────────────────

  async updateProfile(updates: { username?: string; email?: string }): Promise<AuthUser> {
    const resp = await this.authFetch(`${this.backendUrl}/xapi/auth/me`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    })
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ detail: 'Update failed' }))
      throw new Error(err.detail || 'Update failed')
    }
    return (await resp.json()).user
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const resp = await this.authFetch(`${this.backendUrl}/xapi/auth/me/password`, {
      method: 'PUT',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    })
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ detail: 'Password change failed' }))
      throw new Error(err.detail || 'Password change failed')
    }
  }

  // ── Membership ───────────────────────────────────────────────

  async getMembers(resourceType: string, resourceId: number): Promise<MembershipInfo[]> {
    const resp = await this.authFetch(`${this.backendUrl}/xapi/auth/members/${resourceType}/${resourceId}`)
    if (!resp.ok) return []
    return (await resp.json()).members || []
  }

  async addMember(resourceType: string, resourceId: number, userId: number, role = 'member'): Promise<MembershipInfo> {
    const resp = await this.authFetch(`${this.backendUrl}/xapi/auth/members/${resourceType}/${resourceId}`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId, role }),
    })
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ detail: 'Failed to add member' }))
      throw new Error(err.detail || 'Failed to add member')
    }
    return (await resp.json()).membership
  }

  async removeMember(resourceType: string, resourceId: number, userId: number): Promise<void> {
    const resp = await this.authFetch(`${this.backendUrl}/xapi/auth/members/${resourceType}/${resourceId}/${userId}`, {
      method: 'DELETE',
    })
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ detail: 'Failed to remove member' }))
      throw new Error(err.detail || 'Failed to remove member')
    }
  }

  // ── Invites ──────────────────────────────────────────────────

  async createInvite(resourceType: string, resourceId: number, defaultRole = 'member', maxUses?: number): Promise<InviteInfo> {
    const resp = await this.authFetch(`${this.backendUrl}/xapi/auth/invites`, {
      method: 'POST',
      body: JSON.stringify({ resource_type: resourceType, resource_id: resourceId, default_role: defaultRole, max_uses: maxUses }),
    })
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ detail: 'Failed to create invite' }))
      throw new Error(err.detail || 'Failed to create invite')
    }
    return (await resp.json()).invite
  }

  async acceptInvite(code: string): Promise<MembershipInfo> {
    const resp = await this.authFetch(`${this.backendUrl}/xapi/auth/invites/${code}/accept`, {
      method: 'POST',
    })
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ detail: 'Failed to accept invite' }))
      throw new Error(err.detail || 'Failed to accept invite')
    }
    return (await resp.json()).membership
  }
}

export const authService = new AuthService()

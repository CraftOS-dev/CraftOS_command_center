// @ts-nocheck
/**
 * Auth Provider — React context for authentication state.
 *
 * Copy this file into your project's frontend/components/auth/ directory.
 *
 * Usage in App.tsx:
 *   import { AuthProvider, useAuth } from './components/auth/AuthProvider'
 *
 *   function App() {
 *     return (
 *       <AuthProvider>
 *         <AppContent />
 *       </AuthProvider>
 *     )
 *   }
 *
 *   function AppContent() {
 *     const { user, isAuthenticated, logout } = useAuth()
 *     if (!isAuthenticated) return <LoginPage />
 *     return <MainView />
 *   }
 */

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react'
import type { AuthState } from '../../auth_types'
import { authService } from '../../services/AuthService'
import { clearViewCache } from '../../services/queryCache'
import { uiCapture } from '../../services/UICapture'
import { isTeam } from '../../access'

interface AuthContextValue extends AuthState {
  login: (email: string, password: string) => Promise<void>
  completeSetup: (token: string, password: string, username?: string) => Promise<void>
  register: (email: string, username: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>')
  return ctx
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    token: authService.getToken(),
    isAuthenticated: false,
    loading: true,
  })

  // Validate the stored session on mount. Every person signs in: the app's
  // framework authMode only describes the agent's access, never a person's.
  useEffect(() => {
    authService.getMe().then((user) => {
      setState({
        user,
        token: authService.getToken(),
        isAuthenticated: !!user,
        loading: false,
      })
    })
  }, [])

  // The UI snapshot the agent reads is a team member's screen: investors and
  // signed-out visitors never send one.
  useEffect(() => {
    uiCapture.setEnabled(isTeam(state.user))
  }, [state.user])

  const login = useCallback(async (email: string, password: string) => {
    const { user, token } = await authService.login(email, password)
    setState({ user, token, isAuthenticated: true, loading: false })
  }, [])

  const completeSetup = useCallback(async (token: string, password: string, username?: string) => {
    clearViewCache()
    const { user, token: session } = await authService.completeSetup(token, password, username)
    setState({ user, token: session, isAuthenticated: true, loading: false })
  }, [])

  const register = useCallback(async (email: string, username: string, password: string) => {
    const { user, token } = await authService.register(email, username, password)
    setState({ user, token, isAuthenticated: true, loading: false })
  }, [])

  const logout = useCallback(() => {
    authService.logout()
    clearViewCache()
    setState({ user: null, token: null, isAuthenticated: false, loading: false })
  }, [])

  return (
    <AuthContext.Provider value={{ ...state, login, completeSetup, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

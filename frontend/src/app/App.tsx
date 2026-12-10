// @ts-nocheck
import { useEffect, useState } from 'react'
import { ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'

// V1 design system (bespoke CSS vars + style packs) — ported verbatim.
import './styles/global.css'
import './styles/themes.css'

import { uiCapture } from './services/UICapture'
import { ConfirmHost } from './components/common/confirm'
import { AuthProvider, useAuth } from './components/auth/AuthProvider'
import { PresentationProvider } from './presentation'
import { InvestorModeProvider, useInvestorMode } from './investorMode'
import { canAccessDomain, isInvestor } from './access'
import { LoginPage } from './components/auth/LoginPage'
import { RegisterPage } from './components/auth/RegisterPage'
import { SetupPage } from './components/auth/SetupPage'
import { MainView } from './components/MainView'
import { InvestorShell } from './components/InvestorShell'
import { InvestorModeShell } from './components/domains/InvestorView'

/** The token of a one-time setup link (#/setup/<token>), or ''. */
const setupTokenFromHash = () => {
  const m = /^#\/setup\/([A-Za-z0-9]+)/.exec(window.location.hash)
  return m ? m[1] : ''
}

function PendingApproval() {
  const { user, logout } = useAuth()
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        minHeight: '100vh',
        background: 'var(--bg-primary)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-sans)',
        padding: 24,
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 22, fontWeight: 700 }}>Waiting for approval</div>
      <div style={{ color: 'var(--text-secondary)', maxWidth: 420, lineHeight: 1.6 }}>
        Your account (<strong>{user?.email}</strong>) is registered and waiting for an administrator
        to approve it. Refresh this page once it has been approved.
      </div>
      <button
        onClick={logout}
        style={{
          marginTop: 8,
          padding: '8px 18px',
          background: 'transparent',
          border: '1px solid var(--border-primary)',
          color: 'var(--text-secondary)',
          fontFamily: 'var(--font-sans)',
          cursor: 'pointer',
        }}
      >
        Log out
      </button>
    </div>
  )
}

function AuthGate() {
  const { isAuthenticated, loading, user } = useAuth()
  const { on: investorMode } = useInvestorMode()
  const [page, setPage] = useState<'login' | 'register'>('login')
  const [setupToken, setSetupToken] = useState(setupTokenFromHash)

  useEffect(() => {
    const onHash = () => setSetupToken(setupTokenFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    uiCapture.registerComponent('App', { initialized: true, componentName: 'App' })
    return () => uiCapture.unregisterComponent('App')
  }, [])

  if (loading) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          background: 'var(--bg-primary)',
          color: 'var(--text-secondary)',
          fontFamily: 'var(--font-sans)',
        }}
      >
        Loading CraftOS Command Center…
      </div>
    )
  }

  // A one-time setup link (invite or password reset) opens its page first.
  if (setupToken) {
    return (
      <SetupPage
        token={setupToken}
        onDone={() => {
          window.location.hash = '#/mission'
          setSetupToken('')
        }}
      />
    )
  }

  if (!isAuthenticated) {
    return page === 'login' ? (
      <LoginPage onSwitchToRegister={() => setPage('register')} />
    ) : (
      <RegisterPage onSwitchToLogin={() => setPage('login')} />
    )
  }

  if (user?.role === 'pending') {
    return <PendingApproval />
  }

  // Investor accounts: Mission, Strategy and the Investor dashboard only.
  if (isInvestor(user)) return <InvestorShell />

  // Investor mode: the whole app is the Investor dashboard (investorMode.tsx).
  if (investorMode && canAccessDomain(user, 'investor')) return <InvestorModeShell />

  return <MainView />
}

const backendBase = (window as any).__CRAFTBOT_BACKEND_URL__ || window.location.origin
uiCapture.initialize(`${backendBase}/xapi`, true, 2000)

function App() {
  return (
    <AuthProvider>
      <PresentationProvider>
      <InvestorModeProvider>
      <div className="app">
        <AuthGate />
        <ToastContainer
          position="top-right"
          autoClose={3000}
          hideProgressBar={false}
          newestOnTop
          closeOnClick
          pauseOnHover
          theme="colored"
        />
        <ConfirmHost />
      </div>
      </InvestorModeProvider>
      </PresentationProvider>
    </AuthProvider>
  )
}

export default App
// V2 system main.tsx imports the named export.
export { App }

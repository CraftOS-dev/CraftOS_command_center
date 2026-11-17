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
import { LoginPage } from './components/auth/LoginPage'
import { RegisterPage } from './components/auth/RegisterPage'
import { MainView } from './components/MainView'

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
      <div style={{ fontSize: 22, fontWeight: 700 }}>Almost in.</div>
      <div style={{ color: 'var(--text-secondary)', maxWidth: 420, lineHeight: 1.6 }}>
        Your account (<strong>{user?.email}</strong>) is registered and waiting for an admin to
        approve it. Ping your admin, then refresh this page.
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
  const [page, setPage] = useState<'login' | 'register'>('login')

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

  return <MainView />
}

const backendBase = (window as any).__CRAFTBOT_BACKEND_URL__ || window.location.origin
uiCapture.initialize(`${backendBase}/xapi`, true, 2000)

function App() {
  return (
    <AuthProvider>
      <PresentationProvider>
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
      </PresentationProvider>
    </AuthProvider>
  )
}

export default App
// V2 system main.tsx imports the named export.
export { App }

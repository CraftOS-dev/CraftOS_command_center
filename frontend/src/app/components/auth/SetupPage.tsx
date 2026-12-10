// @ts-nocheck
/**
 * Setup page: where a one-time link (#/setup/<token>) lands. An invited person
 * sets their name and password here; the same link resets a forgotten
 * password. On success the person is signed in and the link stops working.
 */

import { useEffect, useState } from 'react'
import { Button } from '../ui'
import { useAuth } from './AuthProvider'
import { AuthLayout, AuthSwitchLink, FormField } from './AuthLayout'
import { authService } from '../../services/AuthService'
import { ROLE_LABELS } from '../../access'

export function SetupPage({ token, onDone }: { token: string; onDone: () => void }) {
  const { completeSetup } = useAuth()
  const [info, setInfo] = useState<{ email: string; username: string; role: string } | null>(null)
  const [linkError, setLinkError] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    authService
      .setupInfo(token)
      .then((i) => {
        setInfo(i)
        setName(i.username || '')
      })
      .catch((e) => setLinkError(e?.message || 'This link cannot be used.'))
  }, [token])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (password.length < 8) return setError('Use at least 8 characters for the password.')
    if (password !== confirmPw) return setError('The two passwords do not match.')
    setSaving(true)
    try {
      await completeSetup(token, password, name.trim() || undefined)
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set the password')
    } finally {
      setSaving(false)
    }
  }

  const toSignIn = <AuthSwitchLink text="Already have a password?" linkText="Sign in" onClick={onDone} />

  if (linkError) {
    return (
      <AuthLayout title="Link not valid" error={linkError} footer={toSignIn}>
        <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
          Setup links work once and expire after 7 days. Ask the person who invited you for a new link.
        </p>
      </AuthLayout>
    )
  }

  if (!info) {
    return (
      <AuthLayout title="Set up your account">
        <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-muted)', margin: 0, textAlign: 'center' }}>Checking the link…</p>
      </AuthLayout>
    )
  }

  const roleLabel = ROLE_LABELS[info.role] || info.role
  return (
    <AuthLayout title="Set up your account" error={error} footer={toSignIn}>
      <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-secondary)', lineHeight: 1.6, margin: '0 0 var(--space-4)' }}>
        {info.role === 'investor'
          ? 'You have been invited as an investor. Choose a password to open the Mission, Strategy and Investor dashboards.'
          : `Choose a password for your ${roleLabel} account.`}
      </p>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <FormField label="Email" value={info.email} onChange={() => {}} readOnly />
        <FormField label="Name" value={name} onChange={setName} placeholder="Your name" required />
        <FormField label="Password" type="password" value={password} onChange={setPassword} placeholder="At least 8 characters" required />
        <FormField label="Confirm password" type="password" value={confirmPw} onChange={setConfirmPw} placeholder="Type it again" required />
        <Button type="submit" variant="primary" fullWidth loading={saving}>
          Set password and sign in
        </Button>
      </form>
    </AuthLayout>
  )
}

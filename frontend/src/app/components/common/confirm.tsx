// @ts-nocheck
/**
 * Promise-based confirmation modal — replaces native window.confirm().
 * Usage (inside an async handler):
 *   if (!(await confirm(`Delete "${x}"?`))) return
 *   // or with options:
 *   if (!(await confirm({ title: 'Delete product', message: '…', confirmLabel: 'Delete' }))) return
 *
 * <ConfirmHost/> is mounted once at the app root (App.tsx). The imperative
 * confirm() call routes a request to it and resolves with the user's choice.
 */
import { useEffect, useState } from 'react'
import { Button, Modal } from '../ui'

let deliver = null

export function confirm(opts) {
  const o = typeof opts === 'string' ? { message: opts } : opts || { message: 'Are you sure?' }
  return new Promise((resolve) => {
    // Fallback to native confirm only if the host somehow isn't mounted.
    if (!deliver) {
      resolve(window.confirm(o.message))
      return
    }
    deliver({ ...o, resolve })
  })
}

export function ConfirmHost() {
  const [req, setReq] = useState(null)

  useEffect(() => {
    deliver = (r) => setReq(r)
    return () => {
      deliver = null
    }
  }, [])

  const done = (result) => {
    if (req && req.resolve) req.resolve(result)
    setReq(null)
  }

  const danger = req ? req.danger !== false : true

  return (
    <Modal
      open={!!req}
      onClose={() => done(false)}
      title={(req && req.title) || 'Please confirm'}
      size="sm"
      footer={
        <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end', width: '100%' }}>
          <Button variant="secondary" size="sm" onClick={() => done(false)}>
            {(req && req.cancelLabel) || 'Cancel'}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} size="sm" onClick={() => done(true)}>
            {(req && req.confirmLabel) || 'Confirm'}
          </Button>
        </div>
      }
    >
      <div
        style={{
          color: 'var(--text-secondary)',
          fontSize: 'var(--font-size-sm)',
          lineHeight: 1.6,
          whiteSpace: 'pre-wrap',
        }}
      >
        {(req && req.message) || ''}
      </div>
    </Modal>
  )
}

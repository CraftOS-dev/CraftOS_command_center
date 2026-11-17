// @ts-nocheck
/**
 * Detail / form dialog used across every domain.
 *
 * Renders as a centered modal on desktop (scaleIn, sharp corners, floating-
 * block styling) and a bottom sheet on mobile. Kept under the SlidePanel name
 * so the dozens of existing consumers keep working unchanged — only the
 * presentation moved from a right-side drawer to a modal.
 */

import { ReactNode, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { FiX } from 'react-icons/fi'

import { useBackdropClose } from '../../hooks/useBackdropClose'
import { useViewport } from '../../hooks/useViewport'

interface SlidePanelProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  subtitle?: string
  width?: number
  footer?: ReactNode
  children: ReactNode
}

export function SlidePanel({ open, onClose, title, subtitle, width = 520, footer, children }: SlidePanelProps) {
  const { bucket } = useViewport()
  const isMobile = bucket === 'mobile'
  const backdrop = useBackdropClose(onClose)

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div
      role="presentation"
      {...backdrop}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        background: 'var(--overlay-color)',
        animation: 'fadeIn 180ms var(--ease-standard)',
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        padding: isMobile ? 0 : 'var(--space-4)',
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: isMobile ? '100%' : `min(${width}px, 92vw)`,
          maxHeight: isMobile ? '92vh' : '85vh',
          background: 'var(--bg-secondary)',
          borderRadius: 0,
          border: '1px solid var(--border-primary)',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          animation: isMobile
            ? 'slideUp 280ms var(--ease-out-expo)'
            : 'scaleIn 220ms var(--ease-out-expo)',
        }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 'var(--space-3)',
            padding: 'var(--space-4) var(--space-5)',
            borderBottom: '1px solid var(--border-primary)',
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2
              style={{
                margin: 0,
                fontSize: 'var(--font-size-lg)',
                fontWeight: 700,
                color: 'var(--text-primary)',
                lineHeight: 1.3,
                wordBreak: 'break-word',
              }}
            >
              {title}
            </h2>
            {subtitle && (
              <p
                style={{
                  margin: '4px 0 0',
                  fontSize: 'var(--font-size-sm)',
                  color: 'var(--text-secondary)',
                }}
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              padding: 6,
              borderRadius: 0,
              display: 'inline-flex',
            }}
          >
            <FiX size={18} />
          </button>
        </header>

        <div style={{ flex: 1, overflowY: 'auto', padding: 'var(--space-5)' }}>{children}</div>

        {footer && (
          <footer
            style={{
              borderTop: '1px solid var(--border-primary)',
              padding: 'var(--space-3) var(--space-5)',
              background: 'var(--bg-secondary)',
              display: 'flex',
              gap: 'var(--space-2)',
              justifyContent: 'flex-end',
              flexWrap: 'wrap',
            }}
          >
            {footer}
          </footer>
        )}
      </aside>
    </div>,
    document.body,
  )
}

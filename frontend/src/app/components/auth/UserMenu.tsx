// @ts-nocheck
/**
 * User Menu — avatar + dropdown.
 *
 * The dropdown auto-flips above or below the button depending on which side
 * has more room, and uses `position: fixed` so it can escape sidebars with
 * `overflow: hidden`. Closes on outside click or Escape.
 */

import { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react'
import { FiChevronDown, FiLogOut, FiUser } from 'react-icons/fi'

import { useAuth } from './AuthProvider'
import { Badge } from '../ui'

export function UserMenu({ collapsed = false }: { collapsed?: boolean }) {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ top: number; left: number; openUpward: boolean }>({ top: 0, left: 0, openUpward: false })

  const updatePosition = useCallback(() => {
    if (!btnRef.current) return
    const r = btnRef.current.getBoundingClientRect()
    const menuH = 130 // approximate; flips based on available room
    const menuW = 240
    const spaceBelow = window.innerHeight - r.bottom
    const openUpward = spaceBelow < menuH + 16
    const top = openUpward ? r.top - menuH - 6 : r.bottom + 6
    // Clamp horizontally so the menu doesn't bleed off the right edge
    const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, r.left))
    setPosition({ top, left, openUpward })
  }, [])

  useLayoutEffect(() => {
    if (open) updatePosition()
  }, [open, updatePosition])

  useEffect(() => {
    if (!open) return
    const onScroll = () => updatePosition()
    const onResize = () => updatePosition()
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open, updatePosition])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node | null
      if (!t) return
      if (wrapRef.current?.contains(t)) return
      if (menuRef.current?.contains(t)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!user) return null

  const initial = user.username?.charAt(0).toUpperCase() || '?'

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-block', width: collapsed ? 'auto' : '100%' }}>
      <button
        ref={btnRef}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={collapsed ? `${user.username} (${user.role})` : undefined}
        title={collapsed ? `${user.username} (${user.role})` : undefined}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'flex-start',
          gap: 'var(--space-2)',
          width: collapsed ? 'auto' : '100%',
          background: open ? 'var(--bg-tertiary)' : 'var(--bg-tertiary)',
          border: '1px solid var(--border-primary)',
          borderRadius: 'var(--radius-md)',
          padding: collapsed ? 5 : '6px 10px',
          cursor: 'pointer',
          fontSize: 'var(--font-size-sm)',
          color: 'var(--text-primary)',
          fontFamily: 'inherit',
          textAlign: 'left',
        }}
      >
        <div
          style={{
            width: 26,
            height: 26,
            borderRadius: '50%',
            background: 'var(--color-primary)',
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          {initial}
        </div>
        {/* Collapsed rail: the avatar alone (name + role move to the tooltip). */}
        {!collapsed && (
          <>
            <div style={{ flex: 1, minWidth: 0, lineHeight: 1.15 }}>
              <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user.username}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {user.role}
              </div>
            </div>
            <FiChevronDown
              size={14}
              style={{
                flexShrink: 0,
                color: 'var(--text-muted)',
                transition: 'transform var(--transition-fast)',
                transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
              }}
            />
          </>
        )}
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          style={{
            position: 'fixed',
            top: position.top,
            left: position.left,
            width: 240,
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-primary)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-lg)',
            zIndex: 1000,
            overflow: 'hidden',
            animation: position.openUpward ? 'fadeIn 0.12s ease-out' : 'slideUp 0.12s ease-out',
          }}
        >
          <div
            style={{
              padding: '12px 14px',
              borderBottom: '1px solid var(--border-primary)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <FiUser size={14} style={{ color: 'var(--text-muted)' }} />
              <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600 }}>{user.username}</div>
            </div>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginBottom: 6 }}>
              {user.email}
            </div>
            <Badge variant={user.role === 'admin' ? 'primary' : user.role === 'operator' ? 'info' : user.role === 'editor' ? 'success' : 'default'} size="sm">
              {user.role}
            </Badge>
          </div>
          <button
            role="menuitem"
            onClick={() => {
              logout()
              setOpen(false)
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              width: '100%',
              textAlign: 'left',
              padding: '10px 14px',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              fontSize: 'var(--font-size-sm)',
              color: 'var(--color-error)',
              fontFamily: 'inherit',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-tertiary)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'none')}
          >
            <FiLogOut size={14} /> Sign out
          </button>
        </div>
      )}
    </div>
  )
}

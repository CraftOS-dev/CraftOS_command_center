// @ts-nocheck
/**
 * Tiny "Saved" inline flash used after a successful inline save (per-field).
 * Mirrors the newsletter-tool TemplateEditor pattern.
 */

import { FiCheck } from 'react-icons/fi'

export function SavedFlash({ visible }: { visible: boolean }) {
  if (!visible) return null
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        color: 'var(--color-success)',
        fontSize: 'var(--font-size-xs)',
        animation: 'fadeIn 0.15s ease-out',
      }}
    >
      <FiCheck size={12} /> Saved
    </span>
  )
}

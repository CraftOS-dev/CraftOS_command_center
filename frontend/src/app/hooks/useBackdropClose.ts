// @ts-nocheck
import { useRef } from 'react'

/**
 * Handlers for a dialog backdrop that close only on a real click ON the
 * backdrop: the press and the release must both land on the backdrop element
 * itself. When a press and its release land on different elements (a text
 * selection or drag that overshoots the dialog edge, in either direction),
 * browsers dispatch the `click` to their common ancestor, which is the
 * backdrop, so checking the click target alone would close the dialog.
 *
 * Spread onto the backdrop element: <div {...useBackdropClose(onClose)} />
 */
export function useBackdropClose(onClose: () => void) {
  const pressedOnBackdrop = useRef(false)
  const releasedOnBackdrop = useRef(false)
  return {
    onPointerDown: (e) => {
      pressedOnBackdrop.current = e.target === e.currentTarget
      releasedOnBackdrop.current = false
    },
    onPointerUp: (e) => {
      releasedOnBackdrop.current = e.target === e.currentTarget
    },
    onClick: (e) => {
      const onBackdrop = pressedOnBackdrop.current && releasedOnBackdrop.current && e.target === e.currentTarget
      pressedOnBackdrop.current = false
      releasedOnBackdrop.current = false
      if (onBackdrop) onClose()
    },
  }
}

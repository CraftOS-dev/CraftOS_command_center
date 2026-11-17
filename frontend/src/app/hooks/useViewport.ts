// @ts-nocheck
import { useEffect, useState } from 'react'

export type ViewportBucket = 'mobile' | 'tablet' | 'desktop'

export function bucketFor(width: number): ViewportBucket {
  if (width < 768) return 'mobile'
  if (width < 1280) return 'tablet'
  return 'desktop'
}

/** Tracks `window.innerWidth` with a `resize` listener. SSR-safe defaults to desktop. */
export function useViewport() {
  const [width, setWidth] = useState<number>(
    typeof window === 'undefined' ? 1440 : window.innerWidth,
  )

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  return { width, bucket: bucketFor(width) }
}

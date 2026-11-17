// @ts-nocheck
/**
 * Globe — rotating dot-matrix earth on canvas, no external libs.
 *
 * Real continents: the landmass is a pre-generated equal-density dot grid
 * (Natural Earth 110m coastlines, see landDots.ts) projected orthographically
 * onto a slowly spinning sphere. Marker dots highlight visitor origins —
 * placeholders today, Google Analytics data later via the `markers` prop.
 */

import { useEffect, useRef } from 'react'

import { LAND_DOTS } from './landDots'

export interface GlobeMarker {
  lat: number
  lon: number
  label?: string
  weight?: number // relative size, 1 = default
}

// Placeholder origins until Google Analytics wiring lands
export const PLACEHOLDER_MARKERS: GlobeMarker[] = [
  { lat: 37.77, lon: -122.42, label: 'San Francisco' },
  { lat: 40.71, lon: -74.01, label: 'New York' },
  { lat: 51.5, lon: -0.12, label: 'London' },
  { lat: 52.52, lon: 13.4, label: 'Berlin' },
  { lat: 35.68, lon: 139.69, label: 'Tokyo' },
  { lat: 1.35, lon: 103.82, label: 'Singapore' },
  { lat: -33.87, lon: 151.21, label: 'Sydney' },
  { lat: -23.55, lon: -46.63, label: 'São Paulo' },
  { lat: 12.97, lon: 77.59, label: 'Bangalore' },
]

const DEG = Math.PI / 180
const TILT = 16 * DEG

// Precompute unit-sphere coordinates for every land dot (lat/lon pairs)
const LAND_XYZ: Float64Array = (() => {
  const n = LAND_DOTS.length / 2
  const out = new Float64Array(n * 3)
  for (let i = 0; i < n; i++) {
    const lat = LAND_DOTS[i * 2] * DEG
    const lon = LAND_DOTS[i * 2 + 1] * DEG
    out[i * 3] = Math.cos(lat) * Math.sin(lon)
    out[i * 3 + 1] = Math.sin(lat)
    out[i * 3 + 2] = Math.cos(lat) * Math.cos(lon)
  }
  return out
})()

function cssVar(el: Element, name: string, fallback: string): string {
  const v = getComputedStyle(el).getPropertyValue(name).trim()
  return v || fallback
}

export function Globe({
  size = 360,
  markers = PLACEHOLDER_MARKERS,
}: {
  size?: number
  markers?: GlobeMarker[]
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The spin angle and marker positions live in refs, so a parent re-render
  // or a data refresh (new `markers` array) never restarts the animation and
  // the globe keeps turning through full revolutions.
  const rotRef = useRef(0)
  const markersRef = useRef<{ x: number; y: number; z: number; weight: number }[]>([])
  const redrawRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    markersRef.current = markers.map((m) => {
      const lat = m.lat * DEG
      const lon = m.lon * DEG
      return {
        x: Math.cos(lat) * Math.sin(lon),
        y: Math.sin(lat),
        z: Math.cos(lat) * Math.cos(lon),
        weight: m.weight ?? 1,
      }
    })
    redrawRef.current?.()
  }, [markers])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    canvas.width = size * dpr
    canvas.height = size * dpr

    const cx = (size * dpr) / 2
    const cy = (size * dpr) / 2
    const R = (size / 2 - 8) * dpr

    const cosT = Math.cos(TILT)
    const sinT = Math.sin(TILT)

    let raf = 0
    const draw = (rot: number) => {
      const ink = cssVar(canvas, '--text-primary', '#ECEAE4')
      const rim = cssVar(canvas, '--border-secondary', '#2A2824')
      const oceanFill = cssVar(canvas, '--bg-tertiary', '#282622')
      const accent = cssVar(canvas, '--color-primary', '#FF4F18')

      const sinR = Math.sin(rot)
      const cosR = Math.cos(rot)

      ctx.clearRect(0, 0, size * dpr, size * dpr)

      // Ocean disc + rim
      ctx.beginPath()
      ctx.arc(cx, cy, R, 0, Math.PI * 2)
      ctx.fillStyle = oceanFill
      ctx.globalAlpha = 0.55
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.lineWidth = 1.25 * dpr
      ctx.strokeStyle = rim
      ctx.stroke()

      // Land dots (front hemisphere only, depth-faded)
      ctx.fillStyle = ink
      const n = LAND_XYZ.length / 3
      for (let i = 0; i < n; i++) {
        const x0 = LAND_XYZ[i * 3]
        const y0 = LAND_XYZ[i * 3 + 1]
        const z0 = LAND_XYZ[i * 3 + 2]
        // rotate around Y axis
        const x1 = x0 * cosR + z0 * sinR
        const z1 = -x0 * sinR + z0 * cosR
        // tilt around X axis
        const y2 = y0 * cosT - z1 * sinT
        const z2 = y0 * sinT + z1 * cosT
        if (z2 <= 0) continue
        const px = cx + R * x1
        const py = cy - R * y2
        const r = (0.85 + z2 * 0.75) * dpr
        ctx.globalAlpha = 0.35 + z2 * 0.65
        ctx.beginPath()
        ctx.arc(px, py, r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1

      // Visitor markers
      for (const m of markersRef.current) {
        const x1 = m.x * cosR + m.z * sinR
        const z1 = -m.x * sinR + m.z * cosR
        const y2 = m.y * cosT - z1 * sinT
        const z2 = m.y * sinT + z1 * cosT
        if (z2 <= 0.02) continue
        const px = cx + R * x1
        const py = cy - R * y2
        const r = 3.2 * m.weight * dpr
        ctx.fillStyle = accent
        ctx.globalAlpha = 0.22
        ctx.beginPath()
        ctx.arc(px, py, r + 3.5 * dpr, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
        ctx.beginPath()
        ctx.arc(px, py, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      // Static frame showing the Atlantic-Americas face; redrawn when the
      // markers change since there is no animation loop to pick them up.
      redrawRef.current = () => draw(0.6)
      draw(0.6)
      return () => {
        redrawRef.current = null
      }
    }

    let last = performance.now()
    const tick = (now: number) => {
      // Clamp the step so returning to a background tab doesn't lurch.
      const dt = Math.min(now - last, 100)
      last = now
      rotRef.current = (rotRef.current + dt * 0.00009) % (Math.PI * 2) // one revolution ≈ 70s
      draw(rotRef.current)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [size])

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label="Rotating globe showing visitor origins"
      style={{ width: size, height: size, display: 'block', maxWidth: '100%' }}
    />
  )
}

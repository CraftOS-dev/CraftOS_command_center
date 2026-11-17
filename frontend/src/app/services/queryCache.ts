// @ts-nocheck
/**
 * queryCache — tiny TTL cache + in-flight deduplication for slow requests
 * (GitHub proxy calls). Tab switches within the TTL resolve instantly from
 * memory; concurrent mounts share one request instead of stampeding.
 *
 * Mutations must call invalidateCache(prefix) so the next read refetches.
 *
 * Also useCachedState (below): view state that survives navigation.
 */

import { useCallback, useState } from 'react'

interface Entry {
  data: unknown
  time: number
  inflight?: Promise<unknown>
}

const cache = new Map<string, Entry>()

export function cached<T>(key: string, fetcher: () => Promise<T>, ttlMs = 60_000): Promise<T> {
  const e = cache.get(key)
  if (e && e.data !== undefined && Date.now() - e.time < ttlMs) {
    return Promise.resolve(e.data as T)
  }
  if (e?.inflight) return e.inflight as Promise<T>

  const p = fetcher().then((d) => {
    cache.set(key, { data: d, time: Date.now() })
    return d
  })
  cache.set(key, { data: e?.data, time: e?.time ?? 0, inflight: p })
  p.catch(() => {
    // Failed request: drop the inflight marker so the next attempt retries,
    // but keep any previously cached data.
    const cur = cache.get(key)
    if (cur?.inflight === p) cache.set(key, { data: cur.data, time: cur.time })
  })
  return p
}

/** Drop every cached entry whose key starts with `prefix`. */
export function invalidateCache(prefix: string) {
  for (const key of Array.from(cache.keys())) {
    if (key.startsWith(prefix)) cache.delete(key)
  }
}

// ────────────────────────────────────────────────────────────────────────────
// View state that survives navigation (stale-while-revalidate)
//
// useCachedState(key, initial) is useState whose value outlives the view: it
// starts from the last value stored under `key` (memory first, then
// localStorage, so a reload of the app frame keeps it too) and every update
// writes through. A view keeps its usual load(): the last data renders at
// once, the fetch runs behind it and replaces it when it lands.
// ────────────────────────────────────────────────────────────────────────────

const VIEW_PREFIX = 'ccc-view:'
// Bump when a cached shape changes, so old entries are ignored.
const VIEW_VERSION = 1
const VIEW_MAX_BYTES = 1_500_000
const views = new Map<string, unknown>()

function readStored(key: string): unknown {
  if (views.has(key)) return views.get(key)
  try {
    const raw = localStorage.getItem(VIEW_PREFIX + key)
    if (!raw) return undefined
    const env = JSON.parse(raw)
    if (!env || env.v !== VIEW_VERSION) return undefined
    views.set(key, env.d)
    return env.d
  } catch {
    return undefined
  }
}

function writeStored(key: string, value: unknown) {
  views.set(key, value)
  let raw: string
  try {
    raw = JSON.stringify({ v: VIEW_VERSION, t: Date.now(), d: value })
  } catch {
    return
  }
  if (raw.length > VIEW_MAX_BYTES) return
  try {
    localStorage.setItem(VIEW_PREFIX + key, raw)
  } catch {
    // Storage full: drop the oldest cached views and try once more.
    try {
      const mine = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (!k || !k.startsWith(VIEW_PREFIX)) continue
        let t = 0
        try {
          t = JSON.parse(localStorage.getItem(k) || '{}').t || 0
        } catch {
          /* unreadable: oldest */
        }
        mine.push([k, t])
      }
      mine.sort((a, b) => a[1] - b[1])
      for (const [k] of mine.slice(0, Math.ceil(mine.length / 2))) localStorage.removeItem(k)
      localStorage.setItem(VIEW_PREFIX + key, raw)
    } catch {
      /* memory copy still serves this session */
    }
  }
}

/** Forget every cached view (memory and localStorage), e.g. on logout. */
export function clearViewCache() {
  views.clear()
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k && k.startsWith(VIEW_PREFIX)) localStorage.removeItem(k)
    }
  } catch {
    /* storage unavailable */
  }
}

export function useCachedState<T>(key: string | null, initial: T): [T, (next: T | ((prev: T) => T)) => void] {
  const read = (k: string | null): T => {
    const v = k ? readStored(k) : undefined
    return v === undefined ? initial : (v as T)
  }
  const [state, setState] = useState(() => ({ key, value: read(key) }))
  let current = state
  if (state.key !== key) {
    // The view switched to another record (e.g. another product): show that
    // record's last data straight away.
    current = { key, value: read(key) }
    setState(current)
  }
  const set = useCallback((next: T | ((prev: T) => T)) => {
    setState((prev) => {
      const value = typeof next === 'function' ? (next as (p: T) => T)(prev.value) : next
      if (prev.key) writeStored(prev.key, value)
      return { key: prev.key, value }
    })
  }, [])
  return [current.value, set]
}

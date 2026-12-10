// @ts-nocheck
/**
 * NodeGraph — interactive DAG editor (pan, zoom, drag nodes, drag-to-connect, edge delete).
 *
 * Implementation notes:
 *  - Pure SVG (no canvas, no portals). The whole world lives inside a single
 *    `<g transform="matrix(...)">` so pan/zoom is a single matrix update.
 *  - Drag state lives in a ref + DOM mousemove handler so we don't re-render
 *    on every mouse event. We rerender only when the *target* (node pos /
 *    pending edge) changes.
 *  - Edges are bezier curves between right-edge of parent and left-edge of
 *    child. The middle of the curve is approximated for the delete affordance.
 *  - Connect flow: hover/select a node → "+" port appears on its right edge;
 *    drag the port onto another node to set a prerequisite (parent → child).
 *    There is deliberately no button-driven connect mode — the port drag is
 *    the single way to link.
 *  - Double-click empty canvas → onAddAt(world coords).
 *  - Selection is a set (selectedIds). Click selects one node; Shift or
 *    Ctrl/Cmd click adds or removes one; left-drag on empty canvas draws a
 *    selection box (with Shift/Ctrl it adds to the selection). Dragging any
 *    selected node moves the whole selection.
 *  - Right- or middle-drag pans, from anywhere on the canvas; wheel zooms.
 *  - Delete key → onDeleteSelected (the host deletes every selected node).
 */

import { ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  FiMaximize,
  FiMaximize2,
  FiMinimize,
  FiMinus,
  FiPlus,
  FiRotateCcw,
  FiTrash2,
  FiZap,
} from 'react-icons/fi'

import { Button } from '../ui'

export interface GraphNode {
  id: number
  x: number
  y: number
  parentIds: number[]
}

/** Vertical draggable divider (e.g. a work-week boundary) at a world X. */
export interface GraphDivider {
  id: string
  label: string
  x: number
}

export interface NodeRenderProps<T> {
  node: T
  width: number
  height: number
  selected: boolean
  hover: boolean
}

interface NodeGraphProps<T extends GraphNode> {
  nodes: T[]
  /** Selected node ids. */
  selectedIds: number[]
  /** Render node content (positioned with `width`/`height`; you control the inside). */
  renderNode: (props: NodeRenderProps<T>) => ReactNode
  /** Stroke colour for edges entering this child. Default = primary. */
  edgeColor?: (parent: T, child: T) => string
  /** Single node update. Called once on mouseup, not on every frame. */
  onMove: (id: number, x: number, y: number) => void
  /** Add child→parent prerequisite. (parentId is the source of the edge.) */
  onConnect: (parentId: number, childId: number) => void
  /** Remove a prerequisite link. */
  onDisconnect: (parentId: number, childId: number) => void
  /** The whole next selection. */
  onSelect: (ids: number[]) => void
  /** Double-click empty canvas → fires with world coords. */
  onAddAt?: (x: number, y: number) => void
  /** Optional auto-layout (computed by the host since it knows the schema). */
  onAutoLayout?: () => void
  /** Triggered on Delete key when a node is selected. */
  onDeleteSelected?: () => void
  /** Override node size. Default 200×80. */
  nodeWidth?: number
  nodeHeight?: number
  /** Canvas height in px. */
  height?: number
  canEdit?: boolean
  /** Vertical dividers (drag to move, double-click label to rename, × to delete). */
  dividers?: GraphDivider[]
  /** Fired with the full next divider list after any move/rename/delete. */
  onDividersChange?: (next: GraphDivider[]) => void
  /** What a node is called in the UI ("milestone", "feature", …). */
  entityLabel?: string
  /** Name shown in the full-screen bar, e.g. "Roadmap". */
  title?: string
  /** Controls repeated in the full-screen bar (filters, "Add work week"), since
   *  the page header they normally sit in is covered. */
  headerActions?: ReactNode
}

export function NodeGraph<T extends GraphNode>(props: NodeGraphProps<T>) {
  const {
    nodes,
    selectedIds,
    renderNode,
    edgeColor,
    onMove,
    onConnect,
    onDisconnect,
    onSelect,
    onAddAt,
    onAutoLayout,
    onDeleteSelected,
    nodeWidth = 220,
    nodeHeight = 88,
    height: baseHeight = 640,
    canEdit = true,
    dividers,
    onDividersChange,
    entityLabel = 'milestone',
    title,
    headerActions,
  } = props

  // Full screen: the canvas moves into a window-filling layer (rendered into
  // <body>, under side panels and dialogs) and, where the browser allows it,
  // the page goes truly full screen. The canvas then fills the layer's area.
  const [full, setFull] = useState(false)
  const [areaH, setAreaH] = useState(0)
  const areaRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const nativeFull = useRef(false)
  const height = full && areaH > 0 ? areaH : baseHeight

  const svgRef = useRef<SVGSVGElement>(null)

  // Viewport: scale + translate. Apply as matrix transform on the world <g>.
  const [view, setView] = useState({ tx: 60, ty: 60, scale: 1 })

  // Local node positions during a drag so we don't fire onMove on every frame.
  const [localPos, setLocalPos] = useState<Record<number, { x: number; y: number }>>({})

  // Pending in-progress edge during connect (source id + current mouse in world).
  const [pending, setPending] = useState<{ fromId: number; wx: number; wy: number } | null>(null)
  const [hoverNodeId, setHoverNodeId] = useState<number | null>(null)
  // Selection box while dragging on empty canvas (screen coords) and the
  // selection it builds on (Shift/Ctrl adds to it).
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number; base: number[] } | null>(null)
  const selSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const selRef = useRef(selectedIds)
  selRef.current = selectedIds
  const [hoverEdge, setHoverEdge] = useState<{ parent: number; child: number } | null>(null)

  // Divider drag position (world x) + inline rename state
  const [localDivX, setLocalDivX] = useState<Record<string, number>>({})
  const [hoverDividerId, setHoverDividerId] = useState<string | null>(null)
  const [renamingDividerId, setRenamingDividerId] = useState<string | null>(null)
  const [dividerDraft, setDividerDraft] = useState('')

  // ── Drag state in a ref (no re-render storm) ───────────────────────────
  type DragState =
    | { kind: 'pan'; startMx: number; startMy: number; startTx: number; startTy: number }
    | {
        kind: 'node'
        id: number
        // Every node that moves with it, and where each one started. Ids
        // keep their own type (record ids are strings).
        starts: { id: number; x: number; y: number }[]
        startMx: number
        startMy: number
        moved: boolean
        // Shift/Ctrl was held, and whether the node was already selected.
        toggle: boolean
        wasSelected: boolean
      }
    | { kind: 'box'; sx0: number; sy0: number; base: number[]; moved: boolean }
    | { kind: 'edge'; fromId: number }
    | { kind: 'divider'; id: string; startMx: number; startX: number; moved: boolean }
    | { kind: 'minimap' }
    | { kind: null }
  const drag = useRef<DragState>({ kind: null })

  // Refs mirroring hot-path state/props so the window-level drag listeners can
  // be registered once. Re-binding them per frame (old approach) dropped
  // mouseup events mid-drag and made dragging feel glitchy.
  const viewRef = useRef(view)
  viewRef.current = view
  const localPosRef = useRef(localPos)
  localPosRef.current = localPos
  const nodesRef = useRef(nodes)
  nodesRef.current = nodes
  const cbRef = useRef({ onMove, onConnect, onSelect, onDividersChange })
  cbRef.current = { onMove, onConnect, onSelect, onDividersChange }
  const dividersRef = useRef(dividers)
  dividersRef.current = dividers
  const localDivXRef = useRef(localDivX)
  localDivXRef.current = localDivX

  // ── coord helpers ────────────────────────────────────────────────────
  const toWorld = useCallback(
    (sx: number, sy: number) => ({ x: (sx - view.tx) / view.scale, y: (sy - view.ty) / view.scale }),
    [view],
  )
  const screenFromEvent = (e: MouseEvent | React.MouseEvent) => {
    const rect = svgRef.current?.getBoundingClientRect()
    return { sx: e.clientX - (rect?.left ?? 0), sy: e.clientY - (rect?.top ?? 0) }
  }
  const nodePos = (n: T): { x: number; y: number } => localPos[n.id] || { x: n.x, y: n.y }

  // ── minimap ───────────────────────────────────────────────────────────
  const MM_W = 280
  const MM_H = 130
  const mmSvgRef = useRef<SVGSVGElement>(null)
  const mm = useMemo(() => {
    if (nodes.length === 0) return null
    const ps = nodes.map((n) => localPos[n.id] || { x: n.x, y: n.y })
    const pad = 60
    const minX = Math.min(...ps.map((p) => p.x)) - pad
    const minY = Math.min(...ps.map((p) => p.y)) - pad
    const maxX = Math.max(...ps.map((p) => p.x)) + nodeWidth + pad
    const maxY = Math.max(...ps.map((p) => p.y)) + nodeHeight + pad
    const w = maxX - minX
    const h = maxY - minY
    const scale = Math.min(MM_W / w, MM_H / h)
    return {
      minX,
      minY,
      scale,
      ox: (MM_W - w * scale) / 2,
      oy: (MM_H - h * scale) / 2,
    }
  }, [nodes, localPos, nodeWidth, nodeHeight])
  const mmRef = useRef(mm)
  mmRef.current = mm

  const centerViewOnMinimapPoint = useCallback((clientX: number, clientY: number) => {
    const m = mmRef.current
    const rect = mmSvgRef.current?.getBoundingClientRect()
    const svgRect = svgRef.current?.getBoundingClientRect()
    if (!m || !rect || !svgRect) return
    const wx = (clientX - rect.left - m.ox) / m.scale + m.minX
    const wy = (clientY - rect.top - m.oy) / m.scale + m.minY
    setView((v) => ({ ...v, tx: svgRect.width / 2 - wx * v.scale, ty: svgRect.height / 2 - wy * v.scale }))
  }, [])

  const onMinimapDown = (e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    if (e.button !== 0) return
    centerViewOnMinimapPoint(e.clientX, e.clientY)
    drag.current = { kind: 'minimap' }
  }

  // ── wheel zoom (non-passive listener so we can preventDefault) ───────
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      const factor = Math.exp(-e.deltaY * 0.0012)
      setView((v) => {
        const newScale = clamp(v.scale * factor, 0.15, 3.0)
        const wx = (sx - v.tx) / v.scale
        const wy = (sy - v.ty) / v.scale
        return { scale: newScale, tx: sx - wx * newScale, ty: sy - wy * newScale }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
    // The canvas element is recreated when it moves in or out of full screen.
  }, [full])

  // ── global mouse listeners for drag (registered once; state via refs) ──
  useEffect(() => {
    const worldFromClient = (clientX: number, clientY: number) => {
      const rect = svgRef.current?.getBoundingClientRect()
      const sx = clientX - (rect?.left ?? 0)
      const sy = clientY - (rect?.top ?? 0)
      const v = viewRef.current
      return { x: (sx - v.tx) / v.scale, y: (sy - v.ty) / v.scale }
    }
    const onMove_ = (e: MouseEvent) => {
      const d = drag.current
      // The mouseup never arrived (released outside the window): cancel the
      // gesture instead of leaving a dangling pending edge / stuck drag.
      if (d.kind !== null && e.buttons === 0) {
        drag.current = { kind: null }
        setPending(null)
        setBox(null)
        return
      }
      if (d.kind === 'pan') {
        const dx = e.clientX - d.startMx
        const dy = e.clientY - d.startMy
        setView((v) => ({ ...v, tx: d.startTx + dx, ty: d.startTy + dy }))
        return
      }
      if (d.kind === 'node') {
        if (!d.starts.length) return // read-only: clicks select, nothing moves
        const scale = viewRef.current.scale
        const dxScreen = e.clientX - d.startMx
        const dyScreen = e.clientY - d.startMy
        // 5px screen-space dead zone: below it the gesture is a click, and the
        // node must not shift at all.
        if (!d.moved && Math.hypot(dxScreen, dyScreen) <= 5) return
        d.moved = true
        const next: Record<number, { x: number; y: number }> = {}
        for (const s of d.starts) next[s.id] = { x: s.x + dxScreen / scale, y: s.y + dyScreen / scale }
        setLocalPos((p) => ({ ...p, ...next }))
        return
      }
      if (d.kind === 'box') {
        const rect = svgRef.current?.getBoundingClientRect()
        const sx = e.clientX - (rect?.left ?? 0)
        const sy = e.clientY - (rect?.top ?? 0)
        if (!d.moved && Math.hypot(sx - d.sx0, sy - d.sy0) <= 3) return
        d.moved = true
        setBox({ x0: d.sx0, y0: d.sy0, x1: sx, y1: sy, base: d.base })
        return
      }
      if (d.kind === 'edge') {
        const w = worldFromClient(e.clientX, e.clientY)
        setPending({ fromId: d.fromId, wx: w.x, wy: w.y })
        return
      }
      if (d.kind === 'divider') {
        const scale = viewRef.current.scale
        const dxScreen = e.clientX - d.startMx
        if (!d.moved && Math.abs(dxScreen) <= 3) return
        d.moved = true
        setLocalDivX((p) => ({ ...p, [d.id]: d.startX + dxScreen / scale }))
        return
      }
      if (d.kind === 'minimap') {
        centerViewOnMinimapPoint(e.clientX, e.clientY)
      }
    }
    const onUp = (e: MouseEvent) => {
      const d = drag.current
      drag.current = { kind: null }
      setPending(null)
      if (d.kind === 'node') {
        if (d.moved) {
          for (const s of d.starts) {
            const pos = localPosRef.current[s.id]
            if (pos) cbRef.current.onMove(s.id, pos.x, pos.y)
          }
        } else if (d.toggle) {
          // Shift/Ctrl click: a node that was already selected leaves the
          // selection (one that was not joined it on mousedown).
          if (d.wasSelected) cbRef.current.onSelect(selRef.current.filter((x) => x !== d.id))
        } else {
          // Plain click: select only this one (never opens anything)
          cbRef.current.onSelect([d.id])
        }
        return
      }
      if (d.kind === 'box') {
        setBox(null)
        if (!d.moved) {
          // A click on empty canvas clears the selection; with Shift/Ctrl
          // (base = the selection) it keeps it.
          if (!d.base.length) cbRef.current.onSelect([])
          return
        }
        const rect = svgRef.current?.getBoundingClientRect()
        const ids = idsInScreenBox(d.sx0, d.sy0, e.clientX - (rect?.left ?? 0), e.clientY - (rect?.top ?? 0))
        cbRef.current.onSelect(Array.from(new Set([...d.base, ...ids])))
        return
      }
      if (d.kind === 'edge') {
        const w = worldFromClient(e.clientX, e.clientY)
        const currentNodes = nodesRef.current
        const positioned = currentNodes.map((n) => {
          const p = localPosRef.current[n.id] || { x: n.x, y: n.y }
          return { ...n, x: p.x, y: p.y }
        })
        const target = findNodeAt(positioned, w.x, w.y, nodeWidth, nodeHeight)
        if (target && target.id !== d.fromId && !target.parentIds.includes(d.fromId)) {
          cbRef.current.onConnect(d.fromId, target.id)
        }
        return
      }
      if (d.kind === 'divider' && d.moved) {
        const x = localDivXRef.current[d.id]
        const list = dividersRef.current
        if (x !== undefined && list && cbRef.current.onDividersChange) {
          cbRef.current.onDividersChange(list.map((dd) => (dd.id === d.id ? { ...dd, x } : dd)))
        }
      }
    }
    const onBlur = () => {
      drag.current = { kind: null }
      setPending(null)
      setBox(null)
    }
    window.addEventListener('mousemove', onMove_)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('mousemove', onMove_)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [nodeWidth, nodeHeight, centerViewOnMinimapPoint])

  // ── keyboard ─────────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selRef.current.length) onSelect([])
        setPending(null)
        setBox(null)
        drag.current = { kind: null }
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0 && canEdit) {
        // Don't fire when typing in inputs
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA') return
        onDeleteSelected?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedIds, onSelect, onDeleteSelected, canEdit])

  // Drop selected ids whose node is gone (deleted, or hidden by a filter), so
  // Delete can never reach a node that is not on screen.
  useEffect(() => {
    const present = new Set(nodes.map((n) => n.id))
    const kept = selRef.current.filter((id) => present.has(id))
    if (kept.length !== selRef.current.length) onSelect(kept)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes])

  // Reset localPos when nodes prop changes (e.g. after API reload)
  useEffect(() => {
    setLocalPos({})
  }, [nodes])
  useEffect(() => {
    setLocalDivX({})
  }, [dividers])

  // Fit-to-view on first paint when nodes change shape significantly
  const didInitialFit = useRef(false)
  useLayoutEffect(() => {
    if (didInitialFit.current || nodes.length === 0) return
    didInitialFit.current = true
    fitToView()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes.length])

  const fitToView = useCallback(() => {
    if (nodes.length === 0 || !svgRef.current) return
    const positions = nodes.map((n) => nodePos(n))
    const minX = Math.min(...positions.map((p) => p.x))
    const minY = Math.min(...positions.map((p) => p.y))
    const maxX = Math.max(...positions.map((p) => p.x)) + nodeWidth
    const maxY = Math.max(...positions.map((p) => p.y)) + nodeHeight
    const w = Math.max(1, maxX - minX)
    const h = Math.max(1, maxY - minY)
    const rect = svgRef.current.getBoundingClientRect()
    const pad = 50
    const scale = clamp(Math.min((rect.width - pad * 2) / w, (rect.height - pad * 2) / h), 0.15, 1.2)
    setView({
      scale,
      tx: (rect.width - w * scale) / 2 - minX * scale,
      ty: (rect.height - h * scale) / 2 - minY * scale,
    })
  }, [nodes, nodeWidth, nodeHeight, nodePos])

  // ── full screen ──────────────────────────────────────────────────────
  // Entering fits the whole graph to the new size (re-fitting while the
  // browser finishes growing the window); leaving restores the old view.
  const viewBeforeFull = useRef(view)
  const fitUntil = useRef(0)
  const enterFull = () => {
    viewBeforeFull.current = view
    fitUntil.current = Date.now() + 1000
    setFull(true)
    const root = document.documentElement
    if (document.fullscreenEnabled && !document.fullscreenElement && root.requestFullscreen) {
      root
        .requestFullscreen()
        .then(() => {
          nativeFull.current = true
        })
        .catch(() => {
          /* not allowed here (e.g. an embedding frame): the layer still fills the window */
        })
    }
  }
  const exitFull = () => {
    const wasNative = nativeFull.current
    nativeFull.current = false
    setFull(false)
    setAreaH(0)
    setView(viewBeforeFull.current)
    if (wasNative && document.fullscreenElement) document.exitFullscreen().catch(() => {})
  }
  const exitRef = useRef(exitFull)
  exitRef.current = exitFull

  useLayoutEffect(() => {
    if (!full) return
    const el = areaRef.current
    if (!el) return
    const measure = () => setAreaH(Math.floor(el.getBoundingClientRect().height))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [full])

  useEffect(() => {
    if (full && areaH > 0 && Date.now() < fitUntil.current) requestAnimationFrame(() => fitToView())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full, areaH])

  useEffect(() => {
    if (!full) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || nativeFull.current) return
      const t = e.target as HTMLElement | null
      if (t?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      // A side panel or dialog open on top owns Escape.
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'))
      if (dialogs.some((d) => d !== layerRef.current)) return
      exitRef.current()
    }
    // The browser's own Escape (or F11) left native full screen: leave ours too.
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && nativeFull.current) exitRef.current()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
    }
  }, [full])

  // Whether a screen point is over any visible node (used to differentiate
  // "click empty canvas" from "click a node" without relying on event.target).
  const screenHitsNode = useCallback(
    (sx: number, sy: number): T | null => {
      const w = toWorld(sx, sy)
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i]
        const p = nodePos(n)
        if (w.x >= p.x && w.x <= p.x + nodeWidth && w.y >= p.y && w.y <= p.y + nodeHeight) return n
      }
      return null
    },
    [nodes, nodeWidth, nodeHeight, nodePos, toWorld],
  )

  // ── canvas mousedown (box select, right/middle pan, double-click add) ──
  const isPanButton = (e: React.MouseEvent) => e.button === 1 || e.button === 2
  const startPan = (e: React.MouseEvent) => {
    e.preventDefault() // also stops the browser's middle-click autoscroll
    e.stopPropagation()
    drag.current = { kind: 'pan', startMx: e.clientX, startMy: e.clientY, startTx: view.tx, startTy: view.ty }
  }
  const onCanvasDown = (e: React.MouseEvent) => {
    if (isPanButton(e)) return startPan(e)
    if (e.button !== 0) return
    e.preventDefault()
    const { sx, sy } = screenFromEvent(e)
    if (screenHitsNode(sx, sy)) return // node handler picks it up
    const additive = e.shiftKey || e.ctrlKey || e.metaKey
    drag.current = { kind: 'box', sx0: sx, sy0: sy, base: additive ? selectedIds : [], moved: false }
  }
  // Nodes touching a screen-space rectangle.
  const idsInScreenBox = (ax: number, ay: number, bx: number, by: number): number[] => {
    const v = viewRef.current
    const x0 = (Math.min(ax, bx) - v.tx) / v.scale
    const x1 = (Math.max(ax, bx) - v.tx) / v.scale
    const y0 = (Math.min(ay, by) - v.ty) / v.scale
    const y1 = (Math.max(ay, by) - v.ty) / v.scale
    return nodesRef.current
      .filter((n) => {
        const p = localPosRef.current[n.id] || { x: n.x, y: n.y }
        return p.x <= x1 && p.x + nodeWidth >= x0 && p.y <= y1 && p.y + nodeHeight >= y0
      })
      .map((n) => n.id)
  }
  const onCanvasDblClick = (e: React.MouseEvent) => {
    if (!canEdit || !onAddAt) return
    const { sx, sy } = screenFromEvent(e)
    if (screenHitsNode(sx, sy)) return // double-clicked a node, ignore
    const w = toWorld(sx, sy)
    onAddAt(w.x - nodeWidth / 2, w.y - nodeHeight / 2)
  }

  // ── node interactions ────────────────────────────────────────────────
  const onNodeDown = (e: React.MouseEvent, n: T) => {
    if (isPanButton(e)) return startPan(e)
    e.stopPropagation()
    e.preventDefault()
    if (e.button !== 0) return
    const toggle = e.shiftKey || e.ctrlKey || e.metaKey
    const wasSelected = selSet.has(n.id)
    // The nodes this gesture moves: the selection when grabbing a selected
    // node, otherwise this node (joining the selection with Shift/Ctrl).
    let moving: number[]
    if (wasSelected) moving = selectedIds
    else if (toggle) {
      moving = [...selectedIds, n.id]
      onSelect(moving)
    } else {
      moving = [n.id]
      onSelect(moving)
    }
    const starts = canEdit ? nodes.filter((node) => moving.includes(node.id)).map((node) => ({ id: node.id, ...nodePos(node) })) : []
    drag.current = { kind: 'node', id: n.id, starts, startMx: e.clientX, startMy: e.clientY, moved: false, toggle, wasSelected }
  }
  const onPortDown = (e: React.MouseEvent, n: T) => {
    if (isPanButton(e)) return startPan(e)
    e.stopPropagation()
    e.preventDefault()
    if (!canEdit || e.button !== 0) return
    const { sx, sy } = screenFromEvent(e)
    const w = toWorld(sx, sy)
    drag.current = { kind: 'edge', fromId: n.id }
    setPending({ fromId: n.id, wx: w.x, wy: w.y })
  }

  // ── divider interactions ─────────────────────────────────────────────
  const divX = (d: GraphDivider) => localDivX[d.id] ?? d.x
  const onDividerDown = (e: React.MouseEvent, d: GraphDivider) => {
    if (isPanButton(e)) return startPan(e)
    e.stopPropagation()
    e.preventDefault()
    if (!canEdit || !onDividersChange || e.button !== 0) return
    drag.current = { kind: 'divider', id: d.id, startMx: e.clientX, startX: divX(d), moved: false }
  }
  const startDividerRename = (d: GraphDivider) => {
    if (!canEdit || !onDividersChange) return
    setRenamingDividerId(d.id)
    setDividerDraft(d.label)
  }
  const commitDividerRename = () => {
    const id = renamingDividerId
    setRenamingDividerId(null)
    if (!id || !dividers || !onDividersChange) return
    const label = dividerDraft.trim()
    if (!label) return
    onDividersChange(dividers.map((d) => (d.id === id ? { ...d, label } : d)))
  }
  const deleteDivider = (d: GraphDivider) => {
    if (!dividers || !onDividersChange) return
    onDividersChange(dividers.filter((x) => x.id !== d.id))
  }

  // ── compute edges ────────────────────────────────────────────────────
  const edges = useMemo(() => {
    const idMap = new Map(nodes.map((n) => [n.id, n]))
    const list: { parent: T; child: T }[] = []
    nodes.forEach((child) => {
      child.parentIds.forEach((pid) => {
        const parent = idMap.get(pid)
        if (parent) list.push({ parent, child })
      })
    })
    return list
  }, [nodes])

  // The selection as drawn: while a box is being dragged, its live result.
  const shownSel = useMemo(
    () => (box ? new Set([...box.base, ...idsInScreenBox(box.x0, box.y0, box.x1, box.y1)]) : selSet),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [box, selSet, nodes, localPos, view],
  )

  // Pending edge curve from source's right port to current mouse
  const pendingNode = pending ? nodes.find((n) => n.id === pending.fromId) : null

  const canvas = (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height,
        border: full ? 'none' : '1px solid var(--border-primary)',
        borderRadius: full ? 0 : 'var(--radius-lg)',
        overflow: 'hidden',
        background: 'var(--bg-secondary)',
        userSelect: 'none',
      }}
      // Right-drag pans, so the browser menu stays away (except in text fields).
      onContextMenu={(e) => {
        if (!(e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable="true"]')) e.preventDefault()
      }}
    >
      {/* Toolbar */}
      <div
        style={{
          position: 'absolute',
          top: 8,
          left: 8,
          right: 8,
          zIndex: 5,
          display: 'flex',
          gap: 4,
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
        }}
      >
        {/* Left cluster: edit actions. Always visible so users can see what
            exists; disabled (with a tooltip) when the current role can't edit. */}
        <div
          style={{
            display: 'flex',
            gap: 4,
            padding: 4,
            background: 'var(--bg-primary)',
            border: '1px solid var(--border-primary)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <Button
            size="sm"
            icon={<FiPlus size={13} />}
            disabled={!canEdit || !onAddAt}
            title={canEdit ? `Add a new ${entityLabel} at the centre of the canvas` : 'Read-only: your role cannot edit'}
            onClick={() => {
              if (!canEdit || !onAddAt) return
              const r = svgRef.current?.getBoundingClientRect()
              if (!r) return
              const w = toWorld(r.width / 2, r.height / 2)
              onAddAt(w.x - nodeWidth / 2, w.y - nodeHeight / 2)
            }}
          >
            Add {entityLabel}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<FiTrash2 size={13} />}
            disabled={!canEdit || selectedIds.length === 0 || !onDeleteSelected}
            title={
              !canEdit
                ? 'Read-only'
                : selectedIds.length === 0
                ? `Select a ${entityLabel} to delete`
                : selectedIds.length === 1
                ? `Delete the selected ${entityLabel}`
                : `Delete the ${selectedIds.length} selected ${entityLabel}s`
            }
            onClick={() => {
              if (canEdit && selectedIds.length > 0) onDeleteSelected?.()
            }}
          >
            {selectedIds.length > 1 ? `Delete ${selectedIds.length}` : 'Delete'}
          </Button>
          {!canEdit && (
            <span
              style={{
                alignSelf: 'center',
                padding: '0 8px',
                fontSize: 11,
                color: 'var(--text-muted)',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: 0.6,
              }}
            >
              read-only
            </span>
          )}
        </div>

        {/* Right cluster: view controls */}
        <div
          style={{
            display: 'flex',
            gap: 4,
            padding: 4,
            background: 'var(--bg-primary)',
            border: '1px solid var(--border-primary)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <Button size="sm" variant="ghost" icon={<FiPlus size={13} />} onClick={() => setView((v) => zoomToCenter(v, 1.25, svgRef.current))} title="Zoom in" />
          <Button size="sm" variant="ghost" icon={<FiMinus size={13} />} onClick={() => setView((v) => zoomToCenter(v, 0.8, svgRef.current))} title="Zoom out" />
          <Button size="sm" variant="ghost" icon={<FiMaximize2 size={13} />} onClick={fitToView} title="Fit to view">
            Fit
          </Button>
          <Button size="sm" variant="ghost" icon={<FiRotateCcw size={13} />} onClick={() => setView({ tx: 60, ty: 60, scale: 1 })} title="Reset view">
            Reset
          </Button>
          {onAutoLayout && (
            <Button size="sm" variant="ghost" icon={<FiZap size={13} />} onClick={onAutoLayout}>
              Auto-layout
            </Button>
          )}
          {!full && (
            <Button size="sm" variant="ghost" icon={<FiMaximize size={13} />} onClick={enterFull} title="Full screen">
              Full screen
            </Button>
          )}
        </div>
      </div>

      {/* Hint */}
      {nodes.length === 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            color: 'var(--text-muted)',
            fontSize: 'var(--font-size-sm)',
            textAlign: 'center',
            gap: 4,
          }}
        >
          <div>No {entityLabel}s yet.</div>
          {canEdit ? (
            <div style={{ fontSize: 'var(--font-size-xs)' }}>
              Click <strong>+ Add {entityLabel}</strong> above or double-click anywhere on the canvas.
            </div>
          ) : (
            <div style={{ fontSize: 'var(--font-size-xs)' }}>
              You're viewing in read-only mode. Ask an admin to grant you the <strong>operator</strong> role to edit the roadmap.
            </div>
          )}
        </div>
      )}

      <svg
        ref={svgRef}
        width="100%"
        height={height}
        onMouseDown={onCanvasDown}
        onDoubleClick={onCanvasDblClick}
        style={{
          display: 'block',
          cursor: drag.current.kind === 'pan' ? 'grabbing' : 'default',
        }}
      >
        {/* Background grid */}
        <defs>
          <pattern id="ng-grid-sm" width={20} height={20} patternUnits="userSpaceOnUse" patternTransform={`scale(${view.scale}) translate(${view.tx / view.scale} ${view.ty / view.scale})`}>
            <circle cx={1} cy={1} r={0.7} fill="var(--border-secondary)" />
          </pattern>
        </defs>
        <rect width="100%" height={height} fill="url(#ng-grid-sm)" pointerEvents="none" />

        {/* Work-week dividers — vertical screen-height lines at world X.
            The wide invisible twin is the drag hit area. */}
        {(dividers || []).map((d) => {
          const sx = divX(d) * view.scale + view.tx
          const active = hoverDividerId === d.id || drag.current.kind === 'divider'
          return (
            <g key={`div-${d.id}`}>
              <line
                x1={sx}
                y1={0}
                x2={sx}
                y2={height}
                stroke={active ? 'var(--color-primary)' : 'var(--border-primary)'}
                strokeWidth={active ? 2 : 1.5}
                strokeDasharray="7 6"
                pointerEvents="none"
              />
              {canEdit && onDividersChange && (
                <line
                  x1={sx}
                  y1={0}
                  x2={sx}
                  y2={height}
                  stroke="transparent"
                  strokeWidth={12}
                  style={{ cursor: 'col-resize' }}
                  onMouseDown={(e) => onDividerDown(e, d)}
                  onMouseEnter={() => setHoverDividerId(d.id)}
                  onMouseLeave={() => setHoverDividerId(null)}
                />
              )}
            </g>
          )
        })}

        {/* World */}
        <g transform={`matrix(${view.scale} 0 0 ${view.scale} ${view.tx} ${view.ty})`}>
          {/* Edges */}
          {edges.map(({ parent, child }) => {
            const p = nodePos(parent)
            const c = nodePos(child)
            const color = edgeColor ? edgeColor(parent, child) : 'var(--color-primary)'
            const isHover = hoverEdge && hoverEdge.parent === parent.id && hoverEdge.child === child.id
            return (
              <EdgePath
                key={`${parent.id}-${child.id}`}
                fromX={p.x + nodeWidth}
                fromY={p.y + nodeHeight / 2}
                toX={c.x}
                toY={c.y + nodeHeight / 2}
                color={color}
                isHover={!!isHover}
                canEdit={canEdit}
                onHover={(h) => setHoverEdge(h ? { parent: parent.id, child: child.id } : null)}
                onDelete={() => onDisconnect(parent.id, child.id)}
              />
            )
          })}

          {/* Pending edge during connect */}
          {pending && pendingNode && (
            <PendingEdge fromX={nodePos(pendingNode).x + nodeWidth} fromY={nodePos(pendingNode).y + nodeHeight / 2} toX={pending.wx} toY={pending.wy} />
          )}

          {/* Nodes */}
          {nodes.map((n) => {
            const pos = nodePos(n)
            const selected = shownSel.has(n.id)
            const hover = n.id === hoverNodeId
            const ports = canEdit && (hover || (selected && shownSel.size === 1))
            return (
              <g
                key={n.id}
                transform={`translate(${pos.x} ${pos.y})`}
                onMouseDown={(e) => onNodeDown(e, n)}
                onMouseEnter={() => setHoverNodeId(n.id)}
                onMouseLeave={() => setHoverNodeId(null)}
                style={{ cursor: 'grab' }}
              >
                <foreignObject width={nodeWidth} height={nodeHeight} style={{ pointerEvents: 'none' }}>
                  <div
                    style={{
                      width: nodeWidth,
                      height: nodeHeight,
                      pointerEvents: 'auto',
                    }}
                  >
                    {renderNode({ node: n, width: nodeWidth, height: nodeHeight, selected, hover })}
                  </div>
                </foreignObject>
                {/* Output port (right edge) */}
                {ports && (
                  <g
                    transform={`translate(${nodeWidth} ${nodeHeight / 2})`}
                    onMouseDown={(e) => onPortDown(e, n)}
                    style={{ cursor: 'crosshair' }}
                  >
                    <circle r={10} fill="transparent" />
                    <circle r={6} fill="var(--color-primary)" stroke="white" strokeWidth={1.5} />
                    <FiPlusSvg cx={0} cy={0} />
                  </g>
                )}
                {/* Input port indicator (left edge), visual only */}
                {ports && (
                  <circle cx={0} cy={nodeHeight / 2} r={4} fill="var(--bg-tertiary)" stroke="var(--text-muted)" strokeWidth={1} />
                )}
              </g>
            )
          })}
        </g>

        {/* Selection box */}
        {box && (
          <rect
            x={Math.min(box.x0, box.x1)}
            y={Math.min(box.y0, box.y1)}
            width={Math.abs(box.x1 - box.x0)}
            height={Math.abs(box.y1 - box.y0)}
            fill="var(--color-primary)"
            fillOpacity={0.08}
            stroke="var(--color-primary)"
            strokeWidth={1}
            pointerEvents="none"
          />
        )}
      </svg>

      {/* Divider labels — pinned to the top edge, drag to move the divider */}
      {(dividers || []).map((d) => {
        const sx = divX(d) * view.scale + view.tx
        const hovering = hoverDividerId === d.id
        const renaming = renamingDividerId === d.id
        return (
          <div
            key={`divlabel-${d.id}`}
            style={{
              position: 'absolute',
              left: sx,
              top: 54,
              transform: 'translateX(-50%)',
              zIndex: 4,
              display: 'flex',
              alignItems: 'center',
            }}
            onMouseEnter={() => setHoverDividerId(d.id)}
            onMouseLeave={() => setHoverDividerId(null)}
          >
            {renaming ? (
              <input
                autoFocus
                value={dividerDraft}
                onChange={(e) => setDividerDraft(e.target.value)}
                onBlur={commitDividerRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitDividerRename()
                  if (e.key === 'Escape') setRenamingDividerId(null)
                }}
                onMouseDown={(e) => e.stopPropagation()}
                style={{
                  width: 84,
                  padding: '3px 6px',
                  fontSize: 11,
                  fontWeight: 700,
                  fontFamily: 'var(--font-sans)',
                  background: 'var(--bg-primary)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--color-primary)',
                  outline: 'none',
                  textAlign: 'center',
                }}
              />
            ) : (
              <div
                onMouseDown={(e) => onDividerDown(e, d)}
                onDoubleClick={() => startDividerRename(d)}
                title={
                  canEdit && onDividersChange
                    ? 'Drag to move this work-week boundary · double-click to rename'
                    : d.label
                }
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 8px',
                  background: hovering ? 'var(--color-primary)' : 'var(--bg-primary)',
                  color: hovering ? 'white' : 'var(--color-primary)',
                  border: '1px solid var(--color-primary)',
                  fontSize: 11,
                  fontWeight: 700,
                  fontFamily: 'var(--font-sans)',
                  letterSpacing: 0.4,
                  whiteSpace: 'nowrap',
                  cursor: canEdit && onDividersChange ? 'col-resize' : 'default',
                  boxShadow: 'var(--shadow-sm)',
                  userSelect: 'none',
                }}
              >
                {d.label}
                {hovering && canEdit && onDividersChange && (
                  <span
                    onMouseDown={(e) => {
                      e.stopPropagation()
                      deleteDivider(d)
                    }}
                    title="Remove this divider"
                    style={{ cursor: 'pointer', fontWeight: 400, lineHeight: 1 }}
                  >
                    ×
                  </span>
                )}
              </div>
            )}
          </div>
        )
      })}

      {/* Minimap — click or drag to navigate */}
      {mm && nodes.length > 0 && (() => {
        const svgRect = svgRef.current?.getBoundingClientRect()
        const vx0 = (0 - view.tx) / view.scale
        const vy0 = (0 - view.ty) / view.scale
        const vx1 = ((svgRect?.width ?? 0) - view.tx) / view.scale
        const vy1 = ((svgRect?.height ?? 0) - view.ty) / view.scale
        return (
          <div
            style={{
              position: 'absolute',
              right: 8,
              bottom: 8,
              zIndex: 5,
              background: 'var(--bg-primary)',
              border: '1px solid var(--border-primary)',
              borderRadius: 0,
              boxShadow: 'var(--shadow-sm)',
              opacity: 0.92,
            }}
            title="Minimap — click or drag to move the view"
          >
            <svg
              ref={mmSvgRef}
              width={MM_W}
              height={MM_H}
              onMouseDown={onMinimapDown}
              style={{ display: 'block', cursor: 'pointer' }}
            >
              {edges.map(({ parent, child }) => {
                const pp = nodePos(parent)
                const cp = nodePos(child)
                return (
                  <line
                    key={`mm-${parent.id}-${child.id}`}
                    x1={(pp.x + nodeWidth - mm.minX) * mm.scale + mm.ox}
                    y1={(pp.y + nodeHeight / 2 - mm.minY) * mm.scale + mm.oy}
                    x2={(cp.x - mm.minX) * mm.scale + mm.ox}
                    y2={(cp.y + nodeHeight / 2 - mm.minY) * mm.scale + mm.oy}
                    stroke="var(--border-secondary)"
                    strokeWidth={1}
                  />
                )
              })}
              {nodes.map((n) => {
                const np = nodePos(n)
                return (
                  <rect
                    key={`mm-${n.id}`}
                    x={(np.x - mm.minX) * mm.scale + mm.ox}
                    y={(np.y - mm.minY) * mm.scale + mm.oy}
                    width={Math.max(3, nodeWidth * mm.scale)}
                    height={Math.max(2, nodeHeight * mm.scale)}
                    fill={shownSel.has(n.id) ? 'var(--color-primary)' : 'var(--text-muted)'}
                  />
                )
              })}
              {svgRect && (
                <rect
                  x={(vx0 - mm.minX) * mm.scale + mm.ox}
                  y={(vy0 - mm.minY) * mm.scale + mm.oy}
                  width={Math.max(4, (vx1 - vx0) * mm.scale)}
                  height={Math.max(4, (vy1 - vy0) * mm.scale)}
                  fill="var(--color-primary-subtle)"
                  stroke="var(--color-primary)"
                  strokeWidth={1}
                />
              )}
            </svg>
          </div>
        )
      })()}
    </div>
  )

  if (!full) return canvas
  return (
    <>
      {/* Holds the canvas's place so the page does not jump on the way back. */}
      <div style={{ height: baseHeight }} aria-hidden />
      {createPortal(
        <div ref={layerRef} className="ng-full" role="dialog" aria-modal="true" aria-label={`${title || 'Graph'}, full screen`}>
          <div className="ng-full-bar">
            <div className="ng-full-title">{title}</div>
            <div className="ng-full-actions">
              {headerActions}
              <Button size="sm" variant="secondary" icon={<FiMinimize size={13} />} onClick={exitFull} title="Exit full screen (Esc)">
                Exit full screen
              </Button>
            </div>
          </div>
          <div ref={areaRef} className="ng-full-area">
            {canvas}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n))
}

function zoomToCenter(v: { tx: number; ty: number; scale: number }, factor: number, svg: SVGSVGElement | null) {
  if (!svg) return v
  const r = svg.getBoundingClientRect()
  const sx = r.width / 2
  const sy = r.height / 2
  const wx = (sx - v.tx) / v.scale
  const wy = (sy - v.ty) / v.scale
  const newScale = clamp(v.scale * factor, 0.15, 3)
  return { scale: newScale, tx: sx - wx * newScale, ty: sy - wy * newScale }
}

function findNodeAt<T extends GraphNode>(nodes: T[], wx: number, wy: number, w: number, h: number): T | null {
  // iterate in reverse so top-most rendered wins
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]
    if (wx >= n.x && wx <= n.x + w && wy >= n.y && wy <= n.y + h) return n
  }
  return null
}

function FiPlusSvg({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g pointerEvents="none">
      <line x1={cx - 3} y1={cy} x2={cx + 3} y2={cy} stroke="white" strokeWidth={1.5} strokeLinecap="round" />
      <line x1={cx} y1={cy - 3} x2={cx} y2={cy + 3} stroke="white" strokeWidth={1.5} strokeLinecap="round" />
    </g>
  )
}

// ────────────────────────────────────────────────────────────────────────
// Edge path with hover-reveal delete handle at midpoint
// ────────────────────────────────────────────────────────────────────────

function EdgePath({
  fromX,
  fromY,
  toX,
  toY,
  color,
  isHover,
  canEdit,
  onHover,
  onDelete,
}: {
  fromX: number
  fromY: number
  toX: number
  toY: number
  color: string
  isHover: boolean
  canEdit: boolean
  onHover: (h: boolean) => void
  onDelete: () => void
}) {
  const dx = Math.max(40, Math.abs(toX - fromX) * 0.5)
  const c1x = fromX + dx
  const c1y = fromY
  const c2x = toX - dx
  const c2y = toY
  const path = `M ${fromX} ${fromY} C ${c1x} ${c1y} ${c2x} ${c2y} ${toX} ${toY}`
  // Approximate the bezier midpoint (t = 0.5 cubic)
  const t = 0.5
  const mx = (1 - t) ** 3 * fromX + 3 * (1 - t) ** 2 * t * c1x + 3 * (1 - t) * t * t * c2x + t ** 3 * toX
  const my = (1 - t) ** 3 * fromY + 3 * (1 - t) ** 2 * t * c1y + 3 * (1 - t) * t * t * c2y + t ** 3 * toY
  return (
    <g onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      {/* invisible wide hit area */}
      <path d={path} fill="none" stroke="transparent" strokeWidth={14} />
      <path d={path} fill="none" stroke={color} strokeWidth={isHover ? 2.6 : 1.8} markerEnd="url(#ng-arrowhead)" />
      {/* Arrowhead marker (defined inline once below) */}
      <defs>
        <marker id="ng-arrowhead" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0,0 L10,5 L0,10 Z" fill={color} />
        </marker>
      </defs>
      {/* Delete handle on hover */}
      {isHover && canEdit && (
        <g
          transform={`translate(${mx} ${my})`}
          onMouseDown={(e) => {
            e.stopPropagation()
            onDelete()
          }}
          style={{ cursor: 'pointer' }}
        >
          <circle r={10} fill="var(--color-error)" stroke="white" strokeWidth={1.5} />
          <g pointerEvents="none">
            <line x1={-4} y1={-4} x2={4} y2={4} stroke="white" strokeWidth={1.5} strokeLinecap="round" />
            <line x1={-4} y1={4} x2={4} y2={-4} stroke="white" strokeWidth={1.5} strokeLinecap="round" />
          </g>
        </g>
      )}
    </g>
  )
}

function PendingEdge({ fromX, fromY, toX, toY }: { fromX: number; fromY: number; toX: number; toY: number }) {
  const dx = Math.max(40, Math.abs(toX - fromX) * 0.5)
  const path = `M ${fromX} ${fromY} C ${fromX + dx} ${fromY} ${toX - dx} ${toY} ${toX} ${toY}`
  return <path d={path} fill="none" stroke="var(--color-primary)" strokeWidth={1.8} strokeDasharray="6 5" pointerEvents="none" />
}


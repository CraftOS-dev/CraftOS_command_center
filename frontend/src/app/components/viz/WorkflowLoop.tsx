// @ts-nocheck
/**
 * WorkflowLoop, the operating-loop graph. Same canvas as the Roadmap
 * (NodeGraph: pan, zoom, draggable cards, bezier edges), but the nodes are the
 * loop's STEPS chained in execution order, with a closing edge from the last
 * step back to the first, it reads as a loop. While a run executes, cards
 * tint live per step status (running / waiting / done / failed).
 *
 * Positions persist in `loops.layout` (app-side only; the repo importer never
 * touches it). Steps without a stored position fall into a serpentine default:
 * first half left→right on the top row, second half right→left below.
 */

import { useMemo } from 'react'
import { FiUser } from 'react-icons/fi'

import { NodeGraph } from './NodeGraph'
import type { Loop, LoopStep } from '../../types'

export const STEP_KIND_COLOR: Record<string, string> = {
  read: '#0EA5E9',
  analyze: '#3B82F6',
  draft: '#A855F7',
  gate: '#F59E0B',
  write: '#22C55E',
  report: '#737373',
}

export const RUN_STATE_COLOR: Record<string, string> = {
  idle: '#525252',
  pending: '#525252',
  running: '#3B82F6',
  waiting: '#F59E0B',
  done: '#22C55E',
  failed: '#EF4444',
}

const NODE_W = 230
const NODE_H = 96
const COL_GAP = 280
const ROW_GAP = 190

export function defaultLoopLayout(steps: LoopStep[]): Record<string, { x: number; y: number }> {
  const n = steps.length
  const top = Math.ceil(n / 2)
  const out: Record<string, { x: number; y: number }> = {}
  steps.forEach((s, i) => {
    if (i < top) out[s.id] = { x: 40 + i * COL_GAP, y: 40 }
    else out[s.id] = { x: 40 + (n - 1 - i) * COL_GAP, y: 40 + ROW_GAP }
  })
  return out
}

export function WorkflowLoop({
  loop,
  stepStates,
  selectedStepId,
  onSelectStep,
  canEdit = false,
  onLayoutChange,
  height = 470,
}: {
  loop: Loop
  /** step id -> run status; null/empty = idle graph (no run overlay). */
  stepStates?: Record<string, string> | null
  selectedStepId?: string | null
  onSelectStep?: (id: string | null) => void
  canEdit?: boolean
  onLayoutChange?: (layout: Record<string, { x: number; y: number }>) => void
  height?: number
}) {
  const steps = loop.steps || []
  const layout = useMemo(() => {
    const def = defaultLoopLayout(steps)
    const stored = loop.layout || {}
    const out: Record<string, { x: number; y: number }> = {}
    steps.forEach((s) => {
      const p = stored[s.id]
      out[s.id] = p && isFinite(p.x) && isFinite(p.y) ? { x: p.x, y: p.y } : def[s.id]
    })
    return out
  }, [steps, loop.layout])

  // NodeGraph ids are numeric: step index+1. Each node's parent is the
  // previous step; step 1's parent is the last step (the closing edge).
  const nodes = useMemo(
    () =>
      steps.map((s, i) => ({
        id: i + 1,
        x: layout[s.id].x,
        y: layout[s.id].y,
        parentIds: steps.length > 1 ? [i === 0 ? steps.length : i] : [],
        step: s,
        state: (stepStates && stepStates[s.id]) || 'idle',
        index: i,
      })),
    [steps, layout, stepStates],
  )

  const selectedId = useMemo(() => {
    if (!selectedStepId) return null
    const i = steps.findIndex((s) => s.id === selectedStepId)
    return i >= 0 ? i + 1 : null
  }, [steps, selectedStepId])

  return (
    <NodeGraph
      nodes={nodes}
      selectedId={selectedId}
      height={height}
      nodeWidth={NODE_W}
      nodeHeight={NODE_H}
      canEdit={canEdit}
      entityLabel="step"
      edgeMode="auto"
      renderNode={({ node, width, height: h, selected, hover }) => (
        <LoopStepCard node={node} width={width} height={h} selected={selected} hover={hover} />
      )}
      edgeColor={(_, child) => RUN_STATE_COLOR[(child as any).state] || RUN_STATE_COLOR.idle}
      onMove={(id, x, y) => {
        const s = steps[Number(id) - 1]
        if (!s || !onLayoutChange) return
        onLayoutChange({ ...layout, [s.id]: { x, y } })
      }}
      onConnect={() => {}}
      onDisconnect={() => {}}
      onSelect={(id) => onSelectStep?.(id == null ? null : steps[Number(id) - 1]?.id ?? null)}
    />
  )
}

function LoopStepCard({ node, width, height, selected, hover }) {
  const s = node.step as LoopStep
  const state: string = node.state
  const kindTint = STEP_KIND_COLOR[s.kind] || '#737373'
  const stateTint = RUN_STATE_COLOR[state] || RUN_STATE_COLOR.idle
  const live = state !== 'idle'
  return (
    <div
      className={state === 'running' ? 'loop-step-running' : undefined}
      style={{
        width,
        height,
        position: 'relative',
        background: 'var(--bg-primary)',
        border: `1.5px solid ${selected ? 'var(--color-primary)' : live && state !== 'pending' ? stateTint : 'var(--border-primary)'}`,
        borderRadius: 0,
        boxShadow: selected ? '0 4px 12px rgba(255, 79, 24, 0.25)' : '0 2px 6px rgba(0,0,0,0.2)',
        display: 'flex',
        overflow: 'hidden',
        userSelect: 'none',
        opacity: live && state === 'pending' ? 0.75 : 1,
      }}
    >
      <div style={{ width: 4, background: kindTint }} />
      <div style={{ flex: 1, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <div
          style={{
            fontWeight: 600,
            fontSize: 13,
            color: 'var(--text-primary)',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical' as any,
            overflow: 'hidden',
            lineHeight: 1.2,
          }}
        >
          <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>{node.index + 1} · </span>
          {s.title}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 'auto', fontSize: 10, color: 'var(--text-muted)' }}>
          <span
            style={{
              background: kindTint,
              color: 'white',
              padding: '1px 6px',
              fontSize: 10,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: 0.5,
            }}
          >
            {s.kind}
          </span>
          {s.owner === 'founder' && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#F59E0B' }}>
              <FiUser size={10} /> founder
            </span>
          )}
          {live && (
            <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4, color: stateTint, fontWeight: 600 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: stateTint }} />
              {state}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

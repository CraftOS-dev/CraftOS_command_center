// @ts-nocheck
import { confirm } from '../common/confirm'
/**
 * Product > Roadmap — the Strategy roadmap canvas, scoped to one product,
 * plus draggable work-week dividers ("WW 23") that split the canvas into
 * time columns so it's obvious what each week has to land.
 *
 * Divider state lives on the product row (roadmap_dividers JSON); milestones
 * are RoadmapItem rows carrying this product's id.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { FiColumns, FiGithub } from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, Input, Select, Textarea } from '../ui'
import { FormRow, FormSection } from '../common/FormLayout'
import { PageHeader } from '../common/PageHeader'
import { OwnerSelect } from '../common/OwnerSelect'
import { SlidePanel } from '../common/SlidePanel'
import { NodeGraph } from '../viz/NodeGraph'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import { useCachedState } from '../../services/queryCache'
import { canEdit } from '../../access'
import type { RoadmapDivider, RoadmapItem, RoadmapStatus } from '../../types'
import { createsCycle, currentQuarter, MilestoneCard, PrereqList, STATUS_COLOR } from './Strategy'

/** ISO 8601 week number — the "WW n" teams plan against. */
function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
}

export function ProductRoadmapTab({ productId, productName }: { productId: number | null; productName?: string }) {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [rows, setRows] = useCachedState<RoadmapItem[]>(`roadmap:${productId}`, [])
  const [dividers, setDividers] = useCachedState<RoadmapDivider[]>(`roadmap-dividers:${productId}`, [])
  const [loading, setLoading] = useState(true)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [editingId, setEditingId] = useState<number | null>(null)
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const [editForm, setEditForm] = useState<Partial<RoadmapItem>>({})
  // Open GitHub issues/PRs for the tie-in select (best-effort; empty if unbound)
  const [ghOptions, setGhOptions] = useCachedState<{ value: string; label: string; url: string }[]>(`roadmap-gh:${productId}`, [])

  const load = useCallback(async () => {
    if (productId == null) return
    setLoading(true)
    try {
      const [items, product] = await Promise.all([
        api.listRoadmap(productId),
        api.getProduct(productId),
      ])
      setRows(items)
      setDividers(product.roadmapDividers || [])
    } finally {
      setLoading(false)
    }
  }, [productId])
  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (editingId == null) return
    const r = rows.find((x) => x.id === editingId)
    if (r) setEditForm(r)
  }, [editingId, rows])

  // Load the GitHub tie-in options once per product (open issues + open PRs).
  useEffect(() => {
    if (productId == null) return
    let cancelled = false
    ;(async () => {
      try {
        const [issues, pulls] = await Promise.all([
          api.productGithubIssues(productId),
          api.productGithubPulls(productId),
        ])
        // GitHub refused both: keep the options stored from the last good read.
        if (cancelled || (!issues.available && !pulls.available)) return
        const opts: { value: string; label: string; url: string }[] = []
        for (const i of issues.available ? issues.open : []) {
          opts.push({ value: `issue:${i.number}`, label: `Issue #${i.number} — ${i.title}`, url: i.url })
        }
        for (const p of pulls.available ? pulls.open : []) {
          opts.push({ value: `pr:${p.number}`, label: `PR #${p.number} — ${p.title}`, url: p.url })
        }
        setGhOptions(opts)
      } catch {
        /* repo unbound or bridge down — the select just shows "None" */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [productId])

  const graphNodes = useMemo(
    () =>
      rows.map((r) => ({
        id: r.id,
        x: r.posX || 0,
        y: r.posY || 0,
        parentIds: (r.prerequisiteIds || []).filter((pid) => rows.some((v) => v.id === pid)),
        raw: r,
      })),
    [rows],
  )

  // ─── Divider mutations — optimistic, persisted on the product row ──────
  const saveDividers = useCallback(
    async (next: RoadmapDivider[]) => {
      if (productId == null) return
      const sorted = [...next].sort((a, b) => a.x - b.x)
      setDividers(sorted)
      try {
        await api.updateProduct(productId, { roadmap_dividers: sorted })
      } catch (e: any) {
        toast.error(e?.message)
        await load()
      }
    },
    [productId, load],
  )

  const addDivider = useCallback(() => {
    // Place after the current rightmost content; label continues the WW
    // sequence if one exists, otherwise starts at the current ISO week.
    const rightmost = Math.max(
      120,
      ...dividers.map((d) => d.x + 480),
      ...rows.map((r) => (r.posX || 0) + 260),
    )
    const wwNumbers = dividers
      .map((d) => /ww\s*(\d+)/i.exec(d.label)?.[1])
      .filter(Boolean)
      .map(Number)
    const nextWw = wwNumbers.length > 0 ? Math.max(...wwNumbers) + 1 : isoWeek(new Date())
    saveDividers([
      ...dividers,
      { id: `ww-${Date.now()}`, label: `WW ${nextWw}`, x: rightmost },
    ])
  }, [dividers, rows, saveDividers])

  // ─── Milestone mutations (same behavior as the Strategy roadmap) ───────
  const onMoveNode = useCallback(async (id: number, x: number, y: number) => {
    try {
      await api.updateRoadmap(id, { posX: x, posY: y } as any)
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, posX: x, posY: y } : r)))
    } catch (e: any) {
      toast.error(e?.message)
    }
  }, [])
  const onConnect = useCallback(
    async (parentId: number, childId: number) => {
      if (createsCycle(rows, parentId, childId)) {
        toast.error('That would create a cycle')
        return
      }
      const child = rows.find((r) => r.id === childId)
      if (!child) return
      const next = Array.from(new Set([...(child.prerequisiteIds || []), parentId]))
      try {
        await api.updateRoadmap(childId, { prerequisiteIds: next } as any)
        setRows((rs) => rs.map((r) => (r.id === childId ? { ...r, prerequisiteIds: next } : r)))
      } catch (e: any) {
        toast.error(e?.message)
      }
    },
    [rows],
  )
  const onDisconnect = useCallback(
    async (parentId: number, childId: number) => {
      const child = rows.find((r) => r.id === childId)
      if (!child) return
      const next = (child.prerequisiteIds || []).filter((p) => p !== parentId)
      try {
        await api.updateRoadmap(childId, { prerequisiteIds: next } as any)
        setRows((rs) => rs.map((r) => (r.id === childId ? { ...r, prerequisiteIds: next } : r)))
      } catch (e: any) {
        toast.error(e?.message)
      }
    },
    [rows],
  )
  const onAddAt = useCallback(
    async (x: number, y: number) => {
      if (productId == null) return
      try {
        const created = await api.createRoadmap({
          title: 'New feature',
          status: 'planned',
          quarter: currentQuarter(),
          posX: x,
          posY: y,
          productId,
        } as any)
        await load()
        setSelectedIds([created.id])
        setRenamingId(created.id)
      } catch (e: any) {
        toast.error(e?.message)
      }
    },
    [productId, load],
  )
  const changeStatus = useCallback(
    async (id: number, status: RoadmapStatus) => {
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)))
      try {
        await api.updateRoadmap(id, { status } as any)
      } catch (e: any) {
        toast.error(e?.message)
        await load()
      }
    },
    [load],
  )
  const commitRename = useCallback(
    async (id: number, title: string) => {
      setRenamingId(null)
      const trimmed = title.trim()
      const row = rows.find((r) => r.id === id)
      if (!row || !trimmed || trimmed === row.title) return
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, title: trimmed } : r)))
      try {
        await api.updateRoadmap(id, { title: trimmed } as any)
      } catch (e: any) {
        toast.error(e?.message)
        await load()
      }
    },
    [rows, load],
  )
  const onDeleteSelected = useCallback(async () => {
    const targets = rows.filter((x) => selectedIds.includes(x.id))
    if (!targets.length) return
    if (!await confirm(targets.length === 1 ? `Delete feature "${targets[0].title}"?` : `Delete ${targets.length} features?`)) return
    try {
      for (const r of targets) await api.deleteRoadmap(r.id)
      setSelectedIds([])
      await load()
    } catch (e: any) {
      toast.error(e?.message)
      await load()
    }
  }, [selectedIds, rows, load])

  const editingItem = editingId != null ? rows.find((r) => r.id === editingId) || null : null

  if (productId == null) {
    return (
      <Card padding="lg">
        <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>
          Select a product in the sidebar to see its roadmap.
        </div>
      </Card>
    )
  }

  // Shown in the page header and again in the canvas's full-screen bar.
  const headerActions = canWrite ? (
    <Button icon={<FiColumns size={14} />} variant="secondary" onClick={addDivider}>
      Add work week
    </Button>
  ) : undefined

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Product roadmap"
        subtitle="Features for this product, split into work-week columns. Drag a WW label (or its dashed line) to move the boundary, double-click the label to rename, drag cards between columns as plans shift. Tie a feature to a GitHub issue or PR from its details."
        actions={headerActions}
      />

      {loading && rows.length === 0 ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading roadmap…</div>
        </Card>
      ) : (
        <NodeGraph
          nodes={graphNodes}
          selectedIds={selectedIds}
          height={640}
          nodeWidth={220}
          nodeHeight={92}
          canEdit={canWrite}
          entityLabel="feature"
          title={productName ? `${productName} roadmap` : 'Product roadmap'}
          headerActions={headerActions}
          dividers={dividers}
          onDividersChange={canWrite ? saveDividers : undefined}
          renderNode={({ node, width, height, selected, hover }) => {
            const r = (node as any).raw as RoadmapItem
            return (
              <MilestoneCard
                r={r}
                width={width}
                height={height}
                selected={selected}
                hover={hover}
                canEdit={canWrite}
                renaming={renamingId === r.id}
                onStartRename={() => canWrite && setRenamingId(r.id)}
                onCommitRename={(title) => commitRename(r.id, title)}
                onCancelRename={() => setRenamingId(null)}
                onEdit={() => setEditingId(r.id)}
                onChangeStatus={(s) => changeStatus(r.id, s)}
              />
            )
          }}
          edgeColor={(_, child) => {
            const r = (child as any).raw as RoadmapItem
            return STATUS_COLOR[r.status as RoadmapStatus] || '#737373'
          }}
          onMove={onMoveNode}
          onConnect={onConnect}
          onDisconnect={onDisconnect}
          onSelect={setSelectedIds}
          onAddAt={canWrite ? onAddAt : undefined}
          onDeleteSelected={onDeleteSelected}
        />
      )}

      <SlidePanel
        open={!!editingItem}
        onClose={() => setEditingId(null)}
        title={editingItem ? `Feature · ${editingItem.title}` : ''}
        subtitle={editingItem ? `${editingItem.quarter || '—'} · status ${editingItem.status}` : ''}
        footer={
          canWrite && editingItem ? (
            <>
              <Button
                variant="ghost"
                onClick={async () => {
                  if (!editingItem) return
                  if (!await confirm(`Delete "${editingItem.title}"?`)) return
                  await api.deleteRoadmap(editingItem.id)
                  setEditingId(null)
                  setSelectedIds([])
                  await load()
                }}
              >
                Delete
              </Button>
              <Button
                onClick={async () => {
                  if (!editingItem) return
                  try {
                    await api.updateRoadmap(editingItem.id, editForm as any)
                    await load()
                    setEditingId(null)
                    toast.success('Saved')
                  } catch (e: any) {
                    toast.error(e?.message)
                  }
                }}
              >
                Save
              </Button>
            </>
          ) : null
        }
      >
        {editingItem && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
            <FormSection title="Basics">
              <Input
                label="Title"
                required
                value={editForm.title ?? ''}
                onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                placeholder="e.g. Onboarding revamp"
              />
              <Textarea
                label="Description"
                rows={4}
                value={editForm.description ?? ''}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                placeholder="What ships when this feature is done?"
              />
            </FormSection>
            <FormSection
              title="GitHub"
              hint="Tie this feature to the issue or PR that tracks it — the card shows the number."
            >
              <Select
                label="Linked issue / PR"
                value={editForm.githubRef ?? ''}
                options={[
                  { value: '', label: 'None' },
                  // Keep a stale ref selectable even if it's closed / not in the open list
                  ...(editForm.githubRef && !ghOptions.some((o) => o.value === editForm.githubRef)
                    ? [{ value: editForm.githubRef, label: `${editForm.githubRef.startsWith('pr:') ? 'PR' : 'Issue'} #${editForm.githubRef.split(':')[1] || ''} (not open)` }]
                    : []),
                  ...ghOptions.map((o) => ({ value: o.value, label: o.label })),
                ]}
                onChange={(e) => setEditForm({ ...editForm, githubRef: e.target.value })}
                hint={ghOptions.length === 0 ? 'No open issues/PRs found — bind a repo on the Dashboard tab first.' : undefined}
              />
              {(() => {
                const linked = ghOptions.find((o) => o.value === (editForm.githubRef ?? ''))
                return linked ? (
                  <a
                    href={linked.url}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 'var(--font-size-xs)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <FiGithub size={12} /> Open on GitHub
                  </a>
                ) : null
              })()}
            </FormSection>
            <FormSection title="Schedule">
              <FormRow>
                <Input
                  label="Quarter"
                  value={editForm.quarter ?? ''}
                  onChange={(e) => setEditForm({ ...editForm, quarter: e.target.value })}
                  placeholder="2026-Q3"
                />
                <Input
                  label="Target date"
                  type="date"
                  value={editForm.targetDate ?? ''}
                  onChange={(e) => setEditForm({ ...editForm, targetDate: e.target.value })}
                  hint="Optional hard deadline"
                />
              </FormRow>
              <Select
                label="Status"
                value={editForm.status ?? 'planned'}
                options={[
                  { value: 'planned', label: 'Planned' },
                  { value: 'in_progress', label: 'In progress' },
                  { value: 'done', label: 'Done' },
                  { value: 'cut', label: 'Cut' },
                ]}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value as RoadmapStatus })}
              />
            </FormSection>
            <FormSection title="Ownership">
              <OwnerSelect
                value={editForm.owner ?? ''}
                onChange={(owner) => setEditForm({ ...editForm, owner })}
                hint="Who drives this?"
              />
            </FormSection>
            <PrereqList
              all={rows}
              selectedId={editingItem.id}
              parents={editingItem.prerequisiteIds || []}
              onRemove={(pid) => onDisconnect(pid, editingItem.id)}
              onSelectNode={(id) => {
                setSelectedIds([id])
                setEditingId(id)
              }}
            />
          </div>
        )}
      </SlidePanel>
    </div>
  )
}

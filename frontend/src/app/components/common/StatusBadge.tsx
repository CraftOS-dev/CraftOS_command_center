// @ts-nocheck
/**
 * Maps domain-specific status strings to the right Badge variant.
 * Keeps every domain in lock-step on what `success` / `warning` / `error`
 * look like, so we never roll a bespoke inline pill again.
 */

import { Badge } from '../ui'
import type { BadgeVariant } from '../ui'

const MAP: Record<string, BadgeVariant> = {
  // OKR / objective
  active: 'primary',
  paused: 'warning',
  done: 'success',
  dropped: 'default',
  // Roadmap / sprint
  planned: 'default',
  in_progress: 'info',
  cut: 'error',
  backlog: 'default',
  doing: 'info',
  review: 'warning',
  // Experiments
  running: 'info',
  shipped: 'success',
  killed: 'error',
  // Candidate stages
  applied: 'default',
  screen: 'info',
  interview: 'info',
  offer: 'warning',
  hired: 'success',
  rejected: 'error',
  // Content
  idea: 'default',
  draft: 'default',
  scheduled: 'info',
  published: 'success',
  // Invoices
  open: 'info',
  sent: 'info',
  paid: 'success',
  overdue: 'error',
  void: 'default',
  // Compliance
  todo: 'default',
  blocked: 'error',
  na: 'default',
  // Member
  on_leave: 'warning',
  departed: 'default',
  // Runs and sync jobs
  pending: 'default',
  success: 'success',
  error: 'error',
  // Activity
  info: 'info',
  warning: 'warning',
}

function pretty(s: string) {
  return s.replace(/_/g, ' ')
}

export function StatusBadge({ status }: { status: string }) {
  const v: BadgeVariant = MAP[status] ?? 'default'
  return (
    <Badge variant={v} size="sm">
      {pretty(status)}
    </Badge>
  )
}

// @ts-nocheck
import { confirm } from './confirm'
/**
 * SimpleCrudList — workhorse CRUD page used by most domains.
 *
 * Built on PageHeader + FilterPills + Card + ListTable + ListHeader + ListRow + SlidePanel
 * (drawer) + EmptyState. No bare tables, no inline pills, no placeholder text.
 */

import { ReactNode, useMemo, useState } from 'react'
import { FiEdit2, FiPlus, FiSearch, FiTrash2 } from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Button, Card, EmptyState, Input, Select, Textarea } from '../ui'
import { useAuth } from '../auth/AuthProvider'
import { FilterPills, type PillOption } from './FilterPills'
import { ListHeader, ListRow, ListTable } from './ListRow'
import { PageHeader } from './PageHeader'
import { SlidePanel } from './SlidePanel'
import { canEdit } from '../../access'

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox'

export interface FieldDef {
  key: string
  label: string
  type?: FieldType
  options?: { value: string; label: string }[]
  placeholder?: string
  hint?: string
  required?: boolean
}

export interface ColumnDef<T> {
  key: keyof T | string
  label: string
  /** CSS grid-template-columns piece, e.g. "minmax(160px,1fr)" or "120px" */
  width?: string
  render?: (row: T) => ReactNode
}

interface SimpleCrudListProps<T extends { id: number }> {
  title: string
  description?: string
  rows: T[]
  loading: boolean
  columns: ColumnDef<T>[]
  fields: FieldDef[]
  newEmpty: () => Record<string, any>
  onCreate: (form: Record<string, any>) => Promise<unknown>
  onUpdate: (id: number, form: Record<string, any>) => Promise<unknown>
  onDelete: (id: number) => Promise<unknown>
  onRefresh: () => Promise<void>
  searchableKeys?: (keyof T | string)[]
  /** Optional FilterPills source: a column key + the pill options. */
  filterPills?: {
    key: keyof T | string
    options: PillOption[]
  }
  /** Empty-state contents shown when there are zero rows (and no search). */
  emptyTitle?: string
  emptyMessage?: string
  emptyIcon?: ReactNode
  /** Singular noun for the create/edit drawer title; defaults to title minus trailing s. */
  noun?: string
}

export function SimpleCrudList<T extends { id: number }>(props: SimpleCrudListProps<T>) {
  const {
    title,
    description,
    rows,
    loading,
    columns,
    fields,
    newEmpty,
    onCreate,
    onUpdate,
    onDelete,
    onRefresh,
    searchableKeys,
    filterPills,
    emptyTitle,
    emptyMessage,
    emptyIcon,
    noun,
  } = props

  const { user } = useAuth()
  const canWrite = canEdit(user)
  const singular = noun || title.replace(/s$/, '')

  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<T | null>(null)
  const [form, setForm] = useState<Record<string, any>>(newEmpty())
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [pill, setPill] = useState<string>(filterPills?.options[0]?.value || 'all')

  const visibleRows = useMemo(() => {
    let out = rows
    if (filterPills && pill !== 'all') {
      out = out.filter((r) => String((r as any)[filterPills.key]) === pill)
    }
    if (search.trim()) {
      const q = search.toLowerCase()
      const keys = searchableKeys || (columns.map((c) => c.key) as (keyof T | string)[])
      out = out.filter((r) =>
        keys.some((k) => {
          const v = (r as any)[k as string]
          return v != null && String(v).toLowerCase().includes(q)
        }),
      )
    }
    return out
  }, [rows, search, pill, filterPills, searchableKeys, columns])

  const openCreate = () => {
    setEditing(null)
    setForm(newEmpty())
    setOpen(true)
  }
  const openEdit = (row: T) => {
    setEditing(row)
    setForm({ ...row })
    setOpen(true)
  }

  const submit = async () => {
    setSaving(true)
    try {
      if (editing) {
        await onUpdate(editing.id, form)
        toast.success(`${singular} updated`)
      } else {
        await onCreate(form)
        toast.success(`${singular} created`)
      }
      setOpen(false)
      await onRefresh()
    } catch (e: any) {
      toast.error(e?.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const removeOne = async (row: T) => {
    if (!await confirm(`Delete this ${singular.toLowerCase()}?`)) return
    try {
      await onDelete(row.id)
      toast.info('Deleted')
      await onRefresh()
    } catch (e: any) {
      toast.error(e?.message || 'Delete failed')
    }
  }

  // Build the grid-template-columns spec from columns.
  const gridCols = columns.map((c) => c.width || 'minmax(0, 1fr)').join(' ')

  const hasAny = rows.length > 0
  const filtered = hasAny && visibleRows.length === 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', minWidth: 0 }}>
      <PageHeader
        title={title}
        subtitle={description}
        actions={
          canWrite ? (
            <Button size="sm" icon={<FiPlus size={14} />} onClick={openCreate}>
              New {singular.toLowerCase()}
            </Button>
          ) : undefined
        }
      />

      {(filterPills || hasAny) && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 'var(--space-2)',
          }}
        >
          {filterPills ? (
            <FilterPills options={filterPills.options} value={pill} onChange={setPill} />
          ) : (
            <span />
          )}
          {hasAny && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: 280 }}>
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search"
                style={{ paddingLeft: 30 }}
              />
              <FiSearch
                size={14}
                style={{ marginLeft: -28, color: 'var(--text-muted)', pointerEvents: 'none' }}
              />
            </div>
          )}
        </div>
      )}

      {loading && !hasAny ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Loading {title.toLowerCase()}…</div>
        </Card>
      ) : !hasAny ? (
        <EmptyState
          icon={emptyIcon || <FiPlus size={32} />}
          title={emptyTitle || `No ${title.toLowerCase()} yet`}
          message={emptyMessage || `Click “New ${singular.toLowerCase()}” to add the first one.`}
          action={
            canWrite ? (
              <Button size="sm" icon={<FiPlus size={14} />} onClick={openCreate}>
                New {singular.toLowerCase()}
              </Button>
            ) : undefined
          }
        />
      ) : filtered ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)', textAlign: 'center', fontSize: 'var(--font-size-sm)' }}>
            No matches. Try clearing the search or filter.
          </div>
        </Card>
      ) : (
        <Card padding="none" style={{ overflow: 'hidden' }}>
          <ListTable columns={gridCols}>
          <ListHeader>
            {columns.map((c) => (
              <span key={String(c.key)}>{c.label}</span>
            ))}
          </ListHeader>
          {visibleRows.map((row) => (
            <ListRow
              key={row.id}
              onClick={() => openEdit(row)}
              actions={
                canWrite ? (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<FiEdit2 size={13} />}
                      onClick={(e) => {
                        e.stopPropagation()
                        openEdit(row)
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<FiTrash2 size={13} />}
                      onClick={(e) => {
                        e.stopPropagation()
                        removeOne(row)
                      }}
                    />
                  </>
                ) : undefined
              }
            >
              {columns.map((c) => (
                <span
                  key={String(c.key)}
                  style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {c.render ? c.render(row) : String((row as any)[c.key as string] ?? '—')}
                </span>
              ))}
            </ListRow>
          ))}
          </ListTable>
        </Card>
      )}

      <SlidePanel
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${singular.toLowerCase()}` : `New ${singular.toLowerCase()}`}
        footer={
          canWrite ? (
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={submit} loading={saving}>
                {editing ? 'Save changes' : `Create ${singular.toLowerCase()}`}
              </Button>
            </>
          ) : null
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          {fields.map((f) => {
            const v = form[f.key] ?? ''
            if (f.type === 'select') {
              return (
                <Select
                  key={f.key}
                  label={f.label}
                  value={String(v)}
                  options={f.options || []}
                  hint={f.hint}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
              )
            }
            if (f.type === 'textarea') {
              return (
                <Textarea
                  key={f.key}
                  label={f.label}
                  value={String(v)}
                  rows={4}
                  placeholder={f.placeholder}
                  hint={f.hint}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
              )
            }
            if (f.type === 'checkbox') {
              return (
                <label
                  key={f.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 'var(--space-2)',
                    fontSize: 'var(--font-size-sm)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={!!v}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.checked })}
                  />
                  {f.label}
                </label>
              )
            }
            return (
              <Input
                key={f.key}
                label={f.label}
                type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                value={String(v)}
                placeholder={f.placeholder}
                hint={f.hint}
                onChange={(e) =>
                  setForm({
                    ...form,
                    [f.key]: f.type === 'number' ? Number(e.target.value) : e.target.value,
                  })
                }
              />
            )
          })}
        </div>
      </SlidePanel>
    </div>
  )
}

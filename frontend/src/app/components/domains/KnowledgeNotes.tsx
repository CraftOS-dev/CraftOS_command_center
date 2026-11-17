// @ts-nocheck
/**
 * Knowledge > Notes, a Notion-style repository of notes and articles that
 * live IN the company_os repo (note/ at the repo root, one markdown file per
 * note, frontmatter title/created/updated/author).
 *
 * Opening a note gives you the page itself as the editor (RepoDocPage):
 * formatted text, pasted images and files inline, no write/preview split.
 * Saves are automatic (debounced) and write straight back into the repo file.
 */

import { useCallback, useEffect, useState } from 'react'
import { FiFileText, FiPlus, FiSearch } from 'react-icons/fi'

import { Button, Card, EmptyState, Input } from '../ui'
import { PageHeader } from '../common/PageHeader'
import { useAuth } from '../auth/AuthProvider'
import { api } from '../../api'
import { canEdit } from '../../access'
import type { RepoDoc } from '../../types'
import { RepoDocPage, deslug, snippetOf } from './RepoDocPage'

export function NotesTab() {
  const { user } = useAuth()
  const canWrite = canEdit(user)
  const [notes, setNotes] = useState<RepoDoc[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')

  const load = useCallback(async () => {
    try {
      setNotes(await api.listRepoDocs('note'))
    } catch {
      setNotes([])
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (creating || selected) {
    return (
      <RepoDocPage
        kind="note"
        name={creating ? null : selected}
        canWrite={canWrite}
        section="Notes"
        noun="note"
        onBack={() => {
          setCreating(false)
          setSelected(null)
          load()
        }}
      />
    )
  }

  const q = search.trim().toLowerCase()
  const visible = (notes || []).filter(
    (n) => !q || `${n.title} ${n.excerpt} ${n.author}`.toLowerCase().includes(q),
  )

  const newButton = canWrite ? (
    <Button size="sm" icon={<FiPlus size={14} />} onClick={() => setCreating(true)}>
      New note
    </Button>
  ) : undefined

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Notes"
        subtitle="Notes and articles, stored in the company OS repo (note/). Click one to open it; the page is the editor."
        actions={
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <FiSearch size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes…"
                style={{ paddingLeft: 30, width: 220 }}
              />
            </div>
            {newButton}
          </div>
        }
      />

      {notes === null ? (
        <Card padding="lg">
          <div style={{ color: 'var(--text-muted)' }}>Loading notes…</div>
        </Card>
      ) : notes.length === 0 ? (
        <EmptyState
          icon={<FiFileText size={32} />}
          title="No notes yet"
          message="Write the first note or article. It is saved as markdown in the company OS repo under note/."
          action={newButton}
        />
      ) : (
        <Card padding="none">
          {visible.map((n) => {
            const snippet = snippetOf(n.excerpt)
            return (
              <div
                key={n.name}
                onClick={() => setSelected(n.name)}
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 'var(--space-3)',
                  padding: '12px var(--space-4)',
                  borderTop: '1px solid var(--border-secondary)',
                  cursor: 'pointer',
                }}
              >
                <FiFileText size={14} style={{ color: 'var(--text-muted)', flexShrink: 0, alignSelf: 'center' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {n.title || deslug(n.name)}
                  </div>
                  {snippet && (
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {snippet}
                    </div>
                  )}
                </div>
                <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', flexShrink: 0 }}>
                  {n.author && <span>{n.author} · </span>}
                  {(n.updatedAt || '').slice(0, 10)}
                </span>
              </div>
            )
          })}
          {visible.length === 0 && (
            <div style={{ padding: 'var(--space-4)', color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>
              No notes match “{search}”.
            </div>
          )}
        </Card>
      )}
    </div>
  )
}

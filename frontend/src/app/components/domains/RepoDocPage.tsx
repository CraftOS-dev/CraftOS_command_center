// @ts-nocheck
/**
 * RepoDocPage: one app-authored company_os document (a Note or an SOP) as a
 * Notion-style page. The page is the editor (RichEditor), no write/preview
 * split. Title, the kind's properties (renderProps) and the body autosave
 * (debounced) straight into the repo file via /xapi/company-os/repo-doc.
 */

import { ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { FiArrowLeft, FiTrash2 } from 'react-icons/fi'
import { toast } from 'react-toastify'

import { confirm } from '../common/confirm'
import { Button, Card } from '../ui'
import { PageHeader } from '../common/PageHeader'
import { RichEditor } from '../common/RichEditor'
import { api } from '../../api'
import type { RepoDocKind } from '../../types'

/** Repo folder per kind; mirrors REPO_DOC_KINDS in lib_company_docs.js. */
export const REPO_DOC_DIRS: Record<RepoDocKind, string> = { note: 'note', sop: 'operations/sops' }

/** Frontmatter keys every kind shares; anything else is the kind's metadata. */
const COMMON_KEYS = ['title', 'created', 'updated', 'author']

export const deslug = (name: string) =>
  name.replace(/\.md$/, '').replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

/** First meaningful body line, stripped of markdown syntax, for list rows. */
export function snippetOf(md: string): string {
  for (const raw of (md || '').split('\n')) {
    let line = raw.trim()
    if (!line || /^(#{1,6}\s|---|```|<!--)/.test(line)) continue
    line = line
      .replace(/<img\b[^>]*>/gi, '')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^(\d+\.|[-*+])\s+(\[[ xX]\]\s+)?/, '')
      .replace(/[*_`>#|]/g, '')
      .trim()
    if (line) return line.slice(0, 160)
  }
  return ''
}

export function RepoDocPage({
  kind,
  name,
  canWrite,
  onBack,
  section,
  noun,
  titlePlaceholder = 'Untitled',
  newBody = '',
  newMeta = {},
  renderProps,
}: {
  kind: RepoDocKind
  /** File name of an existing document; null opens a new one. */
  name: string | null
  canWrite: boolean
  onBack: () => void
  /** Section heading shown above the page, e.g. "Notes" or "SOPs". */
  section: string
  /** Singular noun for messages, e.g. "note" or "SOP". */
  noun: string
  titlePlaceholder?: string
  /** Markdown a new document starts with. */
  newBody?: string
  /** Metadata a new document starts with. */
  newMeta?: Record<string, string>
  /** Properties block rendered between the title and the body. */
  renderProps?: (p: { meta: Record<string, string>; setField: (key: string, value: string) => void; canWrite: boolean }) => ReactNode
}) {
  const dir = REPO_DOC_DIRS[kind]
  const [fileName, setFileName] = useState<string | null>(name)
  const [title, setTitle] = useState('')
  const [initialMd, setInitialMd] = useState(name ? '' : newBody)
  const [meta, setMeta] = useState<Record<string, string>>(name ? {} : newMeta)
  const [info, setInfo] = useState<{ created?: string; updated?: string; author?: string }>({})
  const [loaded, setLoaded] = useState(!name)
  const [saving, setSaving] = useState(false)
  const [dirtyUi, setDirtyUi] = useState(false)
  const [savedAt, setSavedAt] = useState('')

  const editorApi = useRef<{ getMarkdown: () => string } | null>(null)
  const fileNameRef = useRef<string | null>(name)
  const titleRef = useRef('')
  const metaRef = useRef<Record<string, string>>(name ? {} : newMeta)
  const initialMdRef = useRef(name ? '' : newBody)
  const dirtyRef = useRef(false)
  const savingRef = useRef(false)
  const pendingRef = useRef(false)
  const timerRef = useRef<any>(null)
  const docKeyRef = useRef(name || `new-${Math.random().toString(36).slice(2)}`)

  useEffect(() => {
    fileNameRef.current = fileName
  }, [fileName])
  useEffect(() => {
    titleRef.current = title
  }, [title])

  // Load an existing document.
  useEffect(() => {
    if (!name) return
    let alive = true
    api.companyDoc(`${dir}/${name}`).then(
      (doc) => {
        if (!alive) return
        const fm = doc.frontmatter || {}
        const m: Record<string, string> = {}
        for (const k of Object.keys(fm)) if (!COMMON_KEYS.includes(k)) m[k] = fm[k]
        setTitle(fm.title || deslug(name))
        initialMdRef.current = doc.md || ''
        setInitialMd(doc.md || '')
        metaRef.current = m
        setMeta(m)
        setInfo({ created: fm.created, updated: fm.updated, author: fm.author })
        setLoaded(true)
      },
      (e) => {
        toast.error(e?.message || `Could not load the ${noun}`)
        onBack()
      },
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name])

  const saveNow = useCallback(async () => {
    if (!canWrite) return
    if (savingRef.current) {
      pendingRef.current = true
      return
    }
    const content = editorApi.current ? editorApi.current.getMarkdown() : initialMdRef.current
    const t = titleRef.current.trim()
    // A brand-new page nobody has typed a title into yet: nothing to persist.
    if (!fileNameRef.current && !t && !content.trim()) return

    savingRef.current = true
    dirtyRef.current = false
    setSaving(true)
    try {
      const res = await api.saveRepoDoc({
        kind,
        name: fileNameRef.current || undefined,
        title: t || titlePlaceholder,
        content,
        meta: metaRef.current,
      })
      if (!fileNameRef.current) {
        fileNameRef.current = res.name
        setFileName(res.name)
      }
      setInfo({ created: res.createdAt, updated: res.updatedAt, author: res.author })
      setSavedAt(new Date().toLocaleTimeString().slice(0, 5))
      if (!dirtyRef.current) setDirtyUi(false)
    } catch (e: any) {
      dirtyRef.current = true
      setDirtyUi(true)
      toast.error(e?.message || 'Save failed')
    } finally {
      savingRef.current = false
      setSaving(false)
      if (pendingRef.current) {
        pendingRef.current = false
        saveNow()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canWrite, kind])

  const markDirty = useCallback(() => {
    dirtyRef.current = true
    setDirtyUi(true)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => saveNow(), 1600)
  }, [saveNow])

  const setField = useCallback(
    (key: string, value: string) => {
      const next = { ...metaRef.current, [key]: value }
      metaRef.current = next
      setMeta(next)
      markDirty()
    },
    [markDirty],
  )

  // Warn when closing the browser tab with unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (e: any) => {
      if (dirtyRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const goBack = async () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (dirtyRef.current) await saveNow()
    onBack()
  }

  const remove = async () => {
    if (!fileNameRef.current) {
      onBack()
      return
    }
    const label = titleRef.current || fileNameRef.current
    if (!(await confirm(`Delete "${label}"? This removes ${dir}/${fileNameRef.current} from the repo.`))) return
    try {
      await api.deleteRepoDoc(kind, fileNameRef.current)
      dirtyRef.current = false
      toast.success(`${noun.charAt(0).toUpperCase()}${noun.slice(1)} deleted`)
      onBack()
    } catch (e: any) {
      toast.error(e?.message || 'Delete failed')
    }
  }

  const status = saving ? 'Saving…' : dirtyUi ? 'Unsaved changes' : savedAt ? `Saved ${savedAt}` : fileName ? 'Saved' : `New ${noun}`

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title={section}
        subtitle={
          fileName
            ? `${dir}/${fileName}${info.author ? ` · ${info.author}` : ''}${info.created ? ` · created ${String(info.created).slice(0, 10)}` : ''}`
            : `Saved into the company OS repo as ${dir}/<slug>.md on first edit.`
        }
        actions={
          <>
            <span
              style={{
                fontSize: 'var(--font-size-xs)',
                color: saving || dirtyUi ? 'var(--color-warning)' : 'var(--text-muted)',
                alignSelf: 'center',
                whiteSpace: 'nowrap',
              }}
            >
              {status}
            </span>
            <Button size="sm" variant="ghost" icon={<FiArrowLeft size={13} />} onClick={goBack}>
              All {section}
            </Button>
            {canWrite && fileName && (
              <Button size="sm" variant="ghost" icon={<FiTrash2 size={13} />} onClick={remove}>
                Delete
              </Button>
            )}
          </>
        }
      />

      <Card padding="lg">
        {!loaded ? (
          <div style={{ color: 'var(--text-muted)' }}>Loading {noun}…</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value)
                markDirty()
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault()
                  saveNow()
                }
              }}
              readOnly={!canWrite}
              placeholder={titlePlaceholder}
              autoFocus={!name}
              style={{
                width: '100%',
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-sans)',
                fontSize: 28,
                fontWeight: 800,
                lineHeight: 1.2,
                padding: 0,
              }}
            />
            {renderProps && renderProps({ meta, setField, canWrite })}
            <RichEditor
              docKey={docKeyRef.current}
              value={initialMd}
              editable={canWrite}
              minHeight={420}
              onDirty={markDirty}
              onRequestSave={saveNow}
              apiRef={(a) => {
                editorApi.current = a
              }}
            />
          </div>
        )}
      </Card>
    </div>
  )
}

/**
 * NotesEditor, markdown notes with files and images INSIDE the text.
 *
 * Write tab: a textarea where pasting or dropping an image/file uploads it and
 * inserts it at the cursor (images as ![name](url) so they render inline with
 * the text; other files as [name](url) links). The Attach button does the
 * same via a file picker. Preview tab renders the markdown, images inline.
 */

import { useLayoutEffect, useRef, useState } from 'react'
import { FiEdit3, FiEye, FiPaperclip } from 'react-icons/fi'
import { toast } from 'react-toastify'

import { api } from '../../api'
import { Button, Textarea } from '../ui'
import { Markdown } from './Markdown'

export function NotesEditor({
  label = 'Notes',
  value,
  onChange,
  rows = 7,
  placeholder,
}: {
  label?: string
  value: string
  onChange: (next: string) => void
  rows?: number
  placeholder?: string
}) {
  const [tab, setTab] = useState<'write' | 'preview'>('write')
  const [uploading, setUploading] = useState(false)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const minPx = Math.max(180, rows * 18)

  const grow = () => {
    const ta = taRef.current
    if (!ta) return
    // Auto-grow textarea so there is no nested scrolling inside Notes; the page
    // scrolls instead.
    ta.style.height = 'auto'
    ta.style.height = `${Math.max(ta.scrollHeight, minPx)}px`
  }

  useLayoutEffect(() => {
    if (tab !== 'write') return
    grow()
  }, [tab, value, rows])

  const insertAtCursor = (snippet: string) => {
    const v = value || ''
    const ta = taRef.current
    if (!ta) {
      onChange(v + (v && !v.endsWith('\n') ? '\n' : '') + snippet)
      requestAnimationFrame(grow)
      return
    }

    const start = ta.selectionStart ?? v.length
    const end = ta.selectionEnd ?? v.length
    onChange(v.slice(0, start) + snippet + v.slice(end))

    requestAnimationFrame(() => {
      ta.focus()
      const pos = start + snippet.length
      try {
        ta.setSelectionRange(pos, pos)
      } catch {
        /* ignore */
      }
      grow()
    })
  }

  const uploadFiles = async (files: File[]) => {
    if (!files.length) return
    setUploading(true)
    try {
      const snippets = []
      for (const f of files) {
        const up = await api.uploadFile(f)
        snippets.push(up.kind === 'image' ? `![${up.name}](${up.url})` : `[${up.name}](${up.url})`)
      }
      insertAtCursor(`\n${snippets.join('\n')}\n`)
      toast.success(files.length === 1 ? 'Attached inline' : `${files.length} files attached inline`)
    } catch (e: any) {
      toast.error(e?.message || 'Upload failed')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 'var(--font-size-sm)', fontWeight: 500, color: 'var(--text-primary)', flex: 1 }}>{label}</span>
        <button
          type="button"
          onClick={() => setTab('write')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            background: 'transparent',
            border: 'none',
            padding: '2px 6px',
            cursor: 'pointer',
            fontSize: 'var(--font-size-xs)',
            color: tab === 'write' ? 'var(--color-primary)' : 'var(--text-muted)',
            borderBottom: tab === 'write' ? '2px solid var(--color-primary)' : '2px solid transparent',
          }}
        >
          <FiEdit3 size={11} /> Write
        </button>
        <button
          type="button"
          onClick={() => setTab('preview')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            background: 'transparent',
            border: 'none',
            padding: '2px 6px',
            cursor: 'pointer',
            fontSize: 'var(--font-size-xs)',
            color: tab === 'preview' ? 'var(--color-primary)' : 'var(--text-muted)',
            borderBottom: tab === 'preview' ? '2px solid var(--color-primary)' : '2px solid transparent',
          }}
        >
          <FiEye size={11} /> Preview
        </button>

        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".png,.jpg,.jpeg,.gif,.webp,.svg,.pdf,.txt,.md,.csv,.json,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
          style={{ display: 'none' }}
          onChange={(e) => uploadFiles(Array.from(e.target.files || []))}
        />
        <Button size="sm" variant="ghost" loading={uploading} icon={<FiPaperclip size={12} />} onClick={() => fileRef.current?.click()}>
          Attach
        </Button>
      </div>

      {tab === 'write' ? (
        <Textarea
          ref={taRef}
          rows={rows}
          value={value || ''}
          onChange={(e) => {
            onChange(e.target.value)
            requestAnimationFrame(grow)
          }}
          placeholder={placeholder || 'Write notes… paste or drop screenshots and they appear inline'}
          style={{
            resize: 'none',
            overflow: 'hidden',
            minHeight: minPx,
          }}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData?.files || [])
            if (files.length) {
              e.preventDefault()
              uploadFiles(files)
            }
          }}
          onDrop={(e) => {
            const files = Array.from(e.dataTransfer?.files || [])
            if (files.length) {
              e.preventDefault()
              uploadFiles(files)
            }
          }}
        />
      ) : (
        <div
          style={{
            border: '1px solid var(--border-primary)',
            background: 'var(--bg-primary)',
            padding: 'var(--space-3)',
            minHeight: minPx,
          }}
        >
          {value?.trim() ? (
            <Markdown source={value} />
          ) : (
            <span style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>Nothing to preview yet.</span>
          )}
        </div>
      )}

      <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
        Markdown. Paste, drop, or Attach, images render inline with the text; files become links. 10 MB per file.
      </span>
    </div>
  )
}

// @ts-nocheck
/**
 * Attachments — shared reference-document / image support for board cards.
 *
 * AttachmentsEditor: form control (upload a file or paste a URL, remove items,
 * image thumbnails). AttachmentBadges: compact card rendering — first image
 * as a thumbnail strip plus a paperclip count.
 */

import { useRef, useState } from 'react'
import { FiFile, FiPaperclip, FiPlus, FiUpload, FiX } from 'react-icons/fi'
import { toast } from 'react-toastify'

import { api } from '../../api'
import type { Attachment } from '../../types'
import { Button, Input } from '../ui'

const IMAGE_RE = /\.(png|jpe?g|gif|webp|svg)(\?|#|$)/i

export function AttachmentsEditor({
  value,
  onChange,
}: {
  value: Attachment[]
  onChange: (next: Attachment[]) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [linkDraft, setLinkDraft] = useState('')

  const upload = async (file: File) => {
    setUploading(true)
    try {
      const res = await api.uploadFile(file)
      onChange([...value, res])
    } catch (e: any) {
      toast.error(e?.message || 'Upload failed')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const addLink = () => {
    const url = linkDraft.trim()
    if (!url) return
    if (!/^https?:\/\//i.test(url) && !url.startsWith('/xapi/uploads/')) {
      toast.error('Paste a full http(s) URL')
      return
    }
    onChange([
      ...value,
      {
        name: decodeURIComponent(url.split('/').pop()?.split('?')[0] || url),
        url,
        kind: IMAGE_RE.test(url) ? 'image' : 'file',
      },
    ])
    setLinkDraft('')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
      <span style={{ fontSize: 'var(--font-size-sm)', fontWeight: 500, color: 'var(--text-primary)' }}>
        Attachments
      </span>

      {value.length > 0 && (
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          {value.map((a, idx) => (
            <div key={`${a.url}-${idx}`} style={{ position: 'relative' }}>
              {a.kind === 'image' ? (
                <a href={a.url} target="_blank" rel="noreferrer" title={a.name}>
                  <img
                    src={a.url}
                    alt={a.name}
                    style={{ width: 64, height: 64, objectFit: 'cover', border: '1px solid var(--border-primary)', display: 'block' }}
                  />
                </a>
              ) : (
                <a
                  href={a.url}
                  target="_blank"
                  rel="noreferrer"
                  title={a.name}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 8px',
                    border: '1px solid var(--border-primary)',
                    background: 'var(--bg-primary)',
                    color: 'var(--text-secondary)',
                    fontSize: 'var(--font-size-xs)',
                    textDecoration: 'none',
                    maxWidth: 180,
                  }}
                >
                  <FiFile size={12} style={{ flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
                </a>
              )}
              <button
                onClick={() => onChange(value.filter((_, i) => i !== idx))}
                title="Remove attachment"
                aria-label="Remove attachment"
                style={{
                  position: 'absolute',
                  top: -6,
                  right: -6,
                  width: 16,
                  height: 16,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'var(--text-primary)',
                  color: 'var(--bg-primary)',
                  border: 'none',
                  borderRadius: '50%',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                <FiX size={10} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
        <input
          ref={fileRef}
          type="file"
          accept=".png,.jpg,.jpeg,.gif,.webp,.svg,.pdf,.txt,.md,.csv,.json,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) upload(f)
          }}
        />
        <Button
          variant="secondary"
          size="sm"
          loading={uploading}
          icon={<FiUpload size={12} />}
          onClick={() => fileRef.current?.click()}
        >
          Upload
        </Button>
        <Input
          value={linkDraft}
          onChange={(e) => setLinkDraft(e.target.value)}
          placeholder="…or paste a link (doc, spec, screenshot)"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addLink()
            }
          }}
          style={{ height: 'var(--input-height-sm)' }}
        />
        <Button variant="ghost" size="sm" icon={<FiPlus size={12} />} onClick={addLink} disabled={!linkDraft.trim()}>
          Add
        </Button>
      </div>
      <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
        Images show as thumbnails on the card; up to 10 MB per file.
      </span>
    </div>
  )
}

export function AttachmentBadges({ attachments }: { attachments?: Attachment[] }) {
  const list = attachments || []
  if (list.length === 0) return null
  const image = list.find((a) => a.kind === 'image')
  return (
    <div style={{ marginTop: 6 }}>
      {image && (
        <img
          src={image.url}
          alt={image.name}
          style={{
            width: '100%',
            height: 64,
            objectFit: 'cover',
            border: '1px solid var(--border-secondary)',
            display: 'block',
          }}
        />
      )}
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          fontSize: 11,
          color: 'var(--text-muted)',
          marginTop: image ? 4 : 0,
        }}
      >
        <FiPaperclip size={11} /> {list.length}
      </span>
    </div>
  )
}

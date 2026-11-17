// @ts-nocheck
/**
 * RichEditor, Notion-style WYSIWYG page editor (Knowledge > Notes).
 *
 * The page IS the editor: one contentEditable surface styled with the same
 * .md-body rules the Markdown renderer uses, so what you type is what the
 * note looks like, no write/preview split. Content round-trips through
 * markdown (the storage format in the company_os repo):
 *
 *   load:  markdown ──mdToHtml (sanitized)──▶ contentEditable DOM
 *   save:  contentEditable DOM ──htmlToMd──▶ markdown
 *
 * Notion-isms:
 *   · toolbar: paragraph/H1-H3, bold, italic, inline code, lists, quote,
 *     divider, attach
 *   · markdown triggers: "# " "## " "### " "- " "1. " "> " at the start of an
 *     empty-ish block convert it in place
 *   · paste/drop an image or file → uploads → appears INLINE at the caret
 *   · Ctrl/Cmd+B / I native; Ctrl/Cmd+S saves
 *
 * Pasted rich text is inserted as plain text (predictable serialization);
 * formatting is applied in the editor itself.
 */

import { useEffect, useRef, useState } from 'react'
import { FiBold, FiCode, FiItalic, FiList, FiMinus, FiPaperclip, FiRotateCcw, FiTrash2 } from 'react-icons/fi'
import { toast } from 'react-toastify'

import { api } from '../../api'
import { mdToHtml } from './Markdown'

const escHtml = (s: string) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// ────────────────────────────────────────────────────────────────────────────
// DOM → markdown serializer (inverse of mdToHtml for the node set the editor
// can produce: headings, paragraphs, lists, quotes, pre, hr, tables, inline
// bold/italic/code/links/images).
// ────────────────────────────────────────────────────────────────────────────

/**
 * An image with an explicit width (set by the resize handle) serializes as a
 * raw <img width> tag, mdToHtml whitelists exactly that shape, so the size
 * survives the md round-trip and renders everywhere. Untouched images stay
 * plain markdown.
 */
function imgToMd(el: HTMLElement): string {
  const src = (el.getAttribute('src') || '').replace(/"/g, '%22')
  if (!src) return ''
  const alt = (el.getAttribute('alt') || '').replace(/[\[\]<>"]/g, '')
  const width = String(el.getAttribute('width') || '').replace(/[^\d%]/g, '')
  return width ? `<img src="${src}" alt="${alt}" width="${width}"/>` : `![${alt}](${src})`
}

/**
 * Plain text as markdown: "<" becomes &lt; (else "<name>" would read back as an
 * HTML tag and be dropped) and "&" is escaped only where it would otherwise
 * read as a character reference. Code keeps its raw text (see CODE / PRE).
 */
const textToMd = (s: string) =>
  s.replace(/&(?=[a-zA-Z][a-zA-Z0-9]*;|#\d+;|#x[0-9a-fA-F]+;)/g, '&amp;').replace(/</g, '&lt;')

function inlineMd(node: Node): string {
  let out = ''
  node.childNodes.forEach((c) => {
    if (c.nodeType === Node.TEXT_NODE) {
      out += textToMd((c.textContent || '').replace(/\s+/g, ' '))
      return
    }
    if (c.nodeType !== Node.ELEMENT_NODE) return
    const el = c as HTMLElement
    const tag = el.tagName
    if (tag === 'BR') {
      out += '\n'
    } else if (tag === 'STRONG' || tag === 'B') {
      const inner = inlineMd(el).trim()
      if (inner) out += `**${inner}**`
    } else if (tag === 'EM' || tag === 'I') {
      const inner = inlineMd(el).trim()
      if (inner) out += `*${inner}*`
    } else if (tag === 'CODE') {
      const txt = (el.textContent || '').replace(/\n/g, ' ').trim()
      if (txt) out += `\`${txt}\``
    } else if (tag === 'A') {
      const href = el.getAttribute('href') || ''
      const label = inlineMd(el).trim() || href
      out += href ? `[${label}](${href})` : label
    } else if (tag === 'IMG') {
      out += imgToMd(el)
    } else if (tag === 'UL' || tag === 'OL' || tag === 'TABLE' || tag === 'PRE') {
      // nested blocks handled by the block walker; skip here
    } else {
      out += inlineMd(el)
    }
  })
  return out
}

function listToMd(list: HTMLElement, out: string[], indent: string) {
  const ordered = list.tagName === 'OL'
  let idx = ordered ? (Number(list.getAttribute('start')) || 1) - 1 : 0
  list.childNodes.forEach((li) => {
    if (li.nodeType !== Node.ELEMENT_NODE || (li as HTMLElement).tagName !== 'LI') return
    idx += 1
    const el = li as HTMLElement
    const marker = ordered ? `${idx}. ` : '- '
    const text = inlineMd(el).replace(/\n+/g, ' ').trim()
    out.push(indent + marker + text)
    el.childNodes.forEach((sub) => {
      if (sub.nodeType === Node.ELEMENT_NODE) {
        const st = (sub as HTMLElement).tagName
        if (st === 'UL' || st === 'OL') listToMd(sub as HTMLElement, out, indent + '  ')
      }
    })
  })
}

function tableToMd(table: HTMLElement, out: string[]) {
  const rows: string[][] = []
  table.querySelectorAll('tr').forEach((tr) => {
    const cells: string[] = []
    tr.querySelectorAll('th,td').forEach((td) => cells.push(inlineMd(td).replace(/\n+/g, ' ').replace(/\|/g, '\\|').trim()))
    if (cells.length) rows.push(cells)
  })
  if (!rows.length) return
  const width = Math.max(...rows.map((r) => r.length))
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? '')
  out.push(`| ${pad(rows[0]).join(' | ')} |`)
  out.push(`|${Array.from({ length: width }, () => '---').join('|')}|`)
  rows.slice(1).forEach((r) => out.push(`| ${pad(r).join(' | ')} |`))
}

function blockToMd(node: Node, out: string[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    const t = (node.textContent || '').replace(/\s+/g, ' ').trim()
    if (t) out.push(t, '')
    return
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return
  const el = node as HTMLElement
  const tag = el.tagName
  const h = /^H([1-6])$/.exec(tag)
  if (h) {
    const text = inlineMd(el).replace(/\n+/g, ' ').trim()
    if (text) out.push('#'.repeat(Number(h[1])) + ' ' + text, '')
  } else if (tag === 'P' || tag === 'DIV') {
    // A div/p that only wraps blocks (e.g. centered groups), recurse.
    const hasBlockChild = Array.from(el.children).some((c) =>
      /^(H[1-6]|P|DIV|UL|OL|PRE|BLOCKQUOTE|TABLE|HR)$/.test(c.tagName),
    )
    if (hasBlockChild) {
      el.childNodes.forEach((c) => blockToMd(c, out))
      return
    }
    const text = inlineMd(el).trim()
    out.push(text, '')
  } else if (tag === 'BR') {
    out.push('')
  } else if (tag === 'UL' || tag === 'OL') {
    listToMd(el, out, '')
    out.push('')
  } else if (tag === 'BLOCKQUOTE') {
    const text = inlineMd(el).trim()
    text.split('\n').forEach((line) => out.push('> ' + line.trim()))
    out.push('')
  } else if (tag === 'PRE') {
    const code = (el.textContent || '').replace(/\n$/, '')
    out.push('```', code, '```', '')
  } else if (tag === 'HR') {
    out.push('---', '')
  } else if (tag === 'TABLE') {
    tableToMd(el, out)
    out.push('')
  } else if (el.classList && el.classList.contains('md-table-wrap')) {
    el.childNodes.forEach((c) => blockToMd(c, out))
  } else if (tag === 'IMG') {
    const md = imgToMd(el)
    if (md) out.push(md, '')
  } else {
    const text = inlineMd(el).trim()
    if (text) out.push(text, '')
  }
}

export function htmlToMd(root: HTMLElement): string {
  const out: string[] = []
  root.childNodes.forEach((n) => blockToMd(n, out))
  // Trim leading/trailing blanks; collapse runs of blank lines to one.
  const lines: string[] = []
  for (const l of out) {
    const line = l.replace(/ /g, ' ').replace(/\s+$/g, '')
    if (line === '' && (lines.length === 0 || lines[lines.length - 1] === '')) continue
    lines.push(line)
  }
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  return lines.join('\n')
}

// ────────────────────────────────────────────────────────────────────────────
// Editor component
// ────────────────────────────────────────────────────────────────────────────

const BLOCK_TRIGGERS: Record<string, { kind: 'block'; value: string } | { kind: 'list'; value: 'ul' | 'ol' }> = {
  '#': { kind: 'block', value: '<h1>' },
  '##': { kind: 'block', value: '<h2>' },
  '###': { kind: 'block', value: '<h3>' },
  '-': { kind: 'list', value: 'ul' },
  '*': { kind: 'list', value: 'ul' },
  '1.': { kind: 'list', value: 'ol' },
  '>': { kind: 'block', value: '<blockquote>' },
  '```': { kind: 'block', value: '<pre>' },
}

export function RichEditor({
  docKey,
  value,
  editable = true,
  placeholder = 'Start writing… paste images and files straight in, or type "# " for a heading.',
  minHeight = 360,
  onDirty,
  onRequestSave,
  apiRef,
}: {
  /** Identity of the loaded document, content resets only when this changes. */
  docKey: string
  /** Markdown source applied when docKey changes. */
  value: string
  editable?: boolean
  placeholder?: string
  minHeight?: number
  onDirty?: () => void
  onRequestSave?: () => void
  apiRef?: (api: { getMarkdown: () => string } | null) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const savedRange = useRef<Range | null>(null)
  const [uploading, setUploading] = useState(false)
  const [empty, setEmpty] = useState(true)

  // Image selection + resize (Notion-style): click an image to select it, then
  // drag a side/corner handle or pick a preset width. Geometry is kept in
  // wrapper-relative pixels so the overlay tracks the image exactly.
  const wrapRef = useRef<HTMLDivElement>(null)
  const selImgRef = useRef<HTMLImageElement | null>(null)
  const [imgBox, setImgBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null)
  const [dragWidth, setDragWidth] = useState<number | null>(null)

  const clearImg = () => {
    if (!selImgRef.current) return
    selImgRef.current = null
    setImgBox(null)
  }

  const measureImg = () => {
    const img = selImgRef.current
    const wrap = wrapRef.current
    if (!img || !wrap || !img.isConnected) {
      clearImg()
      return
    }
    const r = img.getBoundingClientRect()
    const w = wrap.getBoundingClientRect()
    setImgBox({ top: r.top - w.top, left: r.left - w.left, width: r.width, height: r.height })
  }

  // Seed content only when the document identity changes. demote=false keeps
  // heading levels exact so md → html → md round-trips cleanly.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    selImgRef.current = null
    setImgBox(null)
    el.innerHTML = mdToHtml(value || '', undefined, undefined, false)
    setEmpty(!el.textContent?.trim() && !el.querySelector('img'))
    try { document.execCommand('defaultParagraphSeparator', false, 'p') } catch { /* ignore */ }
    // Firefox ships its own image-resize grips inside contentEditable; ours
    // replace them so every browser behaves the same.
    try { document.execCommand('enableObjectResizing', false, 'false') } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey])

  useEffect(() => {
    if (!apiRef) return
    apiRef({ getMarkdown: () => (ref.current ? htmlToMd(ref.current) : '') })
    return () => apiRef(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep the overlay glued to the image on scroll / resize; drop the selection
  // when the user clicks anywhere outside the editor surface.
  useEffect(() => {
    const onReflow = () => {
      if (selImgRef.current) measureImg()
    }
    const onDown = (e: MouseEvent) => {
      if (!selImgRef.current) return
      if (wrapRef.current && wrapRef.current.contains(e.target as Node)) return
      clearImg()
    }
    window.addEventListener('resize', onReflow)
    window.addEventListener('scroll', onReflow, true)
    document.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('resize', onReflow)
      window.removeEventListener('scroll', onReflow, true)
      document.removeEventListener('mousedown', onDown)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const markDirty = () => {
    const el = ref.current
    if (el) setEmpty(!el.textContent?.trim() && !el.querySelector('img'))
    if (selImgRef.current) measureImg()
    onDirty?.()
  }

  const selectImg = (img: HTMLImageElement) => {
    selImgRef.current = img
    if (!img.complete) img.addEventListener('load', () => measureImg(), { once: true })
    // Park the caret right after the image so typing continues there.
    try {
      ref.current?.focus({ preventScroll: true })
      const sel = window.getSelection()
      const r = document.createRange()
      r.setStartAfter(img)
      r.collapse(true)
      sel?.removeAllRanges()
      sel?.addRange(r)
    } catch { /* ignore */ }
    measureImg()
  }

  /** '' resets to the original size; '50%' is responsive; '320' is pixels. */
  const setImgWidth = (w: string) => {
    const img = selImgRef.current
    if (!img) return
    if (w) img.setAttribute('width', w)
    else img.removeAttribute('width')
    img.removeAttribute('height')
    img.style.removeProperty('width')
    img.style.removeProperty('height')
    requestAnimationFrame(() => measureImg())
    markDirty()
  }

  const deleteSelectedImg = () => {
    const img = selImgRef.current
    if (!img) return
    img.remove()
    clearImg()
    markDirty()
  }

  const startResize = (e: any, side: 'left' | 'right' | 'corner') => {
    const img = selImgRef.current
    const el = ref.current
    if (!img || !el) return
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const startW = img.getBoundingClientRect().width
    const maxW = el.clientWidth
    const dir = side === 'left' ? -1 : 1
    img.removeAttribute('height')
    img.style.removeProperty('width')
    img.style.removeProperty('height')
    const onMove = (ev: PointerEvent) => {
      const w = Math.round(Math.max(40, Math.min(maxW, startW + (ev.clientX - startX) * dir)))
      img.setAttribute('width', String(w))
      setDragWidth(w)
      measureImg()
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setDragWidth(null)
      measureImg()
      markDirty()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const exec = (cmd: string, val?: string) => {
    ref.current?.focus()
    try { document.execCommand(cmd, false, val) } catch { /* ignore */ }
    markDirty()
  }

  const inlineCode = () => {
    const sel = window.getSelection()
    const text = sel?.toString() || ''
    if (!text.trim()) {
      toast.info('Select some text first, then press the code button')
      return
    }
    exec('insertHTML', `<code>${escHtml(text)}</code>`)
  }

  const keepRange = () => {
    const sel = window.getSelection()
    if (sel && sel.rangeCount && ref.current?.contains(sel.getRangeAt(0).startContainer)) {
      savedRange.current = sel.getRangeAt(0).cloneRange()
    }
  }

  const insertAtSavedRange = (html: string) => {
    const el = ref.current
    if (!el) return
    el.focus()
    const sel = window.getSelection()
    if (savedRange.current && sel) {
      try {
        sel.removeAllRanges()
        sel.addRange(savedRange.current)
      } catch { /* fall through, caret to end */ }
    }
    if (!sel || !sel.rangeCount || !el.contains(sel.getRangeAt(0).startContainer)) {
      const r = document.createRange()
      r.selectNodeContents(el)
      r.collapse(false)
      sel?.removeAllRanges()
      sel?.addRange(r)
    }
    try { document.execCommand('insertHTML', false, html) } catch { /* ignore */ }
    markDirty()
  }

  const uploadFiles = async (files: File[]) => {
    if (!files.length) return
    keepRange()
    setUploading(true)
    try {
      const parts: string[] = []
      for (const f of files) {
        const up = await api.uploadFile(f)
        parts.push(
          up.kind === 'image'
            ? `<img src="${escHtml(up.url)}" alt="${escHtml(up.name)}"/>`
            : `<a href="${escHtml(up.url)}" target="_blank" rel="noreferrer">${escHtml(up.name)}</a>`,
        )
      }
      insertAtSavedRange(parts.join('<br/>'))
    } catch (e: any) {
      toast.error(e?.message || 'Upload failed')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  // "# " / "- " / "1. " / "> " / "``` " markdown triggers at block start.
  const onKeyDown = (e: any) => {
    if (selImgRef.current) {
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        deleteSelectedImg()
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        clearImg()
        return
      }
      if (!(e.ctrlKey || e.metaKey)) clearImg()
    }
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 's') {
      e.preventDefault()
      onRequestSave?.()
      return
    }
    if (e.key !== ' ') return
    try {
      const sel = window.getSelection()
      if (!sel || !sel.isCollapsed || !sel.rangeCount) return
      const r = sel.getRangeAt(0)
      let block: any = r.startContainer
      while (block && block !== ref.current) {
        if (block.nodeType === Node.ELEMENT_NODE && /^(P|DIV|H[1-6]|BLOCKQUOTE|PRE|LI)$/.test(block.tagName)) break
        block = block.parentNode
      }
      if (!block || block === ref.current || block.tagName === 'LI' || block.tagName === 'PRE') return
      const text = (block.textContent || '').replace(/ /g, ' ')
      const trigger = BLOCK_TRIGGERS[text]
      if (!trigger) return
      e.preventDefault()
      block.textContent = ''
      const range = document.createRange()
      range.selectNodeContents(block)
      range.collapse(true)
      sel.removeAllRanges()
      sel.addRange(range)
      if (trigger.kind === 'list') {
        document.execCommand(trigger.value === 'ul' ? 'insertUnorderedList' : 'insertOrderedList', false)
      } else {
        document.execCommand('formatBlock', false, trigger.value)
      }
      markDirty()
    } catch { /* fall back to a normal space */ }
  }

  const toolBtn = (label: any, title: string, onClick: () => void, wide = false) => (
    <button
      type="button"
      title={title}
      onMouseDown={(e) => e.preventDefault() /* keep the editor selection */}
      onClick={onClick}
      style={{
        minWidth: wide ? 34 : 26,
        height: 26,
        padding: '0 6px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        border: '1px solid transparent',
        color: 'var(--text-secondary)',
        cursor: 'pointer',
        fontFamily: 'var(--font-sans)',
        fontSize: 11,
        fontWeight: 700,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = 'var(--bg-tertiary)'
        e.currentTarget.style.color = 'var(--text-primary)'
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'transparent'
        e.currentTarget.style.color = 'var(--text-secondary)'
      }}
    >
      {label}
    </button>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      {editable && (
        <div
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 3,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            flexWrap: 'wrap',
            padding: '4px 0 6px',
            background: 'var(--bg-secondary)',
            borderBottom: '1px solid var(--border-secondary)',
            marginBottom: 'var(--space-3)',
          }}
        >
          {toolBtn('¶', 'Paragraph', () => exec('formatBlock', '<p>'))}
          {toolBtn('H1', 'Heading 1, or type "# "', () => exec('formatBlock', '<h1>'))}
          {toolBtn('H2', 'Heading 2, or type "## "', () => exec('formatBlock', '<h2>'))}
          {toolBtn('H3', 'Heading 3, or type "### "', () => exec('formatBlock', '<h3>'))}
          <span style={{ width: 1, height: 16, background: 'var(--border-secondary)', margin: '0 4px' }} />
          {toolBtn(<FiBold size={13} />, 'Bold (Ctrl+B)', () => exec('bold'))}
          {toolBtn(<FiItalic size={13} />, 'Italic (Ctrl+I)', () => exec('italic'))}
          {toolBtn(<FiCode size={13} />, 'Inline code (select text first)', inlineCode)}
          <span style={{ width: 1, height: 16, background: 'var(--border-secondary)', margin: '0 4px' }} />
          {toolBtn(<FiList size={13} />, 'Bullet list, or type "- "', () => exec('insertUnorderedList'))}
          {toolBtn('1.', 'Numbered list, or type "1. "', () => exec('insertOrderedList'))}
          {toolBtn('❝', 'Quote, or type "> "', () => exec('formatBlock', '<blockquote>'))}
          {toolBtn('{ }', 'Code block, or type "``` "', () => exec('formatBlock', '<pre>'), true)}
          {toolBtn(<FiMinus size={13} />, 'Divider', () => exec('insertHorizontalRule'))}
          <span style={{ width: 1, height: 16, background: 'var(--border-secondary)', margin: '0 4px' }} />
          {toolBtn(<FiPaperclip size={13} />, 'Attach image or file (or just paste / drop one)', () => fileRef.current?.click())}
          {uploading && (
            <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', marginLeft: 6 }}>Uploading…</span>
          )}
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.gif,.webp,.svg,.pdf,.txt,.md,.csv,.json,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
            style={{ display: 'none' }}
            onChange={(e) => uploadFiles(Array.from(e.target.files || []))}
          />
        </div>
      )}

      <div ref={wrapRef} style={{ position: 'relative' }}>
        {editable && imgBox && (
          <ImageResizeOverlay
            box={imgBox}
            dragWidth={dragWidth}
            currentWidth={selImgRef.current?.getAttribute('width') || ''}
            onStartResize={startResize}
            onPreset={setImgWidth}
            onDelete={deleteSelectedImg}
          />
        )}
        {editable && empty && (
          <div
            style={{
              position: 'absolute',
              top: 6,
              left: 0,
              color: 'var(--text-muted)',
              fontSize: 'var(--font-size-sm)',
              pointerEvents: 'none',
            }}
          >
            {placeholder}
          </div>
        )}
        <div
          ref={ref}
          className="md-body richpage"
          contentEditable={editable}
          role="textbox"
          aria-multiline="true"
          aria-label="Rich text editor"
          suppressContentEditableWarning
          spellCheck
          style={{
            minHeight,
            outline: 'none',
            fontSize: 'var(--font-size-sm)',
            lineHeight: 1.65,
            color: 'var(--text-primary)',
            overflowWrap: 'break-word',
            caretColor: 'var(--color-primary)',
            paddingBottom: 60,
          }}
          onInput={markDirty}
          onKeyDown={onKeyDown}
          onMouseDown={(e) => {
            if (!editable) return
            const t = e.target as HTMLElement
            if (t && t.tagName === 'IMG') {
              // Select instead of starting a native image drag.
              e.preventDefault()
              selectImg(t as HTMLImageElement)
            } else {
              clearImg()
            }
          }}
          onPaste={(e) => {
            if (!editable) return
            const files = Array.from(e.clipboardData?.files || [])
            e.preventDefault()
            if (files.length) {
              uploadFiles(files)
            } else {
              const text = e.clipboardData?.getData('text/plain') || ''
              if (text) document.execCommand('insertText', false, text)
              markDirty()
            }
          }}
          onDrop={(e) => {
            if (!editable) return
            const files = Array.from(e.dataTransfer?.files || [])
            if (files.length) {
              e.preventDefault()
              uploadFiles(files)
            }
          }}
          onDragOver={(e) => {
            if (editable) e.preventDefault()
          }}
        />
      </div>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// Image resize overlay, outline + left/right/corner drag handles + a small
// size toolbar (25 / 50 / 75 / 100 %, original, delete). Sits in the editor's
// relative wrapper at the selected image's measured box; only the handles and
// toolbar take pointer events, so the image underneath stays clickable.
// ────────────────────────────────────────────────────────────────────────────

const WIDTH_PRESETS = ['25%', '50%', '75%', '100%']

function ImageResizeOverlay({
  box,
  dragWidth,
  currentWidth,
  onStartResize,
  onPreset,
  onDelete,
}: {
  box: { top: number; left: number; width: number; height: number }
  dragWidth: number | null
  currentWidth: string
  onStartResize: (e: any, side: 'left' | 'right' | 'corner') => void
  onPreset: (w: string) => void
  onDelete: () => void
}) {
  // Toolbar sits inside the image's top-right when there's room, else below.
  const inside = box.width >= 230 && box.height >= 70
  const sideHandleH = Math.max(24, Math.min(56, box.height * 0.35))

  const handle = (side: 'left' | 'right' | 'corner') => (
    <div
      key={side}
      title="Drag to resize"
      onPointerDown={(e) => onStartResize(e, side)}
      style={{
        position: 'absolute',
        pointerEvents: 'auto',
        background: 'var(--color-primary)',
        border: '2px solid var(--bg-secondary)',
        touchAction: 'none',
        ...(side === 'corner'
          ? { width: 12, height: 12, right: -7, bottom: -7, cursor: 'nwse-resize', borderRadius: 3 }
          : {
              width: 8,
              height: sideHandleH,
              top: '50%',
              transform: 'translateY(-50%)',
              [side]: -5,
              cursor: 'ew-resize',
              borderRadius: 4,
            }),
      }}
    />
  )

  const chip = (label: any, title: string, onClick: () => void, active = false) => (
    <button
      type="button"
      title={title}
      onMouseDown={(e) => e.preventDefault() /* keep the editor selection */}
      onClick={onClick}
      style={{
        height: 22,
        minWidth: 30,
        padding: '0 6px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: 'none',
        background: active ? 'var(--color-primary)' : 'transparent',
        color: active ? '#fff' : 'var(--text-secondary)',
        fontFamily: 'var(--font-sans)',
        fontSize: 10,
        fontWeight: 700,
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  )

  return (
    <div
      style={{
        position: 'absolute',
        top: box.top,
        left: box.left,
        width: box.width,
        height: box.height,
        outline: '2px solid var(--color-primary)',
        outlineOffset: 1,
        pointerEvents: 'none',
        zIndex: 2,
      }}
    >
      <div
        style={{
          position: 'absolute',
          ...(inside ? { top: 6, right: 6 } : { top: box.height + 8, left: 0 }),
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          padding: 2,
          pointerEvents: 'auto',
          background: 'var(--bg-primary)',
          border: '1px solid var(--border-primary)',
          boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
          whiteSpace: 'nowrap',
        }}
      >
        {dragWidth != null ? (
          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-primary)', padding: '3px 8px', fontFamily: 'var(--font-mono)' }}>
            {dragWidth}px
          </span>
        ) : (
          <>
            {WIDTH_PRESETS.map((w) => chip(w, `Width ${w} of the page`, () => onPreset(w), currentWidth === w))}
            <span style={{ width: 1, height: 14, background: 'var(--border-secondary)', margin: '0 2px' }} />
            {chip(<FiRotateCcw size={11} />, 'Original size', () => onPreset(''), currentWidth === '')}
            {chip(<FiTrash2 size={11} />, 'Remove image (or press Delete)', onDelete)}
          </>
        )}
      </div>
      {handle('left')}
      {handle('right')}
      {handle('corner')}
    </div>
  )
}

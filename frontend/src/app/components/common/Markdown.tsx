// @ts-nocheck
/**
 * Markdown — minimal, dependency-free renderer for README-style content.
 *
 * Markdown: headings, bold/italic, inline code, fenced code, links, images,
 * lists, blockquotes, rules, paragraphs.
 *
 * HTML in the source is handled by whitelist: <img>, <a>, <br> and centered
 * <div|p align="center"> blocks are converted to sanitized equivalents
 * (READMEs lean on these for logos and badge rows); every other tag is
 * stripped, and all remaining text is escaped — nothing unsanitized survives.
 *
 * Relative asset/link paths resolve against `assetBase` / `linkBase`
 * (e.g. raw.githubusercontent.com for a bound repo).
 */

interface MarkdownProps {
  source: string
  /** Base URL for relative image srcs, e.g. https://raw.githubusercontent.com/o/r/main/ */
  assetBase?: string
  /** Base URL for relative link hrefs, e.g. https://github.com/o/r/blob/main/ */
  linkBase?: string
}

// Existing character references (&lt; &amp; &#39; …) pass through, so text
// written as `&lt;name>` renders as "<name>" (CommonMark semantics).
const esc = (s: string) =>
  s
    .replace(/&(?![a-zA-Z][a-zA-Z0-9]*;|#\d+;|#x[0-9a-fA-F]+;)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

// Code is literal: every character is escaped, references included.
const escCode = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const escAttr = (s: string) => esc(s).replace(/'/g, '&#39;')

function attr(tag: string, name: string): string {
  const m = tag.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : ''
}

function resolveUrl(url: string, base?: string): string | null {
  const u = (url || '').trim()
  if (!u || u.startsWith('data:') || u.startsWith('javascript:')) return null
  if (/^https?:\/\//i.test(u)) return u
  // Same-origin absolute paths (e.g. /api/files/uploads/… from pasted notes
  // images) are safe and need no base.
  if (u.startsWith('/') && !u.startsWith('//')) return u
  if (u.startsWith('#')) return null
  if (!base) return null
  return base + u.replace(/^\.?\//, '')
}

export function Markdown({ source, assetBase, linkBase }: MarkdownProps) {
  return (
    <div
      className="md-body"
      // All text is escaped before transformation; only whitelisted,
      // sanitized tags are re-injected via tokens.
      dangerouslySetInnerHTML={{ __html: mdToHtml(source, assetBase, linkBase) }}
      style={{
        fontSize: 'var(--font-size-sm)',
        lineHeight: 1.65,
        color: 'var(--text-primary)',
        overflowWrap: 'break-word',
      }}
    />
  )
}

// Exported for the RichEditor (Knowledge > Notes): it seeds its contentEditable
// surface with this sanitized HTML, so editing and rendering share one pipeline.
// `demote=false` keeps heading levels EXACT (# stays h1), required for the
// editor's md→html→md round-trip; the default demotes for README-style display
// where the page owns the h1.
export function mdToHtml(src: string, assetBase?: string, linkBase?: string, demote = true): string {
  // ── 1) Convert whitelisted HTML to placeholder tokens on the RAW source ──
  const tokens: string[] = []
  const tok = (html: string) => {
    tokens.push(html)
    return `\u0000TK${tokens.length - 1}\u0000`
  }

  let raw = src.replace(/\r\n?/g, '\n')

  // Shield code (fenced blocks, then inline spans) from the HTML pass so a
  // literal <img> or <name> inside code shows as written; restored at the end.
  const shields: string[] = []
  const shield = (code: string) => {
    shields.push(code)
    return `\u0001SH${shields.length - 1}\u0001`
  }
  raw = raw.replace(/(^|\n)(```[^\n]*\n)([\s\S]*?)(?=\n```[ \t]*(?:\n|$))/g, (_m, lead, open, body) => lead + open + shield(body))
  raw = raw.replace(/`([^`\n]+)`/g, (_m, code) => '`' + shield(code) + '`')

  raw = raw.replace(/<!--[\s\S]*?-->/g, '')

  raw = raw.replace(/<img\b[^>]*\/?>/gi, (m) => {
    const url = resolveUrl(attr(m, 'src'), assetBase)
    if (!url) return attr(m, 'alt')
    const width = attr(m, 'width').replace(/[^\d%]/g, '')
    return tok(
      `<img src="${escAttr(url)}" alt="${escAttr(attr(m, 'alt'))}"${width ? ` width="${width}"` : ''} loading="lazy"/>`,
    )
  })
  raw = raw.replace(/<a\b[^>]*>/gi, (m) => {
    const url = resolveUrl(attr(m, 'href'), linkBase)
    return url ? tok(`<a href="${escAttr(url)}" target="_blank" rel="noreferrer">`) : ''
  })
  raw = raw.replace(/<\/a>/gi, () => tok('</a>'))
  raw = raw.replace(/<br\s*\/?>/gi, () => tok('<br/>'))
  raw = raw.replace(/<(?:div|p)\b[^>]*align\s*=\s*["']?center["']?[^>]*>/gi, () =>
    tok('<div style="text-align:center">'),
  )
  raw = raw.replace(/<\/(?:div|p)>/gi, () => tok('</div>'))
  // Everything else: drop the tags, keep their inner text
  raw = raw.replace(/<\/?[a-zA-Z][^>]*>/g, '')

  // ── 2) Escape + markdown transforms ──────────────────────────────────────
  const inline = (text: string): string =>
    text
      .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, (_m, alt, url) => {
        const u = resolveUrl(url, assetBase)
        return u ? `<img src="${escAttr(u)}" alt="${escAttr(alt)}" loading="lazy"/>` : alt
      })
      .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (_m, label, url) => {
        const u = resolveUrl(url, linkBase)
        return u ? `<a href="${escAttr(u)}" target="_blank" rel="noreferrer">${label}</a>` : label
      })
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')

  const lines = esc(raw).split('\n')
  const out: string[] = []
  let i = 0

  // Open lists, outermost first. Items nest by indentation; each item's <li>
  // stays open so a deeper list lands inside it.
  const listStack: { type: 'ul' | 'ol'; indent: number }[] = []
  const closeList = () => {
    while (listStack.length) out.push(`</li></${listStack.pop()!.type}>`)
  }

  while (i < lines.length) {
    const line = lines[i]

    if (/^```/.test(line)) {
      closeList()
      const buf: string[] = []
      i++
      while (i < lines.length && !/^```/.test(lines[i])) {
        buf.push(lines[i])
        i++
      }
      i++
      out.push(`<pre><code>${buf.join('\n')}</code></pre>`)
      continue
    }

    const h = line.match(/^(#{1,6})\s+(.*)/)
    if (h) {
      closeList()
      const level = demote ? Math.min(h[1].length + 1, 6) : h[1].length // demote: page owns h1
      out.push(`<h${level}>${inline(h[2])}</h${level}>`)
      i++
      continue
    }

    const li = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/)
    if (li) {
      const indent = li[1].replace(/\t/g, '    ').length
      const type: 'ul' | 'ol' = /\d/.test(li[2]) ? 'ol' : 'ul'
      const top = () => listStack[listStack.length - 1]
      while (listStack.length && top().indent > indent) out.push(`</li></${listStack.pop()!.type}>`)
      if (listStack.length && top().indent === indent && top().type !== type) {
        out.push(`</li></${listStack.pop()!.type}>`)
      }
      if (listStack.length && top().indent === indent) {
        out.push('</li>')
      } else {
        const start = type === 'ol' ? parseInt(li[2], 10) : 1
        out.push(start !== 1 ? `<ol start="${start}">` : `<${type}>`)
        listStack.push({ type, indent })
      }
      out.push(`<li>${inline(li[3])}`)
      i++
      continue
    }

    if (/^\s*&gt;\s?/.test(line)) {
      closeList()
      out.push(`<blockquote>${inline(line.replace(/^\s*&gt;\s?/, ''))}</blockquote>`)
      i++
      continue
    }

    // GFM table: a |…| row followed by a |---|---| separator row.
    if (
      /^\s*\|.*\|\s*$/.test(line) &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1]) &&
      /-/.test(lines[i + 1])
    ) {
      closeList()
      const splitRow = (l: string) =>
        l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
      const headers = splitRow(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        rows.push(splitRow(lines[i]))
        i++
      }
      let t = '<div class="md-table-wrap"><table><thead><tr>'
      t += headers.map((h) => `<th>${inline(h)}</th>`).join('')
      t += '</tr></thead><tbody>'
      for (const r of rows) {
        t += '<tr>' + headers.map((_h, ci) => `<td>${inline(r[ci] ?? '')}</td>`).join('') + '</tr>'
      }
      t += '</tbody></table></div>'
      out.push(t)
      continue
    }

    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      closeList()
      out.push('<hr/>')
      i++
      continue
    }

    if (line.trim() === '') {
      closeList()
      i++
      continue
    }

    closeList()
    out.push(`<p>${inline(line)}</p>`)
    i++
  }
  closeList()

  // ── 3) Re-inject sanitized whitelisted HTML, then the literal code ────────
  return out
    .join('\n')
    .replace(/\u0000TK(\d+)\u0000/g, (_m, n) => tokens[Number(n)] ?? '')
    .replace(/\u0001SH(\d+)\u0001/g, (_m, n) => escCode(shields[Number(n)] ?? ''))
}

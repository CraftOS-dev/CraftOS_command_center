// @ts-nocheck
/**
 * Knowledge > Repo, the whole company_os repo as a classic explorer tree
 * (expand boxes, dotted guides, lazy-loaded folders) with a preview/download
 * pane. READ-ONLY: view and download, never write. money/** is admin-gated
 * server-side, same as the asset route.
 */

import { useEffect, useState } from 'react'
import {
  FiDownload,
  FiExternalLink,
  FiFile,
  FiFileText,
  FiFolder,
  FiGrid,
  FiHardDrive,
  FiImage,
  FiLock,
} from 'react-icons/fi'
import { toast } from 'react-toastify'

import { Card } from '../ui'
import { Markdown } from '../common/Markdown'
import { PageHeader } from '../common/PageHeader'
import { api } from '../../api'

const TEXT_EXTS = new Set(['md', 'txt', 'json', 'csv', 'py', 'js', 'ts', 'tsx', 'jsx', 'yml', 'yaml', 'toml', 'html', 'css', 'xml', 'sh', 'bat', 'ps1', 'sql', 'ini', 'cfg', 'log', 'drawio'])
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'])

const extOf = (name: string) => {
  const i = name.lastIndexOf('.')
  return i >= 0 ? name.slice(i + 1).toLowerCase() : ''
}

const fmtSize = (n: number) => {
  if (!n) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

function FileIcon({ name }: { name: string }) {
  const ext = extOf(name)
  if (IMAGE_EXTS.has(ext)) return <FiImage size={13} style={{ color: '#A855F7', flexShrink: 0 }} />
  if (ext === 'xlsx' || ext === 'csv') return <FiGrid size={13} style={{ color: '#22C55E', flexShrink: 0 }} />
  if (ext === 'pdf') return <FiFileText size={13} style={{ color: '#EF4444', flexShrink: 0 }} />
  if (TEXT_EXTS.has(ext)) return <FiFileText size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
  return <FiFile size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
}

export function RepoBrowserTab() {
  // dir path -> entries (undefined = not loaded, null = loading)
  const [children, setChildren] = useState<Record<string, any>>({})
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ '': true })
  const [selected, setSelected] = useState<{ path: string; name: string; size: number } | null>(null)

  const loadDir = async (dir: string) => {
    setChildren((c) => ({ ...c, [dir]: c[dir] ?? null }))
    try {
      const res = await api.companyTree(dir)
      setChildren((c) => ({ ...c, [dir]: res.entries }))
    } catch (e: any) {
      setChildren((c) => ({ ...c, [dir]: 'error:' + (e?.message || 'failed') }))
      if (String(e?.message || '').includes('admin')) toast.error('That folder is admin-only')
    }
  }

  useEffect(() => {
    loadDir('')
  }, [])

  const toggle = (dir: string) => {
    const open = !expanded[dir]
    setExpanded((x) => ({ ...x, [dir]: open }))
    if (open && children[dir] === undefined) loadDir(dir)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PageHeader
        title="Repo"
        subtitle="The whole company_os repository as a tree, click a file to preview it, use Download to save a copy. Read and download only: nothing here writes to the repo."
      />
      <Card padding="none">
        <div style={{ display: 'flex', minHeight: 480, maxHeight: '72vh' }}>
          {/* Tree pane */}
          <div
            style={{
              width: 340,
              flexShrink: 0,
              overflowY: 'auto',
              overflowX: 'auto',
              borderRight: '1px solid var(--border-primary)',
              padding: '8px 6px',
              fontSize: 'var(--font-size-sm)',
            }}
          >
            {/* Root */}
            <TreeRow
              depth={0}
              isDir
              open={!!expanded['']}
              icon={<FiHardDrive size={13} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />}
              label="company_os"
              selected={false}
              onToggle={() => toggle('')}
              onClick={() => toggle('')}
            />
            {expanded[''] && (
              <TreeChildren
                dir=""
                depth={1}
                children={children}
                expanded={expanded}
                selectedPath={selected?.path || null}
                onToggle={toggle}
                onSelect={setSelected}
              />
            )}
          </div>

          {/* Preview pane */}
          <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: 'var(--space-4)' }}>
            {selected ? (
              <FilePreview key={selected.path} file={selected} />
            ) : (
              <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)', paddingTop: 40, textAlign: 'center' }}>
                Select a file on the left to preview it here.
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  )
}

function TreeChildren({ dir, depth, children, expanded, selectedPath, onToggle, onSelect }) {
  const entries = children[dir]
  if (entries === null || entries === undefined) {
    return <div style={{ paddingLeft: 10 + depth * 16, color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)', padding: '2px 0 2px ' + (10 + depth * 16) + 'px' }}>loading…</div>
  }
  if (typeof entries === 'string') {
    return (
      <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)', display: 'flex', alignItems: 'center', gap: 4, padding: '2px 0 2px ' + (10 + depth * 16) + 'px' }}>
        <FiLock size={11} /> {entries.replace('error:', '')}
      </div>
    )
  }
  return (
    // Dotted guide line under the parent, the classic explorer connector.
    <div style={{ borderLeft: '1px dotted var(--border-primary)', marginLeft: 13 + (depth - 1) * 16 }}>
      {entries.map((en) => {
        const path = dir ? `${dir}/${en.name}` : en.name
        if (en.isDir) {
          return (
            <div key={path}>
              <TreeRow
                depth={0}
                isDir
                open={!!expanded[path]}
                icon={<FiFolder size={13} style={{ color: '#EAB308', flexShrink: 0 }} />}
                label={en.name}
                selected={false}
                onToggle={() => onToggle(path)}
                onClick={() => onToggle(path)}
              />
              {expanded[path] && (
                <TreeChildren
                  dir={path}
                  depth={1}
                  children={children}
                  expanded={expanded}
                  selectedPath={selectedPath}
                  onToggle={onToggle}
                  onSelect={onSelect}
                />
              )}
            </div>
          )
        }
        return (
          <TreeRow
            key={path}
            depth={0}
            isDir={false}
            icon={<FileIcon name={en.name} />}
            label={en.name}
            hint={fmtSize(en.size)}
            selected={selectedPath === path}
            onClick={() => onSelect({ path, name: en.name, size: en.size })}
          />
        )
      })}
    </div>
  )
}

function TreeRow({ depth, isDir, open, icon, label, hint, selected, onToggle, onClick }) {
  return (
    <div
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        padding: '2px 6px 2px ' + (4 + depth * 16) + 'px',
        cursor: 'pointer',
        background: selected ? 'var(--color-primary)' : 'transparent',
        color: selected ? 'white' : 'var(--text-primary)',
        whiteSpace: 'nowrap',
        userSelect: 'none',
      }}
    >
      {/* Classic [+]/[−] expand box for folders; spacer for files */}
      {isDir ? (
        <span
          onClick={(e) => {
            e.stopPropagation()
            onToggle?.()
          }}
          style={{
            width: 13,
            height: 13,
            flexShrink: 0,
            border: '1px solid var(--text-muted)',
            background: 'var(--bg-primary)',
            color: 'var(--text-primary)',
            fontSize: 11,
            lineHeight: '11px',
            textAlign: 'center',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {open ? '−' : '+'}
        </span>
      ) : (
        <span style={{ width: 13, flexShrink: 0 }} />
      )}
      {icon}
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
      {hint && <span style={{ fontSize: 10, color: selected ? 'rgba(255,255,255,0.8)' : 'var(--text-muted)', marginLeft: 'auto', paddingLeft: 8 }}>{hint}</span>}
    </div>
  )
}

function FilePreview({ file }: { file: { path: string; name: string; size: number } }) {
  const ext = extOf(file.name)
  const isText = TEXT_EXTS.has(ext)
  const isImage = IMAGE_EXTS.has(ext)
  const isPdf = ext === 'pdf'
  const [raw, setRaw] = useState<{ content: string; truncated: boolean } | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!isText) return
    let alive = true
    api.companyRaw(file.path).then(
      (d) => alive && setRaw(d),
      (e) => alive && setErr(e?.message || 'preview failed'),
    )
    return () => {
      alive = false
    }
  }, [file.path, isText])

  const url = api.companyFileUrl(file.path)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', minHeight: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <FileIcon name={file.name} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 700 }}>{file.name}</div>
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
            {file.path}
            {file.size ? ` · ${fmtSize(file.size)}` : ''}
          </div>
        </div>
        <a
          href={url}
          download={file.name}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            background: 'var(--color-primary)',
            color: 'white',
            fontSize: 'var(--font-size-sm)',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          <FiDownload size={13} /> Download
        </a>
        {(isPdf || isImage) && (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', border: '1px solid var(--border-primary)', color: 'var(--text-primary)', fontSize: 'var(--font-size-sm)', textDecoration: 'none' }}
          >
            <FiExternalLink size={13} /> Open
          </a>
        )}
      </div>

      <div style={{ borderTop: '1px solid var(--border-secondary)', paddingTop: 'var(--space-3)', flex: 1 }}>
        {isImage && <img src={url} alt={file.name} style={{ maxWidth: '100%', border: '1px solid var(--border-primary)' }} />}
        {isPdf && <iframe src={url} title={file.name} style={{ width: '100%', height: 560, border: '1px solid var(--border-primary)', background: 'white' }} />}
        {isText &&
          (err ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>{err}</div>
          ) : !raw ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>Loading preview…</div>
          ) : (
            <>
              {raw.truncated && (
                <div style={{ fontSize: 'var(--font-size-xs)', color: '#F59E0B', marginBottom: 8 }}>
                  Large file, showing the first 300 KB. Download for the full content.
                </div>
              )}
              {ext === 'md' ? (
                <Markdown source={raw.content} />
              ) : (
                <pre
                  style={{
                    margin: 0,
                    padding: 'var(--space-3)',
                    background: 'var(--bg-tertiary)',
                    fontSize: 'var(--font-size-xs)',
                    fontFamily: 'var(--font-mono)',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    overflowX: 'auto',
                  }}
                >
                  {raw.content}
                </pre>
              )}
            </>
          ))}
        {!isText && !isImage && !isPdf && (
          <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>
            No inline preview for .{ext || '?'} files, use Download to open it locally.
          </div>
        )}
      </div>
    </div>
  )
}

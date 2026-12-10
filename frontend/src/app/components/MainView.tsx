// @ts-nocheck
/**
 * MainView — app shell built around the Sidebar.
 *
 * Desktop: collapsible left rail (Sidebar) + main panel.
 * Mobile:  fixed bottom-tab nav (Sidebar) + main panel scrolling above it.
 *
 * The sidebar owns the logo, navigation, integration-status footer, and user
 * menu, so the main panel is purely content — every page provides its own
 * PageHeader.
 */

import { useEffect, useState } from 'react'
import { usePresentation } from '../presentation'
import { toast } from 'react-toastify'

import { useAgentAware } from '../agent/hooks'
import { api } from '../api'
import { useViewport } from '../hooks/useViewport'
import type { DomainKey, Product as ProductLine } from '../types'
import { canAccessDomain } from '../access'
import { Button, Input, Modal } from './ui'
import { Sidebar } from './Sidebar'
import { useAuth } from './auth/AuthProvider'
import { Activity } from './domains/Activity'
import { Growth } from './domains/Growth'
import { InvestorView } from './domains/InvestorView'
import { Knowledge } from './domains/Knowledge'
import { Mission } from './domains/Mission'
import { Money } from './domains/Money'
import { Operations } from './domains/Operations'
import { People } from './domains/People'
import { Product } from './domains/Product'
import { Relationships } from './domains/Relationships'
import { Settings } from './domains/Settings'
import { Strategy } from './domains/Strategy'

const VALID: DomainKey[] = [
  'mission', 'strategy', 'people', 'product', 'growth', 'relationships', 'money', 'investor',
  'operations', 'knowledge', 'activity', 'settings',
]

function initialDomain(): DomainKey {
  const hash = window.location.hash.replace('#/', '')
  if (VALID.includes(hash as DomainKey)) return hash as DomainKey
  return 'mission'
}

export function MainView() {
  const { user } = useAuth()
  const { bucket } = useViewport()
  const isMobile = bucket === 'mobile'
  const isTablet = bucket === 'tablet'

  const [current, setCurrent] = useState<DomainKey>(initialDomain)
  const [collapsed, setCollapsed] = useState(isTablet)

  // Product lines — selection shared by the sidebar switcher and Product page
  const [products, setProducts] = useState<ProductLine[]>([])
  const [selectedProductId, setSelectedProductId] = useState<number | null>(() => {
    const stored = Number(localStorage.getItem('ccc-selected-product'))
    return Number.isFinite(stored) && stored > 0 ? stored : null
  })
  const [productModalOpen, setProductModalOpen] = useState(false)
  const [newProductName, setNewProductName] = useState('')
  const [newProductRepo, setNewProductRepo] = useState('')
  const [creatingProduct, setCreatingProduct] = useState(false)

  const loadProducts = async () => {
    try {
      const list = await api.listProducts()
      setProducts(list)
      setSelectedProductId((sel) =>
        sel != null && list.some((p) => p.id === sel) ? sel : list[0]?.id ?? null,
      )
    } catch {
      /* sidebar simply shows no switcher until products load */
    }
  }
  useEffect(() => {
    if (user) loadProducts()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  useEffect(() => {
    if (selectedProductId != null) {
      localStorage.setItem('ccc-selected-product', String(selectedProductId))
    }
  }, [selectedProductId])

  const createProduct = async () => {
    const name = newProductName.trim()
    if (!name) return
    setCreatingProduct(true)
    try {
      const created = await api.createProduct({ name, github_repo: newProductRepo.trim() })
      setNewProductName('')
      setNewProductRepo('')
      setProductModalOpen(false)
      await loadProducts()
      setSelectedProductId(created.id)
      setCurrent('product')
      toast.success(`Product "${created.name}" created`)
    } catch (e: any) {
      toast.error(e?.message || 'Create failed')
    } finally {
      setCreatingProduct(false)
    }
  }

  // Force collapse on tablet, expand on desktop, ignore on mobile.
  useEffect(() => {
    if (bucket === 'tablet') setCollapsed(true)
    if (bucket === 'desktop') setCollapsed(false)
  }, [bucket])

  // Hash-based routing so refresh keeps the tab.
  useEffect(() => {
    window.location.hash = `#/${current}`
  }, [current])

  useAgentAware('MainView', { currentSection: current, role: user?.role })

  // Bounce users off pages their role can't see (deep links, stale hashes,
  // role downgrades) — visibility rules live in access.ts.
  const { on: presenting } = usePresentation()
  useEffect(() => {
    if (user && !canAccessDomain(user, current)) setCurrent('mission')
    else if (presenting && (current === 'money' || current === 'investor')) setCurrent('mission')
  }, [current, user, presenting])

  const allowed = canAccessDomain(user, current) && !(presenting && (current === 'money' || current === 'investor'))

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: isMobile ? 'column' : 'row',
        minHeight: '100vh',
        background: 'var(--bg-primary)',
      }}
    >
      <Sidebar
        active={current}
        onChange={setCurrent}
        isMobile={isMobile}
        collapsed={collapsed}
        onToggle={() => setCollapsed((v) => !v)}
        products={products}
        selectedProductId={selectedProductId}
        onSelectProduct={(id) => {
          setSelectedProductId(id)
          setCurrent('product')
        }}
        onAddProduct={() => setProductModalOpen(true)}
      />
      <main
        style={{
          flex: 1,
          minWidth: 0,
          padding: isMobile ? 'var(--space-3) var(--space-3) 80px' : 'var(--space-5)',
        }}
      >
        {/* Cap content width so wide monitors don't dilute the layout to
            unreadable horizontal stretches. 1320px keeps it readable while
            still giving grids (Mission Control, kanbans, charts) enough room. */}
        <div
          key={current}
          style={{
            maxWidth: 1320,
            width: '100%',
            marginInline: 'auto',
            animation: 'pageIn 280ms var(--ease-out-expo)',
          }}
        >
          {allowed && current === 'mission' && <Mission onOpenTodos={() => setCurrent('operations')} />}
          {allowed && current === 'strategy' && <Strategy />}
          {allowed && current === 'people' && <People />}
          {allowed && current === 'product' && (
            <Product
              productId={selectedProductId}
              productName={products.find((p) => p.id === selectedProductId)?.name ?? ''}
              onProductsChanged={loadProducts}
            />
          )}
          {allowed && current === 'growth' && <Growth />}
          {allowed && current === 'relationships' && <Relationships />}
          {allowed && current === 'money' && <Money />}
          {allowed && current === 'investor' && <InvestorView />}
          {allowed && current === 'operations' && <Operations />}
          {allowed && current === 'knowledge' && <Knowledge />}
          {allowed && current === 'activity' && <Activity />}
          {allowed && current === 'settings' && <Settings />}
        </div>
      </main>

      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title="New product"
        footer={
          <>
            <Button variant="ghost" onClick={() => setProductModalOpen(false)}>
              Cancel
            </Button>
            <Button loading={creatingProduct} disabled={!newProductName.trim()} onClick={createProduct}>
              Create product
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <Input
            label="Name"
            required
            value={newProductName}
            onChange={(e) => setNewProductName(e.target.value)}
            placeholder="e.g. Companion app"
            hint="Dashboard, board, sprint and experiments are scoped per product"
            autoFocus
            onKeyDown={(e) => e.key === 'Enter' && createProduct()}
          />
          <Input
            label="GitHub repo"
            value={newProductRepo}
            onChange={(e) => setNewProductRepo(e.target.value)}
            placeholder="owner/repo"
            hint="Optional — owner/repo or a full GitHub URL; powers the dashboard and board"
            onKeyDown={(e) => e.key === 'Enter' && createProduct()}
          />
        </div>
      </Modal>
    </div>
  )
}

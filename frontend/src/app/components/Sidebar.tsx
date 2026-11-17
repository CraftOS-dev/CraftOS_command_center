// @ts-nocheck
/**
 * Sidebar — floating desktop rail (collapsible) + mobile bottom-tab bar.
 *
 * The desktop rail is detached from the viewport edges and split into three
 * sharp-cornered blocks: brand/toggle, navigation, and integrations + user.
 *
 * Sections: Mission, Strategy, People, Product, Growth, Money, Operations,
 * Knowledge, Activity, Workflows, plus admin-only Settings.
 */

import { useState } from 'react'
import type { CSSProperties } from 'react'
import {
  FiActivity,
  FiChevronDown,
  FiChevronRight,
  FiPlus,
  FiBookOpen,
  FiBox,
  FiBriefcase,
  FiDollarSign,
  FiGrid,
  FiHome,
  FiMenu,
  FiSettings,
  FiShare2,
  FiTarget,
  FiTrendingUp,
  FiUsers,
  FiX,
  FiZap,
} from 'react-icons/fi'
import type { IconType } from 'react-icons'

import type { DomainKey, Product } from '../types'
import { IntegrationFooter } from './common/IntegrationFooter'
import { UserMenu } from './auth/UserMenu'
import { useAuth } from './auth/AuthProvider'
import { canEdit, canAccessDomain } from '../access'
import { usePresentation } from '../presentation'

interface SidebarProps {
  active: DomainKey
  onChange: (s: DomainKey) => void
  isMobile: boolean
  collapsed: boolean
  onToggle: () => void
  products: Product[]
  selectedProductId: number | null
  onSelectProduct: (id: number) => void
  onAddProduct: () => void
}

interface NavItem {
  id: DomainKey
  label: string
  icon: IconType
}

// Visibility per role comes from DOMAIN_MIN_ROLE in access.ts:
// viewer sees Mission only; Money/Operations/Activity/Settings are admin-only.
const NAV: NavItem[] = [
  { id: 'mission', label: 'Mission', icon: FiHome },
  { id: 'strategy', label: 'Strategy', icon: FiTarget },
  { id: 'people', label: 'People', icon: FiUsers },
  { id: 'product', label: 'Product', icon: FiBox },
  { id: 'growth', label: 'Growth', icon: FiTrendingUp },
  { id: 'relationships', label: 'Relationships', icon: FiShare2 },
  { id: 'money', label: 'Money', icon: FiDollarSign },
  { id: 'operations', label: 'Operations', icon: FiBriefcase },
  { id: 'knowledge', label: 'Knowledge', icon: FiBookOpen },
  { id: 'activity', label: 'Activity', icon: FiActivity },
  { id: 'workflows', label: 'Workflows', icon: FiZap },
  { id: 'settings', label: 'Settings', icon: FiSettings },
]

export function Sidebar({
  active,
  onChange,
  isMobile,
  collapsed,
  onToggle,
  products,
  selectedProductId,
  onSelectProduct,
  onAddProduct,
}: SidebarProps) {
  const { user } = useAuth()
  const { on: presenting } = usePresentation()
  const items = NAV.filter((n) => canAccessDomain(user, n.id) && !(presenting && n.id === 'money'))
  const canEditProducts = canEdit(user)
  if (isMobile) return <MobileBottomBar active={active} onChange={onChange} items={items} />
  return (
    <DesktopSidebar
      active={active}
      onChange={onChange}
      collapsed={collapsed}
      onToggle={onToggle}
      items={items}
      products={products}
      selectedProductId={selectedProductId}
      onSelectProduct={onSelectProduct}
      onAddProduct={canEditProducts ? onAddProduct : undefined}
    />
  )
}

// Shared look of every floating block in the rail: sharp corners, detached
// from the viewport edges by the aside's margin.
const FLOAT_BOX: CSSProperties = {
  background: 'var(--bg-secondary)',
  border: '1px solid var(--border-primary)',
  borderRadius: 0,
  boxShadow: 'var(--shadow-md)',
}

function DesktopSidebar({
  active,
  onChange,
  collapsed,
  onToggle,
  items,
  products,
  selectedProductId,
  onSelectProduct,
  onAddProduct,
}: {
  active: DomainKey
  onChange: (s: DomainKey) => void
  collapsed: boolean
  onToggle: () => void
  items: NavItem[]
  products: Product[]
  selectedProductId: number | null
  onSelectProduct: (id: number) => void
  onAddProduct?: () => void
}) {
  const width = collapsed ? 64 : 232
  const inset = 'var(--space-4)'
  return (
    <aside
      style={{
        width,
        minWidth: width,
        height: `calc(100vh - (${inset} * 2))`,
        margin: `${inset} 0 ${inset} ${inset}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-3)',
        position: 'sticky',
        top: inset,
        transition: 'width var(--transition-base), min-width var(--transition-base)',
      }}
    >
      {/* Logo + collapse */}
      <div
        style={{
          ...FLOAT_BOX,
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--space-2)',
          padding: collapsed ? 'var(--space-3) 0' : 'var(--space-4)',
          flexDirection: collapsed ? 'column' : 'row',
          justifyContent: collapsed ? 'center' : 'flex-start',
        }}
      >
        <div
          aria-hidden
          style={{
            width: 32,
            height: 32,
            background: 'var(--color-primary)',
            borderRadius: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'white',
            flexShrink: 0,
          }}
        >
          <FiGrid size={16} />
        </div>
        {!collapsed && (
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.2 }}>
            <span
              style={{
                fontWeight: 700,
                fontSize: 'var(--font-size-base)',
                color: 'var(--text-primary)',
                whiteSpace: 'nowrap',
              }}
            >
              CraftOS
            </span>
            <span
              style={{
                fontSize: 'var(--font-size-xs)',
                color: 'var(--text-muted)',
                whiteSpace: 'nowrap',
              }}
            >
              Command Center
            </span>
          </div>
        )}
        <button
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          style={{
            marginLeft: collapsed ? 0 : 'auto',
            background: 'transparent',
            border: 'none',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            padding: 4,
            display: 'inline-flex',
          }}
        >
          {collapsed ? <FiMenu size={16} /> : <FiX size={16} />}
        </button>
      </div>

      {/* Navigation */}
      <nav
        style={{
          ...FLOAT_BOX,
          flex: 1,
          padding: 'var(--space-3) var(--space-2)',
          overflowY: 'auto',
          minHeight: 0,
        }}
      >
        {items.map((item) =>
          item.id === 'product' ? (
            <ProductNavSection
              key={item.id}
              Icon={item.icon}
              isActive={active === item.id}
              collapsed={collapsed}
              products={products}
              selectedProductId={selectedProductId}
              onNavigate={() => onChange('product')}
              onSelectProduct={onSelectProduct}
              onAddProduct={onAddProduct}
            />
          ) : (
            <NavLink
              key={item.id}
              label={item.label}
              Icon={item.icon}
              isActive={active === item.id}
              collapsed={collapsed}
              onClick={() => onChange(item.id)}
            />
          ),
        )}
      </nav>

      {/* Integrations + user */}
      <div style={{ ...FLOAT_BOX, display: 'flex', flexDirection: 'column' }}>
        <IntegrationFooter collapsed={collapsed} />
        <div
          style={{
            padding: 'var(--space-3)',
            borderTop: '1px solid var(--border-primary)',
            display: 'flex',
            justifyContent: collapsed ? 'center' : 'flex-start',
          }}
        >
          <UserMenu collapsed={collapsed} />
        </div>
      </div>
    </aside>
  )
}

/**
 * "Product" tree item: the row navigates like any nav link; a chevron on the
 * right expands/retracts the product list beneath it, and "+" creates one.
 */
function ProductNavSection({
  Icon,
  isActive,
  collapsed,
  products,
  selectedProductId,
  onNavigate,
  onSelectProduct,
  onAddProduct,
}: {
  Icon: IconType
  isActive: boolean
  collapsed: boolean
  products: Product[]
  selectedProductId: number | null
  onNavigate: () => void
  onSelectProduct: (id: number) => void
  onAddProduct?: () => void
}) {
  const [hover, setHover] = useState(false)
  const [expanded, setExpanded] = useState(true)
  const showChildren = expanded && !collapsed && products.length > 0

  const ctrlStyle: React.CSSProperties = {
    width: 20,
    height: 20,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'transparent',
    border: 'none',
    borderRadius: 0,
    color: 'var(--text-muted)',
    cursor: 'pointer',
    padding: 0,
    flexShrink: 0,
  }

  return (
    <div>
      <div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onClick={onNavigate}
        role="button"
        aria-current={isActive ? 'page' : undefined}
        title={collapsed ? 'Product' : undefined}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--space-3)',
          padding: '10px 12px',
          marginBottom: 2,
          background: isActive || hover ? 'var(--bg-tertiary)' : 'transparent',
          color: isActive ? 'var(--color-primary)' : 'var(--text-primary)',
          borderRadius: 0,
          cursor: 'pointer',
          fontFamily: 'var(--font-sans)',
          fontSize: 'var(--font-size-sm)',
          fontWeight: isActive ? 600 : 500,
          transition: 'var(--transition-fast)',
          justifyContent: collapsed ? 'center' : 'flex-start',
          opacity: isActive || hover ? 1 : 0.85,
          userSelect: 'none',
        }}
      >
        <Icon size={16} />
        {!collapsed && (
          <>
            <span style={{ flex: 1 }}>Product</span>
            {onAddProduct && (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onAddProduct()
                }}
                title="Create a new product"
                aria-label="Create a new product"
                style={ctrlStyle}
              >
                <FiPlus size={14} />
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation()
                setExpanded((v) => !v)
              }}
              title={expanded ? 'Collapse products' : 'Expand products'}
              aria-label={expanded ? 'Collapse products' : 'Expand products'}
              aria-expanded={expanded}
              style={ctrlStyle}
            >
              {expanded ? <FiChevronDown size={14} /> : <FiChevronRight size={14} />}
            </button>
          </>
        )}
      </div>

      {showChildren && (
        <div style={{ marginBottom: 2 }}>
          {products.map((p) => (
            <ProductChildLink
              key={p.id}
              name={p.name}
              isSelected={p.id === selectedProductId}
              onClick={() => onSelectProduct(p.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function ProductChildLink({
  name,
  isSelected,
  onClick,
}: {
  name: string
  isSelected: boolean
  onClick: () => void
}) {
  const [hover, setHover] = useState(false)
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={name}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 12px 6px 40px',
        background: hover ? 'var(--bg-tertiary)' : 'transparent',
        border: 'none',
        borderRadius: 0,
        color: isSelected ? 'var(--color-primary)' : 'var(--text-secondary)',
        cursor: 'pointer',
        textAlign: 'left',
        fontFamily: 'var(--font-sans)',
        fontSize: 'var(--font-size-xs)',
        fontWeight: isSelected ? 600 : 400,
        transition: 'var(--transition-fast)',
      }}
    >
      <span
        aria-hidden
        style={{
          width: 5,
          height: 5,
          borderRadius: '50%',
          background: isSelected ? 'var(--color-primary)' : 'var(--border-secondary)',
          flexShrink: 0,
        }}
      />
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {name}
      </span>
    </button>
  )
}

function NavLink({
  label,
  Icon,
  isActive,
  collapsed,
  onClick,
}: {
  label: string
  Icon: IconType
  isActive: boolean
  collapsed: boolean
  onClick: () => void
}) {
  const [hover, setHover] = useState(false)
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      aria-current={isActive ? 'page' : undefined}
      title={collapsed ? label : undefined}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--space-3)',
        padding: '10px 12px',
        marginBottom: 2,
        background: isActive
          ? 'var(--bg-tertiary)'
          : hover
          ? 'var(--bg-tertiary)'
          : 'transparent',
        color: isActive ? 'var(--color-primary)' : 'var(--text-primary)',
        border: 'none',
        borderRadius: 0,
        cursor: 'pointer',
        textAlign: 'left',
        fontFamily: 'var(--font-sans)',
        fontSize: 'var(--font-size-sm)',
        fontWeight: isActive ? 600 : 500,
        transition: 'var(--transition-fast)',
        justifyContent: collapsed ? 'center' : 'flex-start',
        opacity: isActive || hover ? 1 : 0.85,
      }}
    >
      <Icon size={16} />
      {!collapsed && <span>{label}</span>}
    </button>
  )
}

function MobileBottomBar({
  active,
  onChange,
  items,
}: {
  active: DomainKey
  onChange: (s: DomainKey) => void
  items: NavItem[]
}) {
  return (
    <nav
      role="navigation"
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        display: 'flex',
        gap: 0,
        background: 'var(--bg-secondary)',
        borderTop: '1px solid var(--border-primary)',
        padding: 4,
        zIndex: 50,
        overflowX: 'auto',
      }}
    >
      {items.map((item) => {
        const Icon = item.icon
        const isActive = active === item.id
        return (
          <button
            key={item.id}
            onClick={() => onChange(item.id)}
            aria-current={isActive ? 'page' : undefined}
            style={{
              flex: '1 0 64px',
              minHeight: 56,
              padding: '6px 4px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              border: 'none',
              background: isActive ? 'var(--bg-tertiary)' : 'transparent',
              color: isActive ? 'var(--color-primary)' : 'var(--text-secondary)',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: isActive ? 600 : 500,
              borderRadius: 0,
              transition: 'var(--transition-fast)',
            }}
          >
            <Icon size={18} />
            <span style={{ whiteSpace: 'nowrap' }}>{item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

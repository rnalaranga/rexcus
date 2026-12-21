import React, { useState, useMemo } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Users, TrendingUp, FileText, Briefcase, Contact2, Bell,
  Package, Building2, ShoppingCart, Factory, Settings, DollarSign, BarChart3,
  ArrowUpRight, ArrowDownRight, Users2, Zap, ChevronLeft, ChevronRight,
  ChevronDown, ChevronUp, LogOut, UserCircle2, Landmark, CheckSquare, Shield, SlidersHorizontal, PackageCheck, ShoppingBag, Hash, Calendar, Truck, Wallet, ArrowRightLeft, Wrench, Receipt
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { useSettings } from '@/contexts/SettingsContext'
import { useNavLoading } from '@/contexts/NavLoadingContext'
import { isChristmasSeason } from '@/components/common/ChristmasSnowOverlay'
import { prefetchRoute } from '@/lib/prefetchRoute'

interface NavItem {
  label: string
  path: string
  icon: React.FC<any>
  badge?: number | string
  permission?: string
}

interface NavGroup {
  title: string
  icon: React.FC<any>
  items: NavItem[]
  active?: boolean
}

const navGroups: NavGroup[] = [
  {
    title: 'CRM', icon: Users, active: true,
    items: [
      { label: 'Dashboard',  path: '/crm',            icon: LayoutDashboard, permission: 'crm.customers.view' },
      { label: 'Customers',  path: '/crm/customers',  icon: Users,           permission: 'crm.customers.view' },
      { label: 'Leads',      path: '/crm/leads',      icon: TrendingUp,      permission: 'crm.leads.view' },
      { label: 'Leads Reporting', path: '/crm/leads-report', icon: BarChart3, permission: 'crm.leads.view' },
      { label: 'Quotations', path: '/crm/quotations', icon: FileText,        permission: 'quotations.view' },
      { label: 'Product Quotations', path: '/crm/product-quotations', icon: PackageCheck, permission: 'quotations.view' },
      { label: 'Service & Inspection', path: '/production/service-jobs', icon: Wrench, permission: 'crm.customers.view' },
      { label: 'Approvals Hub', path: '/admin/approvals', icon: CheckSquare, permission: 'approvals.quotations' },
      { label: 'Sales Orders', path: '/crm/sales-orders', icon: ShoppingBag, permission: 'crm.customers.view' },
      { label: 'Sales Reports', path: '/crm/reports', icon: BarChart3, permission: 'quotations.view' },
      { label: 'Deals',      path: '/crm/deals',      icon: Briefcase,       permission: 'crm.deals.manage' },
      { label: 'Contacts',   path: '/crm/contacts',   icon: Contact2,        permission: 'crm.customers.view' },
      { label: 'Follow-ups', path: '/crm/followups',  icon: Bell,            permission: 'crm.followups.manage' },
    ],
  },
  {
    title: 'Inventory', icon: Package, active: true,
    items: [
      { label: 'Stock',          path: '/inventory',                icon: Package,      permission: 'inventory.items.view' },
      { label: 'Sales Orders for Stores', path: '/inventory/sales-orders', icon: ShoppingBag, permission: 'inventory.items.view' },
      { label: 'Gate Passes',    path: '/inventory/gate-passes',    icon: Truck,        permission: 'inventory.items.view' },
      { label: 'Material Issue', path: '/inventory/material-issue', icon: PackageCheck, permission: 'inventory.items.view' },
      { label: 'Suppliers',      path: '/inventory/suppliers',      icon: Building2,    permission: 'purchasing.suppliers.view' },
      { label: 'Purchasing',     path: '/purchasing',               icon: ShoppingCart, permission: 'purchasing.po.manage' },
    ],
  },
  {
    title: 'Production', icon: Factory, active: true,
    items: [
      { label: 'Planner Dashboard', path: '/production/planner', icon: SlidersHorizontal, permission: 'production.designer.view' },
      { label: 'Designer Dashboard', path: '/production/designer', icon: SlidersHorizontal, permission: 'production.designer.view' },
      { label: 'Work Orders',       path: '/production',           icon: Factory,  permission: 'production.work_orders.view' },
      { label: 'QC & Inspection',   path: '/production/qc',        icon: CheckSquare, permission: 'production.work_orders.view' },
      { label: 'Floor Planning',    path: '/production/planning',  icon: Calendar, permission: 'production.work_orders.view' },
      { label: 'Machinery',         path: '/production/machinery', icon: Settings, permission: 'production.machinery.manage' },
    ],
  },
  {
    title: 'Finance', icon: DollarSign, active: true,
    items: [
      { label: 'Dashboard',      path: '/finance/dashboard',     icon: BarChart3,        permission: 'finance.reports.view' },
      { label: 'Approvals Hub',  path: '/admin/approvals',       icon: CheckSquare,      permission: 'finance.invoices.view' },
      { label: 'Daily Cash Flow & Cheques', path: '/finance/cash-flow', icon: ArrowRightLeft, permission: 'finance.accounting.view' },
      { label: 'Daily Cashbook', path: '/finance/cashbook',      icon: Wallet,           permission: 'finance.accounting.view' },
      { label: 'Banking',        path: '/finance/banking',       icon: Landmark,         permission: 'finance.banking.view' },
      { label: 'Bank Reconciliation', path: '/finance/bank-rec', icon: CheckSquare,      permission: 'finance.banking.view' },
      { label: 'Invoices',     path: '/finance/invoices',      icon: FileText,         permission: 'finance.invoices.view' },
      { label: 'Purchase Orders', path: '/finance/purchase-orders', icon: ShoppingBag, permission: 'finance.reports.view' },
      { label: 'Accounting',   path: '/finance',               icon: DollarSign,       permission: 'finance.accounting.view' },
      { label: 'Receivables',  path: '/finance/receivables',   icon: ArrowUpRight,     permission: 'finance.receivables.view' },
      { label: 'Vendor Bills', path: '/finance/vendor-bills',  icon: Receipt,          permission: 'purchasing.bills.view' },
      { label: 'Payables (AP)', path: '/finance/payables',     icon: ArrowDownRight,   permission: 'finance.payables.view' },
      { label: 'Reports',      path: '/finance/reports',       icon: BarChart3,        permission: 'finance.reports.view' },
      { label: 'Tax Report',   path: '/finance/tax-report',    icon: BarChart3,        permission: 'finance.tax.manage' },
    ],
  },
  {
    title: 'HR', icon: Users2, active: true,
    items: [
      { label: 'Employees',    path: '/hr/employees', icon: Users2,   permission: 'hr.employees.view' },
      { label: 'Skills',       path: '/hr/skills',    icon: FileText, permission: 'hr.skills.manage' },
      { label: 'Labor Report', path: '/hr/report',    icon: BarChart3, permission: 'hr.labor_report.view' },
    ],
  },
  {
    title: 'Admin', icon: Settings, active: true,
    items: [
      { label: 'Approvals',           path: '/admin/approvals', icon: CheckSquare,        permission: 'admin.approvals.manage' },
      { label: 'Users',               path: '/admin/users',    icon: Users,               permission: 'admin.users.manage' },
      { label: 'Roles & Permissions', path: '/admin/roles',    icon: Shield,              permission: 'admin.roles.manage' },
      { label: 'Serial & Prefix Rules', path: '/admin/variables#serials', icon: Hash,     permission: 'admin.settings.manage' },
      { label: 'Variable Settings',   path: '/admin/variables', icon: SlidersHorizontal, permission: 'admin.settings.manage' },
      { label: 'Settings',            path: '/admin/settings', icon: Settings,            permission: 'admin.settings.manage' },
    ],
  },
]

export const Sidebar: React.FC = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout, can } = useAuth()
  const { settings } = useSettings()
  const { startNavigating } = useNavLoading()

  const [collapsed, setCollapsed] = useState(false)
  // Track which groups are open; default all active groups open
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {}
    navGroups.forEach(g => { if (g.active) init[g.title] = true })
    return init
  })

  const visibleGroups = useMemo(() => {
    return navGroups.map(group => {
      const visibleItems = group.items.filter(item => {
        if (!item.permission) return true;
        if (item.permission === 'production.designer.view') {
          return can('production.designer.view') || can('production.work_orders.view');
        }
        if (item.path === '/production/service-jobs') {
          return can('crm.customers.view') || can('production.work_orders.view') || can('finance.invoices.view');
        }
        return can(item.permission);
      })
      return {
        ...group,
        items: visibleItems
      }
    }).filter(group => group.active && group.items.length > 0)
  }, [can])

  const toggleGroup = (title: string) => {
    setOpenGroups(prev => ({ ...prev, [title]: !prev[title] }))
  }

  const isGroupActive = (group: NavGroup) =>
    group.items.some(item =>
      location.pathname === item.path ||
      (item.path !== '/crm' && location.pathname.startsWith(item.path))
    )

  const showChristmasIce = isChristmasSeason()

  return (
    <aside
      className={cn(
        'relative flex flex-col h-full flex-shrink-0 overflow-hidden transition-all duration-300 ease-in-out',
        showChristmasIce
          ? 'bg-[#0f0f10] border-r border-sky-200/15 shadow-[inset_0_0_28px_rgba(186,230,253,0.05)]'
          : 'bg-[#0f0f10] border-r border-white/[0.06]',
        collapsed ? 'w-[56px]' : 'w-[220px]'
      )}
    >
      {/* Frosted Ice Corner Accents (Christmas: Dec 1-27) */}
      {showChristmasIce && (
      <div aria-hidden="true" className="pointer-events-none select-none print:hidden">
        {/* Top-left & Top-right icy frost glow */}
        <div
          className="absolute top-0 left-0 w-24 h-20"
          style={{
            background: 'radial-gradient(circle at 0% 0%, rgba(224,242,254,0.22) 0%, rgba(186,230,253,0.08) 42%, transparent 75%)'
          }}
        />
        <div
          className="absolute top-0 right-0 w-24 h-20"
          style={{
            background: 'radial-gradient(circle at 100% 0%, rgba(224,242,254,0.22) 0%, rgba(186,230,253,0.08) 42%, transparent 75%)'
          }}
        />
        {/* Delicate top-edge frost & icicles */}
        <svg
          viewBox="0 0 220 26"
          preserveAspectRatio="none"
          className="absolute top-0 left-0 w-full h-5 opacity-85 drop-shadow-[0_2px_4px_rgba(186,230,253,0.35)]"
        >
          <defs>
            <linearGradient id="sidebarIceTop" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f0f9ff" stopOpacity="0.9" />
              <stop offset="65%" stopColor="#bae6fd" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0.15" />
            </linearGradient>
          </defs>
          <path
            d="M0,0 L220,0 L220,14 C214,19 211,9 207,17 C203,24 199,7 194,13 C189,18 186,5 180,8 C172,11 168,4 158,4 C142,4 134,3 110,3 C86,3 76,4 62,4 C50,4 44,10 38,8 C32,6 28,18 24,13 C19,7 16,24 12,17 C8,9 5,19 0,14 Z"
            fill="url(#sidebarIceTop)"
          />
        </svg>

        {/* Bottom-left & Bottom-right icy frost glow */}
        <div
          className="absolute bottom-0 left-0 w-24 h-20"
          style={{
            background: 'radial-gradient(circle at 0% 100%, rgba(224,242,254,0.22) 0%, rgba(186,230,253,0.08) 45%, transparent 75%)'
          }}
        />
        <div
          className="absolute bottom-0 right-0 w-24 h-20"
          style={{
            background: 'radial-gradient(circle at 100% 100%, rgba(224,242,254,0.22) 0%, rgba(186,230,253,0.08) 45%, transparent 75%)'
          }}
        />
        {/* Bottom-corner snow/ice drift */}
        <svg
          viewBox="0 0 220 20"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 w-full h-4 opacity-80"
        >
          <defs>
            <linearGradient id="sidebarIceBottom" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#f0f9ff" stopOpacity="0.85" />
            </linearGradient>
          </defs>
          <path
            d="M0,20 L0,6 C12,10 24,14 42,15 C64,17 85,18 110,18 C135,18 156,17 178,15 C196,14 208,10 220,6 L220,20 Z"
            fill="url(#sidebarIceBottom)"
          />
        </svg>
      </div>
      )}
      {/* Brand */}
      <div className={cn(
        'flex items-center border-b border-white/[0.06] flex-shrink-0',
        collapsed ? 'justify-center px-0 py-4' : 'gap-3 px-4 py-4'
      )}>
        {settings.company_logo && !collapsed ? (
          <img src={settings.company_logo} alt="Logo" className="max-h-7 max-w-full object-contain" />
        ) : (
          <div className="w-7 h-7 bg-zinc-800 border border-white/10 flex items-center justify-center flex-shrink-0">
            <Zap size={13} className="text-zinc-300" fill="currentColor" />
          </div>
        )}
        {!collapsed && (
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-zinc-200 tracking-[0.15em] uppercase leading-none">
              Rex Industries
            </p>
            <p className="text-[8px] text-zinc-500 tracking-widest uppercase mt-0.5">Manufacturing ERP</p>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-2 scrollbar-thin">
        {visibleGroups.map(group => {
          const GroupIcon = group.icon
          const groupActive = isGroupActive(group)
          const isOpen = openGroups[group.title]

          if (!group.active) return null

          return (
            <div key={group.title} className="mb-0.5">
              {/* Group header */}
              <button
                onClick={() => {
                  if (collapsed) {
                    setCollapsed(false)
                    setOpenGroups(prev => ({ ...prev, [group.title]: true }))
                  } else {
                    toggleGroup(group.title)
                  }
                }}
                className={cn(
                  'w-full flex items-center gap-2.5 transition-colors duration-150 group',
                  collapsed ? 'justify-center px-0 py-2.5' : 'px-3 py-2',
                  groupActive
                    ? 'text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                )}
                title={collapsed ? group.title : undefined}
              >
                <GroupIcon
                  size={15}
                  className={cn(
                    'flex-shrink-0 transition-colors',
                    groupActive ? 'text-zinc-200' : 'text-zinc-500 group-hover:text-zinc-300'
                  )}
                />
                {!collapsed && (
                  <>
                    <span className={cn(
                      'text-[10px] font-bold uppercase tracking-[0.15em] flex-1 text-left',
                      groupActive ? 'text-zinc-200' : 'text-zinc-500 group-hover:text-zinc-300'
                    )}>
                      {group.title}
                    </span>
                    {isOpen
                      ? <ChevronUp size={11} className="text-zinc-500 flex-shrink-0" />
                      : <ChevronDown size={11} className="text-zinc-500 flex-shrink-0" />
                    }
                  </>
                )}
                {collapsed && groupActive && (
                  <div className="absolute left-0 w-0.5 h-6 bg-zinc-400 rounded-r" />
                )}
              </button>

              {/* Sub-items */}
              {!collapsed && isOpen && (
                <div className="pb-1">
                  {group.items.map(item => {
                    const Icon = item.icon
                    const isActive =
                      location.pathname === item.path ||
                      (item.path === '/production' && location.pathname.startsWith('/production/work-orders')) ||
                      (item.path !== '/crm' && item.path !== '/finance' && item.path !== '/production' && location.pathname.startsWith(item.path))

                    return (
                      <NavLink
                        key={item.label}
                        to={item.path}
                        end={item.path === '/crm' || item.path === '/finance' || item.path === '/production'}
                        onClick={() => startNavigating(item.path)}
                        onMouseEnter={() => prefetchRoute(item.path)}
                        onTouchStart={() => prefetchRoute(item.path)}
                        className={({ isActive: navActive }) => cn(
                          'flex items-center gap-2.5 mx-2 px-3 py-1.5 mb-0.5 rounded transition-all duration-150 group',
                          (navActive || isActive)
                            ? 'bg-white/[0.09] text-white'
                            : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                        )}
                      >
                        {({ isActive: navActive }) => (
                          <>
                            <Icon
                              size={13}
                              className={cn(
                                'flex-shrink-0 transition-colors',
                                (navActive || isActive) ? 'text-zinc-200' : 'text-zinc-500 group-hover:text-zinc-300'
                              )}
                            />
                            <span className={cn(
                              'text-[11px] font-medium flex-1 truncate',
                              (navActive || isActive) ? 'text-white' : 'text-zinc-400 group-hover:text-zinc-200'
                            )}>
                              {item.label}
                            </span>
                            {item.badge && (
                              <span className={cn(
                                'text-[9px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center',
                                (navActive || isActive)
                                  ? 'bg-white/10 text-zinc-200'
                                  : 'bg-white/[0.05] text-zinc-500'
                              )}>
                                {item.badge}
                              </span>
                            )}
                          </>
                        )}
                      </NavLink>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </nav>

      {/* Collapse toggle */}
      <div className="border-t border-white/[0.06] flex-shrink-0">
        <button
          onClick={() => setCollapsed(c => !c)}
          className={cn(
            'w-full flex items-center gap-2.5 py-2.5 text-zinc-600 hover:text-zinc-300 transition-colors group',
            collapsed ? 'justify-center px-0' : 'px-4'
          )}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed
            ? <ChevronRight size={14} className="group-hover:text-zinc-300 transition-colors" />
            : <>
                <ChevronLeft size={14} className="group-hover:text-zinc-300 transition-colors" />
                <span className="text-[10px] tracking-wider uppercase">Collapse</span>
              </>
          }
        </button>

        {/* User footer */}
        <div className={cn(
          'flex items-center border-t border-white/[0.06] py-3',
          collapsed ? 'justify-center px-0 flex-col gap-2' : 'px-3 gap-2.5'
        )}>
          <div className="w-7 h-7 bg-zinc-800 border border-white/10 flex items-center justify-center flex-shrink-0">
            <span className="text-[10px] font-bold text-zinc-300">
              {user?.name ? user.name.substring(0, 2).toUpperCase() : 'US'}
            </span>
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold text-zinc-300 truncate">{user?.name || 'User'}</p>
              <p className="text-[9px] text-zinc-600 truncate">@{user?.username || 'user'}</p>
            </div>
          )}
          <button
            onClick={logout}
            className="p-1.5 text-zinc-600 hover:text-zinc-300 transition-colors flex-shrink-0"
            title="Logout"
          >
            <LogOut size={13} />
          </button>
        </div>
      </div>
    </aside>
  )
}

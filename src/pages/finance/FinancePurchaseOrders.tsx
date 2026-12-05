import React, { useMemo, useState } from 'react'
import {
  ShoppingCart, ShieldAlert, Eye, Printer, Download, RefreshCw, X, Search, Building2
} from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { SearchBar } from '@/components/ui/SearchBar'
import { DataTable, Column } from '@/components/ui/DataTable'
import { POPrintView } from '@/components/purchasing/POPrintView'
import { PageHelpButton } from '@/components/help/PageHelpButton'
import { useAuth } from '@/contexts/AuthContext'
import { useSettings } from '@/contexts/SettingsContext'
import { usePurchaseOrders } from '@/hooks/usePurchasing'
import { useSuppliers } from '@/hooks/useData'
import { formatCurrency, formatDate } from '@/lib/utils'
import { printElement } from '@/lib/printElement'
import { exportToPdf } from '@/lib/exportToPdf'

const parseItemsArray = (raw: any): any[] => {
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return []
}

export const FinancePurchaseOrders: React.FC = () => {
  const { user, can } = useAuth()
  const { settings } = useSettings()
  const { data: pos = [], loading, refetch } = usePurchaseOrders()
  const { data: suppliers = [] } = useSuppliers()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [supplierFilter, setSupplierFilter] = useState('all')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [printPoData, setPrintPoData] = useState<{ po: any; supplier: any } | null>(null)

  const hasFinanceAccess = Boolean(
    can('finance.reports.view') ||
    can('finance.invoices.view') ||
    can('finance.accounting.view') ||
    user?.role === 'finance' ||
    user?.role === 'accountant' ||
    user?.role === 'admin' ||
    user?.roleName?.toLowerCase().includes('finance') ||
    user?.roleName?.toLowerCase().includes('account')
  )

  const supplierMap = useMemo(() => {
    const map = new Map<string, any>()
    ;(suppliers || []).forEach((s: any) => {
      if (s?.id) map.set(s.id, s)
    })
    return map
  }, [suppliers])

  const getSupplier = (supplierId: string) => supplierMap.get(supplierId)
  const getSupplierName = (supplierId: string) =>
    supplierMap.get(supplierId)?.name || supplierId || 'Unknown Supplier'

  const filteredPOs = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (pos || []).filter((po: any) => {
      if (statusFilter !== 'all' && String(po.status || '').toLowerCase() !== statusFilter) {
        return false
      }
      if (supplierFilter !== 'all' && po.supplierId !== supplierFilter) {
        return false
      }
      const d = String(po.date || po.createdAt || '').slice(0, 10)
      if (startDate && d && d < startDate) return false
      if (endDate && d && d > endDate) return false

      if (q) {
        const supName = getSupplierName(po.supplierId).toLowerCase()
        const idMatch = String(po.id || '').toLowerCase().includes(q)
        const supMatch = supName.includes(q)
        const notesMatch = String(po.notes || '').toLowerCase().includes(q)
        const itemsText = parseItemsArray(po.items)
          .map((it: any) => `${it.name || ''} ${it.description || ''}`)
          .join(' ')
          .toLowerCase()
        if (!idMatch && !supMatch && !notesMatch && !itemsText.includes(q)) return false
      }
      return true
    })
  }, [pos, search, statusFilter, supplierFilter, startDate, endDate, supplierMap])

  const summary = useMemo(() => {
    let totalLkr = 0
    let totalUsd = 0
    let approvedCount = 0
    let pendingCount = 0

    filteredPOs.forEach((po: any) => {
      const amt = Number(po.totalAmount || 0)
      if (String(po.currency || '').toUpperCase() === 'USD') {
        totalUsd += amt
      } else {
        totalLkr += amt
      }
      const st = String(po.status || '').toLowerCase()
      if (['approved', 'ordered', 'sent', 'received', 'partially_received'].includes(st)) {
        approvedCount++
      } else if (['pending', 'draft'].includes(st)) {
        pendingCount++
      }
    })

    return {
      count: filteredPOs.length,
      approvedCount,
      pendingCount,
      totalLkr,
      totalUsd,
    }
  }, [filteredPOs])

  if (!hasFinanceAccess) {
    return (
      <div className="py-16 flex justify-center">
        <GlassCard className="p-8 max-w-md text-center space-y-3 border border-rose-500/30">
          <div className="mx-auto w-12 h-12 flex items-center justify-center bg-rose-500/10 text-rose-500 border border-rose-500/20">
            <ShieldAlert size={24} />
          </div>
          <h2 className="text-lg font-bold text-primary">Finance Authorization Required</h2>
          <p className="text-xs text-muted">
            You do not have permission to view Purchase Orders for Finance. This section is restricted to authorized Finance users only.
          </p>
        </GlassCard>
      </div>
    )
  }

  const columns: Column<any>[] = [
    {
      key: 'id',
      header: 'PO # & Date',
      sortable: true,
      render: (_, row) => (
        <div className="min-w-0 leading-tight space-y-0.5">
          <button
            type="button"
            onClick={() => setPrintPoData({ po: row, supplier: getSupplier(row.supplierId) })}
            className="text-xs font-mono font-black text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            {row.id}
          </button>
          <div className="text-[10px] text-muted font-mono">
            {formatDate(row.date)}
            {row.expectedDate ? ` • Exp ${formatDate(row.expectedDate)}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'supplierId',
      header: 'Supplier',
      sortable: true,
      render: (_, row) => {
        const sup = getSupplier(row.supplierId)
        return (
          <div className="min-w-0 max-w-[220px]">
            <p className="text-xs font-bold text-primary uppercase truncate">
              {sup?.name || row.supplierId || 'Unknown Supplier'}
            </p>
            {sup?.phone && <p className="text-[11px] text-muted truncate">{sup.phone}</p>}
          </div>
        )
      },
    },
    {
      key: 'items',
      header: 'Items',
      render: (_, row) => {
        const items = parseItemsArray(row.items)
        const first = items[0]
        return (
          <div className="text-xs text-secondary max-w-[240px] truncate">
            {items.length === 0
              ? '—'
              : items.length === 1
              ? first?.name || first?.description || '1 item'
              : `${first?.name || first?.description || 'Item'} (+${items.length - 1} more)`}
          </div>
        )
      },
    },
    {
      key: 'totalAmount',
      header: 'Total Amount',
      align: 'right',
      sortable: true,
      render: (v, row) => {
        const isUsd = String(row.currency || '').toUpperCase() === 'USD'
        const formatted = isUsd
          ? `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : formatCurrency(Number(v || 0))
        return (
          <div className="text-right font-mono">
            <span className="text-xs font-black text-primary">{formatted}</span>
            {Number(row.advancePaid || 0) > 0 && (
              <div className="text-[10px] text-emerald-500 font-semibold">
                Adv Paid: {isUsd ? `$${Number(row.advancePaid).toFixed(2)}` : formatCurrency(Number(row.advancePaid), true)}
              </div>
            )}
          </div>
        )
      },
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      render: (v) => {
        const st = String(v || 'draft').toLowerCase()
        const cls =
          st === 'approved' || st === 'received' || st === 'ordered'
            ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
            : st === 'rejected'
            ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
            : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
        return <Badge className={`rounded-none text-[10px] uppercase ${cls}`}>{st.replace(/_/g, ' ')}</Badge>
      },
    },
    {
      key: 'actions',
      header: 'View',
      align: 'right',
      render: (_, row) => (
        <Button
          variant="ghost"
          size="sm"
          icon={Eye}
          onClick={() => setPrintPoData({ po: row, supplier: getSupplier(row.supplierId) })}
          className="text-xs text-blue-500 hover:text-blue-400"
        >
          View PO
        </Button>
      ),
    },
  ]

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-theme-subtle">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-none bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
            <ShoppingCart size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold text-primary tracking-tight">
                Purchase Orders for Finance
              </h1>
              <Badge className="bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30 text-xs font-semibold uppercase tracking-wider rounded-none">
                Finance Read-Only
              </Badge>
            </div>
            <p className="text-xs text-muted mt-0.5">
              Read-only view of created supplier Purchase Orders for Finance verification and reference.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => refetch()}>
            Refresh
          </Button>
          <PageHelpButton moduleId="finance-purchase-orders" />
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard className="p-4 border-l-4 border-l-blue-500">
          <div className="text-xs text-muted">Total Purchase Orders</div>
          <div className="text-2xl font-bold text-primary mt-1">{summary.count}</div>
        </GlassCard>
        <GlassCard className="p-4 border-l-4 border-l-emerald-500">
          <div className="text-xs text-muted">Approved / Ordered / Received</div>
          <div className="text-2xl font-bold text-emerald-500 mt-1">{summary.approvedCount}</div>
        </GlassCard>
        <GlassCard className="p-4 border-l-4 border-l-amber-500">
          <div className="text-xs text-muted">Draft / Pending</div>
          <div className="text-2xl font-bold text-amber-500 mt-1">{summary.pendingCount}</div>
        </GlassCard>
        <GlassCard className="p-4 border-l-4 border-l-purple-500">
          <div className="text-xs text-muted">Total PO Value</div>
          <div className="text-lg font-bold font-mono text-primary mt-1">
            {formatCurrency(summary.totalLkr)}
          </div>
          {summary.totalUsd > 0 && (
            <div className="text-xs font-mono text-blue-500 mt-0.5">
              + ${summary.totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
            </div>
          )}
        </GlassCard>
      </div>

      {/* Filters */}
      <GlassCard className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search PO #, supplier, item, or notes..."
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-surface2 border border-theme-subtle px-2.5 py-1.5 text-xs text-primary rounded-none outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="ordered">Ordered</option>
            <option value="partially_received">Partially Received</option>
            <option value="received">Received</option>
            <option value="rejected">Rejected</option>
          </select>
          <select
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            className="bg-surface2 border border-theme-subtle px-2.5 py-1.5 text-xs text-primary rounded-none outline-none max-w-[200px]"
          >
            <option value="all">All Suppliers</option>
            {(suppliers || []).map((s: any) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1.5 text-xs">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-surface2 border border-theme-subtle px-2 py-1.5 text-xs text-primary rounded-none outline-none"
            />
            <span className="text-muted">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-surface2 border border-theme-subtle px-2 py-1.5 text-xs text-primary rounded-none outline-none"
            />
          </div>
        </div>
      </GlassCard>

      {/* PO Table */}
      <GlassCard className="p-0 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-muted">Loading purchase orders...</div>
        ) : (
          <DataTable
            data={filteredPOs}
            columns={columns}
            keyExtractor={(row: any) => row.id}
            itemsPerPage={25}
            itemLabel="purchase orders"
            emptyMessage="No purchase orders found."
          />
        )}
      </GlassCard>

      {/* Read-only PO Print / View Modal */}
      {printPoData && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-4 sm:p-6">
          <div className="w-full max-w-[900px] space-y-3">
            <div className="flex items-center justify-between bg-surface border border-theme-subtle px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-primary">
                  Purchase Order: {printPoData.po?.id}
                </span>
                <Badge className="rounded-none text-[10px] uppercase bg-blue-500/15 text-blue-500 border-blue-500/30">
                  Read-Only View
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Printer}
                  onClick={() => printElement('finance-po-print-area', `PO-${printPoData.po?.id}`)}
                >
                  Print
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Download}
                  onClick={() => exportToPdf('finance-po-print-area', `PO-${printPoData.po?.id}.pdf`)}
                >
                  PDF
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={X}
                  onClick={() => setPrintPoData(null)}
                >
                  Close
                </Button>
              </div>
            </div>
            <div id="finance-po-print-area" className="bg-white shadow-xl overflow-hidden mx-auto">
              <POPrintView
                po={printPoData.po}
                supplier={printPoData.supplier}
                settings={settings}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

import React, { useMemo, useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import {
  ShoppingCart, ShieldAlert, Eye, Printer, Download, RefreshCw, X, Search, Building2, CreditCard, ChevronDown
} from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { SearchBar } from '@/components/ui/SearchBar'
import { DataTable, Column } from '@/components/ui/DataTable'
import { Modal } from '@/components/ui/Modal'
import { POPrintView } from '@/components/purchasing/POPrintView'
import { RecordPoAdvanceModal } from '@/components/purchasing/RecordPoAdvanceModal'
import { PaymentVoucherPrintModal } from '@/components/finance/PaymentVoucherPrintModal'
import { PageHelpButton } from '@/components/help/PageHelpButton'
import { useAuth } from '@/contexts/AuthContext'
import { useSettings } from '@/contexts/SettingsContext'
import { useDialog } from '@/components/ui/DialogProvider'
import { usePurchaseOrders, useGRNs, useBills } from '@/hooks/usePurchasing'
import { useSuppliers } from '@/hooks/useData'
import { getPaymentVouchers } from '@/lib/api'
import { formatCurrency, formatDate } from '@/lib/utils'
import { UsdLkrHint } from '@/components/ui/UsdLkrHint'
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
  const { toast } = useDialog()
  const { data: pos = [], loading, refetch } = usePurchaseOrders()
  const { data: grns = [] } = useGRNs()
  const { data: bills = [], refetch: refetchBills } = useBills()
  const { data: suppliers = [] } = useSuppliers()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [supplierFilter, setSupplierFilter] = useState('all')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [printPoData, setPrintPoData] = useState<{ po: any; supplier: any } | null>(null)
  const [advancePo, setAdvancePo] = useState<any | null>(null)
  const [printVoucher, setPrintVoucher] = useState<any | null>(null)
  const [vouchers, setVouchers] = useState<any[]>([])
  const [openActionMenu, setOpenActionMenu] = useState<{ id: string; top: number; left: number; row: any } | null>(null)

  useEffect(() => {
    const handleDocClick = () => setOpenActionMenu(null)
    if (openActionMenu) {
      window.addEventListener('click', handleDocClick)
      return () => window.removeEventListener('click', handleDocClick)
    }
  }, [openActionMenu])

  const loadVouchers = () => {
    getPaymentVouchers()
      .then((res: any) => setVouchers(Array.isArray(res) ? res : []))
      .catch(() => setVouchers([]))
  }

  useEffect(() => {
    loadVouchers()
  }, [])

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

  const getMatchedAdvanceVouchers = (row: any) => {
    if (Array.isArray(row.advanceVouchers) && row.advanceVouchers.length > 0) return row.advanceVouchers
    return vouchers.filter((v: any) =>
      v.category === 'PO Advance Payment' &&
      ((v.relatedBillNo && (v.relatedBillNo.includes(row.id) || (row.poNo && v.relatedBillNo.includes(row.poNo)))) ||
       (v.description && (v.description.includes(row.id) || (row.poNo && v.description.includes(row.poNo)))))
    )
  }

  const columns: Column<any>[] = [
    {
      key: 'id',
      header: 'PO # & Date',
      sortable: true,
      render: (_, row) => (
        <div className="min-w-0 leading-tight space-y-1">
          <button
            type="button"
            onClick={() => setPrintPoData({ po: row, supplier: getSupplier(row.supplierId) })}
            className="text-xs font-mono font-black text-blue-600 dark:text-blue-400 hover:underline cursor-pointer block"
          >
            {row.poNo || row.id}
          </button>
          <div className="text-[10px] text-muted font-mono">
            {formatDate(row.date)}
            {(row.expectedDate || row.expectedDeliveryDate) ? ` • Exp ${formatDate(row.expectedDate || row.expectedDeliveryDate)}` : ''}
          </div>
          {(row.mrId || row.woNo || row.paymentTerms) && (
            <div className="flex items-center gap-1 flex-wrap">
              {row.mrId && (
                <span className="px-1.5 py-0.2 rounded text-[9px] font-mono bg-surface2 text-secondary border border-theme-subtle">
                  MR: {row.mrId}
                </span>
              )}
              {row.woNo && (
                <span className="px-1.5 py-0.2 rounded text-[9px] font-mono bg-purple-500/10 text-purple-600 border border-purple-500/20">
                  WO: {row.woNo}
                </span>
              )}
              {row.paymentTerms && (
                <span className="px-1.5 py-0.2 rounded text-[9px] bg-surface2 text-muted border border-theme-subtle">
                  {row.paymentTerms}
                </span>
              )}
            </div>
          )}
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
          <div className="min-w-0 max-w-[230px]">
            <p className="text-xs font-bold text-primary uppercase truncate">
              {sup?.company || sup?.name || row.supplierName || row.supplierId || 'Unknown Supplier'}
            </p>
            {sup?.phone && <p className="text-[10.5px] text-muted truncate">{sup.phone}</p>}
            {sup?.vat && <p className="text-[10px] text-muted font-mono truncate">VAT: {sup.vat}</p>}
          </div>
        )
      },
    },
    {
      key: 'items',
      header: 'Items & Qty / Receipt',
      render: (_, row) => {
        const items = parseItemsArray(row.items)
        const first = items[0]
        const totalQty = items.reduce((s: number, it: any) => s + Number(it.qty || it.quantity || 0), 0)
        const poGrns = (grns || []).filter((g: any) => !g.isCustomerSample && (g.poId === row.id || (Array.isArray(g.poIds) && g.poIds.includes(row.id))))
        const recQty = poGrns.reduce((s: number, g: any) => {
          const gItems = parseItemsArray(g.items)
          return s + gItems.reduce((gs: number, gi: any) => gs + Number(gi.receivedQty || gi.qty || gi.quantity || 0), 0)
        }, 0)
        return (
          <div className="text-xs text-secondary max-w-[260px] space-y-0.5">
            <div className="truncate font-medium text-primary">
              {items.length === 0
                ? '—'
                : items.length === 1
                ? first?.desc || first?.name || first?.description || '1 item'
                : `${first?.desc || first?.name || first?.description || 'Item'} (+${items.length - 1} more)`}
            </div>
            <div className="text-[10.5px] font-mono text-muted">
              {totalQty > 0 ? `${totalQty.toFixed(2)} pcs` : `${items.length} line(s)`} • {totalQty > 0 ? `${recQty} / ${totalQty} received` : `${poGrns.length} GRN(s)`}
            </div>
          </div>
        )
      },
    },
    {
      key: 'totalAmount',
      header: 'Value & Tax / Advance',
      align: 'right',
      sortable: true,
      render: (v, row) => {
        const isUsd = String(row.currency || '').toUpperCase() === 'USD'
        const fmtAmt = (amt: number, compact = false) =>
          isUsd
            ? `$${Number(amt || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : formatCurrency(amt, compact)
        const advPaid = Number(row.advancePaid || 0)
        const advVouchers = getMatchedAdvanceVouchers(row)
        const matchedBills = (bills || []).filter((b: any) => b.poId === row.id || (row.invoiceNos && row.invoiceNos.includes(b.invoiceNo)))
        const billPaid = matchedBills.reduce((s: number, b: any) => s + Number(b.paidAmount || 0), 0)
        const taxRate = Number(row.taxRate || 0)
        return (
          <div className="text-right font-mono space-y-1">
            <div className="flex items-center justify-end gap-1">
              {isUsd && (
                <span className="px-1.5 py-0.2 rounded text-[9px] font-mono font-black bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                  USD
                </span>
              )}
              <span className="text-xs font-black text-primary">{fmtAmt(Number(v || 0))}</span>
            </div>
            <UsdLkrHint amount={Number(v || 0)} currency={row.currency} />
            {(row.taxProfileId || taxRate > 0) && (
              <div>
                <span className="inline-block px-1.5 py-0.2 rounded text-[9px] bg-surface2 text-muted border border-theme-subtle">
                  {row.taxProfileId === 'tp_vat18' ? 'VAT 18%' : row.taxProfileId === 'tp_vat18_absorbed' ? 'VAT Incl.' : taxRate > 0 ? `Tax ${taxRate}%` : 'Tax'}
                </span>
              </div>
            )}
            {advPaid > 0 && (
              <div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (advVouchers.length > 0) {
                      const latestV = advVouchers[advVouchers.length - 1]
                      const sup = getSupplier(row.supplierId)
                      setPrintVoucher({
                        ...latestV,
                        payeeName: sup?.company || sup?.name || row.supplierName || row.supplierId,
                        category: 'PO Advance Payment',
                        relatedBillNo: `PO: ${row.poNo || row.id}`,
                      })
                    } else {
                      setAdvancePo(row)
                    }
                  }}
                  className="inline-block px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25 cursor-pointer"
                  title="Click to View / Print Advance Payment Receipt"
                >
                  Adv Paid: {fmtAmt(advPaid, true)}
                </button>
                <UsdLkrHint amount={advPaid} currency={row.currency} />
              </div>
            )}
            {billPaid > 0 && billPaid > advPaid && (
              <div className="text-[9.5px] text-blue-600 font-semibold">
                <div>Bill Paid: {fmtAmt(billPaid, true)}</div>
                <UsdLkrHint amount={billPaid} currency={row.currency} />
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
      header: 'Actions',
      align: 'right',
      render: (_, row) => {
        const isOpen = openActionMenu?.id === row.id
        return (
          <div className="flex justify-end">
            <button
              type="button"
              data-no-row-click="true"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                if (isOpen) {
                  setOpenActionMenu(null)
                } else {
                  const rect = e.currentTarget.getBoundingClientRect()
                  const left = Math.min(window.innerWidth - 220, Math.max(8, rect.right - 210))
                  const top = rect.bottom + 6 + 150 > window.innerHeight ? Math.max(8, rect.top - 140) : rect.bottom + 6
                  setOpenActionMenu({ id: row.id, top, left, row })
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-theme-subtle bg-surface hover:bg-surface2 text-primary transition-colors cursor-pointer"
            >
              <span>Actions</span>
              <ChevronDown size={13} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>
        )
      },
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
      <Modal
        isOpen={!!printPoData}
        onClose={() => setPrintPoData(null)}
        title={`Purchase Order Document - #${printPoData?.po?.id || ''}`}
        size="xl"
      >
        {printPoData && (
          <div className="bg-neutral-100 dark:bg-neutral-900 p-4 max-h-[82vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-3 px-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted">A4 Vector Document Preview</span>
                <Badge className="rounded-none text-[10px] uppercase bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30">
                  Finance Read-Only
                </Badge>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Download}
                  onClick={() => exportToPdf('po-print-section', `PO_${printPoData.po.id}.pdf`)}
                  className="bg-surface border border-theme-subtle hover:bg-surface2"
                >
                  Export PDF
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={Printer}
                  onClick={() => printElement('po-print-section', `PO_${printPoData.po.id}`)}
                >
                  Print PO
                </Button>
              </div>
            </div>
            <div className="bg-white shadow-xl rounded-none overflow-hidden mx-auto">
              <POPrintView
                po={printPoData.po}
                supplier={printPoData.supplier}
                settings={settings}
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Record PO Advance Payment & Issue Payment Voucher Modal */}
      {advancePo && (
        <RecordPoAdvanceModal
          isOpen={Boolean(advancePo)}
          onClose={() => setAdvancePo(null)}
          po={advancePo}
          supplierName={
            getSupplier(advancePo.supplierId)?.company ||
            getSupplier(advancePo.supplierId)?.name ||
            advancePo.supplierName ||
            advancePo.supplierId
          }
          toast={toast}
          onSuccess={() => {
            refetch()
            refetchBills()
            loadVouchers()
          }}
          onPrintVoucher={(v) => setPrintVoucher(v)}
        />
      )}

      {/* Print PO Advance Payment Voucher Modal */}
      <PaymentVoucherPrintModal
        isOpen={Boolean(printVoucher)}
        onClose={() => setPrintVoucher(null)}
        voucher={printVoucher}
      />

      {/* Portal Actions Dropdown */}
      {openActionMenu && createPortal(
        (() => {
          const row = openActionMenu.row
          const sup = getSupplier(row.supplierId)
          const advVouchers = getMatchedAdvanceVouchers(row)
          const latestAdv = advVouchers.length > 0 ? advVouchers[advVouchers.length - 1] : null
          return (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ top: openActionMenu.top, left: openActionMenu.left }}
              className="fixed z-[9999] w-52 bg-surface border border-theme-subtle rounded-xl shadow-2xl py-1.5 animate-fade-in"
            >
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted border-b border-theme-subtle/50 mb-1">
                {row.poNo || row.id}
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpenActionMenu(null)
                  setPrintPoData({ po: row, supplier: sup })
                }}
                className="w-full text-left px-3.5 py-2 text-xs text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 flex items-center gap-2 font-medium cursor-pointer"
              >
                <Eye size={13} className="text-blue-500" />
                <span>Preview / View PO</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenActionMenu(null)
                  setAdvancePo(row)
                }}
                className="w-full text-left px-3.5 py-2 text-xs text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-2 font-medium cursor-pointer"
              >
                <CreditCard size={13} className="text-emerald-500" />
                <span>Pay Advance</span>
              </button>
              {latestAdv && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenActionMenu(null)
                    setPrintVoucher({
                      ...latestAdv,
                      payeeName: sup?.company || sup?.name || row.supplierName || row.supplierId,
                      category: 'PO Advance Payment',
                      relatedBillNo: `PO: ${row.poNo || row.id}`,
                    })
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 flex items-center gap-2 font-medium cursor-pointer"
                >
                  <Printer size={13} className="text-purple-500" />
                  <span>Advance Receipt ({latestAdv.voucherNo})</span>
                </button>
              )}
            </div>
          )
        })(),
        document.body
      )}
    </div>
  )
}

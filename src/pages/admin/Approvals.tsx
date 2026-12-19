import React, { useState, useMemo, useEffect, useCallback } from 'react'
import { 
  CheckSquare, Search, Check, X, FileText, Eye, Clock, ShieldCheck, 
  History, Filter, User, RefreshCw, CheckCircle2, XCircle, ArrowLeftRight, Package,
  ShoppingBag, AlertTriangle
} from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { useCustomers, useQuotations, useLeads, useFinishedGoodsOrders } from '@/hooks/useData'
import { 
  approveCreditLimit, approveQuotation, rejectQuotation, approveQuotationEdit, 
  rejectQuotationEdit, approveOrderAdvanceWaiver, rejectOrderAdvanceWaiver, 
  fetchApprovalLogs, fetchSubstituteRequests, approveMaterialSubstitute, 
  rejectMaterialSubstitute, createMRForShortage 
} from '@/lib/api'
import { formatCurrency, formatDate, openDataUriOrUrl, resolveFileUrl } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { useDialog } from '@/components/ui/DialogProvider'
import { QuotationPrintView } from '@/components/QuotationPrintView'
import { useSettings } from '@/contexts/SettingsContext'
import { PageHelpButton } from '@/components/help/PageHelpButton'

export default function Approvals() {
  const { user, can } = useAuth()
  const { toast } = useDialog()
  const { settings } = useSettings()

  const { data: customers = [], refetch: refetchCustomers } = useCustomers()
  const { data: quotations = [], refetch: refetchQuotations } = useQuotations()
  const { data: orders = [], refetch: refetchOrders } = useFinishedGoodsOrders()
  const { data: leads = [] } = useLeads()

  const [activeTab, setActiveTab] = useState<'quotations' | 'orders' | 'credit' | 'substitutes' | 'history'>('quotations')
  const [substituteRequests, setSubstituteRequests] = useState<any[]>([])
  const [loadingSubstitutes, setLoadingSubstitutes] = useState(false)
  const [search, setSearch] = useState('')
  const [processing, setProcessing] = useState<string | null>(null)

  // Approval History state & filters
  const [approvalLogs, setApprovalLogs] = useState<any[]>([])
  const [loadingLogs, setLoadingLogs] = useState(false)
  const [historyModuleFilter, setHistoryModuleFilter] = useState<string>('all')
  const [historyActionFilter, setHistoryActionFilter] = useState<string>('all')
  const [historySearch, setHistorySearch] = useState('')
  const [selectedLogDetail, setSelectedLogDetail] = useState<any | null>(null)

  // Rejection dialog state
  const [rejectDialog, setRejectDialog] = useState<{ id: string; title: string; type?: 'quote' | 'order' | 'credit' | 'substitute'; workOrderId?: string; bomIndex?: number } | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')

  // Quotation Preview state
  const [previewQuote, setPreviewQuote] = useState<{ quote: any; lead: any } | null>(null)

  // Fetch approval logs
  const loadApprovalLogs = useCallback(async () => {
    setLoadingLogs(true)
    try {
      const logs = await fetchApprovalLogs()
      setApprovalLogs(logs)
    } catch (e: any) {
      console.error('Error fetching approval logs:', e)
    } finally {
      setLoadingLogs(false)
    }
  }, [])

  useEffect(() => {
    loadApprovalLogs()
  }, [loadApprovalLogs])
  const loadSubstituteRequests = useCallback(async () => {
    setLoadingSubstitutes(true)
    try {
      const data = await fetchSubstituteRequests()
      setSubstituteRequests(data || [])
    } catch (e: any) {
      console.error('Error fetching substitute requests:', e)
    } finally {
      setLoadingSubstitutes(false)
    }
  }, [])

  useEffect(() => {
    loadSubstituteRequests()
  }, [loadSubstituteRequests])


  // --- Quotation Approvals (Pending) ---
  const pendingQuotations = useMemo(() => {
    return quotations.filter((q: any) => {
      let parsed: any = {}
      try { parsed = typeof q.data === 'string' ? JSON.parse(q.data || '{}') : (q.data || {}) } catch (e) {}
      // Drafts should NEVER be in approvals
      const st = (q.status || '').toLowerCase().trim();
      const tp = (q.type || '').toLowerCase().trim();
      if (tp === 'draft' || tp === 'product_draft' || st === 'draft' || !st) return false;
      if (st !== 'pending approval' && st !== 'pending edit approval') return false;
      if (!search.trim()) return true
      const term = search.toLowerCase()
      const quoNo = (parsed.quotationNo || q.docNo || q.id || '').toLowerCase()
      const client = (parsed.customerCompany || parsed.customerName || q.leadId || '').toLowerCase()
      return quoNo.includes(term) || client.includes(term)
    })
  }, [quotations, search])

  // --- Sales Orders Approvals (Pending Advance Waiver) ---
  const pendingOrders = useMemo(() => {
    return orders.filter((o: any) => {
      const st = (o.status || '').toLowerCase().trim();
      const isPending = st === 'pending advance approval' || st === 'pending approval';
      if (!isPending) return false;
      if (!search.trim()) return true;
      const term = search.toLowerCase();
      const ordNo = (o.orderNo || o.id || '').toLowerCase();
      const client = (o.customerName || o.customerCompany || '').toLowerCase();
      const qNo = (o.quotationNo || '').toLowerCase();
      const poNo = (o.customerPoNo || '').toLowerCase();
      return ordNo.includes(term) || client.includes(term) || qNo.includes(term) || poNo.includes(term);
    });
  }, [orders, search]);

  // --- Credit Limit Approvals (Pending) ---
  const pendingCredits = useMemo(() => {
    return customers.filter((c: any) => {
      const isPending = c.creditLimitStatus === 'pending'
      if (!isPending) return false
      if (!search.trim()) return true
      const term = search.toLowerCase()
      return (c.name || '').toLowerCase().includes(term) || (c.company || '').toLowerCase().includes(term)
    })
  }, [customers, search])


  // --- Material Substitutes & Shortages (Pending) ---
  const pendingSubstitutes = useMemo(() => {
    return substituteRequests.filter((item: any) => {
      const isPending = item.substituteRequest?.status === 'pending_approval'
      if (!isPending) return false
      if (!search.trim()) return true
      const term = search.toLowerCase()
      return (
        (item.workOrderNo || '').toLowerCase().includes(term) ||
        (item.material || '').toLowerCase().includes(term) ||
        (item.substituteRequest?.substituteMaterial || '').toLowerCase().includes(term) ||
        (item.customer || '').toLowerCase().includes(term)
      )
    })
  }, [substituteRequests, search])

  // --- Filtered Approval History Logs ---
  const filteredHistory = useMemo(() => {
    return approvalLogs.filter(log => {
      if (historyModuleFilter !== 'all' && log.module !== historyModuleFilter) return false
      if (historyActionFilter !== 'all' && log.action !== historyActionFilter) return false
      if (!historySearch.trim()) return true
      const term = historySearch.toLowerCase()
      return (
        (log.recordNo || '').toLowerCase().includes(term) ||
        (log.entityName || '').toLowerCase().includes(term) ||
        (log.actionBy || '').toLowerCase().includes(term) ||
        (log.notes || '').toLowerCase().includes(term)
      )
    })
  }, [approvalLogs, historyModuleFilter, historyActionFilter, historySearch])

  // Summary Metrics
  const metrics = useMemo(() => {
    const quotesTotal = pendingQuotations.reduce((sum, q) => {
      let parsed: any = {}
      try { parsed = JSON.parse(q.data || '{}') } catch (e) {}
      return sum + (Number(q.totalAmount || parsed.custTotals?.total || 0))
    }, 0)

    const creditTotal = pendingCredits.reduce((sum, c) => sum + (Number(c.pendingCreditLimit || 0)), 0)
    const approvedTotal = approvalLogs.filter(l => l.action === 'Approved').length
    const rejectedTotal = approvalLogs.filter(l => l.action === 'Rejected').length

    return {
      pendingQuotesCount: pendingQuotations.length,
      pendingQuotesTotal: quotesTotal,
      pendingCreditsCount: pendingCredits.length,
      pendingCreditsTotal: creditTotal,
      approvedCount: approvedTotal,
      rejectedCount: rejectedTotal,
      totalHistoryCount: approvalLogs.length
    }
  }, [pendingQuotations, pendingCredits, approvalLogs])

  // Actions: Quotations
  const handleApproveQuotation = async (q: any) => {
    setProcessing(q.id)
    try {
      await approveQuotation(q.id, user?.name || 'Authorized Manager')
      toast(`Quotation ${q.id} approved successfully!`, 'success')
      await refetchQuotations()
      await loadApprovalLogs()
    } catch (e: any) {
      toast(e.message || 'Failed to approve quotation', 'error')
    } finally {
      setProcessing(null)
    }
  }

  const handleApproveQuotationEdit = async (q: any) => {
    setProcessing(q.id)
    try {
      await approveQuotationEdit(q.id, user?.name || 'Authorized Manager', 'Quotation edit unlocked')
      toast(`Quotation ${q.id} unlocked for editing (set to Draft)!`, 'success')
      await refetchQuotations()
      await loadApprovalLogs()
    } catch (e: any) {
      toast(e.message || 'Failed to approve edit request', 'error')
    } finally {
      setProcessing(null)
    }
  }

  const handleRejectQuotationEdit = async (q: any) => {
    setProcessing(q.id)
    try {
      await rejectQuotationEdit(q.id, user?.name || 'Authorized Manager', 'Edit request denied')
      toast(`Quotation edit request rejected. Quotation remains Approved.`, 'info')
      await refetchQuotations()
      await loadApprovalLogs()
    } catch (e: any) {
      toast(e.message || 'Failed to reject edit request', 'error')
    } finally {
      setProcessing(null)
    }
  }

  const handleApproveOrderAdvanceWaiver = async (ord: any) => {
    setProcessing(ord.id)
    try {
      await approveOrderAdvanceWaiver(ord.id, user?.name || 'Authorized Admin', 'Advance waiver authorized by management')
      toast(`Sales Order ${ord.orderNo} advance waiver approved! Order is now Confirmed.`, 'success')
      await refetchOrders()
      await loadApprovalLogs()
    } catch (e: any) {
      toast(e.message || 'Failed to approve advance waiver', 'error')
    } finally {
      setProcessing(null)
    }
  }

  const handleRejectOrderAdvanceWaiver = (ord: any) => {
    setRejectDialog({
      id: ord.id,
      title: `Reject Sales Order ${ord.orderNo} (Advance Waiver)`,
      type: 'order'
    })
  }

  const handleConfirmRejectQuotation = async () => {
    if (!rejectDialog) return
    setProcessing(rejectDialog.id)
    try {
      if (rejectDialog.type === 'credit') {
        await approveCreditLimit(rejectDialog.id, 'rejected', user?.name || 'Authorized Approver', rejectionReason)
        toast(`Credit limit request rejected with notes.`, 'info')
        await refetchCustomers()
      } else if (rejectDialog.type === 'order') {
        await rejectOrderAdvanceWaiver(rejectDialog.id, user?.name || 'Authorized Approver', rejectionReason)
        toast(`Sales Order advance waiver rejected.`, 'info')
        await refetchOrders()
      } else {
        await rejectQuotation(rejectDialog.id, rejectionReason)
        toast(`Quotation rejected with notes.`, 'info')
        await refetchQuotations()
      }
      setRejectDialog(null)
      setRejectionReason('')
      await loadApprovalLogs()
    } catch (e: any) {
      toast(e.message || 'Failed to reject request', 'error')
    } finally {
      setProcessing(null)
    }
  }


  const handleApproveSubstitute = async (item: any) => {
    setProcessing(`sub-${item.workOrderId}-${item.bomIndex}`)
    try {
      await approveMaterialSubstitute(item.workOrderId, {
        bomIndex: item.bomIndex,
        approvedBy: user?.name || 'Department Head',
        actionNotes: `Approved substitute ${item.substituteRequest?.substituteMaterial || ''} for ${item.material}`
      })
      toast(`Substitute material approved for Work Order #${item.workOrderNo}! BOM updated and ready for issue.`, 'success')
      await loadSubstituteRequests()
      await loadApprovalLogs()
    } catch (e: any) {
      toast(e.message || 'Failed to approve substitute', 'error')
    } finally {
      setProcessing(null)
    }
  }

  const handleCreateMRForShortage = async (item: any) => {
    setProcessing(`mr-${item.workOrderId}-${item.bomIndex}`)
    try {
      const res = await createMRForShortage(item.workOrderId, {
        bomIndex: item.bomIndex,
        requestedBy: user?.name || 'Department Head',
        department: 'Production',
        priority: 'High',
        notes: `Procurement MR auto-generated due to material shortage for ${item.material} on WO #${item.workOrderNo}`
      })
      toast(`Purchase MR ${res.mrNo} raised successfully! Purchasing and sales notified.`, 'success')
      await loadSubstituteRequests()
      await loadApprovalLogs()
    } catch (e: any) {
      toast(e.message || 'Failed to create Purchase MR', 'error')
    } finally {
      setProcessing(null)
    }
  }

  // Actions: Credit Limits
  const handleApproveCredit = async (id: string) => {
    setProcessing(id)
    try {
      await approveCreditLimit(id, 'approved', user?.name || 'Finance Manager')
      toast('Customer credit limit approved!', 'success')
      await refetchCustomers()
      await loadApprovalLogs()
    } catch (e: any) {
      toast(e.message || 'Failed to approve credit limit', 'error')
    } finally {
      setProcessing(null)
    }
  }

  const handleOpenQuotationPreviewFromLog = (log: any) => {
    const q = quotations.find((quote: any) => quote.id === log.recordId || quote.docNo === log.recordNo)
    if (q) {
      const lead = leads.find((l: any) => l.id === q.leadId)
      const cust = customers.find((c: any) => c.id === q.leadId || (lead as any)?.customerId === c.id)
      setPreviewQuote({ quote: q, lead: lead || cust })
    } else {
      setSelectedLogDetail(log)
    }
  }

  const canApproveQuotations = can('approvals.quotations') || user?.role === 'admin' || user?.role === 'manager' || user?.role === 'sales_head' || user?.role === 'crm_manager'
  const canApproveOrders = can('approvals.orders') || can('finance.approvals') || user?.role === 'admin' || user?.role === 'manager' || user?.role === 'sales_head' || user?.role === 'finance_head' || user?.role === 'cfo' || user?.role === 'accountant' || user?.role === 'finance_manager'
  const canApproveCredit = can('approvals.credit_limit') || user?.role === 'admin' || user?.role === 'manager'

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-background">
      {/* Top Header */}
      <div className="shrink-0 p-5 pb-3 border-b border-theme-subtle w-full">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-primary flex items-center gap-2">
              <ShieldCheck size={22} className="text-emerald-500" />
              Central Approvals Hub
            </h1>
            <p className="text-xs text-secondary mt-0.5">
              Review and authorize pending commercial quotations, customer credit limits, and audit historical decisions.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <PageHelpButton moduleId="admin-approvals" />
            {activeTab === 'history' ? (
              <Button
                variant="ghost"
                size="sm"
                icon={RefreshCw}
                onClick={loadApprovalLogs}
                disabled={loadingLogs}
                className="h-8 text-xs rounded-none border border-theme-subtle text-secondary hover:text-primary font-medium"
              >
                Refresh Log
              </Button>
            ) : (
              <div className="relative w-full md:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" size={13} />
                <input
                  type="text"
                  placeholder="Search pending requests..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-8 pr-4 py-1.5 text-xs bg-theme-base border border-theme-subtle rounded-none focus:outline-none focus:border-rex-500 transition-colors"
                />
              </div>
            )}
          </div>
        </div>

        {/* Executive KPI Metric Badges */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3 w-full">
          <GlassCard className="p-3 flex items-center justify-between rounded-none w-full">
            <div>
              <span className="text-xs text-muted font-medium">Pending Quotations</span>
              <div className="text-lg font-mono font-medium text-amber-500 mt-0.5">
                {metrics.pendingQuotesCount}
              </div>
              <span className="text-xs text-muted font-mono">
                Val: {formatCurrency(metrics.pendingQuotesTotal)}
              </span>
            </div>
            <div className="w-8 h-8 rounded-none bg-surface2 text-secondary border border-theme-subtle flex items-center justify-center">
              <FileText size={15} />
            </div>
          </GlassCard>

          <GlassCard className="p-3 flex items-center justify-between rounded-none w-full">
            <div>
              <span className="text-xs text-muted font-medium">Pending Credit Requests</span>
              <div className="text-lg font-mono font-medium text-blue-500 mt-0.5">
                {metrics.pendingCreditsCount}
              </div>
              <span className="text-xs text-muted font-mono">
                Req: {formatCurrency(metrics.pendingCreditsTotal)}
              </span>
            </div>
            <div className="w-8 h-8 rounded-none bg-surface2 text-secondary border border-theme-subtle flex items-center justify-center">
              <CheckSquare size={15} />
            </div>
          </GlassCard>

          <GlassCard className="p-3 flex items-center justify-between rounded-none w-full">
            <div>
              <span className="text-xs text-muted font-medium">Total Approved</span>
              <div className="text-lg font-mono font-medium text-emerald-500 mt-0.5">
                {metrics.approvedCount}
              </div>
              <span className="text-xs text-muted">Decisions Authorized</span>
            </div>
            <div className="w-8 h-8 rounded-none bg-surface2 text-secondary border border-theme-subtle flex items-center justify-center">
              <CheckCircle2 size={15} />
            </div>
          </GlassCard>

          <GlassCard className="p-3 flex items-center justify-between rounded-none w-full">
            <div>
              <span className="text-xs text-muted font-medium">Total Rejected / Returned</span>
              <div className="text-lg font-mono font-medium text-rose-500 mt-0.5">
                {metrics.rejectedCount}
              </div>
              <span className="text-xs text-muted">Returned with Notes</span>
            </div>
            <div className="w-8 h-8 rounded-none bg-surface2 text-secondary border border-theme-subtle flex items-center justify-center">
              <XCircle size={15} />
            </div>
          </GlassCard>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 mt-3 overflow-x-auto w-full">
          <button
            onClick={() => setActiveTab('quotations')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-none text-xs transition-all ${
              activeTab === 'quotations' 
                ? 'bg-surface text-primary border border-theme shadow-xs font-semibold' 
                : 'text-secondary hover:text-primary hover:bg-surface2/50 border border-transparent font-medium'
            }`}
          >
            <FileText size={14} />
            Quotation Approvals
            {pendingQuotations.length > 0 && (
              <span className="px-2 py-0.5 rounded-none text-xs font-mono font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-medium">
                {pendingQuotations.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('orders')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-none text-xs transition-all ${
              activeTab === 'orders' 
                ? 'bg-surface text-primary border border-theme shadow-xs font-semibold' 
                : 'text-secondary hover:text-primary hover:bg-surface2/50 border border-transparent font-medium'
            }`}
          >
            <ShoppingBag size={14} />
            Sales Orders (Advance Waivers)
            {pendingOrders.length > 0 && (
              <span className="px-2 py-0.5 rounded-none text-xs font-mono font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-medium">
                {pendingOrders.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('credit')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-none text-xs transition-all ${
              activeTab === 'credit' 
                ? 'bg-surface text-primary border border-theme shadow-xs font-semibold' 
                : 'text-secondary hover:text-primary hover:bg-surface2/50 border border-transparent font-medium'
            }`}
          >
            <CheckSquare size={14} />
            Credit Limit Requests
            {pendingCredits.length > 0 && (
              <span className="px-2 py-0.5 rounded-none text-xs font-mono font-medium bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 font-medium">
                {pendingCredits.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-none text-xs transition-all ${
              activeTab === 'history' 
                ? 'bg-surface text-primary border border-theme shadow-xs font-semibold' 
                : 'text-secondary hover:text-primary hover:bg-surface2/50 border border-transparent font-medium'
            }`}
          >
            <History size={14} />
            Approval History Log
            <span className="px-2 py-0.5 rounded-none text-xs font-mono font-medium bg-surface2 text-secondary border border-theme-subtle font-medium">
              {metrics.totalHistoryCount}
            </span>
          </button>
        </div>
      </div>

      {/* Main Content Area - Full Width */}
      <div className="flex-1 overflow-y-auto p-5 w-full">
        {/* --- TAB 1: QUOTATIONS PENDING APPROVAL --- */}
        {activeTab === 'quotations' && (
          <GlassCard className="w-full rounded-none">
            <div className="p-4 border-b border-theme-subtle flex items-center justify-between">
              <div>
                <h2 className="text-xs font-semibold text-primary uppercase tracking-wider flex items-center gap-2">
                  <FileText className="w-4 h-4 text-amber-500" />
                  Commercial Quotations Awaiting Approval
                </h2>
                <p className="text-xs text-muted font-medium mt-0.5">
                  Quotations must be authorized before sales executives can dispatch them to clients.
                </p>
              </div>
              <Badge value={`${pendingQuotations.length} Pending`} variant="warning" size="sm" />
            </div>

            {pendingQuotations.length === 0 ? (
              <div className="p-12 text-center text-muted">
                <CheckSquare size={36} className="mx-auto mb-3 opacity-20 text-emerald-500" />
                <p className="text-sm font-medium">All caught up! No quotations pending approval.</p>
                <p className="text-xs text-muted mt-1">Quotations submitted by sales will appear here automatically.</p>
              </div>
            ) : (
              <div className="divide-y divide-theme-subtle">
                {pendingQuotations.map((q: any) => {
                  let parsed: any = {}
                  try { parsed = JSON.parse(q.data || '{}') } catch (e) {}
                  const quoNo = parsed.quotationNo || q.docNo || q.id
                  const lead = leads.find((l: any) => l.id === q.leadId)
                  const cust = customers.find((c: any) => c.id === q.leadId || (lead as any)?.customerId === c.id)
                  const clientName = parsed.customerCompany || cust?.company || parsed.customerName || cust?.name || lead?.name || 'Walk-in Customer'
                  const items = parsed.custItems || parsed.items || []
                  const total = Number(q.totalAmount || parsed.custTotals?.total || 0)

                  return (
                    <div key={q.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-theme-hover/20 transition-colors">
                      <div className="space-y-1 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono font-semibold text-primary">{quoNo}</span>
                          <span className="text-xs bg-surface2 text-secondary px-2 py-0.5 rounded-none border border-theme-subtle font-mono font-medium">
                            v{q.version || 1}
                          </span>
                          {q.status === 'Pending Edit Approval' ? (
                            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-none border bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30">
                              Edit Approval Requested
                            </span>
                          ) : (
                            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-none border bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30">
                              {q.status || 'Pending Approval'}
                            </span>
                          )}
                          <span className="text-xs text-muted flex items-center gap-1 font-mono">
                            <Clock size={11} /> {formatDate(q.date)}
                          </span>
                        </div>

                        <p className="text-xs text-secondary">
                          Client: <span className="font-semibold text-primary">{clientName}</span>
                          {parsed.attention ? ` · Attn: ${parsed.attention}` : ''}
                        </p>

                        {q.status === 'Pending Edit Approval' && q.rejectionReason && (
                          <div className="p-2 bg-purple-500/10 border border-purple-500/20 text-xs text-purple-700 dark:text-purple-300 font-mono">
                            <strong>Reason for Edit Request:</strong> {q.rejectionReason}
                          </div>
                        )}

                        {parsed.subject && (
                          <p className="text-xs text-muted truncate max-w-2xl">
                            {parsed.subject}
                          </p>
                        )}

                        <p className="text-xs text-muted font-medium">
                          {items.length} line item(s) · Terms: {parsed.terms ? 'Specified' : 'Standard'}
                        </p>
                      </div>

                      <div className="flex items-center gap-5">
                        <div className="text-right">
                          <p className="text-xs uppercase tracking-wider text-muted font-medium">Total Quote Value</p>
                          <p className="text-sm font-semibold font-mono text-emerald-600 dark:text-emerald-400">{formatCurrency(total)}</p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setPreviewQuote({ quote: q, lead: lead || cust })}
                            className="text-xs flex items-center gap-1.5 border border-theme-subtle rounded-none hover:bg-surface2 font-medium"
                          >
                            <Eye size={13} /> Preview
                          </Button>

                          {canApproveQuotations ? (
                            q.status === 'Pending Edit Approval' ? (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleRejectQuotationEdit(q)}
                                  disabled={processing === q.id}
                                  className="text-red-500 hover:text-red-400 hover:bg-red-500/10 rounded-none border border-red-500/20 font-medium text-xs"
                                  title="Deny Edit Request"
                                >
                                  <X size={14} /> Deny Edit
                                </Button>
                                <Button
                                  variant="primary"
                                  size="sm"
                                  onClick={() => handleApproveQuotationEdit(q)}
                                  disabled={processing === q.id}
                                  className="bg-purple-600 hover:bg-purple-500 text-white font-medium flex items-center gap-1 rounded-none text-xs"
                                  title="Unlock Quotation to Draft so it can be edited"
                                >
                                  <Check size={14} /> Unlock to Edit
                                </Button>
                              </>
                            ) : (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setRejectDialog({ id: q.id, title: `Reject Quotation ${quoNo}`, type: 'quote' })}
                                  disabled={processing === q.id}
                                  className="text-red-500 hover:text-red-400 hover:bg-red-500/10 rounded-none border border-red-500/20 font-medium"
                                  title="Reject Quotation"
                                >
                                  <X size={14} /> Reject
                                </Button>

                                <Button
                                  variant="primary"
                                  size="sm"
                                  onClick={() => handleApproveQuotation(q)}
                                  disabled={processing === q.id}
                                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center gap-1 rounded-none"
                                >
                                  <Check size={14} /> Approve
                                </Button>
                              </>
                            )
                          ) : (
                            <span className="text-xs text-muted font-medium italic">Approval requires Manager role</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </GlassCard>
        )}

        {/* --- TAB: SALES ORDERS AWAITING ADVANCE WAIVER --- */}
        {activeTab === 'orders' && (
          <GlassCard className="w-full rounded-none">
            <div className="p-4 border-b border-theme-subtle flex items-center justify-between">
              <div>
                <h2 className="text-xs font-semibold text-primary uppercase tracking-wider flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-amber-500" />
                  Commercial Sales Orders Awaiting Advance Waiver Authorization
                </h2>
                <p className="text-xs text-muted font-medium mt-0.5">
                  Orders submitted without an advance payment proforma must be authorized by management before proceeding to production.
                </p>
              </div>
              <Badge value={`${pendingOrders.length} Pending`} variant="warning" size="sm" />
            </div>

            {pendingOrders.length === 0 ? (
              <div className="p-12 text-center text-muted">
                <CheckSquare size={36} className="mx-auto mb-3 opacity-20 text-emerald-500" />
                <p className="text-sm font-medium">All caught up! No sales orders pending advance approval.</p>
                <p className="text-xs text-muted mt-1">Orders created without advance payment proformas will appear here automatically.</p>
              </div>
            ) : (
              <div className="divide-y divide-theme-subtle">
                {pendingOrders.map((ord: any) => {
                  let items: any[] = [];
                  if (ord.items) {
                    try { items = typeof ord.items === 'string' ? JSON.parse(ord.items) : ord.items; } catch (e) {}
                  }
                  const total = Number(ord.totalPrice || ord.totalAmount || ord.subtotal || 0);

                  return (
                    <div key={ord.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-theme-hover/20 transition-colors">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">{ord.orderNo}</span>
                          {ord.quotationNo && (
                            <span className="text-xs bg-surface2 text-secondary px-2 py-0.5 rounded-none border border-theme-subtle font-mono font-medium">
                              Ref Quote: {ord.quotationNo}
                            </span>
                          )}
                          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-none border bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30">
                            {ord.status || 'Pending Approval'}
                          </span>
                          <span className="text-xs text-muted flex items-center gap-1 font-mono">
                            <Clock size={11} /> {formatDate(ord.orderDate || ord.createdAt)}
                          </span>
                        </div>

                        <p className="text-xs text-secondary">
                          Client: <span className="font-semibold text-primary">{ord.customerCompany || ord.customerName}</span>
                          {ord.attention ? ` · Attn: ${ord.attention}` : ''}
                        </p>

                        {ord.customerPoNo && (
                          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-mono">
                            <span>Customer PO: <strong>{ord.customerPoNo}</strong></span>
                            {ord.customerPoDate && <span>(Dated: {ord.customerPoDate})</span>}
                            {ord.customerPoAttachment && (
                              <button
                                type="button"
                                onClick={() => openDataUriOrUrl(ord.customerPoAttachment, `Customer PO - ${ord.customerPoNo || ord.orderNo}`)}
                                className="inline-flex items-center gap-1 text-[11px] underline text-blue-600 hover:text-blue-500 ml-1"
                              >
                                View PO Document
                              </button>
                            )}
                          </div>
                        )}

                        {ord.advanceReceiptAttachment && (
                          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1.5 font-mono">
                            <ShieldCheck size={14} className="shrink-0" />
                            <span>
                              Advance Receipt Uploaded
                              {ord.advanceReceiptNo ? ` (Ref: ${ord.advanceReceiptNo})` : ''}
                              {Number(ord.advanceAmount || 0) > 0 ? ` • Amt: ${formatCurrency(Number(ord.advanceAmount))}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => openDataUriOrUrl(resolveFileUrl(ord.advanceReceiptAttachment) || ord.advanceReceiptAttachment, `Advance_Receipt_${ord.orderNo}`)}
                              className="underline text-blue-600 dark:text-blue-400 font-bold ml-1 cursor-pointer"
                            >
                              View Receipt
                            </button>
                          </div>
                        )}

                        {Boolean(ord.advanceResponsibilityAccepted) && (
                          <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-500/15 border border-amber-500/35 px-2.5 py-1.5 font-semibold">
                            <AlertTriangle size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />
                            <span>
                              Payment Responsibility Guarantee Accepted by{' '}
                              <strong>{ord.advanceResponsibilityBy || ord.createdBy || 'Sales Executive'}</strong>
                            </span>
                          </div>
                        )}

                        {(Boolean(ord.vatCertMissing) || String(ord.notes || '').includes('VAT Certificate Missing')) && (
                          <div className="flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-500/10 border border-rose-500/35 px-2.5 py-1.5 font-semibold">
                            <AlertTriangle size={14} className="shrink-0 text-rose-600 dark:text-rose-400" />
                            <span>
                              VAT Certificate Missing (VAT-Separate Order — Finance Confirmation Required)
                              {ord.withoutVatCertReason ? ` · Reason: ${ord.withoutVatCertReason}` : ''}
                            </span>
                          </div>
                        )}

                        {ord.notes && (
                          <div className="p-2 bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 font-mono">
                            <strong>Waiver Note / Remarks:</strong> {ord.notes}
                          </div>
                        )}

                        <p className="text-xs text-muted font-medium">
                          {items.length} line item(s) · Target Delivery: {ord.targetDeliveryDate ? formatDate(ord.targetDeliveryDate) : 'Not specified'}
                        </p>
                      </div>

                      <div className="flex items-center gap-5">
                        <div className="text-right">
                          <p className="text-xs uppercase tracking-wider text-muted font-medium">Order Value</p>
                          <p className="text-sm font-semibold font-mono text-emerald-600 dark:text-emerald-400">{formatCurrency(total)}</p>
                        </div>

                        <div className="flex items-center gap-2">
                          {canApproveOrders ? (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleRejectOrderAdvanceWaiver(ord)}
                                disabled={processing === ord.id}
                                className="text-red-500 hover:text-red-400 hover:bg-red-500/10 rounded-none border border-red-500/20 font-medium text-xs"
                                title="Reject Advance Waiver Request"
                              >
                                <X size={14} /> Reject
                              </Button>

                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => handleApproveOrderAdvanceWaiver(ord)}
                                disabled={processing === ord.id}
                                className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center gap-1 rounded-none text-xs"
                                title="Confirm & Approve Sales Order"
                              >
                                <Check size={14} /> {(ord.advanceReceiptAttachment || ord.vatCertMissing) ? 'Finance Confirm & Approve' : 'Approve (Waive Advance)'}
                              </Button>
                            </>
                          ) : (
                            <span className="text-xs text-muted font-medium italic">Requires Manager role</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>
        )}

        {/* --- TAB 2: CREDIT LIMIT REQUESTS --- */}
        {activeTab === 'credit' && (
          <GlassCard className="w-full rounded-none">
            <div className="p-4 border-b border-theme-subtle flex items-center justify-between">
              <div>
                <h2 className="text-xs font-semibold text-primary uppercase tracking-wider flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-blue-500" />
                  Customer Credit Limit & Terms Requests
                </h2>
                <p className="text-xs text-muted font-medium mt-0.5">
                  Approve or reject customer requests for credit extensions, payment periods, and advance waivers.
                </p>
              </div>
              <Badge value={`${pendingCredits.length} Pending`} variant="warning" size="sm" />
            </div>

            {pendingCredits.length === 0 ? (
              <div className="p-12 text-center text-muted">
                <CheckSquare size={36} className="mx-auto mb-3 opacity-20 text-blue-500" />
                <p className="text-sm font-medium">No pending credit limit requests at the moment.</p>
              </div>
            ) : (
              <div className="divide-y divide-theme-subtle">
                {pendingCredits.map((customer: any) => (
                  <div key={customer.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-theme-hover/20 transition-colors">
                    <div>
                      <h3 className="text-sm font-semibold text-primary">
                        {customer.name} {customer.company ? `(${customer.company})` : ''}
                      </h3>
                      <p className="text-xs text-secondary mt-0.5">
                        {customer.segment?.toUpperCase()}
                        <span className="mx-2">•</span>
                        Current Limit: <span className="font-medium font-mono">{formatCurrency(customer.creditLimit || 0)}</span>
                        <span className="mx-2">•</span>
                        Advance Required: {customer.requiresAdvance ? 'Yes' : 'No'}
                      </p>
                    </div>

                    <div className="flex items-center gap-6">
                      {Number(customer.pendingCreditLimit) > 0 && Number(customer.pendingCreditLimit) !== Number(customer.creditLimit) && (
                        <div className="text-right">
                          <p className="text-xs uppercase tracking-wider text-muted font-medium">Requested Limit</p>
                          <p className="text-sm font-semibold text-amber-500 font-mono">{formatCurrency(customer.pendingCreditLimit || 0)}</p>
                        </div>
                      )}

                      {customer.pendingRequiresAdvance !== null && Boolean(customer.pendingRequiresAdvance) !== Boolean(customer.requiresAdvance) && (
                        <div className="text-right">
                          <p className="text-xs uppercase tracking-wider text-muted font-medium">Advance Policy</p>
                          <p className="text-xs font-semibold text-amber-500">{customer.pendingRequiresAdvance ? 'Advance Req.' : 'Waiver'}</p>
                        </div>
                      )}

                      {customer.pendingCreditDays !== null && customer.pendingCreditDays !== customer.creditDays && (
                        <div className="text-right">
                          <p className="text-xs uppercase tracking-wider text-muted font-medium">Requested Period</p>
                          <p className="text-xs font-semibold text-amber-500 font-mono">{customer.pendingCreditDays} Days</p>
                        </div>
                      )}

                      {canApproveCredit ? (
                        <div className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setRejectDialog({ id: customer.id, title: `Reject Credit Limit for ${customer.company || customer.name}`, type: 'credit' })}
                            disabled={processing === customer.id}
                            className="text-red-500 hover:text-red-400 hover:bg-red-500/10 rounded-none border border-red-500/20 font-medium"
                            title="Reject Request"
                          >
                            <X size={14} /> Reject
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => handleApproveCredit(customer.id)}
                            disabled={processing === customer.id}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded-none"
                          >
                            <Check size={14} className="mr-1" /> Approve
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted font-medium italic">Approval requires Finance / Manager role</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        )}


        {/* --- TAB 3: MATERIAL SUBSTITUTES & SHORTAGES --- */}
        {activeTab === 'substitutes' && (
          <GlassCard className="w-full rounded-none">
            <div className="p-4 border-b border-theme-subtle flex items-center justify-between">
              <div>
                <h2 className="text-xs font-semibold text-primary uppercase tracking-wider flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4 text-amber-500" />
                  Material Shortages & Alternative Substitutes
                </h2>
                <p className="text-xs text-muted font-medium mt-0.5">
                  Stores shortage alerts and proposed in-stock substitutes requiring Department Head sign-off or Purchase MR creation.
                </p>
              </div>
              <Badge value={`${pendingSubstitutes.length} Pending`} variant="warning" size="sm" />
            </div>

            {pendingSubstitutes.length === 0 ? (
              <div className="p-12 text-center text-muted">
                <ArrowLeftRight size={36} className="mx-auto mb-3 opacity-20 text-amber-500" />
                <p className="text-sm font-medium">No pending material substitute or shortage requests.</p>
                <p className="text-xs text-muted mt-1">When stores reports a material shortage on a Work Order, it will appear here for review.</p>
              </div>
            ) : (
              <div className="divide-y divide-theme-subtle">
                {pendingSubstitutes.map((item: any, idx: number) => {
                  const sub = item.substituteRequest || {}
                  const isProcessing = processing === `sub-${item.workOrderId}-${item.bomIndex}` || processing === `mr-${item.workOrderId}-${item.bomIndex}`

                  return (
                    <div key={`${item.workOrderId}-${item.bomIndex}-${idx}`} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-theme-hover/20 transition-colors">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono font-bold text-rex-600 dark:text-rex-400 bg-rex-500/10 border border-rex-500/20 px-2 py-0.5">
                            WO: {item.workOrderNo}
                          </span>
                          {item.customer && (
                            <span className="text-xs font-semibold text-primary">
                              {item.customer}
                            </span>
                          )}
                          <span className="text-[10px] text-muted font-mono">
                            Requested {formatDate(sub.requestedAt || item.createdAt)} by {sub.requestedBy || 'Stores'}
                          </span>
                        </div>

                        {/* Comparison Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
                          {/* Missing Original */}
                          <div className="p-2.5 bg-rose-500/10 border border-rose-500/25 rounded-none">
                            <span className="text-[10px] uppercase font-bold text-rose-600 block">
                              Missing / Depleted in Stores
                            </span>
                            <div className="font-bold text-xs text-primary mt-0.5">
                              {item.material}
                            </div>
                            <div className="text-[11px] text-secondary mt-1 flex items-center gap-3">
                              <span>Required: <strong className="font-mono">{sub.requiredQty || item.bomQty} {item.bomUnit || 'pcs'}</strong></span>
                              <span>In Stock: <strong className="font-mono text-rose-600">{sub.currentStock}</strong></span>
                              <span>Shortage: <strong className="font-mono text-rose-700 font-bold">{sub.shortageQty || sub.requiredQty}</strong></span>
                            </div>
                          </div>

                          {/* Proposed Substitute */}
                          <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/25 rounded-none">
                            <span className="text-[10px] uppercase font-bold text-emerald-600 block flex items-center gap-1">
                              <ArrowLeftRight size={11}/> Proposed Alternative / Substitute
                            </span>
                            <div className="font-bold text-xs text-primary mt-0.5">
                              {sub.substituteMaterial || <em className="text-muted font-normal">No substitute specified (Purchase required)</em>}
                            </div>
                            {sub.substituteMaterial && (
                              <div className="text-[11px] text-secondary mt-1 flex items-center gap-3">
                                <span>Allocated Qty: <strong className="font-mono text-emerald-700">{sub.substituteQty} {item.bomUnit || 'pcs'}</strong></span>
                                {sub.substituteUnitCost > 0 && (
                                  <span>Unit Cost: <strong className="font-mono">{formatCurrency(sub.substituteUnitCost)}</strong></span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Remarks */}
                        {sub.reason && (
                          <div className="text-xs text-secondary mt-1 p-2 bg-surface2/50 border border-theme-subtle">
                            <span className="font-bold text-muted mr-1.5 uppercase text-[10px]">Store Note:</span>
                            {sub.reason}
                          </div>
                        )}
                      </div>

                      {/* Action Buttons for Department Head */}
                      <div className="flex sm:flex-col lg:flex-row items-stretch sm:items-end lg:items-center gap-2 shrink-0">
                        {sub.substituteMaterial && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => handleApproveSubstitute(item)}
                            disabled={isProcessing}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-none text-xs flex items-center gap-1.5"
                          >
                            <Check size={13}/>
                            Approve Substitute
                          </Button>
                        )}

                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleCreateMRForShortage(item)}
                          disabled={isProcessing}
                          className="border-blue-500/40 text-blue-600 hover:bg-blue-500/10 font-bold rounded-none text-xs flex items-center gap-1.5"
                        >
                          <Package size={13}/>
                          Create Purchase MR
                        </Button>

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setRejectDialog({
                              id: `sub-${item.workOrderId}-${item.bomIndex}`,
                              title: `Reject Substitute for WO #${item.workOrderNo} (${item.material})`,
                              type: 'substitute',
                              workOrderId: item.workOrderId,
                              bomIndex: item.bomIndex
                            })
                            setRejectionReason('')
                          }}
                          disabled={isProcessing}
                          className="text-rose-600 hover:bg-rose-500/10 rounded-none text-xs"
                        >
                          <X size={13}/>
                          Reject
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </GlassCard>
        )}

        {/* --- TAB 3: APPROVAL HISTORY LOG --- */}
        {activeTab === 'history' && (
          <GlassCard className="w-full rounded-none">
            {/* Header with Search and Module/Decision Filters */}
            <div className="p-4 border-b border-theme-subtle flex flex-col md:flex-row md:items-center justify-between gap-3 bg-surface2/30">
              <div>
                <h2 className="text-xs font-semibold text-primary uppercase tracking-wider flex items-center gap-2">
                  <History className="w-4 h-4 text-emerald-500" />
                  Authorizations & Decision Audit Log
                </h2>
                <p className="text-xs text-muted font-medium mt-0.5">
                  Chronological trail of commercial quotation authorizations, credit limit grants, and rejected requests.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Search in History */}
                <div className="relative w-48">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" size={12} />
                  <input
                    type="text"
                    placeholder="Search history..."
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-theme-base border border-theme-subtle rounded-none focus:outline-none focus:border-rex-500"
                  />
                </div>

                {/* Module Filter */}
                <select
                  value={historyModuleFilter}
                  onChange={(e) => setHistoryModuleFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-theme-base border border-theme-subtle text-primary rounded-none focus:outline-none focus:border-rex-500 cursor-pointer"
                >
                  <option value="all">All Modules</option>
                  <option value="Quotation">Quotations</option>
                  <option value="Credit Limit">Credit Limits</option>
                </select>

                {/* Decision Filter */}
                <select
                  value={historyActionFilter}
                  onChange={(e) => setHistoryActionFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-theme-base border border-theme-subtle text-primary rounded-none focus:outline-none focus:border-rex-500 cursor-pointer"
                >
                  <option value="all">All Decisions</option>
                  <option value="Approved">Approved</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>
            </div>

            {/* History Table - Full Width */}
            <div className="overflow-x-auto min-h-[300px] w-full">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface2/50 border-b border-theme-subtle text-xs font-semibold text-muted uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Date & Time</th>
                    <th className="px-3 py-3">Module</th>
                    <th className="px-4 py-3">Reference #</th>
                    <th className="px-4 py-3">Client / Entity</th>
                    <th className="px-4 py-3 text-right">Amount / Value</th>
                    <th className="px-3 py-3 text-center">Decision</th>
                    <th className="px-4 py-3">Authorized By</th>
                    <th className="px-4 py-3">Remarks / Notes</th>
                    <th className="px-3 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-theme-subtle/40">
                  {filteredHistory.map((log: any) => {
                    const isApproved = log.action === 'Approved'
                    return (
                      <tr key={log.id} className="hover:bg-theme-hover/20 transition-colors">
                        {/* Timestamp */}
                        <td className="px-4 py-3 whitespace-nowrap text-muted font-mono text-xs">
                          <div className="flex items-center gap-1.5">
                            <Clock size={11} className="text-muted shrink-0" />
                            <span>{formatDate(log.actionDate || log.createdAt)}</span>
                          </div>
                        </td>

                        {/* Module */}
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-none border bg-surface2 text-secondary border-theme-subtle">
                            {log.module}
                          </span>
                        </td>

                        {/* Reference Record No */}
                        <td className="px-4 py-3 whitespace-nowrap font-mono font-medium text-primary">
                          {log.recordNo || log.recordId}
                        </td>

                        {/* Entity / Customer */}
                        <td className="px-4 py-3 text-secondary max-w-[220px] truncate" title={log.entityName}>
                          {log.entityName || '-'}
                        </td>

                        {/* Consideration Amount */}
                        <td className="px-4 py-3 text-right font-mono font-medium text-primary whitespace-nowrap">
                          {Number(log.amount) > 0 ? formatCurrency(log.amount) : '-'}
                        </td>

                        {/* Decision */}
                        <td className="px-3 py-3 text-center whitespace-nowrap">
                          {isApproved ? (
                            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-none border bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 inline-flex items-center gap-1.5">
                              <CheckCircle2 size={11} /> Approved
                            </span>
                          ) : (
                            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-none border bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 inline-flex items-center gap-1.5">
                              <XCircle size={11} /> Rejected
                            </span>
                          )}
                        </td>

                        {/* Authorized By */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 text-secondary text-xs">
                            <User size={11} className="text-muted shrink-0" />
                            <span>{log.actionBy || 'Authorized Manager'}</span>
                          </div>
                        </td>

                        {/* Notes / Remarks */}
                        <td className="px-4 py-3 max-w-[280px] truncate text-muted text-xs" title={log.notes}>
                          {log.notes || '-'}
                        </td>

                        {/* Action: View Document / Details */}
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          {log.module === 'Quotation' ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleOpenQuotationPreviewFromLog(log)}
                              className="h-7 text-xs px-2.5 rounded-none border border-theme-subtle text-primary hover:bg-surface2 font-medium"
                              title="Preview Quotation"
                            >
                              <Eye size={11} className="mr-1" /> View
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelectedLogDetail(log)}
                              className="h-7 text-xs px-2.5 rounded-none border border-theme-subtle text-secondary hover:text-primary hover:bg-surface2 font-medium"
                              title="View Log Details"
                            >
                              Details
                            </Button>
                          )}
                        </td>
                      </tr>
                    )
                  })}

                  {filteredHistory.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-12 text-center text-muted">
                        <History size={36} className="mx-auto mb-2 opacity-20" />
                        <p className="text-sm font-medium">No approval logs match your filters.</p>
                        <p className="text-xs text-muted mt-0.5">Authorizations and rejections will be recorded here automatically.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </GlassCard>
        )}
      </div>

      {/* --- REJECTION REASON MODAL --- */}
      {rejectDialog && (
        <Modal
          isOpen={true}
          onClose={() => setRejectDialog(null)}
          title={rejectDialog.title}
          size="sm"
        >
          <div className="space-y-4">
            <p className="text-xs text-secondary">
              Please enter the reason for rejecting this {rejectDialog.type === 'credit' ? 'credit limit request' : 'quotation'}. This justification will be logged permanently in the audit trail.
            </p>

            <div>
              <label className="block text-xs font-medium text-primary mb-1">Reason for Rejection *</label>
              <textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="E.g., Margin below threshold, advance deposit required, credit policy limitation..."
                rows={4}
                className="w-full text-xs p-3 bg-theme-base border border-theme-subtle rounded-none focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-theme-subtle">
              <Button variant="ghost" size="sm" onClick={() => setRejectDialog(null)} className="rounded-none font-medium">
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmRejectQuotation}
                disabled={!rejectionReason.trim() || processing === rejectDialog.id}
                className="bg-red-600 hover:bg-red-500 text-white font-medium rounded-none"
              >
                Confirm Rejection
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* --- QUOTATION PREVIEW MODAL --- */}
      {previewQuote && (
        <Modal
          isOpen={true}
          onClose={() => setPreviewQuote(null)}
          title={`Quotation Preview: ${previewQuote.quote.id}`}
          size="xl"
        >
          <div className="space-y-4">
            <div className="bg-white text-black p-4 rounded-none overflow-y-auto max-h-[70vh] border shadow-inner">
              <QuotationPrintView
                data={((): any => {
                  let parsed: any = {};
                  try {
                    parsed = typeof previewQuote.quote.data === 'string'
                      ? JSON.parse(previewQuote.quote.data || '{}')
                      : (previewQuote.quote.data || {});
                  } catch (e) {
                    parsed = {};
                  }
                  const merged = {
                    ...previewQuote.quote,
                    ...parsed,
                    quotationNo: parsed.quotationNo || previewQuote.quote?.quotationNo || (previewQuote.quote?.docNo && !previewQuote.quote.docNo.startsWith('FO/') ? previewQuote.quote.docNo : '') || previewQuote.quote?.id || '',
                    docNo: parsed.docNo || previewQuote.quote?.docNo || 'FO/PD/02',
                    status: previewQuote.quote.status || parsed.status || 'Draft',
                    custItems: (Array.isArray(parsed.custItems) && parsed.custItems.length > 0)
                      ? parsed.custItems
                      : ((Array.isArray(previewQuote.quote.custItems) && previewQuote.quote.custItems.length > 0)
                          ? previewQuote.quote.custItems
                          : (parsed.items || []))
                  };
                  if (!merged.vatNo && previewQuote.lead?.vat) merged.vatNo = previewQuote.lead.vat;
                  if (!merged.tinNo && (previewQuote.lead?.tin || previewQuote.lead?.brNumber)) merged.tinNo = previewQuote.lead.tin || previewQuote.lead.brNumber;
                  if (!merged.customerAddress && (previewQuote.lead?.address || previewQuote.quote.leadAddress)) merged.customerAddress = previewQuote.lead?.address || previewQuote.quote.leadAddress;
                  if (!merged.customerName && (previewQuote.lead?.company || previewQuote.lead?.name || previewQuote.quote.leadCompany || previewQuote.quote.leadName)) {
                    merged.customerName = previewQuote.lead?.company || previewQuote.lead?.name || previewQuote.quote.leadCompany || previewQuote.quote.leadName;
                  }
                  merged.currency = merged.currency || previewQuote.quote?.currency || previewQuote.lead?.currency || (previewQuote.lead?.isForeign ? 'USD' : 'LKR');
                  merged.exchangeRate = merged.exchangeRate || previewQuote.quote?.exchangeRate || 1;
                  return merged;
                })()}
                type={previewQuote.quote.type === 'job' ? 'job' : 'main'}
                lead={previewQuote.lead}
                settings={settings}
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-theme-subtle">
              <p className="text-xs text-muted">
                Review line items and terms before granting managerial approval.
              </p>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setPreviewQuote(null)} className="rounded-none font-medium">
                  Close
                </Button>
                {canApproveQuotations && previewQuote.quote.status === 'Pending Approval' && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={async () => {
                      const q = previewQuote.quote
                      setPreviewQuote(null)
                      await handleApproveQuotation(q)
                    }}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded-none"
                  >
                    <Check size={14} className="mr-1" /> Approve Quotation
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* --- AUDIT LOG DETAIL MODAL --- */}
      {selectedLogDetail && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedLogDetail(null)}
          title={`Audit Log Record: ${selectedLogDetail.recordNo || selectedLogDetail.recordId}`}
          size="md"
        >
          <div className="space-y-4">
            <div className="p-3 bg-surface2/60 border border-theme-subtle rounded-none space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-muted">Module / Request:</span>
                <span className="font-semibold text-primary">{selectedLogDetail.module}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted">Reference #:</span>
                <span className="font-mono font-semibold text-primary">{selectedLogDetail.recordNo || selectedLogDetail.recordId}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted">Client / Entity:</span>
                <span className="text-primary">{selectedLogDetail.entityName || '-'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted">Decision:</span>
                <span className={`font-semibold px-2.5 py-0.5 rounded-none border text-xs ${
                  selectedLogDetail.action === 'Approved'
                    ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                    : 'bg-rose-500/10 text-rose-600 border-rose-500/30'
                }`}>
                  {selectedLogDetail.action}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted">Authorized By:</span>
                <span className="text-primary">{selectedLogDetail.actionBy}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted">Timestamp:</span>
                <span className="font-mono text-muted">{formatDate(selectedLogDetail.actionDate || selectedLogDetail.createdAt)}</span>
              </div>
              {Number(selectedLogDetail.amount) > 0 && (
                <div className="flex justify-between items-center pt-1 border-t border-theme-subtle/50">
                  <span className="text-muted">Consideration Amount:</span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(selectedLogDetail.amount)}
                  </span>
                </div>
              )}
            </div>

            {selectedLogDetail.notes && (
              <div className="p-3 bg-surface border border-theme-subtle rounded-none">
                <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-1">
                  Managerial Remarks / Justification
                </label>
                <p className="text-xs text-primary leading-relaxed whitespace-pre-wrap">
                  {selectedLogDetail.notes}
                </p>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-theme-subtle">
              <Button variant="ghost" size="sm" onClick={() => setSelectedLogDetail(null)} className="rounded-none font-medium">
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

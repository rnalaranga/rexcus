import React, { useState, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { 
  Factory, Plus, Search, Filter, Layers, Wrench, Clock, CheckCircle2, 
  AlertTriangle, RotateCcw, DollarSign, Package, ClipboardList, Play, 
  Scissors, ExternalLink, Trash2, Kanban, List, Calendar, Building, 
  RefreshCw, TrendingUp, ShieldCheck, ArrowRight, Eye, Sparkles, Printer, Camera
} from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { Button } from '@/components/ui/Button'
import { SearchBar } from '@/components/ui/SearchBar'
import { DataTable, Column } from '@/components/ui/DataTable'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { formatCurrency } from '@/lib/utils'
import { fetchWorkOrders, deleteWorkOrder, updateWorkOrder, fetchFinishedGoodsOrders, fetchInvoices, fetchMRs, fetchAllCustomerGRNs, fetchPOs, fetchGRNs, fetchServiceJobById, updateServiceJobDiagnosis, ServiceInspectionJob, ServiceJobItem, ServiceJobAttachment } from '@/lib/api'
import { TraceabilityDropdown, TraceNode } from '@/components/TraceabilityDropdown'
import { WorkOrderManualBomEditorModal } from '@/components/production/WorkOrderManualBomEditorModal'
import { WorkOrderCreateModal } from '@/components/production/WorkOrderCreateModal'
import { WorkOrderPrintModal } from '@/components/production/WorkOrderPrintModal'
import { ActualBomModal } from '@/components/production/ActualBomModal'
import { MaterialPlanRouteModal } from '@/components/production/MaterialPlanRouteModal'
import { SalesOrderPrintModal } from '@/components/crm/SalesOrderPrintModal'
import { GatePassPrintModal } from '@/components/GatePassPrintModal'
import { ServiceFindingsPrintView } from '@/components/production/ServiceFindingsPrintView'
import { ServiceAttachmentUploader } from '@/components/production/ServiceAttachmentUploader'
import { ShoppingBag, Truck, ChevronDown, UserCheck, GitBranch } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useSettings } from '@/contexts/SettingsContext'
import { SamplePhotoViewerModal } from '@/components/crm/SamplePhotoViewerModal'
import { findMatchingSamplePhotos } from '@/lib/samplePhotos'
import { PageHelpButton } from '@/components/help/PageHelpButton'
import { WorkflowPipelineBanner } from '@/components/common/WorkflowPipelineBanner'

const API_URL = import.meta.env.VITE_API_URL || '/api'

type StatusFilter = 'all' | 'planned' | 'in_progress' | 'qc_rework' | 'completed'

export const WorkOrders: React.FC = () => {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isAdmin = Boolean(
    user?.role === 'admin' ||
    user?.roleName?.toLowerCase() === 'admin' ||
    user?.roleName?.toLowerCase().includes('administrator') ||
    user?.permissions?.includes('*') ||
    user?.permissions?.includes('admin')
  )
  const [searchParams] = useSearchParams()
  const { settings } = useSettings()

  // Data State
  const [workOrders, setWorkOrders] = useState<any[]>([])
  const [openActionWoId, setOpenActionWoId] = useState<string | null>(null)
  const [actionMenuPos, setActionMenuPos] = useState<{ top: number; right: number; openUp: boolean }>({ top: 0, right: 0, openUp: false })
  const [assignModalWo, setAssignModalWo] = useState<any | null>(null)
  const [actualBomWo, setActualBomWo] = useState<any | null>(null)
  const [materialPlanRouteWo, setMaterialPlanRouteWo] = useState<any | null>(null)
  const [assigningRoute, setAssigningRoute] = useState(false)

  const getWoRoute = (woOrNotes?: any): 'Planning' | 'Direct Workshop' | null => {
    if (woOrNotes && typeof woOrNotes === 'object') {
      if (woOrNotes.routingType === 'planning') return 'Planning'
      if (woOrNotes.routingType === 'direct_workshop') return 'Direct Workshop'
    }
    const notes = typeof woOrNotes === 'string' ? woOrNotes : woOrNotes?.notes
    if (!notes) return null
    if (notes.includes('[Route: Design Department]')) return 'Planning'
    if (notes.includes('[Route: Direct Production]')) return 'Direct Workshop'
    return null
  }

  const handleAssignRoute = async (wo: any, route: 'Planning' | 'Direct Workshop') => {
    setAssigningRoute(true)
    try {
      const routingType = route === 'Planning' ? 'planning' : 'direct_workshop'
      const cleanedNotes = String(wo.notes || '')
        .replace(/\[Route:\s*(Design Department|Direct Production)\]\s*/g, '')
        .trim()
      await updateWorkOrder(wo.id, { routingType, notes: cleanedNotes })
      setWorkOrders(prev => prev.map(w => (w.id === wo.id ? { ...w, routingType, notes: cleanedNotes } : w)))
      setAssignModalWo(null)
    } catch (e) {
      console.error('Failed to assign work order route:', e)
    } finally {
      setAssigningRoute(false)
    }
  }
  const [employees, setEmployees] = useState<any[]>([])
  const [machineries, setMachineries] = useState<any[]>([])
  const [inventory, setInventory] = useState<any[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [quotations, setQuotations] = useState<any[]>([])
  const [orders, setOrders] = useState<any[]>([])
  const [invoices, setInvoices] = useState<any[]>([])
  const [mrs, setMrs] = useState<any[]>([])
  const [pos, setPos] = useState<any[]>([])
  const [grns, setGrns] = useState<any[]>([])
  const [allCustomerGrns, setAllCustomerGrns] = useState<any[]>([])
  const [activeViewingPhotos, setActiveViewingPhotos] = useState<{ photos: any[], title?: string } | null>(null)
  const [loading, setLoading] = useState(true)

  // Filter & Search State
  const [search, setSearch] = useState(() => searchParams.get('search') || searchParams.get('id') || '')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [priorityFilter, setPriorityFilter] = useState<string>('all')
  const [showDispatched, setShowDispatched] = useState<boolean>(false)
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list')

  useEffect(() => {
    const s = searchParams.get('search') || searchParams.get('id')
    if (s !== null && s !== undefined) {
      setSearch(s)
    }
  }, [searchParams])

  // Modals
  const [activeStudioWO, setActiveStudioWO] = useState<any>(null)
  const [adjustBomWo, setAdjustBomWo] = useState<any | null>(null)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [printWo, setPrintWo] = useState<any | null>(null)
  const [printSalesOrder, setPrintSalesOrder] = useState<any | null>(null)
  const [printGatePass, setPrintGatePass] = useState<any | null>(null)
  const [findingsJob, setFindingsJob] = useState<ServiceInspectionJob | null>(null)
  const [findingsItems, setFindingsItems] = useState<ServiceJobItem[]>([])
  const [findingsSummary, setFindingsSummary] = useState('')
  const [findingsAttachments, setFindingsAttachments] = useState<ServiceJobAttachment[]>([])
  const [savingFindings, setSavingFindings] = useState(false)
  const [printFindingsJob, setPrintFindingsJob] = useState<ServiceInspectionJob | null>(null)

  const openDismantleFindings = async (row: any) => {
    try {
      const ref = row.orderNo || row.id
      const job = await fetchServiceJobById(ref)
      const items = Array.isArray(job.items) && job.items.length > 0
        ? job.items.map(it => ({
            ...it,
            findings: it.findings || '',
            recommendedAction: it.recommendedAction || '',
            attachments: Array.isArray(it.attachments) ? it.attachments : [],
            findingsAttachments: Array.isArray(it.findingsAttachments) ? it.findingsAttachments : []
          }))
        : [{
            id: 'item-1',
            itemName: job.itemName || row.title || 'Equipment',
            modelNo: job.modelNo || '',
            serialNo: job.serialNo || '',
            qty: 1,
            customerProblem: job.customerProblem || '',
            findings: job.findings || '',
            recommendedAction: '',
            attachments: [],
            findingsAttachments: []
          }]
      setFindingsJob(job)
      setFindingsItems(items)
      setFindingsSummary(job.findings || '')
      setFindingsAttachments(Array.isArray(job.findingsAttachments) ? job.findingsAttachments : [])
    } catch (err: any) {
      alert(err.message || 'Could not load linked Service & Inspection request')
    }
  }

  const handleSaveWoFindings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!findingsJob) return
    try {
      setSavingFindings(true)
      await updateServiceJobDiagnosis(findingsJob.id, {
        items: findingsItems,
        findings: findingsSummary,
        findingsAttachments,
        requiredParts: findingsJob.requiredParts || [],
        requiredOperations: findingsJob.requiredOperations || [],
        estimatedRepairCost: Number(findingsJob.estimatedRepairCost || 0),
        inspectionFee: Number(findingsJob.inspectionFee || 0),
        assignedTechnician: user?.name || findingsJob.assignedTechnician || 'Workshop Engineer'
      })
      setFindingsJob(null)
      await loadAllData()
    } catch (err: any) {
      alert(err.message || 'Failed to save item-wise findings')
    } finally {
      setSavingFindings(false)
    }
  }

  const openPrintWoFindings = async (row: any) => {
    try {
      const job = await fetchServiceJobById(row.orderNo || row.id)
      setPrintFindingsJob(job)
    } catch (err: any) {
      alert(err.message || 'Could not load linked Service & Inspection findings report')
    }
  }

  const handlePrintSalesOrder = (row: any) => {
    const linkedOrder = orders.find((o: any) => 
      (row.salesOrderNo && (o.orderNo === row.salesOrderNo || o.id === row.salesOrderNo)) ||
      (row.orderNo && (o.orderNo === row.orderNo || o.id === row.orderNo))
    ) || orders.find((o: any) =>
      (row.sourceQuoteId && o.quoteId && String(o.quoteId) === String(row.sourceQuoteId)) ||
      (row.quotationNo && o.quotationNo && String(o.quotationNo) === String(row.quotationNo))
    );
    if (linkedOrder) {
      setPrintSalesOrder(linkedOrder);
    } else {
      const previewSO = {
        id: `SO-${row.salesOrderNo || row.orderNo || row.id}`,
        orderNo: row.salesOrderNo || row.orderNo || row.id,
        quotationNo: row.quotationNo || row.sourceQuoteNo || null,
        quoteId: row.sourceQuoteId || row.quotationId || null,
        customerId: row.customerId,
        customerName: row.customerCompany || row.customerName || row.customer || 'Valued Customer',
        customerCompany: row.customerCompany || row.customerName || row.customer || 'Valued Customer',
        orderDate: row.createdAt || new Date().toISOString(),
        targetDeliveryDate: row.deadline || null,
        paymentTerms: 'Standard Terms',
        subtotal: Number(row.costSummary?.actualTotalCost || 0),
        totalPrice: Number(row.costSummary?.actualTotalCost || 0),
        status: row.status || 'In Production',
        items: (row.items && row.items.length > 0) ? row.items : [{
          description: row.productName || row.partName || row.title || 'Precision Machined Component',
          qty: row.jobQty || 1,
          unitPrice: 0,
          amount: 0,
          uom: row.uom || 'Nos'
        }]
      };
      setPrintSalesOrder(previewSO);
    }
  };

  const handlePrintGatePass = async (row: any) => {
    const linkedOrder = orders.find((o: any) => 
      (row.salesOrderNo && (o.orderNo === row.salesOrderNo || o.id === row.salesOrderNo)) ||
      (row.orderNo && (o.orderNo === row.orderNo || o.id === row.orderNo))
    ) || orders.find((o: any) =>
      (row.sourceQuoteId && o.quoteId && String(o.quoteId) === String(row.sourceQuoteId)) ||
      (row.quotationNo && o.quotationNo && String(o.quotationNo) === String(row.quotationNo))
    );
    if (linkedOrder?.gatePassId || linkedOrder?.gatePassNo) {
      const gpId = linkedOrder.gatePassId || linkedOrder.gatePassNo;
      try {
        const res = await fetch(`${API_URL}/gate-passes/${gpId}`);
        if (res.ok) {
          const gp = await res.json();
          setPrintGatePass(gp);
          return;
        }
      } catch (e) {}
    }
    const previewGP = {
      id: linkedOrder?.gatePassNo || `DN-${row.orderNo || row.id}`,
      type: 'goods_delivery',
      orderNo: row.orderNo || row.id,
      orderId: linkedOrder?.id || null,
      quoNo: row.quotationNo || null,
      customerName: row.customerCompany || row.customerName || row.customer || 'Customer',
      customerCompany: row.customerCompany || row.customerName || row.customer || 'Customer',
      address: linkedOrder?.deliveryAddress || '',
      phone: linkedOrder?.customerPhone || '',
      email: linkedOrder?.customerEmail || '',
      carrier: linkedOrder?.carrier || 'REX Transport',
      vehicleNo: linkedOrder?.vehicleNo || '',
      driverName: linkedOrder?.driverName || '',
      reason: `Finished Goods Delivery for Work Order ${row.orderNo || row.id}`,
      items: [{
        description: row.productName || row.partName || row.title || 'Manufactured Item',
        qty: row.jobQty || 1,
        unit: row.uom || 'Nos',
        remarks: `WO #${row.orderNo || row.id}`
      }],
      issuedBy: user?.name || 'Production Store',
      status: 'Ready for Dispatch',
      createdAt: new Date().toISOString()
    };
    setPrintGatePass(previewGP);
  };
  const [deleteWoId, setDeleteWoId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Fetch all primary datasets
  const loadAllData = async () => {
    setLoading(true)
    try {
      const [wos, emps, machs, invs, custs, quotes, ords, invcs, matReqs, cGrns, pOrders, pGrns] = await Promise.all([
        fetchWorkOrders().catch(() => []),
        fetch(`${API_URL}/hr/employees`).then(r => r.json()).catch(() => []),
        fetch(`${API_URL}/production/machineries`).then(r => r.json()).catch(() => []),
        fetch(`${API_URL}/inventory`).then(r => r.json()).catch(() => []),
        fetch(`${API_URL}/customers`).then(r => r.json()).catch(() => []),
        fetch(`${API_URL}/quotations`).then(r => r.json()).catch(() => []),
        fetchFinishedGoodsOrders().catch(() => []),
        fetchInvoices().catch(() => []),
        fetchMRs().catch(() => []),
        fetchAllCustomerGRNs().catch(() => []),
        fetchPOs().catch(() => []),
        fetchGRNs().catch(() => [])
      ])
      setAllCustomerGrns(Array.isArray(cGrns) ? cGrns : [])

      setWorkOrders(Array.isArray(wos) ? wos : [])
      setEmployees(Array.isArray(emps) ? emps : [])
      setMachineries(Array.isArray(machs) ? machs : [])
      setInventory(Array.isArray(invs) ? invs : [])
      setCustomers(Array.isArray(custs) ? custs : [])
      setQuotations(Array.isArray(quotes) ? quotes : [])
      setOrders(Array.isArray(ords) ? ords : [])
      setInvoices(Array.isArray(invcs) ? invcs : [])
      setMrs(Array.isArray(matReqs) ? matReqs : [])
      setPos(Array.isArray(pOrders) ? pOrders : [])
      setGrns(Array.isArray(pGrns) ? pGrns : [])

      // Update active studio WO if one is currently open
      if (activeStudioWO) {
        const refreshed = (wos as any[]).find((w: any) => w.id === activeStudioWO.id)
        if (refreshed) setActiveStudioWO(refreshed)
      }
    } catch (err) {
      console.error('Failed to load production data:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAllData()
  }, [])

  // Delete Work Order Handler
  const handleDeleteConfirm = async () => {
    if (!deleteWoId) return
    try {
      setDeleting(true)
      await deleteWorkOrder(deleteWoId)
      setDeleteWoId(null)
      loadAllData()
    } catch (err) {
      console.error('Failed to delete work order:', err)
    } finally {
      setDeleting(false)
    }
  }

  // Helper to check if a Work Order is fully dispatched
  const isWoDispatched = (wo: any): boolean => {
    if (!wo) return false
    if (wo.isFullyDispatched) return true
    const st = String(wo.status || '').trim().toLowerCase()
    if (['dispatched', 'fully dispatched', 'closed'].includes(st)) return true
    const jQty = Math.max(1, Number(wo.jobQty || 1))
    const dQty = Number(wo.dispatchedQty || 0)
    return dQty >= jQty
  }

  const isWoPendingFinanceApproval = (wo: any): boolean => {
    const directSt = String(wo?.salesOrderStatus || '').trim().toLowerCase()
    if (directSt === 'pending approval' || directSt === 'pending advance approval') return true
    const linkedOrd = orders.find((o: any) =>
      (wo?.salesOrderNo && String(o.orderNo || '').toLowerCase() === String(wo.salesOrderNo).toLowerCase()) ||
      (wo?.orderNo && `WO-${o.orderNo}`.toLowerCase() === String(wo.orderNo).toLowerCase())
    )
    const linkedSt = String(linkedOrd?.status || '').trim().toLowerCase()
    return linkedSt === 'pending approval' || linkedSt === 'pending advance approval'
  }

  // Filtered Work Orders (hide dispatched work orders by default)
  const filteredWorkOrders = useMemo(() => {
    return workOrders.filter(wo => {
      if (!showDispatched && isWoDispatched(wo)) return false

      // 1. Search filter
      const q = search.trim().toLowerCase()
      const matchSearch = !q || 
        (wo.title || '').toLowerCase().includes(q) ||
        (wo.id || '').toLowerCase().includes(q) ||
        (wo.orderNo || '').toLowerCase().includes(q) ||
        (wo.quoteId || '').toLowerCase().includes(q) ||
        (wo.quotationNo || '').toLowerCase().includes(q) ||
        (wo.customerName || '').toLowerCase().includes(q) ||
        (wo.customer || '').toLowerCase().includes(q) ||
        (wo.notes || '').toLowerCase().includes(q)

      // 2. Status filter
      let matchStatus = true
      if (statusFilter === 'planned') {
        matchStatus = wo.status === 'Draft' || wo.status === 'Pending' || wo.status === 'Released' || wo.status === 'Planned'
      } else if (statusFilter === 'in_progress') {
        matchStatus = wo.status === 'In Progress'
      } else if (statusFilter === 'qc_rework') {
        matchStatus = wo.status === 'QC Pending' || wo.status === 'Rework' || wo.status === 'Rework Required'
      } else if (statusFilter === 'completed') {
        matchStatus = wo.status === 'Completed' || wo.status === 'Closed'
      }

      // 3. Priority filter
      const matchPriority = priorityFilter === 'all' || (wo.priority || '').toLowerCase() === priorityFilter.toLowerCase()

      return matchSearch && matchStatus && matchPriority
    })
  }, [workOrders, search, statusFilter, priorityFilter, showDispatched])

  // Summary Metrics KPIs
  const metrics = useMemo(() => {
    const total = workOrders.length
    const active = workOrders.filter(w => w.status !== 'Completed' && w.status !== 'Closed').length
    const inMachining = workOrders.filter(w => w.status === 'In Progress').length
    const qcRework = workOrders.filter(w => 
      w.status === 'QC Pending' || w.status === 'Rework' || 
      (w.reworkLogs && w.reworkLogs.some((r: any) => r.status !== 'Resolved'))
    ).length
    const completed = workOrders.filter(w => w.status === 'Completed' || w.status === 'Closed').length

    const totalWipCost = workOrders
      .filter(w => w.status !== 'Completed' && w.status !== 'Closed')
      .reduce((sum, w) => sum + Number(w.costSummary?.actualTotalCost || 0), 0)

    return { total, active, inMachining, qcRework, completed, totalWipCost }
  }, [workOrders])

  // Build Traceability Nodes for a Work Order
  const getWorkOrderTraces = (row: any): TraceNode[] => {
    const traces: TraceNode[] = []

    // 1. Linked Quotation
    const quoteNo = row.quotationNo || (row.sourceQuoteId ? quotations.find((q: any) => String(q.id) === String(row.sourceQuoteId))?.quotationNo : null)
    if (quoteNo) {
      traces.push({
        type: 'quotation',
        title: 'Quotation',
        reference: quoteNo,
        subtitle: 'Source Commercial Quote',
        statusBadge: { label: 'Quote', variant: 'info' },
        navigateUrl: `/crm/quotations?search=${encodeURIComponent(quoteNo)}`
      })
    }

    // 2. Linked Customer / Sales Order
    const linkedOrder = orders.find((o: any) => 
      (row.salesOrderNo && (o.orderNo === row.salesOrderNo || o.id === row.salesOrderNo)) ||
      (!row.salesOrderNo && row.orderNo && (o.orderNo === row.orderNo || (row.title && row.title.includes(o.orderNo))))
    ) || (!row.salesOrderNo ? orders.find((o: any) => 
      (row.sourceQuoteId && o.quoteId && String(o.quoteId) === String(row.sourceQuoteId)) ||
      (row.quotationNo && o.quotationNo && String(o.quotationNo) === String(row.quotationNo))
    ) : undefined)
    if (linkedOrder) {
      traces.push({
        type: 'order',
        title: 'Sales Order',
        reference: linkedOrder.orderNo,
        subtitle: `Customer: ${linkedOrder.customerCompany || linkedOrder.customerName || ''}`,
        statusBadge: { label: linkedOrder.status || 'Active Order', variant: 'info' },
        navigateUrl: `/crm/sales-orders?search=${encodeURIComponent(linkedOrder.orderNo)}`
      })

      if (linkedOrder.gatePassNo) {
        traces.push({
          type: 'gate_pass',
          title: 'Gate Pass',
          reference: linkedOrder.gatePassNo,
          subtitle: linkedOrder.isDispatched ? 'Dispatched from Premises' : 'Gate Pass Issued',
          statusBadge: { label: linkedOrder.isDispatched ? 'Dispatched' : 'Gate Pass', variant: 'info' },
          navigateUrl: `/inventory/gate-passes?search=${encodeURIComponent(linkedOrder.gatePassNo)}`
        })
      }
    }

    // 3. Linked Invoices
    const linkedInv = invoices.find((inv: any) => 
      (row.quotationNo && (inv.quotationNo === row.quotationNo || inv.quotationId === row.sourceQuoteId)) ||
      (linkedOrder && (inv.orderNo === linkedOrder.orderNo || inv.orderId === linkedOrder.id))
    )
    if (linkedInv) {
      traces.push({
        type: 'invoice',
        title: 'Tax Invoice',
        reference: linkedInv.invoiceNo || linkedInv.id,
        subtitle: linkedInv.status === 'paid' ? 'Paid in Full' : 'Awaiting Payment',
        statusBadge: { 
          label: linkedInv.status === 'paid' ? 'Paid' : 'Invoice', 
          variant: linkedInv.status === 'paid' ? 'success' : 'warning' 
        },
        navigateUrl: `/finance/invoices?search=${encodeURIComponent(linkedInv.invoiceNo || linkedInv.id)}`
      })
    }

    // 4. Linked Material Requests
    const linkedMrs = mrs.filter((m: any) => 
      m.workOrderId === row.id || m.jobNo === row.orderNo || (row.orderNo && m.notes && m.notes.includes(row.orderNo))
    )
    if (linkedMrs.length > 0) {
      const mrNum = linkedMrs[0].mrNo || linkedMrs[0].id;
      traces.push({
        type: 'mr',
        title: 'Material Request',
        reference: linkedMrs[0].mrNo || `MR (${linkedMrs.length})`,
        subtitle: `Items: ${linkedMrs[0].items?.length || 1} material(s)`,
        statusBadge: { label: 'MR Linked', variant: 'info' },
        navigateUrl: `/purchasing?tab=mr&search=${encodeURIComponent(mrNum)}`
      })
    }

    // 5. Linked Purchase Orders (PO)
    const linkedPoIds = new Set<string>();
    linkedMrs.forEach((m: any) => {
      if (m.poId) linkedPoIds.add(m.poId);
      if (m.poIds) {
        try {
          const parsed = typeof m.poIds === 'string' ? JSON.parse(m.poIds) : m.poIds;
          if (Array.isArray(parsed)) parsed.forEach((p: string) => linkedPoIds.add(p));
        } catch {
          if (typeof m.poIds === 'string') linkedPoIds.add(m.poIds);
        }
      }
    });

    // Also match POs directly by mrId or notes or items
    pos.forEach((p: any) => {
      const pMrIds = Array.isArray(p.mrIds) ? p.mrIds : (typeof p.mrIds === 'string' ? JSON.parse(p.mrIds || '[]') : [p.mrId].filter(Boolean));
      if (linkedMrs.some((m: any) => m.id === p.mrId || pMrIds.includes(m.id))) {
        linkedPoIds.add(p.id);
      } else if (row.orderNo && p.notes && p.notes.includes(row.orderNo)) {
        linkedPoIds.add(p.id);
      }
    });

    Array.from(linkedPoIds).forEach(poId => {
      const poObj = pos.find((p: any) => p.id === poId);
      traces.push({
        type: 'po',
        title: 'Purchase Order',
        reference: poId,
        subtitle: poObj ? `Supplier PO • ${poObj.supplierName || formatCurrency(Number(poObj.totalAmount || 0), true)}` : 'Supplier PO',
        statusBadge: { label: poObj?.status || 'PO Issued', variant: 'success' },
        navigateUrl: `/purchasing/po-builder/${poId}`
      });
    });

    // 6. Linked Goods Received Notes (GRN)
    const matchedGrns = grns.filter((g: any) => 
      linkedPoIds.has(g.poId) || (g.poIds && Array.from(linkedPoIds).some(pid => g.poIds.includes(pid)))
    );
    matchedGrns.forEach((g: any) => {
      traces.push({
        type: 'grn',
        title: 'Goods Receipt',
        reference: g.id,
        subtitle: `Received: ${g.date || g.createdAt || ''}`,
        statusBadge: { label: g.status || 'Received', variant: 'info' },
        navigateUrl: `/purchasing/grn-builder/${g.id}`
      });
    });

    return traces
  }

  // Data Table Columns (Optimized for 100% viewport width without horizontal scroll)
  const columns: Column<any>[] = [
    {
      key: 'orderNo',
      header: 'Job & Customer',
      sortable: true,
      render: (_: any, row: any) => {
        const route = getWoRoute(row)
        return (
        <div className="py-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-mono font-bold text-xs text-primary">
              {row.orderNo || row.id}
            </span>
            {row.quotationNo && (
              <span className="text-[9.5px] font-mono font-semibold px-1 py-0.2 bg-rex-500/10 text-rex-600 dark:text-rex-400 border border-rex-500/20 rounded-none">
                {row.quotationNo}
              </span>
            )}
            <span
              className={`text-[9.5px] font-semibold px-1.5 py-0.2 border rounded-none ${
                route === 'Planning'
                  ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30'
                  : route === 'Direct Workshop'
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-slate-100 text-slate-500 border-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
              }`}
            >
              {route || 'Not Assigned'}
            </span>
            {row.materialPlanned && (
              <span className="text-[9px] font-semibold px-1 py-0.2 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                Mat ✓
              </span>
            )}
            {row.materialPlanned && (
              <span
                className={`text-[9.5px] font-semibold px-1.5 py-0.2 border ${
                  row.mrRaised
                    ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                    : row.storesConfirmed
                    ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30'
                    : 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/25'
                }`}
                title={
                  row.storesConfirmedBy
                    ? `Confirmed by ${row.storesConfirmedBy}${row.storesConfirmedAt ? ` on ${new Date(row.storesConfirmedAt).toLocaleDateString()}` : ''}`
                    : undefined
                }
              >
                {row.mrRaised ? 'Stores: MR Raised ✓' : row.storesConfirmed ? 'Stores Confirmed ✓' : 'Pending Stores'}
              </span>
            )}
            {row.workflowPlanned && (
              <span className="text-[9px] font-semibold px-1 py-0.2 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                Flow ✓
              </span>
            )}
            {isWoPendingFinanceApproval(row) && (
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35 uppercase">
                NOT APPROVED (FINANCE)
              </span>
            )}
          </div>
          <p className="text-xs font-semibold text-secondary truncate max-w-[200px]" title={row.title}>
            {row.title || 'Precision Machining Job'}
          </p>
          <div className="flex items-center gap-1 text-[11px] text-muted truncate max-w-[200px]" title={row.customerCompany || row.customerName}>
            <Building size={11} className="text-muted shrink-0" />
            <span className="truncate">{row.customerCompany || row.customerName || 'Standard / Internal Job'}</span>
          </div>
        </div>
        )
      }
    },
    {
      key: 'currentStep',
      header: 'Step & Machine',
      render: (_: any, row: any) => {
        const ops = row.operations || []
        const currentOp = ops.find((o: any) => o.status === 'In Progress') || ops.find((o: any) => o.status === 'Pending')

        if (!currentOp) {
          return (
            <span className="text-xs text-muted font-mono italic">
              {ops.length > 0 && ops.every((o: any) => o.status === 'Completed') ? 'All Steps Finished' : 'Not Started'}
            </span>
          )
        }

        const isInProgress = currentOp.status === 'In Progress'

        return (
          <div className="py-1">
            <div className="flex items-center gap-1.5">
              <span className={`w-1.5 h-1.5 rounded-none ${isInProgress ? 'bg-blue-500 animate-pulse' : 'bg-surface3'}`} />
              <span className="text-xs font-bold text-primary truncate max-w-[140px]" title={currentOp.operationName}>
                {currentOp.operationName}
              </span>
            </div>
            {currentOp.machineName ? (
              <span className="text-[10px] font-mono text-secondary flex items-center gap-1 mt-0.5">
                <Wrench size={10} className="text-muted shrink-0" /> {currentOp.machineName}
              </span>
            ) : (
              <span className="text-[10px] text-muted font-mono block mt-0.5">
                Machine unassigned
              </span>
            )}
          </div>
        )
      }
    },
    {
      key: 'jobQty',
      header: 'Batch Qty',
      sortable: true,
      render: (_: any, row: any) => (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1 font-mono font-bold text-xs text-primary">
            <Package size={12} className="text-secondary shrink-0" />
            <span>{row.jobQty || 1} pcs</span>
          </div>
          <div className="text-[10px] font-mono text-muted flex items-center gap-1.5">
            <span className="text-emerald-600 dark:text-emerald-400 font-bold">{row.completedQty || 0} done</span>
            {Number(row.scrapQty || 0) > 0 && (
              <span className="text-rose-500 font-bold">• {row.scrapQty} scrap</span>
            )}
          </div>
        </div>
      )
    },
    {
      key: 'progress',
      header: 'Routing',
      render: (_: any, row: any) => {
        const ops = row.operations || []
        const total = ops.length
        const completed = ops.filter((o: any) => o.status === 'Completed').length
        const pct = row.progress !== undefined ? row.progress : (total > 0 ? Math.round((completed / total) * 100) : 0)

        return (
          <div className="w-24 space-y-1">
            <div className="flex justify-between text-[11px] font-mono">
              <span className="text-muted">{completed}/{total}</span>
              <span className="font-bold text-primary">{pct}%</span>
            </div>
            <div className="h-1.5 w-full bg-surface2 rounded-none overflow-hidden border border-theme-subtle">
              <div 
                className="h-full bg-blue-600 rounded-none transition-all duration-300" 
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )
      }
    },
    {
      key: 'costing',
      header: 'Cost / Budget',
      render: (_: any, row: any) => {
        const cost = row.costSummary || {}
        const actual = Number(cost.actualTotalCost || 0)
        const budget = Number(cost.estimatedCost || 0)

        return (
          <div className="space-y-0.5">
            <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 block">
              {formatCurrency(actual)}
            </span>
            {budget > 0 && (
              <span className="text-[10px] font-mono text-muted block">
                Tgt: {formatCurrency(budget)}
              </span>
            )}
          </div>
        )
      }
    },
    {
      key: 'status',
      header: 'Status & Priority',
      sortable: true,
      render: (v: any, row: any) => {
        const isUrgent = row.priority === 'Urgent'
        const isHigh = row.priority === 'High'
        const deadlineDate = row.deadline ? new Date(row.deadline) : null
        const isOverdue = deadlineDate && deadlineDate < new Date() && row.status !== 'Completed'

        const renderStatus = () => {
          switch (v) {
            case 'Completed':
            case 'Closed':
              return <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-none uppercase tracking-wider bg-green-500/10 text-green-600 border border-green-500/20"><CheckCircle2 size={11}/> Done</span>
            case 'In Progress':
              return <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-none uppercase tracking-wider bg-blue-500/10 text-blue-600 border border-blue-500/20 animate-pulse"><Play size={10} className="fill-blue-500"/> Running</span>
            case 'QC Pending':
              return <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-none uppercase tracking-wider bg-amber-500/10 text-amber-600 border border-amber-500/20"><ShieldCheck size={11}/> QC Hold</span>
            case 'Rework':
            case 'Rework Required':
              return <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-none uppercase tracking-wider bg-rose-500/10 text-rose-600 border border-rose-500/20 animate-pulse"><RotateCcw size={11}/> Rework</span>
            case 'Released':
              return <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-none uppercase tracking-wider bg-purple-500/10 text-purple-600 border border-purple-500/20"><ArrowRight size={11}/> Released</span>
            default:
              return <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-none uppercase tracking-wider bg-surface2 text-muted border border-theme-subtle"><Clock size={11}/> {v || 'Draft'}</span>
          }
        }

        return (
          <div className="space-y-1">
            {renderStatus()}
            <div className="flex items-center gap-1.5 text-[10px] font-mono text-muted">
              <Badge 
                value={row.priority || 'Normal'} 
                variant={isUrgent ? 'error' : isHigh ? 'warning' : 'default'} 
                className="py-0 px-1 text-[9px] rounded-none"
              />
              {deadlineDate && (
                <span className={isOverdue ? 'text-rose-500 font-bold' : ''}>
                  {deadlineDate.toLocaleDateString()} {isOverdue ? '⚠️' : ''}
                </span>
              )}
            </div>
          </div>
        )
      }
    },
    {
      key: 'traceability',
      header: 'Traceability',
      align: 'center',
      render: (_: any, row: any) => (
        <div onClick={e => e.stopPropagation()} className="flex justify-center">
          <TraceabilityDropdown
            title={`WO #${row.orderNo || row.id}`}
            traces={getWorkOrderTraces(row)}
          />
        </div>
      )
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (_: any, row: any) => {
        const isOpen = openActionWoId === row.id
        const { photos: sPhotos, grns: matchedGrns } = findMatchingSamplePhotos({
          id: row.id,
          orderNo: row.orderNo,
          quoteId: row.sourceQuoteId || row.quotationId,
          quotationNo: row.quotationNo || row.sourceQuoteNo,
          leadId: row.leadId,
          customerName: row.customerCompany || row.customerName
        }, allCustomerGrns)

        // Extract Quotation images/attachments if linked
        const linkedQuote = quotations.find((q: any) =>
          (row.sourceQuoteId && String(q.id) === String(row.sourceQuoteId)) ||
          (row.quotationId && String(q.id) === String(row.quotationId)) ||
          (row.quotationNo && (q.quotationNo === row.quotationNo || q.docNo === row.quotationNo))
        )
        let qPhotos: any[] = []
        if (linkedQuote) {
          let qData: any = {}
          try { qData = typeof linkedQuote.data === 'string' ? JSON.parse(linkedQuote.data) : (linkedQuote.data || {}) } catch {}
          const rawAtts = linkedQuote.attachments || qData.attachments || qData.images || qData.photos || []
          const arr = Array.isArray(rawAtts) ? rawAtts : (typeof rawAtts === 'string' && rawAtts.startsWith('[') ? (() => { try { return JSON.parse(rawAtts) } catch { return [] } })() : [])
          qPhotos = arr
            .map((a: any, idx: number) => ({
              id: a.id || `qimg-${idx}`,
              name: a.name || a.fileName || `Quotation Image ${idx + 1}`,
              url: typeof a === 'string' ? a : (a.url || a.dataUrl || a.fileUrl || '')
            }))
            .filter((p: any) => Boolean(p.url))
        }

        return (
          <div className="flex items-center justify-end gap-1.5 relative" onClick={e => e.stopPropagation()}>
            {/* Clean Segmented Plan Controls */}
            {(() => {
              const isLockedByFinance = isWoPendingFinanceApproval(row)
              const isWorkflowLocked = isLockedByFinance || !row.materialPlanned
              return (
            <div className="inline-flex items-center rounded-md border border-theme-subtle bg-surface overflow-hidden shadow-2xs">
              <button
                type="button"
                disabled={isLockedByFinance}
                onClick={() => {
                  if (isLockedByFinance) return
                  setOpenActionWoId(null)
                  navigate(`/production/work-orders/${row.id}/material-plan`)
                }}
                className={`h-7 px-2.5 text-[11px] font-bold flex items-center gap-1 transition-colors border-r border-theme-subtle ${
                  isLockedByFinance
                    ? 'opacity-45 cursor-not-allowed text-muted'
                    : row.materialPlanned
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer'
                }`}
                title={isLockedByFinance ? 'Locked until Finance approves Sales Order' : 'Step 1: Material Planning (Add & plan materials, then send to Stores)'}
              >
                <Layers size={12} />
                <span>Material Plan</span>
                {row.materialPlanned && <CheckCircle2 size={11} className="text-emerald-500" />}
              </button>
              <button
                type="button"
                disabled={isWorkflowLocked}
                onClick={() => {
                  if (isWorkflowLocked) return
                  setOpenActionWoId(null)
                  navigate(`/production/work-orders/${row.id}/workflow-plan`)
                }}
                className={`h-7 px-2.5 text-[11px] font-bold flex items-center gap-1 transition-colors ${
                  isWorkflowLocked
                    ? 'opacity-45 cursor-not-allowed text-muted'
                    : row.workflowPlanned
                    ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 cursor-pointer'
                    : 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 cursor-pointer'
                }`}
                title={
                  isLockedByFinance
                    ? 'Locked until Finance approves Sales Order'
                    : !row.materialPlanned
                    ? 'Complete Material Plan first before planning Workflow'
                    : 'Step 2: Workflow Planning (MS Project Gantt Schedule)'
                }
              >
                <GitBranch size={12} />
                <span>Workflow</span>
                {row.workflowPlanned && <CheckCircle2 size={11} className="text-indigo-500" />}
              </button>
            </div>
              )
            })()}

            {/* Actions Dropdown (All Secondary, QC, Assign, Media & Print Actions) */}
            <div className="relative">
              <Button
                variant="outline"
                size="sm"
                onClick={(e) => {
                  if (isOpen) {
                    setOpenActionWoId(null)
                    return
                  }
                  const rect = e.currentTarget.getBoundingClientRect()
                  const spaceBelow = window.innerHeight - rect.bottom
                  const openUp = spaceBelow < 320 && rect.top > 320
                  setActionMenuPos({
                    top: openUp ? rect.top - 6 : rect.bottom + 6,
                    right: Math.max(12, window.innerWidth - rect.right),
                    openUp
                  })
                  setOpenActionWoId(row.id)
                }}
                className={`text-xs font-semibold border rounded-md h-7 px-2.5 transition-colors ${
                  isOpen
                    ? 'bg-surface2 border-primary text-primary'
                    : 'text-primary border-theme-subtle hover:bg-surface2'
                }`}
              >
                Actions <ChevronDown size={12} className={`ml-1 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </Button>

              {isOpen && createPortal(
                <>
                  <div
                    className="fixed inset-0 z-[9998]"
                    onClick={() => setOpenActionWoId(null)}
                  />
                  <div
                    style={{
                      position: 'fixed',
                      top: actionMenuPos.top,
                      right: actionMenuPos.right,
                      transform: actionMenuPos.openUp ? 'translateY(-100%)' : undefined,
                      maxHeight: '75vh',
                      overflowY: 'auto'
                    }}
                    className="w-56 bg-surface border border-theme-subtle rounded-lg shadow-2xl z-[9999] py-1.5 text-left"
                  >
                    <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                      Planning &amp; BOM
                    </div>
                    {(row.bomSubmitted || row.bomAdjusted || row.materialPlanned || row.workflowPlanned) && (
                      <button
                        type="button"
                        onClick={() => { setOpenActionWoId(null); setActualBomWo(row) }}
                        className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 text-emerald-600 dark:text-emerald-400 font-semibold"
                      >
                        <Eye size={13} /> View Actual BOM Summary
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => { setOpenActionWoId(null); setMaterialPlanRouteWo(row) }}
                      className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 text-primary font-medium"
                    >
                      <Layers size={13} className="text-emerald-500" /> Material Planning Screen
                    </button>
                    <button
                      type="button"
                      disabled={!row.materialPlanned}
                      onClick={() => {
                        if (!row.materialPlanned) return
                        setOpenActionWoId(null)
                        navigate(`/production/work-orders/${row.id}/workflow-plan`)
                      }}
                      className={`w-full px-3 py-1.5 text-xs flex items-center gap-2 font-medium ${
                        row.materialPlanned
                          ? 'hover:bg-surface2 text-primary'
                          : 'opacity-45 cursor-not-allowed text-muted'
                      }`}
                    >
                      <GitBranch size={13} className="text-indigo-500" /> Workflow Planning (Gantt)
                      {!row.materialPlanned && <span className="ml-auto text-[10px] text-amber-500">Mat. first</span>}
                    </button>

                    <div className="my-1 border-t border-theme-subtle/70" />
                    <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                      Floor &amp; Routing
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenActionWoId(null)
                        navigate(`/production/qc?wo=${encodeURIComponent(row.orderNo || row.id)}`)
                      }}
                      className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 text-emerald-600 dark:text-emerald-400 font-semibold"
                    >
                      <ShieldCheck size={13} /> Quality Control (QC)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenActionWoId(null)
                        setAssignModalWo(row)
                      }}
                      className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 text-blue-600 dark:text-blue-400 font-semibold"
                    >
                      <UserCheck size={13} /> Assign Route (Planning / Workshop)
                    </button>

                    {(sPhotos.length > 0 || qPhotos.length > 0) && (
                      <>
                        <div className="my-1 border-t border-theme-subtle/70" />
                        <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                          Drawings &amp; Photos
                        </div>
                      </>
                    )}
                    {sPhotos.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenActionWoId(null)
                          setActiveViewingPhotos({
                            photos: sPhotos,
                            title: `Sample Photos - Work Order #${row.orderNo || row.id} (${matchedGrns.map((g: any) => g.id).join(', ')})`
                          })
                        }}
                        className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 text-amber-600 dark:text-amber-400 font-semibold"
                      >
                        <Camera size={13} /> Sample Photos ({sPhotos.length})
                      </button>
                    )}
                    {qPhotos.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenActionWoId(null)
                          setActiveViewingPhotos({
                            photos: qPhotos,
                            title: `Quotation Images - ${linkedQuote?.docNo || linkedQuote?.quotationNo || row.quotationNo || row.orderNo}`
                          })
                        }}
                        className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 text-purple-600 dark:text-purple-400 font-semibold"
                      >
                        <Camera size={13} /> Quotation Images ({qPhotos.length})
                      </button>
                    )}

                    <div className="my-1 border-t border-theme-subtle/70" />
                    {(String(row.orderNo || row.id).startsWith('WO-SRN-') || row.title?.startsWith('Dismantle & Inspection:')) && (
                      <>
                        <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-purple-500">
                          Dismantle &amp; Inspection
                        </div>
                        <button
                          type="button"
                          onClick={() => { setOpenActionWoId(null); openDismantleFindings(row) }}
                          className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-purple-500/10 text-purple-600 dark:text-purple-400 font-semibold"
                        >
                          <Wrench size={13} /> Enter Item-Wise Findings
                        </button>
                        <button
                          type="button"
                          onClick={() => { setOpenActionWoId(null); openPrintWoFindings(row) }}
                          className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 text-secondary hover:text-primary"
                        >
                          <Printer size={13} /> Print Findings Report (A4)
                        </button>
                        <div className="my-1 border-t border-theme-subtle/70" />
                      </>
                    )}
                    <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                      Documents &amp; Print
                    </div>
                    <button
                      type="button"
                      onClick={() => { setOpenActionWoId(null); setPrintWo(row) }}
                      className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 text-secondary hover:text-primary"
                    >
                      <Printer size={13} /> Print Work Order
                    </button>
                    <button
                      type="button"
                      onClick={() => { setOpenActionWoId(null); handlePrintSalesOrder(row) }}
                      className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 text-blue-600 dark:text-blue-400"
                    >
                      <ShoppingBag size={13} /> Print Sales Order
                    </button>
                    <button
                      type="button"
                      onClick={() => { setOpenActionWoId(null); handlePrintGatePass(row) }}
                      className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 text-emerald-600 dark:text-emerald-400"
                    >
                      <Truck size={13} /> Print Gate Pass
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => { setOpenActionWoId(null); setDeleteWoId(row.id) }}
                        className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-rose-500/10 text-rose-500 border-t border-theme-subtle/60 mt-1 pt-1.5 font-semibold"
                      >
                        <Trash2 size={13} /> Delete Work Order
                      </button>
                    )}
                  </div>
                </>,
                document.body
              )}
            </div>
          </div>
        )
      }
    }
  ]

    // Kanban Columns
  const kanbanStages = [
    { id: 'planned', label: '1. Planned / Released', statuses: ['Draft', 'Pending', 'Released'], color: 'border-purple-500/40 text-purple-600' },
    { id: 'in_progress', label: '2. In Floor Machining', statuses: ['In Progress'], color: 'border-blue-500/40 text-blue-600' },
    { id: 'qc_rework', label: '3. QC & Rework Loop', statuses: ['QC Pending', 'Rework', 'Rework Required'], color: 'border-amber-500/40 text-amber-600' },
    { id: 'completed', label: '4. Completed & Handover', statuses: ['Completed', 'Closed'], color: 'border-emerald-500/40 text-emerald-600' }
  ]

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* ── TOP HEADER (STANDARD REX ERP SYSTEM THEME) ───────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-primary tracking-tight">Work Orders & Manufacturing</h1>
          <p className="text-sm text-secondary mt-1">
            Shop floor routing, material traceability, live timers, QC inspection, rework tracking, and job costing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <PageHelpButton moduleId="production-work-orders" />
          <Button 
            variant="outline" 
            size="sm"
            onClick={loadAllData} 
            disabled={loading}
            className="rounded-none border-theme text-xs"
          >
            <RefreshCw size={13} className={`mr-1.5 ${loading ? 'animate-spin' : ''}`}/> Refresh
          </Button>

          <Button 
            variant="primary" 
            size="sm"
            onClick={() => setShowCreateModal(true)}
            className="rounded-none text-xs font-bold"
          >
            <Plus size={14} className="mr-1.5"/> Create Work Order
          </Button>
        </div>
      </div>

      {/* ── WORKFLOW PIPELINE BANNER ────────────────────────────────────────── */}
      <WorkflowPipelineBanner activeStage={4} />

      {/* ── TOP 5 KPI METRICS (STANDARD THEME CARDS) ───────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <GlassCard className="p-3.5 border-theme-subtle rounded-none">
          <span className="text-xs text-muted uppercase tracking-wider block font-semibold mb-1">Active Jobs</span>
          <p className="text-xl font-mono font-bold text-primary">{metrics.active}</p>
          <span className="text-xs text-muted">{metrics.total} total recorded</span>
        </GlassCard>

        <GlassCard className="p-3.5 border-theme-subtle rounded-none">
          <span className="text-xs text-muted uppercase tracking-wider block font-semibold mb-1">In Production</span>
          <p className="text-xl font-mono font-bold text-blue-600 dark:text-blue-400">{metrics.inMachining}</p>
          <span className="text-xs text-muted">Floor machining now</span>
        </GlassCard>

        <GlassCard className="p-3.5 border-theme-subtle rounded-none">
          <span className="text-xs text-muted uppercase tracking-wider block font-semibold mb-1">QC & Rework</span>
          <p className="text-xl font-mono font-bold text-amber-600 dark:text-amber-400">{metrics.qcRework}</p>
          <span className="text-xs text-muted">Attention required</span>
        </GlassCard>

        <GlassCard className="p-3.5 border-theme-subtle rounded-none">
          <span className="text-xs text-muted uppercase tracking-wider block font-semibold mb-1">Completed</span>
          <p className="text-xl font-mono font-bold text-green-600 dark:text-green-400">{metrics.completed}</p>
          <span className="text-xs text-muted">Signed off & closed</span>
        </GlassCard>

        <GlassCard className="p-3.5 border-theme-subtle rounded-none">
          <span className="text-xs text-muted uppercase tracking-wider block font-semibold mb-1">Active WIP Value</span>
          <p className="text-base font-mono font-bold text-primary">{formatCurrency(metrics.totalWipCost)}</p>
          <span className="text-xs text-muted">Material + labor + machine</span>
        </GlassCard>
      </div>

      {/* ── SEARCH & FILTER CONTROLS ─────────────────────────────────────────────── */}
      <GlassCard className="p-3 space-y-3 rounded-none border-theme-subtle">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status Filter Pills with Sharp Edges */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {[
              { id: 'all', label: 'All Jobs', count: metrics.total },
              { id: 'planned', label: 'Planned / Released', count: workOrders.filter(w => w.status === 'Draft' || w.status === 'Pending' || w.status === 'Released').length },
              { id: 'in_progress', label: 'In Production', count: metrics.inMachining },
              { id: 'qc_rework', label: 'QC & Rework', count: metrics.qcRework },
              { id: 'completed', label: 'Completed', count: metrics.completed }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id as StatusFilter)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-none uppercase tracking-wider shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
                  statusFilter === tab.id
                    ? 'border-b-2 border-rex-600 text-rex-600 dark:text-rex-400 font-bold bg-rex-500/10 border-rex-500/30 shadow-xs'
                    : 'bg-surface border border-theme-subtle text-muted hover:text-secondary hover:border-theme'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`text-xs px-2 py-0.5 rounded-none font-mono font-medium ${
                  statusFilter === tab.id ? 'bg-rex-600 text-white font-bold' : 'text-muted'
                }`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* Search & View Switch */}
          <div className="flex items-center gap-2">
            <div className="w-64">
              <SearchBar 
                value={search} 
                onChange={setSearch} 
                placeholder="Search job #, title, customer..." 
                className="rounded-none"
              />
            </div>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="bg-surface border border-theme-subtle rounded-none px-2.5 py-1.5 text-primary text-xs font-medium focus:border-primary outline-none"
            >
              <option value="all">Priority: All</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="normal">Normal</option>
              <option value="low">Low</option>
            </select>

            <button
              type="button"
              onClick={() => setShowDispatched(v => !v)}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-none border transition-colors whitespace-nowrap ${
                showDispatched
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40'
                  : 'bg-surface border-theme-subtle text-muted hover:text-primary'
              }`}
              title="Dispatched work orders are hidden by default"
            >
              {showDispatched ? 'Showing Dispatched' : 'Show Dispatched'}
            </button>

            <div className="flex items-center bg-surface border border-theme-subtle p-0.5 rounded-none">
              <button
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-none transition-colors cursor-pointer ${
                  viewMode === 'list' ? 'bg-surface2 text-primary font-bold' : 'text-muted hover:text-primary'
                }`}
                title="Table List View"
              >
                <List size={14}/>
              </button>
              <button
                onClick={() => setViewMode('kanban')}
                className={`p-1.5 rounded-none transition-colors cursor-pointer ${
                  viewMode === 'kanban' ? 'bg-surface2 text-primary font-bold' : 'text-muted hover:text-primary'
                }`}
                title="Kanban Pipeline Board"
              >
                <Kanban size={14}/>
              </button>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* ── MAIN CONTENT (TABLE OR KANBAN) ───────────────────────────────────────── */}
      {viewMode === 'list' ? (
        <GlassCard className="p-0 border-theme-subtle overflow-hidden">
          {loading ? (
            <div className="p-16 text-center text-xs text-muted">
              <RefreshCw size={24} className="mx-auto mb-2 animate-spin text-secondary"/>
              Loading work orders and floor operations...
            </div>
          ) : (
            <DataTable
              data={filteredWorkOrders}
              columns={columns}
              keyExtractor={(row: any) => row.id}
              rowClassName={(row: any) => isWoPendingFinanceApproval(row) ? 'opacity-65 grayscale-[45%] bg-surface2/60 border-l-4 border-l-amber-500 row-approval-pending-watermark' : ''}
              emptyMessage="No work orders matching your filters. Click '+ Create Work Order' to begin a new job."
              pagination
              itemsPerPage={25}
              itemLabel="work orders"
            />
          )}
        </GlassCard>
      ) : (
        /* KANBAN PIPELINE VIEW */
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {kanbanStages.map(stage => {
            const stageWos = filteredWorkOrders.filter(w => stage.statuses.includes(w.status || 'Draft'))

            return (
              <div key={stage.id} className="space-y-3">
                <div className={`p-3 rounded-none bg-surface2/60 border ${stage.color} flex items-center justify-between`}>
                  <h3 className="text-xs font-bold uppercase tracking-wider">{stage.label}</h3>
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-none bg-surface border border-theme-subtle">
                    {stageWos.length}
                  </span>
                </div>

                <div className="space-y-3 min-h-[400px]">
                  {stageWos.length === 0 ? (
                    <div className="p-8 text-center bg-surface2/20 rounded-none border border-dashed border-theme-subtle text-xs text-muted">
                      No jobs in this stage
                    </div>
                  ) : (
                    stageWos.map(wo => {
                      const cost = wo.costSummary || {}
                      const ops = wo.operations || []
                      const completedOps = ops.filter((o: any) => o.status === 'Completed').length

                      return (
                        <GlassCard
                          key={wo.id}
                          className={`p-4 border-theme-subtle hover:border-theme hover:shadow-md transition-all space-y-3 rounded-none ${
                            isWoPendingFinanceApproval(wo) ? 'opacity-65 grayscale-[45%] bg-surface2/60 border-l-4 border-l-amber-500 row-approval-pending-watermark' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-xs font-bold text-primary">
                                {wo.orderNo || wo.id}
                              </span>
                              {isWoPendingFinanceApproval(wo) && (
                                <span className="text-[9px] font-mono font-bold px-1 py-0.2 bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35 uppercase">
                                  NOT APPROVED
                                </span>
                              )}
                            </div>
                            <Badge 
                              value={wo.priority || 'Normal'} 
                              variant={wo.priority === 'Urgent' ? 'error' : wo.priority === 'High' ? 'warning' : 'default'} 
                              className="rounded-none"
                            />
                          </div>

                          <div>
                            <h4 className="text-xs font-bold text-primary line-clamp-2">{wo.title}</h4>
                            <div className="flex items-center justify-between gap-2 mt-1.5">
                              {(wo.customerCompany || wo.customerName) ? (
                                <p className="text-xs text-muted truncate flex items-center gap-1.5">
                                  <Building size={10}/> {wo.customerCompany || wo.customerName}
                                </p>
                              ) : <span />}
                              <span className="font-mono text-xs font-semibold text-primary flex items-center gap-1.5 shrink-0 bg-surface2 px-2 py-0.5 rounded-none border border-theme-subtle">
                                <Package size={11} className="text-amber-500"/> {wo.jobQty || 1} pcs
                              </span>
                            </div>
                          </div>

                          {/* Progress */}
                          <div className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="text-muted">{completedOps}/{ops.length} Steps</span>
                              <span className="font-mono font-bold text-primary">{wo.progress || 0}%</span>
                            </div>
                            <div className="h-1.5 bg-surface2 rounded-none overflow-hidden">
                              <div 
                                className="h-full bg-blue-600 rounded-none transition-all duration-300" 
                                style={{ width: `${wo.progress || 0}%` }}
                              />
                            </div>
                          </div>

                          <div className="pt-2 border-t border-theme-subtle flex items-center justify-between text-xs font-medium">
                            <div onClick={(e) => e.stopPropagation()}>
                              <TraceabilityDropdown
                                title={`Work Order #${wo.orderNo || wo.id}`}
                                traces={getWorkOrderTraces(wo)}
                                compact
                              />
                            </div>
                            <span className="text-muted font-mono">
                              {formatCurrency(cost.actualTotalCost || 0)}
                            </span>
                            {(() => {
                              const { photos: sPhotos, grns: matchedGrns } = findMatchingSamplePhotos({
                                id: wo.id,
                                orderNo: wo.orderNo,
                                quoteId: wo.sourceQuoteId || wo.quotationId,
                                quotationNo: wo.quotationNo || wo.sourceQuoteNo,
                                leadId: wo.leadId,
                                customerName: wo.customerCompany || wo.customerName
                              }, allCustomerGrns);
                              if (sPhotos.length === 0) return null;
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveViewingPhotos({
                                      photos: sPhotos,
                                      title: `Sample Photos - Work Order #${wo.orderNo || wo.id} (${matchedGrns.map((g: any) => g.id).join(', ')})`
                                    });
                                  }}
                                  className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-0.5"
                                  title={`View ${sPhotos.length} Customer Sample Photo(s)`}
                                >
                                  <Camera size={10} className="text-amber-500" /> Samples ({sPhotos.length})
                                </button>
                              );
                            })()}
                            <span className="text-rex-600 dark:text-rex-400 hover:underline font-bold flex items-center gap-0.5">
                              Studio <ArrowRight size={11}/>
                            </span>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteWoId(wo.id);
                                }}
                                className="text-[10px] font-semibold text-rose-500 hover:text-rose-400 hover:underline flex items-center gap-0.5 ml-auto"
                                title="Delete Work Order"
                              >
                                <Trash2 size={10} /> Delete
                              </button>
                            )}
                          </div>
                        </GlassCard>
                      )
                    })
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ── ADJUST WORK ORDER BOM & ROUTES STUDIO MODAL ─────────────────────────── */}
      {adjustBomWo && (() => {
        const matchedQuote = quotations.find((q: any) =>
          (adjustBomWo.sourceQuoteId && String(q.id) === String(adjustBomWo.sourceQuoteId)) ||
          (adjustBomWo.quoteId && String(q.id) === String(adjustBomWo.quoteId)) ||
          (adjustBomWo.quotationId && String(q.id) === String(adjustBomWo.quotationId)) ||
          (adjustBomWo.quotationNo && (q.quotationNo === adjustBomWo.quotationNo || q.docNo === adjustBomWo.quotationNo))
        )
        let parsedDirectBoms: any[] = []
        try {
          parsedDirectBoms = typeof adjustBomWo.bom === 'string' ? JSON.parse(adjustBomWo.bom || '[]') : (adjustBomWo.bom || [])
        } catch {
          parsedDirectBoms = []
        }

        return (
          <WorkOrderManualBomEditorModal
            isOpen={!!adjustBomWo}
            onClose={() => setAdjustBomWo(null)}
            workOrder={adjustBomWo}
            initialBoms={parsedDirectBoms}
            linkedQuote={matchedQuote}
            machineries={machineries}
            onSuccess={() => {
              loadAllData()
            }}
          />
        )
      })()}

      {/* ── CREATE WORK ORDER MODAL ──────────────────────────────────────────────── */}
      <WorkOrderCreateModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        customers={customers}
        machineries={machineries}
        employees={employees}
        inventory={inventory}
        quotations={quotations}
        onSuccess={(woId) => {
          loadAllData()
        }}
      />

      {/* ── DELETE CONFIRMATION MODAL ────────────────────────────────────────────── */}
      <Modal isOpen={!!deleteWoId} onClose={() => setDeleteWoId(null)} title="Delete Work Order" size="sm">
        <div className="p-4 text-center space-y-4">
          <div className="w-12 h-12 rounded-none bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto border border-rose-500/20">
            <Trash2 size={24}/>
          </div>
          <div>
            <h4 className="text-sm font-bold text-primary">Delete Work Order #{deleteWoId}?</h4>
            <p className="text-xs text-muted mt-1">
              This will permanently delete this work order, operations routing, QC inspection records, and rework tickets.
            </p>
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-theme-subtle">
            <Button variant="ghost" onClick={() => setDeleteWoId(null)} className="rounded-none">Cancel</Button>
            <Button 
              variant="primary" 
              onClick={handleDeleteConfirm}
              disabled={deleting}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-none"
            >
              {deleting ? 'Deleting...' : 'Confirm Delete'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── WORK ORDER JOB TRAVELER PRINT MODAL ────────────────────────────────────── */}
      <SamplePhotoViewerModal
        isOpen={!!activeViewingPhotos}
        onClose={() => setActiveViewingPhotos(null)}
        photos={activeViewingPhotos?.photos || []}
        title={activeViewingPhotos?.title || 'Sample Photos'}
      />

      {printSalesOrder && (
        <SalesOrderPrintModal
          isOpen={!!printSalesOrder}
          onClose={() => setPrintSalesOrder(null)}
          order={printSalesOrder}
          settings={settings}
        />
      )}

      {printGatePass && (
        <GatePassPrintModal
          isOpen={!!printGatePass}
          onClose={() => setPrintGatePass(null)}
          gatePass={printGatePass}
          settings={settings}
        />
      )}

      {printWo && (
        <WorkOrderPrintModal
          isOpen={!!printWo}
          onClose={() => setPrintWo(null)}
          workOrder={printWo}
          settings={settings}
        />
      )}
      {assignModalWo && (
        <Modal
          isOpen={true}
          onClose={() => setAssignModalWo(null)}
          title={`Assign Work Order - ${assignModalWo.orderNo || assignModalWo.id}`}
        >
          <div className="space-y-4">
            <p className="text-xs text-muted">
              Select where to route <strong className="text-primary">{assignModalWo.orderNo || assignModalWo.id}</strong>:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={assigningRoute}
                onClick={() => handleAssignRoute(assignModalWo, 'Planning')}
                className="p-3.5 text-left border border-blue-500/40 bg-blue-500/5 hover:bg-blue-500/15 transition-colors"
              >
                <div className="text-xs font-bold text-blue-600 dark:text-blue-400">Planning (Planner Queue)</div>
                <div className="text-[11px] text-muted mt-1">Planner uploads drawings &amp; plans materials first</div>
              </button>
              <button
                type="button"
                disabled={assigningRoute}
                onClick={() => handleAssignRoute(assignModalWo, 'Direct Workshop')}
                className="p-3.5 text-left border border-emerald-500/40 bg-emerald-500/5 hover:bg-emerald-500/15 transition-colors"
              >
                <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">Direct Workshop</div>
                <div className="text-[11px] text-muted mt-1">Plan Material &amp; Workflow directly in BOM Planning</div>
              </button>
            </div>
          </div>
        </Modal>
      )}
      <ActualBomModal
        workOrder={actualBomWo}
        onClose={() => setActualBomWo(null)}
      />

      <MaterialPlanRouteModal
        isOpen={!!materialPlanRouteWo}
        onClose={() => setMaterialPlanRouteWo(null)}
        workOrder={materialPlanRouteWo}
        onSelectDesigner={async (wo) => {
          await updateWorkOrder(wo.id, { routingType: 'planning' });
          setWorkOrders(prev => prev.map(w => String(w.id) === String(wo.id) ? { ...w, routingType: 'planning' } : w));
        }}
        onSelectDirectBom={(wo) => {
          navigate(`/production/work-orders/${wo.id}/material-plan`);
        }}
      />

      {/* Dismantle & Inspection Item-Wise Findings Modal */}
      {findingsJob && (
        <Modal
          isOpen={!!findingsJob}
          onClose={() => setFindingsJob(null)}
          title={`Dismantle & Inspection Findings — ${findingsJob.dismantleWorkOrderNo || findingsJob.jobNo}`}
          size="3xl"
        >
          <form onSubmit={handleSaveWoFindings} className="space-y-4 max-h-[78vh] overflow-y-auto pr-1">
            <div className="p-3 bg-surface2/60 border border-theme-subtle text-xs flex flex-wrap justify-between gap-2">
              <div>
                <span className="text-muted">SRN:</span> <strong className="font-mono text-rex-600">{findingsJob.jobNo}</strong>
                <span className="mx-2 text-muted">|</span>
                <span className="text-muted">Customer:</span> <strong className="text-primary">{findingsJob.customerCompany || findingsJob.customerName}</strong>
              </div>
              <div className="text-muted">Items: <strong className="text-primary">{findingsItems.length}</strong></div>
            </div>

            <div className="space-y-3">
              {findingsItems.map((item, idx) => (
                <div key={item.id || idx} className="p-3 bg-surface2/40 border border-theme-subtle space-y-2">
                  <div className="flex flex-wrap justify-between gap-2 border-b border-theme-subtle pb-1 text-xs">
                    <span className="font-bold text-primary">{idx + 1}. {item.itemName}</span>
                    <span className="font-mono text-[11px] text-muted">
                      {item.modelNo ? `M: ${item.modelNo}` : ''} {item.serialNo ? `| S/N: ${item.serialNo}` : ''}
                    </span>
                  </div>
                  {item.customerProblem && (
                    <div className="text-[11px] text-muted bg-surface px-2 py-1 border border-theme-subtle">
                      <span className="font-semibold text-secondary">Problem:</span> {item.customerProblem}
                    </div>
                  )}
                  {Array.isArray(item.attachments) && item.attachments.length > 0 && (
                    <div className="bg-surface px-2 py-1.5 border border-theme-subtle">
                      <ServiceAttachmentUploader
                        attachments={item.attachments}
                        label="Intake Item Photos / Attachments"
                        readOnly
                        compact
                      />
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-bold text-secondary mb-1">Technical Findings *</label>
                      <textarea
                        rows={2}
                        required
                        placeholder={`Enter inspection findings for ${item.itemName}...`}
                        value={item.findings || ''}
                        onChange={(e) => {
                          const updated = [...findingsItems]
                          updated[idx] = { ...updated[idx], findings: e.target.value }
                          setFindingsItems(updated)
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded-none text-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-secondary mb-1">Recommended Action</label>
                      <textarea
                        rows={2}
                        placeholder="Repair / Replace / Return"
                        value={item.recommendedAction || ''}
                        onChange={(e) => {
                          const updated = [...findingsItems]
                          updated[idx] = { ...updated[idx], recommendedAction: e.target.value }
                          setFindingsItems(updated)
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded-none text-primary"
                      />
                    </div>
                  </div>
                  <div className="pt-1 border-t border-theme-subtle/60">
                    <ServiceAttachmentUploader
                      attachments={item.findingsAttachments || []}
                      onChange={(atts) => {
                        const updated = [...findingsItems]
                        updated[idx] = { ...updated[idx], findingsAttachments: atts }
                        setFindingsItems(updated)
                      }}
                      folder="service_findings"
                      label={`Item #${idx + 1} Findings Photos / Attachments`}
                      compact
                    />
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-secondary mb-1">Overall Technical Summary (Optional)</label>
              <textarea
                rows={2}
                placeholder="Overall workshop notes..."
                value={findingsSummary}
                onChange={(e) => setFindingsSummary(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded-none text-primary"
              />
              <div className="mt-2 p-2.5 bg-surface2/40 border border-theme-subtle">
                <ServiceAttachmentUploader
                  attachments={findingsAttachments}
                  onChange={setFindingsAttachments}
                  folder="service_findings"
                  label="Overall Findings Photos / Attachments (Reports, Photos, PDFs)"
                  compact
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-theme-subtle">
              <Button type="button" variant="ghost" onClick={() => setFindingsJob(null)} className="rounded-none text-xs">
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={savingFindings} className="rounded-none text-xs font-bold">
                {savingFindings ? 'Saving Findings...' : 'Save Item-Wise Findings'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Print REX A4 Findings Report Modal */}
      {printFindingsJob && (
        <Modal
          isOpen={!!printFindingsJob}
          onClose={() => setPrintFindingsJob(null)}
          title={`Findings Report (A4 REX Template) — ${printFindingsJob.jobNo}`}
          size="4xl"
        >
          <div className="space-y-4">
            <div className="max-h-[75vh] overflow-y-auto bg-gray-100 p-3">
              <ServiceFindingsPrintView job={printFindingsJob} settings={settings} />
            </div>
            <div className="flex justify-end gap-2 print:hidden">
              <Button variant="ghost" onClick={() => setPrintFindingsJob(null)} className="rounded-none text-xs">
                Close
              </Button>
              <Button variant="primary" onClick={() => window.print()} className="rounded-none text-xs font-bold">
                <Printer className="w-4 h-4 mr-1.5" /> Print A4 Findings Report
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

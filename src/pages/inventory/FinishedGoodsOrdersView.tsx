import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { 
  ShoppingCart, ArrowRight, Package, Plus, Search, Filter, CheckCircle, 
  Clock, Truck, AlertTriangle, AlertCircle, Trash2, Edit, User, Phone, 
  Calendar, DollarSign, ArrowUpRight, CheckCircle2, ChevronRight, ChevronDown, X,
  Printer, Eye, FileText, Shield, Download, ExternalLink, Hash, Factory,
  ShoppingBag, Receipt, UploadCloud, Paperclip, Camera, Maximize2, Minimize2,
  Star, XCircle, Ban, Edit3, RotateCcw, Tag, FileCheck, ArrowLeftRight
} from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { SearchBar } from '@/components/ui/SearchBar'
import { Pagination } from '@/components/ui/Pagination'
import { formatCurrency, formatDate, resolveDocCurrencyAndRate } from '@/lib/utils'
import { UsdLkrHint } from '@/components/ui/UsdLkrHint'
import { useFinishedGoodsOrders, useInventory, useCustomers, useLeads, useQuotations, useInvoices, invalidateDataCache } from '@/hooks/useData'
import { useSettings } from '@/contexts/SettingsContext'
import { useTaxProfiles } from '@/hooks/useFinance'
import { useAuth } from '@/contexts/AuthContext'
import { useDialog } from '@/components/ui/DialogProvider'
import { CustomerAutocomplete } from '@/components/ui/CustomerAutocomplete'
import { ProductAutocomplete } from '@/components/ui/ProductAutocomplete'
import { QuotationAutocomplete } from '@/components/ui/QuotationAutocomplete'
import { SalesOrderPrintView } from '@/components/crm/SalesOrderPrintView'
import { GatePassPrintView } from '@/components/GatePassPrintView'
import { TraceabilityDropdown, TraceNode } from '@/components/TraceabilityDropdown'
import { CreatePaymentReceiptModal } from '@/components/CreatePaymentReceiptModal'
import { PaymentReceiptPrintModal } from '@/components/PaymentReceiptPrintModal'
import { CreateAdvanceProformaModal } from '@/components/crm/CreateAdvanceProformaModal'
import { ProformaInvoicePrintModal } from '@/components/crm/ProformaInvoicePrintModal'
import { SalesReturnNotePrintModal } from '@/components/crm/SalesReturnNotePrintModal'
import { WorkflowPipelineBanner } from '@/components/common/WorkflowPipelineBanner'
import { WorkOrderPrintModal } from '@/components/production/WorkOrderPrintModal'
import { printElement } from '@/lib/printElement'
import { exportPdf } from '@/lib/exportPdf'
import { SamplePhotoViewerModal } from '@/components/crm/SamplePhotoViewerModal'
import { findMatchingSamplePhotos } from '@/lib/samplePhotos'
import { RecordCustomerPoModal } from '@/components/crm/RecordCustomerPoModal'
import { ViewCustomerPoModal } from '@/components/crm/ViewCustomerPoModal'
import { CustomerPoPoolModal } from '@/components/crm/CustomerPoPoolModal'
import { ReworkSalesOrderModal } from '@/components/crm/ReworkSalesOrderModal'
import { openDataUriOrUrl, downloadDataUriOrUrl, dataUriToBlobUrl, resolveFileUrl } from '@/lib/utils'
import { 
  createFinishedGoodsOrder, 
  updateFinishedGoodsOrder, 
  dispatchFinishedGoodsOrder, 
  deleteFinishedGoodsOrder,
  cancelFinishedGoodsOrder,
  createWorkOrder,
  fetchWorkOrders,
  fetchPaymentReceipts,
  deletePaymentReceipt,
  deleteInvoice,
  fetchAllCustomerGRNs,
  fetchNextDocumentNumber,
  changeSalesOrderNumber,
  assignWorkOrderToSalesOrder,
  uploadFileToStorage,
  approveOrderAdvanceWaiver
} from '@/lib/api'

interface FinishedGoodsOrdersViewProps {
  onRefreshProducts?: () => void
  onOpenProductBOM?: (product: any) => void
  isStoresView?: boolean
  isFinanceView?: boolean
}

const isOrderPoPending = (order: any): boolean => {
  if (!order) return false;
  const po = String(order.customerPoNo || '').trim().toUpperCase();
  if (po === 'PO PENDING' || po === 'PENDING') return true;
  const notes = String(order.notes || '');
  if (/(\[PO Pending\])/i.test(notes) && (!order.customerPoNo || po === 'PO PENDING')) return true;
  return false;
};

export const FinishedGoodsOrdersView: React.FC<FinishedGoodsOrdersViewProps> = ({
  onRefreshProducts,
  onOpenProductBOM,
  isStoresView = false,
  isFinanceView = false
}) => {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, can } = useAuth()
  const isAdmin = Boolean(
    user?.role === 'admin' ||
    user?.roleName?.toLowerCase() === 'admin' ||
    user?.roleName?.toLowerCase().includes('administrator') ||
    user?.permissions?.includes('*') ||
    user?.permissions?.includes('admin')
  )
  const canFinanceApproveOrder = Boolean(
    isAdmin ||
    user?.role === 'finance_manager' ||
    user?.role === 'finance_head' ||
    user?.role === 'accountant' ||
    user?.role === 'cfo' ||
    user?.role === 'manager' ||
    user?.roleName?.toLowerCase().includes('finance') ||
    can?.('finance.approvals') ||
    can?.('approvals.orders')
  )
  const canCreateSalesOrder = Boolean(
    !isFinanceView && (
      isAdmin ||
      can('sales_orders.create') ||
      can('crm.sales_orders.create')
    )
  )
  const isStoreRole = Boolean(
    isStoresView ||
    location.pathname.startsWith('/inventory/sales-orders') ||
    user?.role === 'store_keeper' ||
    user?.role === 'store_assistant' ||
    user?.roleName?.toLowerCase().includes('store') ||
    user?.roleName?.toLowerCase().includes('warehouse')
  );
  const canEditOrder = Boolean(
    !isFinanceView && (
    !isStoreRole && (
      isAdmin || 
      (can ? can('approvals.sales_order_edit') : false) || 
      (can ? can('sales_orders.edit') : false) ||
      user?.role === 'manager' ||
      user?.role === 'sales_head'
    )
    )
  );
  const { toast, showConfirm } = useDialog()
  const { settings } = useSettings()
  const { data: orders, loading, refetch } = useFinishedGoodsOrders()
  const { data: inventory, refetch: refetchInventory } = useInventory()
  const { data: customers = [], refetch: refetchCustomers } = useCustomers()
  const { data: leads = [] } = useLeads()
  const { data: rawQuotations = [] } = useQuotations()
  const { data: allInvoices = [], refetch: refetchInvoices } = useInvoices()
  const { data: taxProfiles = [] } = useTaxProfiles()

    // Sales Orders Table Sorting
  const [orderSortField, setOrderSortField] = useState<string>('orderNo');
  const [orderSortDir, setOrderSortDir] = useState<'asc' | 'desc'>('desc');

  const handleToggleOrderSort = (field: string) => {
    if (orderSortField === field) {
      setOrderSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setOrderSortField(field);
      setOrderSortDir('asc');
    }
  };

  const renderOrderSortIndicator = (field: string) => {
    if (orderSortField !== field) {
      return <span className="text-muted/40 font-mono ml-1 text-[10px]">↕</span>;
    }
    return (
      <span className="text-rex-600 dark:text-rex-400 font-bold font-mono ml-1 text-[11px]">
        {orderSortDir === 'asc' ? '▲' : '▼'}
      </span>
    );
  };

  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState(() => searchParams.get('search') || searchParams.get('id') || '')
  const [activeViewTab, setActiveViewTab] = useState<'orders' | 'proformas' | 'returns'>(() => {
    const t = searchParams.get('tab')
    if (t === 'proformas') return 'proformas'
    if (t === 'returns') return 'returns'
    return 'orders'
  })

  useEffect(() => {
    const s = searchParams.get('search') || searchParams.get('id')
    if (s !== null && s !== undefined) {
      setSearch(s)
    }
    const tab = searchParams.get('tab')
    if (tab === 'proformas' && activeViewTab !== 'proformas') {
      setActiveViewTab('proformas')
    } else if (tab === 'returns' && activeViewTab !== 'returns') {
      setActiveViewTab('returns')
    } else if (!tab && activeViewTab !== 'orders') {
      setActiveViewTab('orders')
    }
  }, [searchParams])
  // Order Actions Dropdown state
  const [openActionOrderId, setOpenActionOrderId] = useState<string | null>(null)
  const [printWorkOrderTarget, setPrintWorkOrderTarget] = useState<any | null>(null)
  const [createWoModalOrder, setCreateWoModalOrder] = useState<any | null>(null)
  const [createWoModalItems, setCreateWoModalItems] = useState<any[]>([])
  const [createWoPriority, setCreateWoPriority] = useState<string>('Normal')
  const [createWoJobTitle, setCreateWoJobTitle] = useState<string>('')
  const [createWoNotes, setCreateWoNotes] = useState<string>('')
  const [createWoRouting, setCreateWoRouting] = useState<'Design Department' | 'Direct Production'>('Direct Production')
  const [createWoSubmitting, setCreateWoSubmitting] = useState<boolean>(false)
  const [allCustomerGrns, setAllCustomerGrns] = useState<any[]>([])
  const [activeViewingPhotos, setActiveViewingPhotos] = useState<{ photos: any[], title?: string } | null>(null)
  const [salesReturns, setSalesReturns] = useState<any[]>([])
  const [printReturnNote, setPrintReturnNote] = useState<any | null>(null)

  const refetchSalesReturns = useCallback(async () => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/sales-order-returns`)
      if (res.ok) {
        const data = await res.json()
        setSalesReturns(Array.isArray(data) ? data : [])
      }
    } catch {}
  }, [])

  useEffect(() => {
    fetchAllCustomerGRNs().then(setAllCustomerGrns).catch(() => {});
    refetchSalesReturns();
  }, [refetchSalesReturns])

  const orderReturnsMap = useMemo(() => {
    const map = new Map<string, any[]>()
    for (const r of salesReturns || []) {
      const keys = [r.orderId, r.orderNo].filter(Boolean).map(String)
      for (const k of keys) {
        if (!map.has(k)) map.set(k, [])
        if (!map.get(k)!.some(x => x.id === r.id)) map.get(k)!.push(r)
      }
    }
    return map
  }, [salesReturns])
  const [actionCoords, setActionCoords] = useState<{ top: number; bottom: number; left: number; right: number; width: number; height: number } | null>(null)
  const activeTriggerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (!target.closest('.order-action-trigger-btn') && !target.closest('.order-action-menu-dropdown')) {
        setOpenActionOrderId(null)
        setActionCoords(null)
        activeTriggerRef.current = null
      }
    }
    const updateDropdownPosition = () => {
      if (activeTriggerRef.current) {
        const rect = activeTriggerRef.current.getBoundingClientRect()
        // If element is completely scrolled out of viewport, close it
        if (rect.bottom < 0 || rect.top > window.innerHeight) {
          setOpenActionOrderId(null)
          setActionCoords(null)
          activeTriggerRef.current = null
        } else {
          setActionCoords({
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
            width: rect.width,
            height: rect.height
          })
        }
      }
    }
    const handleScroll = (e: Event) => {
      // If user is scrolling inside the action menu dropdown itself, ignore
      if (e.target && (e.target as HTMLElement).closest?.('.order-action-menu-dropdown')) {
        return
      }
      updateDropdownPosition()
    }
    const handleResize = () => {
      updateDropdownPosition()
    }
    document.addEventListener('click', handleClickOutside)
    window.addEventListener('resize', handleResize)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      document.removeEventListener('click', handleClickOutside)
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [])
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [orderTypeTab, setOrderTypeTab] = useState<'all' | 'standard' | 'rework' | 'service'>('all')
  const [dateRangePreset, setDateRangePreset] = useState<string>('all')
  const [customFromDate, setCustomFromDate] = useState<string>('')
  const [customToDate, setCustomToDate] = useState<string>('')
  const [customerFilter, setCustomerFilter] = useState<string>('all')
  const [poFilter, setPoFilter] = useState<'all' | 'received' | 'pending' | 'without_po'>('all')
  const [showOrderModal, setShowOrderModal] = useState(false)
  const [isOrderModalExpanded, setIsOrderModalExpanded] = useState(false)
  const [editingOrder, setEditingOrder] = useState<any | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null)
  
  // Cancellation Modal State & Customer Rating Impact
  const [cancelOrderTarget, setCancelOrderTarget] = useState<any | null>(null)
  const [returnModalOrder, setReturnModalOrder] = useState<any | null>(null)
  const [returnItems, setReturnItems] = useState<any[]>([])
  const [returnReason, setReturnReason] = useState('')
  const [returnRestock, setReturnRestock] = useState(true)
  const [submittingReturn, setSubmittingReturn] = useState(false)
  const [cancellationReason, setCancellationReason] = useState<string>('Customer Default / Refused Advance')
  const [cancellationNotes, setCancellationNotes] = useState<string>('')
  const [ratingMode, setRatingMode] = useState<'penalty_minus_one' | 'penalty_poor' | 'custom' | 'no_penalty'>('penalty_minus_one')
  const [customRatingValue, setCustomRatingValue] = useState<number>(1)
  const [submittingCancel, setSubmittingCancel] = useState(false)
  
  // Modals for PDF / Print & Dispatch Gate Pass
  const [printOrder, setPrintOrder] = useState<any | null>(null)
  const [printGatePass, setPrintGatePass] = useState<any | null>(null)
  const [dispatchModalOrder, setDispatchModalOrder] = useState<any | null>(null)
  const [dispatchForm, setDispatchForm] = useState({
    dispatchQty: 1,
    carrier: 'REX Transport',
    vehicleNo: '',
    driverName: '',
    destination: '',
    reason: '',
    notes: '',
    dispatchItems: [] as any[]
  })

  // Payment Receipts state
  const [paymentReceiptsList, setPaymentReceiptsList] = useState<any[]>([])
  const [receiptModalOpen, setReceiptModalOpen] = useState(false)
  const [selectedOrderForReceipt, setSelectedOrderForReceipt] = useState<any | null>(null)
  const [printReceiptModalOpen, setPrintReceiptModalOpen] = useState(false)
  const [activePrintReceipt, setActivePrintReceipt] = useState<any | null>(null)
  const [preInvoicePromptOrder, setPreInvoicePromptOrder] = useState<any | null>(null)
  const [proformaModalOrder, setProformaModalOrder] = useState<any | null>(null)
  const [activePrintProforma, setActivePrintProforma] = useState<any | null>(null)
  const [unpaidProformaPrompt, setUnpaidProformaPrompt] = useState<{ order: any; proforma: any; specificDispatchNo?: string } | null>(null)
  const [viewingPoAttachment, setViewingPoAttachment] = useState<{ url: string; orderNo: string; poNo?: string; title?: string; subtitle?: string; fileName?: string } | null>(null)
  const [recordPoOrder, setRecordPoOrder] = useState<any | null>(null)
  const [viewPoOrder, setViewPoOrder] = useState<any | null>(null)
  const [showPoPoolModal, setShowPoPoolModal] = useState(false)

  // Change Sales Order Number State
  const [changeNumberTarget, setChangeNumberTarget] = useState<any | null>(null)
  const [newOrderNoInput, setNewOrderNoInput] = useState<string>('')
  const [submittingChangeNumber, setSubmittingChangeNumber] = useState(false)

  // Assign / Change Work Order State
  const [assignWoTarget, setAssignWoTarget] = useState<{ order: any; currentWO: any } | null>(null)
  const [assignWoInput, setAssignWoInput] = useState<string>('')
  const [submittingAssignWo, setSubmittingAssignWo] = useState(false)

  // Rework Sales Order Modal State
  const [reworkModalState, setReworkModalState] = useState<{ order: any; mode: 'create' | 'update_billing' } | null>(null)

  const handleOpenPrintProforma = (proforma: any, order?: any) => {
    if (!proforma) return;
    const linkedCust = customers.find((c: any) => c.id === proforma.customerId || c.id === order?.customerId) ||
                       leads.find((l: any) => l.id === proforma.customerId || l.id === order?.customerId);
    const isForeign = Boolean(
      order?.currency === 'USD' ||
      order?.isForeign ||
      proforma?.currency === 'USD' ||
      proforma?.taxProfileId === 'tp_export_zero_rated' ||
      linkedCust?.isForeign ||
      linkedCust?.currency === 'USD'
    );
    const resolvedCur = isForeign ? 'USD' : (proforma.currency || order?.currency || linkedCust?.currency || 'LKR');
    const resolvedRate = Number(proforma.exchangeRate || order?.exchangeRate || (resolvedCur === 'USD' ? 310 : 1));

    const enriched = {
      ...proforma,
      currency: resolvedCur,
      exchangeRate: resolvedRate,
      isProforma: 1,
      invoiceType: 'proforma',
      customerName: proforma.customerName || order?.customerName || order?.customer || linkedCust?.name || '',
      customerCompany: proforma.customerCompany || order?.customerCompany || order?.customerName || order?.customer || linkedCust?.company || '',
      customerAddress: proforma.customerAddress || order?.deliveryAddress || order?.customerAddress || linkedCust?.address || '',
      customerPhone: proforma.customerPhone || order?.customerPhone || order?.phone || linkedCust?.phone || '',
      customerEmail: proforma.customerEmail || order?.customerEmail || order?.email || linkedCust?.email || '',
      customerVat: proforma.customerVat || order?.customerVat || linkedCust?.vat || '',
      orderNo: proforma.orderNo || order?.orderNo || '',
      quotationNo: proforma.quotationNo || order?.quotationNo || '',
      orderId: proforma.orderId || order?.id || '',
      poNo: proforma.poNo || proforma.customerPoNo || order?.poNo || order?.customerPoNo || '',
      customerPoNo: proforma.customerPoNo || proforma.poNo || order?.customerPoNo || order?.poNo || '',
      deliveryDate: proforma.deliveryDate || order?.deliveryDate || order?.targetDeliveryDate || '',
      priceBasis: proforma.priceBasis || order?.priceBasis || (proforma.additionalInfo?.includes('CIF') ? 'CIF' : 'FOB') || 'FOB'
    };
    setActivePrintProforma(enriched);
  };

  const handleDeleteProforma = async (proforma: any) => {
    if (!proforma) return;
    const proformaDocNo = proforma.invoiceNo || proforma.id;
    const confirmed = await showConfirm(
      `Are you sure you want to delete Advance Proforma Invoice "${proformaDocNo}"? This action cannot be undone.`,
      'Delete Advance Proforma'
    );
    if (!confirmed) return;

    try {
      await deleteInvoice(proforma.id || proforma.invoiceNo);
      toast(`Proforma invoice ${proformaDocNo} deleted successfully`, 'success');
      if (activePrintProforma && (activePrintProforma.id === proforma.id || activePrintProforma.invoiceNo === proforma.invoiceNo)) {
        setActivePrintProforma(null);
      }
      refetchInvoices();
    } catch (err: any) {
      console.error('Failed to delete proforma invoice:', err);
      toast(err.message || 'Failed to delete proforma invoice', 'error');
    }
  };

  const handleOpenChangeOrderNoModal = (order: any) => {
    setChangeNumberTarget(order);
    setNewOrderNoInput(order.orderNo || order.id || '');
  };

  const handleConfirmChangeOrderNo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changeNumberTarget) return;
    const cleanNo = newOrderNoInput.trim().replace(/\s+/g, '');
    if (!cleanNo) {
      toast('Please enter a valid Sales Order number.', 'error');
      return;
    }
    if (cleanNo === (changeNumberTarget.orderNo || changeNumberTarget.id)) {
      setChangeNumberTarget(null);
      return;
    }
    try {
      setSubmittingChangeNumber(true);
      await changeSalesOrderNumber(changeNumberTarget.id || changeNumberTarget.orderNo, cleanNo);
      toast(`Sales Order number changed to ${cleanNo}!`, 'success');
      setChangeNumberTarget(null);
      refetch();
      refetchInvoices();
    } catch (err: any) {
      console.error('Failed to change Sales Order number:', err);
      toast(err.message || 'Failed to change Sales Order number', 'error');
    } finally {
      setSubmittingChangeNumber(false);
    }
  };

  const handleOpenAssignWoModal = (order: any, currentWO: any) => {
    setAssignWoTarget({ order, currentWO: currentWO || null });
    setAssignWoInput(currentWO ? (currentWO.orderNo || currentWO.id || '') : '');
  };

  const handleConfirmAssignWo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignWoTarget) return;
    const cleanWoNo = assignWoInput.trim().replace(/\s+/g, '');
    if (!cleanWoNo) {
      toast('Please enter a valid Work Order number (e.g. WO-SO-6285).', 'error');
      return;
    }
    try {
      setSubmittingAssignWo(true);
      const changedBy = user?.name || user?.username || 'Admin';
      const res = await assignWorkOrderToSalesOrder(
        assignWoTarget.order.id || assignWoTarget.order.orderNo,
        cleanWoNo,
        changedBy
      );
      const prevMsg = res?.previousSalesOrderNo
        ? ` (detached from ${res.previousSalesOrderNo})`
        : '';
      toast(
        `Work Order ${res?.workOrderNo || cleanWoNo} assigned to ${res?.salesOrderNo || assignWoTarget.order.orderNo}${prevMsg}!`,
        'success'
      );
      setAssignWoTarget(null);
      invalidateDataCache('fgo');
      invalidateDataCache('workOrders');
      await Promise.all([refetch(), loadWorkOrders()]);
    } catch (err: any) {
      console.error('Failed to assign Work Order:', err);
      toast(err.message || 'Failed to assign Work Order', 'error');
    } finally {
      setSubmittingAssignWo(false);
    }
  };

  const loadPaymentReceipts = useCallback(async () => {
    try {
      const recs = await fetchPaymentReceipts()
      if (Array.isArray(recs)) {
        setPaymentReceiptsList(recs)
      }
    } catch (err) {
      console.error('Failed to load payment receipts in Sales Orders:', err)
    }
  }, [])

  useEffect(() => {
    loadPaymentReceipts()
  }, [loadPaymentReceipts])

  const getOrderReceipts = useCallback((order: any) => {
    if (!order) return []
    const oNo = String(order.orderNo || '').trim().toLowerCase()
    const qNo = String(order.quotationNo || '').trim().toLowerCase()
    const oId = String(order.id || '').trim()
    const qId = String(order.quoteId || order.quotationId || '').trim()

    return paymentReceiptsList.filter((r: any) => {
      const rOrderNo = String(r.orderNo || '').trim().toLowerCase()
      const rQuoNo = String(r.quotationNo || '').trim().toLowerCase()
      const rOrderId = String(r.orderId || '').trim()
      const rQuoteId = String(r.quoteId || r.quotationId || '').trim()

      return (
        (oId && rOrderId && rOrderId === oId) ||
        (oNo && rOrderNo && rOrderNo === oNo) ||
        (qNo && rQuoNo && rQuoNo === qNo) ||
        (qId && rQuoteId && rQuoteId === qId)
      )
    })
  }, [paymentReceiptsList])

  const handleOpenReceiptModal = (order: any) => {
    setSelectedOrderForReceipt(order)
    setReceiptModalOpen(true)
  }

  const handleDeleteReceipt = async (receipt: any) => {
    if (!receipt) return;
    const recNo = receipt.receiptNo || receipt.id;
    const confirmed = await showConfirm(
      `Are you sure you want to delete Advance Payment Receipt "${recNo}" for ${formatCurrency(Number(receipt.amount || 0))}? This action will reverse any deposit entries and update this order.`,
      'Delete Payment Receipt'
    );
    if (!confirmed) return;

    try {
      const res = await deletePaymentReceipt(receipt.id);
      if (res && res.error) {
        throw new Error(res.error);
      }
      toast(`Payment receipt ${recNo} deleted successfully`, 'success');
      loadPaymentReceipts();
      refetch();
    } catch (err: any) {
      console.error('Failed to delete payment receipt:', err);
      toast(err.message || 'Failed to delete payment receipt', 'error');
    }
  };

  const handleInvoiceClick = (order: any, specificDispatchNo?: string, bypassProformaCheck: boolean = false) => {
    // Check if there is an active linked Proforma Invoice that has NOT received payment yet
    if (!bypassProformaCheck) {
      const linkedProforma = (order.orderNo && proformaInvoicesMap.get(order.orderNo)) ||
        (order.id && proformaInvoicesMap.get(order.id)) ||
        (order.quotationNo && proformaInvoicesMap.get(order.quotationNo)) ||
        null;

      if (linkedProforma) {
        const oNoKey = String(order.orderNo || '').trim().toLowerCase();
        const qNoKey = String(order.quotationNo || '').trim().toLowerCase();
        const oIdKey = String(order.id || '').trim().toLowerCase();
        const recs = (oNoKey && receiptsByOrderNoMap.get(oNoKey)) ||
          (qNoKey && receiptsByOrderNoMap.get(qNoKey)) ||
          (oIdKey && receiptsByOrderNoMap.get(oIdKey)) ||
          [];
        const totalAdvPaid = recs.reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);
        const proformaPaid = Number(linkedProforma.paidAmount || 0);
        const hasPayment = totalAdvPaid > 0 || proformaPaid > 0 || linkedProforma.status === 'paid' || linkedProforma.status === 'partially_paid';

        if (!hasPayment) {
          setUnpaidProformaPrompt({
            order,
            proforma: linkedProforma,
            specificDispatchNo
          });
          return;
        }
      }
    }

    let orderDispatches: any[] = []
    try {
      orderDispatches = typeof order.dispatches === 'string' ? JSON.parse(order.dispatches || '[]') : (order.dispatches || [])
    } catch (e) {
      orderDispatches = []
    }

    if (specificDispatchNo) {
      navigate(`/finance/invoices/new?orderId=${order.id}&soNo=${encodeURIComponent(order.orderNo || '')}&dispatchNo=${encodeURIComponent(specificDispatchNo)}`)
      return
    }

    // Find first partial dispatch that hasn't been invoiced yet (ignore cancelled invoices)
    const unInvoicedDp = orderDispatches.find((dp: any) => {
      const dpNo = String(dp.gatePassId || dp.dispatchNo || dp.id || '').trim().toLowerCase()
      return !(allInvoices || []).some((inv: any) => {
        const st = String(inv?.status || '').toLowerCase()
        if (st === 'cancelled' || st === 'canceled') return false
        const tokens = String(inv.dispatchNo || '').split(',').map((s: string) => s.trim().toLowerCase()).filter(Boolean)
        return (dpNo && tokens.includes(dpNo)) ||
          (inv.items && typeof inv.items === 'string' && dpNo && inv.items.toLowerCase().includes(dpNo))
      })
    })

    if (unInvoicedDp) {
      const dpNo = unInvoicedDp.gatePassId || unInvoicedDp.dispatchNo || unInvoicedDp.id
      navigate(`/finance/invoices/new?orderId=${order.id}&soNo=${encodeURIComponent(order.orderNo || '')}&dispatchNo=${encodeURIComponent(dpNo)}`)
      return
    }

    // If order has existing active (non-cancelled) invoices and all dispatches are already invoiced:
    const matchedInvs = (allInvoices || []).filter((inv: any) => {
      const st = String(inv?.status || '').toLowerCase()
      if (st === 'cancelled' || st === 'canceled') return false
      return (!inv.isProforma && inv.invoiceType !== 'proforma' && !inv.invoiceNo?.startsWith('PI-') && !inv.id?.startsWith('PI-')) &&
        (
          (order.invoiceId && (String(inv.id) === String(order.invoiceId) || String(inv.invoiceNo) === String(order.invoiceId))) ||
          (order.invoiceNo && (String(inv.invoiceNo) === String(order.invoiceNo) || String(inv.id) === String(order.invoiceNo))) ||
          (inv.orderNo && order.orderNo && String(inv.orderNo) === String(order.orderNo)) ||
          (inv.orderId && order.id && String(inv.orderId) === String(order.id))
        )
    })

    if (matchedInvs.length > 0 && (!orderDispatches.length || orderDispatches.length <= matchedInvs.length)) {
      navigate(`/finance/invoices?search=${encodeURIComponent(order.orderNo || matchedInvs[0]?.invoiceNo)}`)
      return
    }

    // Commercial Rule: Creating an invoice without prior dispatch/gate pass is strictly restricted to Admin!
    if (!orderDispatches.length && !order.isDispatched && !isAdmin) {
      toast('Commercial Tax Invoice can only be created after goods are dispatched (Gate Pass generated). Contact Admin to invoice in advance.', 'warning');
      return;
    }

    navigate(`/finance/invoices/new?orderId=${order.id}&soNo=${encodeURIComponent(order.orderNo || '')}`)
  }

  // Filter only ready-made finished products from inventory
  const finishedProducts = useMemo(() => {
    return inventory.filter(item => item.type === 'finished_product' || item.type === 'product')
  }, [inventory])

  // Dedicated list of Proforma Invoices generated against Sales Orders
  const proformaInvoicesList = useMemo(() => {
    return (allInvoices || []).filter((inv: any) => 
      Boolean(inv.isProforma || inv.invoiceType === 'proforma' || inv.status === 'proforma' || String(inv.id || inv.invoiceNo || '').startsWith('PI-'))
    )
  }, [allInvoices])

  // Normalized list of all quotations (Engineering + Product) for order conversion
  const availableQuotations = useMemo(() => {
    return (rawQuotations || []).map((q: any) => {
      let parsed: any = {};
      try {
        parsed = typeof q.data === 'string' ? JSON.parse(q.data) : (q.data || {});
      } catch (e) {}

      const isProd = q.type === 'product' || q.type === 'product_draft' || parsed.isProductQuotation === true || parsed.quotationCategory === 'product';
      const quoteTypeLabel = isProd ? 'Product Quotation' : 'Engineering Quotation';
      const qNo = q.quotationNo || q.docNo || parsed.quotationNo || q.quoNo || q.id;
      const custName = q.leadCompany || q.leadName || parsed.customerCompany || parsed.customerName || 'Customer';
      const totalAmt = Number(q.totalAmount || q.customAmount || parsed.custTotals?.withSSCL || parsed.custTotals?.total || 0);

      const rawItems = parsed.custItems || parsed.items || parsed.jobItems || [];
      const itemsCount = Array.isArray(rawItems) ? rawItems.length : 1;

      return {
        ...q,
        parsed,
        isProd,
        quoteTypeLabel,
        displayNo: qNo,
        customerDisplayName: custName,
        totalAmt,
        itemsCount
      };
    });
  }, [rawQuotations]);

  // Form State for New / Edit Order
  const initialForm = {
    orderNo: '',
    orderSource: 'from_quote' as 'from_quote' | 'ready_made' | 'custom_job',
    jobCategory: 'standard' as 'standard' | 'foc' | 'sundry' | 'mm_job',
    quoteId: '',
    quotationNo: '',
    productId: '',
    productName: '',
    description: '',
    productSku: '',
    uom: 'Nos',
    customerId: '',
    customerName: '',
    customerCompany: '',
    attention: '',
    customerPhone: '',
    customerEmail: '',
    deliveryAddress: '',
    customerPoNo: '',
    customerPoDate: '',
    customerPoAttachment: '',
    customerPoAttachmentName: '',
    orderDate: new Date().toISOString().slice(0, 10),
    targetDeliveryDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    qty: '1',
    unitPrice: '',
    subtotal: 0,
    discount: 0 as number | string,
    discountType: 'percent' as 'percent' | 'amount',
    discountAmount: 0,
    taxAmount: 0,
    taxRate: 0,
    taxProfileId: '',
    isTaxInclusive: false,
    vatAmount: 0,
    ssclAmount: 0,
    totalPrice: 0,
    status: 'Pending Approval',
    currency: 'LKR',
    exchangeRate: 1,
    notes: '',
    items: [] as any[]
  }

  const [formData, setFormData] = useState(initialForm)

  const handleBulletKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    currentValue: string,
    setValue: (val: string) => void
  ) => {
    if (e.key === 'Enter') {
      const textarea = e.currentTarget;
      const cursor = textarea.selectionStart;
      const textBeforeCursor = currentValue.substring(0, cursor);
      const currentLine = textBeforeCursor.split('\n').pop() || '';
      if (currentLine.trim() === '•' || currentLine.trim() === '-') {
        e.preventDefault();
        const lineStart = cursor - currentLine.length;
        const textAfterCursor = currentValue.substring(cursor);
        const nextVal = currentValue.substring(0, lineStart) + textAfterCursor;
        setValue(nextVal);
        setTimeout(() => {
          textarea.selectionStart = textarea.selectionEnd = lineStart;
        }, 0);
        return;
      }
      if (currentLine.trim().startsWith('•') || currentLine.trim().startsWith('-')) {
        e.preventDefault();
        const prefix = currentLine.trim().startsWith('•') ? '\n• ' : '\n- ';
        const textAfterCursor = currentValue.substring(cursor);
        const nextVal = textBeforeCursor + prefix + textAfterCursor;
        setValue(nextVal);
        setTimeout(() => {
          textarea.selectionStart = textarea.selectionEnd = cursor + prefix.length;
        }, 0);
      }
    }
  };

  const addBulletToText = (currentValue: string): string => {
    if (!currentValue || currentValue.trim() === '') return '• ';
    return currentValue.endsWith('\n') ? `${currentValue}• ` : `${currentValue}\n• `;
  };

  const handlePoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 15 * 1024 * 1024) {
      toast('File size exceeds 15MB limit', 'error')
      return
    }
    const reader = new FileReader()
    reader.onload = async () => {
      const rawDataUri = reader.result as string;
      setFormData(prev => ({
        ...prev,
        customerPoAttachment: rawDataUri,
        customerPoAttachmentName: file.name
      }))

      const uploaded = await uploadFileToStorage(rawDataUri, file.name, 'customer_po');
      if (uploaded && uploaded.url) {
        setFormData(prev => ({
          ...prev,
          customerPoAttachment: uploaded.url
        }));
      }
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const handleOpenCreateModal = (preselectedProduct?: any) => {
    if (!canCreateSalesOrder) {
      toast('You do not have permission to create direct sales orders. Please contact an administrator.', 'error');
      return;
    }
    setEditingOrder(null)
    const initialProduct = preselectedProduct
    
    if (initialProduct) {
      setFormData({
        ...initialForm,
        orderNo: '',
        orderSource: 'ready_made',
        productId: initialProduct?.id || '',
        productName: initialProduct?.name || '',
        description: initialProduct?.description || initialProduct?.specs || '',
        productSku: initialProduct?.sku || '',
        unitPrice: initialProduct?.unitPrice ? String(initialProduct.unitPrice) : '0'
      })
    } else {
      setFormData({
        ...initialForm,
        orderNo: '',
        orderSource: 'from_quote'
      })
    }
    setShowOrderModal(true)

    fetchNextDocumentNumber('sales_order', { reserve: false }).then(res => {
      if (res?.formattedNumber) {
        setFormData(prev => {
          // If user has already modified or entered a custom SO number, do NOT overwrite it!
          if (prev.orderNo) {
            return prev;
          }
          return { ...prev, orderNo: res.formattedNumber };
        });
      }
    }).catch(err => {
      console.warn('Failed to fetch next sales order sequence number:', err);
    });
  }

  const handleOpenEditModal = (order: any) => {
    if (!canEditOrder) {
      toast('Admin approval required to edit or modify confirmed Sales Orders. Contact an administrator.', 'error');
      return;
    }
    setEditingOrder(order)
    let parsedItems: any[] = [];
    if (order.items) {
      try {
        parsedItems = typeof order.items === 'string' ? JSON.parse(order.items) : order.items;
      } catch (e) {}
    }

    let source: 'from_quote' | 'ready_made' | 'custom_job' = 'ready_made';
    if (order.orderSource) {
      source = order.orderSource;
    } else if (order.quoteId || order.quotationNo) {
      source = 'from_quote';
    } else if (
      order.productId === 'CUSTOM-JOB' || 
      order.productId === 'CUSTOM-ORDER' || 
      String(order.productId || '').startsWith('CUSTOM') || 
      !order.productId ||
      (Array.isArray(parsedItems) && parsedItems.length > 0 && !finishedProducts.some(p => p.id === order.productId))
    ) {
      source = 'custom_job';
    }

    if (Array.isArray(parsedItems) && parsedItems.length > 0) {
      parsedItems = parsedItems.map((it: any, idx: number) => ({
        ...it,
        productId: it.productId || `ITEM-${idx + 1}`,
        productName: it.productName || it.description || order.productName || '',
        description: it.description || it.productName || '',
        qty: Number(it.qty) || 1,
        unitPrice: Number(it.unitPrice) || 0,
        amount: Number((Number(it.qty || 1) * Number(it.unitPrice || 0)).toFixed(2)),
        uom: it.uom || order.uom || 'Nos'
      }));
    } else if (source === 'custom_job' || source === 'ready_made') {
      parsedItems = [{
        productId: order.productId || 'ITEM-1',
        productName: order.productName || '',
        description: order.description || order.productName || '',
        qty: Number(order.qty) || 1,
        unitPrice: Number(order.unitPrice) || 0,
        amount: Number((Number(order.qty || 1) * Number(order.unitPrice || 0)).toFixed(2)),
        uom: order.uom || 'Nos'
      }];
    }

    const calculatedItemSum = parsedItems.reduce((acc: number, it: any) => acc + (Number(it.amount) || ((Number(it.qty) || 1) * (Number(it.unitPrice) || 0))), 0);
    const ordSubtotal = (source === 'custom_job' || source === 'from_quote') && calculatedItemSum > 0
      ? calculatedItemSum
      : (Number(order.subtotal) || (Number(order.totalPrice || 0) - Number(order.taxAmount || 0)) || calculatedItemSum);

    const ordTaxAmount = Number(order.taxAmount) || 0;
    const ordTotalPrice = Number(order.totalPrice) || Number((ordSubtotal + ordTaxAmount).toFixed(2));
    const ordTaxRate = Number(order.taxRate) || 0;
    const ordTaxProfileId = order.taxProfileId || '';

    setFormData({
      orderNo: order.orderNo || '',
      orderSource: source,
      jobCategory: (order.jobCategory || 'standard') as 'standard' | 'foc' | 'sundry' | 'mm_job',
      quoteId: order.quoteId || '',
      quotationNo: order.quotationNo || '',
      productId: order.productId || (source === 'custom_job' ? 'CUSTOM-JOB' : ''),
      productName: order.productName || '',
      description: order.description || (parsedItems[0]?.description) || order.productName || '',
      productSku: order.productSku || '',
      uom: order.uom || 'Nos',
      customerId: order.customerId || '',
      customerName: order.customerName || '',
      customerCompany: order.customerCompany || '',
      attention: order.attention || '',
      customerPhone: order.customerPhone || '',
      customerEmail: order.customerEmail || '',
      deliveryAddress: order.deliveryAddress || '',
      customerPoNo: order.customerPoNo || '',
      customerPoDate: order.customerPoDate ? String(order.customerPoDate).slice(0, 10) : '',
      customerPoAttachment: order.customerPoAttachment || '',
      customerPoAttachmentName: order.customerPoAttachment ? (order.customerPoNo ? `Customer_PO_${order.customerPoNo}` : 'Customer_PO_Document') : '',
      orderDate: order.orderDate ? String(order.orderDate).slice(0, 10) : new Date().toISOString().slice(0, 10),
      targetDeliveryDate: order.targetDeliveryDate ? String(order.targetDeliveryDate).slice(0, 10) : '',
      qty: String(order.qty || (parsedItems.reduce((sum, it) => sum + (Number(it.qty) || 1), 0)) || '1'),
      unitPrice: String(order.unitPrice || (parsedItems[0]?.unitPrice ?? '0')),
      subtotal: ordSubtotal,
      discount: Number(order.discount || 0),
      discountType: (order.discountType || 'percent') as 'percent' | 'amount',
      discountAmount: Number(order.discountAmount || 0),
      isTaxInclusive: Boolean(order.isTaxInclusive),
      vatAmount: Number(order.vatAmount || 0),
      ssclAmount: Number(order.ssclAmount || 0),
      taxAmount: ordTaxAmount,
      taxRate: ordTaxRate,
      taxProfileId: ordTaxProfileId,
      totalPrice: ordTotalPrice,
      status: order.status || 'Confirmed',
      currency: order.currency || 'LKR',
      exchangeRate: Number(order.exchangeRate) || 1,
      notes: order.notes || '',
      items: parsedItems
    })
    setShowOrderModal(true)
  }

  const handleSourceChange = (src: 'from_quote' | 'ready_made' | 'custom_job') => {
    setFormData(prev => {
      if (src === 'from_quote') {
        return {
          ...prev,
          orderSource: src,
          productId: 'QUOTED-ITEM',
          productSku: '',
          items: []
        };
      } else if (src === 'ready_made') {
        const firstProd = finishedProducts[0];
        const unitP = firstProd?.unitPrice ? Number(firstProd.unitPrice) : (Number(prev.unitPrice) || 0);
        const defaultItems = prev.items && prev.items.length > 0 ? prev.items : [{
          productId: firstProd?.id || '',
          productName: firstProd?.name || '',
          productSku: firstProd?.sku || '',
          description: '',
          qty: 1,
          unitPrice: unitP,
          amount: unitP,
          uom: firstProd?.uom || 'Nos'
        }];
        const subtotal = Number(defaultItems.reduce((acc, x) => acc + (Number(x.amount) || ((Number(x.qty) || 0) * (Number(x.unitPrice) || 0))), 0).toFixed(2));
        const fin = calculateFinancials(subtotal, prev.discount, prev.discountType, prev.taxProfileId, prev.taxRate, prev.isTaxInclusive);
        return {
          ...prev,
          orderSource: src,
          quoteId: '',
          quotationNo: '',
          productId: defaultItems[0]?.productId || firstProd?.id || '',
          productName: defaultItems[0]?.productName || firstProd?.name || '',
          productSku: defaultItems[0]?.productSku || firstProd?.sku || '',
          unitPrice: String(defaultItems[0]?.unitPrice || unitP),
          items: defaultItems,
          subtotal: fin.subtotal,
          discountAmount: fin.discountAmount,
          taxAmount: fin.taxAmount,
          taxRate: fin.taxRate,
          vatAmount: fin.vatAmount,
          ssclAmount: fin.ssclAmount,
          totalPrice: fin.totalPrice
        };
      } else {
        const defaultItems = prev.items && prev.items.length > 0 ? prev.items : [{
          productId: 'CUSTOM-ITEM-1',
          productName: '',
          description: prev.description || '',
          qty: 1,
          unitPrice: Number(prev.unitPrice) || 0,
          amount: Number(prev.unitPrice) || 0,
          uom: prev.uom || 'Nos'
        }];
        const subtotal = Number(defaultItems.reduce((acc, x) => acc + (Number(x.amount) || ((Number(x.qty) || 0) * (Number(x.unitPrice) || 0))), 0).toFixed(2));
        const fin = calculateFinancials(subtotal, prev.discount, prev.discountType, prev.taxProfileId, prev.taxRate, prev.isTaxInclusive);
        return {
          ...prev,
          orderSource: src,
          quoteId: '',
          quotationNo: '',
          productId: 'CUSTOM-JOB',
          productName: prev.productName || '',
          productSku: prev.productSku || '',
          unitPrice: String(defaultItems[0]?.unitPrice || 0),
          uom: prev.uom || 'Nos',
          items: defaultItems,
          subtotal: fin.subtotal,
          discountAmount: fin.discountAmount,
          taxAmount: fin.taxAmount,
          taxRate: fin.taxRate,
          vatAmount: fin.vatAmount,
          ssclAmount: fin.ssclAmount,
          totalPrice: fin.totalPrice
        };
      }
    });
  };

  const handleQuoteSelect = (qId: string) => {
    const quote = availableQuotations.find(q => String(q.id) === String(qId));
    if (!quote) {
      setFormData(prev => ({
        ...prev,
        quoteId: '',
        quotationNo: '',
        items: []
      }));
      return;
    }

    const parsed = quote.parsed || {};
    const custId = quote.matchedCustomerId || quote.leadId || parsed.leadId || '';
    const custName = quote.leadCompany || quote.leadName || parsed.customerCompany || parsed.customerName || '';
    const attn = parsed.attention || quote.attention || quote.leadContact || (parsed.customerName && parsed.customerName !== custName ? parsed.customerName : '') || '';
    const custPhone = quote.leadPhone || '';
    const custEmail = quote.leadEmail || '';
    const deliveryAddr = quote.leadAddress || parsed.customerAddress || parsed.deliveryAddress || '';
    const terms = parsed.custTerms || parsed.paymentTerms || parsed.terms || 'Standard Terms';

    // Extract Line items
    const rawItems = parsed.custItems || parsed.items || parsed.jobItems || [];
    const extractedItems: any[] = [];

    if (Array.isArray(rawItems) && rawItems.length > 0) {
      rawItems.forEach((it: any) => {
        const desc = it.desc || it.description || it.name || it.text || '';
        const q = Math.max(0, Number(it.qty) || 1);
        const rawPrice = it.unitPrice !== undefined ? it.unitPrice : (it.price !== undefined ? it.price : null);
        const up = Number(rawPrice !== null ? rawPrice : (q > 0 && (it.total || it.amount) ? (Number(it.total || it.amount) / q) : 0)) || 0;
        const amt = Number(it.amount ?? it.total ?? (q * up)) || (q * up);
        if (!desc && up === 0 && amt === 0) return;
        extractedItems.push({
          productId: it.productId || it.inventoryId || (quote.isProd ? 'PRODUCT-ITEM' : 'CUSTOM-JOB'),
          productName: it.name || desc || 'Quoted Item',
          productSku: it.sku || '',
          description: desc || it.name || '',
          qty: q,
          unitPrice: up,
          amount: amt,
          uom: it.uom || it.unit || 'Nos'
        });
      });
    }

    const quoteBaseTotal = Number(
      parsed.custTotals?.subtotal ||
      parsed.custTotals?.total ||
      parsed.totals?.subtotal ||
      parsed.totals?.total ||
      parsed.subtotal ||
      parsed.total ||
      parsed.grandTotal ||
      0
    );
    const quoteVat = Number(parsed.custVat || parsed.vatAmount || parsed.custTotals?.vat || parsed.vat || 0);
    const quoteSscl = Number(parsed.custSscl || parsed.ssclAmount || parsed.custTotals?.sscl || parsed.sscl || 0);
    const totalTax = Number(parsed.taxAmount || parsed.custTaxAmount || (quoteVat + quoteSscl) || 0);
    const grandTotal = Number(
      quote.totalAmount ||
      quote.totalAmt ||
      parsed.custTotals?.withSSCL ||
      parsed.custTotals?.total ||
      parsed.total ||
      parsed.grandTotal ||
      0
    );
    const fallbackBasePrice = quoteBaseTotal > 0
      ? quoteBaseTotal
      : (totalTax > 0 && grandTotal > totalTax ? (grandTotal - totalTax) : grandTotal);

    if (extractedItems.length === 1 && extractedItems[0].unitPrice === 0 && fallbackBasePrice > 0) {
      extractedItems[0].unitPrice = Number((fallbackBasePrice / extractedItems[0].qty).toFixed(2));
      extractedItems[0].amount = fallbackBasePrice;
    }

    if (extractedItems.length === 0) {
      if (Array.isArray(parsed.jobItems) && parsed.jobItems.length > 0) {
        const jiText = parsed.jobItems.map((j: any) => j.text || j.desc || '').filter(Boolean).join(', ');
        const qQty = Math.max(1, Number(parsed.jobQty) || 1);
        const resolvedUnitPrice = qQty > 0 ? Number((fallbackBasePrice / qQty).toFixed(2)) : fallbackBasePrice;
        extractedItems.push({
          productId: 'CUSTOM-JOB',
          productName: parsed.subject || `Quotation ${quote.displayNo}`,
          productSku: '',
          description: (parsed.subject ? `${parsed.subject} - ` : '') + (jiText || 'Custom Machining Job'),
          qty: qQty,
          unitPrice: resolvedUnitPrice,
          amount: fallbackBasePrice,
          uom: 'Lot'
        });
      } else {
        extractedItems.push({
          productId: quote.isProd ? 'PRODUCT-ITEM' : 'CUSTOM-JOB',
          productName: parsed.subject || `Quotation ${quote.displayNo}`,
          productSku: '',
          description: parsed.subject || `Quotation ${quote.displayNo}`,
          qty: 1,
          unitPrice: fallbackBasePrice,
          amount: fallbackBasePrice,
          uom: 'Lot'
        });
      }
    }

    const primaryDesc = extractedItems[0]?.description || extractedItems[0]?.productName || parsed.subject || `Quotation ${quote.displayNo}`;
    const primaryPrice = extractedItems.length === 1 ? extractedItems[0].unitPrice : fallbackBasePrice;
    const primaryQty = extractedItems.length === 1 ? extractedItems[0].qty : 1;

    const itemsSum = extractedItems.reduce((acc, it) => acc + (Number(it.amount) || ((Number(it.qty) || 1) * Number(it.unitPrice || 0))), 0);
    const quoteSubtotal = Number(parsed.custTotals?.subtotal || parsed.totals?.subtotal || parsed.subtotal) || (itemsSum > 0 ? itemsSum : fallbackBasePrice);

    const rawDiscountType: 'percent' | 'amount' = (parsed.custDiscountType || parsed.discountType) === 'percent' ? 'percent' : 'amount';
    let quoteDiscount = Number(parsed.custDiscount || parsed.discount || 0);
    let quoteDiscountAmount = Number(parsed.custDiscountAmount || parsed.custTotals?.discount || parsed.totals?.discount || parsed.discountAmount || 0);

    if (rawDiscountType === 'percent') {
      if (!quoteDiscount && quoteDiscountAmount > 0 && quoteSubtotal > 0) {
        quoteDiscount = Number(((quoteDiscountAmount / quoteSubtotal) * 100).toFixed(2));
      }
      if (!quoteDiscountAmount && quoteDiscount > 0 && quoteSubtotal > 0) {
        quoteDiscountAmount = Number(((quoteSubtotal * (quoteDiscount / 100))).toFixed(2));
      }
    } else {
      if (!quoteDiscountAmount && quoteDiscount > 0) {
        quoteDiscountAmount = quoteDiscount;
      }
      if (!quoteDiscount && quoteDiscountAmount > 0) {
        quoteDiscount = quoteDiscountAmount;
      }
    }

    const discountVal = rawDiscountType === 'percent' ? quoteDiscount : quoteDiscountAmount;
    const netBase = Number(parsed.custTotals?.total) || Math.max(0, quoteSubtotal - quoteDiscountAmount);

    const isQuoteTaxInclusive = Boolean(
      quote.isProd ||
      parsed.isProductQuotation ||
      parsed.isTaxInclusive ||
      String(quote.displayNo || '').startsWith('PQ')
    );

    let finalTotalTax = totalTax;
    let finalGrandTotal = grandTotal;
    const hasTaxConfig = Boolean(parsed.selectedProfileId || parsed.taxProfileId || parsed.taxEnabled || quoteVat > 0 || quoteSscl > 0);
    if (finalTotalTax === 0 && finalGrandTotal > netBase && hasTaxConfig) {
      finalTotalTax = Math.max(0, Number((finalGrandTotal - netBase).toFixed(2)));
    }
    if (finalGrandTotal === 0) {
      finalGrandTotal = isQuoteTaxInclusive ? netBase : (netBase + finalTotalTax);
    }

    // For Product / Tax-Inclusive Quotations with VAT separated, convert item unitPrice & amount to Excl. VAT
    let finalIsTaxInclusive = isQuoteTaxInclusive;
    const finalQuoteSubtotal = quoteSubtotal;
    if (isQuoteTaxInclusive && finalTotalTax > 0 && netBase > 0) {
      const taxDivisor = 1 + (finalTotalTax / netBase);
      if (taxDivisor > 1) {
        extractedItems.forEach((it) => {
          it.unitPrice = Number((Number(it.unitPrice || 0) / taxDivisor).toFixed(2));
          it.amount = Number((Number(it.amount || 0) / taxDivisor).toFixed(2));
        });
        finalIsTaxInclusive = false;
      }
    }

    const rawTaxProfileId = parsed.selectedProfileId || parsed.taxProfileId || (finalTotalTax > 0 ? 'tp_vat18' : '');
    const taxProfileId =
      rawTaxProfileId === 'tp_opt1_absorbed'
        ? 'tp_vat18_absorbed'
        : (rawTaxProfileId === 'tp_opt2_sscl_absorbed_vat_sep' || rawTaxProfileId === 'tp_vat_sscl' || rawTaxProfileId === 'tp_opt3_both_separate' || rawTaxProfileId === 'tp_opt4_sscl_included_vat_sep')
        ? 'tp_vat18'
        : rawTaxProfileId;
    const taxRate = Number(parsed.selectedProfile?.tax2_rate || (netBase > 0 && finalTotalTax > 0 ? Number(((finalTotalTax / netBase) * 100).toFixed(2)) : 0));

    const quotePoNo = quote.customerPoNo || parsed.customerPoNo || '';
    const quotePoDate = quote.customerPoDate || parsed.customerPoDate || '';
    const quotePoAtt = quote.customerPoAttachment || parsed.customerPoAttachment || '';

    setFormData(prev => ({
      ...prev,
      quoteId: quote.id,
      quotationNo: quote.displayNo,
      customerId: custId || prev.customerId,
      customerName: custName || prev.customerName,
      attention: attn || prev.attention,
      customerPhone: custPhone || prev.customerPhone,
      customerEmail: custEmail || prev.customerEmail,
      deliveryAddress: deliveryAddr || prev.deliveryAddress,
      customerPoNo: quotePoNo || prev.customerPoNo,
      customerPoDate: quotePoDate ? String(quotePoDate).slice(0, 10) : prev.customerPoDate,
      customerPoAttachment: quotePoAtt || prev.customerPoAttachment,
      customerPoAttachmentName: quotePoAtt ? (quotePoNo ? `Customer_PO_${quotePoNo}` : 'Customer_PO_Document') : prev.customerPoAttachmentName,
      notes: `Sales Order created from ${quote.quoteTypeLabel} ${quote.displayNo}. Terms: ${terms}`,
      productName: primaryDesc,
      productSku: extractedItems[0]?.productSku || '',
      productId: extractedItems[0]?.productId || (quote.isProd ? 'PRODUCT-ITEM' : 'CUSTOM-JOB'),
      qty: String(primaryQty),
      unitPrice: String(primaryPrice),
      items: extractedItems,
      subtotal: finalQuoteSubtotal,
      discount: discountVal,
      discountType: rawDiscountType,
      discountAmount: quoteDiscountAmount,
      isTaxInclusive: finalIsTaxInclusive,
      taxAmount: finalTotalTax,
      taxRate,
      taxProfileId,
      totalPrice: finalGrandTotal,
      currency: quote.currency || parsed.currency || (customers.find(c => c.id === (custId || prev.customerId))?.isForeign ? 'USD' : (prev.currency || 'LKR')),
      exchangeRate: Number(quote.exchangeRate || parsed.exchangeRate || 1)
    }));
  };

  const handleProductSelect = (pId: string, itemIdx?: number) => {
    const selected = finishedProducts.find(p => p.id === pId)
    if (itemIdx !== undefined) {
      setFormData(prev => {
        const currentItems = [...(prev.items || [])]
        const existing = currentItems[itemIdx] || { qty: 1, unitPrice: 0, uom: 'Nos' }
        const unitP = selected?.unitPrice ? Number(selected.unitPrice) : (Number(existing.unitPrice) || 0)
        const q = Number(existing.qty) || 1
        currentItems[itemIdx] = {
          ...existing,
          productId: selected?.id || pId,
          productName: selected?.name || existing.productName || '',
          productSku: selected?.sku || existing.productSku || '',
          description: selected?.name || existing.description || '',
          unitPrice: unitP,
          amount: Number((q * unitP).toFixed(2)),
          uom: selected?.uom || existing.uom || 'Nos'
        }
        const subtotal = Number(currentItems.reduce((acc, x) => acc + (Number(x.amount) || ((Number(x.qty) || 0) * (Number(x.unitPrice) || 0))), 0).toFixed(2))
        const fin = calculateFinancials(subtotal, prev.discount, prev.discountType, prev.taxProfileId, prev.taxRate, prev.isTaxInclusive)
        const totalQty = currentItems.reduce((acc, x) => acc + (Number(x.qty) || 0), 0)
        return {
          ...prev,
          productId: currentItems[0]?.productId || pId,
          productName: currentItems[0]?.productName || selected?.name || prev.productName,
          productSku: currentItems[0]?.productSku || selected?.sku || prev.productSku,
          items: currentItems,
          subtotal: fin.subtotal,
          discountAmount: fin.discountAmount,
          taxAmount: fin.taxAmount,
          taxRate: fin.taxRate,
          vatAmount: fin.vatAmount,
          ssclAmount: fin.ssclAmount,
          totalPrice: fin.totalPrice,
          qty: String(totalQty || 1),
          unitPrice: currentItems.length === 1 ? String(currentItems[0].unitPrice || 0) : prev.unitPrice
        }
      })
      return
    }

    if (selected) {
      setFormData(prev => ({
        ...prev,
        productId: selected.id,
        productName: selected.name,
        productSku: selected.sku || '',
        unitPrice: selected.unitPrice ? String(selected.unitPrice) : prev.unitPrice
      }))
    } else {
      setFormData(prev => ({ ...prev, productId: pId }))
    }
  }

  const calculateCurrentSubtotal = (f: typeof formData) => {
    if ((f.orderSource === 'from_quote' || f.orderSource === 'custom_job' || f.orderSource === 'ready_made') && f.items && f.items.length > 0) {
      return f.items.reduce((acc: number, it: any) => acc + (Number(it.amount) || ((Number(it.qty) || 1) * (Number(it.unitPrice) || 0))), 0);
    }
    return (Number(f.qty) || 1) * (Number(f.unitPrice) || 0);
  };

  const calculateFinancials = useCallback((
    grossSubtotal: number,
    discountVal: number | string = 0,
    discountType: 'percent' | 'amount' = 'percent',
    profileId?: string,
    customRate?: number,
    isTaxInclusive: boolean = false
  ) => {
    const gross = Math.max(0, Number(grossSubtotal) || 0);

    // 1. Discount calculation
    let discountAmt = 0;
    const discNum = Math.max(0, Number(discountVal) || 0);
    if (discountType === 'percent') {
      discountAmt = Number(((gross * discNum) / 100).toFixed(2));
    } else {
      discountAmt = Math.min(gross, discNum);
    }
    const netGross = Math.max(0, gross - discountAmt);

    // 2. Taxes calculation (matches InvoiceBuilder.tsx exactly)
    const pId = profileId !== undefined ? profileId : formData.taxProfileId;
    if (!pId || pId === 'none' || pId === 'no_tax') {
      return {
        subtotal: gross,
        discount: discNum,
        discountType,
        discountAmount: discountAmt,
        netBase: netGross,
        taxAmount: 0,
        taxRate: 0,
        vatAmount: 0,
        ssclAmount: 0,
        totalPrice: netGross
      };
    }

    if (pId === 'custom') {
      const rate = Math.max(0, Number(customRate !== undefined ? customRate : formData.taxRate) || 0);
      if (isTaxInclusive) {
        const base = netGross / (1 + (rate / 100));
        const taxAmt = Number((netGross - base).toFixed(2));
        return {
          subtotal: gross,
          discount: discNum,
          discountType,
          discountAmount: discountAmt,
          netBase: Number(base.toFixed(2)),
          taxAmount: taxAmt,
          taxRate: rate,
          vatAmount: taxAmt,
          ssclAmount: 0,
          totalPrice: netGross
        };
      } else {
        const taxAmt = Number(((netGross * rate) / 100).toFixed(2));
        return {
          subtotal: gross,
          discount: discNum,
          discountType,
          discountAmount: discountAmt,
          netBase: netGross,
          taxAmount: taxAmt,
          taxRate: rate,
          vatAmount: taxAmt,
          ssclAmount: 0,
          totalPrice: Number((netGross + taxAmt).toFixed(2))
        };
      }
    }

    const profile = taxProfiles?.find((p: any) => p.id === pId);
    if (!profile) {
      if (formData.taxRate > 0) {
        const taxAmt = Number(((netGross * formData.taxRate) / 100).toFixed(2));
        return {
          subtotal: gross,
          discount: discNum,
          discountType,
          discountAmount: discountAmt,
          netBase: netGross,
          taxAmount: taxAmt,
          taxRate: formData.taxRate,
          vatAmount: taxAmt,
          ssclAmount: 0,
          totalPrice: Number((netGross + taxAmt).toFixed(2))
        };
      }
      return {
        subtotal: gross,
        discount: discNum,
        discountType,
        discountAmount: discountAmt,
        netBase: netGross,
        taxAmount: 0,
        taxRate: 0,
        vatAmount: 0,
        ssclAmount: 0,
        totalPrice: netGross
      };
    }

    const t1 = Number(profile.tax1_rate || 0) / 100; // SSCL rate
    const t2 = Number(profile.tax2_rate || 0) / 100; // VAT rate
    const isSsclHidden = Boolean(Number(profile.tax1_rate) > 0 && profile.tax1_show_separately === 0);
    const isVatSeparate = Boolean(Number(profile.tax2_rate) > 0 ? profile.tax2_show_separately === 1 : true);
    const isSsclSeparate = Boolean(Number(profile.tax1_rate) > 0 && profile.tax1_show_separately === 1);

    if (isTaxInclusive) {
      let baseSubtotal = netGross;
      let t1Amount = 0;
      let t2Amount = 0;

      if (isSsclHidden && isVatSeparate) {
        // Option 2: VAT separate, SSCL absorbed into supply value
        baseSubtotal = netGross / (1 + t2);
        t2Amount = netGross - baseSubtotal;
        t1Amount = 0;
      } else if (isSsclSeparate && isVatSeparate) {
        // Option 3: Both separate
        const divisor = profile.tax2_compound ? ((1 + t1) * (1 + t2)) : (1 + t1 + t2);
        baseSubtotal = netGross / divisor;
        t1Amount = baseSubtotal * t1;
        const baseForT2 = profile.tax2_compound ? (baseSubtotal + t1Amount) : baseSubtotal;
        t2Amount = baseForT2 * t2;
      } else {
        // Option 1: Both absorbed
        baseSubtotal = netGross;
        t1Amount = 0;
        t2Amount = 0;
      }

      const finalBase = Math.round(baseSubtotal * 100) / 100;
      t1Amount = Math.round(t1Amount * 100) / 100;
      t2Amount = Math.round((netGross - finalBase - t1Amount) * 100) / 100;
      const taxAmount = Number((t1Amount + t2Amount).toFixed(2));
      const effectiveRate = netGross > 0 ? Number(((taxAmount / netGross) * 100).toFixed(2)) : (Number(profile.tax2_rate) || 0);

      return {
        subtotal: gross,
        discount: discNum,
        discountType,
        discountAmount: discountAmt,
        netBase: finalBase,
        taxAmount,
        taxRate: effectiveRate,
        vatAmount: t2Amount,
        ssclAmount: t1Amount,
        totalPrice: netGross
      };
    } else {
      // Standard Exclusive: taxes added on top of discounted net gross
      const t1Amount = netGross * t1;
      const baseForT2 = profile.tax2_compound ? (netGross + t1Amount) : netGross;
      const t2Amount = baseForT2 * t2;
      const taxAmount = Number((t1Amount + t2Amount).toFixed(2));
      const effectiveRate = netGross > 0 ? Number(((taxAmount / netGross) * 100).toFixed(2)) : (Number(profile.tax2_rate) || 0);
      const totalPrice = Number((netGross + taxAmount).toFixed(2));

      return {
        subtotal: gross,
        discount: discNum,
        discountType,
        discountAmount: discountAmt,
        netBase: netGross,
        taxAmount,
        taxRate: effectiveRate,
        vatAmount: Number(t2Amount.toFixed(2)),
        ssclAmount: Number(t1Amount.toFixed(2)),
        totalPrice
      };
    }
  }, [taxProfiles, formData.taxProfileId, formData.taxRate]);

  const handleDiscountValueChange = (val: string) => {
    setFormData(prev => {
      const currentSub = calculateCurrentSubtotal(prev);
      const fin = calculateFinancials(
        currentSub,
        val,
        prev.discountType,
        prev.taxProfileId,
        prev.taxRate,
        prev.isTaxInclusive
      );
      return {
        ...prev,
        discount: val,
        discountAmount: fin.discountAmount,
        subtotal: fin.subtotal,
        taxAmount: fin.taxAmount,
        taxRate: fin.taxRate,
        vatAmount: fin.vatAmount,
        ssclAmount: fin.ssclAmount,
        totalPrice: fin.totalPrice
      };
    });
  };

  const handleDiscountTypeChange = (type: 'percent' | 'amount') => {
    setFormData(prev => {
      const currentSub = calculateCurrentSubtotal(prev);
      const fin = calculateFinancials(
        currentSub,
        prev.discount,
        type,
        prev.taxProfileId,
        prev.taxRate,
        prev.isTaxInclusive
      );
      return {
        ...prev,
        discountType: type,
        discountAmount: fin.discountAmount,
        subtotal: fin.subtotal,
        taxAmount: fin.taxAmount,
        taxRate: fin.taxRate,
        vatAmount: fin.vatAmount,
        ssclAmount: fin.ssclAmount,
        totalPrice: fin.totalPrice
      };
    });
  };

  const handleTaxInclusiveToggle = () => {
    setFormData(prev => {
      const newInclusive = !prev.isTaxInclusive;
      const currentSub = calculateCurrentSubtotal(prev);
      const fin = calculateFinancials(
        currentSub,
        prev.discount,
        prev.discountType,
        prev.taxProfileId,
        prev.taxRate,
        newInclusive
      );
      return {
        ...prev,
        isTaxInclusive: newInclusive,
        subtotal: fin.subtotal,
        discountAmount: fin.discountAmount,
        taxAmount: fin.taxAmount,
        taxRate: fin.taxRate,
        vatAmount: fin.vatAmount,
        ssclAmount: fin.ssclAmount,
        totalPrice: fin.totalPrice
      };
    });
  };

  const handleTaxProfileChange = (profileId: string) => {
    setFormData(prev => {
      const currentSub = calculateCurrentSubtotal(prev);
      const fin = calculateFinancials(
        currentSub,
        prev.discount,
        prev.discountType,
        profileId,
        prev.taxRate,
        prev.isTaxInclusive
      );
      return {
        ...prev,
        taxProfileId: profileId,
        subtotal: fin.subtotal,
        discountAmount: fin.discountAmount,
        taxAmount: fin.taxAmount,
        taxRate: fin.taxRate,
        vatAmount: fin.vatAmount,
        ssclAmount: fin.ssclAmount,
        totalPrice: fin.totalPrice
      };
    });
  };

  const handleCustomTaxRateChange = (rateVal: string) => {
    setFormData(prev => {
      const currentSub = calculateCurrentSubtotal(prev);
      const rate = Math.max(0, Number(rateVal) || 0);
      const fin = calculateFinancials(
        currentSub,
        prev.discount,
        prev.discountType,
        'custom',
        rate,
        prev.isTaxInclusive
      );
      return {
        ...prev,
        taxProfileId: 'custom',
        taxRate: rate,
        subtotal: fin.subtotal,
        discountAmount: fin.discountAmount,
        taxAmount: fin.taxAmount,
        vatAmount: fin.vatAmount,
        ssclAmount: fin.ssclAmount,
        totalPrice: fin.totalPrice
      };
    });
  };

  const handleCustomTaxAmountChange = (amtVal: string) => {
    setFormData(prev => {
      const currentSub = calculateCurrentSubtotal(prev);
      const netBase = Math.max(0, currentSub - Number(prev.discountAmount || 0));
      const taxAmount = Math.max(0, Number(amtVal) || 0);
      const rate = netBase > 0 ? Number(((taxAmount / netBase) * 100).toFixed(2)) : 0;
      const totalPrice = prev.isTaxInclusive ? netBase : Number((netBase + taxAmount).toFixed(2));
      return {
        ...prev,
        taxProfileId: 'custom',
        taxRate: rate,
        taxAmount,
        vatAmount: taxAmount,
        ssclAmount: 0,
        subtotal: currentSub,
        totalPrice
      };
    });
  };

  const handleItemChangeInOrder = (idx: number, field: string, value: any) => {
    setFormData(prev => {
      const currentItems = (prev.items && prev.items.length > 0) ? [...prev.items] : [{
        productId: 'CUSTOM-ITEM-1',
        productName: '',
        description: '',
        qty: 1,
        unitPrice: 0,
        amount: 0,
        uom: 'Nos'
      }];
      const existing = currentItems[idx] || {
        productId: `CUSTOM-ITEM-${idx + 1}`,
        productName: '',
        description: '',
        qty: 1,
        unitPrice: 0,
        amount: 0,
        uom: 'Nos'
      };
      const it = { ...existing, [field]: value };
      const q = Math.max(0, Number(field === 'qty' ? value : it.qty) || 0);
      const up = Math.max(0, Number(field === 'unitPrice' ? value : it.unitPrice) || 0);
      it.amount = Number((q * up).toFixed(2));

      // Auto-extract a neat single-line product name if user is writing description
      if (field === 'description' && value && (!it.productName || it.productName === 'Custom Machining Item' || it.productName === 'Additional Item' || it.productName === 'Order Item')) {
        const firstLine = String(value).split('\n')[0].replace(/^[•\-\*\s]+/, '').trim();
        if (firstLine) it.productName = firstLine.slice(0, 100);
      }

      currentItems[idx] = it;

      const subtotal = Number(currentItems.reduce((acc, x) => acc + (Number(x.amount) || ((Number(x.qty) || 0) * (Number(x.unitPrice) || 0))), 0).toFixed(2));
      const fin = calculateFinancials(subtotal, prev.discount, prev.discountType, prev.taxProfileId, prev.taxRate, prev.isTaxInclusive);

      const totalQty = currentItems.reduce((acc, x) => acc + (Number(x.qty) || 0), 0);
      const resolvedTitle = (!prev.productName || prev.productName === 'Custom Machining Item' || prev.productName === 'Order Item') && currentItems[0]?.productName
        ? currentItems[0].productName
        : prev.productName;

      return {
        ...prev,
        productName: resolvedTitle,
        items: currentItems,
        subtotal: fin.subtotal,
        discountAmount: fin.discountAmount,
        taxAmount: fin.taxAmount,
        taxRate: fin.taxRate,
        vatAmount: fin.vatAmount,
        ssclAmount: fin.ssclAmount,
        totalPrice: fin.totalPrice,
        qty: String(totalQty || 1),
        unitPrice: currentItems.length === 1 ? String(currentItems[0].unitPrice || 0) : prev.unitPrice
      };
    });
  };

  const handleAddItemToOrder = () => {
    setFormData(prev => {
      const currentItems = (prev.items && prev.items.length > 0) ? [...prev.items] : [{
        productId: 'CUSTOM-ITEM-1',
        productName: '',
        description: '',
        qty: 1,
        unitPrice: 0,
        amount: 0,
        uom: 'Nos'
      }];
      const newItems = [...currentItems, {
        productId: `CUSTOM-ITEM-${currentItems.length + 1}`,
        productName: '',
        description: '',
        qty: 1,
        unitPrice: 0,
        amount: 0,
        uom: 'Nos'
      }];
      return { ...prev, items: newItems };
    });
  };

  const handleRemoveItemFromOrder = (idx: number) => {
    setFormData(prev => {
      if ((prev.items || []).length <= 1) return prev;
      const newItems = prev.items.filter((_: any, i: number) => i !== idx);
      const subtotal = Number(newItems.reduce((acc: number, x: any) => acc + (Number(x.amount) || ((Number(x.qty) || 0) * (Number(x.unitPrice) || 0))), 0).toFixed(2));
      const fin = calculateFinancials(subtotal, prev.discount, prev.discountType, prev.taxProfileId, prev.taxRate, prev.isTaxInclusive);
      const totalQty = newItems.reduce((acc: number, x: any) => acc + (Number(x.qty) || 0), 0);
      return {
        ...prev,
        items: newItems,
        subtotal: fin.subtotal,
        discountAmount: fin.discountAmount,
        taxAmount: fin.taxAmount,
        taxRate: fin.taxRate,
        vatAmount: fin.vatAmount,
        ssclAmount: fin.ssclAmount,
        totalPrice: fin.totalPrice,
        qty: String(totalQty || 1),
        unitPrice: newItems.length === 1 ? String(newItems[0].unitPrice || 0) : prev.unitPrice
      };
    });
  };

  const handleCustomerSelect = (cId: string, custObj?: any) => {
    const cust = custObj || customers.find(c => c.id === cId) || leads.find(l => l.id === cId)
    if (cust) {
      const isForeign = Boolean(cust.isForeign || cust.currency === 'USD');
      setFormData(prev => ({
        ...prev,
        customerId: cust.id,
        customerName: cust.name || cust.company || '',
        customerCompany: cust.company || cust.name || '',
        currency: isForeign ? 'USD' : (cust.currency || prev.currency || 'LKR'),
        exchangeRate: isForeign ? (prev.currency === 'USD' && prev.exchangeRate > 1 ? prev.exchangeRate : 310) : (prev.currency === 'LKR' ? 1 : prev.exchangeRate),
        taxProfileId: isForeign ? 'tp_export_zero_rated' : prev.taxProfileId,
        attention: cust.attention || cust.contactPerson || (cust.company && cust.name && cust.company !== cust.name ? cust.name : prev.attention),
        customerPhone: cust.phone || prev.customerPhone,
        customerEmail: cust.email || prev.customerEmail,
        deliveryAddress: cust.address || prev.deliveryAddress
      }))
    }
  }

  const selectedProduct = useMemo(() => {
    return finishedProducts.find(p => p.id === formData.productId)
  }, [finishedProducts, formData.productId])

  const selectedQuotation = useMemo(() => {
    return availableQuotations.find(q => String(q.id) === String(formData.quoteId));
  }, [availableQuotations, formData.quoteId]);

  const availableStock = Number(selectedProduct?.quantity || 0)
  const requestedQty = Number(formData.qty) || 1
  const hasShortage = formData.orderSource === 'ready_made' && requestedQty > availableStock

  // Duplicate PO verification: Check if Customer PO is already used on another Sales Order
  const duplicatePoOrder = useMemo(() => {
    const po = formData.customerPoNo?.trim();
    if (!po) return null;
    const poUpper = po.toUpperCase();
    if (['PO PENDING', 'WITHOUT PO', 'N/A', '-'].includes(poUpper)) return null;

    return (orders || []).find((ord: any) => {
      if (editingOrder && (ord.id === editingOrder.id || ord.orderNo === editingOrder.orderNo)) return false;
      if (!ord.customerPoNo) return false;
      const ordPo = String(ord.customerPoNo).trim();
      const ordPoUpper = ordPo.toUpperCase();
      if (['PO PENDING', 'WITHOUT PO', 'N/A', '-'].includes(ordPoUpper)) return false;
      return ordPo.toLowerCase() === po.toLowerCase();
    });
  }, [formData.customerPoNo, editingOrder, orders]);

  const handleSaveOrder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (editingOrder && !canEditOrder) {
      toast('Permission denied: Sales order changes require Admin approval.', 'error')
      return
    }
    const resolvedProductName = formData.productName || (formData.items && formData.items.length > 0 ? (formData.items[0].description?.split('\n')[0] || formData.items[0].productName) : '');
    if (!resolvedProductName || !formData.customerName) {
      toast('Please enter customer and order details', 'error');
      return;
    }
    if (duplicatePoOrder) {
      toast(`Note: Customer PO #${formData.customerPoNo?.trim()} is also linked to Sales Order #${duplicatePoOrder.orderNo}.`, 'info');
    }
    setSubmitting(true)

    // Build items list
    let itemsList: any[] = [];
    if ((formData.orderSource === 'from_quote' || formData.orderSource === 'custom_job' || formData.orderSource === 'ready_made') && formData.items && formData.items.length > 0) {
      itemsList = formData.items.map((it: any, idx: number) => {
        const q = Math.max(0, Number(it.qty) || 1);
        const up = Math.max(0, Number(it.unitPrice) || 0);
        return {
          ...it,
          productId: it.productId || `ITEM-${idx + 1}`,
          productName: it.productName || it.description || resolvedProductName || 'Order Item',
          description: it.description || it.productName || resolvedProductName,
          qty: q,
          unitPrice: up,
          amount: Number((q * up).toFixed(2)),
          uom: it.uom || 'Nos'
        };
      });
    } else if (formData.orderSource === 'ready_made') {
      const q = Math.max(1, Number(formData.qty) || 1);
      const up = Math.max(0, Number(formData.unitPrice) || 0);
      itemsList = [{
        productId: formData.productId,
        productName: formData.productName || resolvedProductName,
        productSku: formData.productSku,
        description: formData.productName || resolvedProductName,
        qty: q,
        unitPrice: up,
        amount: Number((q * up).toFixed(2)),
        uom: selectedProduct?.uom || 'Nos'
      }];
    } else {
      const q = Math.max(1, Number(formData.qty) || 1);
      const up = Math.max(0, Number(formData.unitPrice) || 0);
      itemsList = [{
        productId: 'CUSTOM-JOB',
        productName: formData.productName || resolvedProductName,
        productSku: formData.productSku,
        description: formData.description || formData.productName || resolvedProductName,
        qty: q,
        unitPrice: up,
        amount: Number((q * up).toFixed(2)),
        uom: formData.uom || 'Nos'
      }];
    }

    const itemSum = Number(itemsList.reduce((acc, it) => acc + (Number(it.amount) || ((Number(it.qty) || 1) * (Number(it.unitPrice) || 0))), 0).toFixed(2));

    const grossSubtotal = (formData.orderSource === 'custom_job' || formData.orderSource === 'from_quote' || formData.orderSource === 'ready_made')
      ? (itemSum > 0 ? itemSum : (Number(formData.subtotal) || 0))
      : (Number(formData.subtotal) || itemSum);

    const financials = calculateFinancials(
      grossSubtotal,
      formData.discount,
      formData.discountType || 'percent',
      formData.taxProfileId,
      formData.taxRate,
      formData.isTaxInclusive
    );

    const finalSubtotal = financials.subtotal;
    const finalDiscount = financials.discount;
    const finalDiscountType = financials.discountType;
    const finalDiscountAmount = financials.discountAmount;
    const finalTaxAmount = financials.taxAmount;
    const finalTaxRate = financials.taxRate;
    const finalVatAmount = financials.vatAmount;
    const finalSsclAmount = financials.ssclAmount;
    const finalTotalPrice = financials.totalPrice;

    const stockStatus = formData.orderSource === 'ready_made'
      ? (hasShortage ? `Shortage (${requestedQty - availableStock} req)` : 'In Stock')
      : (formData.orderSource === 'from_quote' ? 'Quoted Spec' : 'Custom Production');

    const rawOrderNo = (formData.orderNo || '').trim();
    const cleanOrderNo = /^SO-20\d{2}-/i.test(rawOrderNo)
      ? rawOrderNo.replace(/^SO-20(\d{2})-/i, 'SO-$1-')
      : rawOrderNo;

    const totalQty = (formData.orderSource === 'from_quote' || formData.orderSource === 'custom_job') && itemsList.length > 0
      ? itemsList.reduce((sum, it) => sum + (Number(it.qty) || 1), 0)
      : (Number(formData.qty) || 1);

    const primaryUnitPrice = itemsList.length === 1
      ? Number(itemsList[0].unitPrice)
      : (totalQty > 0 ? Number((finalSubtotal / totalQty).toFixed(2)) : (Number(formData.unitPrice) || 0));

    const orderStatus = editingOrder
      ? formData.status
      : (formData.orderSource === 'custom_job' || (!formData.quoteId && !formData.quotationNo) ? 'Pending Approval' : (formData.status || 'Pending Approval'));

    const payload = {
      ...formData,
      status: orderStatus,
      productName: resolvedProductName,
      orderNo: cleanOrderNo || formData.orderNo,
      orderSource: formData.orderSource,
      jobCategory: formData.jobCategory || 'standard',
      items: itemsList,
      qty: totalQty,
      unitPrice: primaryUnitPrice,
      subtotal: finalSubtotal,
      discount: finalDiscount,
      discountType: finalDiscountType,
      discountAmount: finalDiscountAmount,
      isTaxInclusive: formData.isTaxInclusive ? 1 : 0,
      vatAmount: finalVatAmount,
      ssclAmount: finalSsclAmount,
      taxAmount: finalTaxAmount,
      taxRate: finalTaxRate,
      taxProfileId: formData.taxProfileId || null,
      currency: formData.currency || 'LKR',
      exchangeRate: Number(formData.exchangeRate) || 1,
      totalPrice: finalTotalPrice,
      stockStatus,
      attention: formData.attention || null,
      quoteId: formData.quoteId || null,
      quotationNo: formData.quotationNo || null,
      deliveryAddress: formData.deliveryAddress || null,
      customerPoNo: formData.customerPoNo?.trim() || (formData.customerPoAttachment ? 'PO-ATTACHED' : null),
      customerPoDate: formData.customerPoDate || null,
      customerPoAttachment: formData.customerPoAttachment || null,
      updatedBy: user?.name || user?.username || 'Sales Executive'
    };

    try {
      if (editingOrder) {
        await updateFinishedGoodsOrder(editingOrder.id, payload)
      } else {
        await createFinishedGoodsOrder(payload)
      }
      invalidateDataCache('fgo');
      invalidateDataCache('quotations');
      refetch()
      setShowOrderModal(false)
      toast(editingOrder ? 'Sales order updated successfully!' : (orderStatus === 'Pending Approval' ? 'Sales order submitted! Status set to Pending Approval.' : 'Sales order created successfully!'), 'success')
    } catch (err: any) {
      console.error(err)
      toast(err?.message || 'Failed to save sales order', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleOpenCancelOrderModal = (order: any) => {
    setCancelOrderTarget(order);
    setCancellationReason('Customer Default / Refused Advance');
    setCancellationNotes('');
    setRatingMode('penalty_minus_one');

    const cust = customers.find((c: any) => c.id === order.customerId || c.company === order.customerName || c.name === order.customerName);
    const currentRate = cust?.rating || 0;
    const targetRate = currentRate > 1 ? (currentRate - 1) : 1;
    setCustomRatingValue(targetRate);
  };

  const handleConfirmCancelOrder = async () => {
    if (!cancelOrderTarget) return;

    const cust = customers.find((c: any) => c.id === cancelOrderTarget.customerId || c.company === cancelOrderTarget.customerName || c.name === cancelOrderTarget.customerName);
    const currentRate = cust?.rating || 0;

    let calculatedNewRating = currentRate;
    let applyPenalty = true;

    if (ratingMode === 'penalty_minus_one') {
      calculatedNewRating = currentRate > 1 ? (currentRate - 1) : 1;
      applyPenalty = true;
    } else if (ratingMode === 'penalty_poor') {
      calculatedNewRating = 1;
      applyPenalty = true;
    } else if (ratingMode === 'custom') {
      calculatedNewRating = customRatingValue;
      applyPenalty = false;
    } else if (ratingMode === 'no_penalty') {
      calculatedNewRating = currentRate;
      applyPenalty = false;
    }

    setSubmittingCancel(true);
    try {
      const res = await cancelFinishedGoodsOrder(cancelOrderTarget.id || cancelOrderTarget.orderNo, {
        cancellationReason,
        notes: cancellationNotes.trim() || undefined,
        applyPenalty,
        newRating: calculatedNewRating,
        cancelledBy: user?.name || user?.username || 'User'
      });

      toast(
        `Sales Order ${cancelOrderTarget.orderNo || cancelOrderTarget.id} cancelled. Customer rating updated to ${res.newRating !== null ? `${res.newRating}★` : 'unchanged'}.`,
        'success'
      );
      setCancelOrderTarget(null);
      refetch();
      if (refetchCustomers) refetchCustomers();
    } catch (err: any) {
      console.error(err);
      toast(err.message || 'Failed to cancel sales order', 'error');
    } finally {
      setSubmittingCancel(false);
    }
  };

  const [dispatchConfirmed, setDispatchConfirmed] = useState(false);

  const handleOpenDispatchModal = async (order: any) => {
    const confirmed = await showConfirm(
      `Are you sure you want to dispatch Sales Order #${order.orderNo || order.id}?`
    );
    if (!confirmed) return;
    setDispatchConfirmed(false);
    // Check if customer PO is pending
    if (isOrderPoPending(order)) {
      // Trigger notification to sales team / quotation creator
      fetch(`${import.meta.env.VITE_API_URL || '/api'}/finished-goods-orders/${order.id}/notify-po-pending`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attemptedBy: user?.name || user?.username || 'Store Keeper',
          customerName: order.customerName || order.customerCompany,
          orderNo: order.orderNo,
          quoteNo: order.quotationNo,
          quoteId: order.quoteId
        })
      })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          toast(`Customer PO is PENDING! Notification sent to ${data.notifiedUser || 'Sales Team'} to record PO.`, 'warning');
        }
      })
      .catch(err => {
        console.warn('Failed to send PO pending dispatch notification:', err);
      });

      if (!isAdmin) {
        toast(`Customer PO is Pending! You cannot dispatch this order until the Sales Team records the official Customer PO. A notification has been sent to them.`, 'error');
        return;
      } else {
        toast('Admin Override: Dispatching order with PO Pending status.', 'info');
      }
    }

    const totalOrderQty = Math.max(1, Number(order.qty || 1))
    const prevDispatched = Number(order.dispatchedQty || (order.isDispatched ? totalOrderQty : 0))
    const remainingToDispatch = Math.max(0, totalOrderQty - prevDispatched)

    let parsedItems: any[] = []
    if (order.items) {
      try {
        parsedItems = typeof order.items === 'string' ? JSON.parse(order.items) : order.items
      } catch (e) {
        parsedItems = []
      }
    }

    let pastDispatches: any[] = [];
    try {
      pastDispatches = typeof order.dispatches === 'string' ? JSON.parse(order.dispatches || '[]') : (order.dispatches || []);
    } catch (e) {
      pastDispatches = [];
    }

    const initialDispatchItems = Array.isArray(parsedItems) && parsedItems.length > 0
      ? parsedItems.map((it: any, itIdx: number) => {
          const itTotalQty = Math.max(1, Number(it.qty || 1));
          // Calculate cumulative qty already dispatched across all past dispatches for this item
          let alreadyDispatched = 0;
          for (const dp of pastDispatches) {
            let dpItems = dp.items;
            if (typeof dpItems === 'string') {
              try { dpItems = JSON.parse(dpItems); } catch (e) { dpItems = []; }
            }
            if (Array.isArray(dpItems)) {
              const matched = dpItems.find((dpi: any) => {
                if (it.id && dpi.id && it.id === dpi.id) return true;
                if (it.description && dpi.description) {
                  return it.description.trim() === dpi.description.trim();
                }
                return (
                  (it.productId && dpi.productId && it.productId === dpi.productId) ||
                  (it.inventoryId && dpi.inventoryId && it.inventoryId === dpi.inventoryId)
                );
              });
              if (matched) {
                alreadyDispatched += Number(matched.qty || matched.dispatchQty || 0);
              }
            }
          }
          if (alreadyDispatched === 0 && parsedItems.length === 1 && prevDispatched > 0) {
            alreadyDispatched = prevDispatched;
          }

          const remainingForItem = Math.max(0, itTotalQty - alreadyDispatched);

          return {
            ...it,
            totalQty: itTotalQty,
            alreadyDispatched,
            remainingQty: remainingForItem,
            dispatchQty: remainingForItem
          };
        })
      : [];

    const sumRemaining = initialDispatchItems.reduce((acc: number, it: any) => acc + (it.remainingQty || 0), 0);
    const defaultBatchQty = sumRemaining > 0 ? sumRemaining : (remainingToDispatch > 0 ? remainingToDispatch : 1);

    setDispatchModalOrder(order)
    setDispatchForm({
      dispatchQty: defaultBatchQty,
      carrier: order.carrier || 'REX Transport',
      vehicleNo: order.vehicleNo || '',
      driverName: order.driverName || '',
      destination: order.deliveryAddress || '',
      reason: `Finished Goods Delivery for Order ${order.orderNo}`,
      notes: order.notes || '',
      dispatchItems: initialDispatchItems
    })
  }

  const handleConfirmDispatch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!dispatchModalOrder) return
    setSubmitting(true)
    try {
      const res = await dispatchFinishedGoodsOrder(dispatchModalOrder.id, dispatchForm)
      if (res && res.error) throw new Error(res.error)

      toast(`Order ${dispatchModalOrder.orderNo} dispatched! Gate Pass ${res.gatePassId || ''} created.`, 'success')
      refetch()
      refetchInventory()
      if (onRefreshProducts) onRefreshProducts()

      if (res.gatePass) {
        setPrintGatePass(res.gatePass)
      }
      setDispatchModalOrder(null)
    } catch (err: any) {
      toast(err?.message || 'Failed to dispatch order', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleViewGatePass = async (order: any, specificGpId?: string) => {
    const gpId = specificGpId || order.gatePassId || order.gatePassNo
    if (!gpId) {
      toast('No Gate Pass record found for this order', 'warning')
      return
    }
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/gate-passes/${gpId}`)
      if (!res.ok) {
        if (res.status === 404) {
          toast(`Gate Pass "${gpId}" was deleted. Restoring order dispatch balance...`, 'info')
          try {
            await fetch(`${import.meta.env.VITE_API_URL || '/api'}/finished-goods-orders/${order.id}/reconcile-dispatches`, {
              method: 'POST'
            })
            await refetch()
            if (refetchInventory) refetchInventory()
            toast(`Order #${order.orderNo || order.id} balance successfully restored! Remaining items are now ready to dispatch.`, 'success')
          } catch (recErr) {
            console.error('Failed to auto-reconcile deleted gate pass:', recErr)
          }
          return
        }
        throw new Error('Gate Pass record not found')
      }
      const gp = await res.json()
      setPrintGatePass(gp)
    } catch (err: any) {
      toast(err?.message || 'Failed to load Gate Pass', 'error')
    }
  }

  const [workOrdersList, setWorkOrdersList] = useState<any[]>([])

  const loadWorkOrders = useCallback(async () => {
    try {
      const wos = await fetchWorkOrders()
      setWorkOrdersList(Array.isArray(wos) ? wos : [])
    } catch (e) {}
  }, [])

  useEffect(() => {
    loadWorkOrders()
  }, [loadWorkOrders])

  const resolveOrderLineItems = (order: any, rawOrderItems: any[]) => {
    const orderTotalQty = Math.max(1, Number(order?.qty || 0));

    // 1. From passed rawOrderItems
    if (Array.isArray(rawOrderItems) && rawOrderItems.length > 0) {
      const mapped = rawOrderItems.map((it: any) => ({
        description: it.description || it.productName || it.name || order.productName || 'Order Item',
        qty: Number(it.qty) || 1,
        uom: it.uom || 'Nos'
      }));
      if (mapped.length === 1 && orderTotalQty > 1) {
        mapped[0].qty = orderTotalQty;
      }
      return mapped;
    }
    // 2. From order.items (the exact items stored on the Sales Order)
    if (order.items) {
      let oItems: any[] = [];
      try { oItems = typeof order.items === 'string' ? JSON.parse(order.items) : order.items; } catch {}
      if (Array.isArray(oItems) && oItems.length > 0) {
        const mapped = oItems.map((it: any) => ({
          description: it.description || it.productName || it.name || order.productName || 'Order Item',
          qty: Number(it.qty) || 1,
          uom: it.uom || 'Nos'
        }));
        if (mapped.length === 1 && orderTotalQty > 1) {
          mapped[0].qty = orderTotalQty;
        }
        return mapped;
      }
    }
    // 3. Fallback ONLY if order has no items at all and is linked to quotation
    const quoteRef = order.quoteId || order.quotationNo;
    const linkedQ = (rawQuotations || []).find((q: any) =>
      (quoteRef && (String(q.id) === String(quoteRef) || String(q.quotationNo) === String(quoteRef))) ||
      (order.orderNo && q.orderNo && String(q.orderNo) === String(order.orderNo))
    );
    if (linkedQ) {
      let parsed: any = {};
      try { parsed = typeof linkedQ.data === 'string' ? JSON.parse(linkedQ.data) : (linkedQ.data || {}) } catch {}
      if (Array.isArray(parsed.custItems) && parsed.custItems.length > 0) {
        const mapped = parsed.custItems.map((ci: any) => ({
          description: ci.desc || ci.description || ci.name || 'Quoted Item',
          qty: Number(ci.qty) || 1,
          uom: 'Nos'
        }));
        if (mapped.length === 1 && orderTotalQty > 1) {
          mapped[0].qty = orderTotalQty;
        }
        return mapped;
      }
    }
    return [{
      description: order.productName || 'Precision Machined Component as per given instruction',
      qty: orderTotalQty || 1,
      uom: 'Nos'
    }];
  };

  const openCreateWorkOrderPrompt = (order: any, rawItems: any[]) => {
    try {
      if (order.status === 'Pending Advance Approval' || order.status === 'Pending Approval') {
        toast(`Sales Order #${order.orderNo} is currently "Pending Approval". Production Work Order cannot be issued until Finance / Management approves the order.`, 'warning');
        return;
      }

      // Check if customer registration requires advance payment
      const cust = customers.find((c: any) => c.id === order.customerId || (c.company && order.customerName && c.company.toLowerCase() === order.customerName.toLowerCase()) || (c.name && order.customerName && c.name.toLowerCase() === order.customerName.toLowerCase())) ||
                   leads.find((l: any) => l.id === order.customerId || (l.company && order.customerName && l.company.toLowerCase() === order.customerName.toLowerCase()) || (l.name && order.customerName && l.name.toLowerCase() === order.customerName.toLowerCase()));

      const customerRequiresAdvance = Boolean(cust && (cust.requiresAdvance === true || cust.requiresAdvance === 1));

      if (customerRequiresAdvance) {
        const hasApprovedWaiver = order.status === 'Confirmed' && order.notes && order.notes.includes('Advance Waiver Approved');

        const hasAdvancePaid = (allInvoices || []).some((inv: any) => 
          (inv.isProforma || inv.invoiceType === 'proforma' || String(inv.id || inv.invoiceNo || '').startsWith('PI-')) &&
          (Number(inv.paidAmount || 0) > 0 || inv.status === 'paid' || inv.status === 'partially_paid') &&
          (
            (inv.orderId && String(inv.orderId) === String(order.id)) ||
            (inv.orderNo && String(inv.orderNo) === String(order.orderNo)) ||
            (order.quoteId && inv.quotationId && String(inv.quotationId) === String(order.quoteId)) ||
            (order.quotationNo && inv.quotationNo && String(inv.quotationNo) === String(order.quotationNo)) ||
            (inv.customerId && String(inv.customerId) === String(order.customerId))
          )
        );

        if (!hasAdvancePaid && !hasApprovedWaiver) {
          toast(`Customer "${order.customerName}" requires advance payment. An advance payment record must be entered in Finance (Receivables) before issuing a Work Order, or obtain Finance Approval.`, 'warning');
          return;
        }
      }

      const resolvedItems = resolveOrderLineItems(order, rawItems);
      setCreateWoModalOrder(order);
      setCreateWoModalItems(resolvedItems);
      setCreateWoJobTitle(`WO: ${order.orderNo} - ${order.customerName}`);
      setCreateWoPriority('Normal');
      setCreateWoNotes(order.notes || '');
      setCreateWoRouting('Direct Production');
    } catch (err: any) {
      toast(err?.message || 'Error preparing Work Order', 'error');
    }
  };

  const submitCreateWorkOrder = async () => {
    if (!createWoModalOrder) return;
    setCreateWoSubmitting(true);
    try {
      const order = createWoModalOrder;
      const jobQty = Math.max(1, Number(order.qty) || (createWoModalItems.reduce((acc, it) => acc + (Number(it.qty) || 1), 0)) || 1);

      const compName = order.customerCompany || order.customerName || 'Customer';
      const woData = {
        title: createWoJobTitle || `WO: ${order.orderNo} - ${compName}`,
        customerId: order.customerId || null,
        customer: compName,
        customerCompany: compName,
        customerPoNo: order.customerPoNo || null,
        salesOrderNo: order.orderNo,
        orderNo: `WO-${order.orderNo}`,
        sourceQuoteId: order.quoteId || null,
        priority: createWoPriority || 'Normal',
        jobQty,
        routingType: createWoRouting === 'Design Department' ? 'planning' : 'direct_workshop',
        notes: createWoNotes || '',
        operations: [
          {
            operationName: 'Precision Fabrication & Machining',
            plannedHours: 2,
            hourlyLaborRate: 750,
            hourlyMachineRate: 1200
          }
        ],
        bom: (createWoModalItems && createWoModalItems.length > 0) ? createWoModalItems.map((it: any) => ({
          material: it.description || it.productName || order.productName,
          qty: Number(it.qty) || 1,
          unit: it.uom || 'Nos',
          unitCost: 0,
          notes: it.description || `Line item for ${order.orderNo}`
        })) : [
          {
            material: order.productName || 'Order Material',
            qty: jobQty,
            unit: 'Nos',
            unitCost: 0,
            notes: `For Sales Order ${order.orderNo}`
          }
        ]
      };

      const res = await createWorkOrder(woData);
      if (res && (res.error || !res.success)) {
        if (res.error === 'DUPLICATE') {
          toast(`A Work Order already exists (${res.existingId || ''}) for ${order.orderNo}!`, 'warning');
        } else {
          toast(res.error || res.message || 'Failed to create Work Order', 'error');
        }
        return;
      }

      try {
        await updateFinishedGoodsOrder(order.id, { status: 'In Production' });
      } catch (e) {}

      toast(`Work Order successfully created for Sales Order ${order.orderNo}!`, 'success');
      setCreateWoModalOrder(null);
      await loadWorkOrders();
      refetch();
    } catch (err: any) {
      toast(err?.message || 'Failed to create Work Order', 'error');
    } finally {
      setCreateWoSubmitting(false);
    }
  };

  const handleCreateWorkOrder = async (order: any, orderItems: any[]) => {
    try {
      if (order.status === 'Pending Advance Approval' || order.status === 'Pending Approval') {
        toast(`Sales Order #${order.orderNo} is currently "Pending Approval". Production Work Order cannot be issued until Finance / Management approves the order.`, 'warning');
        return;
      }

      // Check if customer registration requires advance payment
      const cust = customers.find((c: any) => c.id === order.customerId || (c.company && order.customerName && c.company.toLowerCase() === order.customerName.toLowerCase()) || (c.name && order.customerName && c.name.toLowerCase() === order.customerName.toLowerCase())) ||
                   leads.find((l: any) => l.id === order.customerId || (l.company && order.customerName && l.company.toLowerCase() === order.customerName.toLowerCase()) || (l.name && order.customerName && l.name.toLowerCase() === order.customerName.toLowerCase()));

      const customerRequiresAdvance = Boolean(cust && (cust.requiresAdvance === true || cust.requiresAdvance === 1));

      if (customerRequiresAdvance) {
        const hasApprovedWaiver = order.status === 'Confirmed' && order.notes && order.notes.includes('Advance Waiver Approved');

        const hasAdvancePaid = (allInvoices || []).some((inv: any) => 
          (inv.isProforma || inv.invoiceType === 'proforma' || String(inv.id || inv.invoiceNo || '').startsWith('PI-')) &&
          (Number(inv.paidAmount || 0) > 0 || inv.status === 'paid' || inv.status === 'partially_paid') &&
          (
            (inv.orderId && String(inv.orderId) === String(order.id)) ||
            (inv.orderNo && String(inv.orderNo) === String(order.orderNo)) ||
            (order.quoteId && inv.quotationId && String(inv.quotationId) === String(order.quoteId)) ||
            (order.quotationNo && inv.quotationNo && String(inv.quotationNo) === String(order.quotationNo)) ||
            (inv.customerId && String(inv.customerId) === String(order.customerId))
          )
        );

        if (!hasAdvancePaid && !hasApprovedWaiver) {
          toast(`Customer "${order.customerName}" requires advance payment. An advance payment record must be entered in Finance (Receivables) before issuing a Work Order, or obtain Finance Approval.`, 'warning');
          return;
        }
      }

      const jobQty = Math.max(1, Number(order.qty) || 1)
      const compName = order.customerCompany || order.customerName || 'Customer';
      const woData = {
        title: `WO: ${order.orderNo} - ${compName}`,
        customerId: order.customerId || null,
        customer: compName,
        customerCompany: compName,
        customerPoNo: order.customerPoNo || null,
        salesOrderNo: order.orderNo,
        orderNo: `WO-${order.orderNo}`,
        sourceQuoteId: order.quoteId || null,
        priority: 'Medium',
        jobQty,
        operations: [
          {
            operationName: 'Precision Fabrication & Machining',
            plannedHours: 2,
            hourlyLaborRate: 750,
            hourlyMachineRate: 1200
          }
        ],
        bom: (orderItems && orderItems.length > 0) ? orderItems.map((it: any) => ({
          material: it.description || it.productName || order.productName,
          qty: (orderItems.length === 1 && jobQty > 1 ? jobQty : (Number(it.qty) || 1)),
          unit: it.uom || 'pcs',
          unitCost: Number(it.unitPrice) || 0,
          notes: `Line item for ${order.orderNo}`
        })) : [
          {
            material: order.productName || 'Order Material',
            qty: jobQty,
            unit: 'pcs',
            unitCost: Number(order.unitPrice) || 0,
            notes: `For Sales Order ${order.orderNo}`
          }
        ]
      }

      const res = await createWorkOrder(woData)
      if (res && (res.error || !res.success)) {
        if (res.error === 'DUPLICATE') {
          toast(`A Work Order already exists (${res.existingId || ''}) for ${order.orderNo}!`, 'warning')
        } else {
          toast(res.error || res.message || 'Failed to create Work Order', 'error')
        }
        return
      }

      try {
        await updateFinishedGoodsOrder(order.id, { status: 'In Production' })
      } catch (e) {}

      toast(`Work Order successfully created for Sales Order ${order.orderNo}!`, 'success')
      await loadWorkOrders()
      refetch()
    } catch (err: any) {
      toast(err?.message || 'Failed to create Work Order', 'error')
    }
  }

  const handleDeleteOrder = async () => {
    if (!deleteTarget) return
    setSubmitting(true)
    try {
      await deleteFinishedGoodsOrder(deleteTarget.id || deleteTarget.orderNo)
      refetch()
      toast(`Sales Order ${deleteTarget.orderNo || deleteTarget.id} deleted successfully!`, 'success')
      setDeleteTarget(null)
    } catch (err: any) {
      console.error(err)
      toast(err?.message || 'Failed to delete sales order', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  // Customer Filter Options (derived from unique customers across all sales orders)
  const customerFilterOptions = useMemo(() => {
    const map = new Map<string, { key: string; name: string; count: number }>();
    orders.forEach((o: any) => {
      const name = (o.customerCompany || o.customerName || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { key: name, name, count: 0 });
      }
      map.get(key)!.count += 1;
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [orders]);

  // Date Filter evaluation helper
  const matchesDateFilter = (ordDate: string, preset: string, from: string, to: string): boolean => {
    if (preset === 'all' && !from && !to) return true;
    if (!ordDate) return false;

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    if (preset === 'today') {
      return ordDate === todayStr;
    }

    if (preset === 'yesterday') {
      const yest = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      return ordDate === yest;
    }

    if (preset === 'this_week') {
      const day = now.getDay();
      const diffToMonday = (day === 0 ? -6 : 1) - day;
      const monday = new Date(now);
      monday.setDate(now.getDate() + diffToMonday);
      const mondayStr = monday.toISOString().slice(0, 10);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      const sundayStr = sunday.toISOString().slice(0, 10);
      return ordDate >= mondayStr && ordDate <= sundayStr;
    }

    if (preset === 'last_7_days') {
      const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
      return ordDate >= sevenDaysAgo && ordDate <= todayStr;
    }

    if (preset === 'this_month') {
      const monthPrefix = now.toISOString().slice(0, 7);
      return ordDate.startsWith(monthPrefix);
    }

    if (preset === 'last_month') {
      const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastMonthPrefix = lastMonth.toISOString().slice(0, 7);
      return ordDate.startsWith(lastMonthPrefix);
    }

    if (preset === 'this_year') {
      const yearPrefix = String(now.getFullYear());
      return ordDate.startsWith(yearPrefix);
    }

    if (preset === 'custom' || from || to) {
      if (from && ordDate < from) return false;
      if (to && ordDate > to) return false;
      return true;
    }

    return true;
  };

  // Filtered Orders with search, status, customer, date preset, custom range, and PO status
  const getOrderTypeCategory = (ord: any): 'rework' | 'service' | 'standard' => {
    if (Boolean(ord.isRework) || /^SO-RE-/i.test(String(ord.orderNo || ''))) return 'rework';
    if (
      Boolean(ord.serviceJobId || ord.serviceJobNo || ord.isServiceOrder) ||
      /^SO-SER-/i.test(String(ord.orderNo || '')) ||
      String(ord.orderType || '').toLowerCase().includes('service')
    ) {
      return 'service';
    }
    return 'standard';
  };

  const orderTypeCounts = useMemo(() => {
    const counts = { all: orders.length, standard: 0, rework: 0, service: 0 };
    orders.forEach(ord => {
      counts[getOrderTypeCategory(ord)] += 1;
    });
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter(ord => {
      if (orderTypeTab !== 'all' && getOrderTypeCategory(ord) !== orderTypeTab) {
        return false;
      }
      const q = search.trim().toLowerCase();
      const matchesSearch = !q || (
        (ord.orderNo && ord.orderNo.toLowerCase().includes(q)) ||
        (ord.id && String(ord.id).toLowerCase().includes(q)) ||
        (ord.quotationNo && ord.quotationNo.toLowerCase().includes(q)) ||
        (ord.gatePassNo && ord.gatePassNo.toLowerCase().includes(q)) ||
        (ord.invoiceNo && ord.invoiceNo.toLowerCase().includes(q)) ||
        (ord.productName && ord.productName.toLowerCase().includes(q)) ||
        (ord.productSku && ord.productSku.toLowerCase().includes(q)) ||
        (ord.customerName && ord.customerName.toLowerCase().includes(q)) ||
        (ord.customerCompany && ord.customerCompany.toLowerCase().includes(q)) ||
        (ord.attention && ord.attention.toLowerCase().includes(q)) ||
        (ord.customerPhone && ord.customerPhone.toLowerCase().includes(q)) ||
        (ord.customerPoNo && ord.customerPoNo.toLowerCase().includes(q)) ||
        (ord.notes && ord.notes.toLowerCase().includes(q))
      );

  const isOrderNotFullyDispatched = (ord: any): boolean => {
    const st = String(ord.status || '').trim().toLowerCase();
    if (ord.isDispatched || st === 'dispatched' || st === 'completed' || st === 'cancelled') return false;
    const totalQty = Number(ord.qty || 0);
    const dispQty = Number(ord.dispatchedQty || 0);
    if (totalQty > 0 && dispQty >= totalQty) return false;
    return true;
  };

  const matchesStatus =
    statusFilter === 'all'
      ? true
      : statusFilter === 'not_fully_dispatched'
      ? isOrderNotFullyDispatched(ord)
      : statusFilter === 'Dispatched'
      ? (ord.status === 'Dispatched' || Boolean(ord.isDispatched))
      : ord.status === statusFilter;

      // Customer filter
      let matchesCustomer = true;
      if (customerFilter !== 'all') {
        const cTarget = customerFilter.trim().toLowerCase();
        const ordCustComp = String(ord.customerCompany || '').trim().toLowerCase();
        const ordCustName = String(ord.customerName || '').trim().toLowerCase();
        const ordCustId = String(ord.customerId || '').trim().toLowerCase();
        matchesCustomer = ordCustComp === cTarget || ordCustName === cTarget || ordCustId === cTarget;
      }

      // PO filter
      let matchesPoFilter = true;
      if (poFilter !== 'all') {
        const isPending = isOrderPoPending(ord);
        const isWithout = ord.customerPoNo === 'WITHOUT PO';
        const hasRealPo = Boolean(ord.customerPoNo && !isPending && !isWithout && ord.customerPoNo !== 'N/A' && ord.customerPoNo !== '-');

        if (poFilter === 'received') matchesPoFilter = hasRealPo;
        else if (poFilter === 'pending') matchesPoFilter = isPending;
        else if (poFilter === 'without_po') matchesPoFilter = isWithout;
      }

      // Date filter
      const ordDateStr = String(ord.orderDate || ord.createdAt || '').slice(0, 10);
      const matchesDate = matchesDateFilter(ordDateStr, dateRangePreset, customFromDate, customToDate);

      return matchesSearch && matchesStatus && matchesCustomer && matchesPoFilter && matchesDate;
    });
  }, [orders, orderTypeTab, search, statusFilter, customerFilter, poFilter, dateRangePreset, customFromDate, customToDate]);

  const isAnyFilterActive = Boolean(
    statusFilter !== 'all' ||
    customerFilter !== 'all' ||
    poFilter !== 'all' ||
    dateRangePreset !== 'all' ||
    customFromDate ||
    customToDate ||
    search.trim()
  );

  const handleResetFilters = () => {
    setStatusFilter('all');
    setCustomerFilter('all');
    setPoFilter('all');
    setDateRangePreset('all');
    setCustomFromDate('');
    setCustomToDate('');
    setSearch('');
  };

  
  // Pre-indexed lookup maps for ultra-fast O(1) row rendering
  const inventoryProductMap = useMemo(() => {
    const map = new Map<string, any>();
    finishedProducts.forEach((p: any) => {
      if (p.id) map.set(p.id, p);
    });
    return map;
  }, [finishedProducts]);

  const workOrdersByOrderNo = useMemo(() => {
    const map = new Map<string, any>();
    // First pass: fallback keys only for WOs without an explicit salesOrderNo
    workOrdersList.forEach((w: any) => {
      if (!w.salesOrderNo) {
        if (w.orderNo) map.set(w.orderNo, w);
        if (w.sourceQuoteId) map.set(String(w.sourceQuoteId), w);
      }
    });
    // Second pass: explicit salesOrderNo always takes precedence
    workOrdersList.forEach((w: any) => {
      if (w.salesOrderNo) {
        map.set(w.salesOrderNo, w);
      }
    });
    return map;
  }, [workOrdersList]);

  const { proformaInvoicesMap, taxInvoicesMap } = useMemo(() => {
    const proformas = new Map<string, any>();
    const taxInvs = new Map<string, any>();

    allInvoices.forEach((inv: any) => {
      const isProf = Boolean(inv.isProforma || inv.invoiceType === 'proforma' || inv.status === 'proforma' || inv.invoiceNo?.startsWith('PI-') || inv.id?.startsWith('PI-'));
      const targetMap = isProf ? proformas : taxInvs;

      if (inv.orderNo) targetMap.set(String(inv.orderNo), inv);
      if (inv.orderId) targetMap.set(String(inv.orderId), inv);
      if (inv.quotationNo) targetMap.set(String(inv.quotationNo), inv);
      if (inv.id) targetMap.set(String(inv.id), inv);
      if (inv.invoiceNo) targetMap.set(String(inv.invoiceNo), inv);
    });

    return { proformaInvoicesMap: proformas, taxInvoicesMap: taxInvs };
  }, [allInvoices]);

  const receiptsByOrderNoMap = useMemo(() => {
    const map = new Map<string, any[]>();
    paymentReceiptsList.forEach((r: any) => {
      const keys = [r.orderNo, r.quotationNo, r.orderId, r.quoteId].filter(Boolean).map(k => String(k).trim().toLowerCase());
      keys.forEach(k => {
        if (!map.has(k)) map.set(k, []);
        map.get(k)!.push(r);
      });
    });
    return map;
  }, [paymentReceiptsList]);

  // Sorted Orders for Excel-like Column Sorting
  const sortedOrders = useMemo(() => {
    return [...filteredOrders].sort((a: any, b: any) => {
      let aVal = a[orderSortField];
      let bVal = b[orderSortField];

      if (orderSortField === 'orderNo') {
        aVal = a.orderNo || a.id || '';
        bVal = b.orderNo || b.id || '';
      } else if (orderSortField === 'customer') {
        aVal = a.customerCompany || a.customerName || '';
        bVal = b.customerCompany || b.customerName || '';
      } else if (orderSortField === 'product') {
        aVal = a.productName || '';
        bVal = b.productName || '';
      } else if (orderSortField === 'qty') {
        const qA = Number(a.qty || 0);
        const qB = Number(b.qty || 0);
        return orderSortDir === 'asc' ? qA - qB : qB - qA;
      } else if (orderSortField === 'value') {
        const vA = Number(a.totalPrice || 0);
        const vB = Number(b.totalPrice || 0);
        return orderSortDir === 'asc' ? vA - vB : vB - vA;
      } else if (orderSortField === 'status') {
        aVal = a.status || '';
        bVal = b.status || '';
      } else if (orderSortField === 'orderDate') {
        const tA = new Date(a.orderDate || a.createdAt || 0).getTime();
        const tB = new Date(b.orderDate || b.createdAt || 0).getTime();
        return orderSortDir === 'asc' ? tA - tB : tB - tA;
      }

      return orderSortDir === 'asc'
        ? String(aVal || '').localeCompare(String(bVal || ''), undefined, { numeric: true })
        : String(bVal || '').localeCompare(String(aVal || ''), undefined, { numeric: true });
    });
  }, [filteredOrders, orderSortField, orderSortDir]);

  // Pagination State & Logic
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, customerFilter, poFilter, dateRangePreset, customFromDate, customToDate, orderSortField, orderSortDir, activeViewTab]);

  const totalOrders = sortedOrders.length;
  const totalPages = Math.max(1, Math.ceil(totalOrders / pageSize));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedOrders = useMemo(() => {
    return sortedOrders.slice(startIndex, startIndex + pageSize);
  }, [sortedOrders, startIndex, pageSize]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const total = orders.length
    const pending = orders.filter(o => o.status === 'Pending' || o.status === 'Confirmed').length
    const inProd = orders.filter(o => o.status === 'In Production').length
    const readyOrDispatched = orders.filter(o => o.status === 'Dispatched' || o.isDispatched).length
    const totalRev = orders.reduce((s, o) => {
      const linkedCust = customers.find((c: any) => c.id === o.customerId || c.company === o.customerName || c.name === o.customerName)
      const linkedQ = (rawQuotations || []).find((q: any) =>
        (q.quotationNo && (q.quotationNo === o.quotationNo || q.quotationNo === o.quoteId)) ||
        (q.id && (String(q.id) === String(o.quoteId) || String(q.id) === String(o.quotationNo)))
      )
      const { currency, rate } = resolveDocCurrencyAndRate(o, linkedCust, linkedQ)
      const amt = Number(o.totalPrice) || 0
      return s + (currency !== 'LKR' ? amt * rate : amt)
    }, 0)

    return { total, pending, inProd, readyOrDispatched, totalRev }
  }, [orders, customers, rawQuotations])

  const renderOrderActions = (
    order: any, 
    orderItems: any[], 
    existingWO: any, 
    linkedInvoice: any, 
    linkedProforma: any
  ) => {
    const totalOrdQty = Math.max(1, Number(order.qty || 1))
    const dispatchedQty = Number(order.dispatchedQty || (order.isDispatched ? totalOrdQty : 0))
    const remainingToDispatch = Math.max(0, totalOrdQty - dispatchedQty)
    const isOpen = openActionOrderId === order.id

    let menuStyle: React.CSSProperties = {}
    if (isOpen && actionCoords) {
      const PADDING = 8
      const MENU_WIDTH = 270

      let left = actionCoords.right - MENU_WIDTH
      if (left < PADDING) left = PADDING
      if (left + MENU_WIDTH > window.innerWidth - PADDING) {
        left = window.innerWidth - MENU_WIDTH - PADDING
      }

      const spaceBelow = window.innerHeight - actionCoords.bottom - PADDING
      const spaceAbove = actionCoords.top - PADDING
      const openUpwards = spaceBelow < 380 && spaceAbove > spaceBelow
      const maxHeight = Math.min(500, Math.max(220, (openUpwards ? spaceAbove : spaceBelow) - 10))

      menuStyle = {
        position: 'fixed',
        left: `${left}px`,
        width: `${MENU_WIDTH}px`,
        maxHeight: `${maxHeight}px`,
        zIndex: 99999,
        ...(openUpwards 
          ? { bottom: `${window.innerHeight - actionCoords.top + 4}px` } 
          : { top: `${actionCoords.bottom + 4}px` }
        )
      }
    }

    const isUnapproved = ['pending approval', 'pending advance approval'].includes(String(order.status || '').trim().toLowerCase());

    if (isStoreRole) {
      return (
        <div className="flex items-center justify-end gap-1.5">
          {isUnapproved ? (
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
              Awaiting Finance Approval
            </span>
          ) : remainingToDispatch > 0 && !order.isDispatched ? (
            <div className="relative inline-block">
              <Button
                variant="ghost"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenActionOrderId(openActionOrderId === order.id ? null : order.id);
                }}
                className="h-7 px-2 border border-theme-subtle text-secondary hover:text-primary rounded-none text-xs font-semibold flex items-center gap-1"
                title="Store Actions"
              >
                <Truck size={13} /> Actions
              </Button>
              {openActionOrderId === order.id && (
                <div
                  className="absolute right-0 mt-1 w-44 bg-surface border border-theme-subtle shadow-xl z-50 py-1 rounded-none"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOpenActionOrderId(null);
                      handleOpenDispatchModal(order);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-2"
                  >
                    <Truck size={13} /> Dispatch ({remainingToDispatch})
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleViewGatePass(order)}
              className="h-7 px-2.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10 border border-emerald-500/30 rounded-none text-xs font-semibold flex items-center gap-1"
              title="View Gate Pass (Dispatched)"
            >
              <Truck size={12} /> Gate Pass
            </Button>
          )}
        </div>
      );
    }

    return (
      <div className="flex items-center justify-end gap-1 whitespace-nowrap">
        {/* Quick Contextual Action — Uniform w-[104px] x h-7 slot across every row */}
        {isUnapproved ? (
          canFinanceApproveOrder ? (
            <Button
              variant="primary"
              size="sm"
              onClick={async () => {
                try {
                  await approveOrderAdvanceWaiver(order.id, user?.name || user?.username || 'Finance', 'Finance confirmed Sales Order');
                  toast(`Sales Order ${order.orderNo} confirmed by Finance!`, 'success');
                  invalidateDataCache('fgo');
                  refetch();
                } catch (err: any) {
                  toast(err?.message || 'Failed to confirm order', 'error');
                }
              }}
              className="h-7 w-[104px] px-2 justify-center text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-none whitespace-nowrap"
              title="Finance Confirm & Approve Sales Order (Print available in Actions)"
            >
              <CheckCircle2 size={11} className="mr-1 shrink-0" /> Confirm
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              icon={Printer}
              onClick={() => setPrintOrder(order)}
              className="h-7 w-[104px] px-2 justify-center text-muted hover:text-primary border border-theme-subtle rounded-none text-[11px] whitespace-nowrap"
              title="Print Sales Order (NOT APPROVED Watermark)"
            >
              Print
            </Button>
          )
        ) : remainingToDispatch > 0 && !order.isDispatched ? (
          <Button
            variant="primary"
            size="sm"
            onClick={() => handleOpenDispatchModal(order)}
            className="h-7 w-[104px] px-2 justify-center text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-none whitespace-nowrap"
            title="Quick Dispatch Remaining Goods & Generate Gate Pass"
          >
            <Truck size={11} className="mr-1 shrink-0" /> Dispatch ({remainingToDispatch})
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            icon={Printer}
            onClick={() => setPrintOrder(order)}
            className="h-7 w-[104px] px-2 justify-center text-muted hover:text-primary border border-theme-subtle rounded-none text-[11px] whitespace-nowrap"
            title="Print Sales Order PDF"
          >
            Print
          </Button>
        )}

        {/* Dropdown Menu Trigger — Uniform w-[70px] x h-7 */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            if (openActionOrderId === order.id) {
              setOpenActionOrderId(null)
              setActionCoords(null)
              activeTriggerRef.current = null
            } else {
              const currentTarget = e.currentTarget
              activeTriggerRef.current = currentTarget
              const rect = currentTarget.getBoundingClientRect()
              setOpenActionOrderId(order.id)
              setActionCoords({
                top: rect.top,
                bottom: rect.bottom,
                left: rect.left,
                right: rect.right,
                width: rect.width,
                height: rect.height
              })
            }
          }}
          className={`order-action-trigger-btn h-7 w-[70px] justify-center px-1.5 text-[11px] font-semibold border flex items-center gap-0.5 transition-colors rounded-none cursor-pointer whitespace-nowrap ${
            isOpen
              ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
              : 'bg-surface hover:bg-surface2 text-primary border-theme-subtle'
          }`}
        >
          Actions
          <ChevronDown size={11} className={`transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
        </button>

        {/* Portal Dropdown Menu */}
        {isOpen && actionCoords && typeof document !== 'undefined' && createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={menuStyle}
            className="order-action-menu-dropdown bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-2xl py-1 text-left rounded-none overflow-y-auto overflow-x-hidden overscroll-contain custom-scrollbar"
          >
            <div className="px-3 py-1.5 text-[10px] font-bold text-muted uppercase tracking-wider font-mono border-b border-theme-subtle mb-1 flex items-center justify-between">
              <span>Order #{order.orderNo || order.id}</span>
              <span className="text-secondary">{order.status || 'Active'}</span>
            </div>

            {/* Direct Advance Payment Receipt (Without PI) */}
            <button
              type="button"
              onClick={() => {
                setOpenActionOrderId(null);
                handleOpenReceiptModal(order);
              }}
              className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors text-emerald-600 dark:text-emerald-400 font-semibold"
              title="Issue Advance Payment Receipt directly for this Sales Order without generating a Proforma Invoice"
            >
              <span className="flex items-center gap-2">
                <Receipt size={13} className="text-emerald-500" /> Pay Advance (Direct Receipt)
              </span>
              <span className="text-[10px] font-mono px-1 py-0.2 bg-emerald-500/10 border border-emerald-500/20">Receipt</span>
            </button>

            {/* List Linked Advance Payment Receipts */}
            {(() => {
              const orderReceipts = getOrderReceipts(order);
              if (orderReceipts.length === 0) return null;
              return (
                <div className="border-t border-b border-theme-subtle/50 my-1 py-1 bg-emerald-500/5">
                  <div className="px-3 py-1 text-[9.5px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center justify-between">
                    <span>Advance Receipts ({orderReceipts.length})</span>
                    <span>Rs. {orderReceipts.reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0).toLocaleString()}</span>
                  </div>
                  {orderReceipts.map((r: any) => (
                    <div key={r.id} className="flex items-center justify-between px-3 py-1 hover:bg-emerald-500/10 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenActionOrderId(null);
                          setActivePrintReceipt({
                            ...r,
                            orderNo: order.orderNo,
                            totalQuoted: Number(order.totalPrice || 0)
                          });
                          setPrintReceiptModalOpen(true);
                        }}
                        className="flex-1 text-left flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-mono text-[11px] truncate"
                        title="Click to View / Print Receipt"
                      >
                        <Receipt size={11} className="text-emerald-500 shrink-0" />
                        <span className="font-bold">{r.receiptNo || r.id}</span>
                        <span className="text-muted text-[10px]">({formatCurrency(Number(r.amount || 0), false, r.currency || order.currency || 'LKR')})</span>
                      </button>
                      {r.depositSlip && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenActionOrderId(null);
                            const resolved = resolveFileUrl(r.depositSlip);
                            setViewingPoAttachment({
                              url: resolved,
                              orderNo: order.orderNo,
                              title: `Advance Deposit Slip - ${r.receiptNo || r.id}`,
                              subtitle: `Attached payment document for Sales Order ${order.orderNo} (${r.receiptNo || r.id})`,
                              fileName: `Deposit_Slip_${r.receiptNo || r.id}`
                            });
                          }}
                          className="p-1 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 transition-colors ml-1"
                          title="View Attached Deposit Slip / Document"
                        >
                          <Paperclip size={11} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenActionOrderId(null);
                          handleDeleteReceipt(r);
                        }}
                        className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-500/10 transition-colors ml-1"
                        title="Delete this Advance Receipt"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              );
            })()}

            {/* 1. Advance Proforma Invoice */}
            {linkedProforma ? (
              <div className="flex items-center justify-between hover:bg-surface2 transition-colors border-b border-theme-subtle/30">
                <button
                  type="button"
                  onClick={() => {
                    setOpenActionOrderId(null)
                    handleOpenPrintProforma(linkedProforma, order)
                  }}
                  className="flex-1 px-3 py-2 text-xs flex items-center justify-between text-blue-600 dark:text-blue-400 font-medium text-left"
                >
                  <span className="flex items-center gap-2">
                    <FileText size={13} /> View Advance Proforma
                  </span>
                  <span className="text-[10px] font-mono px-1 py-0.2 bg-blue-500/10 border border-blue-500/20">PI</span>
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setOpenActionOrderId(null)
                      handleDeleteProforma(linkedProforma)
                    }}
                    className="p-2 text-muted hover:text-rose-600 transition-colors"
                    title="Delete Advance Proforma"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setOpenActionOrderId(null)
                  const lq = rawQuotations.find((q: any) => 
                    (order.quoteId && String(q.id) === String(order.quoteId)) ||
                    (order.quotationNo && (String(q.quotationNo) === String(order.quotationNo) || String(q.docNo) === String(order.quotationNo)))
                  );
                  let lqData: any = {};
                  if (lq?.data) {
                    try { lqData = typeof lq.data === 'string' ? JSON.parse(lq.data) : lq.data; } catch {}
                  }
                  const lc = customers.find((c: any) => c.id === order.customerId || c.company === order.customerName || c.name === order.customerName);
                  const isOrdUSD = Boolean(
                    order.currency === 'USD' || 
                    order.currency === '$' ||
                    order.taxProfileId === 'tp_export_zero_rated' || 
                    order.isForeign || 
                    lq?.currency === 'USD' || 
                    lqData?.currency === 'USD' ||
                    lc?.currency === 'USD' || 
                    lc?.isForeign
                  );
                  setProformaModalOrder({
                    ...order,
                    currency: isOrdUSD ? 'USD' : (order.currency || 'LKR'),
                    isForeign: isOrdUSD || Boolean(order.isForeign)
                  });
                }}
                className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-surface2 transition-colors text-primary font-medium"
              >
                <span className="flex items-center gap-2">
                  <FileText size={13} className="text-blue-500" /> Create Advance Proforma
                </span>
                <span className="text-[10px] text-muted font-mono">+Proforma</span>
              </button>
            )}

            {/* 2. Work Order in Factory */}
            {existingWO ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setOpenActionOrderId(null)
                    navigate(`/production/work-orders/${existingWO.id}`)
                  }}
                  className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-surface2 transition-colors text-amber-600 dark:text-amber-400 font-medium"
                >
                  <span className="flex items-center gap-2">
                    <Factory size={13} /> View Work Order ({existingWO.status || 'Active'})
                  </span>
                  <span className="text-[10px] font-mono px-1 py-0.2 bg-amber-500/10 border border-amber-500/20">WO</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenActionOrderId(null)
                    setPrintWorkOrderTarget({
                      ...existingWO,
                      jobQty: Math.max(1, Number(order.qty || existingWO?.jobQty || 1)),
                      salesOrderNo: order.orderNo,
                      customerName: order.customerName || existingWO?.customerName,
                      customer: order.customerName || existingWO?.customer
                    })
                  }}
                  className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-surface2 transition-colors text-blue-600 dark:text-blue-400 font-medium"
                >
                  <span className="flex items-center gap-2">
                    <Printer size={13} /> Print Work Order (Traveler)
                  </span>
                  <span className="text-[10px] font-mono px-1 py-0.2 bg-blue-500/10 border border-blue-500/20">Print</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setOpenActionOrderId(null)
                  openCreateWorkOrderPrompt(order, orderItems)
                }}
                className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-surface2 transition-colors text-primary font-medium"
              >
                <span className="flex items-center gap-2">
                  <Factory size={13} className="text-amber-500" /> Create Work Order
                </span>
                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-mono px-1 py-0.2 bg-amber-500/10 border border-amber-500/20">+ Create WO</span>
              </button>
            )}

            {/* Assign / Change Work Order */}
            <button
              type="button"
              onClick={() => {
                setOpenActionOrderId(null)
                handleOpenAssignWoModal(order, existingWO)
              }}
              className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-colors text-indigo-600 dark:text-indigo-400 font-medium"
              title="Assign or swap an existing Work Order (e.g. WO-SO-6285) to this Sales Order"
            >
              <span className="flex items-center gap-2">
                <ArrowLeftRight size={13} className="text-indigo-500" /> Assign / Change Work Order
              </span>
              <span className="text-[10px] font-mono px-1 py-0.2 bg-indigo-500/10 border border-indigo-500/20">Swap WO</span>
            </button>

            {/* 3. Dispatch & Gate Pass (Direct Dispatch without Work Order) */}
            {remainingToDispatch > 0 && !order.isDispatched ? (
              <button
                type="button"
                onClick={() => {
                  setOpenActionOrderId(null)
                  handleOpenDispatchModal(order)
                }}
                className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors text-emerald-600 dark:text-emerald-400 font-bold"
                title="Directly dispatch finished goods and generate security Gate Pass without requiring a Work Order"
              >
                <span className="flex items-center gap-2">
                  <Truck size={13} className="text-emerald-500" /> Dispatch Goods (Issue Gate Pass)
                </span>
                <span className="text-[10px] font-mono px-1 py-0.2 bg-emerald-500/15 border border-emerald-500/30 font-semibold">{remainingToDispatch} to send</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setOpenActionOrderId(null)
                  handleViewGatePass(order)
                }}
                className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-surface2 transition-colors text-emerald-600 dark:text-emerald-400 font-medium"
              >
                <span className="flex items-center gap-2">
                  <Truck size={13} className="text-emerald-500" /> View / Print Gate Pass (Dispatched)
                </span>
                <span className="text-[10px] text-muted font-mono">Gate Pass</span>
              </button>
            )}

            {/* 4. Commercial Invoices & Dispatch-wise Billing */}
            {(() => {
              let orderDispatches: any[] = [];
              try {
                orderDispatches = typeof order.dispatches === 'string' ? JSON.parse(order.dispatches || '[]') : (order.dispatches || []);
              } catch (e) {
                orderDispatches = [];
              }

              // All linked active (non-cancelled) commercial invoices (for full order or individual partial dispatches)
              const matchedInvs = allInvoices.filter((inv: any) => {
                const st = String(inv?.status || '').toLowerCase();
                if (st === 'cancelled' || st === 'canceled') return false;
                return (!inv.isProforma && inv.invoiceType !== 'proforma' && !inv.invoiceNo?.startsWith('PI-') && !inv.id?.startsWith('PI-')) &&
                  (
                    (order.invoiceId && (String(inv.id) === String(order.invoiceId) || String(inv.invoiceNo) === String(order.invoiceId))) ||
                    (order.invoiceNo && (String(inv.invoiceNo) === String(order.invoiceNo) || String(inv.id) === String(order.invoiceNo))) ||
                    (inv.orderNo && order.orderNo && String(inv.orderNo) === String(order.orderNo))
                  );
              });

              return (
                <div className="space-y-0.5">
                  {matchedInvs.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenActionOrderId(null);
                        navigate(`/finance/invoices?search=${encodeURIComponent(matchedInvs[0]?.invoiceNo || order.orderNo)}`);
                      }}
                      className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-surface2 transition-colors text-purple-600 dark:text-purple-400 font-semibold"
                    >
                      <span className="flex items-center gap-2">
                        <FileText size={13} className="text-purple-500" /> View Invoice{matchedInvs.length > 1 ? `s (${matchedInvs.length})` : ''}
                      </span>
                      <span className="text-[10px] font-mono px-1 py-0.2 bg-purple-500/10 border border-purple-500/20">Tax Inv</span>
                    </button>
                  ) : null}

                  {/* Create Invoice Option — full order or latest dispatch */}
                  <button
                    type="button"
                    onClick={() => {
                      setOpenActionOrderId(null);
                      handleInvoiceClick(order);
                    }}
                    className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-surface2 transition-colors text-indigo-600 dark:text-indigo-400 font-medium"
                  >
                    <span className="flex items-center gap-2">
                      <FileText size={13} className="text-indigo-500" />{' '}
                      {(() => {
                        const cust = customers.find((c: any) => String(c.id) === String(order.customerId));
                        const isUsdOrd = Boolean(
                          order.currency === 'USD' ||
                          order.isForeign ||
                          order.taxProfileId === 'tp_export_zero_rated' ||
                          cust?.currency === 'USD' ||
                          cust?.isForeign
                        );
                        if (matchedInvs.length > 0) {
                          return isUsdOrd ? '+ Another Commercial Invoice' : '+ Another Dispatch Invoice';
                        }
                        return isUsdOrd ? 'Create Commercial Invoice' : 'Create Tax Invoice';
                      })()}
                    </span>
                    <span className="text-[10px] text-muted font-mono">+Invoice</span>
                  </button>

                  {/* Partial Dispatch Billing List — 1-click invoice links for each specific batch or combined */}
                  {orderDispatches.length >= 1 && (() => {
                    const isDpMatchedInInv = (inv: any, dp: any) => {
                      const tokens = String(inv.dispatchNo || '').split(',').map((s: string) => s.trim().toLowerCase()).filter(Boolean);
                      const refs = [dp.gatePassId, dp.dispatchNo, dp.id].map((r: any) => String(r || '').trim().toLowerCase()).filter(Boolean);
                      return refs.some(r => tokens.includes(r));
                    };
                    const uninvoicedDps = orderDispatches.filter((dp: any) => !matchedInvs.some((inv: any) => isDpMatchedInInv(inv, dp)));
                    return (
                    <div className="px-3 py-1.5 bg-surface2/30 border-y border-theme-subtle/40 text-[10.5px] space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-muted font-bold block text-[9.5px] uppercase">
                          Dispatch-wise Invoices ({orderDispatches.length} batch{orderDispatches.length !== 1 ? 'es' : ''}):
                        </span>
                        {uninvoicedDps.length >= 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenActionOrderId(null);
                              const combinedRefs = uninvoicedDps.map((d: any) => d.gatePassId || d.dispatchNo || d.id).filter(Boolean).join(',');
                              handleInvoiceClick(order, combinedRefs);
                            }}
                            className="px-1.5 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[9.5px] font-bold font-mono"
                            title="Combine all uninvoiced dispatch notes into one single invoice"
                          >
                            ⚡ Combine ({uninvoicedDps.length})
                          </button>
                        )}
                      </div>
                      <div className="flex flex-col gap-1">
                        {orderDispatches.map((dp: any, dpIdx: number) => {
                          const dpNo = dp.gatePassId || dp.dispatchNo || dp.id;
                          const dpInv = matchedInvs.find((inv: any) => isDpMatchedInInv(inv, dp));
                          const isAlreadyInvoiced = Boolean(dpInv);

                          return (
                            <div key={dp.id || dpIdx} className="flex items-center justify-between gap-1 p-1 bg-surface border border-theme-subtle">
                              <div className="flex items-center gap-1 font-mono text-[10px]">
                                <span className="font-bold text-primary">{dpNo}</span>
                                <span className="text-muted">({dp.dispatchedQty} pcs)</span>
                              </div>
                              {isAlreadyInvoiced ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenActionOrderId(null);
                                    navigate(`/finance/invoices?search=${encodeURIComponent(dpInv.invoiceNo || dpNo)}`);
                                  }}
                                  className="px-1.5 py-0.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[9.5px] font-bold font-mono"
                                  title={`Invoice ${dpInv.invoiceNo} already created for this batch. Click to view.`}
                                >
                                  ✓ Inv: {dpInv.invoiceNo}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenActionOrderId(null);
                                    handleInvoiceClick(order, dpNo);
                                  }}
                                  className="px-1.5 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[9.5px] font-bold font-mono"
                                  title={`Create tax invoice specifically for ${dpNo} (${dp.dispatchedQty} pcs)`}
                                >
                                  ⚡ Create Invoice
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    );
                  })()}
                </div>
              );
            })()}

            <div className="my-1 border-t border-theme-subtle" />
            <div className="px-3 py-1 text-[10px] font-bold text-muted uppercase tracking-wider font-mono">
              Print Documents
            </div>

            {/* Print Sales Order */}
            <button
              type="button"
              onClick={() => {
                setOpenActionOrderId(null)
                setPrintOrder(order)
              }}
              className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 transition-colors text-primary font-medium"
            >
              <Printer size={13} className="text-blue-500" /> Print Sales Order Document
            </button>

            {/* Print Work Order (Traveler) - available for all orders */}
            <button
              type="button"
              onClick={() => {
                setOpenActionOrderId(null)
                const targetWO = existingWO ? {
                  ...existingWO,
                  salesOrderNo: existingWO.salesOrderNo || (existingWO.orderNo?.startsWith('SO-') ? existingWO.orderNo : order.orderNo),
                  orderNo: existingWO.orderNo?.startsWith('WO-') ? existingWO.orderNo : (existingWO.id?.startsWith('WO-') ? existingWO.id : `WO-${order.orderNo}`)
                } : {
                  id: `WO-${order.orderNo || order.id}`,
                  orderNo: `WO-${order.orderNo || order.id}`,
                  title: `WO: ${order.orderNo} - ${order.customerName}`,
                  customerName: order.customerName,
                  customer: order.customerName,
                  salesOrderNo: order.orderNo,
                  quoteId: order.quoteId,
                  quotationNo: order.quotationNo,
                  jobQty: Math.max(1, Number(order.qty || 1)),
                  productName: order.productName || (orderItems?.[0]?.description) || 'Precision Component',
                  items: orderItems,
                  status: 'Confirmed Order (Factory Traveler)',
                  date: order.orderDate || order.createdAt
                };
                setPrintWorkOrderTarget(targetWO);
              }}
              className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 transition-colors text-primary font-medium"
            >
              <Factory size={13} className="text-amber-500" /> Print Work Order (Traveler)
            </button>

            {/* Print Specific Gate Pass if multiple, or single Gate Pass */}
            {(() => {
              let pastDispatches: any[] = [];
              try {
                pastDispatches = typeof order.dispatches === 'string' ? JSON.parse(order.dispatches || '[]') : (order.dispatches || []);
              } catch (e) {
                pastDispatches = [];
              }

              if (pastDispatches.length > 1) {
                return (
                  <div className="px-3 py-1 space-y-1">
                    <span className="text-[10px] text-muted font-bold block uppercase">Print Specific Gate Pass:</span>
                    <div className="flex flex-wrap gap-1">
                      {pastDispatches.map((dp: any, dpIdx: number) => (
                        <button
                          key={dp.id || dpIdx}
                          type="button"
                          onClick={async () => {
                            setOpenActionOrderId(null);
                            await handleViewGatePass(order, dp.gatePassId || dp.dispatchNo || dp.id);
                          }}
                          className="px-1.5 py-0.5 bg-surface border border-theme-subtle hover:border-emerald-500 text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold"
                          title={`View / Print Gate Pass ${dp.gatePassId || dp.dispatchNo}`}
                        >
                          {dp.gatePassId || dp.dispatchNo} ({dp.dispatchedQty} pcs)
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              return (
                <button
                  type="button"
                  onClick={async () => {
                    setOpenActionOrderId(null)
                    if (order.gatePassId || order.gatePassNo) {
                      await handleViewGatePass(order)
                    } else {
                      const targetGP = {
                        id: order.gatePassNo || `DN-${order.orderNo || order.id}`,
                        type: 'goods_delivery',
                        orderNo: order.orderNo,
                        orderId: order.id,
                        quoNo: order.quotationNo,
                        customerName: order.customerName,
                        customerCompany: order.customerCompany || order.customerName,
                        attention: order.attention || (order.customerName !== order.customerCompany ? order.customerName : ''),
                        address: order.deliveryAddress,
                        phone: order.customerPhone,
                        email: order.customerEmail,
                        carrier: order.carrier || 'REX Transport',
                        vehicleNo: order.vehicleNo,
                        driverName: order.driverName,
                        reason: `Finished Goods Delivery for Order ${order.orderNo}`,
                        items: (orderItems && orderItems.length > 0) ? orderItems.map((it) => ({
                          description: it.description || it.productName || order.productName,
                          qty: it.qty || order.qty || 1,
                          unit: it.uom || 'Nos',
                          remarks: `Order #${order.orderNo}`
                        })) : [{
                          description: order.productName || 'Order Items',
                          qty: order.qty || 1,
                          unit: 'Nos',
                          remarks: `Order #${order.orderNo}`
                        }],
                        issuedBy: 'Store Keeper / Dispatch',
                        status: order.isDispatched ? 'Dispatched' : 'Preview / Pending Dispatch',
                        createdAt: order.orderDate || order.createdAt
                      };
                      setPrintGatePass(targetGP);
                    }
                  }}
                  className="w-full px-3 py-1.5 text-xs flex items-center gap-2 hover:bg-surface2 transition-colors text-primary font-medium"
                >
                  <Truck size={13} className="text-emerald-500" /> Print Security Gate Pass
                </button>
              );
            })()}

            <div className="my-1 border-t border-theme-subtle" />
{/* 6. Edit Order */}
            <button
              type="button"
              onClick={() => {
                setOpenActionOrderId(null)
                handleOpenEditModal(order)
              }}
              className="w-full px-3 py-2 text-xs flex items-center gap-2 hover:bg-surface2 transition-colors text-secondary hover:text-primary font-medium"
            >
              <Edit size={13} /> Edit Sales Order Details{!canEditOrder && ' (Admin Approval Required)'}
            </button>

            {/* Change Sales Order Number */}
            <button
              type="button"
              onClick={() => {
                setOpenActionOrderId(null)
                handleOpenChangeOrderNoModal(order)
              }}
              className="w-full px-3 py-2 text-xs flex items-center gap-2 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors text-amber-600 dark:text-amber-400 font-medium"
            >
              <Hash size={13} className="text-amber-500" /> Change Order Number
            </button>

            {/* Create Rework Sales Order (SO-RE-XXXX-1, SO-RE-XXXX-2...) */}
            <button
              type="button"
              onClick={() => {
                setOpenActionOrderId(null)
                setActionCoords(null)
                setReworkModalState({ order, mode: 'create' })
              }}
              className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-rex-500/10 transition-colors text-rex-600 dark:text-rex-400 font-semibold cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <RotateCcw size={13} className="text-rex-500 shrink-0" /> Create Rework Sales Order
              </span>
              <span className="text-[9.5px] font-mono px-1.5 py-0.2 rounded bg-rex-500/15 text-rex-600 dark:text-rex-400 border border-rex-500/25">
                SO-RE
              </span>
            </button>

            {/* Sales Order Return */}
            <button
              type="button"
              onClick={() => {
                setOpenActionOrderId(null)
                setActionCoords(null)
                let parsedItems: any[] = []
                try {
                  parsedItems = typeof order.items === 'string' ? JSON.parse(order.items) : (Array.isArray(order.items) ? order.items : [])
                } catch {}
                if (!parsedItems || parsedItems.length === 0) {
                  parsedItems = [{
                    productId: order.productId || null,
                    productName: order.productName || order.notes || order.orderNo || 'Order Item',
                    qty: Number(order.qty || 1),
                    unitPrice: Number(order.unitPrice || (Number(order.totalPrice || 0) / Math.max(1, Number(order.qty || 1))) || 0)
                  }]
                }
                setReturnItems(parsedItems.map((it: any) => {
                  const ordQ = Number(it.qty || it.quantity || (parsedItems.length === 1 ? (order.qty || 1) : 1))
                  const dispQ = Number(it.dispatchedQty ?? (order.isDispatched ? ordQ : (Number(order.dispatchedQty || 0) > 0 ? Math.min(ordQ, Number(order.dispatchedQty)) : ordQ)))
                  return {
                    ...it,
                    name: it.productName || it.name || it.desc || it.description || order.productName || 'Item',
                    orderedQty: ordQ,
                    dispatchedQty: dispQ,
                    returnQty: dispQ,
                    unitPrice: Number(it.unitPrice || it.price || (parsedItems.length === 1 ? (Number(order.totalPrice || 0) / Math.max(1, ordQ)) : 0))
                  }
                }))
                setReturnReason('')
                setReturnRestock(true)
                setReturnModalOrder(order)
              }}
              className="w-full px-3 py-2 text-xs flex items-center gap-2 hover:bg-rose-500/10 transition-colors text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
            >
              <RotateCcw size={13} className="text-rose-500 shrink-0" /> Sales Order Return
            </button>

            {/* Update Rework Billing / Custom Amount (if this is already a Rework SO) */}
            {(Boolean(order.isRework) || /^SO-RE-/i.test(String(order.orderNo || ''))) && (
              <button
                type="button"
                onClick={() => {
                  setOpenActionOrderId(null)
                  setActionCoords(null)
                  setReworkModalState({ order, mode: 'update_billing' })
                }}
                className="w-full px-3 py-2 text-xs flex items-center gap-2 hover:bg-amber-500/10 transition-colors text-amber-600 dark:text-amber-400 font-semibold cursor-pointer"
              >
                <DollarSign size={13} className="text-amber-500 shrink-0" /> Update Rework Billing / Amount
              </button>
            )}

            {/* View Sample Inspection Photos */}
            {(() => {
              const { photos: sPhotos, grns: matchedGrns } = findMatchingSamplePhotos({
                id: order.id,
                orderNo: order.orderNo,
                quoteId: order.quoteId,
                quotationNo: order.quotationNo,
                leadId: order.leadId,
                customerName: order.customerName
              }, allCustomerGrns);
              if (sPhotos.length === 0) return null;
              return (
                <button
                  type="button"
                  onClick={() => {
                    setOpenActionOrderId(null);
                    setActionCoords(null);
                    setActiveViewingPhotos({
                      photos: sPhotos,
                      title: `Sample Photos - Sales Order #${order.orderNo || order.id} (${matchedGrns.map((g: any) => g.id).join(', ')})`
                    });
                  }}
                  className="w-full px-3 py-2 text-xs flex items-center gap-2 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors text-amber-600 dark:text-amber-400 font-semibold cursor-pointer"
                >
                  <Camera size={13} className="text-amber-500 shrink-0" />
                  <span>View Sample Photos ({sPhotos.length})</span>
                </button>
              );
            })()}

            {/* Record / Attach Customer PO */}
            <button
              type="button"
              onClick={() => {
                setOpenActionOrderId(null)
                setRecordPoOrder(order)
              }}
              className="w-full px-3 py-2 text-xs flex items-center gap-2 hover:bg-surface2 transition-colors text-blue-600 dark:text-blue-400 font-medium"
            >
              <Paperclip size={13} /> {order.customerPoNo && order.customerPoNo !== 'WITHOUT PO' && !isOrderPoPending(order) ? 'Update Customer PO / Document' : 'Record / Attach Customer PO'}
            </button>

            {/* View PO Details if present */}
            {order.customerPoNo && order.customerPoNo !== 'WITHOUT PO' && (
              <button
                type="button"
                onClick={() => {
                  setOpenActionOrderId(null)
                  setViewPoOrder(order)
                }}
                className="w-full px-3 py-2 text-xs flex items-center gap-2 hover:bg-surface2 transition-colors text-emerald-600 dark:text-emerald-400 font-medium"
              >
                <Eye size={13} /> View Customer PO Details
              </button>
            )}

            {/* View PO Attachment if present */}
            {order.customerPoAttachment && (
              <button
                type="button"
                onClick={() => {
                  setOpenActionOrderId(null)
                  setViewingPoAttachment({
                    url: order.customerPoAttachment,
                    orderNo: order.orderNo,
                    poNo: order.customerPoNo
                  })
                }}
                className="w-full px-3 py-2 text-xs flex items-center gap-2 hover:bg-surface2 transition-colors text-blue-600 dark:text-blue-400 font-medium"
              >
                <Paperclip size={13} /> View Customer PO Document
              </button>
            )}

            {/* Cancel Sales Order with Customer Rating Impact */}
            {order.status !== 'Cancelled' && (
              <>
                <div className="my-1 border-t border-theme-subtle" />
                <button
                  type="button"
                  onClick={() => {
                    setOpenActionOrderId(null)
                    handleOpenCancelOrderModal(order)
                  }}
                  className="w-full px-3 py-2 text-xs flex items-center justify-between hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <XCircle size={13} className="text-rose-500 shrink-0" /> Cancel Sales Order
                  </span>
                  <span className="text-[10px] bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 px-1.5 py-0.5 rounded font-mono">
                    Rating Impact
                  </span>
                </button>
              </>
            )}

            {/* 7. Delete Order (available for Admin only) */}
            {isAdmin && (
              <>
                <div className="my-1 border-t border-theme-subtle" />
                <button
                  type="button"
                  onClick={() => {
                    setOpenActionOrderId(null)
                    setDeleteTarget(order)
                  }}
                  className="w-full px-3 py-2 text-xs flex items-center gap-2 hover:bg-rose-500/10 transition-colors text-rose-600 font-semibold"
                >
                  <Trash2 size={13} /> Delete Sales Order
                </button>
              </>
            )}
          </div>,
          document.body
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <GlassCard className="p-4 flex items-center justify-between">
          <div>
            <span className="text-xs text-muted font-medium">Total Orders</span>
            <div className="text-2xl font-mono font-bold text-primary mt-1">{metrics.total}</div>
          </div>
          <div className="w-10 h-10 rounded-none bg-surface2 text-secondary border border-theme-subtle flex items-center justify-center">
            <ShoppingCart size={18} />
          </div>
        </GlassCard>

        <GlassCard className="p-4 flex items-center justify-between">
          <div>
            <span className="text-xs text-muted font-medium">Pending / Confirmed</span>
            <div className="text-2xl font-mono font-bold text-amber-500 mt-1">{metrics.pending}</div>
          </div>
          <div className="w-10 h-10 rounded-none bg-surface2 text-secondary border border-theme-subtle flex items-center justify-center">
            <Clock size={18} />
          </div>
        </GlassCard>

        <GlassCard className="p-4 flex items-center justify-between">
          <div>
            <span className="text-xs text-muted font-medium">Dispatched & Delivered</span>
            <div className="text-2xl font-mono font-bold text-emerald-500 mt-1">{metrics.readyOrDispatched}</div>
          </div>
          <div className="w-10 h-10 rounded-none bg-surface2 text-secondary border border-theme-subtle flex items-center justify-center">
            <CheckCircle size={18} />
          </div>
        </GlassCard>

        {!isStoreRole && (
          <GlassCard className="p-4 flex items-center justify-between">
            <div>
              <span className="text-xs text-muted font-medium">Total Orders Value</span>
              <div className="text-xl font-mono font-bold text-rex-600 mt-1">{formatCurrency(metrics.totalRev)}</div>
            </div>
            <div className="w-10 h-10 rounded-none bg-surface2 text-secondary border border-theme-subtle flex items-center justify-center">
              <DollarSign size={18} />
            </div>
          </GlassCard>
        )}
      </div>

      {/* ── WORKFLOW PIPELINE BANNER ────────────────────────────────────────── */}
      <WorkflowPipelineBanner activeStage={activeViewTab === 'proformas' ? 3 : 2} className="my-1" />

      {/* ── TOP VIEW SWITCHER TABS: ORDERS vs PROFORMAS ────────────────────── */}
      <div className="flex items-center justify-between border-b border-theme-subtle gap-2 overflow-x-auto">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveViewTab('orders')
              setSearchParams({})
            }}
            className={`px-4 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${
              activeViewTab === 'orders'
                ? 'border-rex-600 text-rex-600 dark:text-rex-400 bg-rex-500/10'
                : 'border-transparent text-secondary hover:text-primary hover:bg-surface2/40'
            }`}
          >
            <ShoppingCart size={14} />
            <span>{isStoreRole ? 'Sales Orders for Stores' : 'Sales Orders'} ({orders.length})</span>
          </button>

          {!isStoreRole && (
            <button
              type="button"
              onClick={() => {
                setActiveViewTab('proformas')
                setSearchParams({ tab: 'proformas' })
              }}
              className={`px-4 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${
                activeViewTab === 'proformas'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-500/10'
                  : 'border-transparent text-secondary hover:text-primary hover:bg-surface2/40'
              }`}
            >
              <FileText size={14} />
              <span>Advance Proforma Invoices ({proformaInvoicesList.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setActiveViewTab('returns')
              setSearchParams({ tab: 'returns' })
            }}
            className={`px-4 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${
              activeViewTab === 'returns'
                ? 'border-rose-600 text-rose-600 dark:text-rose-400 bg-rose-500/10'
                : 'border-transparent text-secondary hover:text-primary hover:bg-surface2/40'
            }`}
          >
            <RotateCcw size={14} />
            <span>Sales Returns ({salesReturns.length})</span>
          </button>
        </div>
      </div>

      {/* Sales Order Type Tabs */}
      {activeViewTab === 'orders' && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-theme-subtle pb-2.5">
          {[
            { id: 'all', label: 'All Orders', count: orderTypeCounts.all },
            { id: 'standard', label: 'Standard', count: orderTypeCounts.standard },
            { id: 'rework', label: 'Rework', count: orderTypeCounts.rework },
            { id: 'service', label: 'Service & Inspection', count: orderTypeCounts.service },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setOrderTypeTab(tab.id as any)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-none border transition-all flex items-center gap-1.5 ${
                orderTypeTab === tab.id
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                  : 'bg-surface2/50 text-secondary border-theme-subtle hover:text-primary hover:bg-surface2'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-none font-mono ${
                orderTypeTab === tab.id
                  ? 'bg-white/20 text-white'
                  : 'bg-surface text-muted'
              }`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Header, Search & Comprehensive Filters */}
      <div className="space-y-2.5">
        {/* Top Controls Row */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left: Filters Group */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Status Filter */}
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] text-muted font-bold uppercase tracking-wider flex items-center gap-1">
                <Filter size={12} className="text-blue-500" /> Status:
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 px-2.5 text-xs font-semibold bg-surface border border-theme-subtle text-primary focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="all">All Statuses ({orders.length})</option>
                <option value="not_fully_dispatched">Not Fully Dispatched ({orders.filter(o => {
                  const st = String(o.status || '').trim().toLowerCase();
                  if (o.isDispatched || st === 'dispatched' || st === 'completed' || st === 'cancelled') return false;
                  const tq = Number(o.qty || 0);
                  const dq = Number(o.dispatchedQty || 0);
                  return !(tq > 0 && dq >= tq);
                }).length})</option>
                {orders.some(o => o.status === 'Pending Approval' || o.status === 'Pending Advance Approval') && (
                  <option value="Pending Approval">Pending Approval ({orders.filter(o => o.status === 'Pending Approval' || o.status === 'Pending Advance Approval').length})</option>
                )}
                <option value="Pending">Pending ({orders.filter(o => o.status === 'Pending').length})</option>
                <option value="Confirmed">Confirmed ({orders.filter(o => o.status === 'Confirmed').length})</option>
                <option value="In Production">In Production ({orders.filter(o => o.status === 'In Production').length})</option>
                <option value="Ready to Dispatch">Ready to Dispatch ({orders.filter(o => o.status === 'Ready to Dispatch').length})</option>
                <option value="Dispatched">Dispatched ({orders.filter(o => o.status === 'Dispatched' || o.isDispatched).length})</option>
              </select>
            </div>

            {/* Customer Filter */}
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] text-muted font-bold uppercase tracking-wider flex items-center gap-1">
                <User size={12} className="text-emerald-500" /> Customer:
              </label>
              <select
                value={customerFilter}
                onChange={(e) => setCustomerFilter(e.target.value)}
                className="h-8 px-2.5 text-xs font-semibold bg-surface border border-theme-subtle text-primary focus:outline-none focus:border-emerald-500 cursor-pointer max-w-[210px] truncate"
              >
                <option value="all">All Customers ({customerFilterOptions.length})</option>
                {customerFilterOptions.map((c) => (
                  <option key={c.key} value={c.name}>
                    {c.name} ({c.count})
                  </option>
                ))}
              </select>
            </div>

            {/* Date Preset Filter */}
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] text-muted font-bold uppercase tracking-wider flex items-center gap-1">
                <Calendar size={12} className="text-amber-500" /> Date:
              </label>
              <select
                value={dateRangePreset}
                onChange={(e) => setDateRangePreset(e.target.value)}
                className="h-8 px-2.5 text-xs font-semibold bg-surface border border-theme-subtle text-primary focus:outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="all">All Dates</option>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="this_week">This Week (Mon-Sun)</option>
                <option value="last_7_days">Last 7 Days</option>
                <option value="this_month">This Month</option>
                <option value="last_month">Last Month</option>
                <option value="this_year">This Year</option>
                <option value="custom">Custom Date Range...</option>
              </select>
            </div>

            {/* PO Filter */}
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] text-muted font-bold uppercase tracking-wider flex items-center gap-1">
                <FileText size={12} className="text-purple-500" /> PO:
              </label>
              <select
                value={poFilter}
                onChange={(e) => setPoFilter(e.target.value as any)}
                className="h-8 px-2.5 text-xs font-semibold bg-surface border border-theme-subtle text-primary focus:outline-none focus:border-purple-500 cursor-pointer"
              >
                <option value="all">All PO</option>
                <option value="received">PO Received</option>
                <option value="pending">PO Pending</option>
                <option value="without_po">Without PO</option>
              </select>
            </div>
          </div>

          {/* Right: Search, Reset & New Sales Order */}
          <div className="flex items-center gap-2 self-end lg:self-auto">
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search order #, product, customer..."
              className="w-52 sm:w-60"
            />
            {isAnyFilterActive && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="h-8 px-2.5 text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 flex items-center gap-1 transition-colors"
                title="Reset all active filters"
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            )}
            {!isStoreRole && (
              <Button
                variant="outline"
                icon={FileCheck}
                onClick={() => setShowPoPoolModal(true)}
                className="whitespace-nowrap h-8 text-xs font-semibold text-blue-600 dark:text-blue-400 border border-blue-500/30 hover:bg-blue-500/10"
                title="Customer PO Buffer Hub (Unassigned POs)"
              >
                Customer PO Pool
              </Button>
            )}
            {!isStoreRole && canCreateSalesOrder && (
              <Button
                variant="primary"
                icon={Plus}
                onClick={() => handleOpenCreateModal()}
                className="whitespace-nowrap h-8"
              >
                New Sales Order
              </Button>
            )}
          </div>
        </div>

        {/* Custom Date Range Picker Bar (Shown when 'custom' is selected) */}
        {dateRangePreset === 'custom' && (
          <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center gap-3 text-xs animate-fade-in">
            <span className="font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1">
              <Calendar size={13} /> Select Custom Date Range:
            </span>
            <div className="flex items-center gap-1.5">
              <label className="text-muted text-[11px] font-semibold">From:</label>
              <input
                type="date"
                value={customFromDate}
                onChange={(e) => setCustomFromDate(e.target.value)}
                className="h-7 px-2 text-xs font-mono bg-surface border border-theme-subtle focus:border-amber-500"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <label className="text-muted text-[11px] font-semibold">To:</label>
              <input
                type="date"
                value={customToDate}
                onChange={(e) => setCustomToDate(e.target.value)}
                className="h-7 px-2 text-xs font-mono bg-surface border border-theme-subtle focus:border-amber-500"
              />
            </div>
            {(customFromDate || customToDate) && (
              <button
                type="button"
                onClick={() => { setCustomFromDate(''); setCustomToDate(''); }}
                className="text-[11px] text-amber-700 dark:text-amber-300 hover:underline font-bold"
              >
                Clear Dates
              </button>
            )}
          </div>
        )}

        {/* Active Filters Summary Pill Bar */}
        {isAnyFilterActive && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs pt-1 border-t border-theme-subtle/50 animate-fade-in">
            <span className="text-[11px] text-muted font-bold mr-1">
              Showing {filteredOrders.length} of {orders.length} orders:
            </span>

            {statusFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-500/15 border border-blue-500/30 text-blue-700 dark:text-blue-300 text-[11px] font-semibold">
                Status: {statusFilter}
                <button type="button" onClick={() => setStatusFilter('all')} className="hover:text-rose-500">
                  <X size={11} />
                </button>
              </span>
            )}

            {customerFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                Customer: {customerFilter}
                <button type="button" onClick={() => setCustomerFilter('all')} className="hover:text-rose-500">
                  <X size={11} />
                </button>
              </span>
            )}

            {dateRangePreset !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                Date: {dateRangePreset === 'this_week' ? 'This Week' : dateRangePreset === 'last_7_days' ? 'Last 7 Days' : dateRangePreset === 'this_month' ? 'This Month' : dateRangePreset === 'last_month' ? 'Last Month' : dateRangePreset === 'this_year' ? 'This Year' : dateRangePreset === 'today' ? 'Today' : dateRangePreset === 'yesterday' ? 'Yesterday' : `${customFromDate || 'Start'} to ${customToDate || 'End'}`}
                <button type="button" onClick={() => { setDateRangePreset('all'); setCustomFromDate(''); setCustomToDate(''); }} className="hover:text-rose-500">
                  <X size={11} />
                </button>
              </span>
            )}

            {poFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-purple-500/15 border border-purple-500/30 text-purple-700 dark:text-purple-300 text-[11px] font-semibold">
                PO: {poFilter === 'received' ? 'PO Received' : poFilter === 'pending' ? 'PO Pending' : 'Without PO'}
                <button type="button" onClick={() => setPoFilter('all')} className="hover:text-rose-500">
                  <X size={11} />
                </button>
              </span>
            )}

            {search.trim() && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface2 border border-theme-subtle text-primary text-[11px] font-semibold">
                Search: "{search.trim()}"
                <button type="button" onClick={() => setSearch('')} className="hover:text-rose-500">
                  <X size={11} />
                </button>
              </span>
            )}

            <button
              type="button"
              onClick={handleResetFilters}
              className="text-[11px] text-rose-500 hover:underline font-bold ml-1 cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Orders Table */}
      <GlassCard className="p-0 border border-theme-subtle">
        {activeViewTab === 'proformas' ? (
          <div className="overflow-x-auto min-h-[380px] custom-scrollbar">
            <table className="w-full text-left text-xs min-w-[850px]">
              <thead className="bg-surface2/60 border-b border-theme-subtle font-bold text-muted uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-3.5 py-3">Proforma # & Date</th>
                  <th className="px-3.5 py-3">Customer</th>
                  <th className="px-3.5 py-3">Linked Sales Order</th>
                  <th className="px-3.5 py-3 text-right">Advance Amount</th>
                  <th className="px-3.5 py-3 text-center">Tax Profile</th>
                  <th className="px-3.5 py-3 text-center">Advance Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-theme-subtle/40">
                {proformaInvoicesList.map((pi: any, idx: number) => {
                  const linkedSO = orders.find(o => 
                    (pi.orderNo && (o.orderNo === pi.orderNo || String(o.id) === String(pi.orderNo))) ||
                    (pi.orderId && (String(o.id) === String(pi.orderId) || o.orderNo === pi.orderId))
                  );
                  const linkedQuote = (availableQuotations || []).find((q: any) => 
                    (pi.quotationNo && (q.quotationNo === pi.quotationNo || q.docNo === pi.quotationNo || String(q.id) === String(pi.quotationNo))) ||
                    (linkedSO?.quotationNo && (q.quotationNo === linkedSO.quotationNo || q.docNo === linkedSO.quotationNo))
                  );
                  const matchedCust = customers.find((c: any) => 
                    c.id === pi.customerId || 
                    (c.name && c.name.toLowerCase() === (pi.customerName || '').toLowerCase())
                  );
                  const isPiUSD = Boolean(
                    pi.currency === 'USD' || 
                    pi.currency === '$' ||
                    linkedSO?.currency === 'USD' || 
                    linkedSO?.currency === '$' ||
                    linkedSO?.isForeign ||
                    linkedSO?.taxProfileId === 'tp_export_zero_rated' ||
                    linkedQuote?.currency === 'USD' ||
                    matchedCust?.isForeign ||
                    matchedCust?.currency === 'USD'
                  );
                  const resolvedCur = isPiUSD ? 'USD' : (pi.currency || linkedSO?.currency || 'LKR');

                  return (
                    <tr key={pi.id || idx} className="hover:bg-surface2/30 transition-colors">
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-1.5">
                          {isPiUSD && (
                            <span className="w-2 h-2 rounded-full bg-blue-500 inline-block shrink-0 shadow-sm shadow-blue-500/50" title="USD Advance Proforma" />
                          )}
                          <span className="font-mono font-bold text-blue-600 dark:text-blue-400 block text-xs">
                            {pi.invoiceNo || pi.id}
                          </span>
                        </div>
                        <span className="text-[10px] text-muted font-mono">{formatDate(pi.date || pi.createdAt)}</span>
                      </td>

                      <td className="px-3.5 py-2.5">
                        <span className="font-bold text-primary block">{pi.customerName || pi.customerCompany || 'Customer'}</span>
                        {pi.customerPhone && <span className="text-[10px] text-muted font-mono">{pi.customerPhone}</span>}
                      </td>

                      <td className="px-3.5 py-2.5">
                        <span className="font-mono font-bold text-primary">
                          {pi.orderNo || linkedSO?.orderNo || '-'}
                        </span>
                        {pi.quotationNo && (
                          <span className="block text-[10px] text-muted font-mono">Quote: {pi.quotationNo}</span>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 text-right font-mono">
                        <span className="font-bold text-primary block text-xs">{formatCurrency(pi.total || 0, false, resolvedCur)}</span>
                        {pi.advancePercent && (
                          <span className="text-[10px] text-muted">({pi.advancePercent}% advance deposit)</span>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 text-center">
                        <span className="text-[10px] px-2 py-0.5 bg-surface2 border border-theme-subtle font-mono">
                          {pi.taxOption === 'opt1' ? 'VAT & SSCL Absorbed' : pi.taxOption === 'opt2' ? 'SSCL Absorbed + VAT Sep' : 'SSCL & VAT Separate'}
                        </span>
                      </td>

                      <td className="px-3.5 py-2.5 text-center">
                        <Badge variant={pi.paymentStatus === 'paid' ? 'success' : 'info'} size="sm">
                          {pi.paymentStatus === 'paid' ? 'Advance Paid' : 'Awaiting Advance'}
                        </Badge>
                      </td>

                      <td className="px-4 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => handleOpenPrintProforma(pi, linkedSO)}
                            className="text-xs bg-blue-600 hover:bg-blue-700 text-white font-bold py-1 px-3 rounded-none flex items-center gap-1"
                          >
                            <Printer size={12} /> View / Print Proforma
                          </Button>
                          {isAdmin && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteProforma(pi)}
                              className="text-xs text-muted hover:text-rose-600 hover:bg-rose-500/10 border border-theme-subtle hover:border-rose-500/30 font-bold py-1 px-2.5 rounded-none flex items-center gap-1 transition-colors"
                              title="Delete Proforma Invoice"
                            >
                              <Trash2 size={12} /> Delete
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {proformaInvoicesList.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted">
                      <FileText size={28} className="mx-auto mb-2 opacity-30 text-blue-500" />
                      <p className="text-sm font-bold text-primary">No Advance Proforma Invoices Issued</p>
                      <p className="text-xs text-muted mt-0.5">
                        Click "+ Proforma" on any active Sales Order to generate a clean Advance Proforma Invoice with tax options.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : activeViewTab === 'returns' ? (
          <div className="overflow-x-auto min-h-[380px] custom-scrollbar">
            <table className="w-full text-left text-xs min-w-[920px]">
              <thead className="bg-surface2/60 border-b border-theme-subtle font-bold text-muted uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-3.5 py-3">Return Note # & Date</th>
                  <th className="px-3.5 py-3">Customer</th>
                  <th className="px-3.5 py-3">Sales Order #</th>
                  <th className="px-3.5 py-3 text-center">Dispatched vs Returned Qty</th>
                  <th className="px-3.5 py-3 text-right">Return Value</th>
                  <th className="px-3.5 py-3">Reason & Stock</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-theme-subtle/40">
                {salesReturns
                  .filter((r: any) => {
                    if (!search.trim()) return true
                    const q = search.toLowerCase()
                    return (
                      String(r.returnNo || r.id).toLowerCase().includes(q) ||
                      String(r.orderNo || r.orderId).toLowerCase().includes(q) ||
                      String(r.customerCompany || r.customerName || '').toLowerCase().includes(q) ||
                      String(r.reason || '').toLowerCase().includes(q)
                    )
                  })
                  .map((r: any) => {
                    const dispQ = Number(r.totalDispatchedQty || 0)
                    const retQ = Number(r.totalReturnedQty || 0)
                    const netQ = Math.max(0, dispQ - retQ)
                    const cur = r.currency || 'LKR'
                    return (
                      <tr key={r.id} className="hover:bg-surface2/40 transition-colors">
                        <td className="px-3.5 py-3">
                          <div className="font-mono font-bold text-rose-600 dark:text-rose-400">
                            {r.returnNo || r.id}
                          </div>
                          <div className="text-[10.5px] text-muted font-mono mt-0.5">
                            {formatDate(r.returnDate || r.createdAt)}
                          </div>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="font-semibold text-primary">
                            {r.customerCompany || r.customerName || 'Customer'}
                          </div>
                          {r.customerName && r.customerCompany && r.customerName !== r.customerCompany && (
                            <div className="text-[10.5px] text-muted">Attn: {r.customerName}</div>
                          )}
                        </td>
                        <td className="px-3.5 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveViewTab('orders')
                              setSearchParams({ search: r.orderNo || r.orderId })
                            }}
                            className="font-mono font-bold text-rex-600 dark:text-rex-400 hover:underline cursor-pointer"
                          >
                            {r.orderNo || r.orderId}
                          </button>
                          <div className="text-[10px] text-muted mt-0.5">
                            {(r.items || []).length} item(s)
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-center font-mono">
                          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-surface2 border border-theme-subtle text-[11px]">
                            <span className="text-secondary">Disp: <strong>{dispQ}</strong></span>
                            <span className="text-muted">−</span>
                            <span className="text-rose-600 dark:text-rose-400 font-bold">Ret: {retQ}</span>
                            <span className="text-muted">=</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">Net: {netQ}</span>
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono font-bold text-rose-600 dark:text-rose-400">
                          <div>{formatCurrency(Number(r.returnTotal || 0), false, cur)}</div>
                          <UsdLkrHint amount={Number(r.returnTotal || 0)} currency={cur} />
                        </td>
                        <td className="px-3.5 py-3 max-w-[220px]">
                          <span className={`inline-block text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${
                            r.restockToInventory
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                          }`}>
                            {r.restockToInventory ? 'Restocked' : 'Not Restocked'}
                          </span>
                          {r.reason && (
                            <div className="text-[11px] text-secondary truncate mt-1" title={r.reason}>
                              {r.reason}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              icon={Printer}
                              onClick={() => setPrintReturnNote(r)}
                              className="h-7 text-[11px] px-2.5 text-rose-600 border-rose-500/30 hover:bg-rose-500/10"
                            >
                              View / Print
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                {salesReturns.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted">
                      <RotateCcw size={28} className="mx-auto mb-2 opacity-30 text-rose-500" />
                      <p className="text-sm font-bold text-primary">No Sales Return Notes Recorded</p>
                      <p className="text-xs text-muted mt-0.5">
                        Use "Sales Order Return" in any Sales Order's Actions menu to create a return note.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
        <div className="overflow-x-auto min-h-[380px] pb-28 custom-scrollbar">
          <table className="w-full text-left">
            <thead className="bg-surface2/60 border-b border-theme-subtle text-[11px] font-semibold text-muted uppercase tracking-wider select-none">
              <tr>
                <th 
                  onClick={() => handleToggleOrderSort('orderNo')}
                  className="px-2 py-2 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                >
                  <div className="flex items-center">
                    <span>Order # & Date</span>
                    {renderOrderSortIndicator('orderNo')}
                  </div>
                </th>
                <th 
                  onClick={() => handleToggleOrderSort('customer')}
                  className="px-2 py-2 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                >
                  <div className="flex items-center">
                    <span>Customer</span>
                    {renderOrderSortIndicator('customer')}
                  </div>
                </th>
                <th 
                  onClick={() => handleToggleOrderSort('product')}
                  className="px-2 py-2 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                >
                  <div className="flex items-center">
                    <span>Product Ordered</span>
                    {renderOrderSortIndicator('product')}
                  </div>
                </th>
                <th 
                  onClick={() => handleToggleOrderSort('qty')}
                  className="px-1.5 py-2 text-center cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                >
                  <div className="flex items-center justify-center">
                    <span>Qty</span>
                    {renderOrderSortIndicator('qty')}
                  </div>
                </th>
                {!isStoreRole && (
                  <th 
                    onClick={() => handleToggleOrderSort('value')}
                    className="px-2 py-2 text-right cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                  >
                    <div className="flex items-center justify-end">
                      <span>Value</span>
                      {renderOrderSortIndicator('value')}
                    </div>
                  </th>
                )}
                <th className="px-1.5 py-2 text-center">Traceability</th>
                <th 
                  onClick={() => handleToggleOrderSort('status')}
                  className="px-1.5 py-2 text-center cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                >
                  <div className="flex items-center justify-center">
                    <span>Status</span>
                    {renderOrderSortIndicator('status')}
                  </div>
                </th>
                <th className="px-2 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-theme-subtle/30 text-xs">
              {paginatedOrders.map((order, idx) => {
                const prod = inventoryProductMap.get(order.productId)
                const inStockNow = Number(prod?.quantity || 0)
                const isShort = inStockNow < Number(order.qty) && !order.isDispatched

                // Parse items if available
                let orderItems: any[] = []
                if (order.items) {
                  try {
                    orderItems = typeof order.items === 'string' ? JSON.parse(order.items) : order.items
                  } catch (e) {
                    orderItems = []
                  }
                }

                // Match linked Work Order if created (O(1) fast lookup)
                const existingWO = (order.orderNo && workOrdersByOrderNo.get(order.orderNo)) ||
                  (order.quoteId && workOrdersByOrderNo.get(String(order.quoteId))) ||
                  (order.id && workOrdersByOrderNo.get(order.id)) ||
                  null;

                const oNoKey = String(order.orderNo || '').trim().toLowerCase();
                const qNoKey = String(order.quotationNo || '').trim().toLowerCase();
                const oIdKey = String(order.id || '').trim().toLowerCase();
                const recs = (oNoKey && receiptsByOrderNoMap.get(oNoKey)) ||
                  (qNoKey && receiptsByOrderNoMap.get(qNoKey)) ||
                  (oIdKey && receiptsByOrderNoMap.get(oIdKey)) ||
                  [];
                const totalAdv = recs.reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);
                const latestRec = recs.length > 0 ? recs[recs.length - 1] : null;

                const linkedProforma = (order.orderNo && proformaInvoicesMap.get(order.orderNo)) ||
                  (order.id && proformaInvoicesMap.get(order.id)) ||
                  (order.quotationNo && proformaInvoicesMap.get(order.quotationNo)) ||
                  null;

                const linkedInvoice = (order.invoiceId && taxInvoicesMap.get(order.invoiceId)) ||
                  (order.invoiceNo && taxInvoicesMap.get(order.invoiceNo)) ||
                  (order.orderNo && taxInvoicesMap.get(order.orderNo)) ||
                  null;
                const isInvoicePaid = linkedInvoice?.status === 'paid' || order.paymentStatus === 'Paid';
                const isInvoicePartPaid = linkedInvoice?.status === 'partially_paid' || order.paymentStatus === 'Partially Paid';
                
                const linkedCust = customers.find((c: any) => c.id === order.customerId || c.company === order.customerName || c.name === order.customerName) ||
                                   leads.find((l: any) => l.id === order.customerId || l.companyName === order.customerName || l.name === order.customerName);
                const linkedQ = (rawQuotations || []).find((q: any) => 
                  (q.quotationNo && (q.quotationNo === order.quotationNo || q.quotationNo === order.quoteId)) ||
                  (q.id && (String(q.id) === String(order.quoteId) || String(q.id) === String(order.quotationNo)))
                );
                let linkedQData: any = {};
                if (linkedQ?.data) {
                  try { linkedQData = typeof linkedQ.data === 'string' ? JSON.parse(linkedQ.data) : linkedQ.data; } catch {}
                }
                const isOrderUSD = Boolean(
                  order.currency === 'USD' || 
                  order.taxProfileId === 'tp_export_zero_rated' || 
                  order.isForeign || 
                  linkedQ?.currency === 'USD' || 
                  linkedQData?.currency === 'USD' ||
                  linkedCust?.currency === 'USD' || 
                  linkedCust?.isForeign
                );
                const orderCurrency = isOrderUSD ? 'USD' : (order.currency || 'LKR');
                const isUnapprovedOrder = ['pending approval', 'pending advance approval'].includes(String(order.status || '').trim().toLowerCase());

                return (
                  <tr
                    key={order.id}
                    className={`h-[60px] transition-colors ${
                      isUnapprovedOrder
                        ? 'opacity-65 grayscale-[45%] bg-surface2/60 border-l-4 border-l-amber-500 hover:opacity-85 row-approval-pending-watermark'
                        : 'hover:bg-surface2/40'
                    } ${openActionOrderId === order.id ? 'relative z-50 bg-surface2/60' : 'relative z-0'}`}
                  >
                    {/* Order No & Dates */}
                    <td className="px-2 py-1">
                      <div className="flex flex-col">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isOrderUSD && (
                            <span className="w-2 h-2 rounded-full bg-blue-500 inline-block shrink-0 shadow-sm shadow-blue-500/50" title="USD Export Sales Order" />
                          )}
                          <span className="font-mono font-bold text-xs text-blue-600 dark:text-blue-400">
                            {order.orderNo}
                          </span>
                          {(Boolean(order.isRework) || /^SO-RE-/i.test(String(order.orderNo || ''))) && (
                            <span
                              className="px-1.5 py-0.2 text-[9px] font-mono font-extrabold bg-rex-500/15 text-rex-600 dark:text-rex-400 border border-rex-500/30 rounded uppercase"
                              title={order.reworkReason ? `Rework Reason: ${order.reworkReason}` : 'Rework Sales Order'}
                            >
                              REWORK
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenChangeOrderNoModal(order);
                            }}
                            title="Change Sales Order Number"
                            className="p-0.5 text-muted hover:text-amber-600 hover:bg-amber-500/10 transition-colors rounded"
                          >
                            <Edit3 size={11} />
                          </button>
                        </div>
                        {(order.reworkReason || /\[Rework Reason:/i.test(String(order.notes || ''))) && (
                          <div className="text-[9.5px] text-rex-600 dark:text-rex-400 font-medium truncate max-w-[175px] leading-tight" title={order.reworkReason || order.notes}>
                            {order.reworkReason || (String(order.notes || '').match(/\[Rework Reason:\s*([^\]]+)\]/i)?.[1] || '')}
                          </div>
                        )}
                        {(() => {
                          const isReworkOrder = Boolean(order.isRework) || /^SO-RE-/i.test(String(order.orderNo || ''));
                          if (isReworkOrder) {
                            const parentNo =
                              order.parentOrderNo ||
                              (String(order.orderNo || '').match(/^SO-RE-(.+)-\d+$/i)?.[1]
                                ? `SO-${String(order.orderNo || '').match(/^SO-RE-(.+)-\d+$/i)?.[1]}`
                                : null);
                            if (!parentNo) return null;
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSearch(parentNo);
                                }}
                                className="text-[9.5px] font-mono text-secondary hover:text-blue-600 dark:hover:text-blue-400 hover:underline flex items-center gap-1 mt-0.5 cursor-pointer text-left"
                                title={`Click to view original Sales Order ${parentNo}`}
                              >
                                <RotateCcw size={9} className="text-rex-500 shrink-0" />
                                <span>Original SO: <strong>{parentNo}</strong></span>
                              </button>
                            );
                          }

                          // Check if this original SO has any linked Rework Sales Orders
                          const baseCode = String(order.orderNo || '').replace(/^SO-/i, '');
                          const childReworks = (orders || []).filter(
                            (ro: any) =>
                              ro.id !== order.id &&
                              ((ro.parentOrderId && String(ro.parentOrderId) === String(order.id)) ||
                                (ro.parentOrderNo && String(ro.parentOrderNo).toUpperCase() === String(order.orderNo || '').toUpperCase()) ||
                                (baseCode && String(ro.orderNo || '').toUpperCase().startsWith(`SO-RE-${baseCode.toUpperCase()}-`)))
                          );
                          if (childReworks.length === 0) return null;

                          return (
                            <div className="flex items-center gap-1 flex-wrap mt-0.5">
                              {childReworks.map((rw: any) => (
                                <button
                                  key={rw.id || rw.orderNo}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSearch(rw.orderNo);
                                  }}
                                  className="px-1.5 py-0.2 rounded bg-rex-500/10 hover:bg-rex-500/20 text-rex-600 dark:text-rex-400 border border-rex-500/25 font-mono font-bold text-[9.5px] flex items-center gap-1 cursor-pointer transition-colors"
                                  title={`Linked Rework Order: ${rw.orderNo}${rw.reworkReason ? ` (${rw.reworkReason})` : ''}`}
                                >
                                  <RotateCcw size={8} />
                                  <span>{rw.orderNo}</span>
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                        {(() => {
                          const isPoPending = isOrderPoPending(order);
                          const hasPo = order.customerPoNo && !isPoPending && order.customerPoNo !== 'WITHOUT PO';
                          const isWithoutPo = order.customerPoNo === 'WITHOUT PO';

                          if (isPoPending) {
                            return (
                              <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                                <span className="text-[9.5px] font-mono font-bold px-1 py-0.2 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1" title="Customer PO is Pending - Dispatch & Final Invoice Blocked">
                                  <Clock size={9} /> PO Pending
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setRecordPoOrder(order);
                                  }}
                                  className="text-[9.5px] text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-0.5 font-bold"
                                  title="Record and attach customer PO"
                                >
                                  + Attach PO
                                </button>
                              </div>
                            );
                          }

                          if (hasPo) {
                            const hasAttachment = Boolean(order.customerPoAttachment);
                            return (
                              <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                                <span className="text-[9.5px] font-mono font-bold px-1 py-0.2 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30" title={`Customer PO: ${order.customerPoNo}`}>
                                  PO: {order.customerPoNo}
                                </span>
                                {hasAttachment ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setViewPoOrder(order);
                                    }}
                                    className="text-[9.5px] text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-0.5 font-bold"
                                    title="Customer PO Document Attached - View Document & Details"
                                  >
                                    <Paperclip size={9} className="text-emerald-500" /> View Doc
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setRecordPoOrder(order);
                                    }}
                                    className="text-[9.5px] text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-0.5 font-medium"
                                    title="Upload & Attach Customer PO Document"
                                  >
                                    + Attach Doc
                                  </button>
                                )}
                              </div>
                            );
                          }

                          if (isWithoutPo) {
                            return (
                              <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                                <span className="text-[9.5px] font-mono font-semibold px-1 py-0.2 bg-slate-500/10 text-slate-600 dark:text-slate-300 border border-slate-500/30">
                                  Without PO
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setRecordPoOrder(order);
                                  }}
                                  className="text-[9.5px] text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-0.5 font-medium"
                                  title="Add Customer PO"
                                >
                                  + Add PO
                                </button>
                              </div>
                            );
                          }

                          return (
                            <div className="mt-0.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRecordPoOrder(order);
                                }}
                                className="text-[9.5px] text-muted hover:text-blue-600 hover:underline flex items-center gap-0.5"
                                title="Attach Customer Purchase Order"
                              >
                                + Add PO
                              </button>
                            </div>
                          );
                        })()}
                        <div className="text-[9.5px] text-muted flex items-center gap-1 font-mono mt-0.5 whitespace-nowrap">
                          <Calendar size={9} className="shrink-0" />
                          <span>{formatDate(order.orderDate)}</span>
                          {order.targetDeliveryDate && (
                            <span className="text-secondary font-medium">• Due {formatDate(order.targetDeliveryDate)}</span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Customer & Company */}
                    <td className="px-2 py-1 max-w-[155px]">
                      <div className="flex flex-col min-w-0">
                        <span className="font-semibold text-xs text-primary truncate leading-tight" title={order.customerCompany || linkedCust?.company || order.customerName}>
                          {order.customerCompany || linkedCust?.company || order.customerName}
                        </span>
                        {(order.customerCompany || linkedCust?.company) && order.customerName && (order.customerCompany || linkedCust?.company) !== order.customerName && (
                          <span className="text-[11px] text-secondary truncate leading-tight font-medium" title={order.customerName}>
                            {order.customerName}
                          </span>
                        )}
                        {order.attention && order.attention !== order.customerName && order.attention !== order.customerCompany && (
                          <span className="text-[10px] text-muted truncate leading-tight">
                            Attn: {order.attention}
                          </span>
                        )}
                        {order.customerPhone && (
                          <span className="text-[9.5px] text-muted font-mono flex items-center gap-1 mt-0.5 leading-tight">
                            <Phone size={9} /> {order.customerPhone}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Product & Line Items */}
                    <td className="px-2 py-1 max-w-[165px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <div className="w-5 h-5 rounded-none bg-blue-500/10 text-blue-500 border border-blue-500/20 flex items-center justify-center shrink-0">
                          {prod?.imageUrl ? (
                            <img src={prod.imageUrl} alt="" className="w-full h-full object-cover rounded-none" />
                          ) : (
                            <Package size={11} />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 flex-nowrap">
                            <span className="font-semibold text-xs text-primary truncate max-w-[130px] leading-tight" title={order.productName}>
                              {order.productName || (orderItems.length > 0 ? orderItems[0].description : 'Finished Goods')}
                            </span>
                            {orderItems.length > 1 && (
                              <span className="text-[9px] font-mono px-1 py-0 rounded-none bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                                +{orderItems.length - 1}
                              </span>
                            )}
                          </div>
                          {order.productSku && (
                            <span className="text-[9.5px] font-mono text-muted block leading-tight">{order.productSku}</span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Qty & Incremental Dispatch Progress */}
                    <td className="px-1.5 py-1 text-center">
                      {(() => {
                        const totalQty = Math.max(1, Number(order.qty || 1));
                        const dispatchedQty = Number(order.dispatchedQty || (order.isDispatched ? totalQty : 0));
                        const pct = Math.min(100, Math.round((dispatchedQty / totalQty) * 100));
                        const isPartial = dispatchedQty > 0 && dispatchedQty < totalQty;
                        const isComplete = dispatchedQty >= totalQty;

                        return (
                          <div className="flex flex-col items-center gap-0.5">
                            <span className="font-mono font-bold text-xs text-primary leading-tight whitespace-nowrap">
                              {order.qty} pcs
                            </span>
                            <div className="w-16 h-1 bg-surface2 border border-theme-subtle overflow-hidden">
                              <div
                                className={`h-full transition-all duration-300 ${isComplete ? 'bg-emerald-500' : (isPartial ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700')}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-[9px] font-mono text-muted leading-tight whitespace-nowrap">
                              {dispatchedQty}/{totalQty} disp.
                            </span>
                            {(() => {
                              const ordReturns = orderReturnsMap.get(String(order.id)) || orderReturnsMap.get(String(order.orderNo)) || [];
                              const retQty = ordReturns.reduce((s: number, r: any) => s + Number(r.totalReturnedQty || 0), 0);
                              if (retQty <= 0) return null;
                              const netDisp = Math.max(0, dispatchedQty - retQty);
                              return (
                                <div className="flex flex-col items-center gap-0.5 mt-0.5">
                                  <span className="text-[9px] font-mono font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 px-1.5 py-0.2 rounded border border-rose-500/25">
                                    Returned: {retQty} • Net: {netDisp}
                                  </span>
                                  <div className="flex items-center gap-1 flex-wrap justify-center">
                                    {ordReturns.map((rn: any) => (
                                      <button
                                        key={rn.id}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setPrintReturnNote(rn);
                                        }}
                                        className="text-[8.5px] font-mono font-bold text-rose-600 hover:underline cursor-pointer"
                                        title={`View / Print Return Note ${rn.returnNo || rn.id}`}
                                      >
                                        {rn.returnNo || rn.id}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              );
                            })()}
                            {isPartial && (
                              <span className="text-[8.5px] font-mono font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 px-1 py-0 rounded border border-amber-500/20">
                                Partial ({pct}%)
                              </span>
                            )}
                            {isComplete && (
                              <span className="text-[8.5px] font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1 py-0 rounded border border-emerald-500/20">
                                Complete (100%)
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>

                    {/* Value & Advance Proforma */}
                    {!isStoreRole && (
                      <td className="px-2 py-1 text-right">
                        <div className="flex flex-col items-end gap-0.5">
                          {(() => {
                            const isReworkRow = Boolean(order.isRework) || /^SO-RE-/i.test(String(order.orderNo || ''));
                            const billingMode =
                              order.reworkBillingMode ||
                              (/\[Rework Billing:\s*To Be Decided Later\]/i.test(String(order.notes || ''))
                                ? 'tbd'
                                : /\[Rework Billing:\s*Non-Paid/i.test(String(order.notes || ''))
                                ? 'non_paid'
                                : isReworkRow && Number(order.totalPrice || 0) === 0
                                ? 'tbd'
                                : null);

                            if (isReworkRow && billingMode === 'tbd') {
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setReworkModalState({ order, mode: 'update_billing' });
                                  }}
                                  className="px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-mono font-bold text-[10.5px] cursor-pointer transition-colors"
                                  title="Click to decide Paid / Non-Paid & enter custom rework amount"
                                >
                                  Amount: TBD (Decide)
                                </button>
                              );
                            }

                            if (isReworkRow && billingMode === 'non_paid') {
                              return (
                                <div className="flex flex-col items-end gap-0.5">
                                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-mono font-bold text-[10.5px]">
                                    FREE (Non-Paid Rework)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setReworkModalState({ order, mode: 'update_billing' });
                                    }}
                                    className="text-[9.5px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                  >
                                    Change Billing
                                  </button>
                                </div>
                              );
                            }

                            return (
                              <>
                                <span className="font-mono font-bold text-xs text-primary whitespace-nowrap">
                                  {formatCurrency(order.totalPrice, false, orderCurrency)}
                                </span>
                                <UsdLkrHint amount={order.totalPrice} currency={orderCurrency} />
                                {isReworkRow && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setReworkModalState({ order, mode: 'update_billing' });
                                    }}
                                    className="text-[9.5px] text-rex-600 dark:text-rex-400 hover:underline font-semibold cursor-pointer"
                                  >
                                    Paid Rework (Edit Amount)
                                  </button>
                                )}
                              </>
                            );
                          })()}
                          {(() => {
                            let vat = Number(order.vatAmount || 0);
                            let sscl = Number(order.ssclAmount || 0);
                            const totalTax = Number(order.taxAmount || 0);
                            const isInclusive = Boolean(order.isTaxInclusive);

                            // Fallback derivation if vatAmount/ssclAmount were not directly stored
                            if (vat === 0 && sscl === 0 && totalTax > 0) {
                              const rate = Number(order.taxRate || 0);
                              if (Math.abs(rate - 18) < 0.1) {
                                vat = totalTax;
                              } else if (Math.abs(rate - 2.5) < 0.1) {
                                sscl = totalTax;
                              } else if (rate >= 20 || String(order.taxProfileId || '').includes('sscl')) {
                                const base = isInclusive ? (Number(order.totalPrice || 0) / 1.2095) : (Number(order.subtotal || 0));
                                sscl = Number((base * 0.025).toFixed(2));
                                vat = Number((totalTax - sscl).toFixed(2));
                              } else {
                                vat = totalTax;
                              }
                            }

                            if (vat > 0 || sscl > 0) {
                              return (
                                <div className="flex flex-col items-end gap-0.5 mt-0.5">
                                  <div className="flex items-center gap-1 text-[9px] font-mono font-medium whitespace-nowrap">
                                    {sscl > 0 && (
                                      <span className="text-amber-700 dark:text-amber-300 bg-amber-500/10 px-1 py-0 rounded border border-amber-500/20 whitespace-nowrap" title="Social Security Contribution Levy (2.5%)">
                                        SSCL: {formatCurrency(sscl, false, orderCurrency)}
                                      </span>
                                    )}
                                    {vat > 0 && (
                                      <span className="text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 px-1 py-0 rounded border border-indigo-500/20 whitespace-nowrap" title="Value Added Tax (18%)">
                                        VAT: {formatCurrency(vat, false, orderCurrency)}
                                      </span>
                                    )}
                                  </div>
                                  {isInclusive && (
                                    <span className="text-[8.5px] text-muted italic">
                                      (Extracted from Total)
                                    </span>
                                  )}
                                </div>
                              );
                            }
                            if (totalTax > 0) {
                              return (
                                <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-medium">
                                  Tax: {formatCurrency(totalTax, false, orderCurrency)}
                                </span>
                              );
                            }
                            return (
                              <span className="text-[10px] font-mono text-muted">
                                Tax: 0.00
                              </span>
                            );
                          })()}
                          {linkedProforma && (
                            <div className="flex flex-col items-end">
                              <button
                                type="button"
                                onClick={() => handleOpenPrintProforma(linkedProforma, order)}
                                className="text-[10px] font-mono font-bold px-1.5 py-0.5 bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 hover:bg-blue-500/25 flex items-center gap-1 transition-colors mt-0.5"
                                title={`Advance Proforma: ${linkedProforma.invoiceNo || linkedProforma.id}`}
                              >
                                <FileText size={10} /> Proforma: {formatCurrency(Number(linkedProforma.total || 0), false, (isOrderUSD || linkedProforma.currency === 'USD' || linkedProforma.currency === '$') ? 'USD' : (linkedProforma.currency || orderCurrency))}
                              </button>
                              <UsdLkrHint amount={Number(linkedProforma.total || 0)} currency={(isOrderUSD || linkedProforma.currency === 'USD' || linkedProforma.currency === '$') ? 'USD' : (linkedProforma.currency || orderCurrency)} />
                            </div>
                          )}
                        </div>
                      </td>
                    )}

                    {/* Traceability Dropdown with Glowing Lamp */}
                    <td className="px-1.5 py-1 text-center">
                      <TraceabilityDropdown
                        title={`Order #${order.orderNo}`}
                        traces={(() => {
                          const traces: TraceNode[] = [];
                          const isReworkOrder = Boolean(order.isRework) || /^SO-RE-/i.test(String(order.orderNo || ''));
                          if (isReworkOrder) {
                            const parentNo =
                              order.parentOrderNo ||
                              (String(order.orderNo || '').match(/^SO-RE-(.+)-\d+$/i)?.[1]
                                ? `SO-${String(order.orderNo || '').match(/^SO-RE-(.+)-\d+$/i)?.[1]}`
                                : null);
                            if (parentNo) {
                              traces.push({
                                type: 'order',
                                title: 'Original Sales Order',
                                reference: parentNo,
                                subtitle: order.reworkReason ? `Rework Reason: ${order.reworkReason}` : 'Parent Sales Order',
                                statusBadge: { label: 'Original SO', variant: 'info' },
                                navigateUrl: `/crm/sales-orders?search=${encodeURIComponent(parentNo)}`
                              });
                            }
                          } else {
                            const baseCode = String(order.orderNo || '').replace(/^SO-/i, '');
                            const childReworks = (orders || []).filter(
                              (ro: any) =>
                                ro.id !== order.id &&
                                ((ro.parentOrderId && String(ro.parentOrderId) === String(order.id)) ||
                                  (ro.parentOrderNo && String(ro.parentOrderNo).toUpperCase() === String(order.orderNo || '').toUpperCase()) ||
                                  (baseCode && String(ro.orderNo || '').toUpperCase().startsWith(`SO-RE-${baseCode.toUpperCase()}-`)))
                            );
                            childReworks.forEach((rw: any) => {
                              traces.push({
                                type: 'order',
                                title: 'Rework Sales Order',
                                reference: rw.orderNo,
                                subtitle: rw.reworkReason ? `Reason: ${rw.reworkReason}` : 'Linked Rework Order',
                                statusBadge: { label: 'Rework SO', variant: 'warning' },
                                navigateUrl: `/crm/sales-orders?search=${encodeURIComponent(rw.orderNo)}`
                              });
                            });
                          }
                          if (order.quotationNo) {
                            traces.push({
                              type: 'quotation',
                              title: 'Quotation',
                              reference: order.quotationNo,
                              subtitle: 'Linked commercial quotation',
                              statusBadge: { label: 'Quote', variant: 'info' },
                              navigateUrl: `/crm/quotations?search=${encodeURIComponent(order.quotationNo)}`
                            });
                          }
                          if (existingWO) {
                            traces.push({
                              type: 'work_order',
                              title: 'Work Order',
                              reference: existingWO.orderNo || existingWO.id,
                              subtitle: `Production Job • ${existingWO.title || ''}`,
                              statusBadge: { 
                                label: existingWO.status || 'In Production', 
                                variant: existingWO.status === 'Completed' ? 'success' : 'warning' 
                              },
                              navigateUrl: `/production/work-orders?search=${encodeURIComponent(existingWO.orderNo || existingWO.id)}`
                            });
                          }
                          if (order.customerPoNumber) {
                            traces.push({
                              type: 'po',
                              title: 'Customer PO',
                              reference: order.customerPoNumber,
                              subtitle: 'Customer Purchase Order',
                              statusBadge: { label: 'Customer PO', variant: 'info' }
                            });
                          }
                          if (linkedProforma) {
                            traces.push({
                              type: 'proforma',
                              title: 'Advance Proforma Invoice',
                              reference: linkedProforma.invoiceNo || linkedProforma.id,
                              subtitle: `Advance Deposit: ${formatCurrency(Number(linkedProforma.total || 0), false, (isOrderUSD || linkedProforma.currency === 'USD' || linkedProforma.currency === '$') ? 'USD' : (linkedProforma.currency || orderCurrency))}`,
                              statusBadge: { label: 'Proforma', variant: 'info' },
                              onClick: () => handleOpenPrintProforma(linkedProforma, order)
                            });
                          }
                          let pastDispatches: any[] = [];
                          try {
                            pastDispatches = typeof order.dispatches === 'string' ? JSON.parse(order.dispatches || '[]') : (order.dispatches || []);
                          } catch (e) {
                            pastDispatches = [];
                          }

                          if (pastDispatches.length > 0) {
                            pastDispatches.forEach((dp: any, dpIdx: number) => {
                              const gpRef = dp.gatePassId || dp.dispatchNo || order.gatePassNo;
                              traces.push({
                                type: 'gate_pass',
                                title: `Gate Pass (Batch ${dpIdx + 1})`,
                                reference: gpRef,
                                subtitle: `${dp.dispatchedQty} pcs dispatched`,
                                statusBadge: {
                                  label: dp.isFinalDispatch ? 'Final Batch' : 'Partial Batch',
                                  variant: 'success'
                                },
                                onClick: () => handleViewGatePass(order, gpRef)
                              });
                            });
                          } else if (order.gatePassNo) {
                            traces.push({
                              type: 'gate_pass',
                              title: 'Security Gate Pass',
                              reference: order.gatePassNo,
                              subtitle: order.isDispatched ? 'Dispatched from Premises' : 'Gate Pass Issued',
                              statusBadge: { 
                                label: order.isDispatched ? 'Dispatched' : 'Gate Pass', 
                                variant: order.isDispatched ? 'success' : 'info' 
                              },
                              onClick: () => handleViewGatePass(order)
                            });
                          }

                          // Link all matched invoices (including multiple partial dispatch invoices!)
                          const allLinkedOrderInvoices = (allInvoices || []).filter((inv: any) =>
                            (!inv.isProforma && inv.invoiceType !== 'proforma' && !inv.invoiceNo?.startsWith('PI-') && !inv.id?.startsWith('PI-')) &&
                            (
                              (inv.orderNo && order.orderNo && String(inv.orderNo) === String(order.orderNo)) ||
                              (inv.orderId && order.id && String(inv.orderId) === String(order.id)) ||
                              (order.invoiceId && (String(inv.id) === String(order.invoiceId) || String(inv.invoiceNo) === String(order.invoiceId))) ||
                              (order.invoiceNo && String(order.invoiceNo).split(', ').includes(inv.invoiceNo))
                            )
                          );

                          if (allLinkedOrderInvoices.length > 0) {
                            allLinkedOrderInvoices.forEach((invItem: any) => {
                              const isPaid = invItem.status === 'paid';
                              const isPartPaid = invItem.status === 'partial' || invItem.status === 'partially_paid' || Number(invItem.paidAmount || 0) > 0;
                              traces.push({
                                type: 'invoice',
                                title: invItem.dispatchNo ? `Tax Inv (${invItem.dispatchNo})` : 'Tax Invoice',
                                reference: invItem.invoiceNo || invItem.id,
                                subtitle: isPaid ? 'Paid in Full' : (isPartPaid ? `Part Paid: ${formatCurrency(invItem.paidAmount || 0, false, invItem.currency || orderCurrency)}` : 'Awaiting Payment'),
                                statusBadge: {
                                  label: isPaid ? 'Paid' : isPartPaid ? 'Part Paid' : 'Unpaid',
                                  variant: isPaid ? 'success' : isPartPaid ? 'warning' : 'danger'
                                },
                                navigateUrl: `/finance/invoices?search=${encodeURIComponent(invItem.invoiceNo || invItem.id)}`
                              });
                            });
                          } else if (order.invoiceNo || linkedInvoice) {
                            const invNo = linkedInvoice?.invoiceNo || order.invoiceNo;
                            traces.push({
                              type: 'invoice',
                              title: 'Tax Invoice',
                              reference: invNo,
                              subtitle: isInvoicePaid ? 'Payment Confirmed in Full' : (isInvoicePartPaid ? `Partially Paid: ${formatCurrency(linkedInvoice?.paidAmount || 0, false, linkedInvoice?.currency || orderCurrency)}` : 'Awaiting Payment'),
                              statusBadge: { 
                                label: isInvoicePaid ? 'Paid' : isInvoicePartPaid ? 'Part Paid' : 'Unpaid', 
                                variant: isInvoicePaid ? 'success' : isInvoicePartPaid ? 'warning' : 'danger' 
                              },
                              navigateUrl: `/finance/invoices?search=${encodeURIComponent(invNo)}`
                            });
                          }
                          if (totalAdv > 0 && latestRec) {
                            traces.push({
                              type: 'receipt',
                              title: 'Advance Payment',
                              reference: latestRec.receiptNo || 'Payment Receipt',
                              subtitle: `Advance Paid: ${formatCurrency(totalAdv, false, orderCurrency)}`,
                              statusBadge: { label: 'Advance Paid', variant: 'success' },
                              onClick: () => {
                                setActivePrintReceipt({
                                  ...latestRec,
                                  orderNo: order.orderNo,
                                  totalQuoted: Number(order.totalPrice || 0)
                                });
                                setPrintReceiptModalOpen(true);
                              }
                            });
                          }
                          return traces;
                        })()}
                      />
                    </td>

                    {/* Status */}
                    <td className="px-1.5 py-1 text-center">
                      <div className="flex items-center justify-center gap-1 whitespace-nowrap">
                        <Badge
                          variant={
                            order.status === 'Cancelled' ? 'error' :
                            order.status === 'Dispatched' ? 'success' :
                            order.status === 'In Production' ? 'warning' :
                            (order.status === 'Pending Approval' || order.status === 'Pending Advance Approval') ? 'warning' :
                            order.status === 'Ready to Dispatch' ? 'info' : 'default'
                          }
                          size="sm"
                          className="whitespace-nowrap px-1.5"
                        >
                          {order.status === 'Pending Approval' ? 'Pending Appr.' : order.status}
                        </Badge>
                        {(order.materialStatus || existingWO?.materialStatus) && (
                          <span
                            title={order.materialAlert || existingWO?.materialAlert || 'Material status notice'}
                            className={`inline-flex items-center gap-0.5 text-[8.5px] font-bold px-1 py-0 border whitespace-nowrap ${
                              (order.materialStatus || existingWO?.materialStatus || '').includes('Shortage') || (order.materialStatus || existingWO?.materialStatus || '').includes('Pending')
                                ? 'bg-amber-500/10 text-amber-600 border-amber-500/30'
                                : (order.materialStatus || existingWO?.materialStatus || '').includes('MR')
                                ? 'bg-blue-500/10 text-blue-600 border-blue-500/30'
                                : 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                            }`}
                          >
                            ⚠️ {order.materialStatus || existingWO?.materialStatus}
                          </span>
                        )}
                      </div>
                      {isUnapprovedOrder && (
                        <div className="mt-0.5 flex items-center justify-center gap-1 whitespace-nowrap">
                          <span
                            title={[
                              'NOT APPROVED • Awaiting Finance Confirmation',
                              Boolean(order.advanceResponsibilityAccepted) ? `Resp: ${order.advanceResponsibilityBy || 'Creator'}` : '',
                              (Boolean(order.vatCertMissing) || String(order.notes || '').includes('VAT Certificate Missing')) ? 'VAT Certificate Missing' : ''
                            ].filter(Boolean).join(' · ')}
                            className="text-[8px] font-mono font-bold px-1 py-0 bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35 uppercase whitespace-nowrap"
                          >
                            NOT APPROVED
                            {(Boolean(order.vatCertMissing) || String(order.notes || '').includes('VAT Certificate Missing')) ? ' · NO VAT' : ''}
                          </span>
                          {order.advanceReceiptAttachment && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDataUriOrUrl(resolveFileUrl(order.advanceReceiptAttachment) || order.advanceReceiptAttachment, `Advance_Receipt_${order.orderNo}`);
                              }}
                              className="text-[8.5px] underline text-blue-600 dark:text-blue-400 font-semibold cursor-pointer whitespace-nowrap"
                              title="View Uploaded Advance Receipt"
                            >
                              Receipt
                            </button>
                          )}
                          {!order.advanceReceiptAttachment && Boolean(order.advanceResponsibilityAccepted) && (
                            <span
                              className="text-[8px] text-amber-700 dark:text-amber-300 font-semibold truncate max-w-[55px]"
                              title={`Payment Responsibility Accepted by ${order.advanceResponsibilityBy || 'Creator'}`}
                            >
                              {order.advanceResponsibilityBy || 'Resp'}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Compact Dropdown Actions */}
                    <td className="px-2 py-1 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(order)}
                            className="p-1 text-muted hover:text-rose-600 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-colors"
                            title={`Delete Order ${order.orderNo}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                        {renderOrderActions(order, orderItems, existingWO, linkedInvoice, linkedProforma)}
                      </div>
                    </td>
                  </tr>
                )
              })}

              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-muted">
                    <ShoppingCart size={32} className="mx-auto mb-2 opacity-30" />
                    <p className="text-sm font-medium text-primary">
                      {isAnyFilterActive ? 'No sales orders match your filter criteria' : 'No finished goods orders found'}
                    </p>
                    <p className="text-xs text-muted mt-0.5">
                      {isAnyFilterActive
                        ? 'Try adjusting or clearing your status, customer, date range, or search filters.'
                        : 'Create an order to track ready-made product dispatches and customer demand.'}
                    </p>
                    {isAnyFilterActive ? (
                      <Button
                        variant="outline"
                        size="sm"
                        icon={RotateCcw}
                        onClick={handleResetFilters}
                        className="mt-3 font-semibold text-xs"
                      >
                        Reset All Filters
                      </Button>
                    ) : canCreateSalesOrder ? (
                      <Button
                        variant="primary"
                        size="sm"
                        icon={Plus}
                        onClick={() => handleOpenCreateModal()}
                        className="mt-3"
                      >
                        Create First Order
                      </Button>
                    ) : (
                      <p className="mt-3 text-xs text-muted">
                        Sales Orders must be created from an approved Quotation.
                      </p>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        )}

        {activeViewTab === 'orders' && totalOrders > 0 && (
          <div className="p-3 border-t border-theme-subtle">
            <Pagination
              currentPage={safeCurrentPage}
              pageSize={pageSize}
              totalItems={totalOrders}
              onPageChange={setCurrentPage}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setCurrentPage(1);
              }}
              pageSizeOptions={[15, 25, 50, 100]}
              itemLabel="sales orders"
            />
          </div>
        )}
      </GlassCard>

      {/* CREATE / EDIT ORDER MODAL */}
      {showOrderModal && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 bg-ice-blur bg-white/50 dark:bg-white/12 backdrop-blur-md animate-fade-in">
          <div className={`relative w-full bg-surface border border-theme-subtle rounded-none shadow-2xl p-4 sm:p-6 transition-all duration-200 overflow-hidden flex flex-col ${
            isOrderModalExpanded
              ? 'max-w-[98vw] h-[96vh] max-h-[96vh]'
              : 'max-w-5xl xl:max-w-6xl max-h-[92vh]'
          }`}>
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-theme-subtle shrink-0">
              <h3 className="text-base font-bold text-primary flex items-center gap-2 truncate pr-2">
                <ShoppingBag size={18} className="text-blue-600 shrink-0" />
                <span>{editingOrder ? `Edit Sales Order #${formData.orderNo}` : 'New Sales Order'}</span>
              </h3>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsOrderModalExpanded(!isOrderModalExpanded)}
                  title={isOrderModalExpanded ? "Restore standard size" : "Expand width (Full View)"}
                  className="p-1.5 text-muted hover:text-primary hover:bg-surface2 transition-colors cursor-pointer"
                >
                  {isOrderModalExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => setShowOrderModal(false)}
                  title="Close modal"
                  className="p-1.5 text-muted hover:text-primary hover:bg-surface2 transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar pr-1 -mr-1">
              <form onSubmit={handleSaveOrder} className="space-y-4">
              {/* Top Order Type Tab Bar: Standard / FOC / Sundry Jobs / MM Jobs */}
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1.5">
                  Order Type / Job Category
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'standard', label: 'Standard SO', activeCls: 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-white' },
                    { id: 'foc', label: 'FOC (Free of Charge)', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                    { id: 'sundry', label: 'Sundry Jobs', activeCls: 'bg-amber-600 text-white border-amber-600' },
                    { id: 'mm_job', label: 'MM Jobs', activeCls: 'bg-purple-600 text-white border-purple-600' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setFormData((prev) => ({
                          ...prev,
                          jobCategory: tab.id as 'standard' | 'foc' | 'sundry' | 'mm_job',
                          ...(tab.id === 'foc'
                            ? {
                                items: (prev.items || []).map((it: any) => ({ ...it, unitPrice: 0 })),
                                unitPrice: '0',
                                taxRate: 0,
                                taxAmount: 0,
                              }
                            : {}),
                        }));
                      }}
                      className={`py-2 px-3 rounded-lg border text-xs font-bold transition-all text-center ${
                        (formData.jobCategory || 'standard') === tab.id
                          ? `${tab.activeCls} shadow-sm`
                          : 'bg-surface2/50 text-secondary border-theme-subtle hover:bg-surface2 hover:text-primary'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Order Source / Category Switcher */}
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1.5">
                  Order Source / Classification
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSourceChange('from_quote')}
                    className={`flex items-center justify-center gap-2 py-2 px-3 rounded-none border text-xs font-bold transition-all ${
                      formData.orderSource === 'from_quote'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-500/20'
                        : 'bg-surface2/50 text-secondary border-theme-subtle hover:bg-surface2 hover:text-primary'
                    }`}
                  >
                    <FileText size={14} />
                    <span>From Quotation</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSourceChange('ready_made')}
                    className={`flex items-center justify-center gap-2 py-2 px-3 rounded-none border text-xs font-bold transition-all ${
                      formData.orderSource === 'ready_made'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-500/20'
                        : 'bg-surface2/50 text-secondary border-theme-subtle hover:bg-surface2 hover:text-primary'
                    }`}
                  >
                    <Package size={14} />
                    <span>Ready-Made Product</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSourceChange('custom_job')}
                    className={`flex items-center justify-center gap-2 py-2 px-3 rounded-none border text-xs font-bold transition-all ${
                      formData.orderSource === 'custom_job'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-500/20'
                        : 'bg-surface2/50 text-secondary border-theme-subtle hover:bg-surface2 hover:text-primary'
                    }`}
                  >
                    <Factory size={14} />
                    <span>Custom Machining / Job</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-secondary">
                      Sales Order # <span className="text-red-500">*</span>
                    </label>
                    <span className="text-[10px] text-muted font-medium">Custom / Auto</span>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={formData.orderNo}
                      onChange={e => setFormData({ ...formData, orderNo: e.target.value })}
                      placeholder="e.g. SO-26-0042 or Custom SO #"
                      className="w-full input-base font-mono text-xs font-bold text-blue-600 dark:text-blue-400 pr-16"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await fetchNextDocumentNumber('sales_order', { reserve: false });
                          if (res?.formattedNumber) {
                            setFormData(prev => ({ ...prev, orderNo: res.formattedNumber }));
                          }
                        } catch (err) {}
                      }}
                      className="absolute right-1 top-1/2 -translate-y-1/2 px-2 py-0.5 text-[10px] font-bold text-muted hover:text-primary bg-surface2 hover:bg-surface border border-theme-subtle rounded transition-colors cursor-pointer"
                      title="Reset to Next Auto Sequence Number"
                    >
                      Auto #
                    </button>
                  </div>
                  <p className="text-[10px] text-muted mt-0.5">
                    Custom order number ඇතුළත් කළ හැක, නැතහොත් "Auto #" ඔබන්න.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-secondary mb-1">Order Date</label>
                  <input
                    type="date"
                    required
                    value={formData.orderDate}
                    onChange={e => setFormData({ ...formData, orderDate: e.target.value })}
                    className="w-full input-base text-xs"
                  />
                </div>

                {/* 1. FROM QUOTATION PICKER */}
                {formData.orderSource === 'from_quote' && (
                  <div className="sm:col-span-2 space-y-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-secondary mb-1">
                        Select Approved / Sent Quotation (Autocomplete) <span className="text-red-500">*</span>
                      </label>
                      <QuotationAutocomplete
                        value={formData.quoteId}
                        onChange={(qId) => handleQuoteSelect(qId)}
                        quotations={availableQuotations}
                        placeholder="Type quotation # (AHSQ, PROD) or customer name to autocomplete..."
                      />
                    </div>

                    {selectedQuotation && (
                      <div className="p-3 rounded-none bg-blue-500/5 border border-blue-500/20 text-xs space-y-2">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-2">
                            <span className={`px-2.5 py-0.5 rounded-none text-xs font-semibold uppercase tracking-wider ${
                              selectedQuotation.isProd 
                                ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30' 
                                : 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30'
                            }`}>
                              {selectedQuotation.quoteTypeLabel}
                            </span>
                            <span className="font-mono font-bold text-primary">{selectedQuotation.displayNo}</span>
                            <span className="text-muted">• {selectedQuotation.customerDisplayName}</span>
                          </div>
                          <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                            Total: {formatCurrency(selectedQuotation.totalAmt)}
                          </span>
                        </div>

                        {formData.items && formData.items.length > 0 && (
                          <div className="mt-2 border-t border-theme-subtle/50 pt-2.5 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                                <Package size={13} className="text-blue-500" />
                                Quoted Order Line Items ({formData.items.length})
                              </span>
                              <button
                                type="button"
                                onClick={handleAddItemToOrder}
                                className="px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 flex items-center gap-1 transition-colors"
                              >
                                <Plus size={11} /> Add Item
                              </button>
                            </div>

                            <div className="overflow-x-auto border border-theme-subtle bg-surface">
                              <table className="w-full text-left text-xs">
                                <thead className="bg-surface2/60 border-b border-theme-subtle text-[10px] uppercase font-bold text-muted tracking-wider">
                                  <tr>
                                    <th className="px-2.5 py-1.5">Item Description</th>
                                    <th className="px-2 py-1.5 text-right w-20">Qty</th>
                                    <th className="px-2 py-1.5 w-16">Unit</th>
                                    <th className="px-2 py-1.5 text-right w-28">Unit Price</th>
                                    <th className="px-2.5 py-1.5 text-right w-28">Total</th>
                                    <th className="px-1.5 py-1.5 text-center w-8"></th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-theme-subtle/40">
                                  {formData.items.map((it: any, idx: number) => {
                                    const lTot = (Number(it.qty) || 0) * (Number(it.unitPrice) || 0);
                                    return (
                                      <tr key={idx} className="hover:bg-surface2/20">
                                        <td className="p-1.5">
                                          <div className="relative">
                                            <textarea
                                              rows={2}
                                              value={it.description !== undefined ? it.description : (it.productName || '')}
                                              onChange={e => handleItemChangeInOrder(idx, 'description', e.target.value)}
                                              onKeyDown={e => handleBulletKeyDown(e, it.description !== undefined ? it.description : (it.productName || ''), val => handleItemChangeInOrder(idx, 'description', val))}
                                              placeholder="Description (Press Enter for • bullet)..."
                                              className="w-full p-1.5 text-xs font-mono bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none leading-relaxed resize-y"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => handleItemChangeInOrder(idx, 'description', addBulletToText(it.description || it.productName || ''))}
                                              className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5 mt-0.5 cursor-pointer font-medium"
                                              title="Add bullet point"
                                            >
                                              <Plus size={10} /> Add Bullet (•)
                                            </button>
                                          </div>
                                        </td>
                                        <td className="p-1.5 text-right">
                                          <input
                                            type="number"
                                            min="1"
                                            step="any"
                                            value={it.qty}
                                            onChange={e => handleItemChangeInOrder(idx, 'qty', e.target.value)}
                                            className="w-full h-7 px-1 text-right font-mono text-xs font-bold bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none"
                                          />
                                        </td>
                                        <td className="p-1.5">
                                          <input
                                            type="text"
                                            value={it.uom || 'Nos'}
                                            onChange={e => handleItemChangeInOrder(idx, 'uom', e.target.value)}
                                            className="w-full h-7 px-1 text-center font-mono text-xs bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none"
                                          />
                                        </td>
                                        <td className="p-1.5 text-right">
                                          <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            value={it.unitPrice}
                                            onChange={e => handleItemChangeInOrder(idx, 'unitPrice', e.target.value)}
                                            className="w-full h-7 px-1.5 text-right font-mono text-xs font-bold bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none"
                                          />
                                        </td>
                                        <td className="p-1.5 text-right font-mono font-bold text-primary text-[11px]">
                                          {formatCurrency(lTot)}
                                        </td>
                                        <td className="p-1.5 text-center">
                                          {formData.items.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() => handleRemoveItemFromOrder(idx)}
                                              className="p-1 text-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                                              title="Remove item"
                                            >
                                              <Trash2 size={12} />
                                            </button>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-secondary mb-1">
                        Order Title / Job Summary <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.productName}
                        onChange={e => setFormData({ ...formData, productName: e.target.value })}
                        placeholder="Quoted order description"
                        className="w-full input-base text-xs font-medium"
                      />
                    </div>
                  </div>
                )}

                {/* 2. READY-MADE PRODUCT PICKER */}
                {formData.orderSource === 'ready_made' && (
                  <div className="sm:col-span-2 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                        <Package size={13} className="text-blue-500" />
                        Order Finished Products ({(formData.items || []).length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setFormData(prev => {
                            const current = prev.items && prev.items.length > 0 ? [...prev.items] : [];
                            const newItems = [...current, {
                              productId: '',
                              productName: '',
                              productSku: '',
                              description: '',
                              qty: 1,
                              unitPrice: 0,
                              amount: 0,
                              uom: 'Nos'
                            }];
                            return { ...prev, items: newItems };
                          });
                        }}
                        className="px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Plus size={11} /> Add Another Product
                      </button>
                    </div>

                    <div className="space-y-3">
                      {(formData.items && formData.items.length > 0 ? formData.items : [{
                        productId: formData.productId || '',
                        productName: formData.productName || '',
                        productSku: formData.productSku || '',
                        description: '',
                        qty: Number(formData.qty) || 1,
                        unitPrice: Number(formData.unitPrice) || 0,
                        amount: (Number(formData.qty) || 1) * (Number(formData.unitPrice) || 0),
                        uom: 'Nos'
                      }]).map((it: any, itIdx: number) => {
                        const matchedProd = finishedProducts.find(p => p.id === it.productId);
                        const prodStock = Number(matchedProd?.quantity || 0);
                        const prodRequested = Number(it.qty) || 1;
                        const isShort = matchedProd && prodRequested > prodStock;

                        return (
                          <div key={itIdx} className="p-3 bg-surface border border-theme-subtle space-y-2.5 relative">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-secondary uppercase tracking-wider">
                                Product #{itIdx + 1}
                              </span>
                              {(formData.items || []).length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItemFromOrder(itIdx)}
                                  className="text-xs text-rose-500 hover:text-rose-600 flex items-center gap-1 font-semibold"
                                >
                                  <Trash2 size={12} /> Remove
                                </button>
                              )}
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-secondary mb-1">
                                Search Finished Product (Autocomplete) <span className="text-red-500">*</span>
                              </label>
                              <ProductAutocomplete
                                value={it.productId}
                                onChange={(pId) => handleProductSelect(pId, itIdx)}
                                products={finishedProducts}
                                filterType="finished_product"
                                placeholder="Type product name, SKU, or specs to autocomplete..."
                              />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                              <div className="sm:col-span-2">
                                <label className="block text-[11px] font-medium text-secondary mb-1">
                                  Product Name / Title
                                </label>
                                <input
                                  type="text"
                                  value={it.productName || ''}
                                  onChange={e => handleItemChangeInOrder(itIdx, 'productName', e.target.value)}
                                  placeholder="e.g. Standard Gear Shaft"
                                  className="w-full input-base text-xs font-medium"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-secondary mb-1">SKU / Code</label>
                                <input
                                  type="text"
                                  value={it.productSku || ''}
                                  onChange={e => handleItemChangeInOrder(itIdx, 'productSku', e.target.value)}
                                  placeholder="e.g. SKU-1002"
                                  className="w-full input-base font-mono text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-secondary mb-1">Unit</label>
                                <input
                                  type="text"
                                  value={it.uom || 'Nos'}
                                  onChange={e => handleItemChangeInOrder(itIdx, 'uom', e.target.value)}
                                  className="w-full input-base text-xs text-center"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 items-end">
                              <div>
                                <label className="block text-[11px] font-medium text-secondary mb-1">Order Quantity</label>
                                <input
                                  type="number"
                                  min="1"
                                  step="any"
                                  value={it.qty}
                                  onChange={e => handleItemChangeInOrder(itIdx, 'qty', e.target.value)}
                                  className="w-full input-base font-mono font-bold text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-secondary mb-1">Unit Price (Rs)</label>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={it.unitPrice}
                                  onChange={e => handleItemChangeInOrder(itIdx, 'unitPrice', e.target.value)}
                                  className="w-full input-base font-mono font-bold text-xs"
                                />
                              </div>
                              <div className="col-span-2 sm:col-span-1 text-right">
                                <span className="block text-[10px] text-muted uppercase font-bold">Line Total</span>
                                <span className="font-mono font-bold text-primary text-xs">
                                  {formatCurrency((Number(it.qty) || 0) * (Number(it.unitPrice) || 0))}
                                </span>
                              </div>
                            </div>

                            {matchedProd && (
                              <div className="p-2 bg-surface2/50 border border-theme-subtle flex items-center justify-between text-xs">
                                <div className="flex items-center gap-2">
                                  <Package size={13} className="text-rex-600" />
                                  <span>In Stock: <strong className="font-mono text-primary">{prodStock} {matchedProd.uom || 'pcs'}</strong></span>
                                </div>
                                {isShort ? (
                                  <span className="text-xs font-semibold text-amber-500 flex items-center gap-1">
                                    <AlertTriangle size={12} /> Shortage: {prodRequested - prodStock} needed
                                  </span>
                                ) : (
                                  <span className="text-xs font-semibold text-emerald-500 flex items-center gap-1">
                                    <CheckCircle2 size={12} /> In Stock
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. CUSTOM MACHINING / JOB ENTRY */}
                {formData.orderSource === 'custom_job' && (
                  <div className="sm:col-span-2 space-y-3">
                    {/* Line Items Table */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                          <Package size={13} className="text-blue-500" />
                          Order Line Items ({(formData.items || []).length})
                        </span>
                        <button
                          type="button"
                          onClick={handleAddItemToOrder}
                          className="px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Plus size={11} /> Add Item
                        </button>
                      </div>

                      <div className="overflow-x-auto border border-theme-subtle bg-surface">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-surface2/60 border-b border-theme-subtle text-[10px] uppercase font-bold text-muted tracking-wider">
                            <tr>
                              <th className="px-2.5 py-1.5">Item Description</th>
                              <th className="px-2 py-1.5 text-right w-20">Qty</th>
                              <th className="px-2 py-1.5 w-16">Unit</th>
                              <th className="px-2 py-1.5 text-right w-28">Unit Price</th>
                              <th className="px-2.5 py-1.5 text-right w-28">Total</th>
                              <th className="px-1.5 py-1.5 text-center w-8"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-theme-subtle/40">
                            {(formData.items && formData.items.length > 0 ? formData.items : [{
                              productId: 'CUSTOM-ITEM-1',
                              productName: '',
                              description: '',
                              qty: 1,
                              unitPrice: 0,
                              amount: 0,
                              uom: 'Nos'
                            }]).map((it: any, idx: number) => {
                              const lTot = (Number(it.qty) || 0) * (Number(it.unitPrice) || 0);
                              return (
                                <tr key={idx} className="hover:bg-surface2/20">
                                  <td className="p-1.5">
                                    <div className="relative">
                                      <textarea
                                        rows={2}
                                        value={it.description !== undefined ? it.description : (it.productName || '')}
                                        onChange={e => handleItemChangeInOrder(idx, 'description', e.target.value)}
                                        onKeyDown={e => handleBulletKeyDown(e, it.description !== undefined ? it.description : (it.productName || ''), val => handleItemChangeInOrder(idx, 'description', val))}
                                        placeholder="Description (Press Enter for • bullet)..."
                                        className="w-full p-1.5 text-xs font-mono bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none leading-relaxed resize-y"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleItemChangeInOrder(idx, 'description', addBulletToText(it.description || it.productName || ''))}
                                        className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5 mt-0.5 cursor-pointer font-medium"
                                        title="Add bullet point"
                                      >
                                        <Plus size={10} /> Add Bullet (•)
                                      </button>
                                    </div>
                                  </td>
                                  <td className="p-1.5 text-right">
                                    <input
                                      type="number"
                                      min="1"
                                      step="any"
                                      value={it.qty}
                                      onChange={e => handleItemChangeInOrder(idx, 'qty', e.target.value)}
                                      className="w-full h-7 px-1 text-right font-mono text-xs font-bold bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none"
                                    />
                                  </td>
                                  <td className="p-1.5">
                                    <input
                                      type="text"
                                      value={it.uom || 'Nos'}
                                      onChange={e => handleItemChangeInOrder(idx, 'uom', e.target.value)}
                                      className="w-full h-7 px-1 text-center font-mono text-xs bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none"
                                    />
                                  </td>
                                  <td className="p-1.5 text-right">
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      value={it.unitPrice}
                                      onChange={e => handleItemChangeInOrder(idx, 'unitPrice', e.target.value)}
                                      className="w-full h-7 px-1.5 text-right font-mono text-xs font-bold bg-surface border border-theme-subtle focus:border-blue-500 focus:outline-none"
                                    />
                                  </td>
                                  <td className="p-1.5 text-right font-mono font-bold text-primary text-[11px]">
                                    {formatCurrency(lTot)}
                                  </td>
                                  <td className="p-1.5 text-center">
                                    {(formData.items || []).length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveItemFromOrder(idx)}
                                        className="p-1 text-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                                        title="Remove item"
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-secondary mb-1">
                          Order Title / Job Scope <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.productName}
                          onChange={e => setFormData({ ...formData, productName: e.target.value })}
                          placeholder="e.g. Stainless Steel Shaft Machining & Fabrication"
                          className="w-full input-base text-xs font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-secondary mb-1">Drawing / Job Code (SKU)</label>
                        <input
                          type="text"
                          value={formData.productSku}
                          onChange={e => setFormData({ ...formData, productSku: e.target.value })}
                          placeholder="e.g. JOB-DR-401"
                          className="w-full input-base font-mono text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Customer Details */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-secondary mb-1">
                    Search Customer / Company (Autocomplete) <span className="text-red-500">*</span>
                  </label>
                  <CustomerAutocomplete
                    value={formData.customerId || formData.customerCompany || formData.customerName}
                    onChange={(cId, cust) => {
                      if (cust) {
                        handleCustomerSelect(cust.id, cust);
                      } else {
                        setFormData(prev => ({ ...prev, customerId: cId, customerName: cId, customerCompany: cId }));
                      }
                    }}
                    customers={customers}
                    leads={leads}
                    placeholder="Type customer company name, contact, phone to autocomplete..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-secondary mb-1">
                    Company Name
                  </label>
                  <input
                    type="text"
                    value={formData.customerCompany}
                    onChange={e => setFormData({ ...formData, customerCompany: e.target.value })}
                    placeholder="e.g. Lanka Steel Corp"
                    className="w-full input-base text-xs font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-secondary mb-1">
                    Customer / Contact Name
                  </label>
                  <input
                    type="text"
                    value={formData.customerName}
                    onChange={e => setFormData({ ...formData, customerName: e.target.value })}
                    placeholder="e.g. Malith Senanayake"
                    className="w-full input-base text-xs font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-secondary mb-1">
                    Attention / Contact Person (Attn)
                  </label>
                  <input
                    type="text"
                    value={formData.attention}
                    onChange={e => setFormData({ ...formData, attention: e.target.value })}
                    placeholder="e.g. Mr. Nimal Perera (Procurement Manager)"
                    className="w-full input-base text-xs font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-secondary mb-1">Customer Phone</label>
                  <input
                    type="text"
                    value={formData.customerPhone}
                    onChange={e => setFormData({ ...formData, customerPhone: e.target.value })}
                    placeholder="+94 77 123 4567"
                    className="w-full input-base font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-secondary mb-1">Target Delivery Date</label>
                  <input
                    type="date"
                    value={formData.targetDeliveryDate}
                    onChange={e => setFormData({ ...formData, targetDeliveryDate: e.target.value })}
                    className="w-full input-base text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-secondary mb-1">Delivery Address / Destination</label>
                  <input
                    type="text"
                    value={formData.deliveryAddress}
                    onChange={e => setFormData({ ...formData, deliveryAddress: e.target.value })}
                    placeholder="Site delivery address or client warehouse location"
                    className="w-full input-base text-xs"
                  />
                </div>



                {/* ── COMMERCIAL DISCOUNT & TAX POLICY CONFIGURATION ── */}
                <div className="sm:col-span-2 space-y-3">
                  {/* 1. Commercial Discount Section */}
                  <div className="p-3.5 bg-rose-500/5 border border-rose-500/20 rounded-none space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Tag size={15} className="text-rose-600 dark:text-rose-400" />
                        <span className="text-xs font-bold text-primary uppercase tracking-wider">
                          Commercial Discount (වට්ටම්)
                        </span>
                      </div>
                      {Number(formData.discountAmount || 0) > 0 && (
                        <span className="text-[11px] font-mono font-bold text-rose-600 dark:text-rose-400 px-2 py-0.5 bg-rose-500/10 border border-rose-500/25">
                          -{formatCurrency(formData.discountAmount)} ({formData.discountType === 'percent' ? `${formData.discount}%` : 'Fixed'})
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      {/* Discount Type Toggle */}
                      <div>
                        <label className="block text-xs font-semibold text-secondary mb-1">Discount Type</label>
                        <div className="flex border border-theme-subtle">
                          <button
                            type="button"
                            onClick={() => handleDiscountTypeChange('percent')}
                            className={`flex-1 py-1 text-xs font-bold transition-all ${
                              formData.discountType === 'percent'
                                ? 'bg-rose-500 text-white'
                                : 'bg-surface text-secondary hover:text-primary'
                            }`}
                          >
                            Percentage (%)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDiscountTypeChange('amount')}
                            className={`flex-1 py-1 text-xs font-bold transition-all ${
                              formData.discountType === 'amount'
                                ? 'bg-rose-500 text-white'
                                : 'bg-surface text-secondary hover:text-primary'
                            }`}
                          >
                            Fixed (Rs.)
                          </button>
                        </div>
                      </div>

                      {/* Discount Value Input */}
                      <div>
                        <label className="block text-xs font-semibold text-secondary mb-1">
                          {formData.discountType === 'percent' ? 'Discount Percentage (%)' : 'Discount Amount (Rs.)'}
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            min="0"
                            step={formData.discountType === 'percent' ? '0.1' : '0.01'}
                            value={formData.discount || ''}
                            onChange={e => handleDiscountValueChange(e.target.value)}
                            placeholder={formData.discountType === 'percent' ? '0%' : '0.00'}
                            className="w-full input-base font-mono text-xs font-semibold pr-8"
                          />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted font-bold text-xs">
                            {formData.discountType === 'percent' ? '%' : 'Rs'}
                          </span>
                        </div>
                      </div>

                      {/* Net After Discount Preview */}
                      <div className="text-right sm:text-left text-xs pb-1 font-mono">
                        <span className="text-[10px] text-muted block uppercase font-bold">Net After Discount</span>
                        <span className="font-bold text-primary text-sm">
                          {formatCurrency(Math.max(0, (formData.subtotal || 0) - (formData.discountAmount || 0)))}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 2. Tax Policy & VAT Configuration (Exact same as Invoices!) */}
                  <div className="p-3.5 bg-indigo-500/5 border border-indigo-500/20 rounded-none space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <Receipt size={15} className="text-indigo-600 dark:text-indigo-400" />
                        <span className="text-xs font-bold text-primary uppercase tracking-wider">
                          Tax Policy & VAT Configuration (බදු සැකසුම්)
                        </span>
                      </div>

                      {/* Tax Inclusive Toggle */}
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-secondary">Prices are Tax-Inclusive (බදු ඇතුළත්)</span>
                        <button
                          type="button"
                          onClick={handleTaxInclusiveToggle}
                          className={`w-9 h-5 rounded-full transition-colors relative p-0.5 ${
                            formData.isTaxInclusive ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                              formData.isTaxInclusive ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {/* Tax Profile Selector (VAT Separated / VAT Included) */}
                      <div className={formData.taxProfileId === 'custom' ? 'sm:col-span-1' : 'sm:col-span-2'}>
                        <label className="block text-xs font-semibold text-secondary mb-1">
                          VAT Structure
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleTaxProfileChange('tp_vat18')}
                            className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all text-center ${
                              formData.taxProfileId !== 'tp_vat18_absorbed' && formData.taxProfileId !== 'tp_opt1_absorbed' && formData.taxProfileId !== 'no_tax'
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                : 'bg-surface text-muted hover:text-primary border-theme-subtle'
                            }`}
                          >
                            VAT Separated
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTaxProfileChange('tp_vat18_absorbed')}
                            className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all text-center ${
                              formData.taxProfileId === 'tp_vat18_absorbed' || formData.taxProfileId === 'tp_opt1_absorbed'
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                : 'bg-surface text-muted hover:text-primary border-theme-subtle'
                            }`}
                          >
                            VAT Included
                          </button>
                        </div>
                      </div>

                      {/* If Custom, show custom inputs */}
                      {formData.taxProfileId === 'custom' ? (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-secondary mb-1">
                              Tax Rate (%)
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={formData.taxRate}
                                onChange={e => handleCustomTaxRateChange(e.target.value)}
                                placeholder="e.g. 18"
                                className="w-full input-base font-mono text-xs pr-8"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted font-bold text-xs">%</span>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-secondary mb-1">
                              Tax Amount (Rs.)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={formData.taxAmount}
                              onChange={e => handleCustomTaxAmountChange(e.target.value)}
                              placeholder="Rs. 0.00"
                              className="w-full input-base font-mono text-xs"
                            />
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col justify-center">
                          <span className="text-[10px] text-muted block mb-0.5">Applied Tax Status</span>
                          <div className="text-xs font-mono font-semibold text-primary truncate">
                            {formData.taxProfileId && formData.taxProfileId !== 'no_tax' ? (
                              <span className="text-indigo-600 dark:text-indigo-400">
                                {formData.isTaxInclusive ? 'Extracted Tax: ' : 'Added Tax: '}
                                {formatCurrency(formData.taxAmount)} ({formData.taxRate}%)
                              </span>
                            ) : (
                              'Tax Exempt (0.00%)'
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Tax Breakdown Preview (VAT / SSCL details separated) */}
                    {formData.taxAmount > 0 && (
                      <div className="pt-2.5 border-t border-indigo-500/20 space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                          <span>
                            {formData.isTaxInclusive 
                              ? '⚡ Final Price Tax Breakout (අවසන් මුදලෙන් බදු වෙන් කිරීම):' 
                              : '⚡ Statutory Tax Additions (බදු එකතු කිරීම්):'}
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-mono">
                            Total Taxes: {formatCurrency(formData.taxAmount)}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                          {formData.isTaxInclusive && (
                            <div className="p-2 bg-slate-100 dark:bg-slate-800/60 rounded border border-slate-300 dark:border-slate-700">
                              <span className="text-[10px] text-muted block uppercase">Net Base Value</span>
                              <strong className="text-primary text-xs">
                                {formatCurrency(Math.max(0, formData.totalPrice - formData.taxAmount))}
                              </strong>
                            </div>
                          )}
                          {formData.ssclAmount > 0 && (
                            <div className="p-2 bg-amber-500/10 rounded border border-amber-500/30">
                              <span className="text-[10px] text-amber-600 dark:text-amber-400 block uppercase font-bold">
                                SSCL (2.5%{formData.isTaxInclusive ? ' In' : ''})
                              </span>
                              <strong className="text-amber-700 dark:text-amber-300 text-xs">
                                {formatCurrency(formData.ssclAmount)}
                              </strong>
                            </div>
                          )}
                          {formData.vatAmount > 0 && (
                            <div className="p-2 bg-indigo-500/10 rounded border border-indigo-500/30">
                              <span className="text-[10px] text-indigo-600 dark:text-indigo-400 block uppercase font-bold">
                                VAT (18%{formData.isTaxInclusive ? ' In' : ''})
                              </span>
                              <strong className="text-indigo-700 dark:text-indigo-300 text-xs">
                                {formatCurrency(formData.vatAmount)}
                              </strong>
                            </div>
                          )}
                          <div className="p-2 bg-emerald-500/10 rounded border border-emerald-500/30">
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block uppercase font-bold">
                              Final Total Value
                            </span>
                            <strong className="text-emerald-700 dark:text-emerald-300 text-xs">
                              {formatCurrency(formData.totalPrice)}
                            </strong>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-secondary mb-1">Order Status</label>
                  <select
                    value={formData.status}
                    onChange={e => setFormData({ ...formData, status: e.target.value })}
                    className="w-full input-base text-xs"
                  >
                    <option value="Confirmed">Confirmed</option>
                    <option value="Pending">Pending</option>
                    <option value="In Production">In Production</option>
                    <option value="Ready to Dispatch">Ready to Dispatch</option>
                    <option value="Dispatched">Dispatched</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>

                {/* Order Currency & Exchange Rate Selector */}
                <div className="p-3 bg-surface2/40 border border-theme-subtle rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Order Currency</span>
                    <span className="text-[10px] font-mono font-bold text-primary">{formData.currency || 'LKR'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({
                        ...prev,
                        currency: 'LKR',
                        exchangeRate: 1,
                        taxProfileId: prev.taxProfileId === 'tp_export_zero_rated' ? 'tp_vat18' : prev.taxProfileId
                      }))}
                      className={`p-1.5 text-xs font-bold rounded-lg border transition-all text-center ${
                        (formData.currency || 'LKR') === 'LKR'
                          ? 'bg-primary text-surface border-primary shadow-xs'
                          : 'bg-surface text-muted hover:text-primary border-theme-subtle'
                      }`}
                    >
                      LKR (Rs.)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({
                        ...prev,
                        currency: 'USD',
                        exchangeRate: prev.exchangeRate > 1 ? prev.exchangeRate : 310,
                        taxProfileId: 'tp_export_zero_rated'
                      }))}
                      className={`p-1.5 text-xs font-bold rounded-lg border transition-all text-center ${
                        formData.currency === 'USD'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-surface text-muted hover:text-primary border-theme-subtle'
                      }`}
                    >
                      USD ($ Export)
                    </button>
                  </div>
                  {formData.currency === 'USD' && (
                    <div className="pt-2 border-t border-theme-subtle/50 space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[9.5px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">
                          Ex. Rate (1 USD = LKR)
                        </label>
                        <span className="text-[9px] text-muted font-mono">Central Bank Rate</span>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        value={formData.exchangeRate || 310}
                        onChange={e => setFormData(prev => ({ ...prev, exchangeRate: Number(e.target.value) || 1 }))}
                        className="w-full bg-surface border border-emerald-500/40 px-2.5 py-1 rounded text-xs font-mono font-bold text-primary outline-none focus:border-emerald-500"
                        placeholder="310.00"
                      />
                      <div className="text-[9.5px] text-muted flex items-center justify-between pt-0.5">
                        <span>LKR Equivalent:</span>
                        <strong className="font-mono text-primary">
                          {formatCurrency((formData.totalPrice || 0) * (formData.exchangeRate || 310), false, 'LKR')}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-secondary mb-1">Financial Summary</label>
                  <div className="w-full p-2.5 bg-surface2/30 border border-theme-subtle font-mono text-xs space-y-1.5">
                    <div className="flex justify-between text-secondary text-[11px]">
                      <span>Subtotal (Gross):</span>
                      <span className="font-semibold text-primary">
                        {formatCurrency(formData.subtotal || calculateCurrentSubtotal(formData), false, formData.currency || 'LKR')}
                      </span>
                    </div>
                    {Number(formData.discountAmount || 0) > 0 && (
                      <div className="flex justify-between text-rose-500 text-[11px]">
                        <span>Discount ({formData.discountType === 'percent' ? `${formData.discount}%` : 'Fixed'}):</span>
                        <span>-{formatCurrency(formData.discountAmount, false, formData.currency || 'LKR')}</span>
                      </div>
                    )}
                    {Number(formData.discountAmount || 0) > 0 && (
                      <div className="flex justify-between text-secondary text-[11px]">
                        <span>Net Base:</span>
                        <span className="font-semibold text-primary">
                          {formatCurrency(Math.max(0, (formData.subtotal || 0) - (formData.discountAmount || 0)), false, formData.currency || 'LKR')}
                        </span>
                      </div>
                    )}
                    {formData.isTaxInclusive && (formData.taxAmount > 0) && (
                      <div className="flex justify-between text-slate-600 dark:text-slate-400 text-[11px]">
                        <span>Base Supply Value (Excl. Tax):</span>
                        <span className="font-semibold text-primary">
                          {formatCurrency(Math.max(0, formData.totalPrice - formData.taxAmount), false, formData.currency || 'LKR')}
                        </span>
                      </div>
                    )}
                    {Number(formData.ssclAmount || 0) > 0 && (
                      <div className="flex justify-between text-amber-600 dark:text-amber-400 font-semibold text-[11px]">
                        <span>SSCL (2.5%{formData.isTaxInclusive ? ' Extracted' : ''}):</span>
                        <span>{formData.isTaxInclusive ? '' : '+'}{formatCurrency(formData.ssclAmount, false, formData.currency || 'LKR')}</span>
                      </div>
                    )}
                    {Number(formData.vatAmount || 0) > 0 && (
                      <div className="flex justify-between text-indigo-600 dark:text-indigo-400 font-semibold text-[11px]">
                        <span>VAT (18%{formData.isTaxInclusive ? ' Extracted' : ''}):</span>
                        <span>{formData.isTaxInclusive ? '' : '+'}{formatCurrency(formData.vatAmount, false, formData.currency || 'LKR')}</span>
                      </div>
                    )}
                    {Number(formData.taxAmount || 0) > 0 && !(Number(formData.ssclAmount || 0) > 0) && !(Number(formData.vatAmount || 0) > 0) && (
                      <div className="flex justify-between text-indigo-600 dark:text-indigo-400 font-semibold text-[11px]">
                        <span>Taxes ({formData.isTaxInclusive ? 'Extracted' : 'Added'}{formData.taxRate > 0 ? ` ${formData.taxRate}%` : ''}):</span>
                        <span>{formData.isTaxInclusive ? '' : '+'}{formatCurrency(formData.taxAmount, false, formData.currency || 'LKR')}</span>
                      </div>
                    )}
                    {!(Number(formData.taxAmount || 0) > 0) && (
                      <div className="flex justify-between text-muted text-[10px]">
                        <span>Taxes:</span>
                        <span>{formData.currency === 'USD' ? '$ 0.00 (Export 0% Zero-Rated)' : 'Rs. 0.00 (Exempt)'}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-black text-emerald-600 dark:text-emerald-400 pt-1.5 border-t border-theme-subtle">
                      <span>Total Value:</span>
                      <div className="text-right">
                        <span>
                          {formatCurrency(formData.totalPrice, false, formData.currency || 'LKR')}
                        </span>
                        <UsdLkrHint amount={formData.totalPrice} currency={formData.currency || 'LKR'} />
                      </div>
                    </div>
                    {formData.isTaxInclusive && formData.taxAmount > 0 && (
                      <div className="text-[10px] text-indigo-600 dark:text-indigo-400 text-right font-medium italic">
                        ※ Final Entered Price includes SSCL & VAT (වෙන්කර පෙන්වා ඇත)
                      </div>
                    )}
                  </div>
                </div>

                {/* ── CUSTOMER PURCHASE ORDER (PO) SECTION ── */}
                <div className="sm:col-span-2 p-3.5 bg-blue-500/5 border border-blue-500/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileText size={15} className="text-blue-600 dark:text-blue-400" />
                      <span className="text-xs font-bold text-primary uppercase tracking-wider">
                        Customer Purchase Order (PO) Details & Document
                      </span>
                    </div>
                    <span className="text-[10px] text-muted font-mono">Customer PO Verification</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-secondary mb-1">
                        Customer PO Number
                      </label>
                      <input
                        type="text"
                        value={formData.customerPoNo}
                        onChange={e => setFormData({ ...formData, customerPoNo: e.target.value })}
                        placeholder="e.g. PO/2026/0891 or CUST-PO-774"
                        className={`w-full input-base font-mono text-xs font-semibold ${
                          duplicatePoOrder ? 'border-rose-500 focus:border-rose-500 bg-rose-500/5' : ''
                        }`}
                      />
                      {duplicatePoOrder && (
                        <div className="mt-1.5 p-2 bg-rose-500/15 border border-rose-500/50 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-1.5 animate-fade-in">
                          <AlertCircle size={14} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                          <div>
                            <strong className="block font-bold">Duplicate PO Number!</strong>
                            <span className="text-[11px] leading-tight block">
                              PO <strong>{formData.customerPoNo?.trim()}</strong> is already assigned to Sales Order{' '}
                              <strong className="font-mono text-primary">#{duplicatePoOrder.orderNo}</strong> ({duplicatePoOrder.customerName || 'Customer'}). Same PO number cannot be used on multiple sales orders.
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-secondary mb-1">
                        Customer PO Date
                      </label>
                      <input
                        type="date"
                        value={formData.customerPoDate}
                        onChange={e => setFormData({ ...formData, customerPoDate: e.target.value })}
                        className="w-full input-base text-xs"
                      />
                    </div>
                  </div>

                  {/* PO Document Attachment (Upload) */}
                  <div>
                    <label className="block text-xs font-medium text-secondary mb-1.5">
                      Customer PO Attachment (PDF or Image)
                    </label>
                    {formData.customerPoAttachment ? (
                      <div className="flex items-center justify-between p-2.5 bg-surface border border-theme-subtle">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0 border border-blue-500/20">
                            {formData.customerPoAttachment.startsWith('data:image/') ? (
                              <img src={formData.customerPoAttachment} alt="PO Preview" className="w-full h-full object-cover" />
                            ) : (
                              <FileText size={16} />
                            )}
                          </div>
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-primary block truncate">
                              {formData.customerPoAttachmentName || (formData.customerPoNo ? `Customer_PO_${formData.customerPoNo}` : 'Customer_PO_Document')}
                            </span>
                            <span className="text-[10px] text-muted font-mono">
                              Document attached • Ready to save
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => openDataUriOrUrl(formData.customerPoAttachment, 'Customer PO Document')}
                            className="text-xs text-blue-600 hover:text-blue-700 p-1.5 h-auto flex items-center gap-1"
                            title="View Document"
                          >
                            <Eye size={14} /> View
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setFormData(prev => ({ ...prev, customerPoAttachment: '', customerPoAttachmentName: '' }))}
                            className="text-xs text-rose-600 hover:text-rose-700 p-1.5 h-auto flex items-center gap-1"
                            title="Remove Attachment"
                          >
                            <Trash2 size={14} /> Remove
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="relative">
                        <label className="flex flex-col items-center justify-center p-3.5 border border-dashed border-theme-subtle hover:border-blue-500 bg-surface2/30 hover:bg-surface2/60 cursor-pointer transition-colors text-center">
                          <UploadCloud size={20} className="text-blue-500 mb-1" />
                          <span className="text-xs font-semibold text-primary">Click to upload Customer PO (PDF, PNG, JPG)</span>
                          <span className="text-[10px] text-muted mt-0.5">Maximum recommended size: 15MB</span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            className="hidden"
                            onChange={handlePoFileUpload}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-secondary mb-1">Order Notes / Delivery Details</label>
                  <textarea
                    rows={2}
                    value={formData.notes}
                    onChange={e => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Delivery instructions, batch references, or customer purchase order numbers..."
                    className="w-full input-base text-xs resize-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-theme-subtle">
                <Button variant="ghost" type="button" onClick={() => setShowOrderModal(false)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit" disabled={submitting}>
                  {submitting ? 'Saving...' : editingOrder ? 'Update Sales Order' : 'Create Sales Order'}
                </Button>
              </div>
            </form>
            </div>
          </div>
        </div>
      , document.body)}

      {/* DISPATCH WITH GATE PASS MODAL */}
      {dispatchModalOrder && (
        <Modal
          isOpen={true}
          onClose={() => setDispatchModalOrder(null)}
          title={`Dispatch Order #${dispatchModalOrder.orderNo} & Issue Gate Pass`}
          size="4xl"
        >
          <form onSubmit={handleConfirmDispatch} className="space-y-4">
            <div className="p-3.5 rounded-none bg-surface2/60 border border-theme-subtle text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted">Customer:</span>
                <span className="font-bold text-primary">{dispatchModalOrder.customerCompany || dispatchModalOrder.customerName}</span>
              </div>
              {dispatchModalOrder.attention && (
                <div className="flex justify-between">
                  <span className="text-muted">Attention (Attn):</span>
                  <span className="font-semibold text-primary">{dispatchModalOrder.attention}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted">Product / Spec:</span>
                <span className="font-semibold text-primary">{dispatchModalOrder.productName}</span>
              </div>
              {!isStoreRole && (
                <div className="flex justify-between">
                  <span className="text-muted">Total Order Value:</span>
                  <span className="font-mono font-bold text-emerald-600">{formatCurrency(dispatchModalOrder.totalPrice, false, dispatchModalOrder.currency || 'LKR')}</span>
                </div>
              )}
              {dispatchModalOrder.quotationNo && (
                <div className="flex justify-between">
                  <span className="text-muted">Quotation Ref:</span>
                  <span className="font-mono text-blue-600">{dispatchModalOrder.quotationNo}</span>
                </div>
              )}
            </div>

            {/* Partial Dispatch Qty Selector */}
            {(() => {
              const totalOrdQty = Math.max(1, Number(dispatchModalOrder.qty || 1));
              const prevDispatchedQty = Number(dispatchModalOrder.dispatchedQty || (dispatchModalOrder.isDispatched ? totalOrdQty : 0));
              const remainingToDispatch = Math.max(0, totalOrdQty - prevDispatchedQty);
              const hasMultiItems = Array.isArray(dispatchForm.dispatchItems) && dispatchForm.dispatchItems.length > 0;

              return (
                <div className="p-3 bg-surface border border-theme-subtle space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-secondary uppercase tracking-wider">
                      {hasMultiItems ? 'Item-wise Dispatch Quantities' : 'Dispatch Batch Quantity'}
                    </span>
                    <span className="font-mono text-muted">
                      Total Dispatched So Far: <strong className="text-emerald-500">{prevDispatchedQty} / {totalOrdQty} pcs</strong>
                    </span>
                  </div>

                  {hasMultiItems ? (
                    <div className="border border-theme-subtle overflow-hidden">
                      <div className="p-2 bg-surface2/50 border-b border-theme-subtle flex items-center justify-between text-xs">
                        <span className="font-bold text-primary text-[11px]">Select items to include in this partial dispatch batch:</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const updatedItems = dispatchForm.dispatchItems.map((item: any) => ({
                                ...item,
                                dispatchQty: item.remainingQty !== undefined ? item.remainingQty : Math.max(0, (item.totalQty || item.qty || 1) - (item.alreadyDispatched || 0))
                              }));
                              const sumQty = updatedItems.reduce((acc: number, item: any) => acc + Number(item.dispatchQty || 0), 0);
                              setDispatchForm({
                                ...dispatchForm,
                                dispatchItems: updatedItems,
                                dispatchQty: sumQty
                              });
                            }}
                            className="text-[10.5px] font-bold text-rex-600 dark:text-rex-400 hover:underline px-2 py-0.5 bg-rex-500/10 border border-rex-500/20"
                          >
                            All Remaining
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const updatedItems = dispatchForm.dispatchItems.map((item: any) => ({
                                ...item,
                                dispatchQty: 0
                              }));
                              setDispatchForm({
                                ...dispatchForm,
                                dispatchItems: updatedItems,
                                dispatchQty: 0
                              });
                            }}
                            className="text-[10.5px] font-semibold text-muted hover:text-primary px-2 py-0.5 bg-surface border border-theme-subtle"
                          >
                            Clear (0)
                          </button>
                        </div>
                      </div>
                      <table className="w-full text-left text-xs">
                        <thead className="bg-surface2/70 border-b border-theme-subtle text-[10px] font-bold text-muted uppercase">
                          <tr>
                            <th className="px-3 py-2">Item Description</th>
                            <th className="px-2 py-2 text-center w-16">Ordered</th>
                            <th className="px-2 py-2 text-center w-20">Prev Sent</th>
                            <th className="px-2 py-2 text-center w-20">Remaining</th>
                            <th className="px-2 py-2 text-center w-24">Dispatch Now</th>
                            <th className="px-2 py-2 text-right w-16">Unit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-theme-subtle/40">
                          {dispatchForm.dispatchItems.map((it: any, itIdx: number) => {
                            const itemRem = it.remainingQty !== undefined ? it.remainingQty : Math.max(0, (it.totalQty || it.qty || 1) - (it.alreadyDispatched || 0));
                            const isFullySent = itemRem <= 0;

                            return (
                              <tr key={it.id || itIdx} className={`hover:bg-surface2/20 ${isFullySent ? 'bg-surface2/30 opacity-70' : ''}`}>
                                <td className="px-3 py-2">
                                  <span className="font-semibold text-primary block leading-tight">{it.description || it.productName || 'Order Item'}</span>
                                  {it.sku && <span className="text-[10px] text-muted font-mono">{it.sku}</span>}
                                </td>
                                <td className="px-2 py-2 text-center font-mono font-bold text-muted">
                                  {it.totalQty || it.qty || 1}
                                </td>
                                <td className="px-2 py-2 text-center font-mono text-xs">
                                  {Number(it.alreadyDispatched || 0) > 0 ? (
                                    <span className="text-amber-600 dark:text-amber-400 font-bold bg-amber-500/10 px-1 py-0.2 rounded border border-amber-500/20">
                                      {it.alreadyDispatched}
                                    </span>
                                  ) : (
                                    <span className="text-muted">0</span>
                                  )}
                                </td>
                                <td className="px-2 py-2 text-center font-mono text-xs">
                                  {itemRem > 0 ? (
                                    <span className="text-blue-600 dark:text-blue-400 font-bold bg-blue-500/10 px-1 py-0.2 rounded border border-blue-500/20">
                                      {itemRem}
                                    </span>
                                  ) : (
                                    <span className="text-emerald-600 dark:text-emerald-400 font-bold text-[10px]">
                                      ✓ Complete
                                    </span>
                                  )}
                                </td>
                                <td className="px-2 py-2">
                                  {isFullySent ? (
                                    <span className="block text-center text-[10px] font-mono text-muted italic">
                                      Dispatched
                                    </span>
                                  ) : (
                                    <input
                                      type="number"
                                      min="0"
                                      max={itemRem}
                                      value={it.dispatchQty !== undefined ? it.dispatchQty : itemRem}
                                      onChange={e => {
                                        const rawStr = e.target.value;
                                        const val = rawStr === '' ? '' : Math.min(itemRem, Math.max(0, Number(rawStr)));
                                        const updatedItems = dispatchForm.dispatchItems.map((item: any, i: number) =>
                                          i === itIdx ? { ...item, dispatchQty: val } : item
                                        );
                                        const sumQty = updatedItems.reduce((acc: number, item: any) => acc + Number(item.dispatchQty || 0), 0);
                                        setDispatchForm({
                                          ...dispatchForm,
                                          dispatchItems: updatedItems,
                                          dispatchQty: sumQty
                                        });
                                      }}
                                      className="w-full input-base py-1 px-2 text-center text-xs font-mono font-bold focus:border-blue-500"
                                    />
                                  )}
                                </td>
                                <td className="px-2 py-2 text-right text-muted font-mono text-[11px]">
                                  {it.uom || it.unit || 'pcs'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <div className="p-2 bg-surface2/40 border-t border-theme-subtle flex items-center justify-between text-[11px]">
                        <span className="text-muted">Total units in this dispatch batch: <strong className="text-primary font-mono">{dispatchForm.dispatchQty} pcs</strong></span>
                        <span className="text-[10.5px] font-mono text-muted">
                          Remaining after this batch: <strong className="text-amber-500 font-bold">{Math.max(0, totalOrdQty - (prevDispatchedQty + Number(dispatchForm.dispatchQty || 0)))} pcs</strong>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <div className="flex-1">
                        <label className="block text-[11px] text-muted mb-1">Quantity to Handover in this Batch:</label>
                        <input
                          type="number"
                          min="1"
                          max={remainingToDispatch > 0 ? remainingToDispatch : totalOrdQty}
                          value={dispatchForm.dispatchQty}
                          onChange={e => setDispatchForm({ ...dispatchForm, dispatchQty: Math.max(1, Number(e.target.value)) })}
                          className="w-full input-base text-sm font-mono font-bold"
                          required
                        />
                      </div>
                      {remainingToDispatch > 0 && (
                        <button
                          type="button"
                          onClick={() => setDispatchForm({ ...dispatchForm, dispatchQty: remainingToDispatch })}
                          className="text-xs font-bold text-rex-600 dark:text-rex-400 hover:underline pt-4"
                        >
                          All Remaining ({remainingToDispatch} pcs)
                        </button>
                      )}
                    </div>
                  )}

                  <div className="text-[11px] text-muted font-mono">
                    After this dispatch: {prevDispatchedQty + Number(dispatchForm.dispatchQty || 0)} / {totalOrdQty} pcs dispatched.
                    {prevDispatchedQty + Number(dispatchForm.dispatchQty || 0) >= totalOrdQty ? (
                      <span className="ml-1 text-emerald-500 font-bold">100% Complete (Final Dispatch)!</span>
                    ) : (
                      <span className="ml-1 text-amber-500 font-bold">({Math.max(0, totalOrdQty - (prevDispatchedQty + Number(dispatchForm.dispatchQty || 0)))} pcs will remain)</span>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-secondary mb-1">Carrier / Transporter</label>
                  <select
                    value={dispatchForm.carrier}
                    onChange={e => setDispatchForm({ ...dispatchForm, carrier: e.target.value })}
                    className="w-full input-base text-xs"
                  >
                    <option value="REX Transport">REX Transport (Internal)</option>
                    <option value="Customer Pickup">Customer Pickup</option>
                    <option value="Courier / Delivery Service">Courier / Delivery Service</option>
                    <option value="Third-Party Lorry / Logistics">Third-Party Lorry / Logistics</option>
                    <option value="Hand Delivery">Hand Delivery</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-secondary mb-1">
                    Vehicle Number <span className="text-muted text-xs font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. WP CAD-4567 or Hand Delivery (Optional)"
                    value={dispatchForm.vehicleNo}
                    onChange={e => setDispatchForm({ ...dispatchForm, vehicleNo: e.target.value })}
                    className="w-full input-base text-xs font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-secondary mb-1">Driver / Carrier Name</label>
                  <input
                    type="text"
                    placeholder="Driver name / Contact"
                    value={dispatchForm.driverName}
                    onChange={e => setDispatchForm({ ...dispatchForm, driverName: e.target.value })}
                    className="w-full input-base text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-secondary mb-1">Destination / Delivery Address</label>
                  <input
                    type="text"
                    placeholder="Factory / site address"
                    value={dispatchForm.destination}
                    onChange={e => setDispatchForm({ ...dispatchForm, destination: e.target.value })}
                    className="w-full input-base text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">Dispatch Remarks / Gate Pass Notes</label>
                <input
                  type="text"
                  placeholder="Gate Pass delivery notes, batch number, or receiver instructions"
                  value={dispatchForm.notes}
                  onChange={e => setDispatchForm({ ...dispatchForm, notes: e.target.value })}
                  className="w-full input-base text-xs"
                />
              </div>
            </div>

            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-none text-xs text-amber-700 dark:text-amber-400">
              💡 Confirming dispatch will auto-generate an official <strong>Gate Pass (GP-XXXX)</strong>, mark order as <strong>Dispatched</strong>, and deduct stock with an OUT entry in the Stock Ledger.
            </div>

            <label className="flex items-center gap-2.5 p-2.5 bg-surface2 border border-theme-subtle rounded-none cursor-pointer select-none">
              <input
                type="checkbox"
                checked={dispatchConfirmed}
                onChange={e => setDispatchConfirmed(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 shrink-0"
              />
              <span className="text-xs font-semibold text-primary">
                I confirm that the physical goods for Order #{dispatchModalOrder.orderNo} are ready and handed over for dispatch.
              </span>
            </label>

            <div className="flex justify-end gap-3 pt-3 border-t border-theme-subtle">
              <Button variant="ghost" type="button" onClick={() => setDispatchModalOrder(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                type="submit"
                disabled={submitting || !dispatchConfirmed}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-45"
              >
                {submitting ? 'Processing Dispatch...' : 'Confirm Dispatch & Generate Gate Pass'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* SAMPLE PHOTO VIEWER LIGHTBOX */}
      <SamplePhotoViewerModal
        isOpen={!!activeViewingPhotos}
        onClose={() => setActiveViewingPhotos(null)}
        photos={activeViewingPhotos?.photos || []}
        title={activeViewingPhotos?.title || 'Sample Photos'}
      />

      {/* SALES ORDER PRINT & PDF VIEW MODAL */}
      {printOrder && (
        <Modal
          isOpen={true}
          onClose={() => setPrintOrder(null)}
          title={`Sales Order Document #${printOrder.orderNo}`}
          size="4xl"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-theme-subtle">
              <div className="text-xs text-muted">
                Official commercial order confirmation for <strong className="text-primary">{printOrder.customerCompany || printOrder.customerName}</strong>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Download}
                  onClick={async () => {
                    await exportPdf('sales-order-print-section', `Sales_Order_${printOrder.orderNo}.pdf`);
                  }}
                  className="bg-surface2 border border-theme-subtle text-xs hover:bg-surface"
                >
                  Export PDF
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={Printer}
                  onClick={() => printElement('sales-order-print-section', `Sales_Order_${printOrder.orderNo}`)}
                  className="text-xs"
                >
                  Print Order
                </Button>
              </div>
            </div>

            <div className="max-h-[75vh] overflow-y-auto p-4 bg-zinc-100 dark:bg-zinc-900 rounded-none flex justify-center">
              <SalesOrderPrintView 
                order={printOrder} 
                customer={customers.find(c => c.id === printOrder.customerId) || leads.find(l => l.id === printOrder.customerId)}
                settings={settings} 
              />
            </div>
          </div>
        </Modal>
      )}

      {/* GATE PASS PRINT & VIEW MODAL */}
      {printGatePass && (
        <Modal
          isOpen={true}
          onClose={() => setPrintGatePass(null)}
          title={`Gate Pass Document #${printGatePass.id}`}
          size="4xl"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-theme-subtle">
              <div className="text-xs text-muted">
                Official Security & Dispatch Gate Pass for <strong className="text-primary">{printGatePass.customerName || printGatePass.customerCompany}</strong>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Download}
                  onClick={async () => {
                    await exportPdf('gatepass-print-section', `Gate_Pass_${printGatePass.id}.pdf`);
                  }}
                  className="bg-surface2 border border-theme-subtle text-xs hover:bg-surface"
                >
                  Export PDF
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={Printer}
                  onClick={() => printElement('gatepass-print-section', `Gate_Pass_${printGatePass.id}`)}
                  className="text-xs"
                >
                  Print Gate Pass
                </Button>
              </div>
            </div>

            <div className="max-h-[75vh] overflow-y-auto p-4 bg-zinc-100 dark:bg-zinc-900 rounded-none flex justify-center">
              <GatePassPrintView 
                gatePass={printGatePass} 
                settings={settings} 
              />
            </div>
          </div>
        </Modal>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <Modal
          isOpen={true}
          onClose={() => setDeleteTarget(null)}
          title="Delete Order"
        >
          <div className="space-y-4">
            <p className="text-sm text-secondary">
              Are you sure you want to delete Order <strong className="text-primary">{deleteTarget.orderNo}</strong>? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-3 pt-3">
              <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={handleDeleteOrder}
                disabled={submitting}
              >
                {submitting ? 'Deleting...' : 'Delete Order'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* CANCEL SALES ORDER & CUSTOMER RATING IMPACT MODAL */}
      {cancelOrderTarget && (
        <Modal
          isOpen={true}
          onClose={() => !submittingCancel && setCancelOrderTarget(null)}
          title={`Cancel Sales Order #${cancelOrderTarget.orderNo || cancelOrderTarget.id}`}
        >
          <div className="space-y-4">
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-lg flex items-start gap-3">
              <AlertTriangle className="text-rose-500 shrink-0 mt-0.5" size={18} />
              <div className="text-xs text-rose-700 dark:text-rose-300">
                <span className="font-bold">Cancellation Impact:</span> Cancelling this sales order will halt production, void any active work orders, and cancel any unpaid invoices. This action will also directly impact the customer's credibility rating.
              </div>
            </div>

            {/* Order & Customer Summary */}
            <div className="bg-surface2/60 p-3 rounded-lg border border-theme-subtle text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-secondary">Customer:</span>
                <span className="font-bold text-primary">{cancelOrderTarget.customerCompany || cancelOrderTarget.customerName || cancelOrderTarget.customer}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-secondary">Order Total:</span>
                <span className="font-mono font-bold text-primary">{formatCurrency(cancelOrderTarget.totalAmount || 0)}</span>
              </div>
              {(() => {
                const cust = customers.find((c: any) => c.id === cancelOrderTarget.customerId || c.company === cancelOrderTarget.customerName || c.name === cancelOrderTarget.customerName);
                const currentRate = cust?.rating || 0;
                return (
                  <div className="flex justify-between items-center pt-1 border-t border-theme-subtle">
                    <span className="text-secondary">Current Customer Rating:</span>
                    <div className="flex items-center gap-1 font-semibold text-amber-500">
                      {[1, 2, 3, 4, 5].map(star => (
                        <Star
                          key={star}
                          size={13}
                          className={star <= currentRate ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600'}
                        />
                      ))}
                      <span className="ml-1 text-xs text-primary font-mono">({currentRate} / 5)</span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Cancellation Reason Selection */}
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">
                Reason for Cancellation <span className="text-rose-500">*</span>
              </label>
              <select
                value={cancellationReason}
                onChange={e => setCancellationReason(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-surface border border-theme-subtle rounded text-primary focus:outline-none focus:border-rose-500"
              >
                <option value="Customer Default / Refused Advance">Customer Default / Refused Advance</option>
                <option value="Customer Cancelled (Budget Constraints)">Customer Cancelled (Budget Constraints)</option>
                <option value="Customer Backed Out / Found Alternative">Customer Backed Out / Found Alternative</option>
                <option value="Unreachable / Fake Inquiry">Unreachable / Fake Inquiry</option>
                <option value="Delivery Delay / Production Issue (Internal)">Delivery Delay / Production Issue (Internal)</option>
                <option value="Pricing / Specification Dispute">Pricing / Specification Dispute</option>
                <option value="Mutual Cancellation">Mutual Cancellation</option>
                <option value="Other / Custom Reason">Other / Custom Reason</option>
              </select>
            </div>

            {/* Custom Notes / Audit */}
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">
                Additional Notes / Explanation
              </label>
              <textarea
                value={cancellationNotes}
                onChange={e => setCancellationNotes(e.target.value)}
                placeholder="Explain why this order was cancelled for the audit log..."
                className="w-full p-2.5 text-xs bg-surface border border-theme-subtle rounded text-primary focus:outline-none focus:border-rose-500 resize-none h-16"
              />
            </div>

            {/* Customer Rating Penalty Configuration */}
            <div className="border border-theme-subtle rounded-lg p-3 bg-surface">
              <label className="block text-xs font-bold text-primary mb-2 flex items-center gap-1.5">
                <Star size={14} className="text-amber-500" /> Customer Reliability Rating Impact
              </label>
              
              <div className="space-y-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-surface2">
                  <input
                    type="radio"
                    name="ratingMode"
                    checked={ratingMode === 'penalty_minus_one'}
                    onChange={() => setRatingMode('penalty_minus_one')}
                    className="accent-rose-500"
                  />
                  <div>
                    <span className="font-semibold text-primary">Penalty: Deduct 1 Star</span>
                    <span className="text-secondary ml-1.5 text-[11px]">(Standard default penalty)</span>
                  </div>
                </label>

                <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-surface2">
                  <input
                    type="radio"
                    name="ratingMode"
                    checked={ratingMode === 'penalty_poor'}
                    onChange={() => setRatingMode('penalty_poor')}
                    className="accent-rose-500"
                  />
                  <div>
                    <span className="font-semibold text-rose-600 dark:text-rose-400">Severe Penalty: Drop to 1 Star (Poor / Blacklist Warning)</span>
                  </div>
                </label>

                <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-surface2">
                  <input
                    type="radio"
                    name="ratingMode"
                    checked={ratingMode === 'custom'}
                    onChange={() => setRatingMode('custom')}
                    className="accent-rose-500"
                  />
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-primary">Set Custom Rating:</span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map(star => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => {
                            setRatingMode('custom');
                            setCustomRatingValue(star);
                          }}
                          className={`p-0.5 rounded hover:scale-110 transition-transform ${star <= customRatingValue ? 'text-amber-500' : 'text-slate-300 dark:text-slate-600'}`}
                        >
                          <Star size={15} className={star <= customRatingValue ? 'fill-amber-400' : ''} />
                        </button>
                      ))}
                      <span className="font-mono font-bold text-xs ml-1 text-primary">({customRatingValue}★)</span>
                    </div>
                  </div>
                </label>

                <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-surface2">
                  <input
                    type="radio"
                    name="ratingMode"
                    checked={ratingMode === 'no_penalty'}
                    onChange={() => setRatingMode('no_penalty')}
                    className="accent-rose-500"
                  />
                  <div>
                    <span className="font-semibold text-secondary">No Penalty (Internal / Rexcus reason)</span>
                    <span className="text-secondary ml-1.5 text-[11px]">(Customer rating remains unchanged)</span>
                  </div>
                </label>
              </div>

              {/* Rating Preview */}
              {(() => {
                const cust = customers.find((c: any) => c.id === cancelOrderTarget.customerId || c.company === cancelOrderTarget.customerName || c.name === cancelOrderTarget.customerName);
                const currentRate = cust?.rating || 0;
                let projectedRating = currentRate;
                if (ratingMode === 'penalty_minus_one') projectedRating = currentRate > 1 ? (currentRate - 1) : 1;
                else if (ratingMode === 'penalty_poor') projectedRating = 1;
                else if (ratingMode === 'custom') projectedRating = customRatingValue;
                else if (ratingMode === 'no_penalty') projectedRating = currentRate;

                return (
                  <div className="mt-2.5 pt-2 border-t border-theme-subtle flex items-center justify-between text-xs bg-surface2/50 px-2 py-1.5 rounded">
                    <span className="text-secondary">Projected Rating Outcome:</span>
                    <span className="font-bold flex items-center gap-1.5">
                      <span className="text-secondary">{currentRate}★</span>
                      <ArrowRight size={12} className="text-secondary" />
                      <span className={projectedRating < currentRate ? 'text-rose-500 font-bold' : 'text-primary'}>
                        {projectedRating}★
                      </span>
                    </span>
                  </div>
                );
              })()}
            </div>

            {/* Modal Actions */}
            <div className="flex justify-end gap-3 pt-2 border-t border-theme-subtle">
              <Button
                variant="ghost"
                type="button"
                onClick={() => setCancelOrderTarget(null)}
                disabled={submittingCancel}
              >
                Go Back
              </Button>
              <Button
                variant="danger"
                type="button"
                onClick={handleConfirmCancelOrder}
                disabled={submittingCancel}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5"
              >
                {submittingCancel ? 'Cancelling...' : (
                  <>
                    <Ban size={14} /> Confirm Cancellation
                  </>
                )}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* RECORD CUSTOMER PO MODAL */}
      {recordPoOrder && (
        <RecordCustomerPoModal
          isOpen={Boolean(recordPoOrder)}
          onClose={() => setRecordPoOrder(null)}
          orderData={recordPoOrder}
          onSuccess={async () => {
            setRecordPoOrder(null);
            refetch();
          }}
        />
      )}

      {/* VIEW CUSTOMER PO MODAL */}
      {viewPoOrder && (
        <ViewCustomerPoModal
          isOpen={Boolean(viewPoOrder)}
          onClose={() => setViewPoOrder(null)}
          orderData={viewPoOrder}
          onEditPo={() => {
            const ord = viewPoOrder;
            setViewPoOrder(null);
            setRecordPoOrder(ord);
          }}
        />
      )}

      {/* CUSTOMER PO POOL MODAL */}
      {showPoPoolModal && (
        <CustomerPoPoolModal
          isOpen={showPoPoolModal}
          onClose={() => setShowPoPoolModal(false)}
        />
      )}

      {/* CUSTOMER PO ATTACHMENT VIEWER MODAL */}
      {viewingPoAttachment && (
        <Modal
          isOpen={true}
          onClose={() => setViewingPoAttachment(null)}
          title={viewingPoAttachment.title || `Customer PO Document - Order #${viewingPoAttachment.orderNo} ${viewingPoAttachment.poNo ? `(PO: ${viewingPoAttachment.poNo})` : ''}`}
          size="4xl"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-theme-subtle">
              <div className="text-xs text-muted">
                {viewingPoAttachment.subtitle || (
                  <>Official Customer Purchase Order uploaded for order <strong className="text-primary">{viewingPoAttachment.orderNo}</strong></>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => downloadDataUriOrUrl(viewingPoAttachment.url, viewingPoAttachment.fileName || `Customer_PO_${viewingPoAttachment.poNo || viewingPoAttachment.orderNo}`)}
                  className="text-xs flex items-center gap-1.5"
                >
                  <Download size={13} /> Download File
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => openDataUriOrUrl(viewingPoAttachment.url, viewingPoAttachment.title || `Customer PO - ${viewingPoAttachment.poNo || viewingPoAttachment.orderNo}`)}
                  className="text-xs flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold"
                >
                  <ExternalLink size={13} /> Open in Tab
                </Button>
              </div>
            </div>

            <div className="bg-surface2 border border-theme-subtle p-2 flex items-center justify-center min-h-[500px] max-h-[75vh] overflow-auto">
              {viewingPoAttachment.url.startsWith('data:image/') || /\.(png|jpe?g|webp|gif|svg)($|\?)/i.test(viewingPoAttachment.url) ? (
                <img
                  src={dataUriToBlobUrl(viewingPoAttachment.url)}
                  alt={viewingPoAttachment.title || 'Document Attachment'}
                  className="max-w-full max-h-[70vh] object-contain shadow-md"
                />
              ) : (
                <iframe
                  src={dataUriToBlobUrl(viewingPoAttachment.url)}
                  title={viewingPoAttachment.title || 'Document Attachment'}
                  className="w-full h-[70vh] border-none"
                />
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Advance Payment Receipt Creation Modal */}
      <CreatePaymentReceiptModal
        isOpen={receiptModalOpen}
        onClose={() => {
          setReceiptModalOpen(false)
          setSelectedOrderForReceipt(null)
        }}
        order={selectedOrderForReceipt}
        settings={settings}
        onSuccess={(receipt) => {
          loadPaymentReceipts()
          const unboxed = receipt?.receipt || receipt
          setActivePrintReceipt({
            ...unboxed,
            orderNo: selectedOrderForReceipt?.orderNo || unboxed?.orderNo,
            totalQuoted: Number(selectedOrderForReceipt?.totalPrice || unboxed?.totalQuoted || 0)
          })
          setPrintReceiptModalOpen(true)
        }}
      />

      {/* Advance Payment Receipt Print Modal */}
      <PaymentReceiptPrintModal
        isOpen={printReceiptModalOpen}
        onClose={() => {
          setPrintReceiptModalOpen(false)
          setActivePrintReceipt(null)
        }}
        receipt={activePrintReceipt}
        settings={settings}
      />

      {/* Create Advance Proforma Invoice Modal */}
      {proformaModalOrder && (
        <CreateAdvanceProformaModal
          isOpen={true}
          onClose={() => setProformaModalOrder(null)}
          order={proformaModalOrder}
          settings={settings}
          onSuccess={(inv) => {
            setActivePrintProforma(inv);
          }}
        />
      )}

      {/* Work Order Print / Job Traveler Modal */}
      {printWorkOrderTarget && (
        <WorkOrderPrintModal
          isOpen={true}
          onClose={() => setPrintWorkOrderTarget(null)}
          workOrder={printWorkOrderTarget}
          settings={settings}
        />
      )}

      {/* Create Work Order Review Confirmation Modal */}
      {createWoModalOrder && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-ice-blur bg-white/50 dark:bg-white/12 backdrop-blur-md animate-fade-in">
          <div className="relative w-full max-w-xl bg-surface border border-theme shadow-2xl rounded-none flex flex-col max-h-[90vh] overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-theme-subtle bg-surface2">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                  <Factory size={18} />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-primary flex items-center gap-2">
                    Issue Production Work Order
                    <span className="font-mono text-xs px-2 py-0.5 bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                      SO #${createWoModalOrder.orderNo}
                    </span>
                  </h2>
                  <p className="text-[11px] text-muted">
                    Review quotation line items and specifications before releasing to shop floor
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateWoModalOrder(null)}
                className="p-1.5 text-muted hover:text-primary hover:bg-surface3 transition-colors rounded-none"
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1 custom-scrollbar text-xs">
              {/* Order summary info */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-surface2/60 border border-theme-subtle">
                <div>
                  <span className="text-[10px] text-muted uppercase font-bold tracking-wider block">Customer</span>
                  <span className="font-bold text-primary">${createWoModalOrder.customerName}</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted uppercase font-bold tracking-wider block">Quotation Reference</span>
                  <span className="font-mono font-semibold text-secondary">${createWoModalOrder.quotationNo || createWoModalOrder.quoteId || 'Direct'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted uppercase font-bold tracking-wider block">Customer PO #</span>
                  <span className="font-mono font-semibold text-secondary">${createWoModalOrder.customerPoNo || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted uppercase font-bold tracking-wider block">Target Delivery</span>
                  <span className="font-mono font-semibold text-secondary">${createWoModalOrder.deliveryDate || 'TBD'}</span>
                </div>
              </div>

              {/* Title & Priority inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-bold text-secondary uppercase tracking-wider block mb-1">
                    Job Card Title
                  </label>
                  <input
                    type="text"
                    value={createWoJobTitle}
                    onChange={(e) => setCreateWoJobTitle(e.target.value)}
                    className="w-full bg-surface border border-theme-subtle rounded-none px-3 py-1.5 text-xs text-primary outline-none focus:border-amber-500 font-medium"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-secondary uppercase tracking-wider block mb-1">
                    Priority
                  </label>
                  <select
                    value={createWoPriority}
                    onChange={(e) => setCreateWoPriority(e.target.value)}
                    className="w-full bg-surface border border-theme-subtle rounded-none px-3 py-1.5 text-xs text-primary outline-none focus:border-amber-500 font-semibold"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
              </div>

              {/* Quotation Line Items & Descriptions */}
              <div>
                <label className="text-[11px] font-bold text-secondary uppercase tracking-wider block mb-1.5">
                  Production Scope &amp; Descriptions ({createWoModalItems.length} item{createWoModalItems.length !== 1 ? 's' : ''})
                </label>
                <div className="border border-theme-subtle rounded-none overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-surface2/80 border-b border-theme-subtle text-[10px] uppercase font-bold text-muted">
                        <th className="py-1.5 px-2 text-center w-8">#</th>
                        <th className="py-1.5 px-3 text-left">Quotation Description &amp; Scope</th>
                        <th className="py-1.5 px-3 text-center w-16">Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-theme-subtle">
                      {createWoModalItems.map((item, idx) => (
                        <tr key={idx} className="hover:bg-surface2/40">
                          <td className="py-2 px-2 text-center font-mono text-muted">{idx + 1}</td>
                          <td className="py-2 px-3 font-medium text-primary whitespace-pre-line leading-relaxed">
                            {item.description}
                          </td>
                          <td className="py-2 px-3 text-center font-mono font-bold text-primary">
                            {item.qty}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Department Routing Selection */}
              <div>
                <label className="text-[11px] font-bold text-secondary uppercase tracking-wider block mb-1.5">
                  Send Work Order To
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCreateWoRouting('Design Department')}
                    className={`p-2.5 text-left border rounded-none transition-all ${
                      createWoRouting === 'Design Department'
                        ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold'
                        : 'border-theme-subtle bg-surface text-secondary hover:bg-surface2'
                    }`}
                  >
                    <div className="text-xs">Planning (Planner Queue)</div>
                    <div className="text-[10px] text-muted font-normal mt-0.5">Planner uploads drawings &amp; plans materials first</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateWoRouting('Direct Production')}
                    className={`p-2.5 text-left border rounded-none transition-all ${
                      createWoRouting === 'Direct Production'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold'
                        : 'border-theme-subtle bg-surface text-secondary hover:bg-surface2'
                    }`}
                  >
                    <div className="text-xs">Direct Workshop</div>
                    <div className="text-[10px] text-muted font-normal mt-0.5">Plan directly in BOM Planning (Material &amp; Workflow)</div>
                  </button>
                </div>
              </div>

              {/* Special Instructions / Notes */}
              <div>
                <label className="text-[11px] font-bold text-secondary uppercase tracking-wider block mb-1">
                  Workshop Instructions / Notes (Optional)
                </label>
                <textarea
                  value={createWoNotes}
                  onChange={(e) => setCreateWoNotes(e.target.value)}
                  placeholder="Special instructions for cutting, tolerances, finishing or delivery packaging..."
                  rows={2}
                  className="w-full bg-surface border border-theme-subtle rounded-none p-2.5 text-xs text-primary outline-none focus:border-amber-500 resize-none"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2.5 px-5 py-3 border-t border-theme-subtle bg-surface2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCreateWoModalOrder(null)}
                disabled={createWoSubmitting}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={Factory}
                onClick={submitCreateWorkOrder}
                loading={createWoSubmitting}
                className="text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white"
              >
                Confirm &amp; Issue Work Order
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Proforma Invoice Print / PDF View Modal */}
      {activePrintProforma && (
        <ProformaInvoicePrintModal
          isOpen={true}
          onClose={() => setActivePrintProforma(null)}
          invoice={activePrintProforma}
          settings={settings}
          onDelete={handleDeleteProforma}
        />
      )}

      {/* Change Sales Order Number Modal */}
      {changeNumberTarget && (
        <Modal
          isOpen={true}
          onClose={() => {
            if (!submittingChangeNumber) setChangeNumberTarget(null);
          }}
          title={`Change Sales Order Number — #${changeNumberTarget.orderNo || changeNumberTarget.id}`}
        >
          <form onSubmit={handleConfirmChangeOrderNo} className="space-y-4">
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-none text-xs text-amber-700 dark:text-amber-400 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle size={14} className="shrink-0" /> Important Data Integrity Notice
              </div>
              <p>
                Changing the Sales Order number will update all linked Work Orders, Invoices, Delivery Gate Passes, and Receipts. Existing orders and other numbers in the system remain safe and unaffected.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-secondary uppercase tracking-wider mb-1">
                Current Sales Order Number
              </label>
              <input
                type="text"
                disabled
                value={changeNumberTarget.orderNo || changeNumberTarget.id}
                className="w-full bg-surface2 border border-theme-subtle rounded-none p-2 font-mono text-xs text-muted cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-secondary uppercase tracking-wider mb-1">
                New Sales Order Number <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                autoFocus
                required
                value={newOrderNoInput}
                onChange={(e) => setNewOrderNoInput(e.target.value)}
                placeholder="e.g. SO-6004, SO-1001"
                className="w-full bg-surface border border-theme-subtle rounded-none p-2 font-mono text-xs text-primary outline-none focus:border-amber-500"
              />
              <span className="text-[11px] text-muted mt-1 block">
                Enter your preferred order number. Spaces will be trimmed automatically.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-theme-subtle">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setChangeNumberTarget(null)}
                disabled={submittingChangeNumber}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={submittingChangeNumber}
                className="text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold"
              >
                Update Order Number
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Assign / Change Work Order Modal */}
      {assignWoTarget && (() => {
        const cleanTyped = assignWoInput.trim().toUpperCase();
        const matchedWo = cleanTyped
          ? workOrdersList.find((w: any) =>
              String(w.orderNo || '').toUpperCase() === cleanTyped ||
              String(w.id || '').toUpperCase() === cleanTyped
            )
          : null;
        const targetSoNo = assignWoTarget.order.orderNo || assignWoTarget.order.id;

        return (
          <Modal
            isOpen={true}
            onClose={() => {
              if (!submittingAssignWo) setAssignWoTarget(null);
            }}
            title={`Assign / Change Work Order — #${targetSoNo}`}
          >
            <form onSubmit={handleConfirmAssignWo} className="space-y-4">
              <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 rounded-none text-xs text-indigo-700 dark:text-indigo-300 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <ArrowLeftRight size={14} className="shrink-0" /> Work Order Reassignment &amp; Traceability
                </div>
                <p>
                  Enter an existing Work Order number (e.g. <span className="font-mono font-bold">WO-SO-6285</span>) to assign it to <span className="font-mono font-bold">{targetSoNo}</span>. It will automatically be detached from its current Sales Order and updated in Traceability.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-secondary uppercase tracking-wider mb-1">
                    Target Sales Order
                  </label>
                  <input
                    type="text"
                    disabled
                    value={targetSoNo}
                    className="w-full bg-surface2 border border-theme-subtle rounded-none p-2 font-mono text-xs text-muted cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-secondary uppercase tracking-wider mb-1">
                    Current Linked Work Order
                  </label>
                  <input
                    type="text"
                    disabled
                    value={assignWoTarget.currentWO ? (assignWoTarget.currentWO.orderNo || assignWoTarget.currentWO.id) : 'None (No WO Linked)'}
                    className="w-full bg-surface2 border border-theme-subtle rounded-none p-2 font-mono text-xs text-muted cursor-not-allowed"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-secondary uppercase tracking-wider mb-1">
                  Work Order Number to Assign <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  list="assign-wo-options"
                  autoFocus
                  required
                  value={assignWoInput}
                  onChange={(e) => setAssignWoInput(e.target.value)}
                  placeholder="e.g. WO-SO-6285"
                  className="w-full bg-surface border border-theme-subtle rounded-none p-2 font-mono text-xs text-primary outline-none focus:border-indigo-500"
                />
                <datalist id="assign-wo-options">
                  {workOrdersList.map((w: any) => {
                    const wNo = w.orderNo || w.id;
                    return (
                      <option key={w.id} value={wNo}>
                        {wNo} {w.salesOrderNo ? `(Currently: ${w.salesOrderNo})` : '(Unassigned)'} — {w.customerCompany || w.customer || ''}
                      </option>
                    );
                  })}
                </datalist>
                <span className="text-[11px] text-muted mt-1 block">
                  Type the Work Order number directly or pick from existing Work Orders.
                </span>
              </div>

              {matchedWo && (
                <div className={`p-2.5 border text-xs rounded-none ${
                  matchedWo.salesOrderNo === targetSoNo
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300'
                }`}>
                  {matchedWo.salesOrderNo === targetSoNo ? (
                    <span><strong className="font-mono">{matchedWo.orderNo || matchedWo.id}</strong> is already assigned to <strong className="font-mono">{targetSoNo}</strong>.</span>
                  ) : matchedWo.salesOrderNo ? (
                    <span>
                      <strong className="font-mono">{matchedWo.orderNo || matchedWo.id}</strong> is currently assigned to <strong className="font-mono">{matchedWo.salesOrderNo}</strong>. Saving will detach it from <strong className="font-mono">{matchedWo.salesOrderNo}</strong> and assign it to <strong className="font-mono">{targetSoNo}</strong>.
                    </span>
                  ) : (
                    <span>
                      <strong className="font-mono">{matchedWo.orderNo || matchedWo.id}</strong> is currently unassigned and will be linked to <strong className="font-mono">{targetSoNo}</strong>.
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-theme-subtle">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAssignWoTarget(null)}
                  disabled={submittingAssignWo}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={submittingAssignWo}
                  className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                >
                  Assign Work Order
                </Button>
              </div>
            </form>
          </Modal>
        );
      })()}

      {/* Unpaid Proforma Warning & Resolution Modal */}
      {unpaidProformaPrompt && (
        <Modal
          isOpen={true}
          onClose={() => setUnpaidProformaPrompt(null)}
          title="Advance Proforma Payment Notice"
          size="md"
        >
          <div className="space-y-4">
            <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-none flex items-start gap-3">
              <div className="p-2 bg-amber-500/20 text-amber-600 rounded-none shrink-0 mt-0.5">
                <AlertTriangle size={18} />
              </div>
              <div className="text-xs space-y-1.5">
                <div className="font-bold text-amber-800 dark:text-amber-300">
                  Advance Proforma Invoice has no recorded payment!
                </div>
                <p className="text-secondary leading-relaxed">
                  An Advance Proforma Invoice (<strong>#{unpaidProformaPrompt.proforma.invoiceNo || unpaidProformaPrompt.proforma.id}</strong>) of{' '}
                  <strong className="text-primary">
                    {formatCurrency(
                      Number(unpaidProformaPrompt.proforma.total || unpaidProformaPrompt.proforma.amount || 0),
                      false,
                      unpaidProformaPrompt.proforma.currency ||
                        unpaidProformaPrompt.order?.currency ||
                        (unpaidProformaPrompt.order?.isForeign || unpaidProformaPrompt.proforma.taxProfileId === 'tp_export_zero_rated' ? 'USD' : 'LKR')
                    )}
                  </strong>{' '}
                  was issued for Order <strong>#{unpaidProformaPrompt.order.orderNo || unpaidProformaPrompt.order.id}</strong>, but no payment or advance receipt has been registered against it yet.
                </p>
                <p className="text-muted text-[11px]">
                  Please choose how you wish to proceed:
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {/* Option 1: Record Advance Payment Receipt */}
              <button
                type="button"
                onClick={() => {
                  const targetOrd = unpaidProformaPrompt.order;
                  setUnpaidProformaPrompt(null);
                  handleOpenReceiptModal(targetOrd);
                }}
                className="w-full p-3 bg-surface hover:bg-emerald-500/10 border border-theme-subtle hover:border-emerald-500/40 text-left transition-colors flex items-center justify-between group cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 shrink-0">
                    <Receipt size={16} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-primary group-hover:text-emerald-600 transition-colors">
                      Record Payment for Proforma (Pay Now)
                    </div>
                    <div className="text-[11px] text-muted">
                      Open payment receipt modal to record customer's advance deposit before billing.
                    </div>
                  </div>
                </div>
                <span className="text-xs font-bold text-emerald-600 px-2 py-1 bg-emerald-500/10 border border-emerald-500/20 shrink-0">
                  Pay Proforma
                </span>
              </button>

              {/* Option 2: Cancel/Delete Proforma & Proceed to Final Invoice */}
              <button
                type="button"
                onClick={async () => {
                  const { order, proforma, specificDispatchNo } = unpaidProformaPrompt;
                  const confirmed = await showConfirm(
                    `Are you sure you want to cancel & delete Proforma Invoice "${proforma.invoiceNo || proforma.id}" and proceed directly to creating the Final Tax Invoice?`,
                    'Cancel Proforma & Create Invoice'
                  );
                  if (!confirmed) return;

                  try {
                    await deleteInvoice(proforma.id || proforma.invoiceNo);
                    toast(`Proforma invoice ${proforma.invoiceNo || proforma.id} cancelled successfully!`, 'success');
                    refetchInvoices();
                    setUnpaidProformaPrompt(null);
                    // Now proceed directly to final tax invoice
                    handleInvoiceClick(order, specificDispatchNo, true);
                  } catch (err: any) {
                    console.error('Failed to cancel proforma invoice:', err);
                    toast(err.message || 'Failed to cancel proforma invoice', 'error');
                  }
                }}
                className="w-full p-3 bg-surface hover:bg-rose-500/10 border border-theme-subtle hover:border-rose-500/40 text-left transition-colors flex items-center justify-between group cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-rose-500/10 text-rose-600 border border-rose-500/20 shrink-0">
                    <Trash2 size={16} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-primary group-hover:text-rose-600 transition-colors">
                      Cancel Proforma &amp; Create Final Invoice
                    </div>
                    <div className="text-[11px] text-muted">
                      Deletes the advance proforma and takes you directly to generate the final Tax Invoice.
                    </div>
                  </div>
                </div>
                <span className="text-xs font-bold text-rose-600 px-2 py-1 bg-rose-500/10 border border-rose-500/20 shrink-0">
                  Cancel &amp; Invoice
                </span>
              </button>

              {/* Option 3: Continue directly without proforma payment (bypass) */}
              <button
                type="button"
                onClick={() => {
                  const { order, specificDispatchNo } = unpaidProformaPrompt;
                  setUnpaidProformaPrompt(null);
                  handleInvoiceClick(order, specificDispatchNo, true);
                }}
                className="w-full p-2.5 bg-surface hover:bg-surface2 border border-theme-subtle text-left transition-colors flex items-center justify-between text-muted hover:text-primary cursor-pointer text-xs"
              >
                <span>Ignore &amp; Proceed to Final Invoice anyway</span>
                <span className="text-[10px] font-mono opacity-70">Proceed →</span>
              </button>
            </div>

            <div className="flex justify-end pt-2 border-t border-theme-subtle">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setUnpaidProformaPrompt(null)}
                className="text-xs"
              >
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Rework Sales Order Creation & Billing Decision Modal */}
      {reworkModalState && (
        <ReworkSalesOrderModal
          isOpen={!!reworkModalState}
          onClose={() => setReworkModalState(null)}
          sourceOrder={reworkModalState.order}
          allOrders={orders || []}
          mode={reworkModalState.mode}
          onSuccess={(newOrder) => {
            refetch();
            invalidateDataCache('finishedGoodsOrders');
            if (reworkModalState.mode === 'create') {
              toast(`Rework Sales Order ${newOrder?.orderNo || ''} created successfully!`, 'success');
            } else {
              toast('Rework Billing & Amount updated successfully!', 'success');
            }
          }}
        />
      )}

      {/* Sales Order Return Modal */}
      {returnModalOrder && (
        <Modal
          isOpen={Boolean(returnModalOrder)}
          onClose={() => !submittingReturn && setReturnModalOrder(null)}
          title={`Sales Order Return — ${returnModalOrder.orderNo || returnModalOrder.id}`}
          size="lg"
        >
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-surface2/60 border border-theme-subtle rounded-lg flex items-center justify-between">
              <div>
                <div className="font-bold text-primary">{returnModalOrder.customerCompany || returnModalOrder.customerName || 'Customer'}</div>
                <div className="text-[11px] text-muted font-mono">Order: {returnModalOrder.orderNo || returnModalOrder.id}</div>
              </div>
              <div className="text-right font-mono">
                <div className="text-[10px] text-muted uppercase">Return Value</div>
                <div className="font-bold text-rose-600 text-sm">
                  {formatCurrency(
                    returnItems.reduce((s, it) => s + (Number(it.returnQty || 0) * Number(it.unitPrice || 0)), 0),
                    false,
                    returnModalOrder.currency || 'LKR'
                  )}
                </div>
              </div>
            </div>

            <div className="border border-theme-subtle rounded-lg overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-surface2 text-[10px] uppercase text-muted">
                  <tr>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2 text-right">Ordered</th>
                    <th className="px-3 py-2 text-right">Dispatched</th>
                    <th className="px-3 py-2 text-right w-28">Return Qty</th>
                    <th className="px-3 py-2 text-right">Unit Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-theme-subtle/50">
                  {returnItems.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-medium text-primary">{it.name || it.desc || it.description || 'Item'}</td>
                      <td className="px-3 py-2 text-right font-mono text-muted">{it.orderedQty}</td>
                      <td className="px-3 py-2 text-right font-mono text-secondary font-semibold">{it.dispatchedQty}</td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={Math.max(it.orderedQty, it.dispatchedQty)}
                          step="any"
                          value={it.returnQty}
                          onChange={e => {
                            const maxQ = Math.max(it.orderedQty, it.dispatchedQty)
                            const val = Math.max(0, Math.min(maxQ, Number(e.target.value) || 0))
                            setReturnItems(prev => prev.map((x, i) => i === idx ? { ...x, returnQty: val } : x))
                          }}
                          className="w-24 input-base text-right font-mono py-1"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono">{formatCurrency(Number(it.unitPrice || 0), false, returnModalOrder.currency || 'LKR')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <label className="flex items-center gap-2 font-semibold text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={returnRestock}
                onChange={e => setReturnRestock(e.target.checked)}
                className="w-3.5 h-3.5 accent-emerald-500 rounded"
              />
              <span>Restock returned items back to Inventory</span>
            </label>

            <div>
              <label className="block font-semibold text-secondary mb-1">Return Reason / Notes</label>
              <textarea
                rows={2}
                value={returnReason}
                onChange={e => setReturnReason(e.target.value)}
                placeholder="e.g. Damaged on delivery, customer cancelled..."
                className="w-full input-base"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-theme-subtle">
              <Button variant="ghost" type="button" onClick={() => setReturnModalOrder(null)} disabled={submittingReturn}>
                Cancel
              </Button>
              <Button
                variant="primary"
                type="button"
                disabled={submittingReturn || returnItems.every(it => !(Number(it.returnQty) > 0))}
                className="bg-rose-600 hover:bg-rose-700 text-white"
                onClick={async () => {
                  setSubmittingReturn(true)
                  try {
                    const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/finished-goods-orders/${encodeURIComponent(returnModalOrder.id)}/return`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        items: returnItems.filter(it => Number(it.returnQty) > 0),
                        reason: returnReason,
                        restockToInventory: returnRestock
                      })
                    })
                    const data = await res.json()
                    if (!res.ok) throw new Error(data.error || 'Failed to process return')
                    invalidateDataCache('finishedGoodsOrders')
                    invalidateDataCache('inventory')
                    await Promise.all([refetch(), refetchSalesReturns()])
                    toast(`Return Note ${data.returnNote?.returnNo || ''} created!`, 'success')
                    setReturnModalOrder(null)
                    if (data.returnNote) setPrintReturnNote(data.returnNote)
                  } catch (err: any) {
                    toast(err?.message || 'Failed to process return', 'error')
                  } finally {
                    setSubmittingReturn(false)
                  }
                }}
              >
                {submittingReturn ? 'Processing...' : 'Confirm Sales Return'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Printable Sales Return Note Modal */}
      {printReturnNote && (
        <SalesReturnNotePrintModal
          isOpen={Boolean(printReturnNote)}
          onClose={() => setPrintReturnNote(null)}
          returnNote={printReturnNote}
          customer={customers.find((c: any) => c.id === printReturnNote.customerId)}
          settings={settings}
        />
      )}
    </div>
  )
}

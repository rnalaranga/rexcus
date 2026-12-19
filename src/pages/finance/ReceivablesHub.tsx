import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Download, Plus, Filter, ArrowUpRight, Receipt, FileText, 
  CheckCircle2, Clock, AlertTriangle, CreditCard, DollarSign,
  Building2, ExternalLink, Search, RefreshCw, X, Trash2
} from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { SearchBar } from '@/components/ui/SearchBar';
import { DataTable, Column } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { formatCurrency, formatDate } from '@/lib/utils';
import { UsdLkrHint } from '@/components/ui/UsdLkrHint';
import { useInvoices, useCustomers } from '@/hooks/useData';
import { useAccounts } from '@/hooks/useFinance';
import { useSettings } from '@/contexts/SettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { useDialog } from '@/components/ui/DialogProvider';
import { addInvoicePayment, fetchPaymentReceipts, deleteInvoice, deletePaymentReceipt } from '@/lib/api';
import { TraceabilityDropdown, TraceNode } from '@/components/TraceabilityDropdown';
import { useQuotations, useFinishedGoodsOrders, useWorkOrders } from '@/hooks/useData';
import { fetchGatePasses } from '@/lib/api';
import { CreatePaymentReceiptModal } from '@/components/CreatePaymentReceiptModal';
import { PaymentReceiptPrintModal } from '@/components/PaymentReceiptPrintModal';
import { ProformaInvoicePrintModal } from '@/components/crm/ProformaInvoicePrintModal';
import { CreateOpeningOutstandingModal } from '@/components/finance/CreateOpeningOutstandingModal';
import { MultiInvoiceSettlementModal } from '@/components/finance/MultiInvoiceSettlementModal';
import { WorkflowPipelineBanner } from '@/components/common/WorkflowPipelineBanner';
import { AccountAutocomplete } from '@/components/ui/AccountAutocomplete';

type ActiveTab = 'aging' | 'invoices' | 'proformas' | 'receipts';

export const ReceivablesHub: React.FC = () => {
  const navigate = useNavigate();
  const [invPage, setInvPage] = useState(1);
  const [piPage, setPiPage] = useState(1);
  const [recPage, setRecPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const { user, can } = useAuth();
  const isAdmin = Boolean(
    user?.role === 'admin' ||
    user?.roleName?.toLowerCase() === 'admin' ||
    user?.roleName?.toLowerCase().includes('administrator') ||
    user?.permissions?.includes('*') ||
    user?.permissions?.includes('admin')
  );
  const canRecordPayment = Boolean(
    user?.role === 'finance_manager' ||
    user?.role === 'admin' ||
    user?.roleName?.toLowerCase() === 'finance manager' ||
    can('finance.payments.record')
  );
  const { toast, showConfirm } = useDialog();
  const { settings } = useSettings();
  const { data: allInvoices = [], loading: loadingInvoices, refetch: refetchInvoices } = useInvoices();
  const { data: customers = [] } = useCustomers();
  const { data: accounts = [] } = useAccounts();
  const { data: quotations = [] } = useQuotations();
  const { data: salesOrders = [] } = useFinishedGoodsOrders();
  const { data: workOrders = [] } = useWorkOrders();
  const [gatePasses, setGatePasses] = useState<any[]>([]);

  // Sorting States for Receivables tables
  const [invSortField, setInvSortField] = useState<string>('invoiceNo');
  const [invSortDir, setInvSortDir] = useState<'asc' | 'desc'>('desc');

  const [profSortField, setProfSortField] = useState<string>('invoiceNo');
  const [profSortDir, setProfSortDir] = useState<'asc' | 'desc'>('desc');

  const [recSortField, setRecSortField] = useState<string>('receiptNo');
  const [recSortDir, setRecSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    fetchGatePasses()
      .then(res => setGatePasses(Array.isArray(res) ? res : []))
      .catch(() => setGatePasses([]));
  }, []);

  const handleToggleSort = (
    field: string, 
    currentField: string, 
    setField: (f: string) => void, 
    currentDir: 'asc' | 'desc', 
    setDir: React.Dispatch<React.SetStateAction<'asc' | 'desc'>>
  ) => {
    if (field === currentField) {
      setDir(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setField(field);
      setDir('asc');
    }
  };

  const renderSortIndicator = (field: string, currentField: string, currentDir: 'asc' | 'desc') => {
    if (field !== currentField) {
      return <span className="text-muted/40 font-mono ml-1 text-[10px]">↕</span>;
    }
    return (
      <span className="text-rex-600 dark:text-rex-400 font-bold font-mono ml-1 text-[11px]">
        {currentDir === 'asc' ? '▲' : '▼'}
      </span>
    );
  };

  const buildInvoiceTraceNodes = (inv: any): TraceNode[] => {
    const nodes: TraceNode[] = [];
    const invNo = inv.invoiceNo || inv.id;
    const ordNo = inv.orderNo;
    const matchedSO = salesOrders.find((so: any) => 
      (ordNo && (so.orderNo === ordNo || so.id === ordNo)) ||
      (so.invoiceNo && so.invoiceNo === invNo)
    );
    const quoteNo = inv.quotationNo || matchedSO?.quotationNo;
    const matchedQuote = quotations.find((q: any) => 
      (quoteNo && (q.quotationNo === quoteNo || q.id === quoteNo))
    );
    const matchedGP = gatePasses.filter((gp: any) => 
      (ordNo && (gp.orderNo === ordNo || (gp.orderRef && gp.orderRef.includes(ordNo)))) ||
      (gp.invoiceNo && gp.invoiceNo === invNo)
    );
    const matchedReceipts = paymentReceipts.filter((r: any) =>
      (r.invoiceNo && r.invoiceNo === invNo) ||
      (ordNo && (r.orderNo === ordNo || r.orderRef === ordNo))
    );

    if (quoteNo || matchedQuote) {
      nodes.push({
        type: 'quotation',
        title: 'Quotation',
        reference: quoteNo || matchedQuote?.quotationNo || 'QUO',
        subtitle: matchedQuote?.date || '',
        statusBadge: { label: matchedQuote?.status || 'Approved', variant: 'success' },
        navigateUrl: `/crm/quotations?search=${encodeURIComponent(quoteNo || matchedQuote?.quotationNo)}`
      });
    }

    if (ordNo || matchedSO) {
      nodes.push({
        type: 'order',
        title: 'Sales Order',
        reference: ordNo || matchedSO?.orderNo || 'SO',
        subtitle: matchedSO?.orderDate || '',
        statusBadge: { label: matchedSO?.status || 'Confirmed', variant: 'info' },
        navigateUrl: `/crm/sales-orders?search=${encodeURIComponent(ordNo || matchedSO?.orderNo)}`
      });
    }

    // Linked Work Order
    const matchedWo = workOrders.find((w: any) =>
      (ordNo && (w.orderNo === ordNo || (w.title && w.title.includes(ordNo)) || (w.salesOrderNo && w.salesOrderNo === ordNo))) ||
      (matchedSO?.orderNo && (w.orderNo === matchedSO.orderNo || (w.title && w.title.includes(matchedSO.orderNo)) || (w.salesOrderNo && w.salesOrderNo === matchedSO.orderNo))) ||
      (quoteNo && ((w.quotationNo && w.quotationNo === quoteNo) || (w.sourceQuoteId && (String(w.sourceQuoteId) === String(quoteNo) || String(w.sourceQuoteId) === String(inv.quotationId))))) ||
      (matchedQuote?.id && (w.sourceQuoteId && String(w.sourceQuoteId) === String(matchedQuote.id)))
    );
    if (matchedWo) {
      nodes.push({
        type: 'work_order',
        title: 'Work Order',
        reference: matchedWo.orderNo || matchedWo.id,
        subtitle: `Job Traveler • ${matchedWo.title || ''}`,
        statusBadge: {
          label: matchedWo.status || 'In Production',
          variant: matchedWo.status === 'Completed' ? 'success' : 'warning'
        },
        navigateUrl: `/production/work-orders?search=${encodeURIComponent(matchedWo.orderNo || matchedWo.id)}`
      });
    }

    matchedGP.forEach((gp: any) => {
      nodes.push({
        type: 'gate_pass',
        title: 'Gate Pass / Dispatch',
        reference: gp.passNo || gp.id,
        subtitle: gp.date || '',
        statusBadge: { label: gp.status || 'Issued', variant: 'warning' },
        navigateUrl: `/inventory/gate-passes?search=${encodeURIComponent(gp.passNo || gp.id)}`
      });
    });

    nodes.push({
      type: 'invoice',
      title: 'Tax Invoice',
      reference: invNo,
      subtitle: inv.date || '',
      statusBadge: { 
        label: (Number(inv.paidAmount || 0) >= Number(inv.total || inv.amount || 0)) ? 'Paid' : (Number(inv.paidAmount || 0) > 0 ? 'Partially Paid' : 'Issued'), 
        variant: (Number(inv.paidAmount || 0) >= Number(inv.total || inv.amount || 0)) ? 'success' : 'warning'
      },
      navigateUrl: `/finance/invoices?search=${encodeURIComponent(invNo)}`
    });

    matchedReceipts.forEach((r: any) => {
      nodes.push({
        type: 'receipt',
        title: 'Payment Receipt',
        reference: r.receiptNo || r.id,
        subtitle: r.date || '',
        statusBadge: { label: 'Collected', variant: 'success' }
      });
    });

    return nodes;
  };

  const buildProformaTraceNodes = (pi: any): TraceNode[] => {
    const nodes: TraceNode[] = [];
    const piNo = pi.invoiceNo || pi.id;
    const ordNo = pi.orderNo;
    const matchedSO = salesOrders.find((so: any) => 
      (ordNo && (so.orderNo === ordNo || so.id === ordNo))
    );
    const quoteNo = pi.quotationNo || matchedSO?.quotationNo;
    const matchedQuote = quotations.find((q: any) => 
      (quoteNo && (q.quotationNo === quoteNo || q.id === quoteNo))
    );
    const matchedReceipts = paymentReceipts.filter((r: any) =>
      (r.invoiceNo && r.invoiceNo === piNo) ||
      (ordNo && (r.orderNo === ordNo || r.orderRef === ordNo))
    );

    if (quoteNo || matchedQuote) {
      nodes.push({
        type: 'quotation',
        title: 'Quotation',
        reference: quoteNo || matchedQuote?.quotationNo || 'QUO',
        subtitle: matchedQuote?.date || '',
        statusBadge: { label: matchedQuote?.status || 'Approved', variant: 'success' },
        navigateUrl: `/crm/quotations?search=${encodeURIComponent(quoteNo || matchedQuote?.quotationNo)}`
      });
    }

    if (ordNo || matchedSO) {
      nodes.push({
        type: 'order',
        title: 'Sales Order',
        reference: ordNo || matchedSO?.orderNo || 'SO',
        subtitle: matchedSO?.orderDate || '',
        statusBadge: { label: matchedSO?.status || 'Confirmed', variant: 'info' },
        navigateUrl: `/crm/sales-orders?search=${encodeURIComponent(ordNo || matchedSO?.orderNo)}`
      });
    }

    // Linked Work Order
    const matchedWo = workOrders.find((w: any) =>
      (ordNo && (w.orderNo === ordNo || (w.title && w.title.includes(ordNo)) || (w.salesOrderNo && w.salesOrderNo === ordNo))) ||
      (matchedSO?.orderNo && (w.orderNo === matchedSO.orderNo || (w.title && w.title.includes(matchedSO.orderNo)) || (w.salesOrderNo && w.salesOrderNo === matchedSO.orderNo))) ||
      (quoteNo && ((w.quotationNo && w.quotationNo === quoteNo) || (w.sourceQuoteId && String(w.sourceQuoteId) === String(pi.quotationId)))) ||
      (matchedQuote?.id && (w.sourceQuoteId && String(w.sourceQuoteId) === String(matchedQuote.id)))
    );
    if (matchedWo) {
      nodes.push({
        type: 'work_order',
        title: 'Work Order',
        reference: matchedWo.orderNo || matchedWo.id,
        subtitle: `Job Traveler • ${matchedWo.title || ''}`,
        statusBadge: {
          label: matchedWo.status || 'In Production',
          variant: matchedWo.status === 'Completed' ? 'success' : 'warning'
        },
        navigateUrl: `/production/work-orders?search=${encodeURIComponent(matchedWo.orderNo || matchedWo.id)}`
      });
    }

    nodes.push({
      type: 'proforma',
      title: 'Advance Proforma',
      reference: piNo,
      subtitle: pi.date || '',
      statusBadge: { 
        label: (Number(pi.paidAmount || 0) >= Number(pi.total || pi.amount || 0)) ? 'Paid' : 'Pending Advance', 
        variant: (Number(pi.paidAmount || 0) >= Number(pi.total || pi.amount || 0)) ? 'success' : 'warning'
      }
    });

    matchedReceipts.forEach((r: any) => {
      nodes.push({
        type: 'receipt',
        title: 'Advance Receipt',
        reference: r.receiptNo || r.id,
        subtitle: r.date || '',
        statusBadge: { label: 'Collected', variant: 'success' }
      });
    });

    return nodes;
  };

  const buildReceiptTraceNodes = (rec: any): TraceNode[] => {
    const nodes: TraceNode[] = [];
    const recNo = rec.receiptNo || rec.id;
    const ordNo = rec.orderNo || rec.orderRef;
    const quoteNo = rec.quotationNo || rec.quoteNo;
    const invNo = rec.invoiceNo;

    if (quoteNo) {
      nodes.push({
        type: 'quotation',
        title: 'Quotation',
        reference: quoteNo,
        statusBadge: { label: 'Approved', variant: 'success' },
        navigateUrl: `/crm/quotations?search=${encodeURIComponent(quoteNo)}`
      });
    }

    if (ordNo) {
      nodes.push({
        type: 'order',
        title: 'Sales Order',
        reference: ordNo,
        statusBadge: { label: 'Confirmed', variant: 'info' },
        navigateUrl: `/crm/sales-orders?search=${encodeURIComponent(ordNo)}`
      });
    }

    if (invNo) {
      nodes.push({
        type: 'invoice',
        title: 'Invoice / Proforma',
        reference: invNo,
        statusBadge: { label: 'Linked', variant: 'info' },
        navigateUrl: `/finance/invoices?search=${encodeURIComponent(invNo)}`
      });
    }

    // Linked Work Order
    const matchedWo = workOrders.find((w: any) =>
      (ordNo && (w.orderNo === ordNo || (w.title && w.title.includes(ordNo)) || (w.salesOrderNo && w.salesOrderNo === ordNo))) ||
      (quoteNo && ((w.quotationNo && w.quotationNo === quoteNo) || (w.title && w.title.includes(quoteNo))))
    );
    if (matchedWo) {
      nodes.push({
        type: 'work_order',
        title: 'Work Order',
        reference: matchedWo.orderNo || matchedWo.id,
        subtitle: `Job Traveler • ${matchedWo.title || ''}`,
        statusBadge: {
          label: matchedWo.status || 'In Production',
          variant: matchedWo.status === 'Completed' ? 'success' : 'warning'
        },
        navigateUrl: `/production/work-orders?search=${encodeURIComponent(matchedWo.orderNo || matchedWo.id)}`
      });
    }

    nodes.push({
      type: 'receipt',
      title: 'Payment Receipt',
      reference: recNo,
      subtitle: rec.date || '',
      statusBadge: { label: 'Collected', variant: 'success' }
    });

    return nodes;
  };

  const [activeTab, setActiveTab] = useState<ActiveTab>('aging');
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [agingData, setAgingData] = useState<any[]>([]);
  const [loadingAging, setLoadingAging] = useState(true);
  const [paymentReceipts, setPaymentReceipts] = useState<any[]>([]);
  const [loadingReceipts, setLoadingReceipts] = useState(true);

  // Proforma Invoice Print Modal State
  const [activePrintProforma, setActivePrintProforma] = useState<any | null>(null);

  // Payment Recording Modal State
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<any | null>(null);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    method: 'Bank Transfer',
    accountId: '',
    reference: '',
    date: new Date().toISOString().slice(0, 10),
    notes: ''
  });

  // Advance Receipt Modal States
  const [isCreateReceiptOpen, setIsCreateReceiptOpen] = useState(false);
  const [printReceipt, setPrintReceipt] = useState<any | null>(null);
  const [isOpeningModalOpen, setIsOpeningModalOpen] = useState(false);

  // Multi-Invoice Customer Settlement Modal States
  const [isMultiSettlementOpen, setIsMultiSettlementOpen] = useState(false);
  const [settlementCustomer, setSettlementCustomer] = useState<any | null>(null);

  // Fetch AR Aging Report Data
  const loadAging = useCallback(() => {
    setLoadingAging(true);
    fetch(`${import.meta.env.VITE_API_URL || '/api'}/finance/reports/aging?type=ar`)
      .then(res => res.json())
      .then(res => {
        setAgingData(Array.isArray(res) ? res : []);
        setLoadingAging(false);
      })
      .catch(err => {
        console.error('Failed to load AR aging:', err);
        setAgingData([]);
        setLoadingAging(false);
      });
  }, []);

  // Fetch Payment Receipts List
  const loadReceipts = useCallback(() => {
    setLoadingReceipts(true);
    fetchPaymentReceipts()
      .then(res => {
        setPaymentReceipts(Array.isArray(res) ? res : []);
        setLoadingReceipts(false);
      })
      .catch(err => {
        console.error('Failed to load payment receipts:', err);
        setPaymentReceipts([]);
        setLoadingReceipts(false);
      });
  }, []);

  useEffect(() => {
    loadAging();
    loadReceipts();
  }, [loadAging, loadReceipts]);

  // Outstanding / Unpaid Commercial Invoices (excluding proformas)
  const openInvoices = useMemo(() => {
    return allInvoices.filter((inv: any) => {
      const isProf = Boolean(
        inv.isProforma ||
        inv.invoiceType === 'proforma' ||
        inv.status === 'proforma' ||
        String(inv.id || inv.invoiceNo || '').startsWith('PI-')
      );
      if (isProf) return false;
      const tot = Number(inv.total || inv.amount || 0);
      const paid = Number(inv.paidAmount || 0);
      const st = String(inv.status || '').toLowerCase();
      if (['draft', 'void', 'cancelled', 'canceled'].includes(st)) return false;
      const isPaid = st === 'paid' || (tot > 0 && paid >= tot);
      return !isPaid;
    });
  }, [allInvoices]);

  // Advance Proforma Invoices
  const proformaInvoices = useMemo(() => {
    return allInvoices.filter((inv: any) => {
      return Boolean(
        inv.isProforma ||
        inv.invoiceType === 'proforma' ||
        inv.status === 'proforma' ||
        String(inv.id || inv.invoiceNo || '').startsWith('PI-')
      );
    });
  }, [allInvoices]);

  // Proforma Summary Metrics (USD & LKR Breakdown)
  const proformaMetrics = useMemo(() => {
    let expectedLkr = 0;
    let expectedUsd = 0;
    let collectedLkr = 0;
    let collectedUsd = 0;
    let pendingCount = 0;

    proformaInvoices.forEach((pi: any) => {
      const matchedSO = salesOrders.find((so: any) => 
        (pi.orderNo && (so.orderNo === pi.orderNo || String(so.id) === String(pi.orderNo))) ||
        (pi.orderId && (String(so.id) === String(pi.orderId) || so.orderNo === pi.orderId))
      );
      const matchedCust = customers.find((c: any) => 
        c.id === pi.customerId || 
        c.id === pi.leadId ||
        (c.name && c.name.toLowerCase() === (pi.customerName || '').toLowerCase()) ||
        (c.company && c.company.toLowerCase() === (pi.customerCompany || pi.customerName || '').toLowerCase())
      );
      const matchedQuote = quotations.find((q: any) => 
        (pi.quotationNo && (q.quotationNo === pi.quotationNo || q.docNo === pi.quotationNo || String(q.id) === String(pi.quotationNo))) ||
        (matchedSO?.quotationNo && (q.quotationNo === matchedSO.quotationNo || q.docNo === matchedSO.quotationNo))
      );

      const isUSD = Boolean(
        pi.currency === 'USD' || 
        pi.currency === '$' || 
        pi.taxProfileId === 'tp_export_zero_rated' || 
        pi.isForeign ||
        matchedSO?.currency === 'USD' ||
        matchedSO?.currency === '$' ||
        matchedSO?.isForeign ||
        matchedSO?.taxProfileId === 'tp_export_zero_rated' ||
        matchedCust?.isForeign ||
        matchedCust?.currency === 'USD' ||
        matchedQuote?.currency === 'USD'
      );
      const tot = Number(pi.total || pi.amount || 0);
      const paid = Number(pi.paidAmount || 0);

      if (isUSD) {
        expectedUsd += tot;
        collectedUsd += paid;
      } else {
        expectedLkr += tot;
        collectedLkr += paid;
      }

      if (!(pi.status === 'paid' || (tot > 0 && paid >= tot))) {
        pendingCount++;
      }
    });

    const totalPendingLkr = Math.max(0, expectedLkr - collectedLkr);
    const totalPendingUsd = Math.max(0, expectedUsd - collectedUsd);

    return { 
      totalExpectedLkr: expectedLkr, 
      totalExpectedUsd: expectedUsd,
      totalCollectedLkr: collectedLkr,
      totalCollectedUsd: collectedUsd,
      totalPendingLkr,
      totalPendingUsd,
      pendingCount 
    };
  }, [proformaInvoices, salesOrders, customers, quotations]);

  const resolveAgingCurrency = useCallback((row: any) => {
    if (String(row?.currency || '').toUpperCase() === 'USD') return 'USD';
    const c = customers.find((cust: any) => String(cust.id) === String(row?.partyId));
    if (c && (c.isForeign || String(c.currency || '').toUpperCase() === 'USD')) return 'USD';
    return row?.currency || 'LKR';
  }, [customers]);

  // Summary Metrics (split LKR & USD cleanly)
  const metrics = useMemo(() => {
    let totalDue = 0;
    let totalDueUsd = 0;
    let overdue90 = 0;
    let overdue90Usd = 0;
    let current30 = 0;
    let current30Usd = 0;

    agingData.forEach((r: any) => {
      const isUsd = resolveAgingCurrency(r) === 'USD';
      if (isUsd) {
        totalDueUsd += Number(r.balance) || 0;
        overdue90Usd += Number(r.bucket90plus) || 0;
        current30Usd += Number(r.bucket30) || 0;
      } else {
        totalDue += Number(r.balance) || 0;
        overdue90 += Number(r.bucket90plus) || 0;
        current30 += Number(r.bucket30) || 0;
      }
    });

    const totalAdvances = paymentReceipts
      .filter((r: any) => String(r.currency || 'LKR').toUpperCase() !== 'USD')
      .reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const totalAdvancesUsd = paymentReceipts
      .filter((r: any) => String(r.currency || '').toUpperCase() === 'USD')
      .reduce((s, r) => s + (Number(r.amount) || 0), 0);

    return { totalDue, totalDueUsd, overdue90, overdue90Usd, current30, current30Usd, totalAdvances, totalAdvancesUsd };
  }, [agingData, paymentReceipts, resolveAgingCurrency]);

  // Aging Data Filtering
  const filteredAging = useMemo(() => {
    let list = agingData.filter(r => (r.partyName || '').toLowerCase().includes(search.toLowerCase()));
    if (filterType === 'overdue') list = list.filter(r => Number(r.bucket90plus) > 0);
    return list;
  }, [agingData, search, filterType]);

  // Commercial Invoices Filtering
  const filteredInvoices = useMemo(() => {
    const q = search.toLowerCase();
    return openInvoices.filter((inv: any) => {
      const invNo = (inv.invoiceNo || inv.id || '').toLowerCase();
      const party = (inv.customerCompany || inv.customerName || inv.customerId || '').toLowerCase();
      return !q || invNo.includes(q) || party.includes(q);
    });
  }, [openInvoices, search]);

  // Advance Proformas Filtering
  const filteredProformas = useMemo(() => {
    const q = search.toLowerCase();
    return proformaInvoices.filter((pi: any) => {
      const piNo = (pi.invoiceNo || pi.id || '').toLowerCase();
      const cust = (pi.customerName || pi.customerCompany || pi.customerId || '').toLowerCase();
      const ord = (pi.orderNo || '').toLowerCase();
      const quo = (pi.quotationNo || '').toLowerCase();
      return !q || piNo.includes(q) || cust.includes(q) || ord.includes(q) || quo.includes(q);
    });
  }, [proformaInvoices, search]);

  // Receipts Filtering
  const filteredReceipts = useMemo(() => {
    const q = search.toLowerCase();
    return paymentReceipts.filter((rec: any) => {
      const recNo = (rec.receiptNo || rec.id || '').toLowerCase();
      const cust = (rec.customerName || rec.customerCompany || '').toLowerCase();
      const ord = (rec.orderNo || '').toLowerCase();
      const quo = (rec.quotationNo || '').toLowerCase();
      const inv = (rec.invoiceNo || '').toLowerCase();
      return !q || recNo.includes(q) || cust.includes(q) || ord.includes(q) || quo.includes(q) || inv.includes(q);
    });
  }, [paymentReceipts, search]);

  
  // Sorted Invoices
  const sortedInvoices = useMemo(() => {
    return [...filteredInvoices].sort((a: any, b: any) => {
      let aVal = a[invSortField];
      let bVal = b[invSortField];
      if (invSortField === 'invoiceNo') {
        aVal = a.invoiceNo || a.id || '';
        bVal = b.invoiceNo || b.id || '';

        const monthMap: Record<string, number> = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
        const parseInvoiceRank = (s: string) => {
          const clean = String(s || '').trim().toUpperCase();
          const m = clean.match(/^(\d{2})([A-Z]{3})[_-](?:[A-Z]+[_-])?(\d+)$/);
          if (m) {
            const yr = 2000 + parseInt(m[1], 10);
            const mo = monthMap[m[2]] || 0;
            const num = parseInt(m[3], 10);
            return yr * 100000000 + mo * 1000000 + num;
          }
          const m2 = clean.match(/[_-](\d+)$/);
          if (m2) return parseInt(m2[1], 10);
          return null;
        };

        const rankA = parseInvoiceRank(aVal);
        const rankB = parseInvoiceRank(bVal);
        if (rankA !== null && rankB !== null && rankA !== rankB) {
          return invSortDir === 'asc' ? rankA - rankB : rankB - rankA;
        }
      } else if (invSortField === 'customer') {
        aVal = a.customerCompany || a.customerName || a.customerId || '';
        bVal = b.customerCompany || b.customerName || b.customerId || '';
      } else if (invSortField === 'total') {
        return invSortDir === 'asc' 
          ? (Number(a.total || a.amount || 0) - Number(b.total || b.amount || 0))
          : (Number(b.total || b.amount || 0) - Number(a.total || a.amount || 0));
      } else if (invSortField === 'paid') {
        return invSortDir === 'asc' 
          ? (Number(a.paidAmount || 0) - Number(b.paidAmount || 0))
          : (Number(b.paidAmount || 0) - Number(a.paidAmount || 0));
      } else if (invSortField === 'due') {
        const dueA = Math.max(0, Number(a.total || a.amount || 0) - Number(a.paidAmount || 0));
        const dueB = Math.max(0, Number(b.total || b.amount || 0) - Number(b.paidAmount || 0));
        return invSortDir === 'asc' ? dueA - dueB : dueB - dueA;
      } else if (invSortField === 'date' || invSortField === 'dueDate') {
        const at = new Date(a[invSortField] || 0).getTime();
        const bt = new Date(b[invSortField] || 0).getTime();
        return invSortDir === 'asc' ? at - bt : bt - at;
      }
      return invSortDir === 'asc'
        ? String(aVal || '').localeCompare(String(bVal || ''), undefined, { numeric: true })
        : String(bVal || '').localeCompare(String(aVal || ''), undefined, { numeric: true });
    });
  }, [filteredInvoices, invSortField, invSortDir]);

  // Sorted Proformas
  const sortedProformas = useMemo(() => {
    return [...filteredProformas].sort((a: any, b: any) => {
      let aVal = a[profSortField];
      let bVal = b[profSortField];
      if (profSortField === 'invoiceNo') {
        aVal = a.invoiceNo || a.id || '';
        bVal = b.invoiceNo || b.id || '';
      } else if (profSortField === 'customer') {
        aVal = a.customerName || a.customerCompany || a.customerId || '';
        bVal = b.customerName || b.customerCompany || b.customerId || '';
      } else if (profSortField === 'orderNo') {
        aVal = a.orderNo || '';
        bVal = b.orderNo || '';
      } else if (profSortField === 'total') {
        return profSortDir === 'asc' 
          ? (Number(a.total || a.amount || 0) - Number(b.total || b.amount || 0))
          : (Number(b.total || b.amount || 0) - Number(a.total || a.amount || 0));
      } else if (profSortField === 'paid') {
        return profSortDir === 'asc' 
          ? (Number(a.paidAmount || 0) - Number(b.paidAmount || 0))
          : (Number(b.paidAmount || 0) - Number(a.paidAmount || 0));
      } else if (profSortField === 'due') {
        const dueA = Math.max(0, Number(a.total || a.amount || 0) - Number(a.paidAmount || 0));
        const dueB = Math.max(0, Number(b.total || b.amount || 0) - Number(b.paidAmount || 0));
        return profSortDir === 'asc' ? dueA - dueB : dueB - dueA;
      } else if (profSortField === 'date' || profSortField === 'dueDate') {
        const at = new Date(a[profSortField] || 0).getTime();
        const bt = new Date(b[profSortField] || 0).getTime();
        return profSortDir === 'asc' ? at - bt : bt - at;
      }
      return profSortDir === 'asc'
        ? String(aVal || '').localeCompare(String(bVal || ''), undefined, { numeric: true })
        : String(bVal || '').localeCompare(String(aVal || ''), undefined, { numeric: true });
    });
  }, [filteredProformas, profSortField, profSortDir]);

  // Sorted Receipts
  const sortedReceipts = useMemo(() => {
    return [...filteredReceipts].sort((a: any, b: any) => {
      let aVal = a[recSortField];
      let bVal = b[recSortField];
      if (recSortField === 'receiptNo') {
        aVal = a.receiptNo || a.id || '';
        bVal = b.receiptNo || b.id || '';
      } else if (recSortField === 'customer') {
        aVal = a.customerName || a.customerCompany || '';
        bVal = b.customerName || b.customerCompany || '';
      } else if (recSortField === 'amount') {
        return recSortDir === 'asc' 
          ? (Number(a.amount || 0) - Number(b.amount || 0))
          : (Number(b.amount || 0) - Number(a.amount || 0));
      } else if (recSortField === 'date') {
        const at = new Date(a.date || 0).getTime();
        const bt = new Date(b.date || 0).getTime();
        return recSortDir === 'asc' ? at - bt : bt - at;
      }
      return recSortDir === 'asc'
        ? String(aVal || '').localeCompare(String(bVal || ''), undefined, { numeric: true })
        : String(bVal || '').localeCompare(String(aVal || ''), undefined, { numeric: true });
    });
  }, [filteredReceipts, recSortField, recSortDir]);

  // Enriched Proforma Preview Handler
  const handleOpenPrintProforma = (proforma: any) => {
    if (!proforma) return;
    const matchedCustomer = customers.find((c: any) => 
      c.id === proforma.customerId || 
      c.id === proforma.leadId || 
      (c.name && c.name.toLowerCase() === (proforma.customerName || '').toLowerCase())
    );
    const matchedSO = salesOrders.find((so: any) => 
      (proforma.orderNo && (so.orderNo === proforma.orderNo || String(so.id) === String(proforma.orderNo))) ||
      (proforma.orderId && (String(so.id) === String(proforma.orderId) || so.orderNo === proforma.orderId))
    );
    const isForeign = Boolean(
      proforma.currency === 'USD' ||
      proforma.taxProfileId === 'tp_export_zero_rated' ||
      matchedCustomer?.isForeign ||
      matchedCustomer?.currency === 'USD' ||
      matchedSO?.currency === 'USD' ||
      matchedSO?.isForeign
    );
    const resolvedCur = isForeign ? 'USD' : (proforma.currency || matchedSO?.currency || matchedCustomer?.currency || 'LKR');
    const resolvedRate = Number(proforma.exchangeRate || (resolvedCur === 'USD' ? 310 : 1));

    const enriched = {
      ...proforma,
      currency: resolvedCur,
      exchangeRate: resolvedRate,
      priceBasis: proforma.priceBasis || (proforma.additionalInfo?.includes('CIF') ? 'CIF' : 'FOB') || 'FOB',
      isProforma: 1,
      invoiceType: 'proforma',
      customerName: proforma.customerName || matchedCustomer?.name || 'Customer',
      customerCompany: proforma.customerCompany || matchedCustomer?.company || proforma.customerName || 'Customer',
      customerAddress: proforma.customerAddress || matchedCustomer?.address || '',
      customerPhone: proforma.customerPhone || matchedCustomer?.phone || '',
      customerEmail: proforma.customerEmail || matchedCustomer?.email || '',
      customerVat: proforma.customerVat || matchedCustomer?.vat || matchedCustomer?.taxNumber || matchedCustomer?.vatNumber || '',
      poNo: proforma.poNo || proforma.customerPoNo || '',
      customerPoNo: proforma.customerPoNo || proforma.poNo || '',
      deliveryDate: proforma.deliveryDate || matchedSO?.deliveryDate || matchedSO?.targetDeliveryDate || ''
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

  const handleDeleteInvoice = async (invoice: any) => {
    if (!invoice) return;
    const invNo = invoice.invoiceNo || invoice.id;
    const confirmed = await showConfirm(
      `Are you sure you want to delete Invoice "${invNo}"? Any GL journal postings will be reversed, and this invoice will be permanently removed.`,
      'Delete Invoice'
    );
    if (!confirmed) return;

    try {
      await deleteInvoice(invoice.id || invoice.invoiceNo);
      toast(`Invoice ${invNo} deleted successfully`, 'success');
      refetchInvoices();
      loadAging();
    } catch (err: any) {
      console.error('Failed to delete invoice:', err);
      toast(err.message || 'Failed to delete invoice', 'error');
    }
  };

  const handleDeleteReceipt = async (receipt: any) => {
    if (!receipt) return;
    const recNo = receipt.receiptNo || receipt.id;
    const confirmed = await showConfirm(
      `Are you sure you want to delete Payment Receipt "${recNo}" for ${formatCurrency(Number(receipt.amount || 0), false, receipt.currency || 'LKR')}? This action will reverse any deposit entries and cannot be undone.`,
      'Delete Payment Receipt'
    );
    if (!confirmed) return;

    try {
      const res = await deletePaymentReceipt(receipt.id);
      if (res && res.error) {
        throw new Error(res.error);
      }
      toast(`Payment receipt ${recNo} deleted successfully`, 'success');
      loadReceipts();
      refetchInvoices();
      loadAging();
    } catch (err: any) {
      console.error('Failed to delete payment receipt:', err);
      toast(err.message || 'Failed to delete payment receipt', 'error');
    }
  };

  // Open Direct Payment Modal for an Invoice / Proforma
  const handleOpenPaymentModal = (invoice: any) => {
    const invTotal = Number(invoice.total || invoice.amount || 0);
    const invPaid = Number(invoice.paidAmount || 0);
    const balanceDue = Math.max(0, invTotal - invPaid);
    const isUSD = Boolean(
      invoice.currency === 'USD' ||
      invoice.currency === '$' ||
      invoice.taxProfileId === 'tp_export_zero_rated' ||
      invoice.isForeign
    );
    const defaultAccId = isUSD ? (settings?.usd_master_account_id || 'acc_1010') : '';

    setPaymentModalInvoice(invoice);
    setPaymentForm({
      amount: balanceDue > 0 ? String(balanceDue) : '',
      method: isUSD ? 'Bank Wire / TT' : 'Bank Transfer',
      accountId: defaultAccId,
      reference: '',
      date: new Date().toISOString().slice(0, 10),
      notes: `Settlement for ${invoice.isProforma || invoice.invoiceType === 'proforma' ? 'Proforma' : 'Invoice'} ${invoice.invoiceNo || invoice.id}`
    });
  };

  // Submit Payment for Invoice
  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalInvoice) return;
    if (!canRecordPayment) {
      toast('Access Denied: Only the Finance Manager is authorized to record payments.', 'error');
      return;
    }

    const amt = parseFloat(paymentForm.amount);
    if (isNaN(amt) || amt <= 0) {
      toast('Please enter a valid payment amount greater than zero', 'error');
      return;
    }

    const isUSD = Boolean(
      paymentModalInvoice.currency === 'USD' ||
      paymentModalInvoice.currency === '$' ||
      paymentModalInvoice.taxProfileId === 'tp_export_zero_rated' ||
      paymentModalInvoice.isForeign
    );
    const modalCurrency = isUSD ? 'USD' : (paymentModalInvoice.currency || 'LKR');
    const modalExchangeRate = Number(paymentModalInvoice.exchangeRate || (isUSD ? 310 : 1));

    setSubmittingPayment(true);
    try {
      const res = await addInvoicePayment(paymentModalInvoice.id, {
        amount: amt,
        currency: modalCurrency,
        exchangeRate: modalExchangeRate,
        method: paymentForm.method,
        accountId: paymentForm.accountId || (isUSD ? (settings?.usd_master_account_id || 'acc_1010') : null),
        reference: paymentForm.reference || null,
        date: paymentForm.date
      });

      if (res && res.error) {
        throw new Error(res.error || 'Failed to record payment');
      }

      toast(`Payment of ${formatCurrency(amt, false, modalCurrency)} recorded successfully for ${paymentModalInvoice.isProforma || paymentModalInvoice.invoiceType === 'proforma' ? 'Proforma' : 'Invoice'} ${paymentModalInvoice.invoiceNo || paymentModalInvoice.id}!`, 'success');
      if (res && res.receipt) {
        setPrintReceipt({
          ...res.receipt,
          currency: modalCurrency,
          exchangeRate: modalExchangeRate
        });
      }
      setPaymentModalInvoice(null);
      refetchInvoices();
      loadAging();
      loadReceipts();
    } catch (err: any) {
      toast(err?.message || 'Failed to record payment', 'error');
    } finally {
      setSubmittingPayment(false);
    }
  };

  // Columns: Aging Table
  const agingColumns: Column<any>[] = [
    {
      key: 'customer', header: 'Customer Party', sortable: true,
      render: (_, row) => (
        <div 
          className="flex items-center gap-3 cursor-pointer group"
          onClick={() => row.partyId && row.partyId !== 'WALK-IN' && navigate(`/crm/customers/${row.partyId}`)}
          title="Click to view full Customer Profile & Ledger"
        >
          <div className="w-8 h-8 flex-shrink-0 bg-emerald-600 border border-emerald-500/40 flex items-center justify-center text-white font-bold text-xs rounded-none group-hover:scale-105 transition-transform">
            {row.partyName ? row.partyName.substring(0,2).toUpperCase() : 'CU'}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-semibold text-primary truncate leading-snug group-hover:text-emerald-600 transition-colors">
                {row.partyName}
              </p>
              {resolveAgingCurrency(row) === 'USD' && (
                <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 font-mono text-[9px] font-bold shrink-0">
                  USD
                </span>
              )}
            </div>
            <p className="text-[10px] text-muted truncate mt-0.5 font-mono">Party ID: {row.partyId}</p>
          </div>
        </div>
      )
    },
    { key: 'bucket30', header: '0-30 Days', align: 'right', sortable: true, render: (v, row) => { const cur = resolveAgingCurrency(row); return Number(v) > 0 ? <div><span className="text-xs text-muted font-mono">{formatCurrency(Number(v), false, cur)}</span><UsdLkrHint amount={Number(v)} currency={cur} /></div> : <span className="text-xs text-muted font-mono">-</span>; } },
    { key: 'bucket60', header: '31-60 Days', align: 'right', sortable: true, render: (v, row) => { const cur = resolveAgingCurrency(row); return Number(v) > 0 ? <div><span className="text-xs text-muted font-mono">{formatCurrency(Number(v), false, cur)}</span><UsdLkrHint amount={Number(v)} currency={cur} /></div> : <span className="text-xs text-muted font-mono">-</span>; } },
    { key: 'bucket90', header: '61-90 Days', align: 'right', sortable: true, render: (v, row) => { const cur = resolveAgingCurrency(row); return Number(v) > 0 ? <div><span className="text-xs text-amber-500 font-mono">{formatCurrency(Number(v), false, cur)}</span><UsdLkrHint amount={Number(v)} currency={cur} /></div> : <span className="text-xs text-amber-500 font-mono">-</span>; } },
    { key: 'bucket90plus', header: '90+ Days (Overdue)', align: 'right', sortable: true, render: (v, row) => { const cur = resolveAgingCurrency(row); return Number(v) > 0 ? <div><span className="text-xs text-red-500 font-bold font-mono">{formatCurrency(Number(v), false, cur)}</span><UsdLkrHint amount={Number(v)} currency={cur} /></div> : <span className="text-xs text-red-500 font-bold font-mono">-</span>; } },
    { key: 'balance', header: 'Total Outstanding', align: 'right', sortable: true, render: (v, row) => { const cur = resolveAgingCurrency(row); return <div><span className="text-sm font-black text-emerald-600 font-mono">{formatCurrency(Number(v), false, cur)}</span><UsdLkrHint amount={Number(v)} currency={cur} /></div>; } },
    {
      key: 'actions', header: '', align: 'right',
      render: (_, row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button 
            variant="ghost" 
            size="sm" 
            className="text-xs text-primary border-theme-subtle hover:bg-surface2"
            onClick={() => row.partyId && row.partyId !== 'WALK-IN' && navigate(`/crm/customers/${row.partyId}`)}
          >
            Ledger
          </Button>
          {canRecordPayment && (
            <Button 
              variant="primary" 
              size="sm" 
              className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              onClick={() => {
                const custObj = customers.find((c: any) => c.id === row.partyId) || { id: row.partyId, name: row.partyName, company: row.partyName };
                setSettlementCustomer(custObj);
                setIsMultiSettlementOpen(true);
              }}
            >
              Settle Invoices
            </Button>
          )}
        </div>
      )
    }
  ];

  return (
    <div className="space-y-5 animate-fade-in pb-16">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-theme-subtle">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-none bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <ArrowUpRight size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-primary tracking-tight">Accounts Receivable (AR)</h1>
              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-xs font-semibold rounded-none">
                Finance Revenue & Collections
              </Badge>
            </div>
            <p className="text-xs text-muted mt-0.5">
              Live collection tracker, customer aging analysis, invoice settlements, and official payment receipts.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="ghost"
            size="sm"
            icon={RefreshCw}
            onClick={() => { loadAging(); loadReceipts(); refetchInvoices(); }}
            className="text-xs border border-theme-subtle hover:bg-surface2"
          >
            Refresh
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={Download}
            onClick={() => window.print()}
            className="text-xs border border-theme-subtle hover:bg-surface2"
          >
            Export Report
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={Plus}
            onClick={() => setIsOpeningModalOpen(true)}
            className="text-xs border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-bold"
          >
            + Add Opening Outstanding
          </Button>
          {canRecordPayment && (
            <Button
              variant="outline"
              size="sm"
              icon={Receipt}
              onClick={() => {
                setSettlementCustomer(null);
                setIsMultiSettlementOpen(true);
              }}
              className="text-xs border-emerald-500/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-bold"
            >
              Settle Invoices (Multi/Partial)
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            icon={Receipt}
            onClick={() => setIsCreateReceiptOpen(true)}
            className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
          >
            Issue Advance Receipt
          </Button>
        </div>
      </div>

      {/* ── WORKFLOW PIPELINE BANNER ────────────────────────────────────────── */}
      <WorkflowPipelineBanner activeStage={activeTab === 'proformas' ? 3 : 6} />

      {/* KPI METRICS OVERVIEW */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <GlassCard className="p-3.5 border-l-4 border-l-emerald-500">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted uppercase tracking-wider">Total AR Outstanding</span>
            <DollarSign size={16} className="text-emerald-500" />
          </div>
          <p className="text-xl font-black text-emerald-600 font-mono mt-1">{formatCurrency(metrics.totalDue)}</p>
          {metrics.totalDueUsd > 0 && (
            <>
              <p className="text-xs font-bold text-blue-600 dark:text-blue-400 font-mono mt-0.5">+ {formatCurrency(metrics.totalDueUsd, false, 'USD')}</p>
              <UsdLkrHint amount={metrics.totalDueUsd} currency="USD" />
            </>
          )}
          <p className="text-[10px] text-muted mt-0.5">{openInvoices.length} outstanding invoices</p>
        </GlassCard>

        <GlassCard className="p-3.5 border-l-4 border-l-blue-500">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted uppercase tracking-wider">Current (0 - 30 Days)</span>
            <Clock size={16} className="text-blue-500" />
          </div>
          <p className="text-xl font-black text-blue-500 font-mono mt-1">{formatCurrency(metrics.current30)}</p>
          {metrics.current30Usd > 0 && (
            <>
              <p className="text-xs font-bold text-blue-600 dark:text-blue-400 font-mono mt-0.5">+ {formatCurrency(metrics.current30Usd, false, 'USD')}</p>
              <UsdLkrHint amount={metrics.current30Usd} currency="USD" />
            </>
          )}
          <p className="text-[10px] text-muted mt-0.5">Within standard trade terms</p>
        </GlassCard>

        <GlassCard className="p-3.5 border-l-4 border-l-red-500">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted uppercase tracking-wider">Overdue (90+ Days)</span>
            <AlertTriangle size={16} className="text-red-500" />
          </div>
          <p className="text-xl font-black text-red-500 font-mono mt-1">{formatCurrency(metrics.overdue90)}</p>
          {metrics.overdue90Usd > 0 && (
            <>
              <p className="text-xs font-bold text-blue-600 dark:text-blue-400 font-mono mt-0.5">+ {formatCurrency(metrics.overdue90Usd, false, 'USD')}</p>
              <UsdLkrHint amount={metrics.overdue90Usd} currency="USD" />
            </>
          )}
          <p className="text-[10px] text-muted mt-0.5">High priority follow-up</p>
        </GlassCard>

        <GlassCard className="p-3.5 border-l-4 border-l-indigo-500">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted uppercase tracking-wider">Advance Proformas</span>
            <FileText size={16} className="text-indigo-500" />
          </div>
          <div className="mt-1">
            {proformaMetrics.totalPendingUsd > 0 && (
              <div>
                <p className="text-xl font-black text-indigo-600 dark:text-indigo-400 font-mono">
                  $ {proformaMetrics.totalPendingUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <UsdLkrHint amount={proformaMetrics.totalPendingUsd} currency="USD" />
              </div>
            )}
            {proformaMetrics.totalPendingLkr > 0 && (
              <p className={`${proformaMetrics.totalPendingUsd > 0 ? 'text-xs text-secondary font-mono mt-0.5' : 'text-xl font-black text-indigo-600 dark:text-indigo-400 font-mono'}`}>
                Rs. {proformaMetrics.totalPendingLkr.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            )}
            {proformaMetrics.totalPendingUsd === 0 && proformaMetrics.totalPendingLkr === 0 && (
              <p className="text-xl font-black text-indigo-600 dark:text-indigo-400 font-mono">
                Rs. 0.00
              </p>
            )}
          </div>
          <p className="text-[10px] text-muted mt-0.5">{proformaMetrics.pendingCount} awaiting advance payment</p>
        </GlassCard>

        <GlassCard className="p-3.5 border-l-4 border-l-amber-500">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted uppercase tracking-wider">Total Advances Collected</span>
            <Receipt size={16} className="text-amber-500" />
          </div>
          <p className="text-xl font-black text-amber-500 font-mono mt-1">{formatCurrency(metrics.totalAdvances)}</p>
          <p className="text-[10px] text-muted mt-0.5">{paymentReceipts.length} official vouchers issued</p>
        </GlassCard>
      </div>

      {/* TABS NAVIGATION */}
      <div className="flex items-center justify-between border-b border-theme-subtle gap-4 flex-wrap">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setActiveTab('aging')}
            className={`px-4 py-2 text-xs font-bold transition-colors border-b-2 ${
              activeTab === 'aging'
                ? 'border-emerald-500 text-emerald-600 bg-emerald-500/5'
                : 'border-transparent text-secondary hover:text-primary hover:bg-surface2/50'
            }`}
          >
            Customer Aging Breakdown ({agingData.length})
          </button>
          <button
            onClick={() => setActiveTab('invoices')}
            className={`px-4 py-2 text-xs font-bold transition-colors border-b-2 flex items-center gap-1.5 ${
              activeTab === 'invoices'
                ? 'border-emerald-500 text-emerald-600 bg-emerald-500/5'
                : 'border-transparent text-secondary hover:text-primary hover:bg-surface2/50'
            }`}
          >
            <FileText size={13} />
            Outstanding Invoices ({openInvoices.length})
          </button>
          <button
            onClick={() => setActiveTab('proformas')}
            className={`px-4 py-2 text-xs font-bold transition-colors border-b-2 flex items-center gap-1.5 ${
              activeTab === 'proformas'
                ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-indigo-500/5'
                : 'border-transparent text-secondary hover:text-primary hover:bg-surface2/50'
            }`}
          >
            <FileText size={13} className="text-indigo-500" />
            Advance Proformas ({proformaInvoices.length})
          </button>
          <button
            onClick={() => setActiveTab('receipts')}
            className={`px-4 py-2 text-xs font-bold transition-colors border-b-2 flex items-center gap-1.5 ${
              activeTab === 'receipts'
                ? 'border-emerald-500 text-emerald-600 bg-emerald-500/5'
                : 'border-transparent text-secondary hover:text-primary hover:bg-surface2/50'
            }`}
          >
            <Receipt size={13} />
            Payment Receipts / Vouchers ({paymentReceipts.length})
          </button>
        </div>

        {/* Filter controls */}
        <div className="flex items-center gap-2 pb-2">
          <SearchBar placeholder="Search customer, invoice, receipt..." value={search} onChange={setSearch} className="w-64" />
          {activeTab === 'aging' && (
            <div className="flex items-center gap-1">
              <button 
                onClick={() => setFilterType('all')} 
                className={`px-2.5 py-1 text-xs border rounded-none transition-colors ${filterType === 'all' ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 font-bold' : 'bg-surface border-theme-subtle text-muted'}`}
              >
                All
              </button>
              <button 
                onClick={() => setFilterType('overdue')} 
                className={`px-2.5 py-1 text-xs border rounded-none transition-colors ${filterType === 'overdue' ? 'bg-red-500/15 border-red-500/40 text-red-500 font-bold' : 'bg-surface border-theme-subtle text-muted'}`}
              >
                Overdue (90+)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* TAB 1: CUSTOMER AGING BREAKDOWN */}
      {activeTab === 'aging' && (
        <GlassCard className="overflow-hidden p-0 border border-theme-subtle">
          {loadingAging ? (
            <div className="p-12 text-center text-muted animate-pulse">Calculating Accounts Receivable aging breakdown...</div>
          ) : filteredAging.length === 0 ? (
            <div className="p-12 text-center">
              <CheckCircle2 size={36} className="text-emerald-500 mx-auto mb-2 opacity-60" />
              <p className="text-sm font-semibold text-primary">No Outstanding Receivables Found</p>
              <p className="text-xs text-muted mt-1">All customer accounts are currently fully settled.</p>
            </div>
          ) : (
            <DataTable columns={agingColumns} data={filteredAging} keyExtractor={row => row.partyId || row.partyName} pagination itemsPerPage={25} />
          )}
        </GlassCard>
      )}

      {/* TAB 2: OUTSTANDING INVOICES WITH 1-CLICK SETTLEMENT */}
      {activeTab === 'invoices' && (
        <GlassCard className="overflow-hidden p-0 border border-theme-subtle">
          {loadingInvoices ? (
            <div className="p-12 text-center text-muted animate-pulse">Loading open invoices...</div>
          ) : filteredInvoices.length === 0 ? (
            <div className="p-12 text-center">
              <CheckCircle2 size={36} className="text-emerald-500 mx-auto mb-2 opacity-60" />
              <p className="text-sm font-semibold text-primary">No Unpaid Invoices</p>
              <p className="text-xs text-muted mt-1">All posted sales invoices have been completely collected.</p>
            </div>
          ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-theme-subtle bg-surface2/50 text-[10.5px] uppercase tracking-wider text-muted font-bold">
                    <th 
                      onClick={() => handleToggleSort('invoiceNo', invSortField, setInvSortField, invSortDir, setInvSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Invoice No</span>
                        {renderSortIndicator('invoiceNo', invSortField, invSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('customer', invSortField, setInvSortField, invSortDir, setInvSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Customer</span>
                        {renderSortIndicator('customer', invSortField, invSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('date', invSortField, setInvSortField, invSortDir, setInvSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Date</span>
                        {renderSortIndicator('date', invSortField, invSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('dueDate', invSortField, setInvSortField, invSortDir, setInvSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Due Date</span>
                        {renderSortIndicator('dueDate', invSortField, invSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('total', invSortField, setInvSortField, invSortDir, setInvSortDir)}
                      className="px-4 py-3 text-right cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center justify-end">
                        <span>Total Amount</span>
                        {renderSortIndicator('total', invSortField, invSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('paid', invSortField, setInvSortField, invSortDir, setInvSortDir)}
                      className="px-4 py-3 text-right cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center justify-end">
                        <span>Paid to Date</span>
                        {renderSortIndicator('paid', invSortField, invSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('due', invSortField, setInvSortField, invSortDir, setInvSortDir)}
                      className="px-4 py-3 text-right cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center justify-end">
                        <span>Balance Due</span>
                        {renderSortIndicator('due', invSortField, invSortDir)}
                      </div>
                    </th>
                    <th className="px-3 py-3 text-center">Traceability</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-theme-subtle text-xs">
                  {sortedInvoices.slice((invPage - 1) * pageSize, invPage * pageSize).map((inv: any) => {
                    const tot = Number(inv.total || inv.amount || 0);
                    const paid = Number(inv.paidAmount || 0);
                    const due = Math.max(0, tot - paid);
                    const isInvUSD = inv.currency === 'USD' || inv.currency === '$' || inv.taxProfileId === 'tp_export_zero_rated' || inv.isForeign;
                    const invCurr = isInvUSD ? 'USD' : (inv.currency || 'LKR');

                    return (
                      <tr key={inv.id} className="hover:bg-surface2/30 transition-colors">
                        <td className="px-4 py-3 font-mono font-bold text-blue-600 dark:text-blue-400">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isInvUSD && (
                              <span className="w-2 h-2 rounded-full bg-blue-500 inline-block shrink-0 shadow-sm shadow-blue-500/50" title="USD Foreign Export Invoice" />
                            )}
                            <span>{inv.invoiceNo || inv.id}</span>
                            {inv.invoiceType === 'opening' && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30 uppercase tracking-tight">
                                Opening
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-primary">
                          {inv.customerCompany || inv.customerName || inv.customerId || 'Customer'}
                        </td>
                        <td className="px-4 py-3 text-muted font-mono">
                          {formatDate(inv.date)}
                        </td>
                        <td className="px-4 py-3 text-muted font-mono">
                          {inv.dueDate ? formatDate(inv.dueDate) : '-'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-primary">
                          <div>{formatCurrency(tot, false, invCurr)}</div>
                          <UsdLkrHint amount={tot} currency={invCurr} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-emerald-600">
                          <div>{paid > 0 ? formatCurrency(paid, false, invCurr) : '-'}</div>
                          {paid > 0 && <UsdLkrHint amount={paid} currency={invCurr} />}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-black text-rose-600 dark:text-rose-400">
                          <div>{formatCurrency(due, false, invCurr)}</div>
                          <UsdLkrHint amount={due} currency={invCurr} />
                        </td>
                        <td className="px-3 py-3 text-center">
                          <TraceabilityDropdown
                            title={`Traceability for ${inv.invoiceNo || inv.id}`}
                            traces={buildInvoiceTraceNodes(inv)}
                          />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <Badge variant={paid > 0 ? 'warning' : 'default'} size="sm">
                            {paid > 0 ? 'Partially Paid' : 'Unpaid'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-xs border border-theme-subtle hover:bg-surface2"
                              onClick={() => navigate(`/finance/invoices?search=${encodeURIComponent(inv.invoiceNo || inv.id)}`)}
                            >
                              View
                            </Button>
                            {canRecordPayment && (
                              <Button
                                variant="primary"
                                size="sm"
                                className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                                onClick={() => handleOpenPaymentModal(inv)}
                              >
                                Record Payment
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={Trash2}
                              onClick={() => handleDeleteInvoice(inv)}
                              className="text-red-500 hover:text-red-600 hover:bg-red-500/10 border border-transparent hover:border-red-500/30 text-xs px-2"
                              title="Delete Invoice"
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination currentPage={invPage} totalItems={sortedInvoices.length} pageSize={pageSize} onPageChange={setInvPage} onPageSizeChange={setPageSize} itemLabel="invoices" />
            </>
          )}
        </GlassCard>
      )}

      {/* TAB 3: ADVANCE PROFORMA INVOICES */}
      {activeTab === 'proformas' && (
        <GlassCard className="overflow-hidden p-0 border border-theme-subtle">
          {loadingInvoices ? (
            <div className="p-12 text-center text-muted animate-pulse">Loading advance proformas...</div>
          ) : filteredProformas.length === 0 ? (
            <div className="p-12 text-center">
              <FileText size={36} className="text-indigo-500 mx-auto mb-2 opacity-60" />
              <p className="text-sm font-semibold text-primary">No Advance Proformas Found</p>
              <p className="text-xs text-muted mt-1">Advance proforma invoices created against Sales Orders will appear here for collection tracking.</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3 text-xs"
                onClick={() => navigate('/inventory/finished-goods')}
              >
                Go to Sales Orders Hub
              </Button>
            </div>
          ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-theme-subtle bg-surface2/50 text-[10.5px] uppercase tracking-wider text-muted font-bold">
                    <th 
                      onClick={() => handleToggleSort('invoiceNo', profSortField, setProfSortField, profSortDir, setProfSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Proforma No</span>
                        {renderSortIndicator('invoiceNo', profSortField, profSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('customer', profSortField, setProfSortField, profSortDir, setProfSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Customer</span>
                        {renderSortIndicator('customer', profSortField, profSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('orderNo', profSortField, setProfSortField, profSortDir, setProfSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Linked Sales Order</span>
                        {renderSortIndicator('orderNo', profSortField, profSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('date', profSortField, setProfSortField, profSortDir, setProfSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Date</span>
                        {renderSortIndicator('date', profSortField, profSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('dueDate', profSortField, setProfSortField, profSortDir, setProfSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Due Date</span>
                        {renderSortIndicator('dueDate', profSortField, profSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('total', profSortField, setProfSortField, profSortDir, setProfSortDir)}
                      className="px-4 py-3 text-right cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center justify-end">
                        <span>Advance Amount</span>
                        {renderSortIndicator('total', profSortField, profSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('paid', profSortField, setProfSortField, profSortDir, setProfSortDir)}
                      className="px-4 py-3 text-right cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center justify-end">
                        <span>Received</span>
                        {renderSortIndicator('paid', profSortField, profSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('due', profSortField, setProfSortField, profSortDir, setProfSortDir)}
                      className="px-4 py-3 text-right cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center justify-end">
                        <span>Balance Due</span>
                        {renderSortIndicator('due', profSortField, profSortDir)}
                      </div>
                    </th>
                    <th className="px-3 py-3 text-center">Traceability</th>
                    <th className="px-4 py-3 text-center">Advance Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-theme-subtle text-xs">
                  {sortedProformas.slice((piPage - 1) * pageSize, piPage * pageSize).map((pi: any) => {
                    const tot = Number(pi.total || pi.amount || 0);
                    const paid = Number(pi.paidAmount || 0);
                    const due = Math.max(0, tot - paid);
                    const isFullyPaid = pi.status === 'paid' || (tot > 0 && paid >= tot);
                    const isPartiallyPaid = !isFullyPaid && paid > 0;
                    const matchedSO = salesOrders.find((so: any) => 
                      (pi.orderNo && (so.orderNo === pi.orderNo || String(so.id) === String(pi.orderNo))) ||
                      (pi.orderId && (String(so.id) === String(pi.orderId) || so.orderNo === pi.orderId))
                    );
                    const matchedCust = customers.find((c: any) => 
                      c.id === pi.customerId || 
                      c.id === pi.leadId ||
                      (c.name && c.name.toLowerCase() === (pi.customerName || '').toLowerCase()) ||
                      (c.company && c.company.toLowerCase() === (pi.customerCompany || pi.customerName || '').toLowerCase())
                    );
                    const matchedQuote = quotations.find((q: any) => 
                      (pi.quotationNo && (q.quotationNo === pi.quotationNo || q.docNo === pi.quotationNo || String(q.id) === String(pi.quotationNo))) ||
                      (matchedSO?.quotationNo && (q.quotationNo === matchedSO.quotationNo || q.docNo === matchedSO.quotationNo))
                    );

                    const isPiUSD = Boolean(
                      pi.currency === 'USD' ||
                      pi.currency === '$' ||
                      pi.taxProfileId === 'tp_export_zero_rated' ||
                      pi.isForeign ||
                      matchedSO?.currency === 'USD' ||
                      matchedSO?.currency === '$' ||
                      matchedSO?.isForeign ||
                      matchedSO?.taxProfileId === 'tp_export_zero_rated' ||
                      matchedCust?.isForeign ||
                      matchedCust?.currency === 'USD' ||
                      matchedQuote?.currency === 'USD'
                    );
                    const piCurrency = isPiUSD ? 'USD' : (pi.currency || matchedSO?.currency || matchedCust?.currency || 'LKR');

                    return (
                      <tr key={pi.id} className="hover:bg-surface2/30 transition-colors">
                        <td className="px-4 py-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          <div className="flex items-center gap-1.5">
                            {isPiUSD && (
                              <span className="w-2 h-2 rounded-full bg-blue-500 inline-block shrink-0 shadow-sm shadow-blue-500/50" title="USD Advance Proforma" />
                            )}
                            <span>{pi.invoiceNo || pi.id}</span>
                            <span className="px-1 py-0.2 text-[9px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 uppercase">
                              Proforma
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-primary">
                          <div>
                            {pi.customerCompany || pi.customerName || pi.customerId || 'Customer'}
                            {pi.customerCompany && pi.customerCompany !== pi.customerName && (
                              <p className="text-[10px] text-muted font-normal">{pi.customerCompany}</p>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {pi.orderNo ? (
                            <button
                              onClick={() => navigate(`/inventory/finished-goods?search=${encodeURIComponent(pi.orderNo)}`)}
                              className="inline-flex items-center gap-1 font-mono text-xs text-secondary hover:text-primary hover:underline"
                              title="Click to view Sales Order in Orders Hub"
                            >
                              <span className="px-1.5 py-0.5 bg-surface2 border border-theme-subtle">
                                {pi.orderNo}
                              </span>
                              <ExternalLink size={10} className="opacity-50" />
                            </button>
                          ) : (
                            <span className="text-muted font-mono text-[11px]">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-muted font-mono">
                          {formatDate(pi.date)}
                        </td>
                        <td className="px-4 py-3 text-muted font-mono">
                          {pi.dueDate ? formatDate(pi.dueDate) : '-'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-primary">
                          <div>{formatCurrency(tot, false, piCurrency)}</div>
                          <UsdLkrHint amount={tot} currency={piCurrency} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-emerald-600">
                          <div>{paid > 0 ? formatCurrency(paid, false, piCurrency) : '-'}</div>
                          {paid > 0 && <UsdLkrHint amount={paid} currency={piCurrency} />}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-black text-rose-600 dark:text-rose-400">
                          <div>{formatCurrency(due, false, piCurrency)}</div>
                          <UsdLkrHint amount={due} currency={piCurrency} />
                        </td>
                        <td className="px-3 py-3 text-center">
                          <div className="flex justify-center" onClick={(e) => e.stopPropagation()}>
                            <TraceabilityDropdown
                              title={`Traceability for ${pi.invoiceNo || pi.id}`}
                              traces={buildProformaTraceNodes(pi)}
                              compact
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <Badge
                            variant={isFullyPaid ? 'success' : isPartiallyPaid ? 'warning' : 'default'}
                            size="sm"
                          >
                            {isFullyPaid ? 'Advance Paid' : isPartiallyPaid ? 'Partially Paid' : 'Awaiting Advance'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={FileText}
                              className="text-xs border border-theme-subtle hover:bg-surface2 text-indigo-600 dark:text-indigo-400"
                              onClick={() => handleOpenPrintProforma(pi)}
                            >
                              View / PDF
                            </Button>
                            {!isFullyPaid && (
                              <Button
                                variant="primary"
                                size="sm"
                                className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                                onClick={() => handleOpenPaymentModal(pi)}
                              >
                                Record Advance
                              </Button>
                            )}
                            {isAdmin && (
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={Trash2}
                                className="text-xs text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20"
                                onClick={() => handleDeleteProforma(pi)}
                                title="Delete Proforma Invoice"
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination currentPage={piPage} totalItems={sortedProformas.length} pageSize={pageSize} onPageChange={setPiPage} onPageSizeChange={setPageSize} itemLabel="proformas" />
            </>
          )}
        </GlassCard>
      )}

      {/* TAB 4: CUSTOMER PAYMENT RECEIPTS */}
      {activeTab === 'receipts' && (
        <GlassCard className="overflow-hidden p-0 border border-theme-subtle">
          {loadingReceipts ? (
            <div className="p-12 text-center text-muted animate-pulse">Loading payment receipts...</div>
          ) : filteredReceipts.length === 0 ? (
            <div className="p-12 text-center">
              <Receipt size={36} className="text-muted mx-auto mb-2 opacity-60" />
              <p className="text-sm font-semibold text-primary">No Payment Receipts Found</p>
              <p className="text-xs text-muted mt-1">Issue official advance payment vouchers against quotations or sales orders.</p>
              <Button
                variant="primary"
                size="sm"
                icon={Plus}
                onClick={() => setIsCreateReceiptOpen(true)}
                className="mt-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
              >
                Issue First Payment Receipt
              </Button>
            </div>
          ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-theme-subtle bg-surface2/50 text-[10.5px] uppercase tracking-wider text-muted font-bold">
                    <th 
                      onClick={() => handleToggleSort('receiptNo', recSortField, setRecSortField, recSortDir, setRecSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Receipt No</span>
                        {renderSortIndicator('receiptNo', recSortField, recSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('date', recSortField, setRecSortField, recSortDir, setRecSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Date</span>
                        {renderSortIndicator('date', recSortField, recSortDir)}
                      </div>
                    </th>
                    <th 
                      onClick={() => handleToggleSort('customer', recSortField, setRecSortField, recSortDir, setRecSortDir)}
                      className="px-4 py-3 cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center">
                        <span>Customer</span>
                        {renderSortIndicator('customer', recSortField, recSortDir)}
                      </div>
                    </th>
                    <th className="px-4 py-3">Reference (Quote / Order)</th>
                    <th 
                      onClick={() => handleToggleSort('amount', recSortField, setRecSortField, recSortDir, setRecSortDir)}
                      className="px-4 py-3 text-right cursor-pointer hover:bg-surface2 hover:text-primary transition-colors"
                    >
                      <div className="flex items-center justify-end">
                        <span>Amount Received</span>
                        {renderSortIndicator('amount', recSortField, recSortDir)}
                      </div>
                    </th>
                    <th className="px-4 py-3">Payment Method</th>
                    <th className="px-4 py-3">Deposit Account</th>
                    <th className="px-4 py-3">Received By</th>
                    <th className="px-3 py-3 text-center">Traceability</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-theme-subtle text-xs">
                  {sortedReceipts.slice((recPage - 1) * pageSize, recPage * pageSize).map((rec: any) => {
                    const isRecUSD = Boolean(
                      rec.currency === 'USD' ||
                      rec.currency === '$' ||
                      rec.accountId === 'acc_1010' ||
                      String(rec.reference || '').toUpperCase().includes('USD') ||
                      String(rec.notes || '').toUpperCase().includes('USD') ||
                      String(rec.accountName || '').toUpperCase().includes('USD')
                    );
                    const recCurrency = isRecUSD ? 'USD' : (rec.currency || 'LKR');

                    return (
                    <tr key={rec.id} className="hover:bg-surface2/30 transition-colors">
                      <td className="px-4 py-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        <div className="flex items-center gap-1.5 flex-nowrap">
                          {isRecUSD && (
                            <span className="w-2 h-2 rounded-full bg-blue-500 inline-block shrink-0 shadow-sm shadow-blue-500/50" title="USD Payment Receipt" />
                          )}
                          <span>{rec.receiptNo || rec.id}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted font-mono">
                        {formatDate(rec.date)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-primary">
                        {rec.customerName || rec.customerCompany || 'Customer'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1 flex-wrap">
                          {rec.invoiceNo && (
                            <span className="font-mono text-[10.5px] px-1.5 py-0.2 bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 font-bold">
                              Inv: {rec.invoiceNo}
                            </span>
                          )}
                          {rec.orderNo && (
                            <span className="font-mono text-[10.5px] px-1.5 py-0.2 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                              Order: {rec.orderNo}
                            </span>
                          )}
                          {rec.quotationNo && (
                            <span className="font-mono text-[10.5px] px-1.5 py-0.2 bg-surface2 text-secondary border border-theme-subtle">
                              Quote: {rec.quotationNo}
                            </span>
                          )}
                          {!rec.invoiceNo && !rec.orderNo && !rec.quotationNo && <span className="text-muted">-</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-emerald-600 dark:text-emerald-400">
                        <div>{formatCurrency(Number(rec.amount || 0), false, recCurrency)}</div>
                        <UsdLkrHint amount={Number(rec.amount || 0)} currency={recCurrency} />
                      </td>
                      <td className="px-4 py-3 text-secondary">
                        <span className="px-2 py-0.5 rounded-none bg-surface2 border border-theme-subtle text-[11px] font-medium">
                          {rec.paymentMethod || 'Cash'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-muted font-mono text-[11px]">
                        {rec.accountName || rec.accountId || 'Cash/Bank Account'}
                      </td>
                      <td className="px-4 py-3 text-secondary">
                        {rec.receivedBy || 'Accounts Officer'}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <div className="flex justify-center" onClick={(e) => e.stopPropagation()}>
                          <TraceabilityDropdown
                            title={`Traceability for ${rec.receiptNo || rec.id}`}
                            traces={buildReceiptTraceNodes(rec)}
                            compact
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={Receipt}
                            onClick={() => setPrintReceipt(rec)}
                            className="text-xs text-emerald-600 border border-emerald-500/30 hover:bg-emerald-500/10"
                          >
                            View Voucher
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={Trash2}
                            onClick={() => handleDeleteReceipt(rec)}
                            className="text-red-500 hover:text-red-600 hover:bg-red-500/10 border border-transparent hover:border-red-500/30 text-xs px-2"
                            title="Delete Payment Receipt"
                          />
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination currentPage={recPage} totalItems={sortedReceipts.length} pageSize={pageSize} onPageChange={setRecPage} onPageSizeChange={setPageSize} itemLabel="receipts" />
            </>
          )}
        </GlassCard>
      )}

      {/* RECORD INVOICE / PROFORMA PAYMENT MODAL */}
      {paymentModalInvoice && (() => {
        const matchedSO = salesOrders.find((so: any) => 
          (paymentModalInvoice.orderNo && (so.orderNo === paymentModalInvoice.orderNo || String(so.id) === String(paymentModalInvoice.orderNo))) ||
          (paymentModalInvoice.orderId && (String(so.id) === String(paymentModalInvoice.orderId) || so.orderNo === paymentModalInvoice.orderId))
        );
        const matchedCust = customers.find((c: any) => 
          c.id === paymentModalInvoice.customerId || 
          c.id === paymentModalInvoice.leadId ||
          (c.name && c.name.toLowerCase() === (paymentModalInvoice.customerName || '').toLowerCase())
        );
        const isUSD = Boolean(
          paymentModalInvoice.currency === 'USD' ||
          paymentModalInvoice.currency === '$' ||
          paymentModalInvoice.taxProfileId === 'tp_export_zero_rated' ||
          paymentModalInvoice.isForeign ||
          matchedSO?.currency === 'USD' ||
          matchedSO?.currency === '$' ||
          matchedSO?.isForeign ||
          matchedCust?.isForeign ||
          matchedCust?.currency === 'USD'
        );
        const modalCurrency = isUSD ? 'USD' : (paymentModalInvoice.currency || matchedSO?.currency || 'LKR');
        const isProformaDoc = Boolean(
          paymentModalInvoice.isProforma ||
          paymentModalInvoice.invoiceType === 'proforma' ||
          String(paymentModalInvoice.id || paymentModalInvoice.invoiceNo || '').startsWith('PI-')
        );
        const invTotal = Number(paymentModalInvoice.total || paymentModalInvoice.amount || 0);
        const invPaid = Number(paymentModalInvoice.paidAmount || 0);
        const balanceDue = Math.max(0, invTotal - invPaid);

        // Filter and sort deposit accounts: put USD accounts on top if USD
        const eligibleAccounts = accounts
          .filter((a: any) => a.type === 'Asset' && (a.subtype === 'Bank' || a.subtype === 'Cash' || /bank|cash/i.test(a.name)))
          .sort((a: any, b: any) => {
            if (isUSD) {
              const aIsUsd = a.id === (settings?.usd_master_account_id || 'acc_1010') || /usd|foreign/i.test(a.name);
              const bIsUsd = b.id === (settings?.usd_master_account_id || 'acc_1010') || /usd|foreign/i.test(b.name);
              if (aIsUsd && !bIsUsd) return -1;
              if (!aIsUsd && bIsUsd) return 1;
            }
            return (a.code || '').localeCompare(b.code || '');
          });

        return (
          <Modal
            isOpen={true}
            onClose={() => setPaymentModalInvoice(null)}
            title={`Record Payment — ${isProformaDoc ? 'Advance Proforma' : 'Commercial Invoice'} #${paymentModalInvoice.invoiceNo || paymentModalInvoice.id}`}
            size="xl"
          >
            <form onSubmit={handleSubmitPayment} className="space-y-5 p-1">
              {/* Header Card */}
              <div className="p-4 bg-surface2/60 border border-theme-subtle rounded-xl flex items-center justify-between text-xs flex-wrap gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted block text-[10px] font-bold uppercase tracking-wider">Customer</span>
                    {isUSD && (
                      <span className="px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-600 dark:text-blue-400 font-bold text-[10px]">
                        ★ USD Export Zero-Rated ($)
                      </span>
                    )}
                    {isProformaDoc && (
                      <span className="px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 font-bold text-[10px]">
                        Advance Proforma
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-primary text-sm mt-0.5 block">
                    {paymentModalInvoice.customerName || paymentModalInvoice.customerCompany || paymentModalInvoice.customerId}
                  </span>
                </div>
                
                <div className="flex items-center gap-6">
                  <div>
                    <span className="text-muted block text-[10px] font-bold uppercase tracking-wider">Total Quoted</span>
                    <span className="font-mono font-bold text-primary text-sm">
                      {formatCurrency(invTotal, false, modalCurrency)}
                    </span>
                    <UsdLkrHint amount={invTotal} currency={modalCurrency} />
                  </div>
                  {invPaid > 0 && (
                    <div>
                      <span className="text-muted block text-[10px] font-bold uppercase tracking-wider">Paid So Far</span>
                      <span className="font-mono font-bold text-emerald-600 text-sm">
                        {formatCurrency(invPaid, false, modalCurrency)}
                      </span>
                      <UsdLkrHint amount={invPaid} currency={modalCurrency} />
                    </div>
                  )}
                  <div className="text-right">
                    <span className="text-muted block text-[10px] font-bold uppercase tracking-wider">Balance Due</span>
                    <span className="font-mono font-black text-rose-600 text-base">
                      {formatCurrency(balanceDue, false, modalCurrency)}
                    </span>
                    <UsdLkrHint amount={balanceDue} currency={modalCurrency} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-secondary mb-1 uppercase tracking-wider">
                    Payment Amount ({isUSD ? '$ USD' : 'Rs. LKR'}) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-muted text-xs">
                      {isUSD ? '$' : 'Rs.'}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={paymentForm.amount}
                      onChange={e => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                      className="w-full bg-surface border border-theme-subtle rounded-lg pl-10 pr-3 py-2.5 text-sm font-mono font-bold text-primary focus:border-rex-500 focus:ring-1 focus:ring-rex-500 outline-none transition-all"
                      placeholder={`0.00 (Due: ${balanceDue.toFixed(2)})`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-secondary mb-1 uppercase tracking-wider">
                    Payment Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={paymentForm.date}
                    onChange={e => setPaymentForm({ ...paymentForm, date: e.target.value })}
                    className="w-full bg-surface border border-theme-subtle rounded-lg px-3 py-2.5 text-sm font-mono text-primary focus:border-rex-500 focus:ring-1 focus:ring-rex-500 outline-none transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-secondary mb-1 uppercase tracking-wider">
                    Payment Method / Settlement Mode
                  </label>
                  <select
                    value={paymentForm.method}
                    onChange={e => {
                      const method = e.target.value;
                      const isOffset = method === 'Set-off (Prior Advance / Opening)';
                      let targetAccId = paymentForm.accountId;
                      if (isOffset && settings?.default_customer_advance_account_id) {
                        targetAccId = settings.default_customer_advance_account_id;
                      }
                      setPaymentForm({ 
                        ...paymentForm, 
                        method, 
                        accountId: isOffset ? targetAccId : paymentForm.accountId 
                      });
                    }}
                    className="w-full bg-surface border border-theme-subtle rounded-lg px-3 py-2.5 text-sm text-primary focus:border-rex-500 focus:ring-1 focus:ring-rex-500 outline-none transition-all cursor-pointer font-medium"
                  >
                    {isUSD ? (
                      <>
                        <option value="Bank Wire / TT">Bank Wire / TT (Foreign Inward Remittance)</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Credit Card">Credit Card</option>
                        <option value="Cash">Cash (Foreign Currency)</option>
                        <option value="Set-off (Prior Advance / Opening)">Set-off (Prior Advance / Pre-system Payment)</option>
                      </>
                    ) : (
                      <>
                        <option value="Bank Transfer">Bank Transfer (HNB / Commercial / Sampath)</option>
                        <option value="Cash">Cash in Hand</option>
                        <option value="Cheque">Cheque</option>
                        <option value="Credit Card">Credit / Debit Card</option>
                        <option value="Set-off (Prior Advance / Opening)">Set-off (Prior Advance / Pre-system Payment)</option>
                        <option value="Advance">Advance Settlement</option>
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-secondary mb-1 uppercase tracking-wider">
                    {paymentForm.method === 'Set-off (Prior Advance / Opening)'
                      ? 'Offset GL Account (Customer Advance / Clearing Account) *'
                      : `Deposit Account (${isUSD ? 'Foreign USD Bank' : 'Bank / Cash'})`}
                  </label>
                  <AccountAutocomplete
                    value={paymentForm.accountId}
                    onChange={(accId) => setPaymentForm({ ...paymentForm, accountId: accId })}
                    placeholder={
                      paymentForm.method === 'Set-off (Prior Advance / Opening)'
                        ? 'Search & Select Offset GL Account (e.g. 2150 Customer Advances)...'
                        : 'Search deposit account (Bank / Cash)...'
                    }
                    typeFilter={paymentForm.method === 'Set-off (Prior Advance / Opening)' ? undefined : 'Asset'}
                    className="text-xs"
                  />
                  {paymentForm.method === 'Set-off (Prior Advance / Opening)' && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                      ★ Set-off Mode: Clears the invoice balance and links the offset directly to the selected GL Account.
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-secondary mb-1 uppercase tracking-wider">
                  Reference / Wire TT / Cheque / Bank Slips No
                </label>
                <input
                  type="text"
                  placeholder={isUSD ? "e.g. TT-WIRE-902144 or USD-SWIFT-REF" : "e.g. HNB-TXN-902144 or CHQ-001289"}
                  value={paymentForm.reference}
                  onChange={e => setPaymentForm({ ...paymentForm, reference: e.target.value })}
                  className="w-full bg-surface border border-theme-subtle rounded-lg px-3 py-2 text-sm text-primary focus:border-rex-500 focus:ring-1 focus:ring-rex-500 outline-none transition-all"
                />
              </div>

              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-xs text-emerald-800 dark:text-emerald-300">
                💡 Submitting will immediately credit Accounts Receivable, debit Bank/Cash in the General Ledger, mark the {isProformaDoc ? 'Advance Proforma' : 'Invoice'} as <strong>Paid</strong>, and update the Sales Order status.
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-theme-subtle flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const custObj = customers.find((c: any) => c.id === paymentModalInvoice?.customerId || c.id === paymentModalInvoice?.leadId) || { id: paymentModalInvoice?.customerId, name: paymentModalInvoice?.customerName };
                    setSettlementCustomer(custObj);
                    setPaymentModalInvoice(null);
                    setIsMultiSettlementOpen(true);
                  }}
                  className="text-xs text-rex-600 dark:text-rex-400 font-semibold hover:underline"
                >
                  Need to settle across multiple invoices? Open Multi-Invoice Settlement &rarr;
                </button>

                <div className="flex gap-2">
                  <Button variant="ghost" type="button" onClick={() => setPaymentModalInvoice(null)} className="text-xs px-4">
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    type="submit"
                    disabled={submittingPayment}
                    className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4"
                  >
                    {submittingPayment ? 'Recording...' : 'Confirm Payment & Update GL'}
                  </Button>
                </div>
              </div>
            </form>
          </Modal>
        );
      })()}

      {/* CREATE ADVANCE RECEIPT MODAL */}
      <CreatePaymentReceiptModal
        isOpen={isCreateReceiptOpen}
        onClose={() => setIsCreateReceiptOpen(false)}
        settings={settings}
        onSuccess={(receipt) => {
          loadReceipts();
          loadAging();
          const unboxed = receipt?.receipt || receipt;
          setPrintReceipt(unboxed);
        }}
      />

      {/* PRINT ADVANCE RECEIPT MODAL */}
      <PaymentReceiptPrintModal
        isOpen={Boolean(printReceipt)}
        onClose={() => setPrintReceipt(null)}
        receipt={printReceipt}
        settings={settings}
      />

      {/* PRINT / VIEW PROFORMA INVOICE MODAL */}
      {activePrintProforma && (
        <ProformaInvoicePrintModal
          isOpen={true}
          onClose={() => setActivePrintProforma(null)}
          invoice={activePrintProforma}
          settings={settings}
          onDelete={handleDeleteProforma}
        />
      )}

      {/* ADD OPENING OUTSTANDING INVOICE MODAL */}
      <CreateOpeningOutstandingModal
        isOpen={isOpeningModalOpen}
        onClose={() => setIsOpeningModalOpen(false)}
        onSuccess={() => {
          loadAging();
          refetchInvoices();
        }}
      />

      {/* MULTI-INVOICE CUSTOMER SETTLEMENT MODAL */}
      <MultiInvoiceSettlementModal
        isOpen={isMultiSettlementOpen}
        onClose={() => setIsMultiSettlementOpen(false)}
        customer={settlementCustomer}
        allCustomers={customers}
        openInvoices={openInvoices}
        depositAccounts={accounts.filter((a: any) => a.type === 'Asset')}
        onSuccess={(receipt) => {
          loadAging();
          loadReceipts();
          refetchInvoices();
          const unboxed = receipt?.receipt || receipt;
          setPrintReceipt(unboxed);
          toast('Customer invoices settled and payment receipt generated successfully!', 'success');
        }}
      />
    </div>
  );
};

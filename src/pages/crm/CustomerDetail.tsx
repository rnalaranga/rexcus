import React, { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, FileText, ArrowRight, Phone, Mail, MapPin, Building2, User, Users, Trash2, Plus, Calendar, Briefcase, Edit2, Star, Download, Search, Receipt, Bell, CheckCircle2, FileCheck, Eye, CreditCard, AlertCircle, Clock, ShoppingBag, Upload, Sparkles, Loader2 } from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { useCustomers, useDeals, useFollowups, useLeads, useQuotations } from '@/hooks/useData'
import { updateCustomer, fetchCustomer, fetchAllCustomerGRNs, addInvoicePayment, deleteInvoice } from '@/lib/api'
import { scanVatCertificateFile } from '@/lib/vatCertificateHelper'
import { VatCertificateViewerModal, parseVatCertificate } from '@/components/crm/VatCertificateViewerModal'
import { VatScanAnimation } from '@/components/crm/VatScanAnimation'
import { formatCurrency, formatDate, relativeTime, openDataUriOrUrl } from '@/lib/utils'
import { UsdLkrHint } from '@/components/ui/UsdLkrHint'
import { useAccounts } from '@/hooks/useFinance'
import { useDialog } from '@/components/ui/DialogProvider'
import { useAuth } from '@/contexts/AuthContext'

// Using real ledger API now

export const CustomerDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const navigate  = useNavigate()
  const { user, can } = useAuth()
  const canRecordPayment = Boolean(
    user?.role === 'finance_manager' ||
    user?.role === 'admin' ||
    user?.roleName?.toLowerCase() === 'finance manager' ||
    can('finance.payments.record')
  )
  
  const { data: quotations } = useQuotations()
  const { data: customers, loading: cl, refetch } = useCustomers()
  const { data: deals, loading: dl } = useDeals()
  const { data: allFollowups } = useFollowups()
  const { data: leads } = useLeads()
  const { data: accounts } = useAccounts()
  const { showError, toast, showConfirm } = useDialog()

  const [currentCustomer, setCurrentCustomer] = useState<any>(null)
  const [loadingCustomer, setLoadingCustomer] = useState(true)

  const loadCustomerData = React.useCallback(async () => {
    if (!id) return null
    try {
      const d = await fetchCustomer(id)
      setCurrentCustomer(d)
      return d
    } catch (e) {
      console.error('Failed to load customer:', e)
      return null
    } finally {
      setLoadingCustomer(false)
    }
  }, [id])

  React.useEffect(() => {
    loadCustomerData()
  }, [loadCustomerData])

  const [isEditOpen, setIsEditOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [extractingVat, setExtractingVat] = useState(false)
  const [vatExtractResult, setVatExtractResult] = useState<{
    companyName?: string
    vatNumber?: string
    address?: string
  } | null>(null)
  const [formData, setFormData] = useState<any>(null)

  const handleVatCertificateUpload = async (file: File | null) => {
    if (!file) return
    setExtractingVat(true)
    setVatExtractResult(null)
    try {
      const { attachment, extracted: res } = await scanVatCertificateFile(file)
      const detectedCompany = String(res.companyName || '').trim().toUpperCase()
      const detectedVat = String(res.vatNumber || '').trim()
      const detectedSvat = String(res.svatNumber || '').trim()
      const detectedAddress = String(res.address || '').trim()

      setFormData((prev: any) => ({
        ...(prev || {}),
        vatCertificate: attachment,
        company: detectedCompany || prev?.company || '',
        vat: detectedVat || prev?.vat || '',
        svat: detectedSvat || prev?.svat || '',
        address: detectedAddress || prev?.address || ''
      }))
      setVatExtractResult({
        companyName: detectedCompany,
        vatNumber: detectedVat,
        address: detectedAddress
      })
      if (detectedVat || detectedCompany) {
        toast(
          `Detected ${detectedCompany ? `Company: ${detectedCompany}` : ''}${detectedCompany && detectedVat ? ' • ' : ''}${detectedVat ? `VAT: ${detectedVat}` : ''}`,
          'success'
        )
      } else {
        toast('Certificate uploaded, but VAT number/company could not be auto-detected.', 'warning')
      }
    } catch (err: any) {
      toast(err?.message || 'Failed to scan VAT certificate', 'error')
    } finally {
      setExtractingVat(false)
    }
  }
  const [users, setUsers] = useState<any[]>([])
  const [currencies, setCurrencies] = useState<any[]>([])

  React.useEffect(() => {
    fetch(`${import.meta.env.VITE_API_URL || '/api'}/users`)
      .then(res => res.json())
      .then(data => setUsers(Array.isArray(data) ? data : [])).catch(console.error);
    fetch(`${import.meta.env.VITE_API_URL || '/api'}/currencies`)
      .then(res => res.json())
      .then(data => setCurrencies(Array.isArray(data) ? data : [])).catch(console.error);
  }, []);
  
  // Invoices & Ledger Tabs View State
  const [activeTab, setActiveTab] = useState<'overview' | 'orders' | 'invoices' | 'ledger' | 'quotations' | 'samples' | 'pos'>('overview')
  const [customerInvoices, setCustomerInvoices] = useState<any[]>([])
  const [invoicesLoading, setInvoicesLoading] = useState(false)
  const [customerOrders, setCustomerOrders] = useState<any[]>([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'in_production' | 'completed' | 'dispatched'>('all')
  const [invoiceFilter, setInvoiceFilter] = useState<'all' | 'unpaid' | 'paid'>('all')
  const [invoiceSearch, setInvoiceSearch] = useState('')
  const [paymentInvoice, setPaymentInvoice] = useState<any | null>(null)
  const [submittingInvoicePayment, setSubmittingInvoicePayment] = useState(false)
  const [invoicePaymentForm, setInvoicePaymentForm] = useState({
    amount: '',
    method: 'Bank Transfer',
    accountId: '',
    reference: '',
    date: new Date().toISOString().slice(0, 10),
    notes: ''
  })

  const [showVatCertModal, setShowVatCertModal] = useState(false)
  const [grns, setGrns] = useState<any[]>([])
  const [customerPos, setCustomerPos] = useState<{ quotePos: any[], orderPos: any[] }>({ quotePos: [], orderPos: [] })
  const [posLoading, setPosLoading] = useState(false)

  const customer = currentCustomer || customers?.find((c: any) => c.id === id)

  const liveInvoiceSummary = React.useMemo(() => {
    const valid = (customerInvoices || []).filter(
      (inv: any) => !inv.isProforma && inv.invoiceType !== 'proforma' && !['draft', 'void', 'cancelled', 'canceled'].includes(String(inv.status || '').toLowerCase())
    );
    const invoiced = valid.reduce((s: number, inv: any) => s + Number(inv.total || inv.amount || 0), 0);
    const collected = valid.reduce((s: number, inv: any) => s + Number(inv.paidAmount || 0), 0);
    const outstanding = valid.reduce((s: number, inv: any) => {
      if (String(inv.status || '').toLowerCase() === 'paid') return s;
      return s + Math.max(0, Number(inv.total || inv.amount || 0) - Number(inv.paidAmount || 0));
    }, 0);
    return { invoiced, collected, outstanding };
  }, [customerInvoices]);

  const loadCustomerInvoices = React.useCallback(async () => {
    if (!id) return;
    setInvoicesLoading(true);
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/customers/${id}/invoices`);
      const data = await res.json();
      setCustomerInvoices(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Failed to load customer invoices:', e);
      setCustomerInvoices([]);
    } finally {
      setInvoicesLoading(false);
    }
  }, [id]);

  const loadCustomerOrders = React.useCallback(async () => {
    if (!id) return;
    setOrdersLoading(true);
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/customers/${id}/sales-orders`);
      const data = await res.json();
      setCustomerOrders(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Failed to load customer sales orders:', e);
      setCustomerOrders([]);
    } finally {
      setOrdersLoading(false);
    }
  }, [id]);

  React.useEffect(() => {
    loadCustomerInvoices();
    loadCustomerOrders();
  }, [loadCustomerInvoices, loadCustomerOrders]);

  React.useEffect(() => {
    if (activeTab === 'pos' && id) {
      setPosLoading(true);
      fetch(`${import.meta.env.VITE_API_URL || '/api'}/customers/${id}/pos`)
        .then(res => res.json())
        .then(data => {
          setCustomerPos({
            quotePos: Array.isArray(data?.quotePos) ? data.quotePos : [],
            orderPos: Array.isArray(data?.orderPos) ? data.orderPos : []
          });
          setPosLoading(false);
        })
        .catch(() => setPosLoading(false));
    }
  }, [activeTab, id]);
  
  React.useEffect(() => {
    fetchAllCustomerGRNs().then(data => {
      setGrns(data.filter((g: any) => {
        // filter logic: grn leadId might belong to this customer
        const lead = leads?.find((l: any) => l.id === g.leadId);
        return lead?.customerId === id || g.customerId === id || g.customerName === customer?.company || g.customerName === customer?.name;
      }))
    }).catch(console.error)
  }, [id, leads, customer?.company, customer?.name])
  
  const [ledgerData, setLedgerData] = useState<{ lines: any[], balance: number }>({ lines: [], balance: 0 })
  const [ledgerLoading, setLedgerLoading] = useState(false)
  const [showPaymentModal, setShowPaymentModal] = useState(false)
  const [showAdjustModal, setShowAdjustModal] = useState(false)
  const [adjustType, setAdjustType] = useState<'adjust' | 'opening'>('adjust')

  const loadLedgerData = React.useCallback(() => {
    if (!id) return;
    setLedgerLoading(true);
    import('@/lib/api').then(({ fetchPartyLedger }) => {
      fetchPartyLedger(id).then(data => {
        setLedgerData(data || { lines: [], balance: 0 });
        setLedgerLoading(false);
      }).catch(() => setLedgerLoading(false));
    });
  }, [id]);

  React.useEffect(() => {
    if (activeTab === 'ledger' || activeTab === 'overview') {
      loadLedgerData();
    }
  }, [activeTab, loadLedgerData]);

  const handleRecordInvoicePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentInvoice) return;
    if (!canRecordPayment) {
      showError('Access Denied: Only the Finance Manager is authorized to record payments.');
      return;
    }
    const amt = parseFloat(invoicePaymentForm.amount);
    if (isNaN(amt) || amt <= 0) {
      showError('Please enter a valid payment amount greater than zero');
      return;
    }
    setSubmittingInvoicePayment(true);
    try {
      const res = await addInvoicePayment(paymentInvoice.id, {
        amount: amt,
        method: invoicePaymentForm.method,
        accountId: invoicePaymentForm.accountId || null,
        reference: invoicePaymentForm.reference || null,
        date: invoicePaymentForm.date
      });
      if (res && res.error) {
        throw new Error(res.error || 'Failed to record payment');
      }
      toast(`Payment of ${formatCurrency(amt, false, paymentInvoice.currency || custCurrency)} recorded successfully for Invoice ${paymentInvoice.invoiceNo || paymentInvoice.id}!`, 'success');
      setPaymentInvoice(null);
      await Promise.all([loadCustomerInvoices(), loadCustomerData(), loadLedgerData(), refetch()]);
    } catch (err: any) {
      showError(err?.message || 'Failed to record payment');
    } finally {
      setSubmittingInvoicePayment(false);
    }
  };

  const handleDeleteCustomerInvoice = async (invoice: any) => {
    if (!invoice) return;
    const invNo = invoice.invoiceNo || invoice.id;
    const confirmed = await showConfirm(
      `Are you sure you want to delete Invoice "${invNo}"? Any GL journal postings will be reversed and this invoice permanently removed.`,
      'Delete Invoice'
    );
    if (!confirmed) return;

    try {
      await deleteInvoice(invoice.id || invoice.invoiceNo);
      toast(`Invoice ${invNo} deleted successfully`, 'success');
      await Promise.all([loadCustomerInvoices(), loadCustomerData(), loadLedgerData(), refetch()]);
    } catch (err: any) {
      showError(err?.message || 'Failed to delete invoice');
    }
  };

  // Safely parse additional contacts from customer record
  const additionalContacts: any[] = React.useMemo(() => {
    if (!customer?.contacts) return []
    let parsed: any[] = []
    if (Array.isArray(customer.contacts)) {
      parsed = customer.contacts
    } else if (typeof customer.contacts === 'string') {
      try {
        let p = JSON.parse(customer.contacts)
        if (typeof p === 'string') {
          try { p = JSON.parse(p) } catch (e) {}
        }
        parsed = Array.isArray(p) ? p : []
      } catch (e) {
        parsed = []
      }
    }
    return parsed.filter((c: any) => c && typeof c === 'object' && (c.name?.trim() || c.designation?.trim() || c.phone?.trim() || c.email?.trim()))
  }, [customer?.contacts]);

  if ((loadingCustomer && !customer) || (cl && !customer) || dl) {
    return <div className="p-8 text-center text-muted animate-pulse">Loading profile...</div>
  }

  if (!customer) return (
    <div className="flex items-center justify-center h-64">
      <div className="text-center">
        <p className="text-muted text-sm">Customer not found</p>
        <Button variant="ghost" size="sm" onClick={() => navigate('/crm/customers')} className="mt-3">← Back</Button>
      </div>
    </div>
  )
  const handleUpdateRating = async (rating: number) => {
    try {
      await fetch(`${import.meta.env.VITE_API_URL || '/api'}/customers/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating })
      });
      setCurrentCustomer((prev: any) => prev ? { ...prev, rating } : null);
      await Promise.all([loadCustomerData(), refetch()]);
    } catch (e) {
      console.error(e);
    }
  };

  const handleApprove = async (status: 'approved' | 'rejected') => {
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/customers/${id}/approve-credit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, actionBy: user?.name || user?.username || 'Finance Approver' })
      });
      if (res.ok) {
        toast(`Customer changes ${status} successfully`, 'success');
        await Promise.all([loadCustomerData(), refetch()]);
      } else {
        showError(`Failed to ${status} changes`);
      }
    } catch (e: any) {
      showError(e.message);
    }
  };

  const handleEditOpen = (autoAddNewContact: boolean | React.MouseEvent = false) => {
    if (!customer) return
    const rawContacts = Array.isArray(customer.contacts) && customer.contacts.length > 0
      ? customer.contacts
      : additionalContacts

    const existingContacts = rawContacts
      .filter((c: any) => c && typeof c === 'object' && (c.name?.trim() || c.designation?.trim() || c.phone?.trim() || c.email?.trim()))
      .map((c: any, idx: number) => ({
        id: c.id || `contact-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: c.name || '',
        designation: c.designation || '',
        phone: c.phone || '',
        email: c.email || ''
      }))

    const shouldAutoAdd = autoAddNewContact === true
    if (shouldAutoAdd || existingContacts.length === 0) {
      existingContacts.push({
        id: `contact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        designation: '',
        phone: '',
        email: ''
      })
    }

    setFormData({
      prefix: customer.prefix || '',
      name: customer.name || '',
      company: customer.company || '',
      email: customer.email || '',
      phone: customer.phone || '',
      phone2: customer.phone2 || '',
      industry: customer.industry || '',
      segment: customer.segment || 'sme',
      address: customer.address || '',
      status: customer.status || 'active',
      vat: customer.vat || '',
      svat: customer.svat || '',
      brNumber: customer.brNumber || '',
      rating: customer.rating || 0,
      creditLimit: customer.creditLimit || 0,
      creditDays: customer.creditDays || 30,
      paymentTerms: customer.paymentTerms || '',
      deliveryTerms: customer.deliveryTerms || '',
      currency: customer.currency || 'LKR',
      financeContactName: customer.financeContactName || '',
      financeContactEmail: customer.financeContactEmail || '',
      financeContactPhone: customer.financeContactPhone || '',
      bankName: customer.bankName || '',
      bankBranch: customer.bankBranch || '',
      bankAccountNo: customer.bankAccountNo || '',
      requiresAdvance: !!customer.requiresAdvance,
      isForeign: !!customer.isForeign,
      accountManager: customer.accountManager || 'System Admin',
      contacts: existingContacts,
      vatCertificate: (() => {
        if (!customer.vatCertificate) return null
        if (typeof customer.vatCertificate === 'object') return customer.vatCertificate
        try { return JSON.parse(customer.vatCertificate) } catch { return null }
      })()
    })
    setVatExtractResult(null)
    setIsEditOpen(true)
  }

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!customer) return
    const trimmedCompany = (formData.company || '').trim().toUpperCase()
    if (!trimmedCompany) {
      showError('Company Name is required.')
      return
    }

    if (!formData.address?.trim()) {
      showError('Customer Address is required.')
      return
    }

    if (!formData.name?.trim()) {
      showError('Primary Contact Person Name is required.')
      return
    }

    if (!formData.phone?.trim()) {
      showError('Primary Contact Phone Number is required.')
      return
    }

    const duplicate = (customers || []).find((c: any) => 
      c.id !== customer.id && c.company && c.company.trim().toUpperCase() === trimmedCompany
    )
    if (duplicate) {
      showError(`Customer company "${trimmedCompany}" already exists (${duplicate.name} - ${duplicate.id}). Duplicate company names are not allowed.`)
      return
    }

    setSubmitting(true)
    const cleanedContacts = (formData.contacts || []).filter((c: any) => 
      c.name?.trim() || c.designation?.trim() || c.phone?.trim() || c.email?.trim()
    )
    try {
      const payload = { 
        ...formData, 
        company: trimmedCompany,
        contacts: cleanedContacts 
      }
      await updateCustomer(customer.id, payload)

      // Optimistically update currentCustomer immediately
      setCurrentCustomer((prev: any) => prev ? { ...prev, ...payload } : { ...customer, ...payload })

      // Concurrently reload single customer and refetch global customer list
      await Promise.all([
        loadCustomerData(),
        refetch()
      ])

      toast('Customer profile updated successfully', 'success')
      setIsEditOpen(false)
    } catch (err: any) {
      showError(err.message || 'Failed to update customer')
    } finally {
      setSubmitting(false)
    }
  }

  const custCurrency = (customer?.isForeign || String(customer?.currency || '').toUpperCase() === 'USD') ? 'USD' : (customer?.currency || 'LKR')
  const customerDeals = deals.filter(d => d.customerId === customer.id)
  const customerLeads = leads ? leads.filter((l: any) => l.company?.trim().toLowerCase() === customer?.company?.trim().toLowerCase() || (customer?.email && l.email === customer?.email)) : []
  const wonDeals      = customerDeals.filter(d => d.stage === 'closed_won')
  const openDealsArr  = customerDeals.filter(d => !d.stage.includes('closed'))

  const contactRows = [
    { icon: Mail,      label: 'Email',           value: customer.email },
    { icon: Phone,     label: 'Primary Phone',   value: customer.phone },
    { icon: Phone,     label: 'Secondary Phone', value: customer.phone2 || 'Not Set' },
    { icon: MapPin,    label: 'Address',         value: customer.address || 'Not Set' },
    { icon: Building2, label: 'Industry',        value: customer.industry || 'Not Set' },
    { icon: User, Users, Trash2, Plus,      label: 'Account Manager', value: customer.accountManager || 'System Admin' },
    { icon: Calendar,  label: 'Customer Since',  value: formatDate(customer.joinDate) },
    { icon: Calendar,  label: 'Last Order',      value: relativeTime(customer.lastOrder) },
  ]

  const financeRows = [
    { icon: Building2, label: 'BR Number',       value: customer.brNumber || 'Not Set' },
    { icon: Building2, label: 'VAT Number',      value: customer.vat || 'Not Set' },
    { icon: Building2, label: 'SVAT Number',     value: customer.svat || 'Not Set' },
    { icon: Building2, label: 'Currency',        value: custCurrency },
    { icon: Building2, label: 'Credit Limit',    value: customer.creditLimit ? formatCurrency(customer.creditLimit, false, custCurrency) : 'Not Set' },
    { icon: Building2, label: 'Payment Terms',   value: customer.creditDays ? `${customer.creditDays} Days` : 'Not Set' },
    { icon: User, Users, Trash2, Plus,      label: 'Billing Contact', value: customer.financeContactName ? `${customer.financeContactName} ${customer.financeContactPhone ? `(${customer.financeContactPhone})` : ''}` : 'Not Set' },
    { icon: Mail,      label: 'Billing Email',   value: customer.financeContactEmail || 'Not Set' },
    { icon: Building2, label: 'Bank Details',    value: customer.bankAccountNo ? `${customer.bankAccountNo} - ${customer.bankName} ${customer.bankBranch}` : 'Not Set' },
  ]

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => navigate('/crm/customers')}>Back</Button>
        <div className="flex-1 flex gap-2 border-b border-theme-subtle">
           <button 
             onClick={() => setActiveTab('overview')}
             className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors ${activeTab === 'overview' ? 'border-rex-600 text-primary' : 'border-transparent text-muted hover:text-secondary'}`}
           >
             Overview
           </button>
           <button 
             onClick={() => setActiveTab('orders')}
             className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-1.5 ${activeTab === 'orders' ? 'border-rex-600 text-primary' : 'border-transparent text-muted hover:text-secondary'}`}
           >
             <ShoppingBag size={13} className="text-blue-500" />
             Sales Orders ({customerOrders.length})
           </button>
           <button 
             onClick={() => setActiveTab('invoices')}
             className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-1.5 ${activeTab === 'invoices' ? 'border-rex-600 text-primary' : 'border-transparent text-muted hover:text-secondary'}`}
           >
             <FileText size={13} className="text-emerald-500" />
             Invoices ({customerInvoices.length})
           </button>
           <button 
             onClick={() => setActiveTab('ledger')}
             className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors ${activeTab === 'ledger' ? 'border-rex-600 text-primary' : 'border-transparent text-muted hover:text-secondary'}`}
           >
             Ledger & Financials
           </button>
           <button 
             onClick={() => setActiveTab('quotations')}
             className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors ${activeTab === 'quotations' ? 'border-rex-600 text-primary' : 'border-transparent text-muted hover:text-secondary'}`}
           >
             Quotations
           </button>
           <button 
             onClick={() => setActiveTab('samples')}
             className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors ${activeTab === 'samples' ? 'border-rex-600 text-primary' : 'border-transparent text-muted hover:text-secondary'}`}
           >
             Customer Samples
           </button>
           <button 
             onClick={() => setActiveTab('pos')}
             className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors ${activeTab === 'pos' ? 'border-rex-600 text-primary' : 'border-transparent text-muted hover:text-secondary'}`}
           >
             Customer POs
           </button>
        </div>
        <Button variant="ghost" size="sm" icon={Edit2} onClick={() => handleEditOpen(false)}>Edit</Button>
        <Button variant="primary" size="sm" icon={Briefcase} onClick={() => navigate('/crm/deals')}>New Deal</Button>
      </div>

      {customer.creditLimitStatus === 'pending' && (user?.role === 'admin' || can('approvals.credit_limit')) && (
        <div className="bg-amber-500/10 border border-amber-500/30 p-4 rounded-lg animate-pulse-slow">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-amber-500">Pending Approvals Required</h3>
              <p className="text-xs text-secondary mt-1">
                {Number(customer.pendingCreditLimit) > 0 && Number(customer.pendingCreditLimit) !== Number(customer.creditLimit) && <span>Requested Limit: {formatCurrency(customer.pendingCreditLimit, false, custCurrency)} &nbsp;&bull;&nbsp; </span>}
                {customer.pendingCreditDays !== null && customer.pendingCreditDays !== customer.creditDays && <span>Requested Period: {customer.pendingCreditDays} Days &nbsp;&bull;&nbsp; </span>}
                {customer.pendingRequiresAdvance !== null && Boolean(customer.pendingRequiresAdvance) !== Boolean(customer.requiresAdvance) && <span>Requested Advance: {customer.pendingRequiresAdvance ? 'Required' : 'Not Required'}</span>}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" className="text-red-500 hover:bg-red-500/10" onClick={() => handleApprove('rejected')}>Reject</Button>
              <Button variant="primary" size="sm" onClick={() => handleApprove('approved')}>Approve Changes</Button>
            </div>
          </div>
        </div>
      )}

      {/* Profile card */}
      <GlassCard className="p-6">
        <div className="flex items-start gap-5">
          <div className="relative">
            <div className="w-16 h-16 flex-shrink-0 bg-rex-700 border border-rex-600/60 flex items-center justify-center shadow-xs">
              <span className="text-xl font-bold text-white">{customer.avatar}</span>
            </div>
            {customer.isForeign ? (
              <span className="absolute -top-1 -right-1 flex h-3 w-3">
                <span className="inline-flex rounded-full h-3 w-3 bg-blue-500 border-2 border-surface"></span>
              </span>
            ) : null}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <h1 className="text-xl font-bold text-primary">{customer.company}</h1>
                  {customer.status === 'vip' && <Star size={14} className="text-rex-500 fill-rex-500" />}
                </div>
                <p className="text-sm text-secondary">{customer.name}</p>
                <div className="flex items-center gap-3 mt-0.5">
                  <p className="text-xs text-muted font-mono">{customer.id}</p>
                  <div className="w-px h-3 bg-theme-subtle"></div>
                  <div className="flex items-center gap-1 cursor-pointer group" title="Click to update rating">
                    {[1, 2, 3, 4, 5].map(star => (
                      <Star 
                        key={star} 
                        size={12} 
                        onClick={() => handleUpdateRating(star)} 
                        className={`transition-colors ${star <= (customer.rating || 0) ? 'text-amber-500 fill-amber-500' : 'text-theme-subtle group-hover:text-amber-500/50'}`} 
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {parseVatCertificate(customer.vatCertificate) && (
                  <Button
                    variant="outline"
                    size="sm"
                    icon={FileCheck}
                    onClick={() => setShowVatCertModal(true)}
                    className="h-7 text-[11px] px-2.5 text-emerald-600 dark:text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/10"
                  >
                    VAT Certificate
                  </Button>
                )}
                <Badge value={customer.segment} size="md" />
                <Badge value={customer.status}  size="md" />
                {customer.requiresAdvance ? <Badge value="Advance Required" variant="warning" size="md" /> : null}
                {customer.creditLimitStatus === 'pending' ? <Badge value={`Limit Pending: ${customer.pendingCreditLimit}`} variant="error" size="md" /> : null}
              </div>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5 pt-4 border-t border-rex-500/20">
              <div>
                <p className="text-[10px] text-muted uppercase tracking-widest font-semibold">Total Invoiced</p>
                <p className="text-lg font-black text-primary mt-0.5">
                  {formatCurrency(Number(customer.totalInvoiced || customer.lifetimeValue || 0) || liveInvoiceSummary.invoiced, true, custCurrency)}
                </p>
                <UsdLkrHint amount={Number(customer.totalInvoiced || customer.lifetimeValue || 0) || liveInvoiceSummary.invoiced} currency={custCurrency} />
                <p className="text-[10px] text-muted font-mono">{customerInvoices.length} Invoices Recorded</p>
              </div>
              <div>
                <p className="text-[10px] text-muted uppercase tracking-widest font-semibold">Total Collected</p>
                <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(Number(customer.totalCollected ?? customer.totalRevenue ?? 0) || liveInvoiceSummary.collected, true, custCurrency)}
                </p>
                <UsdLkrHint amount={Number(customer.totalCollected ?? customer.totalRevenue ?? 0) || liveInvoiceSummary.collected} currency={custCurrency} />
                <p className="text-[10px] text-muted">Settled Payments</p>
              </div>
              <div>
                <p className="text-[10px] text-muted uppercase tracking-widest font-semibold">Outstanding Due</p>
                <p className={`text-lg font-black mt-0.5 ${(Number(customer.outstandingBalance ?? ledgerData.balance ?? 0) || liveInvoiceSummary.outstanding) > 0 ? 'text-rex-600 dark:text-rex-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  {formatCurrency(Number(customer.outstandingBalance ?? ledgerData.balance ?? 0) || liveInvoiceSummary.outstanding, true, custCurrency)}
                </p>
                <UsdLkrHint amount={Number(customer.outstandingBalance ?? ledgerData.balance ?? 0) || liveInvoiceSummary.outstanding} currency={custCurrency} />
                {Number(customer.overdueBalance || 0) > 0 ? (
                  <p className="text-[10px] text-red-500 font-bold">
                    Overdue: {formatCurrency(customer.overdueBalance, true, custCurrency)}
                  </p>
                ) : (
                  <p className="text-[10px] text-muted">Current Debt</p>
                )}
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-[10px] text-muted uppercase tracking-widest font-semibold">Credit Limit</p>
                  {Number(customer.creditLimit || 0) > 0 && (
                    <span className="text-[10px] font-mono font-bold text-secondary">
                      {customer.creditUsagePct ?? Math.min(100, Math.round(((customer.outstandingBalance ?? ledgerData.balance ?? 0) / Number(customer.creditLimit)) * 100))}%
                    </span>
                  )}
                </div>
                <p className="text-lg font-bold text-primary mt-0.5">
                  {Number(customer.creditLimit || 0) > 0 ? formatCurrency(customer.creditLimit, true, custCurrency) : 'No Limit'}
                </p>
                {Number(customer.creditLimit || 0) > 0 && <UsdLkrHint amount={customer.creditLimit} currency={custCurrency} />}
                {Number(customer.creditLimit || 0) > 0 ? (
                  <div className="mt-1">
                    <div className="w-full bg-surface2 h-1.5 overflow-hidden border border-theme-subtle">
                      <div 
                        className={`h-full transition-all duration-300 ${
                          (customer.creditUsagePct || 0) > 90 ? 'bg-red-500' : (customer.creditUsagePct || 0) > 70 ? 'bg-amber-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.min(100, customer.creditUsagePct || Math.round(((customer.outstandingBalance ?? ledgerData.balance ?? 0) / Number(customer.creditLimit)) * 100))}%` }}
                      />
                    </div>
                    <p className="text-[9.5px] text-muted mt-0.5 truncate">
                      Available: {formatCurrency(customer.availableCredit ?? Math.max(0, Number(customer.creditLimit) - (customer.outstandingBalance ?? ledgerData.balance ?? 0)), true, custCurrency)}
                    </p>
                  </div>
                ) : (
                  <p className="text-[10px] text-muted">{customer.creditDays || 30} Days Terms</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </GlassCard>

      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Contact Info */}
          <GlassCard className="col-span-1 p-5">
            <h2 className="text-[10px] font-bold text-muted uppercase tracking-widest mb-4">Contact Information</h2>
            <div className="space-y-3">
              {contactRows.map(row => {
                const Icon = row.icon
                return (
                  <div key={row.label} className="flex items-start gap-3">
                    <Icon size={13} className="text-muted mt-0.5 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] text-muted uppercase tracking-wider">{row.label}</p>
                      <p className="text-xs text-secondary mt-0.5 break-words">{row.value}</p>
                    </div>
                  </div>
                )
              })}

            </div>

            {additionalContacts.length > 0 && (
              <div className="mt-6 pt-4 border-t border-theme-subtle">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-[10px] font-bold text-muted uppercase tracking-widest flex items-center gap-1.5">
                    <Users size={12} className="text-purple-500" />
                    Additional Contacts ({additionalContacts.length})
                  </h2>
                  <Button variant="ghost" size="sm" onClick={() => handleEditOpen(false)} icon={Plus} className="text-[10px] h-6 px-2">
                    Add / Edit
                  </Button>
                </div>
                <div className="space-y-2.5">
                  {additionalContacts.map((c: any, i: number) => (
                    <div key={c.id || i} className="bg-surface2 p-2.5 rounded border border-theme-subtle/50">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-primary">{c.name || 'Unnamed Contact'}</p>
                        {c.designation && <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface border border-theme-subtle text-secondary font-medium">{c.designation}</span>}
                      </div>
                      {c.phone && <p className="text-[10px] text-secondary mt-1 flex items-center gap-1.5"><Phone size={10} className="text-muted" /> {c.phone}</p>}
                      {c.email && <p className="text-[10px] text-secondary mt-0.5 flex items-center gap-1.5"><Mail size={10} className="text-muted" /> {c.email}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {additionalContacts.length === 0 && (
              <div className="mt-6 pt-4 border-t border-theme-subtle">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-[10px] font-bold text-muted uppercase tracking-widest flex items-center gap-1.5">
                    <Users size={12} className="text-purple-500" />
                    Additional Contacts
                  </h2>
                </div>
                <div className="text-center py-3 border border-dashed border-theme-subtle rounded-lg text-xs text-muted">
                  <p className="mb-2 text-[11px]">No additional contacts added yet.</p>
                  <Button variant="ghost" size="sm" onClick={() => handleEditOpen(true)} icon={Plus} className="text-xs">
                    Add Contact
                  </Button>
                </div>
              </div>
            )}
          </GlassCard>


          <GlassCard className="col-span-1 lg:col-span-2 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[10px] font-bold text-muted uppercase tracking-widest flex items-center gap-2">
                <Bell size={13} className="text-amber-500"/>
                Recent Activities
              </h2>
              <button
                type="button"
                onClick={() => navigate('/crm/followups')}
                className="text-[10px] text-rex-500 hover:underline"
              >
                Manage Activities
              </button>
            </div>
            <div className="space-y-2">
              {allFollowups.filter((f: any) => f.relatedType === 'customer' && f.relatedId === customer.id).length === 0 ? (
                <p className="text-[10px] text-muted italic text-center py-8">No activities logged for this customer.</p>
              ) : (
                allFollowups.filter((f: any) => f.relatedType === 'customer' && f.relatedId === customer.id).slice(0, 4).map((f: any) => (
                  <div key={f.id} className="flex items-center justify-between p-3 glass hover:bg-surface2/50 rounded-lg cursor-pointer transition-colors" onClick={() => navigate('/crm/followups')}>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-primary truncate">{f.subject}</p>
                      <p className="text-[10px] text-muted mt-0.5">{f.type.toUpperCase()} Â· {f.assignedTo || 'Unassigned'} Â· Due {String(f.dueDate).slice(0, 10)} {f.dueTime}</p>
                    </div>
                    <Badge variant={f.status === 'done' ? 'success' : f.status === 'overdue' ? 'error' : 'info'} size="sm">
                      {f.status}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </GlassCard>

          
          {/* Recent Sales Orders Preview */}
          <GlassCard className="col-span-1 lg:col-span-3 p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ShoppingBag size={14} className="text-blue-500" />
                <h2 className="text-[10px] font-bold text-muted uppercase tracking-widest">
                  Sales Orders ({customerOrders.length})
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="text-[10px] text-rex-500 hover:underline font-medium"
                >
                  View All Orders &rarr;
                </button>
              </div>
            </div>
            {ordersLoading ? (
              <div className="py-6 flex items-center justify-center text-xs text-muted">
                <Clock size={14} className="animate-spin mr-2" /> Loading orders...
              </div>
            ) : customerOrders.length === 0 ? (
              <p className="text-sm text-muted text-center py-6">No sales orders found for this customer.</p>
            ) : (
              <div className="space-y-2">
                {customerOrders.slice(0, 4).map((so: any) => {
                  let itemsParsed: any[] = []
                  try {
                    itemsParsed = typeof so.items === 'string' ? JSON.parse(so.items) : (so.items || [])
                  } catch (e) {
                    itemsParsed = []
                  }
                  const totalAmt = Number(so.totalAmount || so.total || 0)
                  const st = (so.status || 'pending').toLowerCase()
                  const statusVariant = 
                    st.includes('dispatch') || st.includes('deliver') ? 'success' :
                    st.includes('prod') ? 'info' :
                    st.includes('confirm') ? 'accent' :
                    st.includes('cancel') ? 'error' : 'warning'

                  return (
                    <div
                      key={so.id}
                      onClick={() => navigate('/inventory/finished-goods-orders')}
                      className="flex items-center justify-between gap-4 px-4 py-3 glass hover:bg-surface2/60 transition-colors cursor-pointer border border-theme-subtle/50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-primary">{so.orderNumber || `SO-${so.id}`}</span>
                          {so.customerPoNumber && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 font-medium">
                              PO: {so.customerPoNumber}
                            </span>
                          )}
                          <Badge variant={statusVariant} size="sm">
                            {so.status || 'Pending'}
                          </Badge>
                        </div>
                        <p className="text-[10px] text-muted mt-1 truncate">
                          {formatDate(so.orderDate || so.createdAt)} &bull; {itemsParsed.length} item(s) {itemsParsed[0]?.name ? `(${itemsParsed[0].name}${itemsParsed.length > 1 ? ` +${itemsParsed.length - 1} more` : ''})` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-mono font-bold text-primary">
                          {formatCurrency(totalAmt, false, custCurrency)}
                        </p>
                        <UsdLkrHint amount={totalAmt} currency={custCurrency} />
                        {so.targetDeliveryDate && (
                          <p className="text-[10px] text-secondary mt-0.5">
                            Due {formatDate(so.targetDeliveryDate)}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </GlassCard>

          {/* Recent Invoices Preview */}
          <GlassCard className="col-span-1 lg:col-span-3 p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <FileText size={14} className="text-emerald-500" />
                <h2 className="text-[10px] font-bold text-muted uppercase tracking-widest">
                  Recent Invoices ({customerInvoices.length})
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('invoices')}
                  className="text-[10px] text-rex-500 hover:underline font-medium"
                >
                  View All Invoices &rarr;
                </button>
              </div>
            </div>
            {invoicesLoading ? (
              <div className="py-6 flex items-center justify-center text-xs text-muted">
                <Clock size={14} className="animate-spin mr-2" /> Loading invoices...
              </div>
            ) : customerInvoices.length === 0 ? (
              <p className="text-sm text-muted text-center py-6">No invoices created yet.</p>
            ) : (
              <div className="space-y-2">
                {customerInvoices.slice(0, 4).map((inv: any) => {
                  const totalAmt = Number(inv.total || inv.amount || 0)
                  const paidAmt = Number(inv.paidAmount || 0)
                  const balDue = Math.max(0, totalAmt - paidAmt)
                  const isOpening = inv.invoiceType === 'opening' || inv.isOpeningBalance

                  return (
                    <div
                      key={inv.id}
                      onClick={() => setActiveTab('invoices')}
                      className="flex items-center justify-between gap-4 px-4 py-3 glass hover:bg-surface2/60 transition-colors cursor-pointer border border-theme-subtle/50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-primary">{inv.invoiceNo || inv.id}</span>
                          {isOpening && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 bg-emerald-500/10 text-emerald-600 border border-emerald-500/30">
                              Opening
                            </span>
                          )}
                          <Badge variant={balDue <= 0 ? 'success' : paidAmt > 0 ? 'warning' : 'info'} size="sm">
                            {balDue <= 0 ? 'Paid' : paidAmt > 0 ? 'Partial' : 'Unpaid'}
                          </Badge>
                        </div>
                        <p className="text-[10px] text-muted mt-1">
                          Date: {formatDate(inv.date)} {inv.dueDate ? `Â· Due: ${formatDate(inv.dueDate)}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-mono font-bold text-primary">
                          {formatCurrency(totalAmt, false, custCurrency)}
                        </p>
                        <UsdLkrHint amount={totalAmt} currency={custCurrency} />
                        {balDue > 0 && (
                          <>
                            <p className="text-[10px] font-mono text-rex-600 dark:text-rex-400 font-semibold mt-0.5">
                              Due: {formatCurrency(balDue, false, custCurrency)}
                            </p>
                            <UsdLkrHint amount={balDue} currency={custCurrency} />
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </GlassCard>

          {/* Leads & Inquiries */}
          <GlassCard className="col-span-1 lg:col-span-3 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[10px] font-bold text-muted uppercase tracking-widest">Leads & Quotations ({customerLeads.length})</h2>
              <Button variant="ghost" size="sm" onClick={() => navigate('/crm/leads')} className="text-[10px] text-rex-500 hover:underline">View All</Button>
            </div>
            {customerLeads.length === 0 ? (
              <p className="text-sm text-muted text-center py-8">No leads or inquiries yet</p>
            ) : (
              <div className="space-y-2">
                {customerLeads.map((lead) => (
                  <div key={lead.id} className="flex items-center gap-4 px-4 py-3 glass hover:bg-rex-500/4 transition-colors cursor-pointer" onClick={() => navigate('/crm/quotations/new/' + lead.id)}>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-primary truncate">{lead.name}</p>
                      <p className="text-[10px] text-muted mt-0.5">{lead.source} â€¢ {lead.priority}</p>
                    </div>
                    <Badge value={lead.stage} size="sm" />
                    <div className="text-right flex-shrink-0">
                      <p className="text-xs font-semibold text-rex-600 dark:text-rex-300">{formatCurrency(lead.value, true, custCurrency)}</p>
                      <p className="text-[10px] text-muted">{lead.probability}%</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          {/* Deals */}

          <GlassCard className="col-span-1 lg:col-span-3 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[10px] font-bold text-muted uppercase tracking-widest">Deals ({customerDeals.length})</h2>
              <div className="flex items-center gap-3 text-[10px]">
                <span className="text-emerald-600 dark:text-emerald-400">{wonDeals.length} won</span>
                <span className="text-muted">{openDealsArr.length} open</span>
              </div>
            </div>
            {customerDeals.length === 0 ? (
              <p className="text-sm text-muted text-center py-8">No deals yet</p>
            ) : (
              <div className="space-y-2">
                {customerDeals.map(deal => (
                  <div key={deal.id} className="flex items-center gap-4 px-4 py-3 glass hover:bg-rex-500/4 transition-colors cursor-pointer">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-primary truncate">{deal.title}</p>
                      <p className="text-[10px] text-muted mt-0.5">{deal.product} Â· {deal.owner}</p>
                    </div>
                    <Badge value={deal.stage.replace('closed_', '')} size="sm" />
                    <div className="text-right flex-shrink-0">
                      <p className="text-xs font-semibold text-rex-600 dark:text-rex-300">{formatCurrency(deal.value, true, custCurrency)}</p>
                      <p className="text-[10px] text-muted">{deal.probability}%</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {activeTab === 'orders' && (
        <GlassCard className="p-0 overflow-hidden">
          <div className="p-4 border-b border-theme-subtle flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-surface2/40">
            <div>
              <h2 className="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                <ShoppingBag size={15} className="text-blue-500" />
                Customer Sales Orders
              </h2>
              <p className="text-[11px] text-muted mt-0.5">
                Total Orders: <span className="font-bold font-mono text-primary">{customerOrders.length}</span> &bull; 
                Total Value: <span className="font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(
                    customerOrders.reduce((acc: number, o: any) => acc + Number(o.totalAmount || o.total || 0), 0),
                    false,
                    custCurrency
                  )}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="flex bg-surface border border-theme-subtle rounded-none p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setOrderFilter('all')}
                  className={`px-2.5 py-1 text-[11px] font-semibold transition-colors ${orderFilter === 'all' ? 'bg-rex-600 text-white' : 'text-muted hover:text-primary'}`}
                >
                  All ({customerOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOrderFilter('pending')}
                  className={`px-2.5 py-1 text-[11px] font-semibold transition-colors ${orderFilter === 'pending' ? 'bg-rex-600 text-white' : 'text-muted hover:text-primary'}`}
                >
                  Pending ({customerOrders.filter((o: any) => ['pending', 'confirmed', 'order_placed'].includes(String(o.status || '').toLowerCase())).length})
                </button>
                <button
                  type="button"
                  onClick={() => setOrderFilter('in_production')}
                  className={`px-2.5 py-1 text-[11px] font-semibold transition-colors ${orderFilter === 'in_production' ? 'bg-rex-600 text-white' : 'text-muted hover:text-primary'}`}
                >
                  In Prod ({customerOrders.filter((o: any) => String(o.status || '').toLowerCase().includes('prod')).length})
                </button>
                <button
                  type="button"
                  onClick={() => setOrderFilter('dispatched')}
                  className={`px-2.5 py-1 text-[11px] font-semibold transition-colors ${orderFilter === 'dispatched' ? 'bg-rex-600 text-white' : 'text-muted hover:text-primary'}`}
                >
                  Dispatched ({customerOrders.filter((o: any) => ['dispatched', 'delivered', 'completed'].includes(String(o.status || '').toLowerCase())).length})
                </button>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate('/inventory/finished-goods-orders')}
                className="text-xs shrink-0"
              >
                Open Orders Hub
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {ordersLoading ? (
              <div className="p-8 text-center text-xs text-muted">
                <Clock size={16} className="animate-spin inline mr-2" />
                Loading customer sales orders...
              </div>
            ) : customerOrders.length === 0 ? (
              <div className="p-8 text-center text-muted text-xs">
                No sales orders found for this customer.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-theme-subtle bg-surface2/60 text-[10px] text-muted uppercase tracking-wider font-semibold">
                    <th className="px-4 py-3">Order No</th>
                    <th className="px-4 py-3">Order Date</th>
                    <th className="px-4 py-3">Target Delivery</th>
                    <th className="px-4 py-3">Customer PO</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3 text-right">Total Amount</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-theme-subtle">
                  {customerOrders
                    .filter((so: any) => {
                      const st = String(so.status || '').toLowerCase()
                      if (orderFilter === 'pending') return ['pending', 'confirmed', 'order_placed'].includes(st)
                      if (orderFilter === 'in_production') return st.includes('prod')
                      if (orderFilter === 'dispatched') return ['dispatched', 'delivered', 'completed'].includes(st)
                      return true
                    })
                    .map((so: any) => {
                      let itemsParsed: any[] = []
                      try {
                        itemsParsed = typeof so.items === 'string' ? JSON.parse(so.items) : (so.items || [])
                      } catch (e) {
                        itemsParsed = []
                      }
                      const totalAmt = Number(so.totalAmount || so.total || 0)
                      const st = String(so.status || 'pending').toLowerCase()
                      const statusVariant = 
                        st.includes('dispatch') || st.includes('deliver') ? 'success' :
                        st.includes('prod') ? 'info' :
                        st.includes('confirm') ? 'accent' :
                        st.includes('cancel') ? 'error' : 'warning'

                      return (
                        <tr key={so.id} className="hover:bg-surface2/30 transition-colors">
                          <td className="px-4 py-3 font-mono font-bold text-primary">
                            <span>{so.orderNumber || `SO-${so.id}`}</span>
                          </td>
                          <td className="px-4 py-3 text-secondary whitespace-nowrap">
                            {formatDate(so.orderDate || so.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-secondary whitespace-nowrap">
                            {so.targetDeliveryDate ? formatDate(so.targetDeliveryDate) : '-'}
                          </td>
                          <td className="px-4 py-3 font-mono text-secondary">
                            {so.customerPoNumber ? (
                              <span className="text-[10px] px-1.5 py-0.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 font-semibold">
                                {so.customerPoNumber}
                              </span>
                            ) : (
                              <span className="text-muted text-[11px]">-</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-secondary">
                            <span className="text-xs font-medium text-primary">
                              {itemsParsed.length} item{itemsParsed.length === 1 ? '' : 's'}
                            </span>
                            {itemsParsed[0]?.name && (
                              <span className="text-[11px] text-muted block truncate max-w-xs">
                                {itemsParsed[0].name}{itemsParsed.length > 1 ? ` (+${itemsParsed.length - 1} more)` : ''}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-primary whitespace-nowrap">
                            {formatCurrency(totalAmt, false, custCurrency)}
                          </td>
                          <td className="px-4 py-3 text-center whitespace-nowrap">
                            <Badge variant={statusVariant} size="sm">
                              {so.status || 'Pending'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => navigate('/inventory/finished-goods-orders')}
                                className="text-[11px] h-7 px-2"
                                title="Open in Finished Goods & Sales Orders"
                              >
                                <Eye size={12} className="mr-1" /> View
                              </Button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            )}
          </div>
        </GlassCard>
      )}

      {activeTab === 'invoices' && (
        <GlassCard className="p-0 overflow-hidden">
          <div className="p-4 border-b border-theme-subtle flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-surface2/40">
            <div>
              <h2 className="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                <FileText size={15} className="text-rex-500" />
                Customer Invoices &amp; Billing History
              </h2>
              <p className="text-[11px] text-muted mt-0.5">
                Total Invoiced: <span className="font-bold font-mono text-primary">{formatCurrency(Number(customer.totalInvoiced || customer.lifetimeValue || 0) || liveInvoiceSummary.invoiced, false, custCurrency)}</span> &bull; 
                Total Collected: <span className="font-bold font-mono text-emerald-600 dark:text-emerald-400">{formatCurrency(Number(customer.totalCollected ?? customer.totalRevenue ?? 0) || liveInvoiceSummary.collected, false, custCurrency)}</span> &bull; 
                Outstanding Due: <span className="font-bold font-mono text-rex-600 dark:text-rex-400">{formatCurrency(Number(customer.outstandingBalance ?? ledgerData.balance ?? 0) || liveInvoiceSummary.outstanding, false, custCurrency)}</span>
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              {/* Filter tabs */}
              <div className="flex bg-surface border border-theme-subtle rounded-none p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setInvoiceFilter('all')}
                  className={`px-2.5 py-1 text-[11px] font-semibold transition-colors ${invoiceFilter === 'all' ? 'bg-rex-600 text-white' : 'text-muted hover:text-primary'}`}
                >
                  All ({customerInvoices.length})
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceFilter('unpaid')}
                  className={`px-2.5 py-1 text-[11px] font-semibold transition-colors ${invoiceFilter === 'unpaid' ? 'bg-rex-600 text-white' : 'text-muted hover:text-primary'}`}
                >
                  Unpaid ({customerInvoices.filter((i: any) => (Number(i.total || i.amount || 0) - Number(i.paidAmount || 0)) > 0).length})
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceFilter('paid')}
                  className={`px-2.5 py-1 text-[11px] font-semibold transition-colors ${invoiceFilter === 'paid' ? 'bg-rex-600 text-white' : 'text-muted hover:text-primary'}`}
                >
                  Paid ({customerInvoices.filter((i: any) => Number(i.total || i.amount || 0) > 0 && (Number(i.total || i.amount || 0) - Number(i.paidAmount || 0)) <= 0).length})
                </button>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate('/finance/invoices')}
                className="text-xs shrink-0"
              >
                + New Invoice
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {invoicesLoading ? (
              <div className="p-12 text-center text-muted animate-pulse">Loading customer invoices...</div>
            ) : customerInvoices.filter((inv: any) => {
              const totalAmt = Number(inv.total || inv.amount || 0);
              const paidAmt = Number(inv.paidAmount || 0);
              const balDue = Math.max(0, totalAmt - paidAmt);
              if (invoiceFilter === 'unpaid' && balDue <= 0) return false;
              if (invoiceFilter === 'paid' && (totalAmt <= 0 || balDue > 0)) return false;
              return true;
            }).length === 0 ? (
              <div className="p-12 text-center text-muted">
                <FileText size={36} className="mx-auto mb-2 opacity-40 text-muted" />
                <p className="text-sm font-semibold text-primary">No invoices found</p>
                <p className="text-xs text-muted mt-1">There are no invoices matching the selected filter for this customer.</p>
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-theme-subtle bg-surface2/60 text-[10.5px] uppercase tracking-wider text-muted font-bold">
                    <th className="px-4 py-3">Invoice No</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Due Date</th>
                    <th className="px-4 py-3 text-right">Total Amount</th>
                    <th className="px-4 py-3 text-right">Paid Amount</th>
                    <th className="px-4 py-3 text-right">Balance Due</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-theme-subtle">
                  {customerInvoices.filter((inv: any) => {
                    const totalAmt = Number(inv.total || inv.amount || 0);
                    const paidAmt = Number(inv.paidAmount || 0);
                    const balDue = Math.max(0, totalAmt - paidAmt);
                    if (invoiceFilter === 'unpaid' && balDue <= 0) return false;
                    if (invoiceFilter === 'paid' && (totalAmt <= 0 || balDue > 0)) return false;
                    return true;
                  }).map((inv: any) => {
                    const totalAmt = Number(inv.total || inv.amount || 0);
                    const paidAmt = Number(inv.paidAmount || 0);
                    const balDue = Math.max(0, totalAmt - paidAmt);
                    const isOverdue = balDue > 0 && inv.dueDate && new Date(inv.dueDate) < new Date();
                    const isOpening = inv.invoiceType === 'opening' || inv.isOpeningBalance;

                    return (
                      <tr key={inv.id} className="hover:bg-surface2/30 transition-colors">
                        <td className="px-4 py-3 font-mono font-bold text-primary">
                          <div className="flex items-center gap-1.5">
                            <span>{inv.invoiceNo || inv.id}</span>
                            {isOpening && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 bg-emerald-500/10 text-emerald-600 border border-emerald-500/30">
                                Opening
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-secondary whitespace-nowrap">
                          {formatDate(inv.date)}
                        </td>
                        <td className="px-4 py-3 text-secondary whitespace-nowrap">
                          {inv.dueDate ? (
                            <span className={isOverdue ? 'text-red-500 font-bold' : ''}>
                              {formatDate(inv.dueDate)}
                            </span>
                          ) : '-'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-primary">
                          <div>{formatCurrency(totalAmt, false, custCurrency)}</div>
                          <UsdLkrHint amount={totalAmt} currency={custCurrency} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                          <div>{paidAmt > 0 ? formatCurrency(paidAmt, false, custCurrency) : '-'}</div>
                          {paidAmt > 0 && <UsdLkrHint amount={paidAmt} currency={custCurrency} />}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold">
                          {balDue > 0 ? (
                            <>
                              <span className={isOverdue ? 'text-red-600 dark:text-red-400' : 'text-rex-600 dark:text-rex-400'}>
                                {formatCurrency(balDue, false, custCurrency)}
                              </span>
                              <UsdLkrHint amount={balDue} currency={custCurrency} />
                            </>
                          ) : (
                            <span className="text-emerald-600 font-normal">Rs. 0.00</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {balDue <= 0 ? (
                            <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/30">
                              Paid
                            </span>
                          ) : isOverdue ? (
                            <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-red-500/10 text-red-600 border border-red-500/30">
                              Overdue
                            </span>
                          ) : paidAmt > 0 ? (
                            <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-amber-500/10 text-amber-600 border border-amber-500/30">
                              Partial
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-neutral-500/10 text-neutral-600 dark:text-neutral-300 border border-neutral-500/30">
                              Unpaid
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {balDue > 0 && canRecordPayment && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => {
                                  setPaymentInvoice(inv);
                                  setInvoicePaymentForm({
                                    amount: String(balDue),
                                    method: 'Bank Transfer',
                                    accountId: accounts.find(a => a.subtype === 'Bank' || a.subtype === 'Current Asset')?.id || '',
                                    reference: '',
                                    date: new Date().toISOString().slice(0, 10),
                                    notes: `Settlement for Invoice #${inv.invoiceNo || inv.id}`
                                  });
                                }}
                                className="text-[11px] h-7 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                              >
                                Record Payment
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => navigate('/finance/invoices')}
                              className="text-[11px] h-7 px-2"
                              title="View in Invoices Hub"
                            >
                              <Eye size={12} className="mr-1" /> View
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={Trash2}
                              onClick={() => handleDeleteCustomerInvoice(inv)}
                              className="text-red-500 hover:text-red-600 hover:bg-red-500/10 text-xs px-2 h-7"
                              title="Delete Invoice"
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </GlassCard>
      )}
      
      {activeTab === 'ledger' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <GlassCard className="col-span-1 p-5">
            <h2 className="text-[10px] font-bold text-muted uppercase tracking-widest mb-4">Financial Details</h2>
            <div className="space-y-3">
              {financeRows.map(row => {
                const Icon = row.icon
                return (
                  <div key={row.label} className="flex items-start gap-3">
                    <Icon size={13} className="text-muted mt-0.5 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] text-muted uppercase tracking-wider">{row.label}</p>
                      <p className="text-xs text-secondary mt-0.5 break-words">{row.value}</p>
                    </div>
                  </div>
                )
              })}

            </div>

            {additionalContacts.length > 0 && (
              <div className="mt-6 pt-4 border-t border-theme-subtle">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-[10px] font-bold text-muted uppercase tracking-widest flex items-center gap-1.5">
                    <Users size={12} className="text-purple-500" />
                    Additional Contacts ({additionalContacts.length})
                  </h2>
                  <Button variant="ghost" size="sm" onClick={() => handleEditOpen(false)} icon={Plus} className="text-[10px] h-6 px-2">
                    Edit
                  </Button>
                </div>
                <div className="space-y-2.5">
                  {additionalContacts.map((c: any, i: number) => (
                    <div key={c.id || i} className="bg-surface2 p-2.5 rounded border border-theme-subtle/50">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-primary">{c.name || 'Unnamed Contact'}</p>
                        {c.designation && <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface border border-theme-subtle text-secondary font-medium">{c.designation}</span>}
                      </div>
                      {c.phone && <p className="text-[10px] text-secondary mt-1 flex items-center gap-1.5"><Phone size={10} className="text-muted" /> {c.phone}</p>}
                      {c.email && <p className="text-[10px] text-secondary mt-0.5 flex items-center gap-1.5"><Mail size={10} className="text-muted" /> {c.email}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </GlassCard>

          <div className="col-span-1 lg:col-span-3">
            <GlassCard className="p-0 overflow-hidden h-full">
              <div className="p-4 border-b border-theme-subtle flex items-center justify-between">
                <h2 className="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                  <Receipt size={14} className="text-rex-500" />
                  Customer Ledger
                </h2>
                <div className="flex items-center gap-2 text-xs">
                  <Button variant="ghost" size="sm" onClick={() => { setAdjustType('opening'); setShowAdjustModal(true); }}>Opening Balance</Button>
                  <Button variant="ghost" size="sm" onClick={() => { setAdjustType('adjust'); setShowAdjustModal(true); }}>Adjust Balance</Button>
                  {canRecordPayment && (
                    <Button variant="primary" size="sm" onClick={() => setShowPaymentModal(true)}>Record Payment</Button>
                  )}
                  <div className="ml-4 pl-4 border-l border-theme-subtle text-right"><span className="text-muted uppercase tracking-widest text-[9px] mr-2">Outstanding</span> <span className="font-bold text-rex-600 dark:text-rex-400">{formatCurrency(ledgerData.balance || 0, true, custCurrency)}</span><UsdLkrHint amount={ledgerData.balance || 0} currency={custCurrency} /></div>
                </div>
              </div>
              <div className="overflow-x-auto">
            {ledgerLoading ? (
              <div className="p-8 text-center text-muted">Loading ledger...</div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-theme-subtle bg-surface2/50">
                    <th className="px-4 py-3 text-[10px] font-semibold text-muted uppercase tracking-wider">Date</th>
                    <th className="px-4 py-3 text-[10px] font-semibold text-muted uppercase tracking-wider">Reference</th>
                    <th className="px-4 py-3 text-[10px] font-semibold text-muted uppercase tracking-wider">Description</th>
                    <th className="px-4 py-3 text-[10px] font-semibold text-muted uppercase tracking-wider text-right">Debit ({custCurrency})</th>
                    <th className="px-4 py-3 text-[10px] font-semibold text-muted uppercase tracking-wider text-right">Credit ({custCurrency})</th>
                    <th className="px-4 py-3 text-[10px] font-semibold text-muted uppercase tracking-wider text-right">Balance ({custCurrency})</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerData.lines.length === 0 ? (
                    <tr><td colSpan={6} className="p-8 text-center text-muted">No transactions found</td></tr>
                  ) : ledgerData.lines.map((trx) => (
                    <tr key={trx.id} className="border-b border-theme-subtle/50 hover:bg-surface2/30 transition-colors">
                      <td className="px-4 py-3 text-xs text-secondary whitespace-nowrap">{formatDate(trx.date)}</td>
                      <td className="px-4 py-3 text-xs font-mono text-muted">{trx.reference || '-'}</td>
                      <td className="px-4 py-3 text-xs text-primary">{trx.description || trx.entryDescription}</td>
                      <td className="px-4 py-3 text-xs text-right text-rex-600 dark:text-rex-400 font-semibold">{Number(trx.debit) > 0 ? Number(trx.debit).toLocaleString(undefined, { minimumFractionDigits: 2 }) : '-'}</td>
                      <td className="px-4 py-3 text-xs text-right text-emerald-600 dark:text-emerald-400 font-semibold">{Number(trx.credit) > 0 ? Number(trx.credit).toLocaleString(undefined, { minimumFractionDigits: 2 }) : '-'}</td>
                      <td className="px-4 py-3 text-xs text-right text-primary font-bold">{Number(trx.runningBalance).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </GlassCard>
          </div>
        </div>
      )}

      
      {activeTab === 'quotations' && (
        <GlassCard className="p-0 overflow-hidden">
          <div className="p-4 border-b border-theme-subtle flex items-center justify-between">
            <h2 className="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
              <FileText size={14} className="text-rex-500" />
              Customer Quotations
            </h2>
            <Button variant="primary" size="sm" onClick={() => navigate(`/crm/quotations/new/${id}`)}>Create Quotation</Button>
          </div>
          <div className="divide-y divide-theme-subtle">
            {(() => {
              const matchedQuotations = (quotations || []).filter((q: any) => {
                if (q.customerId && q.customerId === id) return true;
                if (q.leadId && q.leadId === id) return true;
                if (customerLeads.some((l: any) => l.id === q.leadId)) return true;
                if (customer?.company && q.leadCompany && q.leadCompany.toLowerCase() === customer.company.toLowerCase()) return true;
                try {
                  const d = typeof q.data === 'string' ? JSON.parse(q.data) : (q.data || {});
                  if (d.customerId === id || d.selectedCustomerId === id) return true;
                } catch(e) {}
                return false;
              });

              if (matchedQuotations.length === 0) {
                return <div className="p-8 text-center text-muted text-sm">No quotations found for this customer.</div>;
              }

              return matchedQuotations.map((q: any) => {
                let quoNo = q.quotationNo || q.docNo || q.id;
                try { const d = typeof q.data === 'string' ? JSON.parse(q.data) : (q.data || {}); if(d.quotationNo) quoNo = d.quotationNo; } catch(e) {}
                return (
                  <div key={q.id} className="p-4 hover:bg-surface2/30 transition-colors flex items-center justify-between group">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-lg bg-rex-500/10 text-rex-600 flex items-center justify-center">
                        <FileText size={18} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-primary">{quoNo}</h4>
                        <p className="text-xs text-muted flex items-center gap-2 mt-0.5">
                          <span>{formatDate(q.date || q.createdAt)}</span>
                          <Badge value={q.status || q.type || 'Main'} size="sm" />
                          <span className="font-mono text-[10px]">v{q.version || 1}</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-6">
                      <div className="text-right">
                        <p className="text-[10px] uppercase tracking-wider text-muted font-bold mb-0.5">Amount</p>
                        <p className="text-sm font-black text-primary font-mono">{formatCurrency(Number(q.totalAmount || 0), false, custCurrency)}</p>
                        <UsdLkrHint amount={Number(q.totalAmount || 0)} currency={custCurrency} />
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => navigate(`/crm/quotations/new/${q.leadId || id}?quoteId=${q.id}`)} className="opacity-0 group-hover:opacity-100 transition-opacity">
                        Open <ArrowRight size={14} className="ml-1" />
                      </Button>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </GlassCard>
      )}

      {activeTab === 'samples' && (
        <GlassCard className="p-0 overflow-hidden">
          <div className="p-4 border-b border-theme-subtle flex items-center justify-between">
            <h2 className="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
              <FileText size={14} className="text-emerald-500" />
              Customer Samples (GRNs)
            </h2>
          </div>
          <div className="divide-y divide-theme-subtle">
            {grns.length === 0 ? (
               <div className="p-8 text-center text-muted text-sm">No samples found for this customer.</div>
            ) : (
               grns.map((g: any) => {
                 return (
                   <div key={g.id} className="p-4 hover:bg-surface2/30 transition-colors flex flex-col gap-2 group">
                     <div className="flex items-center justify-between">
                       <div className="flex items-center gap-4">
                         <div className="w-10 h-10 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                           <FileText size={18} />
                         </div>
                         <div>
                           <h4 className="text-sm font-bold text-primary">{g.id}</h4>
                           <p className="text-xs text-muted flex items-center gap-2 mt-0.5">
                             <span>{new Date(g.createdAt).toLocaleString()}</span>
                           </p>
                         </div>
                       </div>
                       <div className="text-right">
                         <p className="text-[10px] uppercase tracking-wider text-muted font-bold mb-0.5">Received By</p>
                         <p className="text-sm font-semibold text-primary">{g.receivedBy}</p>
                       </div>
                     </div>
                     <div className="pl-14">
                       <div className="text-sm text-secondary bg-surface2/50 p-2 rounded border border-theme-subtle space-y-1">
                           {(() => {
                              try {
                                const parsed = JSON.parse(g.items);
                                if (Array.isArray(parsed)) return parsed.map((item: any, i: number) => <div key={i}>• {item.description} (Qty: {item.qty})</div>);
                                return g.items;
                              } catch(e) { return g.items; }
                           })()}
                         </div>
                       {g.notes && <p className="text-xs text-muted mt-1 italic">{g.notes}</p>}
                     </div>
                   </div>
                 );
               })
            )}
          </div>
        </GlassCard>
      )}

      {activeTab === 'pos' && (
        <GlassCard className="p-0 overflow-hidden">
          <div className="p-4 border-b border-theme-subtle flex items-center justify-between">
            <h2 className="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
              <FileCheck size={14} className="text-emerald-500" />
              Customer Purchase Orders (POs)
            </h2>
            <span className="text-[11px] font-mono text-muted">
              {customerPos.quotePos.length + customerPos.orderPos.length} Recorded PO(s)
            </span>
          </div>

          <div className="overflow-x-auto">
            {posLoading ? (
              <div className="p-8 text-center text-muted text-sm">Loading customer purchase orders...</div>
            ) : (customerPos.quotePos.length === 0 && customerPos.orderPos.length === 0) ? (
              <div className="p-8 text-center text-muted text-sm">
                No Customer Purchase Orders recorded yet for this customer.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-surface2/60 border-b border-theme-subtle text-[11px] font-bold text-muted uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">PO Number</th>
                    <th className="px-4 py-3">PO Date</th>
                    <th className="px-4 py-3">Linked Document</th>
                    <th className="px-4 py-3 text-right">Order Value</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-center">Attachment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-theme-subtle">
                  {/* Quote POs */}
                  {customerPos.quotePos.map((po, idx) => (
                    <tr key={`qpo-${idx}`} className="hover:bg-surface2/40 transition-colors">
                      <td className="px-4 py-3 font-mono font-bold text-primary">
                        <div className="flex items-center gap-2">
                          <FileCheck size={14} className="text-emerald-500 shrink-0" />
                          <span>{po.customerPoNo}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted font-mono">
                        {po.customerPoDate ? formatDate(po.customerPoDate) : '-'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 font-mono">
                          <span className="text-muted">Quotation:</span>
                          <button
                            type="button"
                            onClick={() => navigate(`/crm/quotations`)}
                            className="font-bold text-rex-600 dark:text-rex-400 hover:underline"
                          >
                            {po.quotationNo || po.docNo || po.quoteId}
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-primary">
                        <div>{formatCurrency(Number(po.totalAmount || 0), false, po.currency || custCurrency)}</div>
                        <UsdLkrHint amount={Number(po.totalAmount || 0)} currency={po.currency || custCurrency} />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                          {po.status || 'PO Received'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {po.customerPoAttachment ? (
                          <button
                            type="button"
                            onClick={() => openDataUriOrUrl(po.customerPoAttachment, `Customer PO - ${po.customerPoNo || 'Document'}`)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 bg-blue-500/10 hover:bg-blue-500/20 px-2 py-1 border border-blue-500/30 transition-colors"
                          >
                            <Eye size={12} /> View Document
                          </button>
                        ) : (
                          <span className="text-muted text-[11px]">No file</span>
                        )}
                      </td>
                    </tr>
                  ))}

                  {/* Order POs (if not duplicate of quote) */}
                  {customerPos.orderPos.filter((opo) => !customerPos.quotePos.some((qpo) => qpo.customerPoNo === opo.customerPoNo)).map((po, idx) => (
                    <tr key={`opo-${idx}`} className="hover:bg-surface2/40 transition-colors">
                      <td className="px-4 py-3 font-mono font-bold text-primary">
                        <div className="flex items-center gap-2">
                          <FileCheck size={14} className="text-blue-500 shrink-0" />
                          <span>{po.customerPoNo}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted font-mono">
                        {po.customerPoDate ? formatDate(po.customerPoDate) : '-'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 font-mono">
                          <span className="text-muted">Sales Order:</span>
                          <button
                            type="button"
                            onClick={() => navigate(`/crm/sales-orders`)}
                            className="font-bold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {po.orderNo || po.orderId}
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-primary">
                        <div>{formatCurrency(Number(po.totalAmount || 0), false, po.currency || custCurrency)}</div>
                        <UsdLkrHint amount={Number(po.totalAmount || 0)} currency={po.currency || custCurrency} />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                          {po.status || 'Confirmed'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {po.customerPoAttachment ? (
                          <button
                            type="button"
                            onClick={() => openDataUriOrUrl(po.customerPoAttachment, `Customer PO - ${po.customerPoNo || 'Document'}`)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 bg-blue-500/10 hover:bg-blue-500/20 px-2 py-1 border border-blue-500/30 transition-colors"
                          >
                            <Eye size={12} /> View Document
                          </button>
                        ) : (
                          <span className="text-muted text-[11px]">No file</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </GlassCard>
      )}

      {/* Edit Customer Modal */}

      <Modal isOpen={isEditOpen} onClose={() => setIsEditOpen(false)} title="Edit Customer Account" size="lg">
        {formData && (
          <form onSubmit={handleUpdate} className="space-y-6">
            {/* VAT Certificate Upload (Auto-Detect) */}
            <div className="p-3.5 rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/5 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    {extractingVat ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-primary">
                      VAT / Tax Certificate Upload (Auto-Detect)
                    </div>
                    <div className="text-[11px] text-muted">
                      Upload PDF or Image — auto-fills <strong>Company Name</strong>, <strong>VAT Number</strong> &amp; <strong>Address</strong>
                    </div>
                  </div>
                </div>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer transition-colors shrink-0">
                  <Upload size={13} />
                  <span>{extractingVat ? 'Scanning…' : formData.vatCertificate ? 'Replace File' : 'Upload PDF / Image'}</span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*"
                    disabled={extractingVat}
                    onChange={e => {
                      const f = e.target.files?.[0] || null
                      e.target.value = ''
                      handleVatCertificateUpload(f)
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              {extractingVat && <VatScanAnimation />}

              {!extractingVat && formData.vatCertificate && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface border border-theme-subtle text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText size={14} className="text-emerald-600 shrink-0" />
                    <span className="font-semibold text-primary truncate">{formData.vatCertificate.name}</span>
                    {vatExtractResult && (vatExtractResult.vatNumber || vatExtractResult.companyName) && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-mono text-[10.5px] font-bold">
                        Detected{vatExtractResult.vatNumber ? `: ${vatExtractResult.vatNumber}` : ''}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFormData((prev: any) => ({ ...prev, vatCertificate: null }))
                      setVatExtractResult(null)
                    }}
                    className="text-muted hover:text-rose-500 p-1"
                    title="Remove certificate"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-bold text-primary uppercase tracking-widest mb-3 pb-2 border-b border-theme-subtle flex items-center gap-2">
                <Building2 size={14} className="text-rex-500" />
                Company Details
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                    Company Name <span className="text-rex-500">*</span> (BLOCK CAPITALS)
                  </label>
                  <input 
                    required 
                    value={formData.company} 
                    onChange={e => setFormData({...formData, company: e.target.value.toUpperCase()})} 
                    className="w-full input-base uppercase font-semibold" 
                    placeholder="E.G. ACME CORPORATION"
                  />
                </div>
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Customer Prefix</label>
                  <input value={formData.prefix || ''} onChange={e => setFormData({...formData, prefix: e.target.value})} className="w-full input-base" placeholder="e.g. ACM" maxLength={5} />
                </div>
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Customer Rating</label>
                  <select value={formData.rating} onChange={e => setFormData({...formData, rating: Number(e.target.value)})} className="w-full input-base">
                    <option value={0}>Unrated</option>
                    <option value={1}>⭐ (1) Poor</option>
                    <option value={2}>⭐⭐ (2) Fair</option>
                    <option value={3}>⭐⭐⭐ (3) Good</option>
                    <option value={4}>⭐⭐⭐⭐ (4) Very Good</option>
                    <option value={5}>⭐⭐⭐⭐⭐ (5) Excellent</option>
                  </select>
                </div>
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Industry</label>
                  <input value={formData.industry} onChange={e => setFormData({...formData, industry: e.target.value})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Segment</label>
                  <select value={formData.segment} onChange={e => setFormData({...formData, segment: e.target.value})} className="w-full input-base">
                    <option value="enterprise">Enterprise</option>
                    <option value="sme">SME (Small/Medium Enterprise)</option>
                    <option value="retail">Retail</option>
                  </select>
                </div>
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Status</label>
                  <select value={formData.status} onChange={e => setFormData({...formData, status: e.target.value})} className="w-full input-base">
                    <option value="active">Active</option>
                    <option value="vip">VIP</option>
                    <option value="prospect">Prospect</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Account Manager</label>
                  <select value={formData.accountManager} onChange={e => setFormData({...formData, accountManager: e.target.value})} className="w-full input-base">
                    <option value="System Admin">System Admin</option>
                    {users.map(u => (
                       <option key={u.id} value={u.name}>{u.name} ({u.role})</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Currency</label>
                  <select value={formData.currency || 'LKR'} onChange={e => setFormData({...formData, currency: e.target.value})} className="w-full input-base">
                    <option value="LKR">LKR (Base)</option>
                    {currencies.map(c => (
                       <option key={c.code} value={c.code}>{c.code} - {c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5 col-span-2">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                    Physical Address <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <input required value={formData.address} onChange={e => setFormData({...formData, address: e.target.value})} className="w-full input-base" />
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-primary uppercase tracking-widest mb-3 pb-2 border-b border-theme-subtle flex items-center gap-2">
                <Building2 size={14} className="text-amber-500" />
                Tax & Financials
              </h3>
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-1.5 col-span-3 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">BR Number</label>
                  <input value={formData.brNumber} onChange={e => setFormData({...formData, brNumber: e.target.value})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-3 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">VAT Number</label>
                  <input value={formData.vat} onChange={e => setFormData({...formData, vat: e.target.value})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-3 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">SVAT Number</label>
                  <input value={formData.svat} onChange={e => setFormData({...formData, svat: e.target.value})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-3 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Credit Limit (Rs)</label>
                  <input type="number" value={formData.creditLimit} onChange={e => setFormData({...formData, creditLimit: Number(e.target.value)})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-3 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Payment Period (Days)</label>
                  <input type="number" value={formData.creditDays} onChange={e => setFormData({...formData, creditDays: Number(e.target.value)})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-3 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Default Payment Terms</label>
                  <textarea value={formData.paymentTerms || ''} onChange={e => setFormData({...formData, paymentTerms: e.target.value})} placeholder="e.g. 50% Advance" className="w-full input-base resize-y min-h-[40px]" />
                </div>
                <div className="space-y-1.5 col-span-3 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Default Delivery Terms</label>
                  <textarea value={formData.deliveryTerms || ''} onChange={e => setFormData({...formData, deliveryTerms: e.target.value})} placeholder="e.g. Ex-Works" className="w-full input-base resize-y min-h-[40px]" />
                </div>
                <div className="col-span-3 mt-2">
                  <label 
                    className={`flex items-start gap-3 p-3 rounded-lg border-2 cursor-pointer transition-all duration-200 ${
                      formData.requiresAdvance 
                        ? 'border-amber-500 bg-amber-500/10' 
                        : 'border-theme-subtle bg-surface/50 hover:bg-surface'
                    }`}
                  >
                    <div className={`mt-0.5 flex items-center justify-center w-5 h-5 rounded border ${
                      formData.requiresAdvance ? 'bg-amber-500 border-amber-500 text-white' : 'border-secondary/30'
                    }`}>
                      {formData.requiresAdvance && <CheckCircle2 size={14} />}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-primary">Requires Advance Payment</div>
                      <div className="text-[10px] text-secondary mt-0.5">Customer orders must be paid upfront before processing. Changes require admin approval.</div>
                    </div>
                    <input type="checkbox" className="hidden" checked={formData.requiresAdvance} onChange={e => setFormData({...formData, requiresAdvance: e.target.checked})} />
                  </label>
                </div>
                <div className="col-span-3 mt-1">
                  <label 
                    className={`flex items-start gap-3 p-3 rounded-lg border-2 cursor-pointer transition-all duration-200 ${
                      formData.isForeign 
                        ? 'border-blue-500 bg-blue-500/10' 
                        : 'border-theme-subtle bg-surface/50 hover:bg-surface'
                    }`}
                  >
                    <div className={`mt-0.5 flex items-center justify-center w-5 h-5 rounded border ${
                      formData.isForeign ? 'bg-blue-500 border-blue-500 text-white' : 'border-secondary/30'
                    }`}>
                      {formData.isForeign && <CheckCircle2 size={14} />}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-primary">Foreign Customer</div>
                      <div className="text-[10px] text-secondary mt-0.5">Customer is based outside the local region. A blue indicator will be shown.</div>
                    </div>
                    <input 
                      type="checkbox" 
                      className="hidden" 
                      checked={formData.isForeign} 
                      onChange={e => {
                        const isFor = e.target.checked;
                        setFormData((prev: any) => ({
                          ...prev,
                          isForeign: isFor,
                          currency: isFor ? 'USD' : (prev.currency === 'USD' ? 'LKR' : (prev.currency || 'LKR'))
                        }));
                      }} 
                    />
                  </label>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-primary uppercase tracking-widest mb-3 pb-2 border-b border-theme-subtle flex items-center gap-2">
                <User size={14} className="text-rex-500" />
                Primary Contact Person
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5 col-span-2">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Full Name <span className="text-rex-500">*</span></label>
                  <input required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-2">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Email Address</label>
                  <input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                    Primary Phone <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <input required type="tel" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Secondary Phone</label>
                  <input type="tel" value={formData.phone2} onChange={e => setFormData({...formData, phone2: e.target.value})} className="w-full input-base" />
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-primary uppercase tracking-widest mb-3 pb-2 border-b border-theme-subtle flex items-center gap-2">
                <User size={14} className="text-blue-500" />
                Finance / Billing Contact
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5 col-span-2">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Contact Name</label>
                  <input value={formData.financeContactName} onChange={e => setFormData({...formData, financeContactName: e.target.value})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Email Address</label>
                  <input type="email" value={formData.financeContactEmail} onChange={e => setFormData({...formData, financeContactEmail: e.target.value})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Phone Number</label>
                  <input value={formData.financeContactPhone} onChange={e => setFormData({...formData, financeContactPhone: e.target.value})} className="w-full input-base" />
                </div>
              </div>
            </div>


            {/* Section: Additional Contacts */}
            <div className="col-span-full mt-4">
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-theme-subtle">
                <h3 className="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                  <Users size={14} className="text-purple-500" />
                  Additional Contacts
                </h3>
              <Button 
                type="button" 
                variant="ghost" 
                size="sm" 
                onClick={() => setFormData((f: any) => ({
                  ...f, 
                  contacts: [
                    ...(f.contacts || []), 
                    { id: `contact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: '', designation: '', phone: '', email: '' }
                  ] 
                }))} 
                icon={Plus}
              >
                Add Contact
              </Button>
            </div>
            
            <div className="space-y-3">
              {(formData.contacts || []).map((c: any, i: number) => (
                <div key={c.id || i} className="flex items-start gap-2 bg-surface2 p-3 rounded-lg border border-theme-subtle/50 relative">
                  <div className="grid grid-cols-4 gap-3 flex-1">
                    <div className="space-y-1">
                      <label className="text-[9px] font-semibold text-secondary uppercase tracking-wider">Name</label>
                      <input 
                        value={c.name || ''} 
                        onChange={e => {
                          const val = e.target.value;
                          setFormData((prev: any) => ({
                            ...prev,
                            contacts: (prev.contacts || []).map((item: any, idx: number) => idx === i ? { ...item, name: val } : item)
                          }));
                        }} 
                        className="w-full text-xs input-base py-1.5 px-2" 
                        placeholder="John Doe" 
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-semibold text-secondary uppercase tracking-wider">Designation</label>
                      <input 
                        value={c.designation || ''} 
                        onChange={e => {
                          const val = e.target.value;
                          setFormData((prev: any) => ({
                            ...prev,
                            contacts: (prev.contacts || []).map((item: any, idx: number) => idx === i ? { ...item, designation: val } : item)
                          }));
                        }} 
                        className="w-full text-xs input-base py-1.5 px-2" 
                        placeholder="Manager / Director" 
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-semibold text-secondary uppercase tracking-wider">Phone</label>
                      <input 
                        value={c.phone || ''} 
                        onChange={e => {
                          const val = e.target.value;
                          setFormData((prev: any) => ({
                            ...prev,
                            contacts: (prev.contacts || []).map((item: any, idx: number) => idx === i ? { ...item, phone: val } : item)
                          }));
                        }} 
                        className="w-full text-xs input-base py-1.5 px-2" 
                        placeholder="+94 7X XXX XXXX" 
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-semibold text-secondary uppercase tracking-wider">Email</label>
                      <input 
                        value={c.email || ''} 
                        onChange={e => {
                          const val = e.target.value;
                          setFormData((prev: any) => ({
                            ...prev,
                            contacts: (prev.contacts || []).map((item: any, idx: number) => idx === i ? { ...item, email: val } : item)
                          }));
                        }} 
                        className="w-full text-xs input-base py-1.5 px-2" 
                        placeholder="john@example.com" 
                      />
                    </div>
                  </div>
                  <button 
                    type="button" 
                    onClick={() => {
                      setFormData((prev: any) => ({
                        ...prev,
                        contacts: (prev.contacts || []).filter((_: any, idx: number) => idx !== i)
                      }));
                    }} 
                    className="text-red-500 hover:bg-red-500/10 p-1.5 rounded mt-5"
                    title="Remove Contact"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              {(!formData.contacts || formData.contacts.length === 0) && (
                <div className="text-center py-4 border border-dashed border-theme-subtle rounded-lg text-xs text-muted">
                  No additional contacts added yet.
                </div>
              )}
            </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-primary uppercase tracking-widest mb-3 pb-2 border-b border-theme-subtle flex items-center gap-2">
                <Building2 size={14} className="text-emerald-500" />
                Bank Account Details
              </h3>
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-1.5 col-span-3 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Bank Name</label>
                  <input value={formData.bankName} onChange={e => setFormData({...formData, bankName: e.target.value})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-3 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Branch</label>
                  <input value={formData.bankBranch} onChange={e => setFormData({...formData, bankBranch: e.target.value})} className="w-full input-base" />
                </div>
                <div className="space-y-1.5 col-span-3 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Account Number</label>
                  <input value={formData.bankAccountNo} onChange={e => setFormData({...formData, bankAccountNo: e.target.value})} className="w-full input-base" />
                </div>
              </div>
            </div>

            <div className="pt-4 flex items-center justify-end gap-3 border-t border-theme-subtle">
              <Button variant="ghost" type="button" onClick={() => setIsEditOpen(false)}>Cancel</Button>
              <Button variant="primary" type="submit" disabled={submitting}>
                {submitting ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Record Payment Modal */}
      <Modal isOpen={showPaymentModal} onClose={() => setShowPaymentModal(false)} title="Record Payment">
        <form onSubmit={async (e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          const amount = Number(formData.get('amount'));
          const depositAccountId = formData.get('depositAccountId') as string;
          const arAccountId = formData.get('arAccountId') as string;
          const date = formData.get('date') as string;
          const reference = formData.get('reference') as string;
          
          if (amount <= 0 || !depositAccountId || !arAccountId) return showError('Invalid amount or missing accounts');
          
          try {
            const { createJournal } = await import('@/lib/api');
            const je = {
              id: 'PMT-' + Date.now().toString().slice(-4),
              date,
              reference,
              description: `Payment from ${customer.name}`,
              totalAmount: amount,
              createdBy: 'System',
              lines: [
                { id: crypto.randomUUID(), accountId: depositAccountId, debit: amount, credit: 0, description: 'Payment Received' },
                { id: crypto.randomUUID(), accountId: arAccountId, debit: 0, credit: amount, partyId: customer.id, partyType: 'customer', description: 'Customer Payment' }
              ]
            };
            await createJournal(je);
            toast('Payment recorded successfully', 'success');
            setShowPaymentModal(false);
            setActiveTab('overview'); setTimeout(() => setActiveTab('ledger'), 10);
          } catch(err: any) { showError(err.message, 'Error'); }
        }}>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-muted uppercase mb-1">Date</label>
              <input type="date" name="date" required defaultValue={new Date().toISOString().split('T')[0]} className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold text-muted uppercase mb-1">Amount</label>
              <input type="number" step="0.01" name="amount" required className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold text-muted uppercase mb-1">Deposit To (Bank/Cash)</label>
              <select name="depositAccountId" required className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm">
                <option value="">-- Select Account --</option>
                {accounts.filter(a => a.subtype === 'Bank' || a.subtype === 'Current Asset').map(a => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-muted uppercase mb-1">Customer AR Account</label>
              <select name="arAccountId" required className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm">
                <option value="">-- Select AR Account --</option>
                {accounts.filter(a => a.type === 'Asset').map(a => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-muted uppercase mb-1">Reference (Check/Transfer No)</label>
              <input type="text" name="reference" className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-6">
            <Button variant="ghost" type="button" onClick={() => setShowPaymentModal(false)}>Cancel</Button>
            <Button variant="primary" type="submit">Save Payment</Button>
          </div>
        </form>
      </Modal>

      {/* Adjust Balance Modal */}
      <Modal isOpen={showAdjustModal} onClose={() => setShowAdjustModal(false)} title={adjustType === 'opening' ? "Set Opening Balance" : "Adjust Customer Balance"}>
        <form onSubmit={async (e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          const amount = Number(formData.get('amount'));
          const type = formData.get('type') as string;
          const arAccountId = formData.get('arAccountId') as string;
          const offsetAccountId = formData.get('offsetAccountId') as string;
          const date = formData.get('date') as string;
          const reference = formData.get('reference') as string;
          const description = formData.get('description') as string;
          
          if (amount <= 0 || !arAccountId || !offsetAccountId) return showError('Invalid amount or missing accounts');
          
          try {
            const { createJournal } = await import('@/lib/api');
            const je = {
              id: 'ADJ-' + Date.now().toString().slice(-4),
              date,
              reference,
              description: adjustType === 'opening' ? `Opening Balance: ${description}` : `Balance Adjustment: ${description}`,
              totalAmount: amount,
              createdBy: 'System',
              lines: [
                { id: crypto.randomUUID(), accountId: arAccountId, debit: type === 'increase' ? amount : 0, credit: type === 'decrease' ? amount : 0, partyId: customer.id, partyType: 'customer', description },
                { id: crypto.randomUUID(), accountId: offsetAccountId, debit: type === 'decrease' ? amount : 0, credit: type === 'increase' ? amount : 0, description }
              ]
            };
            await createJournal(je);
            toast(adjustType === 'opening' ? 'Opening balance recorded successfully' : 'Adjustment recorded successfully', 'success');
            setShowAdjustModal(false);
            setActiveTab('overview'); setTimeout(() => setActiveTab('ledger'), 10);
          } catch(err: any) { showError(err.message, 'Error'); }
        }}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
               <div>
                  <label className="block text-xs font-bold text-muted uppercase mb-1">Adjustment Type</label>
                  <select name="type" defaultValue="increase" className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm">
                    <option value="increase">Increase Balance (Debit AR)</option>
                    <option value="decrease">Decrease Balance (Credit AR)</option>
                  </select>
               </div>
               <div>
                  <label className="block text-xs font-bold text-muted uppercase mb-1">Date</label>
                  <input type="date" name="date" required defaultValue={new Date().toISOString().split('T')[0]} className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm" />
               </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-muted uppercase mb-1">Amount</label>
              <input type="number" step="0.01" name="amount" required className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold text-muted uppercase mb-1">Customer AR Account (Affected)</label>
              <select name="arAccountId" required className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm">
                <option value="">-- Select AR Account --</option>
                {accounts.filter(a => a.type === 'Asset').map(a => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-muted uppercase mb-1">Offset Account (e.g. Sales / Opening Bal Equity)</label>
              <select name="offsetAccountId" required className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm">
                <option value="">-- Select Offset Account --</option>
                {accounts.map(a => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-muted uppercase mb-1">Description</label>
              <input type="text" name="description" required defaultValue={adjustType === 'opening' ? 'Opening Balance' : ''} placeholder="e.g. Opening Balance" className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-6">
            <Button variant="ghost" type="button" onClick={() => setShowAdjustModal(false)}>Cancel</Button>
            <Button variant="primary" type="submit">Save Adjustment</Button>
          </div>
        </form>
      </Modal>

      {/* Record Invoice Payment Modal */}
      {paymentInvoice && (
        <Modal
          isOpen={true}
          onClose={() => setPaymentInvoice(null)}
          title={`Record Payment - Invoice ${paymentInvoice.invoiceNo || paymentInvoice.id}`}
        >
          <form onSubmit={handleRecordInvoicePayment} className="space-y-4">
            <div className="p-3 bg-surface2/50 border border-theme-subtle rounded-none flex items-center justify-between text-xs">
              <div>
                <span className="text-muted block text-[10px] font-bold uppercase">Customer</span>
                <span className="font-bold text-primary">{customer.company || customer.name}</span>
              </div>
              <div className="text-right">
                <span className="text-muted block text-[10px] font-bold uppercase">Balance Due</span>
                <span className="font-mono font-bold text-rose-600 text-sm">
                  {formatCurrency(Math.max(0, Number(paymentInvoice.total || paymentInvoice.amount || 0) - Number(paymentInvoice.paidAmount || 0)), false, paymentInvoice.currency || custCurrency)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">
                  Payment Amount ({paymentInvoice.currency || custCurrency}) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={invoicePaymentForm.amount}
                  onChange={e => setInvoicePaymentForm({ ...invoicePaymentForm, amount: e.target.value })}
                  className="w-full input-base text-xs font-mono font-bold"
                  placeholder="0.00"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">
                  Payment Date
                </label>
                <input
                  type="date"
                  required
                  value={invoicePaymentForm.date}
                  onChange={e => setInvoicePaymentForm({ ...invoicePaymentForm, date: e.target.value })}
                  className="w-full input-base text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">
                  Payment Method
                </label>
                <select
                  value={invoicePaymentForm.method}
                  onChange={e => setInvoicePaymentForm({ ...invoicePaymentForm, method: e.target.value })}
                  className="w-full input-base text-xs"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Cash">Cash</option>
                  <option value="Online / Card">Online / Card</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">
                  Deposit Account (Bank / Cash)
                </label>
                <select
                  value={invoicePaymentForm.accountId}
                  onChange={e => setInvoicePaymentForm({ ...invoicePaymentForm, accountId: e.target.value })}
                  className="w-full input-base text-xs"
                >
                  <option value="">-- Auto Match Bank / Cash --</option>
                  {accounts.filter(a => a.subtype === 'Bank' || a.subtype === 'Current Asset').map(a => (
                    <option key={a.id} value={a.id}>{a.code} - {a.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="text-xs">
              <label className="block text-xs font-semibold text-secondary mb-1">
                Reference / Cheque No / Slip No
              </label>
              <input
                type="text"
                value={invoicePaymentForm.reference}
                onChange={e => setInvoicePaymentForm({ ...invoicePaymentForm, reference: e.target.value })}
                className="w-full input-base text-xs"
                placeholder="e.g. CHQ-992384 or Transfer Ref"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-theme-subtle">
              <Button variant="ghost" type="button" onClick={() => setPaymentInvoice(null)} disabled={submittingInvoicePayment}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" disabled={submittingInvoicePayment} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                {submittingInvoicePayment ? 'Recording...' : 'Save Payment & Issue Receipt'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
      <VatCertificateViewerModal
        isOpen={showVatCertModal}
        onClose={() => setShowVatCertModal(false)}
        certificate={parseVatCertificate(customer.vatCertificate)}
        customerName={customer.company || customer.name}
        vatNumber={customer.vat}
      />
    </div>
  )
}



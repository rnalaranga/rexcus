import React, { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { createCustomer, extractVatCertificate } from '@/lib/api'
import { toMySQLDate } from '@/lib/utils'
import { useCustomers } from '@/hooks/useData'
import { useDialog } from '@/components/ui/DialogProvider'
import { Building2, Briefcase, User, Users, Plus, Trash2, MapPin, Search, Tags, CheckCircle2, CreditCard, Upload, FileText, Sparkles, Loader2 } from 'lucide-react'

interface CustomerModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: (customer: any) => void
}

export const CustomerModal: React.FC<CustomerModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const navigate = useNavigate()
  const { toast } = useDialog()
  const [submitting, setSubmitting] = useState(false)
  const [extractingVat, setExtractingVat] = useState(false)
  const [vatExtractResult, setVatExtractResult] = useState<{
    companyName?: string
    vatNumber?: string
    address?: string
    source?: string
  } | null>(null)
  const [showCompanySuggestions, setShowCompanySuggestions] = useState(false)
  const [showNameSuggestions, setShowNameSuggestions] = useState(false)
  const { data: customers } = useCustomers()
  const [formData, setFormData] = useState({
    prefix: '', name: '', company: '', email: '', phone: '', phone2: '', industry: '', segment: 'sme', address: '', vat: '', svat: '', brNumber: '', rating: 0, isCreditCustomer: null as boolean | null, creditLimit: 0, creditDays: 30, defaultPaymentMode: 'Cash', paymentTerms: '', deliveryTerms: '', financeContactName: '', financeContactEmail: '', financeContactPhone: '', bankName: '', bankBranch: '', bankAccountNo: '', requiresAdvance: false, accountManager: 'System Admin', currency: 'LKR', isForeign: false, contacts: [] as any[], vatCertificate: null as { name: string; type: string; dataUrl: string } | null
  })

  const handleVatCertificateUpload = async (file: File | null) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = async () => {
      const dataUrl = String(reader.result || '')
      if (!dataUrl) return

      setFormData(prev => ({
        ...prev,
        vatCertificate: { name: file.name, type: file.type, dataUrl }
      }))
      setExtractingVat(true)
      setVatExtractResult(null)
      try {
        const res = await extractVatCertificate({
          fileName: file.name,
          mimeType: file.type,
          dataUrl
        })
        const detectedCompany = String(res.companyName || '').trim().toUpperCase()
        const detectedVat = String(res.vatNumber || '').trim()
        const detectedSvat = String(res.svatNumber || '').trim()
        const detectedAddress = String(res.address || '').trim()

        setFormData(prev => ({
          ...prev,
          company: detectedCompany || prev.company,
          vat: detectedVat || prev.vat,
          svat: detectedSvat || prev.svat,
          address: prev.address?.trim() ? prev.address : (detectedAddress || prev.address)
        }))
        setVatExtractResult({
          companyName: detectedCompany,
          vatNumber: detectedVat,
          address: detectedAddress,
          source: res.source
        })
        if (detectedVat || detectedCompany) {
          toast(
            `Detected ${detectedCompany ? `Company: ${detectedCompany}` : ''}${detectedCompany && detectedVat ? ' • ' : ''}${detectedVat ? `VAT: ${detectedVat}` : ''}`,
            'success'
          )
        } else {
          toast('Certificate uploaded, but VAT number/company could not be auto-detected. Please enter manually.', 'warning')
        }
      } catch (err: any) {
        toast(err?.message || 'Failed to scan VAT certificate', 'error')
      } finally {
        setExtractingVat(false)
      }
    }
    reader.readAsDataURL(file)
  }

  const trimmedCompany = (formData.company || '').trim().toUpperCase()
  const duplicateCompany = Boolean(
    trimmedCompany && (customers || []).some((c: any) => 
      c.company && c.company.trim().toUpperCase() === trimmedCompany
    )
  )

  const getMatchingCustomers = (query: string) => {
    const q = (query || '').trim().toLowerCase()
    if (q.length < 2) return []
    return (customers || [])
      .filter((c: any) =>
        (c.company && c.company.toLowerCase().includes(q)) ||
        (c.name && c.name.toLowerCase().includes(q))
      )
      .slice(0, 6)
  }

  const companyMatches = useMemo(() => getMatchingCustomers(formData.company), [formData.company, customers])
  const nameMatches = useMemo(() => getMatchingCustomers(formData.name), [formData.name, customers])

  const renderExistingMatches = (matches: any[], visible: boolean, onDismiss: () => void) => {
    if (!visible || matches.length === 0) return null
    return (
      <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-surface border border-amber-500/40 rounded-lg shadow-xl overflow-hidden max-h-52 overflow-y-auto">
        <div className="px-2.5 py-1 bg-amber-500/10 border-b border-amber-500/20 text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wider flex items-center justify-between">
          <span>Already Registered Customers ({matches.length})</span>
          <button type="button" onClick={onDismiss} className="text-muted hover:text-primary px-1">✕</button>
        </div>
        {matches.map((c: any) => (
          <button
            key={c.id}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault()
              onDismiss()
              onClose()
              navigate(`/crm/customers/${c.id}`)
            }}
            className="w-full text-left px-3 py-2 hover:bg-surface2/80 border-b border-theme-subtle/40 last:border-b-0 flex items-center justify-between gap-2 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-primary truncate">{c.company || c.name}</div>
              <div className="text-[10px] text-muted truncate">
                {c.name}{c.phone ? ` • ${c.phone}` : ''}
              </div>
            </div>
            <span className="text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 shrink-0">
              Open Existing
            </span>
          </button>
        ))}
      </div>
    )
  }

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!trimmedCompany) {
      toast('Company Name is required.', 'warning')
      return
    }

    if (!formData.address?.trim()) {
      toast('Customer Address is required.', 'warning')
      return
    }

    if (!formData.name?.trim()) {
      toast('Primary Contact Person Name is required.', 'warning')
      return
    }

    if (!formData.phone?.trim()) {
      toast('Primary Contact Phone Number is required.', 'warning')
      return
    }

    if (formData.isCreditCustomer === null || formData.isCreditCustomer === undefined) {
      toast('Please specify whether this customer is a Credit Customer or Cash Customer.', 'warning')
      return
    }

    if (duplicateCompany) {
      toast(`Customer company "${trimmedCompany}" already exists! Duplicate company names are not allowed.`, 'error')
      return
    }

    setSubmitting(true)
    const cleanedContacts = (formData.contacts || []).filter((c: any) => 
      c.name?.trim() || c.designation?.trim() || c.phone?.trim() || c.email?.trim()
    )

    const isCredit = Boolean(formData.isCreditCustomer)
    const finalCreditDays = isCredit ? (Number(formData.creditDays) || 30) : 0
    const finalCreditLimit = isCredit ? (Number(formData.creditLimit) || 0) : 0
    const finalPaymentTerms = formData.paymentTerms?.trim() || (isCredit ? `${finalCreditDays} Days Credit` : 'Cash')
    const finalPaymentMode = formData.defaultPaymentMode || (isCredit ? 'Credit' : 'Cash')

    const newCustomer = {
      id: 'CUST-' + Math.floor(Math.random() * 10000).toString().padStart(4, '0'),
      ...formData,
      company: trimmedCompany,
      isCreditCustomer: isCredit ? 1 : 0,
      creditDays: finalCreditDays,
      creditLimit: finalCreditLimit,
      paymentTerms: finalPaymentTerms,
      defaultPaymentMode: finalPaymentMode,
      requiresAdvance: isCredit ? 0 : (formData.requiresAdvance ? 1 : 0),
      contacts: cleanedContacts,
      status: 'active',
      lifetimeValue: 0,
      totalRevenue: 0,
      openDeals: 0,
      lastOrder: toMySQLDate(new Date()),
      joinDate: toMySQLDate(new Date()),
      avatar: formData.name.substring(0, 2).toUpperCase()
    }
    
    try {
      await createCustomer(newCustomer)
      toast(`Customer "${trimmedCompany}" created successfully!`, 'success')
      if (onSuccess) onSuccess(newCustomer)
      onClose()
      setVatExtractResult(null)
      setFormData({ prefix: '', name: '', company: '', email: '', phone: '', phone2: '', industry: '', segment: 'sme', address: '', vat: '', svat: '', brNumber: '', rating: 0, isCreditCustomer: null, creditLimit: 0, creditDays: 30, defaultPaymentMode: 'Cash', paymentTerms: '', deliveryTerms: '', financeContactName: '', financeContactEmail: '', financeContactPhone: '', bankName: '', bankBranch: '', bankAccountNo: '', requiresAdvance: false, accountManager: 'System Admin', currency: 'LKR', isForeign: false, contacts: [] as any[], vatCertificate: null })
    } catch (err: any) {
      toast('Failed to create customer: ' + err.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Create New Customer Account" size="lg">
      <form onSubmit={handleCreateCustomer} className="space-y-6">
          {/* Section: VAT Certificate Auto-Detect */}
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

            {formData.vatCertificate && (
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
                    setFormData(prev => ({ ...prev, vatCertificate: null }))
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

          {/* Section: Company Details */}
          <div>
            <h3 className="text-xs font-bold text-primary uppercase tracking-widest mb-3 pb-2 border-b border-theme-subtle flex items-center gap-2">
              <Building2 size={14} className="text-rex-500" />
              Company / Entity Details
            </h3>
            <div className="grid grid-cols-6 gap-4">
                <div className="space-y-1.5 col-span-6 sm:col-span-1">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Prefix</label>
                  <input value={formData.prefix} onChange={e => setFormData({...formData, prefix: e.target.value})} className="w-full input-base" placeholder="ACM" maxLength={5} />
                </div>
                <div className="space-y-1.5 col-span-6 sm:col-span-3 relative">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                    Company Name <span className="text-rose-500 font-bold">*</span> (BLOCK CAPITALS)
                  </label>
                  <input 
                    required 
                    value={formData.company} 
                    onFocus={() => setShowCompanySuggestions(true)}
                    onBlur={() => setTimeout(() => setShowCompanySuggestions(false), 180)}
                    onChange={e => {
                      setFormData({...formData, company: e.target.value.toUpperCase()})
                      setShowCompanySuggestions(true)
                    }} 
                    className={`w-full input-base uppercase font-semibold ${duplicateCompany ? 'border-rose-500 bg-rose-500/5' : ''}`} 
                    placeholder="E.G. ACME CORPORATION" 
                  />
                  {renderExistingMatches(companyMatches, showCompanySuggestions, () => setShowCompanySuggestions(false))}
                  {duplicateCompany && (
                    <p className="text-[10px] font-bold text-rose-500 mt-1">
                      ⚠️ Company name &quot;{trimmedCompany}&quot; already exists! Duplicate company names are not allowed.
                    </p>
                  )}
                </div>
              <div className="space-y-1.5 col-span-6 sm:col-span-3">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Business Reg. No</label>
                <input value={formData.brNumber} onChange={e => setFormData({...formData, brNumber: e.target.value})} className="w-full input-base" placeholder="PV 000000" />
              </div>
              <div className="space-y-1.5 col-span-6">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                  Customer Address <span className="text-rose-500 font-bold">*</span>
                </label>
                <textarea 
                  required 
                  value={formData.address} 
                  onChange={e => setFormData({...formData, address: e.target.value})} 
                  rows={2} 
                  className="w-full input-base resize-none" 
                  placeholder="123 Industrial Ave..." 
                />
              </div>
              <div className="space-y-1.5 col-span-6 sm:col-span-3">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">VAT Number</label>
                <input value={formData.vat} onChange={e => setFormData({...formData, vat: e.target.value})} className="w-full input-base" placeholder="Optional" />
              </div>
              <div className="space-y-1.5 col-span-6 sm:col-span-3">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">SVAT Number</label>
                <input value={formData.svat} onChange={e => setFormData({...formData, svat: e.target.value})} className="w-full input-base" placeholder="Optional" />
              </div>
              <div className="col-span-3 mt-1">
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
                    <div className="text-[10px] text-secondary mt-0.5">Customer orders must be paid upfront.</div>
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
                    <div className="text-[10px] text-secondary mt-0.5">Customer is based outside local region.</div>
                  </div>
                  <input 
                    type="checkbox" 
                    className="hidden" 
                    checked={formData.isForeign} 
                    onChange={e => {
                      const isFor = e.target.checked;
                      setFormData(prev => ({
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

          {/* Section: Credit Policy & Payment Terms (Mandatory Selection) */}
          <div className="p-4 rounded-xl border border-theme bg-surface/40 space-y-4">
            <h3 className="text-xs font-bold text-primary uppercase tracking-widest pb-2 border-b border-theme-subtle flex items-center gap-2">
              <CreditCard size={15} className="text-rex-500" />
              Customer Credit Policy & Payment Terms <span className="text-rose-500 font-bold">*</span>
            </h3>

            <div>
              <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider block mb-2">
                Is this customer a Credit Customer? <span className="text-rose-500 font-bold">*</span> (Must Select)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label 
                  className={`flex items-start gap-3 p-3.5 rounded-lg border-2 cursor-pointer transition-all ${
                    formData.isCreditCustomer === false 
                      ? 'border-emerald-500 bg-emerald-500/10 shadow-sm' 
                      : 'border-theme-subtle bg-surface/50 hover:bg-surface'
                  }`}
                >
                  <input
                    type="radio"
                    name="creditStatus"
                    className="hidden"
                    checked={formData.isCreditCustomer === false}
                    onChange={() => setFormData(prev => ({
                      ...prev,
                      isCreditCustomer: false,
                      creditLimit: 0,
                      creditDays: 0,
                      requiresAdvance: true,
                      defaultPaymentMode: 'Cash',
                      paymentTerms: 'Cash'
                    }))}
                  />
                  <div className={`mt-0.5 flex items-center justify-center w-5 h-5 rounded-full border-2 ${
                    formData.isCreditCustomer === false ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-secondary/40'
                  }`}>
                    {formData.isCreditCustomer === false && <CheckCircle2 size={12} />}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-primary">Cash / Non-Credit Customer</div>
                    <div className="text-[10px] text-secondary mt-0.5">
                      Immediate cash, bank transfer, or advance payment. No credit period.
                    </div>
                  </div>
                </label>

                <label 
                  className={`flex items-start gap-3 p-3.5 rounded-lg border-2 cursor-pointer transition-all ${
                    formData.isCreditCustomer === true 
                      ? 'border-rex-500 bg-rex-500/10 shadow-sm' 
                      : 'border-theme-subtle bg-surface/50 hover:bg-surface'
                  }`}
                >
                  <input
                    type="radio"
                    name="creditStatus"
                    className="hidden"
                    checked={formData.isCreditCustomer === true}
                    onChange={() => setFormData(prev => ({
                      ...prev,
                      isCreditCustomer: true,
                      creditDays: prev.creditDays > 0 ? prev.creditDays : 30,
                      creditLimit: prev.creditLimit > 0 ? prev.creditLimit : 100000,
                      requiresAdvance: false,
                      defaultPaymentMode: 'Credit',
                      paymentTerms: `${prev.creditDays > 0 ? prev.creditDays : 30} Days Credit`
                    }))}
                  />
                  <div className={`mt-0.5 flex items-center justify-center w-5 h-5 rounded-full border-2 ${
                    formData.isCreditCustomer === true ? 'border-rex-500 bg-rex-500 text-white' : 'border-secondary/40'
                  }`}>
                    {formData.isCreditCustomer === true && <CheckCircle2 size={12} />}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-primary">Credit Customer</div>
                    <div className="text-[10px] text-secondary mt-0.5">
                      Credit period & limit approved. Auto-links to invoices & orders.
                    </div>
                  </div>
                </label>
              </div>
              {formData.isCreditCustomer === null && (
                <p className="text-[11px] font-bold text-rose-500 mt-2 flex items-center gap-1">
                  ⚠️ Please select whether this is a Cash Customer or Credit Customer (Required).
                </p>
              )}
            </div>

            {/* Credit Customer Fields */}
            {formData.isCreditCustomer === true && (
              <div className="p-3.5 rounded-lg bg-surface2 border border-theme-subtle grid grid-cols-1 sm:grid-cols-3 gap-3 animate-fade-in">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                    Credit Period (Days) <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <input 
                    type="number" 
                    min={1} 
                    max={365} 
                    required 
                    value={formData.creditDays || 30} 
                    onChange={e => {
                      const days = Number(e.target.value);
                      setFormData(prev => ({ 
                        ...prev, 
                        creditDays: days,
                        paymentTerms: `${days} Days Credit`
                      }));
                    }} 
                    className="w-full input-base font-semibold" 
                    placeholder="30" 
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                    Credit Limit / Amount (LKR) <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <input 
                    type="number" 
                    min={0} 
                    step="1000" 
                    required 
                    value={formData.creditLimit} 
                    onChange={e => setFormData({ ...formData, creditLimit: Number(e.target.value) })} 
                    className="w-full input-base font-semibold" 
                    placeholder="500000" 
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                    Default Mode of Payment <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <select 
                    value={formData.defaultPaymentMode} 
                    onChange={e => setFormData({ ...formData, defaultPaymentMode: e.target.value })} 
                    className="w-full input-base font-medium"
                  >
                    <option value="Credit">Credit</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
              </div>
            )}

            {/* Cash Customer Fields */}
            {formData.isCreditCustomer === false && (
              <div className="p-3.5 rounded-lg bg-surface2 border border-theme-subtle grid grid-cols-1 sm:grid-cols-2 gap-3 animate-fade-in">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                    Default Mode of Payment <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <select 
                    value={formData.defaultPaymentMode} 
                    onChange={e => setFormData({ ...formData, defaultPaymentMode: e.target.value })} 
                    className="w-full input-base font-medium"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Credit / Debit Card">Credit / Debit Card</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                    Default Payment Terms
                  </label>
                  <input 
                    type="text" 
                    value={formData.paymentTerms || 'Cash'} 
                    onChange={e => setFormData({ ...formData, paymentTerms: e.target.value })} 
                    className="w-full input-base" 
                    placeholder="Cash" 
                  />
                </div>
              </div>
            )}
          </div>

          {/* Section: Primary Contact */}
          <div>
            <h3 className="text-xs font-bold text-primary uppercase tracking-widest mb-3 pb-2 border-b border-theme-subtle flex items-center gap-2">
              <User size={14} className="text-rex-500" />
              Primary Contact Person
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5 col-span-2 relative">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Full Name <span className="text-rose-500 font-bold">*</span></label>
                <input
                  required
                  value={formData.name}
                  onFocus={() => setShowNameSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowNameSuggestions(false), 180)}
                  onChange={e => {
                    setFormData({...formData, name: e.target.value})
                    setShowNameSuggestions(true)
                  }}
                  className="w-full input-base"
                  placeholder="John Doe"
                />
                {renderExistingMatches(nameMatches, showNameSuggestions, () => setShowNameSuggestions(false))}
              </div>
              <div className="space-y-1.5 col-span-2">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Email Address</label>
                <input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} className="w-full input-base" placeholder="john@acme.com" />
              </div>
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                  Primary Phone <span className="text-rose-500 font-bold">*</span>
                </label>
                <input required value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="w-full input-base" placeholder="+94 7X XXX XXXX" />
              </div>
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Secondary Phone</label>
                <input value={formData.phone2} onChange={e => setFormData({...formData, phone2: e.target.value})} className="w-full input-base" placeholder="+94 7X XXX XXXX" />
              </div>
            </div>
          </div>

          {/* Section: Finance Contact */}
          <div>
            <h3 className="text-xs font-bold text-primary uppercase tracking-widest mb-3 pb-2 border-b border-theme-subtle flex items-center gap-2">
              <User size={14} className="text-blue-500" />
              Finance / Billing Contact
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5 col-span-2">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Contact Name</label>
                <input value={formData.financeContactName} onChange={e => setFormData({...formData, financeContactName: e.target.value})} className="w-full input-base" placeholder="Jane Smith" />
              </div>
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Email Address</label>
                <input type="email" value={formData.financeContactEmail} onChange={e => setFormData({...formData, financeContactEmail: e.target.value})} className="w-full input-base" placeholder="finance@acme.com" />
              </div>
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Phone Number</label>
                <input value={formData.financeContactPhone} onChange={e => setFormData({...formData, financeContactPhone: e.target.value})} className="w-full input-base" placeholder="+94 7X XXX XXXX" />
              </div>
            </div>
          </div>

          
          {/* Section: Additional Contacts */}
          <div className="col-span-full">
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-theme-subtle">
              <h3 className="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                <Users size={14} className="text-purple-500" />
                Additional Contacts
              </h3>
              <Button 
                type="button" 
                variant="ghost" 
                size="sm" 
                onClick={() => setFormData(f => ({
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
                          setFormData(prev => ({
                            ...prev,
                            contacts: (prev.contacts || []).map((item, idx) => idx === i ? { ...item, name: val } : item)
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
                          setFormData(prev => ({
                            ...prev,
                            contacts: (prev.contacts || []).map((item, idx) => idx === i ? { ...item, designation: val } : item)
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
                          setFormData(prev => ({
                            ...prev,
                            contacts: (prev.contacts || []).map((item, idx) => idx === i ? { ...item, phone: val } : item)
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
                          setFormData(prev => ({
                            ...prev,
                            contacts: (prev.contacts || []).map((item, idx) => idx === i ? { ...item, email: val } : item)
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
                      setFormData(prev => ({
                        ...prev,
                        contacts: (prev.contacts || []).filter((_, idx) => idx !== i)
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


          {/* Section: Bank Details */}
          <div>
            <h3 className="text-xs font-bold text-primary uppercase tracking-widest mb-3 pb-2 border-b border-theme-subtle flex items-center gap-2">
              <Building2 size={14} className="text-emerald-500" />
              Bank Account Details
            </h3>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-1.5 col-span-3 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Bank Name</label>
                <input value={formData.bankName} onChange={e => setFormData({...formData, bankName: e.target.value})} className="w-full input-base" placeholder="Commercial Bank" />
              </div>
              <div className="space-y-1.5 col-span-3 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Branch</label>
                <input value={formData.bankBranch} onChange={e => setFormData({...formData, bankBranch: e.target.value})} className="w-full input-base" placeholder="City Branch" />
              </div>
              <div className="space-y-1.5 col-span-3 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Account Number</label>
                <input value={formData.bankAccountNo} onChange={e => setFormData({...formData, bankAccountNo: e.target.value})} className="w-full input-base" placeholder="000111222333" />
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 flex items-center justify-end gap-3 border-t border-theme-subtle">
            <Button variant="ghost" type="button" onClick={onClose}>Cancel</Button>
            <Button variant="primary" type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Create Customer Account'}
            </Button>
          </div>
      </form>
    </Modal>
  )
}

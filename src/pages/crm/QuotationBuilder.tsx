import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Plus, GitBranch, Trash2, Download, Save, History, Package, ChevronDown, ChevronUp, Briefcase, User, RotateCcw, X, FileText, TrendingUp, TrendingDown, LayoutDashboard, Mail, FileDown, Printer, Wand2, LineChart, Building2, UserCheck, Users, Eye, ChevronLeft, ChevronRight, Bookmark, Landmark, CheckCircle2, XCircle, Clock, Send, AlertTriangle, Sparkles, Loader2, Percent, Coins, Lock, Unlock, Sidebar, Receipt, Calculator, Zap } from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { QuotationPrintView } from '@/components/QuotationPrintView'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { SendDocumentEmailModal } from '@/components/SendDocumentEmailModal'
import { CustomerModal } from '@/components/crm/CustomerModal'
import { QuotationTemplatesModal, QuotationTemplate } from '@/components/crm/QuotationTemplatesModal'
import { QuotationAttachmentsModal } from '@/components/crm/QuotationAttachmentsModal'
import { QuotationAttachmentsGallery } from '@/components/crm/QuotationAttachmentsGallery'
import { QuotationTermsPreset, DEFAULT_TERMS_PRESETS } from '@/components/TermsConditionsManager'
import { useLeads, useInventory, useMachiningOperations, useCustomers, useQuotations, invalidateDataCache } from '@/hooks/useData'
import { createCustomer } from '@/lib/api'
import { useTaxProfiles } from '@/hooks/useFinance'
import { useCurrencies, useTaxes } from '@/hooks/useFinance'
import { createQuotation, fetchQuotations, updateQuotation, deleteQuotation, generateQuotationDescription, fetchAllCustomerGRNs, submitQuotationForApproval, approveQuotation, rejectQuotation, requestQuotationEditApproval, approveQuotationEdit, rejectQuotationEdit, fetchNextDocumentNumber, uploadFileToStorage } from '@/lib/api'
import { formatCurrency, resolveFileUrl, getBaseQuotationNo, getNextQuotationVersionNo } from '@/lib/utils'
import { useDialog } from '@/components/ui/DialogProvider'
import { exportPdf } from '@/lib/exportPdf'
import { useSettings } from '@/contexts/SettingsContext'
import { useAuth } from '@/contexts/AuthContext'
import { printElement } from '@/lib/printElement'

function toWords(num: number): string {
  if (num === 0) return 'Zero';
  const a = ['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  const b = ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  const g = ['','Thousand','Million','Billion'];
  const makeGroup = (n: number) => {
    let str = '';
    if (n > 99) { str += a[Math.floor(n / 100)] + ' Hundred '; n %= 100; }
    if (n > 19) { str += b[Math.floor(n / 10)] + ' '; n %= 10; }
    if (n > 0) { str += a[n] + ' '; }
    return str.trim();
  };
  let result = '';
  let i = 0;
  let val = Math.floor(Math.abs(num));
  while (val > 0) {
    const chunk = val % 1000;
    if (chunk !== 0) {
      result = makeGroup(chunk) + ' ' + g[i] + ' ' + result;
    }
    val = Math.floor(val / 1000);
    i++;
  }
  return result.trim() + ' Only';
}

const tableInputClass = "w-full bg-transparent border-b border-transparent hover:border-theme-subtle focus:border-primary px-2 py-1.5 text-[12px] outline-none transition-all placeholder:text-muted/30 text-primary"
const docInputClass = "w-full bg-surface border border-theme-subtle/40 px-3 py-2 rounded-lg text-xs outline-none focus:border-rex-500/50 transition-colors disabled:text-muted disabled:cursor-default"

export const buildDefaultQuotationNo = (userPfx?: string | null, custPfx?: string | null, num: string | number = '2206') => {
  const cleanUser = (userPfx || '').trim().toUpperCase().replace(/[-_]+$/, '');
  const pfx = cleanUser ? (cleanUser.endsWith('SQ') ? cleanUser : `${cleanUser}SQ`) : 'SQ';
  const cleanCust = (custPfx || '').trim().toUpperCase().replace(/[-_]+$/, '');
  if (cleanCust) {
    return `${pfx}-${cleanCust}-${num}`;
  }
  return `${pfx}-${num}`;
};

interface MatSearchProps {
  value: string
  onChange: (val: string) => void
  onSelect: (name: string, unitPrice?: number) => void
  inventory: any[]
  className?: string
}

const MatSearchInput: React.FC<MatSearchProps> = ({ value, onChange, onSelect, inventory, className = '' }) => {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  
  const filtered = value.length > 0
    ? inventory.filter(item => (item.name || '').toLowerCase().includes(value.toLowerCase()) || (item.sku || '').toLowerCase().includes(value.toLowerCase())).slice(0, 8)
    : []

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <div ref={wrapRef} className="relative w-full">
      <input type="text" value={value} className={`${tableInputClass} ${className}`}
        onChange={e => { onChange(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)} autoComplete="off" placeholder="Material..." />
      {open && filtered.length > 0 && createPortal(
        <ul style={{ top: wrapRef.current?.getBoundingClientRect().bottom! + window.scrollY, left: wrapRef.current?.getBoundingClientRect().left! + window.scrollX, width: wrapRef.current?.getBoundingClientRect().width, minWidth: '200px' }} className="absolute z-[99999] mt-1 bg-surface border border-theme-subtle/40 shadow-glass rounded-xl py-1 max-h-48 overflow-y-auto">
          {filtered.map((item, i) => (
            <li key={i} className="px-3 py-1.5 text-xs hover:bg-surface2 cursor-pointer flex justify-between items-center"
              onMouseDown={e => { e.preventDefault(); onSelect(item.name, item.unitCost || item.price || 0); onChange(item.name); setOpen(false) }}>
              <span className="text-primary font-medium">{item.name}</span>
              {item.unitCost > 0 && <span className="text-[10px] text-muted font-mono ml-2">Rs.{item.unitCost}</span>}
            </li>
          ))}
        </ul>,
        document.body
      )}
    </div>
  )
}

interface LeadSearchProps {
  value: string
  onChange: (val: string) => void
  onSelect: (item: any) => void
  items: any[]
  clientType: 'customer' | 'lead'
  className?: string
  placeholder?: string
}

const LeadSearchInput: React.FC<LeadSearchProps> = ({ clientType, value, onChange, onSelect, items, className = '', placeholder }) => {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  
  const filtered = useMemo(() => {
    if (!value || value.trim().length === 0) return items.slice(0, 8);
    const q = value.toLowerCase();
    return items.filter(l => {
      const name = (l.name || '').toLowerCase();
      const comp = (l.company || '').toLowerCase();
      const desc = (l.description || '').toLowerCase();
      const email = (l.email || '').toLowerCase();
      const phone = (l.phone || '').toLowerCase();
      return name.includes(q) || comp.includes(q) || desc.includes(q) || email.includes(q) || phone.includes(q);
    }).slice(0, 10);
  }, [value, items]);

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <div ref={wrapRef} className="relative w-full">
      <input type="text" value={value} className={className}
        onChange={e => { onChange(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)} autoComplete="off" 
        placeholder={placeholder || (clientType === 'customer' ? 'Type to search customer (name, company)...' : 'Type to search lead (company, contact, description)...')} 
      />
      {open && filtered.length > 0 && createPortal(
        <ul style={{ top: (wrapRef.current?.getBoundingClientRect().bottom || 0) + window.scrollY, left: (wrapRef.current?.getBoundingClientRect().left || 0) + window.scrollX, width: Math.max(wrapRef.current?.getBoundingClientRect().width || 0, 360) }} className="absolute z-[99999] mt-1 bg-surface border border-theme-subtle/50 shadow-2xl rounded-xl py-1 max-h-60 overflow-y-auto">
          {filtered.map((l, i) => {
            const title = l.company || l.name;
            const subtitle = l.company && l.name ? l.name : (l.email || l.phone || '');
            const leadDesc = clientType === 'lead' ? (l.description || '') : '';
            return (
              <li key={i} className="px-3.5 py-2 text-xs hover:bg-surface2 cursor-pointer border-b border-theme-subtle/30 last:border-b-0 transition-colors"
                onMouseDown={e => { 
                  e.preventDefault(); 
                  onSelect(l); 
                  onChange(title); 
                  setOpen(false); 
                }}>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-primary font-bold text-xs truncate">{title}</span>
                  {l.status && (
                    <span className="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded bg-surface2 border border-theme-subtle text-muted shrink-0">
                      {l.status}
                    </span>
                  )}
                </div>
                {subtitle && <p className="text-[10px] text-muted truncate mt-0.5">{subtitle}</p>}
                {leadDesc && (
                  <p className="text-[10px] text-purple-600 dark:text-purple-300 italic truncate mt-1 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                    "{leadDesc}"
                  </p>
                )}
              </li>
            );
          })}
        </ul>,
        document.body
      )}
    </div>
  )
}

export interface LaserCuttingItem {
  id: number;
  material: string;
  thick: string;
  width: string;
  length: string;
  qty: number;
  settingTime: number;
  settingRate: number;
  settingCost: number;
  piercingHoles: number;
  piercingRate: number;
  piercingCost: number;
  cuttingLength: number;
  cuttingRate: number;
  cuttingCost: number;
  machineCost: number;
  overheadPct: number;
  profitPct: number;
  totalPrice: number;
}

export interface BOM {
  id: number;
  title: string;
  description?: string;
  collapsed: boolean;
  autoCollapsed?: boolean;
  manualCollapsed?: boolean;
  machiningCollapsed?: boolean;
  laserCollapsed?: boolean;
  autoMats: any[];
  manualMats: any[];
  laserCuttings?: LaserCuttingItem[];
  procState: Record<string, { estHr: string; setTime: string; quoHr: string; hrRate?: number; setTimeRate?: number; rate?: number }>;
  attachments?: any[];
  serviceChargePct?: number;
}

export const QuotationBuilder: React.FC = () => {
  const { leadId } = useParams<{ leadId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const quoteIdParam = searchParams.get('quoteId')
  const cloneIdParam = searchParams.get('cloneId')
  const serviceJobIdParam = searchParams.get('serviceJobId')
  const previewParam = searchParams.get('preview') === 'true'
  const isTemplateMode = searchParams.get('mode') === 'template'
  const editTemplateId = searchParams.get('editTemplateId')
  const templateIdParam = searchParams.get('templateId')

  const [showSaveAsTemplateModal, setShowSaveAsTemplateModal] = useState(false)
  const [templateSaveName, setTemplateSaveName] = useState('')
  const [templateSaveDesc, setTemplateSaveDesc] = useState('')
  const [isSavingTemplate, setIsSavingTemplate] = useState(false)
  const [rejectModalOpen, setRejectModalOpen] = useState(false)
  const [rejectReasonInput, setRejectReasonInput] = useState('')
  const [emailModalOpen, setEmailModalOpen] = useState(false)
  const navigate = useNavigate()
  const { showConfirm, showAlert } = useDialog()
  const [useAiPolish, setUseAiPolish] = useState(true)
  const [isGeneratingQuote, setIsGeneratingQuote] = useState(false)
  const [polishingItemId, setPolishingItemId] = useState<number | null>(null)
  const [isPolishingAll, setIsPolishingAll] = useState(false)
  
  const { data: leads, loading } = useLeads()
  const { data: customers } = useCustomers()
  const { data: inventory } = useInventory()
  const { settings } = useSettings()
  const { user, can } = useAuth()
  const isAdmin = Boolean(
    user?.role === 'admin' ||
    user?.roleName?.toLowerCase() === 'admin' ||
    user?.roleName?.toLowerCase().includes('administrator') ||
    user?.permissions?.includes('*') ||
    user?.permissions?.includes('admin')
  )
  const canApprove = (can ? can('approvals.quotations') : false) || user?.role === 'admin' || user?.role === 'manager' || user?.role === 'sales_head' || user?.role === 'crm_manager' || Boolean(user?.roleName?.toLowerCase().includes('crm'))
  const { data: currencies } = useCurrencies()
  const { data: taxes } = useTaxes()
  const [currency, setCurrency] = useState('LKR')
  const { data: taxProfiles } = useTaxProfiles()
  const [taxEnabled, setTaxEnabled] = useState(true)
  const [selectedProfileId, setSelectedProfileId] = useState<string>('tp_vat18')
  const [serviceChargePct, setServiceChargePct] = useState<number>(2.5)

  useEffect(() => {
    if (taxProfiles && taxProfiles.length > 0) {
      const currentValid = taxProfiles.some((p: any) => p.id === selectedProfileId);
      if (!currentValid) {
        const defaultProfile = taxProfiles.find((p: any) => p.id === 'tp_vat18' || p.name?.toLowerCase().includes('vat only')) ||
          taxProfiles.find((p: any) => p.id === 'tp_opt2_sscl_absorbed_vat_sep' || p.id === 'tp_vat_sscl' || p.name?.toLowerCase().includes('option 2'));
        if (defaultProfile) setSelectedProfileId(defaultProfile.id);
        else setSelectedProfileId(taxProfiles[0].id);
      }
    }
  }, [taxProfiles]);
  
  const lead = customers?.find(c => c.id === leadId) || leads?.find(l => l.id === leadId)
  
  const { data: rawOperations } = useMachiningOperations()
  const EXCEL_PROCESSES = React.useMemo(() => {
    const groups: Record<string, any[]> = {}
    if (rawOperations) {
      rawOperations.forEach((op: any) => {
        if (!groups[op.groupName]) groups[op.groupName] = []
        groups[op.groupName].push(op)
      })
    }
    return Object.keys(groups).map(k => ({ group: k, items: groups[k] }))
  }, [rawOperations])

  const initProcState = useCallback(() => {
    const init: any = {}
    const isUSD = currency === 'USD' || currency === '$';
    const exRate = Number((currencies?.find(c => c.code === currency) || {}).exchangeRate || (isUSD ? 310 : 1));
    const factor = isUSD && exRate > 0 ? (1 / exRate) : 1;
    EXCEL_PROCESSES.forEach(g => g.items.forEach(i => {
      const hr = Number((Number(i.hrRate || 0) * factor).toFixed(2));
      const st = Number((Number(i.setTimeRate || 0) * factor).toFixed(2));
      init[i.name] = { estHr: '', setTime: '', quoHr: '', hrRate: hr, setTimeRate: st, rate: hr }
    }))
    return init
  }, [EXCEL_PROCESSES, currency, currencies])


  const [savedVersions, setSavedVersions] = useState<any[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(leadId || null)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [draftId, setDraftId] = useState<string | null>(() => quoteIdParam || null)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [previewCollapsed, setPreviewCollapsed] = useState(false)
  const initialLoadedRef = useRef(false)
  const draftIdRef = useRef<string | null>(quoteIdParam || null)
  const currentIdRef = useRef<string | null>(null)
  const isAutoSavingRef = useRef(false)

  const currentQuote = useMemo(() => {
    if (!currentId && !draftId) return null;
    const targetId = currentId || draftId;
    return savedVersions.find((v: any) => v.id === targetId) || null;
  }, [currentId, draftId, savedVersions])

  const isApprovedLocked = useMemo(() => {
    if (!currentQuote) return false;
    const st = currentQuote.status || '';
    return ['Approved', 'Accepted', 'In Production', 'PO Received', 'Pending Edit Approval'].includes(st);
  }, [currentQuote]);

  const isApproved = useMemo(() => {
    if (isTemplateMode) return true;
    if (!currentQuote) return false;
    const st = currentQuote.status || '';
    return ['Approved', 'Accepted', 'In Production', 'PO Received', 'Without PO'].includes(st);
  }, [isTemplateMode, currentQuote]);

  const [showRequestEditModal, setShowRequestEditModal] = useState(false);
  const [editReasonInput, setEditReasonInput] = useState('');
  const [isSubmittingEditRequest, setIsSubmittingEditRequest] = useState(false);
  const [isCreatingVersion, setIsCreatingVersion] = useState(false);
  const [linkedServiceJob, setLinkedServiceJob] = useState<any>(null);
  const serviceJobLoadedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!serviceJobIdParam || serviceJobLoadedRef.current === serviceJobIdParam) return;
    serviceJobLoadedRef.current = serviceJobIdParam;
    fetch(`${import.meta.env.VITE_API_URL || '/api'}/production/service-jobs/${encodeURIComponent(serviceJobIdParam)}`)
      .then(res => res.ok ? res.json() : null)
      .then(job => {
        if (!job || job.error) return;
        setLinkedServiceJob(job);
        if (quoteIdParam || cloneIdParam) return;

        if (job.customerId) setSelectedLeadId(job.customerId);
        if (job.customerCompany || job.customerName) {
          setCustomerName(job.customerCompany || job.customerName);
        }
        if (job.contactPerson || job.customerName) {
          setAttention(job.contactPerson || job.customerName);
        }
        setSubject(`Service & Repair Quotation - ${job.itemName || 'Equipment'} (SRN: ${job.jobNo})`);

        let parts: any[] = [];
        let ops: any[] = [];
        try { parts = typeof job.requiredParts === 'string' ? JSON.parse(job.requiredParts) : (job.requiredParts || []); } catch {}
        try { ops = typeof job.requiredOperations === 'string' ? JSON.parse(job.requiredOperations) : (job.requiredOperations || []); } catch {}

        const builtItems: { id: number; desc: string; qty: number; unitPrice: number; note: string }[] = [];
        const baseTs = Date.now();
        parts.forEach((p: any, idx: number) => {
          const qty = Number(p.qty || 1);
          const unitPrice = Number(p.unitPrice || (p.total && qty ? Number(p.total) / qty : 0));
          builtItems.push({
            id: baseTs + idx + 1,
            desc: `Replacement Part: ${p.name || 'Component'}${p.partNo ? ` (P/N: ${p.partNo})` : ''}`,
            qty,
            unitPrice,
            note: ''
          });
        });
        ops.forEach((op: any, idx: number) => {
          const qty = Number(op.estimatedHours || 1);
          const unitPrice = Number(op.hourlyRate || (op.total && qty ? Number(op.total) / qty : 0));
          builtItems.push({
            id: baseTs + 100 + idx + 1,
            desc: `Machining / Labor: ${op.operationName || 'Operation'}${op.machineName ? ` [${op.machineName}]` : ''}`,
            qty,
            unitPrice,
            note: ''
          });
        });

        if (builtItems.length === 0) {
          const jobItems = Array.isArray(job.items) && job.items.length > 0
            ? job.items
            : [{ itemName: job.itemName, modelNo: job.modelNo, serialNo: job.serialNo, qty: 1, findings: job.findings }];
          const fallbackCost = Number(job.estimatedRepairCost || 0) > 0
            ? Number(job.estimatedRepairCost)
            : Number(job.inspectionFee || 0);
          jobItems.forEach((it: any, idx: number) => {
            const descParts = [
              `Overhaul & Repair of ${it.itemName || 'Equipment'}`,
              it.modelNo ? `Model: ${it.modelNo}` : '',
              it.serialNo ? `S/N: ${it.serialNo}` : '',
              it.findings ? `Findings: ${it.findings}` : ''
            ].filter(Boolean);
            builtItems.push({
              id: baseTs + idx + 1,
              desc: descParts.join(' | '),
              qty: Number(it.qty || 1),
              unitPrice: idx === 0 ? fallbackCost : 0,
              note: ''
            });
          });
        }

        if (builtItems.length > 0) {
          setCustItems(builtItems);
          setJobItems(builtItems.map((it, idx) => ({ id: baseTs + 500 + idx, text: it.desc })));
        }
      })
      .catch(() => {});
  }, [serviceJobIdParam, quoteIdParam, cloneIdParam]);

  const loadVersions = useCallback(async () => {
      try {
        let targetQuote: any = null;
        const targetParamId = quoteIdParam || cloneIdParam;
        if (targetParamId && !initialLoadedRef.current) {
          try {
            const singleRes = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/quotations/single/${targetParamId}`);
            if (singleRes.ok) {
              targetQuote = await singleRes.json();
            }
          } catch (e) {
            console.error('Failed to fetch quote by id:', e);
          }
        }

        const effectiveLeadId = targetQuote?.leadId || leadId || selectedLeadId;
        let data: any[] = [];
        if (effectiveLeadId && effectiveLeadId !== 'WALK-IN') {
          const raw = await fetchQuotations(effectiveLeadId);
          data = (raw || []).filter((q: any) => !q.deletedAt);
          setSavedVersions(data);
        }

        // Auto-load if quoteId is in URL (only on initial load so it doesn't overwrite user edits)
        if (targetParamId && !initialLoadedRef.current) {
          const target = targetQuote || data.find((v: any) => v.id === targetParamId || v.quotationNo === targetParamId) || allQuotations.find((v: any) => v.id === targetParamId || v.quotationNo === targetParamId);
          if (target) {
            initialLoadedRef.current = true;
            const snap = typeof target.data === 'string' ? JSON.parse(target.data) : target.data;
            restoreSnapshot(snap, target);
            if (cloneIdParam) {
              // Cloning: treat as brand new quotation with next sequential number
              setCurrentId(null);
              currentIdRef.current = null;
              setDraftId(null);
              draftIdRef.current = null;
              fetchNextDocumentNumber('quotation', { userPrefix: user?.prefix || '', reserve: false })
                .then((seqRes: any) => {
                  if (seqRes?.formattedNumber) {
                    setQuotationNo(seqRes.formattedNumber);
                  } else {
                    setQuotationNo(buildDefaultQuotationNo(user?.prefix));
                  }
                })
                .catch(() => {
                  setQuotationNo(buildDefaultQuotationNo(user?.prefix));
                });
            } else if (target.type === 'draft') {
              setDraftId(target.id);
              draftIdRef.current = target.id;
              setCurrentId(null);
              currentIdRef.current = null;
            } else {
              setCurrentId(target.id);
              currentIdRef.current = target.id;
              setDraftId(null);
              draftIdRef.current = null;
            }
            if (target.leadId) {
              setSelectedLeadId(target.leadId);
            }
            if (previewParam) {
              setShowPreview(true);
            }
          }
        } else if (!quoteIdParam && !initialLoadedRef.current && data.length > 0) {
          // If customer already has an active draft, connect to it to avoid duplicate repeating drafts
          const existingDraft = data.find((v: any) => v.type === 'draft');
          if (existingDraft) {
            initialLoadedRef.current = true;
            setDraftId(existingDraft.id);
            draftIdRef.current = existingDraft.id;
            try {
              const snap = typeof existingDraft.data === 'string' ? JSON.parse(existingDraft.data) : existingDraft.data;
              restoreSnapshot(snap, existingDraft);
            } catch(e) {}
          }
        }
      } catch (err) {
        console.error(err);
      }
    }, [leadId, quoteIdParam, previewParam, selectedLeadId])

  useEffect(() => { loadVersions() }, [loadVersions])

  // --- Document Details ---
  const [docNo, setDocNo] = useState('FO/PD/02')
  const [issueNo, setIssueNo] = useState('01')
  const [issueDate, setIssueDate] = useState('March 04, 2026')
  const [quoDate, setQuoDate] = useState(new Date().toISOString().split('T')[0])
  const [vatNo, setVatNo] = useState(lead?.vat || '')
  const [tinNo, setTinNo] = useState(lead?.tin || lead?.brNumber || '')
  const [customerAddress, setCustomerAddress] = useState(() => {
    if (lead?.address) return lead.address;
    if (lead?.customerId && customers) {
      const c = customers.find((cust: any) => cust.id === lead.customerId);
      if (c?.address) return c.address;
    }
    return '';
  })
  const { data: allQuotations = [] } = useQuotations();
  const [linkedProductQuoteNo, setLinkedProductQuoteNo] = useState('')
  const [linkedProductQuoteId, setLinkedProductQuoteId] = useState('')
  const [quotationNo, setQuotationNo] = useState('')
  const [jobQty, setJobQty] = useState('1')
  const [attention, setAttention] = useState('')
  const [subject, setSubject] = useState('To machining parts as per given sample')
  const [customerName, setCustomerName] = useState('')
  const [clientType, setClientType] = useState<'customer' | 'lead'>(leadId ? 'lead' : 'customer')
  const [showAddCustomer, setShowAddCustomer] = useState(false)
  const [allGrns, setAllGrns] = useState<any[]>([]);
  
  useEffect(() => {
    fetchAllCustomerGRNs().then(setAllGrns).catch(() => {});
  }, []);
  
  const leadGrns = allGrns.filter(g => g.leadId === selectedLeadId || g.customerId === selectedLeadId);

  const selectedLead = useMemo(() => {
    return leads?.find((l: any) => l.id === selectedLeadId) || null;
  }, [leads, selectedLeadId]);

  const selectedCustomer = useMemo(() => {
    if (clientType === 'customer') {
      return customers?.find((c: any) => c.id === selectedLeadId) || null;
    }
    if (selectedLead?.customerId) {
      return customers?.find((c: any) => c.id === selectedLead.customerId) || null;
    }
    return null;
  }, [customers, selectedLeadId, clientType, selectedLead]);

  const currentEntity = selectedCustomer || selectedLead;

  const availableProductQuotes = useMemo(() => {
    if (!allQuotations || !allQuotations.length) return [];
    return allQuotations.filter((q: any) => {
      const isProd = q.type === 'product' || q.type === 'product_draft' || q.data?.isProductQuotation || q.data?.quotationCategory === 'product';
      if (!isProd) return false;
      if (quotationNo && q.quotationNo === quotationNo) return false;
      const matchLead = selectedLeadId && (q.leadId === selectedLeadId || q.customerId === selectedLeadId);
      const matchCustomer = selectedCustomer?.id && (q.leadId === selectedCustomer.id || q.customerId === selectedCustomer.id || q.data?.selectedCustomerId === selectedCustomer.id);
      const matchCustName = (customerName && q.customerName && q.customerName.toLowerCase().trim() === customerName.toLowerCase().trim()) ||
                            (currentEntity?.company && q.customerCompany && q.customerCompany.toLowerCase().trim() === currentEntity.company.toLowerCase().trim());
      return matchLead || matchCustomer || matchCustName;
    });
  }, [allQuotations, selectedLeadId, selectedCustomer, customerName, currentEntity, quotationNo]);

  // Aggregate all contacts from Customer (Primary, Finance, Additional contacts) and Lead
  const availableContacts = useMemo(() => {
    const list: Array<{ name: string; designation?: string; phone?: string; email?: string; roleTag: string }> = [];
    const seenNames = new Set<string>();

    const addContact = (name: string, designation?: string, phone?: string, email?: string, roleTag = '') => {
      const trimmed = (name || '').trim();
      if (!trimmed || seenNames.has(trimmed.toLowerCase())) return;
      seenNames.add(trimmed.toLowerCase());
      list.push({ name: trimmed, designation, phone, email, roleTag });
    };

    if (selectedCustomer) {
      if (selectedCustomer.name) {
        addContact(selectedCustomer.name, selectedCustomer.designation, selectedCustomer.phone, selectedCustomer.email, 'Primary');
      }
      if (selectedCustomer.financeContact) {
        addContact(selectedCustomer.financeContact, 'Finance', selectedCustomer.financePhone, selectedCustomer.financeEmail, 'Finance');
      }
      let custContacts: any[] = [];
      try {
        custContacts = typeof selectedCustomer.contacts === 'string' 
          ? JSON.parse(selectedCustomer.contacts) 
          : (selectedCustomer.contacts || []);
      } catch (e) { custContacts = []; }
      if (Array.isArray(custContacts)) {
        for (const c of custContacts) {
          if (c && c.name) {
            addContact(c.name, c.designation, c.phone, c.email, c.isPrimary ? 'Primary' : (c.designation || 'Additional'));
          }
        }
      }
    }

    if (selectedLead) {
      if (selectedLead.name) {
        addContact(selectedLead.name, selectedLead.designation, selectedLead.phone, selectedLead.email, 'Lead Contact');
      }
      let leadContacts: any[] = [];
      try {
        leadContacts = typeof selectedLead.contacts === 'string'
          ? JSON.parse(selectedLead.contacts)
          : (selectedLead.contacts || []);
      } catch (e) { leadContacts = []; }
      if (Array.isArray(leadContacts)) {
        for (const c of leadContacts) {
          if (c && c.name) {
            addContact(c.name, c.designation, c.phone, c.email, c.designation || 'Additional');
          }
        }
      }
    }

    return list;
  }, [selectedCustomer, selectedLead]);

  const handleCurrencyChange = (newCurrencyCode: string) => {
     if (newCurrencyCode === currency) return;
     const oldCur = (currencies && currencies.length > 0 ? currencies.find(c => c.code === currency) : null) || { exchangeRate: currency === 'USD' ? 310 : 1 };
     const newCur = (currencies && currencies.length > 0 ? currencies.find(c => c.code === newCurrencyCode) : null) || { exchangeRate: newCurrencyCode === 'USD' ? 310 : 1 };

     const oldRate = Number(oldCur.exchangeRate) || (currency === 'USD' ? 310 : 1);
     const newRate = Number(newCur.exchangeRate) || (newCurrencyCode === 'USD' ? 310 : 1);
     const factor = oldRate / newRate;
     
     setCustItems(items => items.map(i => ({
        ...i,
        unitPrice: Number((Number(i.unitPrice || 0) * factor).toFixed(2))
     })));

     setBoms(prevBoms => prevBoms.map(b => ({
       ...b,
       autoMats: (b.autoMats || []).map((m: any) => ({
         ...m,
         unitPrice: Number((Number(m.unitPrice || 0) * factor).toFixed(4)),
         platePrice: Number((Number(m.platePrice || 0) * factor).toFixed(2)),
         shaftPrice: Number((Number(m.shaftPrice || 0) * factor).toFixed(2)),
       })),
       manualMats: (b.manualMats || []).map((m: any) => ({
         ...m,
         unitPrice: Number((Number(m.unitPrice || 0) * factor).toFixed(4)),
       })),
       procState: b.procState ? Object.fromEntries(
         Object.entries(b.procState).map(([k, v]: [string, any]) => [
           k,
           {
             ...v,
             hrRate: v.hrRate !== undefined ? Number((Number(v.hrRate || 0) * factor).toFixed(2)) : v.hrRate,
             setTimeRate: v.setTimeRate !== undefined ? Number((Number(v.setTimeRate || 0) * factor).toFixed(2)) : v.setTimeRate
           }
         ])
       ) : b.procState
     })));

     setCurrency(newCurrencyCode);
  };

  const handleSelectLeadOrCustomer = (item: any) => {
    if (!item) return;
    const itemId = item.id || item;
    setSelectedLeadId(itemId);

    // If not currently working on an existing finalized quote, check if this customer has an active draft to resume
    if (!currentIdRef.current && !quoteIdParam) {
      fetchQuotations(itemId).then((custQuotes) => {
        const existingDraft = (custQuotes || []).find((q: any) => q.type === 'draft');
        if (existingDraft) {
          setDraftId(existingDraft.id);
          draftIdRef.current = existingDraft.id;
        }
      }).catch(() => {});
    }

    if (clientType === 'customer') {
      const cust = customers?.find((c: any) => c.id === itemId) || item;
      setCustomerName(cust.company || cust.name || '');
      setCustomerAddress(cust.address || '');
      if (cust.name) {
        setAttention(cust.name);
      }
      setVatNo(cust.vat || '');
      setTinNo(cust.tin || cust.brNumber || '');
      if (cust.paymentTerms) {
        setCustTerms(cust.paymentTerms);
      } else if (!custTerms) {
        let terms = '';
        if (cust.requiresAdvance) terms = 'Advance required. ';
        if (cust.creditDays > 0) terms += `${cust.creditDays} days credit.`;
        if (terms.trim()) setCustTerms(terms.trim());
      }
      if (cust.deliveryTerms) setCustDelivery(cust.deliveryTerms);
      if (!currentIdRef.current && !quoteIdParam) {
        if (cust.isForeign || cust.currency === 'USD') {
          handleCurrencyChange('USD');
        } else if (currency === 'USD') {
          handleCurrencyChange('LKR');
        }
      }

      fetchNextDocumentNumber('quotation', {
        userPrefix: user?.prefix,
        customerPrefix: cust.prefix,
        reserve: false
      }).then(res => {
        if (res?.formattedNumber) setQuotationNo(res.formattedNumber);
        else setQuotationNo(buildDefaultQuotationNo(user?.prefix, cust.prefix));
      }).catch(() => {
        setQuotationNo(buildDefaultQuotationNo(user?.prefix, cust.prefix));
      });
    } else {
      const leadItem = leads?.find((l: any) => l.id === itemId) || item;
      setCustomerName(leadItem.company || leadItem.name || '');
      if (leadItem.name) {
        setAttention(leadItem.name);
      }

      let cust = null;
      if (leadItem.customerId) cust = customers?.find((c: any) => c.id === leadItem.customerId);

      if (cust) {
        setCustomerAddress(cust.address || leadItem.address || '');
        setVatNo(cust.vat || leadItem.vat || '');
        setTinNo(cust.tin || cust.brNumber || leadItem.tin || leadItem.brNumber || '');
        if (cust.paymentTerms) {
          setCustTerms(cust.paymentTerms);
        } else if (!custTerms) {
          let terms = '';
          if (cust.requiresAdvance) terms = 'Advance required. ';
          if (cust.creditDays > 0) terms += `${cust.creditDays} days credit.`;
          if (terms.trim()) setCustTerms(terms.trim());
        }
        if (cust.deliveryTerms) setCustDelivery(cust.deliveryTerms);
      if (!currentIdRef.current && !quoteIdParam) {
        if (cust.isForeign || cust.currency === 'USD') {
          handleCurrencyChange('USD');
        } else if (currency === 'USD') {
          handleCurrencyChange('LKR');
        }
      }

        fetchNextDocumentNumber('quotation', {
          userPrefix: user?.prefix,
          customerPrefix: cust.prefix,
          reserve: false
        }).then(res => {
          if (res?.formattedNumber) setQuotationNo(res.formattedNumber);
          else setQuotationNo(buildDefaultQuotationNo(user?.prefix, cust.prefix));
        }).catch(() => {
          setQuotationNo(buildDefaultQuotationNo(user?.prefix, cust.prefix));
        });
      } else {
        setCustomerAddress(leadItem.address || '');
        setVatNo(leadItem.vat || '');
        setTinNo(leadItem.tin || leadItem.brNumber || '');
        fetchNextDocumentNumber('quotation', {
          userPrefix: user?.prefix,
          reserve: false
        }).then(res => {
          if (res?.formattedNumber) setQuotationNo(res.formattedNumber);
          else setQuotationNo(buildDefaultQuotationNo(user?.prefix));
        }).catch(() => {
          setQuotationNo(buildDefaultQuotationNo(user?.prefix));
        });
      }
    }
  };

  const leadInitRef = useRef<string | null>(null);

  useEffect(() => {
     if (leadId && lead) {
        if (leadInitRef.current === leadId) return;
        leadInitRef.current = leadId;
        const isCust = leadId.startsWith('CUST-') || customers?.some(c => c.id === leadId);
        const linkedCust = !isCust && lead.customerId ? customers?.find(c => c.id === lead.customerId) : null;
        setClientType(isCust ? 'customer' : 'lead');
        setCustomerName(lead.company || lead.name || linkedCust?.company || linkedCust?.name || '');
        setCustomerAddress(lead.address || linkedCust?.address || '');
        setSelectedLeadId(lead.id);
        if (!attention && (lead.name || linkedCust?.name)) setAttention(lead.name || linkedCust?.name || '');
        if (lead.vat || linkedCust?.vat) setVatNo(lead.vat || linkedCust?.vat || '');
        if (lead.tin || linkedCust?.tin || lead.brNumber || linkedCust?.brNumber) setTinNo(lead.tin || linkedCust?.tin || lead.brNumber || linkedCust?.brNumber || '');
        if (linkedCust) {
          if (linkedCust.paymentTerms) setCustTerms(linkedCust.paymentTerms);
          if (linkedCust.deliveryTerms) setCustDelivery(linkedCust.deliveryTerms);
        }
        if (!quoteIdParam && !quotationNo) {
          const cust = isCust ? customers?.find(c => c.id === leadId) || lead : (linkedCust || null);
          fetchNextDocumentNumber('quotation', {
            userPrefix: user?.prefix,
            customerPrefix: cust?.prefix,
            reserve: false
          }).then(res => {
            if (res?.formattedNumber) setQuotationNo(res.formattedNumber);
            else setQuotationNo(buildDefaultQuotationNo(user?.prefix, cust?.prefix));
          }).catch(() => {
            setQuotationNo(buildDefaultQuotationNo(user?.prefix, cust?.prefix));
          });
        }
     } else if (!quoteIdParam && !quotationNo) {
        fetchNextDocumentNumber('quotation', {
          userPrefix: user?.prefix,
          reserve: false
        }).then(res => {
          if (res?.formattedNumber) setQuotationNo(res.formattedNumber);
          else setQuotationNo(buildDefaultQuotationNo(user?.prefix));
        }).catch(() => {
          setQuotationNo(buildDefaultQuotationNo(user?.prefix));
        });
     }
  }, [leadId, lead, customers, quoteIdParam, quotationNo, user?.prefix]);

  // --- Job Items / Description ---
  const [attachments, setAttachments] = useState<any[]>([]);
  const [previewAttachment, setPreviewAttachment] = useState<any | null>(null);
  const [isAttachmentPreviewOpen, setIsAttachmentPreviewOpen] = useState(false);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach(file => {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        if (ev.target?.result) {
          const rawDataUri = ev.target.result as string;
          const attId = Date.now() + Math.random();
          setAttachments(prev => [...prev, { id: attId, name: file.name, dataUrl: rawDataUri, type: file.type }]);

          const uploaded = await uploadFileToStorage(rawDataUri, file.name, 'quotations');
          if (uploaded && uploaded.url) {
            setAttachments(prev => prev.map(a => a.id === attId ? { ...a, dataUrl: uploaded.url } : a));
          }
        }
      };
      reader.readAsDataURL(file);
    });
  }

  const [jobItems, setJobItems] = useState<{ id: number; text: string }[]>([{ id: Date.now(), text: '' }])
  const addJobItem = () => setJobItems(p => [...p, { id: Date.now(), text: '' }])
  const updateJobItem = (id: number, text: string) => setJobItems(p => p.map(i => i.id === id ? { ...i, text } : i))
  const removeJobItem = (id: number) => setJobItems(p => p.filter(i => i.id !== id))

  // --- BOMs ---
  const [boms, setBoms] = useState<BOM[]>([])

  
  const handleBomFileUpload = (bomId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach(file => {
      const reader = new FileReader();
      reader.onload = (ev) => {
         if (ev.target?.result) {
            setBoms(prev => prev.map(b => b.id === bomId ? { ...b, attachments: [...(b.attachments || []), { id: Date.now() + Math.random(), name: file.name, dataUrl: ev.target?.result as string, type: file.type }] } : b));
         }
      }
      reader.readAsDataURL(file);
    });
  }

  const addBOM = () => {
    setBoms(prev => [...prev, {
      id: Date.now(),
      title: `BOM Part ${prev.length + 1}`,
      collapsed: false,
      autoMats: [],
      manualMats: [],
      procState: initProcState(),
      serviceChargePct: 2.5
    }])
  }
  
  const updateBOM = (id: number, updates: Partial<BOM>) => {
    setBoms(prev => prev.map(b => b.id === id ? { ...b, ...updates } : b))
  }
  
  const removeBOM = (id: number) => {
    setBoms(prev => prev.filter(b => b.id !== id))
  }

  const addAutoMat = (bomId: number) => {
    setBoms(prev => prev.map(b => {
      if (b.id !== bomId) return b;
      return {
        ...b,
        autoMats: [...b.autoMats, { id: Date.now(), material: '', width: '', length: '', supplier: '', thick: '', dia: '', qty: 1, unitPrice: 0, platePrice: 0, shaftPrice: 0 }]
      }
    }))
  }

  const updateAutoMat = (bomId: number, matId: number, field: string, val: any) => {
    setBoms(prev => prev.map(b => {
      if (b.id !== bomId) return b;
      const newAutoMats = b.autoMats.map(m => {
        if (m.id !== matId) return m;
        const nm = { ...m, [field]: val }
        const matName = (nm.material || '').toLowerCase()
        const isRod = matName.includes('rod') || matName.includes('shaft') || Boolean(nm.dia)
        
        const qty = Number(nm.qty) || 0
        const up = Number(nm.unitPrice) || 0
        
        // Direct calculation: QTY x Unit Price = Total Price
        const price = Number((qty * up).toFixed(2))
        
        nm.shaftPrice = isRod ? price : 0
        nm.platePrice = !isRod ? price : 0
        return nm
      })
      return { ...b, autoMats: newAutoMats }
    }))
  }

  const removeAutoMat = (bomId: number, matId: number) => {
    setBoms(prev => prev.map(b => {
      if (b.id !== bomId) return b;
      return { ...b, autoMats: b.autoMats.filter(m => m.id !== matId) }
    }))
  }

  const [laserModal, setLaserModal] = useState<{
    bomId: number;
    editingId?: number;
    material: string;
    thick: string;
    width: string;
    length: string;
    qty: number;
    settingTime: number;
    settingRate: number;
    piercingHoles: number;
    piercingRate: number;
    cuttingLength: number;
    cuttingRate: number;
    overheadPct: number;
    profitPct: number;
  } | null>(null)

  const openLaserModal = (bomId: number, mat?: any, existing?: LaserCuttingItem) => {
    if (existing) {
      setLaserModal({
        bomId,
        editingId: existing.id,
        material: existing.material || '',
        thick: existing.thick || '1',
        width: existing.width || '',
        length: existing.length || '',
        qty: Number(existing.qty || 1),
        settingTime: Number(existing.settingTime || 0),
        settingRate: Number(existing.settingRate || 0),
        piercingHoles: Number(existing.piercingHoles || 0),
        piercingRate: Number(existing.piercingRate || 0),
        cuttingLength: Number(existing.cuttingLength || 0),
        cuttingRate: Number(existing.cuttingRate || 0),
        overheadPct: Number(existing.overheadPct ?? 20),
        profitPct: Number(existing.profitPct ?? 20),
      })
      return
    }
    const thickVal = String(mat?.thick || '1').replace(/[^0-9.]/g, '') || '1'
    setLaserModal({
      bomId,
      material: mat?.material || 'Mild Steel',
      thick: thickVal,
      width: String(mat?.width || ''),
      length: String(mat?.length || ''),
      qty: Number(mat?.qty || 1),
      settingTime: 0.5,
      settingRate: 400,
      piercingHoles: 1,
      piercingRate: 2,
      cuttingLength: 300,
      cuttingRate: 0.3,
      overheadPct: 20,
      profitPct: 20,
    })
  }

  const saveLaserItem = (e: React.FormEvent) => {
    e.preventDefault()
    if (!laserModal) return
    const settingCost = Number(laserModal.settingTime || 0) * Number(laserModal.settingRate || 0)
    const piercingCost = Number(laserModal.piercingHoles || 0) * Number(laserModal.piercingRate || 0)
    const cuttingCost = Number(laserModal.cuttingLength || 0) * Number(laserModal.cuttingRate || 0)
    const machineCost = settingCost + piercingCost + cuttingCost
    const withOverhead = machineCost * (1 + Number(laserModal.overheadPct || 0) / 100)
    const totalPrice = Number((withOverhead * (1 + Number(laserModal.profitPct || 0) / 100)).toFixed(2))

    const newItem: LaserCuttingItem = {
      id: laserModal.editingId || Date.now(),
      material: laserModal.material || 'Mild Steel',
      thick: laserModal.thick || '1',
      width: laserModal.width || '',
      length: laserModal.length || '',
      qty: Number(laserModal.qty || 1),
      settingTime: Number(laserModal.settingTime || 0),
      settingRate: Number(laserModal.settingRate || 0),
      settingCost: Number(settingCost.toFixed(2)),
      piercingHoles: Number(laserModal.piercingHoles || 0),
      piercingRate: Number(laserModal.piercingRate || 0),
      piercingCost: Number(piercingCost.toFixed(2)),
      cuttingLength: Number(laserModal.cuttingLength || 0),
      cuttingRate: Number(laserModal.cuttingRate || 0),
      cuttingCost: Number(cuttingCost.toFixed(2)),
      machineCost: Number(machineCost.toFixed(2)),
      overheadPct: Number(laserModal.overheadPct || 0),
      profitPct: Number(laserModal.profitPct || 0),
      totalPrice,
    }

    setBoms(prev => prev.map(b => {
      if (b.id !== laserModal.bomId) return b
      const list = b.laserCuttings || []
      const nextList = laserModal.editingId
        ? list.map(it => it.id === laserModal.editingId ? newItem : it)
        : [...list, newItem]
      return { ...b, laserCuttings: nextList }
    }))
    setLaserModal(null)
  }

  const removeLaserItem = (bomId: number, laserId: number) => {
    setBoms(prev => prev.map(b => {
      if (b.id !== bomId) return b
      return { ...b, laserCuttings: (b.laserCuttings || []).filter(l => l.id !== laserId) }
    }))
  }

  const addManualMat = (bomId: number) => {
    setBoms(prev => prev.map(b => {
      if (b.id !== bomId) return b;
      return {
        ...b,
        manualMats: [...b.manualMats, { id: Date.now(), material: '', supplier: '', priceMode: '-', qty: 1, unitPrice: 0 }]
      }
    }))
  }

  const updateManualMat = (bomId: number, matId: number, f: string, v: any) => {
    setBoms(prev => prev.map(b => {
      if (b.id !== bomId) return b;
      return { ...b, manualMats: b.manualMats.map(m => m.id === matId ? { ...m, [f]: v } : m) }
    }))
  }

  const removeManualMat = (bomId: number, matId: number) => {
    setBoms(prev => prev.map(b => {
      if (b.id !== bomId) return b;
      return { ...b, manualMats: b.manualMats.filter(m => m.id !== matId) }
    }))
  }

  const handleProcChange = (bomId: number, name: string, f: string, v: string) => {
    setBoms(prev => prev.map(b => {
      if (b.id !== bomId) return b;
      return {
        ...b,
        procState: {
          ...b.procState,
          [name]: { ...b.procState[name], [f]: v }
        }
      }
    }))
  }

  // --- Customer Quotation Items ---
  const [custItems, setCustItems] = useState<{ id: number; desc: string; qty: number; unitPrice: number; note: string }[]>([
    { id: Date.now(), desc: '', qty: 1, unitPrice: 0, note: '' }
  ])
  const addCustItem = () => setCustItems(p => [...p, { id: Date.now(), desc: '', qty: 1, unitPrice: 0, note: '' }])
  const updateCustItem = (id: number, f: string, v: any) => setCustItems(p => p.map(i => i.id === id ? { ...i, [f]: v } : i))
  const removeCustItem = (id: number) => setCustItems(p => p.filter(i => i.id !== id))
  
  const [custTerms, setCustTerms] = useState('')
  const [custValidity, setCustValidity] = useState('30 Days')
  const [custDelivery, setCustDelivery] = useState('')
  const [custDiscount, setCustDiscount] = useState<number | string>(0)
  const [custDiscountType, setCustDiscountType] = useState<'percent' | 'amount'>('percent')
  const [custDiscountAmount, setCustDiscountAmount] = useState<number | string>(0)

  // Quotation Terms & Conditions Presets (loaded from Settings)
  const termsPresets = useMemo<QuotationTermsPreset[]>(() => {
    if (settings?.quotation_terms_presets) {
      try {
        const parsed = JSON.parse(settings.quotation_terms_presets);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {
        console.error('Error parsing quotation_terms_presets', e);
      }
    }
    return DEFAULT_TERMS_PRESETS;
  }, [settings?.quotation_terms_presets]);

  const [selectedTermsPresetId, setSelectedTermsPresetId] = useState<string>('');

  const handleSelectTermsPreset = (presetId: string) => {
    setSelectedTermsPresetId(presetId);
    if (!presetId) return;
    const preset = termsPresets.find(p => p.id === presetId);
    if (preset) {
      if (preset.paymentTerms) setCustTerms(preset.paymentTerms);
      if (preset.validity) setCustValidity(preset.validity);
      if (preset.delivery) setCustDelivery(preset.delivery);
    }
  };

  // Auto-select default preset if terms are blank
  useEffect(() => {
    if (!custTerms && termsPresets.length > 0) {
      const def = termsPresets.find(p => p.isDefault) || termsPresets[0];
      if (def) {
        setSelectedTermsPresetId(def.id);
        if (def.paymentTerms) setCustTerms(def.paymentTerms);
        if (def.validity) setCustValidity(def.validity);
        if (def.delivery) setCustDelivery(def.delivery);
      }
    }
  }, [termsPresets]);

  // Keep dropdown in sync if terms match an existing preset
  useEffect(() => {
    if (custTerms && termsPresets.length > 0) {
      const matched = termsPresets.find(p => p.paymentTerms.trim().toLowerCase() === custTerms.trim().toLowerCase());
      if (matched && matched.id !== selectedTermsPresetId) {
        setSelectedTermsPresetId(matched.id);
      }
    }
  }, [custTerms, termsPresets]);

  // Quotation Bank Details (loaded from Settings)
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [bankDetailId, setBankDetailId] = useState<string>('');
  const selectedBank = useMemo(() => {
    if (bankDetailId === 'none') return null;
    return bankAccounts.find(b => b.id === bankDetailId) || null;
  }, [bankDetailId, bankAccounts]);

  useEffect(() => {
    let banks: any[] = [];
    if (settings?.company_bank_details) {
      try {
        const parsed = typeof settings.company_bank_details === 'string'
          ? JSON.parse(settings.company_bank_details)
          : settings.company_bank_details;
        if (Array.isArray(parsed) && parsed.length > 0) banks = parsed;
      } catch (e) {}
    }
    if (banks.length === 0) {
      banks = [
        { id: 'bank_hnb', bankName: 'Hatton National Bank', branchName: 'Negombo', accountName: 'Rex Industries (Pvt) Ltd', accountNumber: '011010078028', swiftCode: 'HNBLLKLX', isDefault: true }
      ];
    }
    setBankAccounts(banks);
    if (!bankDetailId) {
      const def = banks.find((b: any) => b.isDefault) || banks[0];
      if (def) setBankDetailId(def.id);
    }
  }, [settings?.company_bank_details]);

  // --- Calculations ---
  
  const getBomLaserTotal = (b: BOM) => (b.laserCuttings || []).reduce((s, l) => s + Number(l.totalPrice || 0), 0);

  let totalMaterialCost = 0;
  let totalMachiningCost = 0;
  let totalLaserCost = 0;
  let totalServiceChargeAmt = 0;

  boms.forEach(b => {
    const autoMatTotal = b.autoMats.reduce((s, m) => s + Number(m.platePrice) + Number(m.shaftPrice), 0)
    const manualMatTotal = b.manualMats.reduce((s, m) => s + Number(m.qty) * Number(m.unitPrice), 0)
    totalMaterialCost += (autoMatTotal + manualMatTotal)
    
    let bomMach = 0;
    if (b.procState) {
      bomMach = Object.values(b.procState).reduce((s, p) => s + (Number(p.quoHr || 0) * Number(p.hrRate || p.rate || 0)) + (Number(p.setTime || 0) * Number(p.setTimeRate || 0)), 0)
      totalMachiningCost += bomMach
    }
    const bomLaser = getBomLaserTotal(b);
    totalLaserCost += bomLaser;
    const bomScPct = b.serviceChargePct !== undefined ? Number(b.serviceChargePct) : 2.5;
    totalServiceChargeAmt += Math.round((autoMatTotal + manualMatTotal + bomMach) * (Math.max(0, bomScPct) / 100) * 100) / 100;
  })

  const baseJobCost = totalMaterialCost + totalMachiningCost + totalLaserCost
  const jobTotalCost = baseJobCost + totalServiceChargeAmt
  const custSubtotal = custItems.reduce((s, i) => s + Number(i.qty) * Number(i.unitPrice), 0)
  const custDiscountAmt = custDiscountType === 'amount'
    ? Math.min(custSubtotal, Math.max(0, Number(custDiscountAmount) || 0))
    : custSubtotal * (Math.max(0, Number(custDiscount) || 0) / 100)
  const custTotal = Math.max(0, custSubtotal - custDiscountAmt)
  const userMaxDiscountPct = Number(
    (user as any)?.maxDiscountPct ??
      (['admin', 'superadmin'].includes(String(user?.role || '').toLowerCase()) ? 100 : 10)
  )
  const effectiveDiscountPct = custSubtotal > 0 ? (custDiscountAmt / custSubtotal) * 100 : (Number(custDiscount) || 0)
  const exceedsDiscountLimit = effectiveDiscountPct > userMaxDiscountPct

  const handlePercentDiscountChange = (val: string) => {
    setCustDiscountType('percent')
    setCustDiscount(val)
  }

  const handleAmountDiscountChange = (val: string) => {
    setCustDiscountType('amount')
    setCustDiscountAmount(val)
  }

  const handleDiscountTypeToggle = (type: 'percent' | 'amount') => {
    if (type === custDiscountType) return;
    setCustDiscountType(type);
    if (type === 'amount') {
      if (!custDiscountAmount || Number(custDiscountAmount) === 0) {
        const pct = Math.max(0, Number(custDiscount) || 0);
        if (pct > 0 && custSubtotal > 0) {
          setCustDiscountAmount(Number((custSubtotal * (pct / 100)).toFixed(2)));
        }
      }
    } else {
      if (!custDiscount || Number(custDiscount) === 0) {
        const amt = Math.max(0, Number(custDiscountAmount) || 0);
        if (amt > 0 && custSubtotal > 0) {
          setCustDiscount(Number(((amt / custSubtotal) * 100).toFixed(2)));
        }
      }
    }
  }
  
  let jobTaxAmount = 0; let jobSscl = 0; let jobVat = 0;
  let custTaxAmount = 0; let custSscl = 0; let custVat = 0;
  
  const selectedProfile = (taxEnabled && selectedProfileId) ? taxProfiles?.find((p: any) => p.id === selectedProfileId) : null;
  
  if (selectedProfile) {
    const isVatOnly = selectedProfile.id === 'tp_vat18' || selectedProfile.name?.toLowerCase().includes('vat only');
    
    let t1 = Number(selectedProfile.tax1_rate || 0) / 100;
    let t2 = Number(selectedProfile.tax2_rate || 0) / 100;
    
    // When "VAT Only" is selected or tax1 is VAT, SSCL (t1) is 0 and VAT (t2) is 18%
    if (isVatOnly || (selectedProfile.tax1_name && /vat/i.test(selectedProfile.tax1_name) && (!selectedProfile.tax2_name || Number(selectedProfile.tax2_rate || 0) === 0))) {
      t2 = t2 > 0 ? t2 : (t1 > 0 ? t1 : 0.18);
      t1 = 0;
    }
    
    // Job Taxes
    jobSscl = jobTotalCost * t1;
    jobVat = (selectedProfile.tax2_compound && t1 > 0) ? (jobTotalCost + jobSscl) * t2 : jobTotalCost * t2;
    jobTaxAmount = jobSscl + jobVat;
    
    // Cust Taxes
    const isOpt4Included = selectedProfile.id === 'tp_opt4_sscl_included_vat_sep' || selectedProfile.name?.toLowerCase().includes('sscl included');

    if (isOpt4Included && t1 > 0) {
      // Option 4: SSCL is INCLUDED in the entered value (custTotal). Extract SSCL from custTotal (hidden) without adding it on top!
      const netBaseBeforeSscl = custTotal / (1 + t1);
      custSscl = custTotal - netBaseBeforeSscl; // extracted hidden SSCL
      custVat = custTotal * t2; // VAT is separate on the full supply value
      custTaxAmount = custVat; // Only VAT is added on top
    } else {
      custSscl = custTotal * t1;
      custVat = (selectedProfile.tax2_compound && t1 > 0) ? (custTotal + custSscl) * t2 : custTotal * t2;
      custTaxAmount = custSscl + custVat;
    }
  }
  
  const jobWithSSCL = jobTotalCost + jobTaxAmount;
  const custWithSSCL = custTotal + custTaxAmount;
  
  const expectedProfit = custWithSSCL - jobWithSSCL
  const expectedMargin = custWithSSCL > 0 ? (expectedProfit / custWithSSCL) * 100 : 0

  const restoreSnapshot = (snap: any, rootObj?: any) => {
    setDocNo(snap.docNo || rootObj?.docNo || 'FO/PD/02')
    setIssueNo(snap.issueNo || rootObj?.issueNo || '01')
    setIssueDate(snap.issueDate || rootObj?.issueDate || 'March 04, 2026')
    setQuoDate(snap.quoDate || rootObj?.quoDate || (rootObj?.date ? String(rootObj.date).slice(0, 10) : '') || new Date().toISOString().split('T')[0])
    setVatNo(snap.vatNo !== undefined ? snap.vatNo : (lead?.vat || ''))
    const savedTin = snap.tinNo !== undefined ? snap.tinNo : (lead?.tin || lead?.brNumber || '');
    setTinNo((lead?.svat && savedTin === lead.svat) ? '' : savedTin)
    const resolvedQuoNo = snap.quotationNo || rootObj?.quotationNo || (rootObj?.docNo && !rootObj.docNo.startsWith('FO/') ? rootObj.docNo : '') || (rootObj?.id && !String(rootObj.id).startsWith('draft_') ? rootObj.id : '') || ''
    setQuotationNo(resolvedQuoNo)
    setJobQty(snap.jobQty || '1')
    setAttention(snap.attention || '')
    setSubject(snap.subject || 'To machining parts as per given sample')
    if (snap.customerName) setCustomerName(snap.customerName)
    if (snap.customerAddress || snap.address) setCustomerAddress(snap.customerAddress || snap.address)
    setTaxEnabled(snap.taxEnabled ?? true)
    setSelectedProfileId(snap.selectedProfileId || 'tp_vat18')
    if (snap.serviceChargePct !== undefined) setServiceChargePct(Number(snap.serviceChargePct))
    setJobItems(snap.jobItems || [])
    setAttachments(snap.attachments || [])
    
    if (snap.boms) {
      setBoms(snap.boms)
    } else if (snap.autoMats || snap.manualMats || snap.procState) {
      setBoms([{
        id: Date.now(),
        title: 'BOM 1',
        collapsed: false,
        autoMats: snap.autoMats || [],
        manualMats: snap.manualMats || [],
        procState: snap.procState || initProcState()
      }])
    } else {
      setBoms([])
    }
    
    const normalizedCustItems = Array.isArray(snap.custItems)
      ? snap.custItems.map((it: any, idx: number) => ({
          ...it,
          id: it?.id ?? `ci-${Date.now()}-${idx}`,
          desc: it?.desc ?? it?.description ?? it?.name ?? '',
          qty: it?.qty ?? 1,
          unitPrice: it?.unitPrice ?? it?.price ?? 0,
          notes: it?.notes ?? '',
        }))
      : []
    setCustItems(normalizedCustItems)
    setCustTerms(snap.custTerms || snap.terms || snap.paymentTerms || '')
    setCustValidity(snap.custValidity || snap.validity || '30 Days')
    setCustDelivery(snap.custDelivery || snap.delivery || snap.deliveryTerms || '')
    if (snap.selectedTermsPresetId) setSelectedTermsPresetId(snap.selectedTermsPresetId);
    if (snap.bankDetailId !== undefined) setBankDetailId(snap.bankDetailId);
    else if (snap.bankDetails === 'none') setBankDetailId('none');
    setCustDiscount(snap.custDiscount !== undefined ? snap.custDiscount : 0)
    setCustDiscountType(snap.custDiscountType || 'percent')
    setCustDiscountAmount(snap.custDiscountAmount !== undefined ? snap.custDiscountAmount : (snap.custTotals?.discount !== undefined ? snap.custTotals.discount : 0))
    setLinkedProductQuoteNo(snap.linkedProductQuoteNo || snap.linkedQuoteNo || '');
    setLinkedProductQuoteId(snap.linkedProductQuoteId || snap.linkedQuoteId || '');
    if (snap.currency) {
      setCurrency(snap.currency);
    }
  }


  // --- Auto Save Draft (DB) ---
  useEffect(() => {
    draftIdRef.current = draftId;
    currentIdRef.current = currentId;
  }, [draftId, currentId]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      // Don't save locked quotation or empty state
      if (isApprovedLocked) return;
      if (!selectedLeadId) return; // Only auto-save if a customer is explicitly selected 
      if (currentId || currentIdRef.current) return; // If we are editing an active version, don't auto-save as draft
      if (quoteIdParam && !initialLoadedRef.current) return; // Wait until quote is fully loaded from URL
      if (isAutoSavingRef.current) return; // Mutex: prevent duplicate concurrent auto-saves
      
      isAutoSavingRef.current = true;
      setSaveStatus('saving');
      const snapshot: any = {
        docNo, issueNo, issueDate, quoDate, vatNo, tinNo, quotationNo, jobQty, jobItems, attention, subject, attachments, customerName, customerAddress,
        linkedProductQuoteNo: linkedProductQuoteNo || null,
        linkedProductQuoteId: linkedProductQuoteId || null,
        linkedQuoteNo: linkedProductQuoteNo || null,
        linkedQuoteId: linkedProductQuoteId || null,
        taxEnabled, selectedProfileId, serviceChargePct,
        boms,
        custItems, custTerms, custValidity, custDelivery,
        custDiscount: custDiscountType === 'percent' ? custDiscount : (custSubtotal > 0 ? Number(((custDiscountAmt / custSubtotal) * 100).toFixed(2)) : 0),
        custDiscountType,
        custDiscountAmount: custDiscountType === 'amount' ? custDiscountAmount : Number(custDiscountAmt.toFixed(2)),
        selectedTermsPresetId,
        bankDetailId: bankDetailId || null,
        bankDetails: selectedBank ? JSON.stringify(selectedBank) : (bankDetailId === 'none' ? 'none' : null),
        custTotals: { subtotal: custSubtotal, discount: custDiscountAmt, total: custTotal, withSSCL: custWithSSCL },
        jobTotals: { totalMaterialCost, totalMachiningCost, totalCost: jobTotalCost, withSSCL: jobWithSSCL },
        selectedProfile, custSscl, custVat, jobSscl, jobVat,
        customerCompany: currentEntity?.company || selectedCustomer?.company || selectedLead?.company || currentEntity?.name || customerName,
        createdBy: user?.id || user?.username || '',
        createdByName: user?.name || user?.username || '',
        createdByUsername: user?.username || ''
      }
      
      const sub = custItems.reduce((s, i) => s + Number(i.qty) * Number(i.unitPrice), 0);
      const dis = custDiscountType === 'amount'
        ? Math.min(sub, Math.max(0, Number(custDiscountAmount) || 0))
        : sub * (Math.max(0, Number(custDiscount) || 0) / 100);
      const am = sub - dis;
      
      try {
        if (!draftIdRef.current) {
          const pregenDraftId = `QT-DRAFT-${Date.now().toString().slice(-6)}`;
          draftIdRef.current = pregenDraftId;
          setDraftId(pregenDraftId);
          const curLead = selectedLeadId || 'WALK-IN';
          window.history.replaceState(null, '', `/crm/quotations/new/${curLead}?quoteId=${pregenDraftId}`);

          const res = await createQuotation({
            id: pregenDraftId,
            quotationNo: quotationNo || null,
            leadId: selectedLeadId || 'WALK-IN', type: 'draft', data: snapshot,
            totalAmount: am, customAmount: null, selectedProfileId, taxEnabled, docNo, issueNo, issueDate
          });
          if (res.success && res.quotation?.id) {
             setDraftId(res.quotation.id);
             draftIdRef.current = res.quotation.id;
          }
        } else {
          await updateQuotation(draftIdRef.current, {
            leadId: selectedLeadId || 'WALK-IN',
            type: 'draft', data: snapshot, totalAmount: am, customAmount: null, selectedProfileId, taxEnabled, docNo, issueNo, issueDate,
            quotationNo: quotationNo || null
          });
        }
        setSaveStatus('saved');
        setTimeout(() => {
           setSaveStatus(prev => prev === 'saved' ? 'idle' : prev);
        }, 2000);
      } catch (err) {
        setSaveStatus('idle');
      } finally {
        isAutoSavingRef.current = false;
      }
    }, 2500)
    
    return () => clearTimeout(timer)
  }, [
    selectedLeadId, docNo, issueNo, issueDate, quoDate, vatNo, tinNo, quotationNo, jobQty, jobItems, attention, subject, attachments, customerName, customerAddress,
    taxEnabled, selectedProfileId, boms, custItems, custTerms, custValidity, custDelivery, custDiscount, custDiscountType, custDiscountAmount
  ])


  const [isSaving, setIsSaving] = useState(false)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null)
  const [showMarginModal, setShowMarginModal] = useState(false)
  const [marginPctInput, setMarginPctInput] = useState('35')
  const [marginAmtInput, setMarginAmtInput] = useState('')
  const [finalValInput, setFinalValInput] = useState('')
  const [lastEditedMargin, setLastEditedMargin] = useState<'percent' | 'amount' | 'finalValue'>('percent')

  const showToast = useCallback((type: 'success' | 'error', msg: string) => {
    setToast({ type, msg })
    setTimeout(() => setToast(null), 3500)
  }, [])

  // Calculate tax multiplier based on selected tax profile and taxEnabled status
  const getTaxMultiplier = useCallback(() => {
    if (!taxEnabled || !selectedProfile) return 1.0;
    const isVatOnly = selectedProfile.id === 'tp_vat18' || selectedProfile.name?.toLowerCase().includes('vat only') || (selectedProfile.tax1_name && /vat/i.test(selectedProfile.tax1_name) && (!selectedProfile.tax2_name || Number(selectedProfile.tax2_rate || 0) === 0));
    if (isVatOnly) {
      const vatRate = Number(selectedProfile.tax2_rate || selectedProfile.tax1_rate || 18) / 100;
      return 1 + (vatRate > 0 ? vatRate : 0.18);
    }
    const t1 = Number(selectedProfile.tax1_rate || 0) / 100;
    const t2 = Number(selectedProfile.tax2_rate || 0) / 100;
    if (selectedProfile.tax2_compound && t1 > 0) {
      return (1 + t1) * (1 + t2);
    }
    return 1 + t1 + t2;
  }, [taxEnabled, selectedProfile]);

  // Calculate valid BOMs with non-zero costing
  const validBomsForQuote = useMemo(() => {
    return boms.filter(b => {
      const autoMatTotal = b.autoMats.reduce((s: number, m: any) => s + Number(m.platePrice || 0) + Number(m.shaftPrice || 0), 0);
      const manualMatTotal = b.manualMats.reduce((s: number, m: any) => s + Number(m.qty || 0) * Number(m.unitPrice || 0), 0);
      let machCost = 0;
      if (b.procState) {
        machCost = Object.values(b.procState).reduce((s: number, p: any) => s + (Number(p.quoHr || 0) * Number(p.hrRate || p.rate || 0)) + (Number(p.setTime || 0) * Number(p.setTimeRate || 0)), 0);
      }
      const laserTotal = getBomLaserTotal(b);
      return (autoMatTotal + manualMatTotal + machCost + laserTotal) > 0;
    });
  }, [boms]);

  const totalValidBomCost = useMemo(() => {
    return validBomsForQuote.reduce((sum, b) => {
      const autoMatTotal = b.autoMats.reduce((s: number, m: any) => s + Number(m.platePrice || 0) + Number(m.shaftPrice || 0), 0);
      const manualMatTotal = b.manualMats.reduce((s: number, m: any) => s + Number(m.qty || 0) * Number(m.unitPrice || 0), 0);
      let machCost = 0;
      if (b.procState) {
        machCost = Object.values(b.procState).reduce((s: number, p: any) => s + (Number(p.quoHr || 0) * Number(p.hrRate || p.rate || 0)) + (Number(p.setTime || 0) * Number(p.setTimeRate || 0)), 0);
      }
      const laserTotal = getBomLaserTotal(b);
      const bomBase = autoMatTotal + manualMatTotal + machCost;
      const scPct = b.serviceChargePct !== undefined ? Math.max(0, Number(b.serviceChargePct) || 0) : 2.5;
      return sum + bomBase + Math.round(bomBase * (scPct / 100) * 100) / 100 + laserTotal;
    }, 0);
  }, [validBomsForQuote]);

  // Synchronized bidirectional handlers across %, Fixed Rs. Profit, and Final Inclusive Value:
  const handleMarginPctChange = (val: string) => {
    setMarginPctInput(val);
    setLastEditedMargin('percent');
    const num = Number(val);
    if (!isNaN(num) && totalValidBomCost > 0 && val.trim() !== '') {
      const profit = totalValidBomCost * (num / 100);
      setMarginAmtInput(Math.round(profit).toString());
      const baseSelling = totalValidBomCost + profit;
      const mult = getTaxMultiplier();
      setFinalValInput(Math.round(baseSelling * mult).toString());
    } else if (val.trim() === '') {
      setMarginAmtInput('');
      setFinalValInput('');
    }
  };

  const handleMarginAmtChange = (val: string) => {
    setMarginAmtInput(val);
    setLastEditedMargin('amount');
    const num = Number(val);
    if (!isNaN(num) && totalValidBomCost > 0 && val.trim() !== '') {
      setMarginPctInput(((num / totalValidBomCost) * 100).toFixed(1));
      const baseSelling = totalValidBomCost + num;
      const mult = getTaxMultiplier();
      setFinalValInput(Math.round(baseSelling * mult).toString());
    } else if (val.trim() === '') {
      setMarginPctInput('');
      setFinalValInput('');
    }
  };

  const handleFinalValChange = (val: string) => {
    setFinalValInput(val);
    setLastEditedMargin('finalValue');
    const num = Number(val);
    if (!isNaN(num) && num > 0 && val.trim() !== '') {
      const mult = getTaxMultiplier();
      const baseSelling = mult > 0 ? (num / mult) : num;
      const profit = baseSelling - totalValidBomCost;
      setMarginAmtInput(Math.round(profit).toString());
      if (totalValidBomCost > 0) {
        setMarginPctInput(((profit / totalValidBomCost) * 100).toFixed(1));
      } else {
        setMarginPctInput('0');
      }
    } else if (val.trim() === '') {
      setMarginAmtInput('');
      setMarginPctInput('');
    }
  };

  const autoGenerateCustomerQuote = async () => {
    const pct = Number(marginPctInput);
    const amt = Number(marginAmtInput);
    const fVal = Number(finalValInput);
    const hasValidBoms = validBomsForQuote.length > 0;

    let targetSellingPrice = 0;
    let profitVal = 0;

    if (lastEditedMargin === 'finalValue') {
      if (isNaN(fVal) || fVal <= 0) {
        showToast('error', 'Please enter a valid final required value in Rs.!');
        return;
      }
      const mult = getTaxMultiplier();
      targetSellingPrice = mult > 0 ? Number((fVal / mult).toFixed(2)) : fVal;
      profitVal = targetSellingPrice - totalValidBomCost;
    } else if (lastEditedMargin === 'amount') {
      if (isNaN(amt) || amt <= 0) {
        showToast('error', 'Please enter a valid price / profit amount in Rs.!');
        return;
      }
      profitVal = amt;
      targetSellingPrice = totalValidBomCost + profitVal;
    } else {
      if (hasValidBoms) {
        if (isNaN(pct) || pct < 0) {
          showToast('error', 'Please enter a valid margin percentage!');
          return;
        }
        profitVal = totalValidBomCost * (pct / 100);
        targetSellingPrice = totalValidBomCost + profitVal;
      } else {
        // Without BOM, cost is 0 so margin % cannot compute price from 0
        if (fVal > 0) {
          const mult = getTaxMultiplier();
          targetSellingPrice = mult > 0 ? Number((fVal / mult).toFixed(2)) : fVal;
          profitVal = targetSellingPrice;
        } else if (amt > 0) {
          profitVal = amt;
          targetSellingPrice = amt;
        } else {
          showToast('error', 'No BOM costing entered. Please enter a Final Required Value (Rs.) or Fixed Price!');
          setLastEditedMargin('finalValue');
          return;
        }
      }
    }

    setIsGeneratingQuote(true);
    try {
      let allocatedTotal = 0;

      if (hasValidBoms) {
        const count = validBomsForQuote.length;
        const newCustItems = await Promise.all(validBomsForQuote.map(async (b, idx) => {
          const autoMatTotal = b.autoMats.reduce((s: number, m: any) => s + Number(m.platePrice || 0) + Number(m.shaftPrice || 0), 0);
          const manualMatTotal = b.manualMats.reduce((s: number, m: any) => s + Number(m.qty || 0) * Number(m.unitPrice || 0), 0);
          let machCost = 0;
          if (b.procState) {
            machCost = Object.values(b.procState).reduce((s: number, p: any) => s + (Number(p.quoHr || 0) * Number(p.hrRate || p.rate || 0)) + (Number(p.setTime || 0) * Number(p.setTimeRate || 0)), 0);
          }
          
          const laserTotal = getBomLaserTotal(b);
          const scPct = b.serviceChargePct !== undefined ? Math.max(0, Number(b.serviceChargePct) || 0) : 2.5;
          const bomBase = autoMatTotal + manualMatTotal + machCost;
          const cost = bomBase + Math.round(bomBase * (scPct / 100) * 100) / 100 + laserTotal;
          let itemUnitPrice = 0;

          if (idx === count - 1) {
            // Last item absorbs any rounding difference to ensure exact base sum
            itemUnitPrice = Math.max(0, Number((targetSellingPrice - allocatedTotal).toFixed(2)));
          } else {
            itemUnitPrice = totalValidBomCost > 0
              ? Number(((cost / totalValidBomCost) * targetSellingPrice).toFixed(2))
              : Number((targetSellingPrice / count).toFixed(2));
            allocatedTotal += itemUnitPrice;
          }

          // Clean customer-facing baseline description (strictly avoiding internal machining/materials)
          let finalDesc = b.title.startsWith('BOM Part ') 
              ? 'Custom Precision Component' 
              : `Fabrication and Supply of ${b.title}`;
              
          if (b.description && !b.description.toLowerCase().includes('turning') && !b.description.toLowerCase().includes('milling') && !b.description.toLowerCase().includes('plate') && !b.description.toLowerCase().includes('rod')) {
              finalDesc += `\n${b.description}`;
          }

          if (useAiPolish) {
            try {
              const dimensions = b.autoMats?.map((m: any) => m.dia ? `Dia ${m.dia} x L ${m.length}` : (m.length && m.width ? `${m.length}x${m.width}x${m.thick}mm` : '')).filter(Boolean).join(', ');

              const aiDesc = await generateQuotationDescription({
                partTitle: b.title,
                rawDescription: b.description || finalDesc,
                dimensions,
                customerName: customerName || lead?.company || lead?.name || '',
                quantity: jobQty || 1
              });
              if (aiDesc) {
                finalDesc = aiDesc;
              }
            } catch (e) {
              console.warn('AI Polish fallback to standard desc:', e);
            }
          }

          return {
            id: Date.now() + idx,
            desc: finalDesc,
            qty: 1,
            unitPrice: itemUnitPrice,
            note: ''
          };
        }));

        if (lastEditedMargin === 'finalValue') {
          setCustDiscount(0);
          setCustDiscountAmount(0);
        }

        setCustItems(newCustItems);
        setShowMarginModal(false);
        const effectivePct = totalValidBomCost > 0 ? ((profitVal / totalValidBomCost) * 100).toFixed(1) : '0';
        const actualGrandTotal = targetSellingPrice * getTaxMultiplier();
        showToast('success', `✨ Generated ${newCustItems.length} quote item(s) totalling ${formatCurrency(actualGrandTotal, false, currency)} (Pre-tax: ${formatCurrency(targetSellingPrice, false, currency)})${useAiPolish ? ' with AI descriptions' : ''}!`);
      } else {
        // --- AUTO-GENERATE WITHOUT BOM (Direct from Job Scope, BOM titles, or Subject) ---
        let itemsSource: Array<{ title: string; description: string; rawDimensions: string }> = [];

        if (boms.length > 0 && boms.some(b => b.title && b.title.trim().length > 0)) {
          itemsSource = boms.filter(b => b.title && b.title.trim().length > 0).map(b => ({
            title: b.title.trim(),
            description: b.description || '',
            rawDimensions: b.autoMats?.map((m: any) => m.dia ? `Dia ${m.dia} x L ${m.length}` : (m.length && m.width ? `${m.length}x${m.width}x${m.thick}mm` : '')).filter(Boolean).join(', ') || ''
          }));
        } else if (jobItems.length > 0 && jobItems.some(j => j.text && j.text.trim().length > 0)) {
          itemsSource = jobItems.filter(j => j.text && j.text.trim().length > 0).map(j => ({
            title: j.text.trim().split('\n')[0].replace(/^[•\-\*\s]+/, '').slice(0, 100),
            description: j.text.trim(),
            rawDimensions: ''
          }));
        } else {
          itemsSource = [{
            title: subject && subject.trim().length > 0 ? subject.trim() : 'Custom Precision Machining Job',
            description: subject || 'Precision component fabrication & machining per client specification',
            rawDimensions: ''
          }];
        }

        const count = itemsSource.length;
        const newCustItems = await Promise.all(itemsSource.map(async (srcItem, idx) => {
          let itemUnitPrice = 0;
          if (idx === count - 1) {
            itemUnitPrice = Math.max(0, Number((targetSellingPrice - allocatedTotal).toFixed(2)));
          } else {
            itemUnitPrice = Number((targetSellingPrice / count).toFixed(2));
            allocatedTotal += itemUnitPrice;
          }

          let finalDesc = srcItem.title.startsWith('BOM Part ') 
            ? 'Custom Precision Component' 
            : `Fabrication and Supply of ${srcItem.title}`;

          if (srcItem.description && !srcItem.description.toLowerCase().includes('turning') && !srcItem.description.toLowerCase().includes('milling') && !srcItem.description.toLowerCase().includes('plate') && !srcItem.description.toLowerCase().includes('rod')) {
            if (!finalDesc.includes(srcItem.description)) {
              finalDesc += `\n${srcItem.description}`;
            }
          }

          if (useAiPolish) {
            try {
              const aiDesc = await generateQuotationDescription({
                partTitle: srcItem.title,
                rawDescription: srcItem.description || finalDesc,
                dimensions: srcItem.rawDimensions,
                customerName: customerName || lead?.company || lead?.name || '',
                quantity: jobQty || 1
              });
              if (aiDesc) {
                finalDesc = aiDesc;
              }
            } catch (e) {
              console.warn('AI Polish fallback to standard desc:', e);
            }
          }

          return {
            id: Date.now() + idx,
            desc: finalDesc,
            qty: 1,
            unitPrice: itemUnitPrice,
            note: ''
          };
        }));

        if (lastEditedMargin === 'finalValue') {
          setCustDiscount(0);
          setCustDiscountAmount(0);
        }

        setCustItems(newCustItems);
        setShowMarginModal(false);
        const actualGrandTotal = targetSellingPrice * getTaxMultiplier();
        showToast('success', `✨ Generated ${newCustItems.length} quote item(s) totalling ${formatCurrency(actualGrandTotal, false, currency)} (Pre-tax: ${formatCurrency(targetSellingPrice, false, currency)})${useAiPolish ? ' with AI descriptions' : ''}!`);
      }
    } catch (err: any) {
      showToast('error', err.message || 'Failed generating quote');
    } finally {
      setIsGeneratingQuote(false);
    }
  };

  const handleAiPolishItem = async (itemId: number) => {
    const item = custItems.find(i => i.id === itemId);
    if (!item) return;

    const matchingBom = boms.find(b => 
      (b.title && item.desc.toLowerCase().includes(b.title.toLowerCase())) ||
      (b.description && item.desc.toLowerCase().includes(b.description.toLowerCase()))
    ) || boms[0];

    const dimensions = matchingBom?.autoMats?.map((m: any) => m.dia ? `Dia ${m.dia} x L ${m.length}` : (m.length && m.width ? `${m.length}x${m.width}x${m.thick}mm` : '')).filter(Boolean).join(', ');

    setPolishingItemId(itemId);
    try {
      showToast('success', '✨ Enhancing description with Groq Llama 3.3...');
      const enrichedDesc = await generateQuotationDescription({
        partTitle: matchingBom?.title || String(item.desc || '').split('\n')[0] || 'Precision Component',
        rawDescription: item.desc || '',
        dimensions,
        customerName: customerName || lead?.company || lead?.name || '',
        quantity: item.qty || 1
      });

      if (enrichedDesc) {
        updateCustItem(itemId, 'desc', enrichedDesc);
        showToast('success', '✨ Description enhanced with Groq AI!');
      }
    } catch (err: any) {
      showToast('error', err.message || 'AI generation failed');
    } finally {
      setPolishingItemId(null);
    }
  };

  const handleAiPolishAll = async () => {
    if (custItems.length === 0) {
      showToast('error', 'No quotation line items to polish.');
      return;
    }

    setIsPolishingAll(true);
    showToast('success', '✨ Polishing all quotation descriptions with Groq AI...');
    try {
      const updated = await Promise.all(custItems.map(async (item, idx) => {
        const matchingBom = boms[idx] || boms.find(b => 
          (b.title && String(item.desc || '').toLowerCase().includes(b.title.toLowerCase()))
        );

        const dimensions = matchingBom?.autoMats?.map((m: any) => m.dia ? `Dia ${m.dia} x L ${m.length}` : (m.length && m.width ? `${m.length}x${m.width}x${m.thick}mm` : '')).filter(Boolean).join(', ');

        try {
          const enriched = await generateQuotationDescription({
            partTitle: matchingBom?.title || String(item.desc || '').split('\n')[0] || `Precision Engineering Item ${idx + 1}`,
            rawDescription: item.desc || '',
            dimensions,
            customerName: customerName || lead?.company || lead?.name || '',
            quantity: item.qty || 1
          });
          return { ...item, desc: enriched || item.desc };
        } catch {
          return item;
        }
      }));

      setCustItems(updated);
      showToast('success', `✨ Successfully polished ${updated.length} line items with Groq AI!`);
    } catch (err: any) {
      showToast('error', err.message || 'Failed polishing descriptions');
    } finally {
      setIsPolishingAll(false);
    }
  };

  const handleOpenMarginModal = () => {
    const hasJobItems = jobItems.some(j => j.text && j.text.trim().length > 0);
    const hasBoms = boms.some(b => b.title && b.title.trim().length > 0);
    const hasSubject = Boolean(subject && subject.trim().length > 0);

    if (!hasJobItems && !hasBoms && !hasSubject) {
      showToast('error', 'Please enter a Subject, BOM, or Job Scope / Descriptions first!');
      return;
    }

    const initialPct = Number(marginPctInput) || 35;
    if (totalValidBomCost > 0) {
      const profit = Math.round(totalValidBomCost * (initialPct / 100));
      setMarginAmtInput(profit.toString());
      const baseSelling = totalValidBomCost + profit;
      const mult = getTaxMultiplier();
      setFinalValInput(Math.round(baseSelling * mult).toString());
    } else {
      // Without BOM costing: default to Final Value mode or calculate from existing items if present
      if (!finalValInput && !marginAmtInput) {
        setLastEditedMargin('finalValue');
        const existingSum = custItems.reduce((acc, it) => acc + (Number(it.qty || 1) * Number(it.unitPrice || 0)), 0);
        if (existingSum > 0) {
          const mult = getTaxMultiplier();
          setFinalValInput(Math.round(existingSum * mult).toString());
          setMarginAmtInput(Math.round(existingSum).toString());
        }
      }
    }
    setShowMarginModal(true);
  };

  const buildMainSnapshot = (overrideQuoNo?: string, isRev = false) => {
    const bomsWithTotals = boms.map(b => {
      const autoMatTotal = b.autoMats.reduce((s, m) => s + Number(m.platePrice) + Number(m.shaftPrice), 0)
      const manualMatTotal = b.manualMats.reduce((s, m) => s + Number(m.qty) * Number(m.unitPrice), 0)
      const machCost = b.procState ? Object.values(b.procState).reduce((s, p) => s + (Number(p.quoHr || 0) * Number(p.hrRate || p.rate || 0)) + (Number(p.setTime || 0) * Number(p.setTimeRate || 0)), 0) : 0
      const laserTotal = getBomLaserTotal(b);
      return {
        ...b,
        bomTotal: autoMatTotal + manualMatTotal + machCost + laserTotal
      }
    })
    const activeQuoNo = overrideQuoNo !== undefined ? overrideQuoNo : quotationNo;
    let parsedCur: any = {};
    try { parsedCur = currentQuote?.data ? (typeof currentQuote.data === 'string' ? JSON.parse(currentQuote.data) : currentQuote.data) : {}; } catch {}
    const baseQuotationNo = getBaseQuotationNo(activeQuoNo, isRev ? undefined : parsedCur) || undefined;

    return {
      docNo, issueNo, issueDate, quoDate, vatNo, tinNo, quotationNo: activeQuoNo, baseQuotationNo,
      ...(isRev ? { isRevision: true, status: 'Draft' } : {}),
      jobQty, jobItems, attention, subject, attachments, customerName, customerAddress,
      ...(linkedServiceJob?.id || serviceJobIdParam ? { serviceJobId: linkedServiceJob?.id || serviceJobIdParam, serviceJobNo: linkedServiceJob?.jobNo || undefined } : {}),
      boms: bomsWithTotals,
      custItems, custTerms, custValidity, custDelivery,
      custDiscount: custDiscountType === 'percent' ? custDiscount : (custSubtotal > 0 ? Number(((custDiscountAmt / custSubtotal) * 100).toFixed(2)) : 0),
      custDiscountType,
      custDiscountAmount: custDiscountType === 'amount' ? custDiscountAmount : Number(custDiscountAmt.toFixed(2)),
      selectedTermsPresetId,
      bankDetailId: bankDetailId || null,
      bankDetails: selectedBank ? JSON.stringify(selectedBank) : (bankDetailId === 'none' ? 'none' : null),
      custTotals: { subtotal: custSubtotal, discount: custDiscountAmt, total: custTotal, withSSCL: custWithSSCL },
      jobTotals: { totalMaterialCost, totalMachiningCost, totalCost: jobTotalCost, withSSCL: jobWithSSCL },
      taxEnabled, selectedProfileId, serviceChargePct, selectedProfile, custSscl, custVat, jobSscl, jobVat,
      linkedProductQuoteNo: linkedProductQuoteNo || null,
      linkedProductQuoteId: linkedProductQuoteId || null,
      currency: currency || 'LKR',
      exchangeRate: Number((currencies.find(c => c.code === currency) || {}).exchangeRate || 1),
      requiresAdvance: Boolean(currentEntity?.requiresAdvance === true || currentEntity?.requiresAdvance === 1 || selectedCustomer?.requiresAdvance === true || selectedCustomer?.requiresAdvance === 1),
      customerCompany: currentEntity?.company || selectedCustomer?.company || selectedLead?.company || currentEntity?.name || customerName,
      createdBy: user?.id || user?.username || '',
      createdByName: user?.name || user?.username || '',
      createdByUsername: user?.username || ''
    }
  }

  const handleCreateNewVersion = async () => {
    if (!selectedLeadId) {
      showToast('error', 'Please select a Customer first!');
      return;
    }
    if (isCreatingVersion || isSaving) return;
    setIsCreatingVersion(true);
    try {
      let curParsed: any = {};
      try { curParsed = currentQuote?.data ? (typeof currentQuote.data === 'string' ? JSON.parse(currentQuote.data) : currentQuote.data) : {}; } catch {}
      const sourceQuoNo = quotationNo || currentQuote?.quotationNo || buildDefaultQuotationNo(user?.prefix);
      const { nextNo } = getNextQuotationVersionNo(sourceQuoNo, [...savedVersions, ...(allQuotations || [])], curParsed);
      const finalNewQuoNo = nextNo || `${sourceQuoNo}-1`;

      const snapshot = buildMainSnapshot(finalNewQuoNo, true);
      const amount = custWithSSCL;
      const currCode = currency || 'LKR';
      const exRate = Number((currencies.find(c => c.code === currency) || {}).exchangeRate || 1);

      const result = await createQuotation({
        quotationNo: finalNewQuoNo,
        isRevision: true,
        status: 'Draft',
        leadId: selectedLeadId || 'WALK-IN',
        type: 'main',
        data: snapshot,
        totalAmount: amount,
        customAmount: null,
        selectedProfileId,
        taxEnabled,
        docNo,
        issueNo,
        issueDate,
        currency: currCode,
        exchangeRate: exRate,
        createdBy: user?.id || user?.username || '',
        createdByName: user?.name || user?.username || ''
      });

      if (result.success && result.quotation?.id) {
        const newId = result.quotation.id;
        setQuotationNo(finalNewQuoNo);
        setCurrentId(newId);
        currentIdRef.current = newId;
        setDraftId(null);
        draftIdRef.current = null;
        invalidateDataCache('quotations');
        if (selectedLeadId) {
          navigate(`/crm/quotations/new/${selectedLeadId}?quoteId=${newId}`, { replace: true });
        }
        await loadVersions();
        showToast('success', `New version ${finalNewQuoNo} created — data copied & unlocked for editing!`);
      } else {
        showToast('error', result.error || 'Failed to create new quotation version');
      }
    } catch (e: any) {
      showToast('error', e.message || 'Failed to create new quotation version');
    } finally {
      setIsCreatingVersion(false);
    }
  };

  const handleSave = async () => {
    if (isApprovedLocked) {
      showToast('error', `Quotation is currently "${currentQuote?.status}" and locked. Please request an edit approval before saving changes.`);
      return;
    }
    if (!selectedLeadId) {
       showToast('error', 'Please select a Customer from the dropdown!');
       return;
    }

    setIsSaving(true)
    try {
      const snapshot = buildMainSnapshot();
      const amount = custWithSSCL
      const currCode = currency || 'LKR'
      const exRate = Number((currencies.find(c => c.code === currency) || {}).exchangeRate || 1)

      let result;
      if (currentId) {
        result = await updateQuotation(currentId, {
          leadId: selectedLeadId || 'WALK-IN', type: 'main', data: snapshot,
          totalAmount: amount, customAmount: null, selectedProfileId, taxEnabled, docNo, issueNo, issueDate,
          currency: currCode,
          exchangeRate: exRate,
          quotationNo: quotationNo || null,
          draftId: draftIdRef.current || undefined,
          createdBy: user?.id || user?.username || '',
          createdByName: user?.name || user?.username || ''
        });
        if (result.success) {
          if (draftIdRef.current && draftIdRef.current !== currentId) {
            try { await deleteQuotation(draftIdRef.current); } catch (e) {}
            setDraftId(null);
            draftIdRef.current = null;
          }
          invalidateDataCache('quotations');
          showToast('success', 'Quotation updated successfully!');
          await loadVersions();
        } else {
          showToast('error', result.error || 'Update failed');
        }
      } else {
        result = await createQuotation({
          draftId: draftIdRef.current || undefined,
          quotationNo: quotationNo || null,
          leadId: selectedLeadId || 'WALK-IN', type: 'main', data: snapshot,
          totalAmount: amount, customAmount: null, selectedProfileId, taxEnabled, docNo, issueNo, issueDate,
          currency: currCode,
          exchangeRate: exRate,
          createdBy: user?.id || user?.username || '',
          createdByName: user?.name || user?.username || ''
        });
        if (result.success) {
          const newId = result.quotation?.id || null;
          setCurrentId(newId);
          currentIdRef.current = newId;
          if (draftIdRef.current && draftIdRef.current !== newId) {
            try { await deleteQuotation(draftIdRef.current); } catch (e) {}
            setDraftId(null);
            draftIdRef.current = null;
          }
          invalidateDataCache('quotations');
          if (newId && leadId) {
            navigate(`/crm/quotations/new/${leadId}?quoteId=${newId}`, { replace: true });
          }
          showToast('success', `Quotation v${result.quotation?.version || ''} saved!`);
          await loadVersions();
        } else {
          showToast('error', result.error || 'Save failed');
        }
      }
    } catch (e: any) {
      showToast('error', e.message)
    } finally {
      setIsSaving(false)
    }
  }

  const handleLoadVersion = (v: any) => {
    try {
      const snap = typeof v.data === 'string' ? JSON.parse(v.data) : v.data
      restoreSnapshot(snap, v)
      setCurrentId(v.id)
      setShowHistory(false)
      showToast('success', `Loaded v${v.version}`)
    } catch {
      showToast('error', 'Failed to load version')
    }
  }

  const handleDeleteVersion = async (v: any) => {
    const ok = await showConfirm(
      `Are you sure you want to delete Version v${v.version} of this quotation? This action cannot be undone.`,
      'Delete Quotation Version',
      { confirmLabel: 'Delete Version' }
    );
    if (!ok) return;

    try {
      await deleteQuotation(v.id);
      showToast('success', `Version v${v.version} deleted successfully`);
      if (currentId === v.id || draftId === v.id) {
        setCurrentId(null);
        setDraftId(null);
        draftIdRef.current = null;
        currentIdRef.current = null;
      }
      await loadVersions();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to delete quotation version');
    }
  };

  const [showPreview, setShowPreview] = useState(false)
  const [showTemplatesModal, setShowTemplatesModal] = useState(false)

  const handleApplyTemplate = (tpl: QuotationTemplate, mode: 'replace' | 'append') => {
    const snap = tpl.data || {}

    if (tpl.subject || snap.subject) setSubject(tpl.subject || snap.subject)
    if (tpl.terms || snap.custTerms) setCustTerms(tpl.terms || snap.custTerms)
    if (tpl.validity || snap.custValidity) setCustValidity(tpl.validity || snap.custValidity)
    if (tpl.delivery || snap.custDelivery) setCustDelivery(tpl.delivery || snap.custDelivery)
    if (tpl.taxProfileId || snap.selectedProfileId) setSelectedProfileId(tpl.taxProfileId || snap.selectedProfileId)
    if (snap.taxEnabled !== undefined) setTaxEnabled(snap.taxEnabled)
    if (snap.jobQty) setJobQty(snap.jobQty)
    if (snap.custDiscount !== undefined) setCustDiscount(snap.custDiscount)
    if (snap.custDiscountType) setCustDiscountType(snap.custDiscountType)
    if (snap.custDiscountAmount !== undefined) setCustDiscountAmount(snap.custDiscountAmount)

    // Restore full BOMs if available
    const bomsToRestore = (snap.boms && snap.boms.length > 0) ? snap.boms : (tpl.boms && tpl.boms.length > 0 ? tpl.boms : null)
    if (bomsToRestore) {
      if (mode === 'replace') {
        setBoms(bomsToRestore)
      } else {
        setBoms(prev => [
          ...prev, 
          ...bomsToRestore.map((b: any, idx: number) => ({ ...b, id: Date.now() + idx, title: `${b.title || 'BOM'} (Template)` }))
        ])
      }
    }

    // Restore customer items
    const rawItems = (snap.custItems && snap.custItems.length > 0) ? snap.custItems : (tpl.items || [])
    if (rawItems && rawItems.length > 0) {
      const formattedItems = rawItems.map((it: any, idx: number) => ({
        id: Date.now() + idx,
        desc: it.desc || '',
        qty: Number(it.qty) || 1,
        unitPrice: Number(it.unitPrice) || 0,
        note: it.note || ''
      }))

      if (mode === 'replace') {
        setCustItems(formattedItems)
      } else {
        setCustItems(prev => [
          ...prev.filter(i => i.desc.trim() !== ''),
          ...formattedItems
        ])
      }
    }

    // If we're creating a quotation from this template, clear quoteId and quotationNo so it's a fresh quote!
    if (!isTemplateMode) {
      setCurrentId(null)
      setDraftId(null)
      setQuotationNo('')
    }

    showToast('success', `Applied template: ${tpl.name}`)
  }

  const handleSaveAsTemplate = async () => {
    if (!templateSaveName.trim()) {
      showToast('error', 'Please enter a template name.')
      return
    }

    setIsSavingTemplate(true)
    try {
      const snapshot: any = {
        docNo, issueNo, issueDate, quoDate, jobQty, subject,
        taxEnabled, selectedProfileId, serviceChargePct,
        boms,
        custItems, custTerms, custValidity, custDelivery,
        custDiscount: custDiscountType === 'percent' ? custDiscount : (custSubtotal > 0 ? Number(((custDiscountAmt / custSubtotal) * 100).toFixed(2)) : 0),
        custDiscountType,
        custDiscountAmount: custDiscountType === 'amount' ? custDiscountAmount : Number(custDiscountAmt.toFixed(2)),
        custTotals: { subtotal: custSubtotal, discount: custDiscountAmt, total: custTotal, withSSCL: custWithSSCL },
        jobTotals: { totalMaterialCost, totalMachiningCost, totalCost: jobTotalCost, withSSCL: jobWithSSCL },
        selectedProfile, custSscl, custVat, jobSscl, jobVat
      }

      const payload = {
        name: templateSaveName.trim(),
        description: templateSaveDesc.trim(),
        subject: subject.trim(),
        validity: custValidity.trim(),
        delivery: custDelivery.trim(),
        terms: custTerms.trim(),
        taxProfileId: selectedProfileId || null,
        items: custItems.filter(i => i.desc.trim() !== ''),
        boms,
        data: snapshot
      }

      if (editTemplateId) {
        const res = await fetch(`/api/quotation-templates/${editTemplateId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
        if (!res.ok) throw new Error('Failed to update template')
        showToast('success', `Template "${templateSaveName}" updated successfully!`)
      } else {
        const res = await fetch('/api/quotation-templates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
        if (!res.ok) throw new Error('Failed to create template')
        showToast('success', `Quotation saved as template: "${templateSaveName}"! You can now use it for any customer.`)
      }

      setShowSaveAsTemplateModal(false)
    } catch (err: any) {
      showToast('error', err.message || 'Failed to save template')
    } finally {
      setIsSavingTemplate(false)
    }
  }

  const templateLoadedRef = useRef(false)

  useEffect(() => {
    const tplId = editTemplateId || templateIdParam
    if (tplId && !templateLoadedRef.current) {
      templateLoadedRef.current = true
      fetch(`/api/quotation-templates/${tplId}`)
        .then(r => r.json())
        .then((tpl: QuotationTemplate) => {
          if (tpl) {
            handleApplyTemplate(tpl, 'replace')
            if (editTemplateId) {
              setTemplateSaveName(tpl.name || '')
              setTemplateSaveDesc(tpl.description || '')
            }
          }
        })
        .catch(console.error)
    }
  }, [editTemplateId, templateIdParam])

  if (loading && (!leads || leads.length === 0)) return <div className="p-8 text-center animate-pulse text-muted">Loading...</div>
  if (leadId && !lead) return <div className="p-8 text-center text-red-500">Lead not found.</div>

  const mainVersions = savedVersions.filter(v => v.type === 'main')

  return (
    <div className="h-full flex flex-col bg-background overflow-hidden relative">
      
      {/* TOPBAR */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-theme-subtle bg-surface/60 backdrop-blur shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/crm/quotations')} className="p-2 hover:bg-surface2 rounded-md transition-colors text-muted hover:text-primary">
            <ArrowLeft size={17} />
          </button>
          <div>
            <div className="flex items-center gap-3">
               <h1 className="text-lg font-black text-primary tracking-tight">
                 {isTemplateMode ? 'Quotation Template Builder' : 'Quotation Builder'}
               </h1>
               {isTemplateMode && (
                 <span className="text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider font-bold bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30">
                   {editTemplateId ? 'Edit Template' : 'Template Mode'}
                 </span>
               )}
               {!isTemplateMode && saveStatus !== 'idle' && (
                 <span className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider font-bold ${saveStatus === 'saving' ? 'bg-orange-500/10 text-orange-500 animate-pulse' : 'bg-emerald-500/10 text-emerald-500'}`}>
                   {saveStatus === 'saving' ? 'Auto-saving...' : 'Saved to Drafts'}
                 </span>
               )}
            </div>
            <p className="text-[11px] text-muted mt-0.5">
              {isTemplateMode 
                ? (templateSaveName ? `Template: ${templateSaveName}` : 'Reusable Template (BOMs, operations, materials & pricing)')
                : (lead?.company || customerName || lead?.name || 'Walk-in Customer')}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2">
          <button onClick={() => setShowTemplatesModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 border border-theme-subtle text-muted hover:text-primary hover:bg-surface2 transition-colors"
            title="Browse Quotation Templates"
          >
            <Bookmark size={14} className="text-rex-500" /> Templates
          </button>
          
          <button onClick={() => {
              setTemplateSaveName(templateSaveName || subject || '');
              setShowSaveAsTemplateModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 border border-purple-500/40 text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 transition-colors"
            title="Save this entire quotation (BOMs, machining, materials, pricing) as a reusable template"
          >
            <Bookmark size={14} /> {isTemplateMode && editTemplateId ? 'Update Template' : 'Save as Template'}
          </button>

          <button onClick={() => setShowHistory(p => !p)}
            className={'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ' + 
            (showHistory ? 'bg-surface2 border-rex-500/50 text-primary' : 'border-theme-subtle text-muted hover:text-primary hover:bg-surface2')}
          >
            <History size={14} /> History {showHistory ? <ChevronUp size={12}/> : <ChevronDown size={12}/>}
          </button>
          <button onClick={() => setPreviewCollapsed(p => !p)}
            className={'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ' + 
            (previewCollapsed ? 'border-theme-subtle text-muted hover:text-primary hover:bg-surface2' : 'bg-surface2 border-theme-subtle text-muted hover:text-primary')}
            title={previewCollapsed ? 'Expand Side Panel Live Preview' : 'Collapse Side Panel Live Preview'}
          >
            <Sidebar size={14} /> {previewCollapsed ? 'Show Sidebar' : 'Hide Sidebar'}
          </button>
          <button 
            type="button"
            onClick={() => setShowPreview(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-bold whitespace-nowrap shrink-0 border border-rex-500/50 bg-rex-500/10 text-rex-600 dark:text-rex-400 hover:bg-rex-500/20 transition-colors shadow-xs cursor-pointer"
            title="Preview Full Quotation Document"
          >
            <Eye size={14} className="text-rex-600 dark:text-rex-400" /> Preview Document
          </button>

          {/* Approval Workflow Actions */}
          {!isTemplateMode && currentQuote && (
            <div className="flex items-center gap-1.5 ml-1 pl-2 border-l border-theme-subtle">
              {(currentQuote.type === 'draft' || !currentId) ? (
                <span className="text-xs text-muted font-medium px-2 py-1 bg-surface2 border border-theme-subtle rounded">
                  Draft Mode
                </span>
              ) : currentQuote.status === 'Approved' ? (
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-xs font-bold">
                    <CheckCircle2 size={14} /> Approved {currentQuote.approvedBy ? `(${currentQuote.approvedBy})` : ''}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Lock}
                    className="text-xs bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30 font-semibold"
                    onClick={() => {
                      setEditReasonInput('');
                      setShowRequestEditModal(true);
                    }}
                    title="Request manager approval to edit this approved quotation"
                  >
                    Request Edit Approval
                  </Button>
                  {canApprove && (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Unlock}
                      className="text-xs bg-purple-500/10 hover:bg-purple-500/20 text-purple-700 dark:text-purple-400 border border-purple-500/30 font-bold"
                      onClick={async () => {
                        if (window.confirm('Unlock this quotation for editing? Its status will be reset to Draft.')) {
                          try {
                            await approveQuotationEdit(currentQuote.id, user?.name || 'Manager', 'Quotation unlocked by manager');
                            showToast('success', 'Quotation unlocked! Status reset to Draft for editing.');
                            await loadVersions();
                          } catch (err: any) {
                            showToast('error', err?.message || 'Failed to unlock quotation');
                          }
                        }
                      }}
                      title="Directly unlock this quotation for editing"
                    >
                      Unlock to Edit
                    </Button>
                  )}
                </div>
              ) : currentQuote.status === 'Pending Edit Approval' ? (
                <div className="flex items-center gap-1.5">
                  <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-500/20 text-xs font-bold" title={currentQuote.rejectionReason}>
                    <Clock size={14} /> Edit Approval Requested
                  </span>
                  {canApprove ? (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        icon={CheckCircle2}
                        className="text-xs bg-purple-600 hover:bg-purple-500 text-white border-none shadow-xs font-bold"
                        onClick={async () => {
                          try {
                            await approveQuotationEdit(currentQuote.id, user?.name || 'Manager', 'Edit request approved');
                            showToast('success', 'Edit request approved! Quotation is now in Draft mode for editing.');
                            await loadVersions();
                          } catch(err: any) {
                            showToast('error', err?.message || 'Failed to approve edit request');
                          }
                        }}
                      >
                        Approve Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={XCircle}
                        className="text-xs bg-red-500/10 hover:bg-red-500/20 text-red-600 border border-red-500/30"
                        onClick={async () => {
                          try {
                            await rejectQuotationEdit(currentQuote.id, user?.name || 'Manager', 'Edit request denied');
                            showToast('success', 'Edit request denied. Quotation remains Approved.');
                            await loadVersions();
                          } catch(err: any) {
                            showToast('error', err?.message || 'Failed to deny edit request');
                          }
                        }}
                      >
                        Deny Edit
                      </Button>
                    </>
                  ) : (
                    <span className="text-[11px] text-muted italic">Awaiting Manager Review</span>
                  )}
                </div>
              ) : currentQuote.status === 'Pending Approval' ? (
                <div className="flex items-center gap-1.5">
                  <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 text-xs font-bold">
                    <Clock size={14} /> Pending Approval
                  </span>
                  {canApprove ? (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        icon={CheckCircle2}
                        className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white border-none shadow-xs font-bold"
                        onClick={async () => {
                          try {
                            await approveQuotation(currentQuote.id, user?.name || 'Manager');
                            showToast('success', 'Quotation approved successfully!');
                            await loadVersions();
                          } catch(err: any) {
                            showToast('error', err?.message || 'Failed to approve');
                          }
                        }}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={XCircle}
                        className="text-xs bg-red-500/10 hover:bg-red-500/20 text-red-600 border border-red-500/30"
                        onClick={() => {
                          setRejectReasonInput('');
                          setRejectModalOpen(true);
                        }}
                      >
                        Reject
                      </Button>
                    </>
                  ) : (
                    <span className="text-[11px] text-muted italic">Awaiting Manager Approval</span>
                  )}
                </div>
              ) : currentQuote.status === 'Rejected' ? (
                <div className="flex items-center gap-1.5">
                  <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/10 text-red-600 border border-red-500/20 text-xs font-bold" title={currentQuote.rejectionReason}>
                    <XCircle size={14} /> Rejected {currentQuote.rejectionReason ? `(${currentQuote.rejectionReason})` : ''}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs bg-surface border border-theme-subtle"
                    onClick={async () => {
                      if (!boms || boms.length === 0) {
                        await showAlert(
                          'At least one BOM is required before submitting this quotation for approval. Please add a BOM first.',
                          'BOM Required for Approval'
                        );
                        return;
                      }
                      try {
                        await submitQuotationForApproval(currentQuote.id);
                        showToast('success', 'Resubmitted for approval');
                        await loadVersions();
                      } catch(err: any) {
                        showToast('error', err?.message || 'Failed to resubmit');
                      }
                    }}
                  >
                    Resubmit
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Send}
                    className="text-xs bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30 font-semibold"
                    onClick={async () => {
                      if (!boms || boms.length === 0) {
                        await showAlert(
                          'At least one BOM is required before submitting this quotation for approval. Please add a BOM first.',
                          'BOM Required for Approval'
                        );
                        return;
                      }
                      try {
                        await submitQuotationForApproval(currentQuote.id);
                        showToast('success', 'Quotation submitted for approval!');
                        await loadVersions();
                      } catch(err: any) {
                        showToast('error', err?.message || 'Failed to submit');
                      }
                    }}
                  >
                    Submit for Approval
                  </Button>
                  {canApprove && (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={CheckCircle2}
                      className="text-xs bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 font-bold"
                      onClick={async () => {
                        try {
                          await approveQuotation(currentQuote.id, user?.name || 'Manager');
                          showToast('success', 'Quotation approved directly!');
                          await loadVersions();
                        } catch(err: any) {
                          showToast('error', err?.message || 'Failed to approve');
                        }
                      }}
                    >
                      Quick Approve
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}

          {!isTemplateMode ? (
            <Button 
              variant="primary" 
              icon={isApprovedLocked ? Lock : Save} 
              onClick={() => handleSave()} 
              disabled={isSaving || isApprovedLocked} 
              className={`text-xs ${isApprovedLocked ? 'opacity-60 cursor-not-allowed bg-slate-600 border-none' : ''}`}
              title={isApprovedLocked ? 'Quotation is locked. Request edit approval from management to make changes.' : 'Save Quotation'}
            >
              {isSaving ? 'Saving...' : isApprovedLocked ? 'Locked (Approved)' : 'Save Quotation'}
            </Button>
          ) : (
            <Button variant="primary" icon={Save} onClick={() => {
              setTemplateSaveName(templateSaveName || subject || '');
              setShowSaveAsTemplateModal(true);
            }} className="text-xs bg-purple-600 hover:bg-purple-500 text-white border-none shadow-xs">
              {editTemplateId ? 'Update Template' : 'Save Template'}
            </Button>
          )}
        </div>
      </div>

      {/* LOCKED BANNER */}
      {isApprovedLocked && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-6 py-2.5 flex items-center justify-between text-xs shrink-0">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-medium">
            <Lock size={15} className="shrink-0" />
            <span>
              <strong>Quotation is {currentQuote?.status} & Locked:</strong> Direct editing is disabled.
              {currentQuote?.status === 'Pending Edit Approval' 
                ? ` Edit request (${currentQuote?.rejectionReason || 'Under Review'}) is awaiting manager approval.` 
                : ' To modify this quotation, request edit approval from management.'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {selectedLeadId && (
              <Button
                variant="primary"
                size="sm"
                icon={Plus}
                onClick={handleCreateNewVersion}
                disabled={isCreatingVersion}
                className="text-xs bg-rex-600 hover:bg-rex-500 text-white font-bold rounded-none h-6 px-2.5"
                title="Create a new editable version (-1, -2, -3) copying all data from this quotation"
              >
                {isCreatingVersion ? 'Creating...' : 'New Version'}
              </Button>
            )}
            {currentQuote?.status === 'Approved' && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditReasonInput('');
                  setShowRequestEditModal(true);
                }}
                className="text-xs bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 font-bold rounded-none h-6 px-2.5"
              >
                Request Edit Approval
              </Button>
            )}
          </div>
        </div>
      )}

      {/* TOASTS */}
      {toast && (
        <div className={'absolute top-20 right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-xl text-white text-sm font-semibold ' + (toast.type === 'success' ? 'bg-green-500' : 'bg-red-500')}>
          <span>{toast.msg}</span>
          <button onClick={() => setToast(null)}><X size={14}/></button>
        </div>
      )}

      {/* HISTORY PANEL */}
      {showHistory && (
        <div className="border-b border-theme-subtle bg-surface/40 px-5 py-3 shrink-0">
          <div className="flex items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-bold text-muted uppercase tracking-widest">Quotation History</span>
              <span className="text-[10px] text-muted">({mainVersions.length} saved)</span>
            </div>
            <button
              type="button"
              onClick={handleCreateNewVersion}
              disabled={isCreatingVersion || !selectedLeadId}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rex-600 hover:bg-rex-500 disabled:opacity-50 text-white text-[11px] font-bold shadow-xs transition-colors cursor-pointer"
              title="Create new quotation version (-1, -2, -3) copying current data"
            >
              <Plus size={13} /> {isCreatingVersion ? 'Creating...' : 'Add Version'}
            </button>
          </div>
          <div className="flex gap-2 flex-wrap items-stretch">
            {mainVersions.length === 0 ? (
              <p className="text-xs text-muted italic py-2">No saved versions yet.</p>
            ) : (
              mainVersions.map(v => {
                let vParsed: any = {};
                try { vParsed = typeof v.data === 'string' ? JSON.parse(v.data || '{}') : (v.data || {}); } catch {}
                const vQuoNo = v.quotationNo || vParsed.quotationNo || `v${v.version}`;
                return (
                  <div key={v.id} className={`flex items-center gap-2 bg-surface border rounded-xl px-3 py-2 text-xs ${v.id === currentId ? 'border-rex-500/50 bg-rex-500/5' : 'border-theme-subtle/40'}`}>
                    <div>
                      <div className="font-bold text-primary flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono">{vQuoNo}</span>
                        <span className="text-[10px] text-muted font-mono">v{v.version}</span>
                        {v.id === currentId && <span className="text-[9px] bg-green-500/20 text-green-500 px-1.5 py-0.5 rounded-full font-mono">ACTIVE</span>}
                        {v.status && <span className="text-[9px] bg-surface2 text-muted px-1.5 py-0.5 rounded-full">{v.status}</span>}
                      </div>
                      <div className="text-[10px] text-muted">
                        {v.date ? String(v.date).slice(0,10) : ''} · {formatCurrency(v.totalAmount || 0, false, v.currency || currency || 'LKR')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => handleLoadVersion(v)}
                        className="flex items-center gap-1 px-2 py-1 bg-rex-500/10 text-rex-500 rounded-lg hover:bg-rex-500/20 transition-colors text-[11px] font-semibold">
                        <RotateCcw size={11} /> Load
                      </button>
                      {isAdmin && (
                        <button 
                          onClick={() => handleDeleteVersion(v)}
                          className="p-1 text-muted/60 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                          title={`Delete Version v${v.version}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <button
              type="button"
              onClick={handleCreateNewVersion}
              disabled={isCreatingVersion || !selectedLeadId}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 border-2 border-dashed border-rex-500/40 hover:border-rex-500 bg-rex-500/5 hover:bg-rex-500/10 text-rex-600 dark:text-rex-400 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              title="Copy current quotation data into a new version (-1, -2, -3)"
            >
              <Plus size={16} />
              <span>{isCreatingVersion ? 'Creating...' : 'New Version'}</span>
            </button>
          </div>
        </div>
      )}

      {/* MAIN SPLIT AREA */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* LEFT COLUMN: BUILDER CANVAS */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-surface/20">

        {/* Section 1: Document Details */}
        <GlassCard className="border border-theme-subtle/40/40 overflow-visible">
          <div className="flex items-center justify-between px-5 py-3 border-b border-theme-subtle/10 bg-surface/30">
            <div className="flex items-center gap-2">
              <FileText size={14} className="text-muted" />
              <h2 className="text-[11px] font-medium text-secondary">Document Details</h2>
            </div>
            {selectedLeadId && (
              <div className="flex gap-2">
                <span className="flex items-center gap-1.5 text-[10px] text-emerald-500 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Customer Linked
                </span>
                {leadGrns.length > 0 && (
                  <span className="flex items-center gap-1.5 text-[10px] text-blue-500 bg-blue-500/10 px-2.5 py-1 rounded-full border border-blue-500/20" title={leadGrns.map((g: any) => g.items).join(', ')}>
                    <Package size={12} className="text-blue-500" />
                    {leadGrns.length} Sample(s) Received
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="p-5">
            {isTemplateMode && (
              <div className="mb-4 p-3 bg-purple-500/10 border border-purple-500/25 rounded-xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Bookmark size={16} className="text-purple-500 shrink-0" />
                  <div>
                    <span className="text-xs font-bold text-purple-600 dark:text-purple-300">Template Blueprint Mode</span>
                    <p className="text-[10px] text-muted">Customer details are omitted in templates. Configure default BOMs, operations, materials, and pricing below.</p>
                  </div>
                </div>
                <button 
                  type="button" 
                  onClick={() => {
                    setSearchParams({});
                    showToast('success', 'Switched to Quotation mode! Select a customer below to create a quotation.');
                  }}
                  className="px-2.5 py-1 text-[11px] font-bold text-rex-600 dark:text-rex-400 border border-rex-500/30 rounded-lg hover:bg-rex-500/10 shrink-0 transition-colors"
                >
                  Create Quote with This
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-6">
              
              {/* Left Column */}
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <div className="flex items-center gap-2">
                      <label className="block text-[11px] font-bold text-muted uppercase">Select Type:</label>
                      <div className="inline-flex rounded-lg bg-surface2/60 p-0.5 border border-theme-subtle">
                        <button
                          type="button"
                          onClick={() => {
                            setClientType('customer');
                            setCustomerName('');
                            setSelectedLeadId(null);
                          }}
                          className={`px-2.5 py-0.5 text-[11px] font-bold rounded-md transition-all flex items-center gap-1.5 ${
                            clientType === 'customer' 
                              ? 'bg-blue-600 text-white shadow-sm' 
                              : 'text-muted hover:text-primary'
                          }`}
                        >
                          <Building2 size={12} /> Customer
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setClientType('lead');
                            setCustomerName('');
                            setSelectedLeadId(null);
                          }}
                          className={`px-2.5 py-0.5 text-[11px] font-bold rounded-md transition-all flex items-center gap-1.5 ${
                            clientType === 'lead' 
                              ? 'bg-purple-600 text-white shadow-sm' 
                              : 'text-muted hover:text-primary'
                          }`}
                        >
                          <UserCheck size={12} /> Lead
                        </button>
                      </div>
                    </div>

                    {clientType === 'customer' && (
                      <button type="button" onClick={() => setShowAddCustomer(true)} className="text-[10px] text-blue-500 hover:underline flex items-center gap-1 border border-blue-500/30 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 hover:bg-blue-500/10 transition-colors">
                        <Plus size={10} /> Add New Customer
                      </button>
                    )}
                  </div>

                  <LeadSearchInput
                    clientType={clientType}
                    value={customerName}
                    onChange={setCustomerName}
                    onSelect={handleSelectLeadOrCustomer}
                    items={clientType === 'customer' ? (customers || []) : (leads || [])}
                    className={docInputClass + " " + (selectedLeadId ? (clientType === 'customer' ? "border-blue-500/40" : "border-purple-500/40") : "")}
                  />

                  {clientType === 'lead' && selectedLead?.description && (
                    <div className="mt-2 p-2.5 bg-purple-500/10 border border-purple-500/20 rounded-lg text-xs">
                      <p className="text-[10px] font-bold text-purple-600 dark:text-purple-300 uppercase tracking-wider mb-0.5 flex items-center gap-1">
                        <FileText size={11} /> Lead Requirement / Description:
                      </p>
                      <p className="text-secondary leading-relaxed text-[11px]">{selectedLead.description}</p>
                    </div>
                  )}
                </div>
                
                <div>
                  <label className="block text-[11px] text-muted mb-1.5">Subject / Re: <span className="text-red-400">*</span></label>
                  <input type="text" value={subject} onChange={e => setSubject(e.target.value)}
                    placeholder="e.g. Supply and fabrication of..." className={docInputClass} />
                </div>

                <div>
                  <label className="block text-[11px] text-muted mb-1.5">Company / Customer Address</label>
                  <textarea
                    rows={2}
                    value={customerAddress}
                    onChange={e => setCustomerAddress(e.target.value)}
                    placeholder="e.g. No. 128, Panchikawatta Road,&#10;Colombo 10"
                    className={docInputClass + " resize-none"}
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-muted mb-1.5">Customer VAT No.</label>
                  <input
                    type="text"
                    value={vatNo || tinNo}
                    onChange={e => {
                      setVatNo(e.target.value)
                      setTinNo(e.target.value)
                    }}
                    placeholder="e.g. 104106470-7000"
                    className={docInputClass}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[11px] text-muted">Attention To</label>
                      {availableContacts.length > 0 && (
                        <span className="text-[10px] text-muted">
                          {availableContacts.length} contact{availableContacts.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input type="text" value={attention} onChange={e => setAttention(e.target.value)}
                        placeholder="Mr. / Ms." className={`${docInputClass} pr-7`} />
                      {availableContacts.length > 0 && (
                        <>
                          <select 
                            className="absolute right-0 top-0 bottom-0 w-8 opacity-0 cursor-pointer z-10"
                            onChange={e => e.target.value && setAttention(e.target.value)}
                            title="Select from contacts"
                            value=""
                          >
                            <option value="">(Select Contact)</option>
                            {availableContacts.map((c, i) => (
                              <option key={i} value={c.name}>
                                {c.name} {c.designation ? `(${c.designation})` : (c.roleTag ? `(${c.roleTag})` : '')}
                              </option>
                            ))}
                          </select>
                          <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-muted border-l border-theme-subtle pl-1.5 flex items-center justify-center">
                            <ChevronDown size={14} />
                          </div>
                        </>
                      )}
                    </div>

                    {/* Clickable Contact Chips */}
                    {availableContacts.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {availableContacts.map((c, i) => {
                          const isSelected = attention.toLowerCase().includes(c.name.toLowerCase());
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => setAttention(c.name)}
                              className={`text-[10px] px-2 py-0.5 rounded-full border transition-all flex items-center gap-1 ${
                                isSelected 
                                  ? 'bg-blue-600/15 border-blue-500 text-blue-500 font-bold shadow-sm' 
                                  : 'bg-surface border-theme-subtle/70 text-secondary hover:border-primary/50 hover:text-primary'
                              }`}
                              title={`Click to set Attn: ${c.name}${c.designation ? ` (${c.designation})` : ''}${c.phone ? ` • ${c.phone}` : ''}`}
                            >
                              <span>{c.name}</span>
                              {c.designation ? (
                                <span className="opacity-70 text-[9px]">({c.designation})</span>
                              ) : c.roleTag ? (
                                <span className="opacity-60 text-[9px]">({c.roleTag})</span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  {/* Terms Preset Selector */}
                  <div className="bg-surface2/60 border border-theme-subtle/60 rounded-xl p-2.5 mb-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-bold text-primary flex items-center gap-1 uppercase tracking-wider">
                        <FileText size={12} className="text-rex-500" />
                        Terms & Conditions Preset
                      </label>
                      <span className="text-[9px] text-muted">From Settings</span>
                    </div>
                    <select
                      value={selectedTermsPresetId}
                      onChange={e => handleSelectTermsPreset(e.target.value)}
                      className={docInputClass + " bg-surface font-medium text-xs"}
                    >
                      <option value="">-- Choose Preset (Payment, Validity & Delivery) --</option>
                      {termsPresets.map(tp => (
                        <option key={tp.id} value={tp.id}>
                          {tp.name} ({tp.validity}) {tp.isDefault ? '★ (Default)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-muted mb-1.5">Payment Terms</label>
                    <input type="text" value={custTerms} onChange={e => setCustTerms(e.target.value)}
                      placeholder="e.g. 30 days credit" className={docInputClass} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] text-muted mb-1.5">Validity</label>
                    <input type="text" value={custValidity} onChange={e => setCustValidity(e.target.value)}
                      placeholder="e.g. 30 Days" className={docInputClass} />
                  </div>
                  <div>
                    <label className="block text-[11px] text-muted mb-1.5">Delivery Terms</label>
                    <input type="text" value={custDelivery} onChange={e => setCustDelivery(e.target.value)}
                      placeholder="e.g. Ex-works" className={docInputClass} />
                  </div>
                </div>

                {/* Bank Account for Remittance */}
                <div className="bg-surface2/60 border border-theme-subtle/60 rounded-xl p-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-bold text-primary flex items-center gap-1 uppercase tracking-wider">
                      <Landmark size={12} className="text-rex-500" />
                      Remittance Bank Account
                    </label>
                    <span className="text-[9px] text-muted">From Settings</span>
                  </div>
                  <select
                    value={bankDetailId}
                    onChange={e => setBankDetailId(e.target.value)}
                    className={docInputClass + " bg-surface font-medium text-xs"}
                  >
                    {bankAccounts.map((b: any) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} — A/C {b.accountNumber} ({b.branchName || 'Main'}{b.isDefault ? ' · Default' : ''})
                      </option>
                    ))}
                    <option value="none">— Do Not Show Bank Details on Quotation —</option>
                  </select>
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] text-muted mb-1.5">Quotation No <span className="text-red-400">*</span> {Boolean(currentId) && !cloneIdParam && <span className="text-[10px] text-amber-500 ml-1">(Locked)</span>}</label>
                    <input type="text" value={quotationNo} onChange={e => { if (!currentId || cloneIdParam) setQuotationNo(e.target.value); }} readOnly={Boolean(currentId) && !cloneIdParam}
                      placeholder="Auto-generated on selection" className={`${docInputClass} ${Boolean(currentId) && !cloneIdParam ? 'opacity-75 cursor-not-allowed' : ''}`} />
                  </div>
                  <div>
                    <label className="block text-[11px] text-muted mb-1.5">Date <span className="text-red-400">*</span></label>
                    <input type="date" value={quoDate} onChange={e => setQuoDate(e.target.value)} className={docInputClass} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] text-muted mb-1.5">Validity</label>
                    <input type="text" value={custValidity} onChange={e => setCustValidity(e.target.value)}
                      placeholder="30 Days" className={docInputClass} />
                  </div>
                  <div>
                    <label className="block text-[11px] text-muted mb-1.5">Currency</label>
                    <select value={currency} onChange={e => setCurrency(e.target.value)} className={docInputClass}>
                      <option value="LKR">LKR - Sri Lankan Rupee</option>
                      {currencies?.map((c: any) => (
                        <option key={c.code} value={c.code}>{c.code} - {c.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-theme-subtle/30">
                  <div>
                    <label className="block text-[10px] text-muted/70 mb-1">Doc No</label>
                    <input type="text" value={docNo} onChange={e => setDocNo(e.target.value)}
                      className={docInputClass + " text-[10px] px-2"} />
                  </div>
                  <div>
                    <label className="block text-[10px] text-muted/70 mb-1">Issue No</label>
                    <input type="text" value={issueNo} onChange={e => setIssueNo(e.target.value)}
                      className={docInputClass + " text-[10px] px-2"} />
                  </div>
                  <div>
                    <label className="block text-[10px] text-muted/70 mb-1">Created By</label>
                    <input type="text" value={user?.name || ''} disabled
                      className={docInputClass + " text-[10px] px-2 opacity-60"} />
                  </div>
                </div>

                <div className="pt-2 border-t border-theme-subtle/30">
                  <label className="text-[11px] font-medium text-secondary flex items-center justify-between mb-1">
                    <span className="flex items-center gap-1.5">
                      <GitBranch className="w-3.5 h-3.5 text-emerald-500" />
                      Link Product Catalog Quote
                    </span>
                    {linkedProductQuoteNo && (
                      <span className="text-[10px] text-emerald-500 font-semibold bg-emerald-500/10 px-1.5 py-0.5 rounded">Linked</span>
                    )}
                  </label>
                  <select
                    value={linkedProductQuoteNo}
                    onChange={(e) => {
                      const qNo = e.target.value;
                      setLinkedProductQuoteNo(qNo);
                      const found = availableProductQuotes.find((q: any) => q.quotationNo === qNo);
                      setLinkedProductQuoteId(found?.id || '');
                    }}
                    className={docInputClass}
                  >
                    <option value="">-- Standalone (No Product Quote Linked) --</option>
                    {availableProductQuotes.map((q: any) => (
                      <option key={q.id} value={q.quotationNo}>
                        {q.quotationNo} {q.data?.subject ? `(${q.data.subject})` : ''} - LKR {Number(q.totalAmount || 0).toLocaleString()}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-muted/70 mt-1">
                    Link this custom quote with a standard product catalog quotation for the same customer.
                  </p>
                </div>
              </div>
            </div>

            {/* Bottom Row: Scope & Attachments */}
            <div className="mt-6 pt-5 border-t border-theme-subtle/30 grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="col-span-12 md:col-span-8">
                <div className="flex items-center justify-between mb-3">
                  <label className="block text-[12px] font-medium text-secondary">Job Scope / Descriptions</label>
                  <button onClick={addJobItem}
                    className="text-[11px] text-primary hover:text-primary/80 flex items-center gap-1">
                    <Plus size={12} /> Add Scope Item
                  </button>
                </div>
                <div className="space-y-2">
                  {jobItems.map((item, idx) => (
                    <div key={item.id} className="flex gap-3 items-start group">
                      <span className="text-[11px] text-muted/50 mt-2 select-none w-4 text-right">{idx + 1}.</span>
                      <textarea
                        value={item.text}
                        onChange={e => updateJobItem(item.id, e.target.value)}
                        placeholder="Describe the scope of work..."
                        rows={2}
                        className={docInputClass + " flex-1 resize-y min-h-[50px] leading-relaxed"}
                      />
                      <button onClick={() => removeJobItem(item.id)}
                        className="mt-1 p-1.5 text-muted hover:text-red-500 hover:bg-red-500/10 rounded-md transition-colors opacity-0 group-hover:opacity-100">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {jobItems.length === 0 && (
                    <div className="py-4 text-center text-[11px] text-muted/50 bg-surface2/50 rounded-lg border border-dashed border-theme-subtle/50">
                      No scope items added.
                    </div>
                  )}
                </div>
              </div>

              <div className="col-span-12 md:col-span-4">
                <div className="flex items-center justify-between mb-3">
                  <label className="block text-[12px] font-medium text-secondary">Attachments</label>
                  <label className="text-[11px] text-primary hover:text-primary/80 flex items-center gap-1 cursor-pointer">
                    <Plus size={12} /> Add File
                    <input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={handleFileUpload} />
                  </label>
                </div>
                {attachments.length > 0 ? (
                  <div className="flex gap-2 flex-wrap">
                    {attachments.map(att => (
                      <div key={att.id} className="relative w-16 h-16 border border-theme-subtle/40/50 rounded-lg overflow-hidden group bg-surface2">
                        {att.type?.includes('image') || /\.(png|jpe?g|gif|webp|svg)$/i.test(att.name || att.dataUrl || '')
                          ? <img
                              src={resolveFileUrl(att.dataUrl || att.url || '')}
                              alt={att.name || 'Attachment'}
                              onClick={() => { setPreviewAttachment(att); setIsAttachmentPreviewOpen(true); }}
                              title="Click to preview image"
                              className="w-full h-full object-cover cursor-pointer hover:opacity-90 transition-opacity"
                            />
                          : <div
                              onClick={() => { setPreviewAttachment(att); setIsAttachmentPreviewOpen(true); }}
                              title="Click to preview file"
                              className="w-full h-full flex flex-col items-center justify-center text-muted gap-1 cursor-pointer hover:text-primary"
                            >
                              <FileText size={16} />
                              <span className="text-[7px] max-w-full truncate px-1">{att.name}</span>
                            </div>
                        }
                        <button type="button"
                          onClick={(e) => { e.stopPropagation(); setAttachments(prev => prev.filter(a => a.id !== att.id)); }}
                          title="Remove attachment"
                          className="absolute top-1 right-1 p-1 rounded-full bg-black/70 hover:bg-rose-600 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                          <Trash2 size={10} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-4 text-center text-[11px] text-muted/50 bg-surface2/50 rounded-lg border border-dashed border-theme-subtle/50">
                    No attachments.
                  </div>
                )}
                <QuotationAttachmentsModal
                  isOpen={isAttachmentPreviewOpen}
                  onClose={() => setIsAttachmentPreviewOpen(false)}
                  quotationNo={quotationNo || 'Draft'}
                  attachments={attachments}
                  customerName={customerName}
                  initialAttachment={previewAttachment}
                />
              </div>
            </div>
          </div>
        </GlassCard>

        {/* Section 2: BOMs */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-secondary flex items-center gap-2">
              <Briefcase size={16} /> Bill of Materials
            </h2>
            <Button variant="primary" size="sm" icon={Plus} onClick={addBOM}>Add BOM Part</Button>
          </div>

          {boms.map((bom, bomIdx) => {
            const autoMatTotal = bom.autoMats.reduce((s, m) => s + Number(m.platePrice) + Number(m.shaftPrice), 0)
            const manualMatTotal = bom.manualMats.reduce((s, m) => s + Number(m.qty) * Number(m.unitPrice), 0)
            let machCost = 0;
            if (bom.procState) {
                machCost = Object.values(bom.procState).reduce((s, p) => s + (Number(p.quoHr || 0) * Number(p.hrRate || p.rate || 0)) + (Number(p.setTime || 0) * Number(p.setTimeRate || 0)), 0)
            }
            const laserCost = getBomLaserTotal(bom);
            const bomBaseCost = autoMatTotal + manualMatTotal + machCost;
            const bomScPct = bom.serviceChargePct !== undefined ? Number(bom.serviceChargePct) : 2.5;
            const bomScAmt = Math.round(bomBaseCost * (Math.max(0, bomScPct) / 100) * 100) / 100;
            const bomTotal = bomBaseCost + bomScAmt + laserCost;

            return (
            <GlassCard key={bom.id} className="p-0 overflow-hidden">
              <div 
                className="flex items-center justify-between p-4 bg-surface2/50 cursor-pointer border-b border-theme-subtle"
              >
                <div className="flex items-center gap-3 flex-1">
                  <button onClick={() => updateBOM(bom.id, { collapsed: !bom.collapsed })} className="p-1 hover:bg-surface rounded text-muted hover:text-primary">
                    {bom.collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                  </button>
                  <div className="flex flex-col gap-1 w-full max-w-lg">
                    <input 
                      type="text" 
                      value={bom.title} 
                      onChange={e => updateBOM(bom.id, { title: e.target.value })} 
                      className="bg-transparent font-bold text-primary outline-none focus:border-b focus:border-rex-500 w-full" 
                      onClick={e => e.stopPropagation()}
                      placeholder="BOM Title"
                    />
                    <input 
                      type="text" 
                      value={bom.description || ''} 
                      onChange={e => updateBOM(bom.id, { description: e.target.value })} 
                      className="bg-transparent text-xs text-muted outline-none focus:border-b focus:border-rex-500 w-full" 
                      onClick={e => e.stopPropagation()}
                      placeholder="Optional detailed description..."
                    />
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-xs font-mono font-bold bg-rex-500/10 text-rex-600 px-3 py-1 rounded-lg">
                    {formatCurrency(bomTotal)}
                  </span>
                  <button onClick={(e) => { e.stopPropagation(); removeBOM(bom.id); }} className="text-red-500/60 hover:text-red-500 p-2 rounded transition-colors">
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>

              {!bom.collapsed && (
                <div className="p-5 space-y-5">
                    {/* Plate / Rod Materials */}
                    <div className="border border-theme-subtle/50 rounded-xl bg-surface/20 shadow-sm mb-5 overflow-hidden">
                      <div className="flex justify-between items-center px-4 py-3 bg-white dark:bg-surface border-b border-theme-subtle/40 cursor-pointer hover:bg-surface2/40 transition-colors shadow-[0_1px_3px_rgba(0,0,0,0.02)]" onClick={() => updateBOM(bom.id, { autoCollapsed: !bom.autoCollapsed })}>
                        <div className="flex items-center gap-3">
                          <button className="p-1 rounded-md text-muted hover:text-primary hover:bg-surface transition-colors">
                            {bom.autoCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                          </button>
                          <h3 className="text-[13px] font-semibold text-secondary">Plate or Rod Sizes (mm)</h3>
                          {bom.autoMats.length > 0 && <span className="text-[10px] font-mono bg-primary/10 text-primary px-2 py-0.5 rounded border border-primary/20">{bom.autoMats.length} Items</span>}
                        </div>
                        <Button variant="ghost" className="border border-theme-subtle/50 bg-surface shadow-sm h-7 text-[11px]" size="sm" icon={Plus} onClick={(e) => { e.stopPropagation(); addAutoMat(bom.id); }}>Add Row</Button>
                      </div>
                      <div className={`overflow-x-auto transition-all ${bom.autoCollapsed ? "hidden" : "block"}`}>
                        <table className="w-full text-left min-w-[860px]">
                          <thead>
                            <tr className="bg-surface/50 border-b border-theme-subtle/30 text-[10px] uppercase tracking-wider text-muted font-bold">
                              <th className="px-4 py-2.5">Material</th>
                              <th className="px-3 py-2.5">Width</th>
                              <th className="px-3 py-2.5">Length</th>
                              <th className="px-3 py-2.5">Supplier</th>
                              <th className="px-3 py-2.5">Thick</th>
                              <th className="px-3 py-2.5">Dia Ø</th>
                              <th className="px-3 py-2.5 w-16">Qty</th>
                              <th className="px-3 py-2.5 w-24">Unit Price</th>
                              <th className="px-4 py-2.5 text-right">Plate ({currency === 'USD' ? '$' : 'Rs'})</th>
                              <th className="px-4 py-2.5 text-right">Shaft ({currency === 'USD' ? '$' : 'Rs'})</th>
                              <th className="px-3 py-2.5 w-10"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {bom.autoMats.map((mat, i) => (
                              <tr key={mat.id} className="border-b border-theme-subtle/10 hover:bg-surface/30 transition-colors group">
                                <td className="p-0">
                                  <MatSearchInput
                                    value={mat.material}
                                    onChange={v => updateAutoMat(bom.id, mat.id, 'material', v)}
                                    onSelect={(name, price) => {
                                      updateAutoMat(bom.id, mat.id, 'material', name);
                                      if (price) {
                                        const isUSD = currency === 'USD' || currency === '$';
                                        const exRate = Number((currencies?.find(c => c.code === currency) || {}).exchangeRate || (isUSD ? 310 : 1));
                                        const resolvedPrice = isUSD && exRate > 0 ? Number((price / exRate).toFixed(4)) : price;
                                        updateAutoMat(bom.id, mat.id, 'unitPrice', resolvedPrice);
                                      }
                                    }}
                                    inventory={inventory}
                                    className="w-full min-w-[120px]"
                                  />
                                </td>
                                <td className="p-0"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} className={tableInputClass + " group-hover:bg-transparent"} value={mat.width} onChange={e => updateAutoMat(bom.id, mat.id, 'width', e.target.value)} /></td>
                                <td className="p-0"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} className={tableInputClass + " group-hover:bg-transparent"} value={mat.length} onChange={e => updateAutoMat(bom.id, mat.id, 'length', e.target.value)} /></td>
                                <td className="p-0"><input type="text" className={tableInputClass + " group-hover:bg-transparent"} value={mat.supplier} onChange={e => updateAutoMat(bom.id, mat.id, 'supplier', e.target.value)} /></td>
                                <td className="p-0"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} className={tableInputClass + " group-hover:bg-transparent"} value={mat.thick} onChange={e => updateAutoMat(bom.id, mat.id, 'thick', e.target.value)} /></td>
                                <td className="p-0"><input type="text" className={tableInputClass + " group-hover:bg-transparent"} value={mat.dia} onChange={e => updateAutoMat(bom.id, mat.id, 'dia', e.target.value)} /></td>
                                <td className="p-0"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} className={tableInputClass + " group-hover:bg-transparent"} value={mat.qty} onChange={e => updateAutoMat(bom.id, mat.id, 'qty', e.target.value)} /></td>
                                <td className="p-0"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} className={tableInputClass + " group-hover:bg-transparent"} value={mat.unitPrice} onChange={e => updateAutoMat(bom.id, mat.id, 'unitPrice', e.target.value)} /></td>
                                <td className="px-4 py-2.5 text-right font-mono text-[11px] font-semibold text-primary">{mat.platePrice > 0 ? formatCurrency(mat.platePrice, false, currency) : <span className="text-muted/30">-</span>}</td>
                                <td className="px-4 py-2.5 text-right font-mono text-[11px] font-semibold text-primary">{mat.shaftPrice > 0 ? formatCurrency(mat.shaftPrice, false, currency) : <span className="text-muted/30">-</span>}</td>
                                <td className="px-3 py-2.5 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => openLaserModal(bom.id, mat)}
                                      className="text-amber-500 hover:text-amber-600 hover:bg-amber-500/10 p-1.5 rounded transition-colors"
                                      title="Add Laser Cutting Costing"
                                    >
                                      <Zap size={13} />
                                    </button>
                                    <button onClick={() => removeAutoMat(bom.id, mat.id)} className="text-muted/50 hover:text-red-500 hover:bg-red-500/10 p-1.5 rounded transition-colors opacity-0 group-hover:opacity-100"><Trash2 size={13} /></button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                            {bom.autoMats.length === 0 && (
                              <tr><td colSpan={11} className="py-6 text-center text-[11px] text-muted italic">No plate or rod materials added yet.</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Manual Materials */}
                    <div className="border border-theme-subtle/50 rounded-xl bg-surface/20 shadow-sm mb-5 overflow-hidden">
                      <div className="flex justify-between items-center px-4 py-3 bg-white dark:bg-surface border-b border-theme-subtle/40 cursor-pointer hover:bg-surface2/40 transition-colors shadow-[0_1px_3px_rgba(0,0,0,0.02)]" onClick={() => updateBOM(bom.id, { manualCollapsed: !bom.manualCollapsed })}>
                        <div className="flex items-center gap-3">
                          <button className="p-1 rounded-md text-muted hover:text-primary hover:bg-surface transition-colors">
                            {bom.manualCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                          </button>
                          <h3 className="text-[13px] font-semibold text-secondary">Manually Calculated Materials</h3>
                          {bom.manualMats.length > 0 && <span className="text-[10px] font-mono bg-primary/10 text-primary px-2 py-0.5 rounded border border-primary/20">{bom.manualMats.length} Items</span>}
                        </div>
                        <Button variant="ghost" className="border border-theme-subtle/50 bg-surface shadow-sm h-7 text-[11px]" size="sm" icon={Plus} onClick={(e) => { e.stopPropagation(); addManualMat(bom.id); }}>Add Row</Button>
                      </div>
                      <div className={`overflow-x-auto transition-all ${bom.manualCollapsed ? "hidden" : "block"}`}>
                        <table className="w-full text-left min-w-[640px]">
                          <thead>
                            <tr className="bg-surface/50 border-b border-theme-subtle/30 text-[10px] uppercase tracking-wider text-muted font-bold">
                              <th className="px-4 py-2.5">Material</th>
                              <th className="px-3 py-2.5">Supplier</th>
                              <th className="px-3 py-2.5">Price Mode</th>
                              <th className="px-3 py-2.5 w-24">Unit Price</th>
                              <th className="px-3 py-2.5 w-20">Qty</th>
                              <th className="px-4 py-2.5 text-right">Price ({currency === 'USD' ? '$' : 'Rs'})</th>
                              <th className="px-3 py-2.5 w-10"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {bom.manualMats.map((mat, i) => (
                              <tr key={mat.id} className="border-b border-theme-subtle/10 hover:bg-surface/30 transition-colors group">
                                <td className="p-0">
                                  <MatSearchInput
                                    value={mat.material}
                                    onChange={v => updateManualMat(bom.id, mat.id, 'material', v)}
                                    onSelect={(name, price) => {
                                      updateManualMat(bom.id, mat.id, 'material', name);
                                      if (price) {
                                        const isUSD = currency === 'USD' || currency === '$';
                                        const exRate = Number((currencies?.find(c => c.code === currency) || {}).exchangeRate || (isUSD ? 310 : 1));
                                        const resolvedPrice = isUSD && exRate > 0 ? Number((price / exRate).toFixed(4)) : price;
                                        updateManualMat(bom.id, mat.id, 'unitPrice', resolvedPrice);
                                      }
                                    }}
                                    inventory={inventory}
                                    className="w-full min-w-[120px]"
                                  />
                                </td>
                                <td className="p-0"><input type="text" className={tableInputClass + " group-hover:bg-transparent"} value={mat.supplier} onChange={e => updateManualMat(bom.id, mat.id, 'supplier', e.target.value)} /></td>
                                <td className="p-0">
                                  <select className={tableInputClass + " group-hover:bg-transparent"} value={mat.priceMode} onChange={e => updateManualMat(bom.id, mat.id, 'priceMode', e.target.value)}>
                                    <option value="-">-</option>
                                    <option value="per kg">per kg</option>
                                    <option value="per unit">per unit</option>
                                    <option value="lump sum">lump sum</option>
                                  </select>
                                </td>
                                <td className="p-0"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} className={tableInputClass + " group-hover:bg-transparent"} value={mat.unitPrice} onChange={e => updateManualMat(bom.id, mat.id, 'unitPrice', e.target.value)} /></td>
                                <td className="p-0"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} className={tableInputClass + " group-hover:bg-transparent"} value={mat.qty} onChange={e => updateManualMat(bom.id, mat.id, 'qty', e.target.value)} /></td>
                                <td className="px-4 py-2.5 text-right font-mono text-[11px] font-semibold text-primary">{mat.unitPrice * mat.qty > 0 ? formatCurrency(mat.unitPrice * mat.qty, false, currency) : <span className="text-muted/30">-</span>}</td>
                                <td className="px-3 py-2.5 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => openLaserModal(bom.id, mat)}
                                      className="text-amber-500 hover:text-amber-600 hover:bg-amber-500/10 p-1.5 rounded transition-colors"
                                      title="Add Laser Cutting Costing"
                                    >
                                      <Zap size={13} />
                                    </button>
                                    <button onClick={() => removeManualMat(bom.id, mat.id)} className="text-muted/50 hover:text-red-500 hover:bg-red-500/10 p-1.5 rounded transition-colors opacity-0 group-hover:opacity-100"><Trash2 size={13} /></button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                            {bom.manualMats.length === 0 && (
                              <tr><td colSpan={7} className="py-6 text-center text-[11px] text-muted italic">No manual materials added yet.</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Machining Table */}
                    <div className="border border-theme-subtle/50 rounded-xl bg-surface/20 shadow-sm mb-4 overflow-hidden">
                      <div className="flex justify-between items-center px-4 py-3 bg-white dark:bg-surface border-b border-theme-subtle/40 cursor-pointer hover:bg-surface2/40 transition-colors shadow-[0_1px_3px_rgba(0,0,0,0.02)]" onClick={() => updateBOM(bom.id, { machiningCollapsed: !bom.machiningCollapsed })}>
                        <div className="flex items-center gap-3">
                          <button className="p-1 rounded-md text-muted hover:text-primary hover:bg-surface transition-colors">
                            {bom.machiningCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                          </button>
                          <h3 className="text-[13px] font-semibold text-secondary">Machining Operations</h3>
                        </div>
                      </div>
                      <div className={`overflow-x-auto transition-all ${bom.machiningCollapsed ? "hidden" : "block"}`}>
                        <table className="w-full text-left">
                          <thead>
                            <tr className="bg-surface/50 border-b border-theme-subtle/30 text-[10px] uppercase tracking-wider text-muted font-bold">
                              <th className="px-4 py-2.5">Process</th>
                              <th className="px-3 py-2.5 w-24">Est. Hr</th>
                              <th className="px-3 py-2.5 w-24">Set Time</th>
                              <th className="px-3 py-2.5 w-24">Quo. Hr</th>
                              <th className="px-3 py-2.5 w-56">Rates</th>
                              <th className="px-4 py-2.5 text-right w-32">Sub Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-theme-subtle/20">
                            {EXCEL_PROCESSES.map((group, gIdx) => (
                              <React.Fragment key={gIdx}>
                                <tr className="bg-surface2/30">
                                  <td colSpan={6} className="px-4 py-2 text-[10.5px] font-black text-red-500/90 uppercase tracking-widest">{group.group}</td>
                                </tr>
                                {group.items.map(proc => {
                                  const st = bom.procState?.[proc.name]
                                  if (!st) return null
                                  const hrRate = Number(st.hrRate || proc.hrRate || proc.rate || 0)
                                  const setTimeRate = Number(st.setTimeRate || proc.setTimeRate || 0)
                                  const subTotal = (Number(st.quoHr || 0) * hrRate) + (Number(st.setTime || 0) * setTimeRate)
                                  return (
                                    <tr key={proc.name} className="hover:bg-primary/5 dark:hover:bg-primary/10 transition-colors group">
                                      <td className="pl-8 pr-4 py-1.5 text-[11px] text-secondary font-medium group-hover:text-primary border-r border-theme-subtle/10 relative before:content-[''] before:absolute before:left-4 before:top-1/2 before:-translate-y-1/2 before:w-1.5 before:h-1.5 before:border-l before:border-b before:border-theme-subtle/50">{proc.name}</td>
                                      <td className="p-0 border-r border-theme-subtle/10"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} className={tableInputClass + " group-hover:bg-transparent"} value={st.estHr} onChange={e => handleProcChange(bom.id, proc.name, 'estHr', e.target.value)} placeholder="-" /></td>
                                      <td className="p-0 border-r border-theme-subtle/10"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} className={tableInputClass + " group-hover:bg-transparent"} value={st.setTime} onChange={e => handleProcChange(bom.id, proc.name, 'setTime', e.target.value)} placeholder="-" /></td>
                                      <td className="p-0 border-r border-theme-subtle/10"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} className={tableInputClass + " font-bold text-primary group-hover:bg-transparent"} value={st.quoHr} onChange={e => handleProcChange(bom.id, proc.name, 'quoHr', e.target.value)} placeholder="-" /></td>
                                      <td className="px-3 py-1.5 text-[10px] text-muted font-mono whitespace-nowrap border-r border-theme-subtle/10">
                                          <div className="flex gap-2 justify-end">
                                            <span className="text-amber-600/80 font-medium">{currency === 'USD' ? `$ ${hrRate.toFixed(2)}/hr` : `Rs. ${hrRate.toLocaleString()}/hr`}</span>
                                            <span className="text-theme-subtle">|</span>
                                            <span className="text-blue-500/80 font-medium">{currency === 'USD' ? `$ ${setTimeRate.toFixed(2)}/set` : `Rs. ${setTimeRate.toLocaleString()}/set`}</span>
                                          </div>
                                        </td>
                                      <td className="px-4 py-1.5 text-right font-mono text-[11px] font-semibold">{subTotal > 0 ? <span className="text-primary">{formatCurrency(subTotal, false, currency)}</span> : <span className="text-muted/30">-</span>}</td>
                                    </tr>
                                  )
                                })}
                              </React.Fragment>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    {/* Laser Cutting Section */}
                    <div className="border border-theme-subtle/50 rounded-xl bg-surface/20 shadow-sm mb-4 overflow-hidden">
                      <div
                        className="flex justify-between items-center px-4 py-3 bg-white dark:bg-surface border-b border-theme-subtle/40 cursor-pointer hover:bg-surface2/40 transition-colors shadow-[0_1px_3px_rgba(0,0,0,0.02)]"
                        onClick={() => updateBOM(bom.id, { laserCollapsed: !bom.laserCollapsed })}
                      >
                        <div className="flex items-center gap-3">
                          <button className="p-1 rounded-md text-muted hover:text-primary hover:bg-surface transition-colors">
                            {bom.laserCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                          </button>
                          <Zap size={14} className="text-amber-500" />
                          <h3 className="text-[13px] font-semibold text-secondary">Laser Cutting</h3>
                          {(bom.laserCuttings || []).length > 0 && (
                            <span className="text-[10px] font-mono bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded border border-amber-500/20">
                              {(bom.laserCuttings || []).length} Items
                            </span>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          className="border border-theme-subtle/50 bg-surface shadow-sm h-7 text-[11px]"
                          size="sm"
                          icon={Plus}
                          onClick={(e) => { e.stopPropagation(); openLaserModal(bom.id); }}
                        >
                          Add Laser
                        </Button>
                      </div>
                      <div className={`overflow-x-auto transition-all ${bom.laserCollapsed ? "hidden" : "block"}`}>
                        <table className="w-full text-left min-w-[780px]">
                          <thead>
                            <tr className="bg-surface/50 border-b border-theme-subtle/30 text-[10px] uppercase tracking-wider text-muted font-bold">
                              <th className="px-4 py-2.5">Material &amp; Thick</th>
                              <th className="px-3 py-2.5 text-right">Setting</th>
                              <th className="px-3 py-2.5 text-right">Piercing</th>
                              <th className="px-3 py-2.5 text-right">Cutting</th>
                              <th className="px-3 py-2.5 text-right">M/C Cost</th>
                              <th className="px-3 py-2.5 text-center">OH / Profit</th>
                              <th className="px-4 py-2.5 text-right">Total ({currency === 'USD' ? '$' : 'Rs'})</th>
                              <th className="px-3 py-2.5 w-16"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {(bom.laserCuttings || []).map((l) => (
                              <tr key={l.id} className="border-b border-theme-subtle/10 hover:bg-surface/30 transition-colors group text-[11px]">
                                <td className="px-4 py-2.5 font-semibold text-primary">
                                  <div>{l.material} ({l.thick}mm)</div>
                                  {(l.width || l.length) && (
                                    <div className="text-[10px] text-muted font-mono">{l.width || '-'} × {l.length || '-'} mm | Qty: {l.qty}</div>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono text-secondary">
                                  <div>{formatCurrency(l.settingCost, false, currency)}</div>
                                  <div className="text-[9.5px] text-muted">{l.settingTime}h × {l.settingRate}</div>
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono text-secondary">
                                  <div>{formatCurrency(l.piercingCost, false, currency)}</div>
                                  <div className="text-[9.5px] text-muted">{l.piercingHoles} × {l.piercingRate}</div>
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono text-secondary">
                                  <div>{formatCurrency(l.cuttingCost, false, currency)}</div>
                                  <div className="text-[9.5px] text-muted">{l.cuttingLength}mm × {l.cuttingRate}</div>
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono font-semibold text-primary">
                                  {formatCurrency(l.machineCost, false, currency)}
                                </td>
                                <td className="px-3 py-2.5 text-center font-mono text-[10px] text-muted">
                                  +{l.overheadPct}% / +{l.profitPct}%
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono font-bold text-amber-600 dark:text-amber-400">
                                  {formatCurrency(l.totalPrice, false, currency)}
                                </td>
                                <td className="px-3 py-2.5 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => openLaserModal(bom.id, undefined, l)}
                                      className="text-muted hover:text-primary p-1 rounded"
                                      title="Edit Laser Costing"
                                    >
                                      <Calculator size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => removeLaserItem(bom.id, l.id)}
                                      className="text-muted/50 hover:text-red-500 hover:bg-red-500/10 p-1 rounded transition-colors"
                                      title="Remove"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                            {(bom.laserCuttings || []).length === 0 && (
                              <tr>
                                <td colSpan={8} className="py-5 text-center text-[11px] text-muted italic">
                                  No laser cutting costings added yet. Click the <Zap size={11} className="inline text-amber-500" /> icon on any raw material row to add.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  {/* BOM Cost Summary Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-theme-subtle">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-muted font-semibold">Service Charge (%):</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={bomScPct}
                        onChange={e => updateBOM(bom.id, { serviceChargePct: Number(e.target.value) || 0 })}
                        className="w-20 bg-surface2 border border-theme-subtle rounded-lg px-2 py-1 text-xs font-mono font-bold text-primary text-right outline-none"
                      />
                      <span className="font-mono text-muted">
                        (+ {formatCurrency(bomScAmt, false, currency)})
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-6 text-xs">
                      <div>
                        <span className="text-muted mr-2">Materials:</span>
                        <span className="font-mono font-bold text-primary">{formatCurrency(autoMatTotal + manualMatTotal, false, currency)}</span>
                      </div>
                      <div>
                        <span className="text-muted mr-2">Machining:</span>
                        <span className="font-mono font-bold text-primary">{formatCurrency(machCost, false, currency)}</span>
                      </div>
                      {laserCost > 0 && (
                        <div>
                          <span className="text-muted mr-2">Laser:</span>
                          <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{formatCurrency(laserCost, false, currency)}</span>
                        </div>
                      )}
                      <div>
                        <span className="text-secondary font-black mr-2">BOM Total:</span>
                        <span className="font-mono font-black text-rex-500">{formatCurrency(bomTotal, false, currency)}</span>
                      </div>
                    </div>
                  </div>
                  
                </div>
              )}
            </GlassCard>
            )
          })}
          
          {boms.length === 0 && (
            <div className="p-8 border border-dashed border-theme-subtle rounded-xl text-center text-muted">
               <p className="text-sm">No Bill of Materials added.</p>
               <Button variant="ghost" size="sm" icon={Plus} onClick={addBOM} className="mt-2 text-primary">Add BOM Part</Button>
            </div>
          )}

          {boms.length > 0 && (
            <div className="flex justify-end px-5 py-3 bg-surface border border-theme-subtle/40 rounded-xl">
               <div className="flex items-center gap-4 text-sm">
                 <span className="font-bold text-secondary uppercase tracking-widest text-[11px]">All BOMs Grand Total</span>
                 <span className="font-mono font-black text-lg text-rex-500">{formatCurrency(jobTotalCost, false, currency)}</span>
               </div>
            </div>
          )}
        </div>
        {/* Section 3: Customer Quotation */}
        <div className="flex flex-col md:flex-row gap-5">
            <div className="flex-1 flex flex-col gap-4">
              <div className="border border-theme-subtle/50 rounded-xl bg-surface/20 shadow-sm overflow-hidden">
                <div className="flex justify-between items-center px-4 py-3 bg-gradient-to-r from-surface2 via-surface2/30 to-transparent border-b border-theme-subtle/40">
                  <div className="flex items-center gap-4">
                    <h2 className="text-[13px] font-semibold text-secondary flex items-center gap-2">
                      <User size={16} /> Customer Quotation
                    </h2>
                    <select 
                      value={currency} 
                      onChange={e => handleCurrencyChange(e.target.value)} 
                      className="bg-surface2 border border-theme-subtle/40 rounded-md px-2 py-1 text-[11px] font-bold text-primary outline-none focus:border-rex-500"
                    >
                      <option value="LKR">LKR (Base)</option>
                      {currencies?.map(c => (
                        <option key={c.code} value={c.code}>{c.code} - {c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      icon={isPolishingAll ? Loader2 : Sparkles} 
                      onClick={handleAiPolishAll} 
                      disabled={isPolishingAll || custItems.length === 0}
                      className="text-purple-600 bg-purple-500/10 hover:bg-purple-500/20 font-bold border border-purple-500/20 h-7 text-[11px]"
                    >
                      {isPolishingAll ? 'Polishing...' : '✨ AI Polish All'}
                    </Button>
                    <Button variant="ghost" size="sm" icon={Wand2} onClick={handleOpenMarginModal} className="text-purple-600 bg-purple-500/10 hover:bg-purple-500/20 font-bold border border-purple-500/20 h-7 text-[11px]">✨ Auto-Gen</Button>
                    <Button variant="primary" size="sm" icon={Plus} onClick={addCustItem} className="h-7 text-[11px]">Add Line</Button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left min-w-[920px]">
                    <thead>
                      <tr className="bg-surface/50 border-b border-theme-subtle/30 text-[10px] uppercase tracking-wider text-muted font-bold">
                        <th className="px-4 py-2.5 w-12 text-center">#</th>
                        <th className="px-3 py-2.5 min-w-[240px]">Description</th>
                        <th className="px-3 py-2.5 w-20 min-w-[80px]">Qty</th>
                        <th className="px-3 py-2.5 w-52 min-w-[200px] whitespace-nowrap">Unit Price ({currency === 'USD' ? '$' : 'Rs.'})</th>
                        <th className="px-4 py-2.5 w-48 min-w-[180px] text-right whitespace-nowrap">Total ({currency === 'USD' ? '$' : 'Rs.'})</th>
                        <th className="px-3 py-2.5 w-28 min-w-[110px]">Notes</th>
                        <th className="px-3 py-2.5 w-10"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {custItems.map((item, i) => (
                        <tr key={item.id} className="border-b border-theme-subtle/10 hover:bg-surface/30 transition-colors group">
                          <td className="px-4 py-2 text-xs font-mono text-muted text-center">{i + 1}</td>
                          <td className="p-1">
                            <div className="relative group/desc">
                              <textarea 
                                id={`cust-desc-${item.id}`}
                                value={item.desc || ''} 
                                onChange={e => updateCustItem(item.id, 'desc', e.target.value)} 
                                placeholder="Item / service description..." 
                                className="w-full bg-transparent outline-none text-[11px] font-medium resize-y min-h-[70px] p-2 leading-relaxed block border border-transparent hover:border-theme-subtle/30 focus:border-primary/40 focus:bg-surface rounded pr-36"
                                rows={String(item.desc || '').split('\n').length > 1 ? Math.min(String(item.desc || '').split('\n').length, 8) : 2}
                              />
                              <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const el = document.getElementById(`cust-desc-${item.id}`) as HTMLTextAreaElement | null;
                                    const current = String(item.desc || '');
                                    if (!el) {
                                      updateCustItem(item.id, 'desc', current ? `${current}\n• ` : '• ');
                                      return;
                                    }
                                    const start = el.selectionStart ?? current.length;
                                    const end = el.selectionEnd ?? current.length;
                                    if (start !== end) {
                                      const selected = current.slice(start, end);
                                      const bulleted = selected
                                        .split('\n')
                                        .map(line => (line.trim() && !line.trimStart().startsWith('•') ? `• ${line}` : line))
                                        .join('\n');
                                      const next = current.slice(0, start) + bulleted + current.slice(end);
                                      updateCustItem(item.id, 'desc', next);
                                    } else {
                                      const before = current.slice(0, start);
                                      const after = current.slice(end);
                                      const lineStart = before.lastIndexOf('\n') + 1;
                                      const currentLineBeforeCursor = before.slice(lineStart);
                                      const prefix = currentLineBeforeCursor.length > 0 ? '\n• ' : '• ';
                                      const next = before + prefix + after;
                                      updateCustItem(item.id, 'desc', next);
                                      requestAnimationFrame(() => {
                                        el.focus();
                                        const pos = start + prefix.length;
                                        el.setSelectionRange(pos, pos);
                                      });
                                    }
                                  }}
                                  className="flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold text-primary bg-surface2 hover:bg-surface border border-theme-subtle/40 transition-all opacity-80 group-hover/desc:opacity-100"
                                  title="Insert bullet point"
                                >
                                  <span>•</span>
                                  <span>Bullet</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAiPolishItem(item.id)}
                                  disabled={polishingItemId === item.id}
                                  className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold text-purple-600 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 transition-all opacity-80 group-hover/desc:opacity-100 disabled:opacity-50"
                                  title="Enhance this description using Groq Llama 3.3 AI"
                                >
                                  {polishingItemId === item.id ? (
                                    <Loader2 size={11} className="animate-spin text-purple-600" />
                                  ) : (
                                    <Sparkles size={11} className="text-purple-600" />
                                  )}
                                  <span>{polishingItemId === item.id ? 'Polishing...' : 'AI Polish'}</span>
                                </button>
                              </div>
                            </div>
                          </td>
                          <td className="p-0 min-w-[80px]"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} value={item.qty} onChange={e => updateCustItem(item.id, 'qty', Number(e.target.value))} className={tableInputClass + " min-w-[80px] group-hover:bg-transparent"} /></td>
                          <td className="p-0 min-w-[200px]"><input type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }} value={item.unitPrice} onChange={e => updateCustItem(item.id, 'unitPrice', Number(e.target.value))} className={tableInputClass + " min-w-[200px] font-mono text-right group-hover:bg-transparent"} /></td>
                          <td className="px-4 py-2 min-w-[180px] whitespace-nowrap text-right font-mono text-[11px] font-semibold text-primary">{formatCurrency(item.qty * item.unitPrice, false, currency)}</td>
                          <td className="p-0"><input type="text" value={item.note} onChange={e => updateCustItem(item.id, 'note', e.target.value)} placeholder="Optional note" className={tableInputClass + " group-hover:bg-transparent text-muted"} /></td>
                          <td className="px-3 py-2 text-center"><button onClick={() => removeCustItem(item.id)} className="text-muted/50 hover:text-red-500 hover:bg-red-500/10 p-1.5 rounded transition-colors opacity-0 group-hover:opacity-100"><Trash2 size={13} /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Quotation Terms */}
              <div className="mb-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface2/60 border border-theme-subtle/60 rounded-xl p-3 mb-3">
                  <div className="flex items-center gap-2">
                    <FileText size={15} className="text-rex-500" />
                    <div>
                      <span className="text-xs font-bold text-primary block">Quotation Terms & Conditions Preset</span>
                      <span className="text-[10px] text-muted">Select a pre-saved term preset or customize the fields below</span>
                    </div>
                  </div>
                  <div className="w-full sm:w-80">
                    <select
                      value={selectedTermsPresetId}
                      onChange={e => handleSelectTermsPreset(e.target.value)}
                      className="w-full bg-surface border border-theme-subtle rounded-lg px-2.5 py-1.5 text-xs text-primary focus:border-rex-500 outline-none font-medium"
                    >
                      <option value="">-- Choose Terms Preset --</option>
                      {termsPresets.map(tp => (
                        <option key={tp.id} value={tp.id}>
                          {tp.name} ({tp.validity}) {tp.isDefault ? '★ (Default)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="border border-theme-subtle/50 rounded-xl bg-surface/20 shadow-sm p-4">
                    <label className="block text-[10px] font-bold text-muted uppercase tracking-wider mb-2">Payment Terms</label>
                    <input type="text" value={custTerms} onChange={e => setCustTerms(e.target.value)} placeholder="e.g. 50% Advance" className={docInputClass + " bg-surface"} />
                  </div>
                  <div className="border border-theme-subtle/50 rounded-xl bg-surface/20 shadow-sm p-4">
                    <label className="block text-[10px] font-bold text-muted uppercase tracking-wider mb-2">Validity</label>
                    <input type="text" value={custValidity} onChange={e => setCustValidity(e.target.value)} placeholder="e.g. 30 Days" className={docInputClass + " bg-surface"} />
                  </div>
                  <div className="border border-theme-subtle/50 rounded-xl bg-surface/20 shadow-sm p-4">
                    <label className="block text-[10px] font-bold text-muted uppercase tracking-wider mb-2">Delivery Timeline</label>
                    <input type="text" value={custDelivery} onChange={e => setCustDelivery(e.target.value)} placeholder="e.g. 3-4 weeks" className={docInputClass + " bg-surface"} />
                  </div>
                </div>

                {/* Bank Account for Remittance */}
                <div className="bg-surface2/60 border border-theme-subtle/60 rounded-xl p-3 mt-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Landmark size={15} className="text-rex-500" />
                      <div>
                        <span className="text-xs font-bold text-primary block">Remittance Bank Account</span>
                        <span className="text-[10px] text-muted">Select bank account to display on quotation print/PDF</span>
                      </div>
                    </div>
                    <div className="w-full sm:w-80">
                      <select
                        value={bankDetailId}
                        onChange={e => setBankDetailId(e.target.value)}
                        className="w-full bg-surface border border-theme-subtle rounded-lg px-2.5 py-1.5 text-xs text-primary focus:border-rex-500 outline-none font-medium"
                      >
                        {bankAccounts.map((b: any) => (
                          <option key={b.id} value={b.id}>
                            {b.bankName} — A/C {b.accountNumber} ({b.branchName || 'Main'}{b.isDefault ? ' · Default' : ''})
                          </option>
                        ))}
                        <option value="none">— Do Not Show Bank Details on Quotation —</option>
                      </select>
                    </div>
                  </div>
                  {selectedBank && (
                    <div className="mt-2 pt-2 border-t border-theme-subtle/40 text-[11px] text-muted flex flex-wrap items-center justify-between gap-2 px-1">
                      <span><strong>A/C Name:</strong> {selectedBank.accountName}</span>
                      <span><strong>A/C No:</strong> <span className="font-mono font-bold text-primary">{selectedBank.accountNumber}</span></span>
                      <span><strong>Branch:</strong> {selectedBank.branchName || '-'}</span>
                      {selectedBank.swiftCode && <span><strong>SWIFT:</strong> <span className="font-mono">{selectedBank.swiftCode}</span></span>}
                    </div>
                  )}
                </div>
              </div>
            </div>
            
            {/* Customer Summary Card on the right */}
            <div className="w-full md:w-80 shrink-0 space-y-4">
              <div className="border border-theme-subtle/50 rounded-2xl bg-surface shadow-sm p-6 relative overflow-hidden">
                {/* Decorative background circle */}
                <div className="absolute -top-10 -right-10 w-32 h-32 bg-primary/5 rounded-full blur-2xl pointer-events-none"></div>
                
                <h3 className="text-[12px] font-bold text-secondary uppercase tracking-widest mb-5 flex items-center gap-2">
                   <TrendingUp size={14} className="text-primary"/> Quotation Summary
                </h3>
                
                <div className="space-y-4 relative z-10">
                                    <div className="flex justify-between items-center text-xs">
                    <span className="text-muted font-medium">
                        {taxEnabled && selectedProfile?.tax1_show_separately === 0 && selectedProfile?.tax2_show_separately === 0
                          ? 'Sub Total'
                          : 'Sub Total'}
                      </span>
                      <span className="font-mono font-semibold text-secondary text-sm">
                        {formatCurrency(
                          taxEnabled && selectedProfile?.tax1_show_separately === 0 && selectedProfile?.tax2_show_separately === 0
                            ? custWithSSCL
                            : taxEnabled && selectedProfile?.tax1_show_separately === 0 && Number(selectedProfile.tax1_rate || 0) > 0 && !(selectedProfile.id === 'tp_vat18' || selectedProfile.name?.toLowerCase().includes('vat only') || /vat/i.test(selectedProfile.tax1_name || ''))
                              ? (custSubtotal + custSubtotal * (Number(selectedProfile.tax1_rate)/100))
                              : custSubtotal,
                          false,
                          currency
                        )}
                      </span>
                  </div>
                  
                  <div className="space-y-2 group">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="text-muted font-medium">Discount</span>
                        <div className="inline-flex rounded-md p-0.5 bg-surface2 border border-theme-subtle/50 text-[10px]">
                          <button
                            type="button"
                            onClick={() => handleDiscountTypeToggle('percent')}
                            className={`px-1.5 py-0.5 rounded font-bold transition-all ${custDiscountType === 'percent' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted hover:text-primary'}`}
                          >
                            %
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDiscountTypeToggle('amount')}
                            className={`px-1.5 py-0.5 rounded font-bold transition-all ${custDiscountType === 'amount' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted hover:text-primary'}`}
                          >
                            {currency}
                          </button>
                        </div>
                      </div>
                      <span className="font-mono text-red-500/90 font-semibold text-[12px] text-right">-{formatCurrency(
                        taxEnabled && selectedProfile?.tax1_show_separately === 0 && Number(selectedProfile.tax1_rate || 0) > 0 && !(selectedProfile.id === 'tp_vat18' || selectedProfile.name?.toLowerCase().includes('vat only') || /vat/i.test(selectedProfile.tax1_name || ''))
                          ? custDiscountAmt * (1 + Number(selectedProfile.tax1_rate)/100)
                          : custDiscountAmt,
                        false,
                        currency
                      )}</span>
                    </div>

                  {custDiscountType === 'percent' ? (
                    <div className="space-y-1">
                      <div className="flex items-center bg-surface2 border border-primary/60 ring-1 ring-primary/20 bg-primary/5 rounded-md shadow-inner px-2 py-1 transition-all">
                        <span className="text-[11px] font-bold text-primary mr-1.5">%</span>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }}
                          value={custDiscount}
                          onChange={e => handlePercentDiscountChange(e.target.value)}
                          placeholder="0.00"
                          className="w-full bg-transparent text-right text-[12px] font-bold text-primary outline-none"
                        />
                      </div>
                      {custSubtotal > 0 && Number(custDiscount) > 0 && (
                        <div className="flex justify-between items-center text-[10px] px-1 text-muted">
                          <span>Deduction:</span>
                          <span className="font-mono font-medium text-primary">
                            ≈ {formatCurrency(custDiscountAmt, false, currency)}
                          </span>
                        </div>
                      )}
                      {exceedsDiscountLimit && (
                        <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-[10px] font-semibold">
                          Exceeds your {userMaxDiscountPct}% discount limit. Saving will require separate Discount Approval.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="flex items-center bg-surface2 border border-primary/60 ring-1 ring-primary/20 bg-primary/5 rounded-md shadow-inner px-2 py-1 transition-all">
                        <span className="text-[10px] font-bold text-primary mr-1.5">{currency}</span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }}
                          value={custDiscountAmount}
                          onChange={e => handleAmountDiscountChange(e.target.value)}
                          placeholder="0.00"
                          className="w-full bg-transparent text-right text-[12px] font-bold text-primary outline-none"
                        />
                      </div>
                      {custSubtotal > 0 && Number(custDiscountAmount) > 0 && (
                        <div className="flex justify-between items-center text-[10px] px-1 text-muted">
                          <span>Equivalent rate:</span>
                          <span className="font-mono font-medium text-primary">
                            ≈ {((custDiscountAmt / custSubtotal) * 100).toFixed(2)}%
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  </div>
                  
                                    {taxEnabled && selectedProfile && (
                    <>
                      {(selectedProfile.tax1_show_separately === 1 && custSscl > 0) && (
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-muted font-medium">{selectedProfile.tax1_name} ({selectedProfile.tax1_rate}%)</span>
                          <span className="font-mono font-semibold text-secondary text-sm">+{formatCurrency(custSscl, false, currency)}</span>
                        </div>
                      )}
                      {(selectedProfile.tax2_show_separately === 1 && custVat > 0) && (
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-muted font-medium">{selectedProfile.tax2_name} ({selectedProfile.tax2_rate}%)</span>
                          <span className="font-mono font-semibold text-secondary text-sm">+{formatCurrency(custVat, false, currency)}</span>
                        </div>
                      )}
                    </>
                  )}

                  <div className="pt-4 mt-2 border-t border-dashed border-theme-subtle/50">
                    <div className="flex justify-between items-center">
                      <div className="text-[12px] font-bold text-secondary uppercase tracking-wider">Grand Total</div>
                      <div className="text-[24px] leading-none font-black text-primary font-mono">{formatCurrency(custWithSSCL, false, currency)}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Profit Indicator */}
              <div className={`p-5 rounded-2xl border shadow-sm relative overflow-hidden ${expectedProfit >= 0 ? 'bg-emerald-500/5 border-emerald-500/20' : 'bg-red-500/5 border-red-500/20'}`}>
                <div className={`absolute -right-4 -bottom-4 opacity-5 ${expectedProfit >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                  <TrendingUp size={100} />
                </div>
                
                <div className="flex items-center gap-2 mb-4 relative z-10">
                   <div className={`p-1.5 rounded-lg ${expectedProfit >= 0 ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/20 text-red-600 dark:text-red-400'}`}>
                     <LineChart size={14} />
                   </div>
                   <span className={`text-[11px] font-bold uppercase tracking-widest ${expectedProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>Est. Financials</span>
                </div>
                
                <div className="space-y-3 relative z-10">
                  <div className="flex items-center justify-between border-b border-theme-subtle/50 pb-2">
                    <span className="text-[11px] font-semibold text-muted uppercase tracking-wider">Applicable Tax</span>
                    <button
                      type="button"
                      onClick={() => setTaxEnabled(t => !t)}
                      className={`w-7 h-4 rounded-full transition-colors flex-shrink-0 ${taxEnabled ? 'bg-blue-500' : 'bg-surface2 border border-theme-subtle'}`}
                      title={taxEnabled ? 'Tax enabled' : 'Tax disabled'}
                    >
                      <span className={`block w-2.5 h-2.5 rounded-full bg-white shadow transition-transform mx-0.5 ${taxEnabled ? 'translate-x-3' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {taxEnabled && (
                    <div className="space-y-1.5 pb-2 border-b border-theme-subtle/50">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedProfileId('tp_vat18')}
                          className={`px-2 py-1.5 text-[10px] font-bold rounded-lg border transition-all text-center leading-tight ${
                            selectedProfileId === 'tp_vat18'
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-surface text-muted hover:text-primary border-theme-subtle/70'
                          }`}
                          title="VAT Separated (18%)"
                        >
                          VAT Separated
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedProfileId('tp_vat18_absorbed')}
                          className={`px-2 py-1.5 text-[10px] font-bold rounded-lg border transition-all text-center leading-tight ${
                            selectedProfileId === 'tp_opt1_absorbed' || selectedProfileId === 'tp_vat18_absorbed'
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-surface text-muted hover:text-primary border-theme-subtle/70'
                          }`}
                          title="VAT Included (Total Value)"
                        >
                          VAT Included
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="flex justify-between items-center">
                     <span className="text-[11px] font-semibold text-muted uppercase tracking-wider">Margin</span>
                     <span className={`text-[13px] font-bold ${expectedProfit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{expectedMargin.toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between items-center">
                     <span className="text-[11px] font-semibold text-muted uppercase tracking-wider">{expectedProfit >= 0 ? 'Profit' : 'Loss'}</span>
                     <span className={`text-[14px] font-mono font-black ${expectedProfit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{formatCurrency(Math.abs(expectedProfit), false, currency)}</span>
                  </div>
                </div>
              </div>
            </div>
        </div>
        
        </div>
        {/* RIGHT COLUMN: AI & LIVE PREVIEW */}
        {!previewCollapsed ? (
          <div className="w-[450px] xl:w-[500px] shrink-0 border-l border-theme-subtle flex flex-col bg-surface/40 relative z-10">
             {/* TABS */}
             <div className="flex items-center justify-between p-2 border-b border-theme-subtle bg-surface/80 backdrop-blur">
               <div className="flex items-center gap-1 flex-1">
                 <button className="flex-1 py-1.5 text-xs font-bold bg-white dark:bg-zinc-800 text-primary rounded-md shadow-sm border border-theme-subtle/40 whitespace-nowrap shrink-0">
                   Live Preview
                 </button>
                 <button 
                   type="button"
                   onClick={() => handleAiPolishAll()}
                   disabled={isPolishingAll || custItems.length === 0}
                   className="flex-1 py-1.5 text-xs font-bold text-muted hover:text-purple-600 transition-colors flex items-center justify-center gap-1.5 rounded-md hover:bg-surface2 whitespace-nowrap shrink-0 disabled:opacity-50"
                   title="Polish all quotation line item descriptions with Groq AI"
                 >
                   <span className="text-purple-500"><Wand2 size={13} /></span> {isPolishingAll ? 'Polishing...' : 'AI Co-Pilot'}
                 </button>
               </div>
               <button 
                 onClick={() => setPreviewCollapsed(true)}
                 className="p-1.5 ml-2 hover:bg-surface2 rounded-md text-muted hover:text-primary transition-colors shrink-0"
                 title="Collapse Live Preview"
               >
                 <ChevronRight size={16} />
               </button>
             </div>
             
             {/* LIVE PREVIEW CANVAS */}
             <div className="flex-1 overflow-y-auto bg-gray-500/5 relative p-4 custom-scrollbar flex justify-center">
                <div className="shadow-2xl ring-1 ring-black/5 bg-white flex flex-col" style={{ zoom: 0.55, width: '210mm', minHeight: '297mm', flexShrink: 0, marginBottom: '20px' }}>
                   <div className="w-full p-12 pointer-events-none flex-1">
                     <QuotationPrintView 
                        data={{
                           docNo, issueNo, issueDate, quoDate, vatNo, tinNo, quotationNo, attention, subject,
                           custItems, custDiscount, custDiscountType, custDiscountAmount, boms,
                           custTotals: { subtotal: custSubtotal, discount: custDiscountAmt, total: custTotal, withSSCL: custWithSSCL },
                           jobTotals: { totalMaterialCost, totalMachiningCost, totalCost: jobTotalCost, withSSCL: jobWithSSCL }, taxEnabled, selectedProfileId,
                           custTerms, custValidity, custDelivery, selectedProfile, custSscl, custVat, jobSscl, jobVat, customerAddress, customerName, customerCompany: currentEntity?.company || selectedCustomer?.company || selectedLead?.company || currentEntity?.name || customerName,
                           bankDetailId, bankDetails: selectedBank ? selectedBank : (bankDetailId === 'none' ? 'none' : null),
                           currency: currency || 'LKR',
                           exchangeRate: Number((currencies.find(c => c.code === currency) || {}).exchangeRate || 1),
                           status: currentQuote?.status || 'Draft'
                        }}
                        type="main"
                        lead={currentEntity || lead}
                        settings={settings}
                     />
                   </div>
                </div>
             </div>
             
             {/* AI CHAT INPUT */}
             <div className="p-4 bg-surface border-t border-theme-subtle">
                <div className="relative">
                   <input 
                     type="text" 
                     placeholder="Ask AI to adjust margins, add terms..." 
                     className="w-full bg-surface2 border border-theme-subtle/40 rounded-xl py-3 pl-4 pr-12 text-xs text-primary focus:border-purple-500 outline-none transition-colors" 
                   />
                   <button className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-purple-500 hover:bg-purple-500/10 rounded-lg transition-colors">
                     <Wand2 size={16} />
                   </button>
                </div>
             </div>
          </div>
        ) : (
          <div className="w-10 shrink-0 border-l border-theme-subtle bg-surface/40 flex flex-col items-center py-4 relative z-10 transition-all">
            <button
              onClick={() => setPreviewCollapsed(false)}
              className="p-2 hover:bg-surface2 rounded-lg text-muted hover:text-primary transition-colors mb-4"
              title="Expand Live Preview"
            >
              <ChevronLeft size={16} />
            </button>
            <div 
              onClick={() => setPreviewCollapsed(false)}
              className="flex-1 flex items-center justify-center cursor-pointer select-none py-4 text-muted hover:text-primary transition-colors"
              style={{ writingMode: 'vertical-rl' }}
              title="Expand Live Preview"
            >
              <div className="flex items-center gap-2 tracking-widest text-[11px] font-bold uppercase">
                <Eye size={13} />
                <span>Live Preview</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <Modal isOpen={showPreview} onClose={() => setShowPreview(false)} title={'Preview Quotation'} size="xl">
        <div className="bg-white text-black p-8 max-h-[80vh] overflow-y-auto w-[900px] max-w-full">
          <QuotationPrintView 
            data={{
               docNo, issueNo, issueDate, quoDate, vatNo, tinNo, quotationNo, attention, subject,
               custItems, custDiscount, custDiscountType, custDiscountAmount, boms,
               custTotals: { subtotal: custSubtotal, discount: custDiscountAmt, total: custTotal, withSSCL: custWithSSCL },
               jobTotals: { totalMaterialCost, totalMachiningCost, totalCost: jobTotalCost, withSSCL: jobWithSSCL }, taxEnabled, selectedProfileId,
               custTerms, custValidity, custDelivery, selectedProfile, custSscl, custVat, jobSscl, jobVat, customerAddress, customerName, customerCompany: currentEntity?.company || selectedCustomer?.company || selectedLead?.company || currentEntity?.name || customerName,
               bankDetailId, bankDetails: selectedBank ? selectedBank : (bankDetailId === 'none' ? 'none' : null),
               currency: currency || 'LKR',
               exchangeRate: Number((currencies.find(c => c.code === currency) || {}).exchangeRate || 1),
               status: currentQuote?.status || 'Draft'
            }}
            type="main"
            lead={currentEntity || lead}
            settings={settings}
          />
          {attachments.length > 0 && (
            <div className="mt-6 pt-4 border-t border-zinc-200">
              <QuotationAttachmentsGallery
                attachments={attachments}
                title="Quotation Attachments"
              />
            </div>
          )}
          
          {currentQuote && !isApproved && currentQuote.type !== 'draft' && currentQuote.type !== 'product_draft' && Boolean(currentId) && (
            <div className="mt-6 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle size={16} className="shrink-0 text-amber-600" />
                <span>Status is <strong>{currentQuote.status || 'Draft'}</strong>. Export PDF, Email Customer, and Print are disabled until this quotation is formally approved.</span>
              </div>
              {canApprove && (
                <button
                  onClick={async () => {
                    try {
                      const snapshot = buildMainSnapshot();
                      const currCode = currency || 'LKR';
                      const exRate = Number((currencies.find(c => c.code === currency) || {}).exchangeRate || 1);
                      await updateQuotation(currentQuote.id, {
                        leadId: selectedLeadId || 'WALK-IN',
                        type: currentQuote.type || 'main',
                        data: snapshot,
                        totalAmount: custWithSSCL,
                        customAmount: null,
                        selectedProfileId,
                        taxEnabled,
                        docNo,
                        issueNo,
                        issueDate,
                        currency: currCode,
                        exchangeRate: exRate,
                        quotationNo: quotationNo || currentQuote.quotationNo || null
                      });
                      await approveQuotation(currentQuote.id, user?.name || 'Manager');
                      invalidateDataCache('quotations');
                      showToast('success', 'Quotation saved & approved!');
                      await loadVersions();
                    } catch(err: any) {
                      showToast('error', err?.message || 'Failed to save & approve');
                    }
                  }}
                  className="px-2.5 py-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg shrink-0 shadow-xs cursor-pointer"
                >
                  Save &amp; Approve Now
                </button>
              )}
            </div>
          )}

          {currentQuote?.status === 'Pending Approval' && (
            <div className="mt-4 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 rounded flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle size={16} className="text-amber-600 shrink-0" />
              <span>
                <strong>Approval Required:</strong> This quotation has been submitted for approval and is currently <strong>Pending Approval</strong>. Emailing to customer, exporting PDF, and printing are locked until approved.
              </span>
            </div>
          )}

          <div className="mt-6 flex justify-end gap-3 pb-6 border-t border-theme-subtle pt-6">
            <Button 
              variant="ghost" 
              icon={Mail} 
              disabled={!isApproved}
              onClick={() => {
                if (!isApproved) {
                  showToast('error', `Quotation is currently "${currentQuote?.status || 'Draft'}". Must be Approved before emailing customer.`);
                  return;
                }
                setEmailModalOpen(true);
              }} 
              className={`bg-surface border border-theme-subtle/40 font-semibold ${
                !isApproved 
                  ? 'opacity-40 cursor-not-allowed text-muted pointer-events-none' 
                  : 'hover:bg-surface2 text-blue-600'
              }`}
              title={!isApproved ? `Quotation is "${currentQuote?.status || 'Draft'}". Must be Approved to email.` : 'Email Customer'}
            >
              Email Customer
            </Button>
            
            <Button 
              variant="ghost" 
              icon={FileDown} 
              disabled={!isApproved}
              onClick={async () => {
                if (!isApproved) {
                  showToast('error', `Quotation is currently "${currentQuote?.status || 'Draft'}". Must be Approved before exporting.`);
                  return;
                }
                await exportPdf('print-section', `Quotation_${quotationNo || 'Q'}.pdf`);
              }} 
              className={`bg-surface border border-theme-subtle/40 font-semibold ${
                !isApproved 
                  ? 'opacity-40 cursor-not-allowed text-muted pointer-events-none' 
                  : 'hover:bg-surface2'
              }`}
              title={!isApproved ? `Quotation is "${currentQuote?.status || 'Draft'}". Must be Approved to export PDF.` : 'Export PDF'}
            >
              Export PDF
            </Button>
            
            <Button 
              variant="primary" 
              icon={Printer} 
              disabled={!isApproved}
              onClick={() => {
                if (!isApproved) {
                  showToast('error', `Quotation is currently "${currentQuote?.status || 'Draft'}". Must be Approved before printing.`);
                  return;
                }
                printElement('print-section', quotationNo || 'Quotation');
              }}
              className={!isApproved ? 'opacity-40 cursor-not-allowed pointer-events-none' : ''}
              title={!isApproved ? `Quotation is "${currentQuote?.status || 'Draft'}". Must be Approved to print.` : 'Print Quotation'}
            >
              Print Quotation
            </Button>
          </div>
        </div>
      </Modal>

      {/* SEND EMAIL MODAL */}
      {emailModalOpen && (
        <SendDocumentEmailModal
          isOpen={emailModalOpen}
          onClose={() => setEmailModalOpen(false)}
          documentType="quotation"
          documentNumber={quotationNo || 'Quotation'}
          customerEmail={(currentEntity || lead)?.email || ''}
          customerName={attention || lead?.name || customerName || 'Customer'}
          totalAmount={custWithSSCL || custTotal || 0}
          validityDays={custValidity || '30'}
          elementIdToPdf="print-section"
        />
      )}

      <Modal isOpen={showMarginModal} onClose={() => setShowMarginModal(false)} title="✨ AI Quote Generation, Profit Margin & Target Budget" size="lg">
        <div className="p-5 space-y-4 max-h-[85vh] overflow-y-auto custom-scrollbar">
          <p className="text-xs text-secondary leading-relaxed bg-purple-500/10 text-purple-600 dark:text-purple-400 p-3 rounded-xl border border-purple-500/20 font-medium">
            Calculate target selling prices using either <strong>Profit Margin (%) / Fixed Profit</strong> OR enter a <strong>Final Required Quotation Value</strong> (inclusive budget). When a final value is entered, applicable taxes (VAT 18% / SSCL) will be automatically separated out from inside the total.
            {totalValidBomCost === 0 && (
              <span className="block mt-1.5 pt-1.5 border-t border-purple-500/20 text-indigo-700 dark:text-indigo-300 font-semibold">
                ✨ BOM costing නොමැතිව direct quotation items auto-generate කිරීම සඳහා පහතින් ඔබේ Final Required Value එක හෝ Price එක ඇතුළත් කර "Generate Quote" ඔබන්න.
              </span>
            )}
          </p>

          {/* Pricing Controls: Margin % / Fixed Rs. Profit / Final Required Value */}
          <div className="space-y-3">
            {/* Row 1: Cost-Plus Pricing (Margin % & Fixed Rs. Profit) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-3.5 rounded-xl bg-surface2/60 border border-theme-subtle">
              {/* Input 1: Profit Margin Percentage (%) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-primary flex items-center gap-1.5">
                    <Percent size={13} className="text-purple-500" />
                    Profit Margin (%)
                  </label>
                  <span className="text-[10px] text-muted">Cost-Plus Margin</span>
                </div>
                <div className="relative">
                  <input 
                    type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }}
                    className={`w-full input-base font-bold text-base pr-9 py-2 bg-surface transition-all ${
                      lastEditedMargin === 'percent' ? 'border-purple-500 ring-2 ring-purple-500/20' : ''
                    }`}
                    value={marginPctInput} 
                    onChange={e => handleMarginPctChange(e.target.value)} 
                    placeholder="e.g. 35"
                    autoFocus
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 font-bold text-muted text-sm">%</span>
                </div>
                {/* Presets for % */}
                <div className="flex items-center gap-1 flex-wrap pt-0.5">
                  {[15, 20, 25, 30, 35, 40, 50].map(pct => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => handleMarginPctChange(pct.toString())}
                      className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-all ${
                        Number(marginPctInput) === pct && lastEditedMargin === 'percent'
                          ? 'bg-purple-600 text-white border-purple-600 shadow-sm' 
                          : 'bg-surface hover:bg-surface2 text-muted border-theme-subtle hover:text-primary'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Input 2: Fixed Profit Amount */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-primary flex items-center gap-1.5">
                    <Coins size={13} className="text-emerald-500" />
                    Fixed Profit Amount ({currency === 'USD' ? '$' : 'Rs.'})
                  </label>
                  <span className="text-[10px] text-muted">Fixed Profit Markup</span>
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-muted text-xs font-mono">{currency === 'USD' ? '$' : 'Rs.'}</span>
                  <input 
                    type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }}
                    className={`w-full input-base font-bold text-base pl-9 pr-3 py-2 bg-surface font-mono transition-all ${
                      lastEditedMargin === 'amount' ? 'border-emerald-500 ring-2 ring-emerald-500/20' : ''
                    }`}
                    value={marginAmtInput} 
                    onChange={e => handleMarginAmtChange(e.target.value)} 
                    placeholder={totalValidBomCost > 0 ? (totalValidBomCost * 0.35).toFixed(0) : (currency === 'USD' ? "e.g. 150" : "e.g. 50000")}
                  />
                </div>
                {/* Presets */}
                <div className="flex items-center gap-1 flex-wrap pt-0.5">
                  {(currency === 'USD' ? [25, 50, 100, 250, 500, 1000] : [10000, 25000, 50000, 100000, 250000]).map(val => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => handleMarginAmtChange(val.toString())}
                      className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded border transition-all ${
                        Number(marginAmtInput) === val && lastEditedMargin === 'amount'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' 
                          : 'bg-surface hover:bg-surface2 text-muted border-theme-subtle hover:text-primary'
                      }`}
                    >
                      {currency === 'USD' ? `+$${val}` : `+${(val / 1000).toFixed(0)}k`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Row 2: Final Required Value (Inclusive of Taxes / Reverse Tax Calculation) */}
            <div className={`p-4 rounded-xl border transition-all ${
              lastEditedMargin === 'finalValue' 
                ? 'bg-blue-500/10 border-blue-500/40 ring-2 ring-blue-500/20 shadow-sm' 
                : 'bg-surface2/80 border-theme-subtle'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-primary flex items-center gap-1.5">
                    <Receipt size={14} className="text-blue-500" />
                    Final Required Value / Inclusive Budget ({currency === 'USD' ? '$' : 'Rs.'})
                  </label>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                    බදු සහිත අවසාන එකතුව
                  </span>
                </div>
                <span className="text-[10px] text-muted font-medium">
                  Taxes will be reverse-extracted from inside this amount
                </span>
              </div>

              <div className="relative mb-2">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-muted text-sm font-mono">{currency === 'USD' ? '$' : 'Rs.'}</span>
                <input 
                  type="number" min="0" onKeyDown={e => { if(e.key === '-' || e.key === 'e') e.preventDefault() }}
                  className={`w-full input-base font-mono font-black text-lg pl-11 pr-4 py-2.5 bg-surface transition-all ${
                    lastEditedMargin === 'finalValue' ? 'border-blue-500 ring-2 ring-blue-500/25 text-blue-600 dark:text-blue-400' : ''
                  }`}
                  value={finalValInput} 
                  onChange={e => handleFinalValChange(e.target.value)} 
                  placeholder={totalValidBomCost > 0 ? (totalValidBomCost * 1.35 * getTaxMultiplier()).toFixed(0) : (currency === 'USD' ? "e.g. 500" : "e.g. 100000")}
                />
              </div>

              {/* Presets and Tax Profile Context */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-theme-subtle/50 text-[11px]">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-semibold text-muted">Quick Targets:</span>
                  {(currency === 'USD' ? [100, 250, 500, 1000, 2500, 5000] : [50000, 100000, 250000, 500000, 1000000]).map(val => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => handleFinalValChange(val.toString())}
                      className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded border transition-all ${
                        Number(finalValInput) === val && lastEditedMargin === 'finalValue'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm' 
                          : 'bg-surface hover:bg-surface2 text-muted border-theme-subtle hover:text-primary'
                      }`}
                    >
                      {currency === 'USD' ? `$${val}` : (val >= 1000000 ? `${(val / 1000000).toFixed(0)}M` : `${(val / 1000).toFixed(0)}k`)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleFinalValChange('100')}
                    className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded border transition-all ${
                      finalValInput === '100' && lastEditedMargin === 'finalValue'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm' 
                        : 'bg-surface hover:bg-surface2 text-muted border-theme-subtle hover:text-primary'
                    }`}
                    title="Test with 100"
                  >
                    100
                  </button>
                </div>

                {/* Tax Profile selector inline */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-muted whitespace-nowrap">VAT:</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProfileId('tp_vat18');
                        if (lastEditedMargin === 'finalValue' && finalValInput) {
                          setTimeout(() => handleFinalValChange(finalValInput), 0);
                        }
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-all ${
                        selectedProfileId !== 'tp_opt1_absorbed' && selectedProfileId !== 'tp_vat18_absorbed'
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-surface text-muted hover:text-primary border-theme-subtle'
                      }`}
                    >
                      VAT Separated
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProfileId('tp_vat18_absorbed');
                        if (lastEditedMargin === 'finalValue' && finalValInput) {
                          setTimeout(() => handleFinalValChange(finalValInput), 0);
                        }
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-all ${
                        selectedProfileId === 'tp_opt1_absorbed' || selectedProfileId === 'tp_vat18_absorbed'
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-surface text-muted hover:text-primary border-theme-subtle'
                      }`}
                    >
                      VAT Included
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Live Pricing Breakdown Card */}
          {(() => {
            const previewCost = totalValidBomCost;
            const pct = Number(marginPctInput) || 0;
            const amt = Number(marginAmtInput) || 0;
            const fVal = Number(finalValInput) || 0;
            const mult = getTaxMultiplier();

            let targetBase = 0;
            let currentProfit = 0;
            let currentFinal = 0;

            if (lastEditedMargin === 'finalValue' && fVal > 0) {
              currentFinal = fVal;
              targetBase = mult > 0 ? Number((fVal / mult).toFixed(2)) : fVal;
              currentProfit = targetBase - previewCost;
            } else if (lastEditedMargin === 'amount') {
              currentProfit = amt;
              targetBase = previewCost + currentProfit;
              currentFinal = Number((targetBase * mult).toFixed(2));
            } else {
              currentProfit = previewCost * (pct / 100);
              targetBase = previewCost + currentProfit;
              currentFinal = Number((targetBase * mult).toFixed(2));
            }

            const effectivePct = previewCost > 0 ? (currentProfit / previewCost) * 100 : 0;
            const totalExtractedTax = Math.max(0, Number((currentFinal - targetBase).toFixed(2)));
            const t1 = selectedProfile ? Number(selectedProfile.tax1_rate || 0) : 0;
            const t2 = selectedProfile ? Number(selectedProfile.tax2_rate || 0) : 0;

            let ssclAmt = 0;
            let vatAmt = 0;
            if (selectedProfile && totalExtractedTax > 0) {
              ssclAmt = Number((targetBase * (t1 / 100)).toFixed(2));
              vatAmt = Number((totalExtractedTax - ssclAmt).toFixed(2));
            }

            return (
              <div className="p-4 rounded-xl bg-surface2/70 border border-theme-subtle space-y-2.5 text-xs">
                <div className="flex justify-between items-center text-muted">
                  <span>Base BOM Manufacturing Cost:</span>
                  <span className="font-mono font-bold text-primary">
                    {previewCost > 0 
                      ? formatCurrency(previewCost, false, currency)
                      : `${currency === 'USD' ? '$' : 'Rs.'} 0.00 (No BOM Costing)`
                    }
                  </span>
                </div>

                <div className="flex justify-between items-center text-muted">
                  <span>Calculated Profit Margin:</span>
                  <span className={`font-mono font-bold ${currentProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}`}>
                    {currentProfit >= 0 ? '+' : ''}{formatCurrency(currentProfit, false, currency)}
                    <span className="text-[11px] ml-1.5 font-semibold text-muted font-sans">
                      {previewCost > 0 ? `(${effectivePct.toFixed(1)}%)` : '(Direct Price)'}
                    </span>
                  </span>
                </div>

                <div className="pt-2 border-t border-theme-subtle/50 flex justify-between items-center">
                  <span className="font-semibold text-secondary">Pre-Tax Base Selling Price (Quotation Subtotal):</span>
                  <span className="font-mono font-bold text-primary text-sm">
                    {formatCurrency(targetBase, false, currency)}
                  </span>
                </div>

                {/* Tax Breakdown (if taxes applicable) */}
                {taxEnabled && selectedProfile && totalExtractedTax > 0 ? (
                  <div className="p-3 rounded-lg bg-indigo-500/10 border border-indigo-500/25 space-y-1.5 text-[11px]">
                    <div className="flex justify-between items-center text-indigo-700 dark:text-indigo-300 font-bold">
                      <span className="flex items-center gap-1.5">
                        <Receipt size={13} />
                        Taxes extracted from Final Value ({selectedProfile.name}):
                      </span>
                      <span className="font-mono font-bold text-xs">
                        +{formatCurrency(totalExtractedTax, false, currency)}
                      </span>
                    </div>
                    <div className="text-[10px] text-muted flex justify-between items-center pt-0.5 border-t border-indigo-500/15">
                      <span>
                        {t1 > 0 ? `SSCL (${t1}%): ${formatCurrency(ssclAmt, false, currency)}` : ''}
                        {t1 > 0 && t2 > 0 ? ' • ' : ''}
                        {t2 > 0 ? `VAT (${t2}%): ${formatCurrency(vatAmt, false, currency)}` : ''}
                        {selectedProfile.tax2_compound ? ' (Compound)' : ''}
                      </span>
                      <span className="text-indigo-600 dark:text-indigo-400 font-semibold italic">Auto reverse-calculated</span>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-muted italic flex items-center justify-between">
                    <span>Applicable Taxes:</span>
                    <span>{taxEnabled ? 'No taxes configured in selected profile' : 'Tax Exempt (0%)'}</span>
                  </div>
                )}

                {/* Grand Total / Final Required Value */}
                <div className="pt-2.5 border-t border-theme-subtle/60 flex justify-between items-center font-bold">
                  <div className="flex flex-col">
                    <span className="text-primary text-sm flex items-center gap-1.5">
                      <Sparkles size={14} className="text-purple-500" />
                      Final Required Quotation Value:
                    </span>
                    <span className="text-[10px] text-muted font-normal">
                      {taxEnabled && selectedProfile && totalExtractedTax > 0 ? '(Inclusive of all taxes - Customer Final Total)' : '(Total customer payable amount)'}
                    </span>
                  </div>
                  <span className="font-mono text-base font-black text-purple-600 dark:text-purple-400">
                    {formatCurrency(currentFinal, false, currency)}
                  </span>
                </div>
              </div>
            );
          })()}

          <label className="flex items-start gap-2.5 cursor-pointer p-3 rounded-xl border border-purple-500/20 bg-purple-500/5 hover:bg-purple-500/10 transition-colors">
            <input 
              type="checkbox" 
              checked={useAiPolish} 
              onChange={e => setUseAiPolish(e.target.checked)}
              className="rounded text-purple-600 focus:ring-purple-500 w-4 h-4 mt-0.5" 
            />
            <div className="space-y-0.5">
              <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                <Sparkles size={13} className="text-purple-500" />
                Generate clean executive descriptions with Groq AI (Llama 3.3)
              </span>
              <p className="text-[11px] text-muted leading-tight">
                Strict client confidentiality: Internal machining operations and raw materials used are omitted.
              </p>
            </div>
          </label>
          
          <div className="flex justify-end gap-3 pt-3 border-t border-theme-subtle">
            <Button variant="ghost" onClick={() => setShowMarginModal(false)} disabled={isGeneratingQuote}>Cancel</Button>
            <Button 
              variant="primary" 
              onClick={autoGenerateCustomerQuote} 
              disabled={isGeneratingQuote}
              className="bg-gradient-to-r from-purple-500 to-indigo-500 border-0 text-white shadow-lg shadow-purple-500/30 flex items-center gap-2 px-5"
            >
              {isGeneratingQuote ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Generating with Groq AI...
                </>
              ) : (
                <>
                  <Sparkles size={14} />
                  Generate Quote
                </>
              )}
            </Button>
          </div>
        </div>
      </Modal>
      {/* Add Customer Modal */}
      <CustomerModal 
        isOpen={showAddCustomer} 
        onClose={() => setShowAddCustomer(false)} 
        onSuccess={(newCustomer) => {
           showToast('success', 'Customer registered successfully!');
           setSelectedLeadId(newCustomer.id);
           setCustomerName(newCustomer.company || newCustomer.name || '');
        }} 
      />

      {/* Quotation Templates Modal */}
      <QuotationTemplatesModal
        isOpen={showTemplatesModal}
        onClose={() => setShowTemplatesModal(false)}
        currentQuotationData={{
          subject,
          custItems,
          custTerms,
          custValidity,
          custDelivery,
          selectedProfileId,
          boms,
          fullSnapshot: {
            docNo, issueNo, issueDate, quoDate, jobQty, subject,
            taxEnabled, selectedProfileId, serviceChargePct,
            boms,
            custItems, custTerms, custValidity, custDelivery, custDiscount,
            custDiscountType, custDiscountAmount,
            custTotals: { subtotal: custSubtotal, discount: custDiscountAmt, total: custTotal, withSSCL: custWithSSCL },
            jobTotals: { totalMaterialCost, totalMachiningCost, totalCost: jobTotalCost, withSSCL: jobWithSSCL },
            selectedProfile, custSscl, custVat, jobSscl, jobVat
          }
        }}
        onApplyTemplate={handleApplyTemplate}
      />

      {/* Save as Template Modal */}
      <Modal 
        isOpen={showSaveAsTemplateModal} 
        onClose={() => setShowSaveAsTemplateModal(false)} 
        title={isTemplateMode && editTemplateId ? 'Update Quotation Template' : 'Save Quotation as Template'} 
        size="md"
      >
        <div className="p-5 space-y-4">
          <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-xl text-xs text-purple-600 dark:text-purple-300 leading-relaxed font-medium">
            This will save the entire quotation structure (all BOMs, materials, machining operations, cycle times, custom items, and terms) as a reusable template.
          </div>

          <div>
            <label className="block text-xs font-bold text-secondary mb-1.5 uppercase tracking-wider">
              Template Name <span className="text-red-500">*</span>
            </label>
            <input 
              type="text" 
              className="w-full input-base font-semibold"
              value={templateSaveName} 
              onChange={e => setTemplateSaveName(e.target.value)} 
              placeholder="e.g. Standard Precision CNC Shaft Machining"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-secondary mb-1.5 uppercase tracking-wider">
              Description / Notes
            </label>
            <textarea 
              rows={2}
              className="w-full input-base"
              value={templateSaveDesc} 
              onChange={e => setTemplateSaveDesc(e.target.value)} 
              placeholder="Brief description of when this template should be used..."
            />
          </div>

          <div className="bg-surface2/60 border border-theme-subtle rounded-xl p-3 text-[11px] space-y-1.5 text-muted">
            <div className="flex justify-between font-semibold text-primary">
              <span>Subject:</span>
              <span className="truncate max-w-[220px]">{subject || 'Untitled'}</span>
            </div>
            <div className="flex justify-between">
              <span>BOMs Included:</span>
              <span className="font-bold text-rex-500">{boms.length} BOM(s) with Process Costing</span>
            </div>
            <div className="flex justify-between">
              <span>Customer Items:</span>
              <span className="font-bold text-rex-500">{custItems.filter(i => String(i?.desc || '').trim() !== '').length} Line Item(s)</span>
            </div>
            <div className="flex justify-between">
              <span>Validity & Delivery:</span>
              <span>{custValidity} | {custDelivery || 'Standard'}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-theme-subtle">
            <Button variant="ghost" onClick={() => setShowSaveAsTemplateModal(false)}>
              Cancel
            </Button>
            <Button 
              variant="primary" 
              icon={Bookmark} 
              onClick={handleSaveAsTemplate} 
              disabled={isSavingTemplate}
              className="bg-purple-600 hover:bg-purple-500 text-white border-none shadow-xs"
            >
              {isSavingTemplate ? 'Saving...' : (isTemplateMode && editTemplateId ? 'Update Template' : 'Save Template')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Reject Quotation Reason Modal */}
      {rejectModalOpen && (
        <Modal
          isOpen={rejectModalOpen}
          onClose={() => setRejectModalOpen(false)}
          title="Reject Quotation"
          size="sm"
        >
          <div className="p-4 space-y-3">
            <p className="text-xs text-secondary">
              Please enter the reason for rejecting this quotation. The creator will see this note to make necessary corrections.
            </p>
            <textarea
              value={rejectReasonInput}
              onChange={e => setRejectReasonInput(e.target.value)}
              placeholder="e.g. Margins too low, incorrect material spec, discount exceeds threshold..."
              className="w-full h-24 p-2.5 text-xs bg-surface border border-theme-subtle rounded-lg focus:outline-none focus:border-red-500 font-sans resize-none"
              autoFocus
            />
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-theme-subtle">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setRejectModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={!rejectReasonInput.trim()}
                onClick={async () => {
                  if (!currentQuote || !rejectReasonInput.trim()) return;
                  try {
                    await rejectQuotation(currentQuote.id, rejectReasonInput.trim());
                    showToast('error', 'Quotation rejected with reason');
                    setRejectModalOpen(false);
                    await loadVersions();
                  } catch(err: any) {
                    showToast('error', err?.message || 'Failed to reject');
                  }
                }}
              >
                Confirm Rejection
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Request Edit Approval Modal */}
      {showRequestEditModal && (
        <Modal
          isOpen={showRequestEditModal}
          onClose={() => setShowRequestEditModal(false)}
          title="Request Quotation Edit Approval"
          size="sm"
        >
          <div className="p-4 space-y-3">
            <p className="text-xs text-secondary leading-relaxed">
              Quotation <strong>{quotationNo || currentQuote?.quotationNo || docNo}</strong> has been approved and locked. To modify prices, quantities, or scope, please state the reason for revision. Management will review your request.
            </p>
            <div>
              <label className="block text-[11px] font-semibold text-muted uppercase tracking-wider mb-1">
                Reason for Revision / Modification *
              </label>
              <textarea
                rows={3}
                required
                value={editReasonInput}
                onChange={(e) => setEditReasonInput(e.target.value)}
                placeholder="e.g. Customer requested a 10% quantity increase, or change of delivery terms..."
                className="w-full p-2.5 text-xs bg-surface border border-theme-subtle rounded-lg text-primary focus:outline-none focus:border-rex-500 custom-scrollbar"
                autoFocus
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-theme-subtle">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowRequestEditModal(false)}
                disabled={isSubmittingEditRequest}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={isSubmittingEditRequest || !editReasonInput.trim()}
                onClick={async () => {
                  if (!currentQuote || !editReasonInput.trim()) return;
                  setIsSubmittingEditRequest(true);
                  try {
                    await requestQuotationEditApproval(currentQuote.id, editReasonInput.trim(), user?.name || user?.username || 'Sales Executive');
                    showToast('success', 'Edit approval request submitted to management!');
                    setShowRequestEditModal(false);
                    await loadVersions();
                  } catch (err: any) {
                    showToast('error', err?.message || 'Failed to submit request');
                  } finally {
                    setIsSubmittingEditRequest(false);
                  }
                }}
                className="bg-amber-600 hover:bg-amber-500 text-white font-bold"
              >
                {isSubmittingEditRequest ? 'Submitting...' : 'Submit Request'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Laser Cutting Costing Modal */}
      {laserModal && (() => {
        const settingCost = Number(laserModal.settingTime || 0) * Number(laserModal.settingRate || 0);
        const piercingCost = Number(laserModal.piercingHoles || 0) * Number(laserModal.piercingRate || 0);
        const cuttingCost = Number(laserModal.cuttingLength || 0) * Number(laserModal.cuttingRate || 0);
        const machineCost = settingCost + piercingCost + cuttingCost;
        const withOverhead = machineCost * (1 + Number(laserModal.overheadPct || 0) / 100);
        const totalPrice = withOverhead * (1 + Number(laserModal.profitPct || 0) / 100);

        return (
          <Modal
            isOpen={true}
            onClose={() => setLaserModal(null)}
            title={`Laser Cutting Costing — ${laserModal.material || 'Material'}`}
            size="2xl"
          >
            <form onSubmit={saveLaserItem} className="space-y-4">
              {/* Material & Size Header */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-3 bg-surface2/50 border border-theme-subtle rounded-lg text-xs">
                <div className="col-span-2">
                  <label className="block text-[10px] font-bold text-muted uppercase mb-1">Material</label>
                  <input
                    type="text"
                    required
                    value={laserModal.material}
                    onChange={e => setLaserModal({ ...laserModal, material: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded text-primary font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase mb-1">Thick (mm)</label>
                  <input
                    type="text"
                    value={laserModal.thick}
                    onChange={e => setLaserModal({ ...laserModal, thick: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded text-primary font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase mb-1">Width (mm)</label>
                  <input
                    type="text"
                    value={laserModal.width}
                    onChange={e => setLaserModal({ ...laserModal, width: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded text-primary font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase mb-1">Length (mm)</label>
                  <input
                    type="text"
                    value={laserModal.length}
                    onChange={e => setLaserModal({ ...laserModal, length: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded text-primary font-mono"
                  />
                </div>
              </div>

              {/* Laser - Setting Cost */}
              <div className="p-3 border border-theme-subtle rounded-lg space-y-2">
                <div className="text-xs font-bold text-primary flex items-center justify-between">
                  <span>Laser - Setting Cost</span>
                  <span className="font-mono text-amber-600 dark:text-amber-400">{formatCurrency(settingCost, false, currency)}</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-muted mb-1">Setting Time (hrs)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={laserModal.settingTime}
                      onChange={e => setLaserModal({ ...laserModal, settingTime: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded text-primary font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-muted mb-1">Cost for Hour</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={laserModal.settingRate}
                      onChange={e => setLaserModal({ ...laserModal, settingRate: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded text-primary font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Laser - Cost for Piercing */}
              <div className="p-3 border border-theme-subtle rounded-lg space-y-2">
                <div className="text-xs font-bold text-primary flex items-center justify-between">
                  <span>Laser - Cost for Piercing</span>
                  <span className="font-mono text-amber-600 dark:text-amber-400">{formatCurrency(piercingCost, false, currency)}</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-muted mb-1">No. of Piercing Holes</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={laserModal.piercingHoles}
                      onChange={e => setLaserModal({ ...laserModal, piercingHoles: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded text-primary font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-muted mb-1">Cost for Hole</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={laserModal.piercingRate}
                      onChange={e => setLaserModal({ ...laserModal, piercingRate: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded text-primary font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Laser - Cost for Cutting Length */}
              <div className="p-3 border border-theme-subtle rounded-lg space-y-2">
                <div className="text-xs font-bold text-primary flex items-center justify-between">
                  <span>Laser - Cost for Cutting Length</span>
                  <span className="font-mono text-amber-600 dark:text-amber-400">{formatCurrency(cuttingCost, false, currency)}</span>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-muted mb-1">Cutting Length (mm)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={laserModal.cuttingLength}
                      onChange={e => setLaserModal({ ...laserModal, cuttingLength: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded text-primary font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-muted mb-1">Base Rate × 120% (Ref)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 0.25"
                      defaultValue={0.25}
                      onChange={e => {
                        const base = Number(e.target.value) || 0;
                        setLaserModal({ ...laserModal, cuttingRate: Number((base * 1.2).toFixed(4)) });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded text-primary font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-muted mb-1">Cost for 1mm</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={laserModal.cuttingRate}
                      onChange={e => setLaserModal({ ...laserModal, cuttingRate: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-xs bg-surface border border-theme-subtle rounded text-primary font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Overhead, Profit & Totals */}
              <div className="p-3.5 bg-amber-500/5 border border-amber-500/30 rounded-lg space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-secondary font-semibold">Total Machine Cost (Setting + Piercing + Cutting):</span>
                  <span className="font-mono font-bold text-primary">{formatCurrency(machineCost, false, currency)}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="flex items-center justify-between gap-2 bg-surface px-2.5 py-1.5 rounded border border-theme-subtle">
                    <span className="text-[11px] font-semibold text-muted">Overhead %</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={laserModal.overheadPct}
                      onChange={e => setLaserModal({ ...laserModal, overheadPct: Number(e.target.value) || 0 })}
                      className="w-16 text-right font-mono font-bold text-primary bg-transparent outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-surface px-2.5 py-1.5 rounded border border-theme-subtle">
                    <span className="text-[11px] font-semibold text-muted">Profit %</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={laserModal.profitPct}
                      onChange={e => setLaserModal({ ...laserModal, profitPct: Number(e.target.value) || 0 })}
                      className="w-16 text-right font-mono font-bold text-primary bg-transparent outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-between text-[11px] text-muted pt-1">
                  <span>Over head {laserModal.overheadPct}%:</span>
                  <span className="font-mono">{formatCurrency(withOverhead, false, currency)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-muted">
                  <span>Profit {laserModal.profitPct}%:</span>
                  <span className="font-mono">{formatCurrency(totalPrice, false, currency)}</span>
                </div>
                <div className="flex justify-between text-sm font-black text-amber-600 dark:text-amber-400 border-t border-amber-500/20 pt-2">
                  <span>Total Price:</span>
                  <span className="font-mono">{formatCurrency(totalPrice, false, currency)}</span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setLaserModal(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" icon={Zap} className="bg-amber-600 hover:bg-amber-500 text-white font-bold">
                  {laserModal.editingId ? 'Update Laser Costing' : 'Add to Laser Section'}
                </Button>
              </div>
            </form>
          </Modal>
        )
      })()}

    </div>
  )
}

import React, { useState, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { 
  Plus, Filter, X, Package, LayoutGrid, List, User, Phone, FileText, Bell, Trash2,
  Flame, Clock, AlertTriangle, CheckCircle2, XCircle, ArrowUpDown, ChevronDown, 
  Building2, Mail, ExternalLink, RefreshCw, Trophy, Zap, SlidersHorizontal, Search,
  Briefcase, ArrowRight, Eye, Check, Calendar, Layers, Sparkles, Edit3, MessageSquare, PhoneCall, Camera,
  FileEdit, Printer, UserPlus, UserCheck, AlertCircle, Award, Send, BarChart3
} from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { SearchBar } from '@/components/ui/SearchBar'
import { DataTable, Column } from '@/components/ui/DataTable'
import { Modal } from '@/components/ui/Modal'
import { useLeads, useFollowups, useCustomers, useQuotations, useFinishedGoodsOrders, useInvoices, invalidateDataCache } from '@/hooks/useData'
import { useSettings } from '@/contexts/SettingsContext'
import { useAuth } from '@/contexts/AuthContext'
import { getAllowedQuotationMode } from '@/config/permissions'
import { QuotationPrintView } from '@/components/QuotationPrintView'
import { printElement } from '@/lib/printElement'
import { exportToPdf } from '@/lib/exportToPdf'
import { SearchableSelect } from '@/components/ui/SearchableSelect'
import { CustomerAutocomplete } from '@/components/ui/CustomerAutocomplete'
import { useDialog } from '@/components/ui/DialogProvider'
import { createLead, updateLead, deleteLead, convertLeadToCustomer, fetchQuotations, deleteQuotation, createInvoice, createCustomer, createCustomerGRN, fetchAllCustomerGRNs, updateCustomerGRN, deleteCustomerGRN, createFollowup, updateFollowup } from '@/lib/api'
import { formatCurrency, formatDate, relativeTime, toMySQLDate, resolveDocCurrencyAndRate, getLiveExchangeRate } from '@/lib/utils'
import { PageHelpButton } from '@/components/help/PageHelpButton'
import { SamplePhotoUploadSection } from '@/components/crm/SamplePhotoUploadSection'
import { SamplePhotoViewerModal } from '@/components/crm/SamplePhotoViewerModal'
import { findMatchingSamplePhotos, extractPhotosFromGrn } from '@/lib/samplePhotos'
import { QuotationAttachmentsGallery } from '@/components/crm/QuotationAttachmentsGallery'
import { analyzeCustomerIntelligence, buildAIFollowupRecommendations, AICustomerProfile } from '@/lib/aiCustomerIntelligence'
import { AICustomerBadge, AICustomerInsightPanel } from '@/components/crm/AICustomerBadge'
import { LeadsReportingView } from '@/components/crm/LeadsReportingView'

const STAGES = ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'won', 'lost'] as const
const STAGE_LABELS: Record<string, string> = {
  new: 'New', contacted: 'Contacted', qualified: 'Qualified',
  proposal: 'Proposal', negotiation: 'Negotiation', won: 'Won', lost: 'Lost',
}

type ViewMode = 'kanban' | 'list' | 'reporting'
type PresetFilter = 'active' | 'hot' | 'stale' | 'won' | 'lost' | 'all'
type CardDensity = 'detailed' | 'compact'

export const getNextSampleGrnId = (existingGrns: any[] = [], currentList: any[] = []) => {
  let maxNum = 0;
  const all = [...(existingGrns || []), ...(currentList || [])];
  for (const g of all) {
    const id = g?.id;
    if (typeof id === 'string') {
      const m = id.match(/^(?:S-|GRN-)?(\d+)$/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
  }
  return `S-${(maxNum + 1).toString().padStart(4, '0')}`;
};

const BufferedInput: React.FC<{
  value: string;
  onCommit: (val: string) => void;
  uppercase?: boolean;
  className?: string;
  placeholder?: string;
  required?: boolean;
  type?: string;
}> = React.memo(({ value, onCommit, uppercase, ...props }) => {
  const [local, setLocal] = useState(value || '');
  const timerRef = React.useRef<any>(null);

  useEffect(() => {
    setLocal(value || '');
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = uppercase ? e.target.value.toUpperCase() : e.target.value;
    setLocal(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      onCommit(next);
    }, 250);
  };

  const handleBlur = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (local !== (value || '')) onCommit(local);
  };

  return <input {...props} value={local} onChange={handleChange} onBlur={handleBlur} />;
});

const CompanyAutocompleteInput: React.FC<{
  value: string;
  customers: any[];
  onChange: (val: string) => void;
  onSelectCustomer: (c: any) => void;
}> = React.memo(({ value, customers, onChange, onSelectCustomer }) => {
  const [open, setOpen] = useState(false);

  const matches = useMemo(() => {
    const q = (value || '').trim().toLowerCase();
    if (!q || !open || !Array.isArray(customers)) return [];
    const res: any[] = [];
    for (let i = 0; i < customers.length; i++) {
      const c = customers[i];
      const comp = String(c.company || '').toLowerCase();
      const name = String(c.name || '').toLowerCase();
      if (comp.includes(q) || name.includes(q)) {
        res.push(c);
        if (res.length >= 8) break;
      }
    }
    return res;
  }, [value, open, customers]);

  return (
    <div className="relative">
      <input
        required
        value={value}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={e => {
          onChange(e.target.value.toUpperCase());
          setOpen(true);
        }}
        className="w-full input-base uppercase font-semibold"
        placeholder="E.G. TECHNOVA PVT LTD"
        autoComplete="off"
      />
      {open && matches.length > 0 && (
        <div
          onMouseDown={e => e.preventDefault()}
          className="absolute left-0 right-0 top-full mt-1 z-[150] bg-surface border border-theme rounded-lg shadow-xl max-h-56 overflow-y-auto divide-y divide-theme-subtle/40"
        >
          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted bg-surface2/50">
            Existing Customers ({matches.length})
          </div>
          {matches.map((c: any) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onSelectCustomer(c);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 hover:bg-rex-500/10 transition-colors flex items-center justify-between gap-2 text-xs cursor-pointer"
            >
              <div className="min-w-0">
                <div className="font-bold text-primary truncate">{c.company || c.name}</div>
                {c.company && c.name && (
                  <div className="text-[10px] text-muted truncate">Contact: {c.name}{c.phone ? ` · ${c.phone}` : ''}</div>
                )}
              </div>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0 font-semibold">
                {c.id}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

const IsolatedLeadFormModal: React.FC<{
  initialData: any;
  renderForm: (
    formData: any,
    setFormData: React.Dispatch<React.SetStateAction<any>>,
    showCustomerSearch: boolean,
    setShowCustomerSearch: React.Dispatch<React.SetStateAction<boolean>>
  ) => React.ReactNode;
}> = React.memo(({ initialData, renderForm }) => {
  const [localFormData, setLocalFormData] = useState<any>(initialData);
  const [localShowCustomerSearch, setLocalShowCustomerSearch] = useState(false);

  useEffect(() => {
    setLocalFormData(initialData);
    setLocalShowCustomerSearch(false);
  }, [initialData]);

  return <>{renderForm(localFormData, setLocalFormData, localShowCustomerSearch, setLocalShowCustomerSearch)}</>;
});

export const Leads: React.FC<{ initialView?: ViewMode }> = ({ initialView }) => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { data: leads, loading, refetch } = useLeads()
  const { data: customers = [] } = useCustomers()
  const { data: allFollowups, refetch: refetchFollowups } = useFollowups()
  const { data: allQuotations = [] } = useQuotations()
  const { data: allSalesOrders = [] } = useFinishedGoodsOrders()
  const { data: allInvoices = [] } = useInvoices()
  const [proposalAgingFilter, setProposalAgingFilter] = useState<'all' | '0-7' | '8-14' | '15+'>('all')
  const [showRemindersDashboard, setShowRemindersDashboard] = useState(false)
  const [reminderModalLead, setReminderModalLead] = useState<any | null>(null)
  const [reminderMode, setReminderMode] = useState<'reminder' | 'contacted'>('reminder')
  const [reminderType, setReminderType] = useState<string>('call')
  const [reminderPriority, setReminderPriority] = useState<string>('medium')
  const [reminderDate, setReminderDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [reminderTime, setReminderTime] = useState<string>('09:30')
  const [reminderSubject, setReminderSubject] = useState<string>('')
  const [reminderNote, setReminderNote] = useState('')
  const [savingReminder, setSavingReminder] = useState(false)
  const [syncingWon, setSyncingWon] = useState(false)
  const [view, setView]     = useState<ViewMode>(initialView || 'kanban')
  const [search, setSearch] = useState(() => searchParams.get('search') || searchParams.get('id') || '')

  useEffect(() => {
    if (initialView) setView(initialView)
  }, [initialView])

  useEffect(() => {
    const s = searchParams.get('search') || searchParams.get('id')
    if (s !== null && s !== undefined) {
      setSearch(s)
    }
  }, [searchParams])
  const [presetFilter, setPresetFilter] = useState<PresetFilter>('active')
  const [leadTypeFilter, setLeadTypeFilter] = useState<'all' | 'custom' | 'product'>('all')
  const [selectedStage, setSelectedStage] = useState<string>('all')
  const [selectedPriority, setSelectedPriority] = useState<string>('all')
  const [selectedOwner, setSelectedOwner] = useState<string>('all')
  const [sortBy, setSortBy] = useState<string>('date_desc')
  const [displayLimit, setDisplayLimit] = useState<number>(20)
  const [showAllLeads, setShowAllLeads] = useState<boolean>(false)
  const [cardDensity, setCardDensity] = useState<CardDensity>('compact')
  const [collapsedStages, setCollapsedStages] = useState<Record<string, boolean>>({})
  const toggleStageCollapse = (stage: string) => {
    setCollapsedStages(prev => ({ ...prev, [stage]: !prev[stage] }))
  }
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [leadGrns, setLeadGrns] = useState<any[]>([])
  const [submitting, setSubmitting] = useState(false)
  
  // 360° Command Center Drawer State
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null)
  const selectedLead = useMemo(() => {
    if (!selectedLeadId) return null;
    return leads.find((l: any) => l.id === selectedLeadId) || null;
  }, [leads, selectedLeadId])
  const { settings } = useSettings()
  const { user } = useAuth()
  const quotationMode = useMemo(() => getAllowedQuotationMode(user?.permissions, user?.role), [user?.permissions, user?.role])
  const isProductLead = (leadObj: any): boolean => {
    if (!leadObj) return false
    if (leadObj.leadType === 'product') return true
    if (leadObj.leadType === 'custom') return false
    const qList = leadQuotesMap[leadObj.id] || []
    return qList.some((q: any) => q.isProduct)
  }
  const getNewQuotePath = (leadOrId: any, forceType?: 'custom' | 'product') => {
    const id = typeof leadOrId === 'string' ? leadOrId : leadOrId?.id
    const resolvedIsProduct =
      forceType ? forceType === 'product'
      : typeof leadOrId === 'object' ? isProductLead(leadOrId)
      : quotationMode === 'product'
    return resolvedIsProduct
      ? `/crm/product-quotations/new/${id}`
      : `/crm/quotations/new/${id}`
  }
  const { toast, showAlert, showConfirm } = useDialog()

  const handleNavigateToNewQuote = async (_leadObj: any, targetPath: string) => {
    navigate(targetPath);
  };
  const isAdmin = Boolean(
    user?.role === 'admin' ||
    user?.roleName?.toLowerCase() === 'admin' ||
    user?.roleName?.toLowerCase().includes('administrator') ||
    user?.permissions?.includes('*') ||
    user?.permissions?.includes('admin')
  )
  const [showRegNotice, setShowRegNotice] = useState(true)
  const isCrmOrAdmin = Boolean(
    isAdmin ||
    String(user?.role || '').toLowerCase().includes('crm') ||
    String(user?.role || '').toLowerCase().includes('sales') ||
    String(user?.roleName || '').toLowerCase().includes('crm') ||
    String(user?.roleName || '').toLowerCase().includes('sales')
  )
  const [deletedGrnIds, setDeletedGrnIds] = useState<string[]>([])
  const [updatingStage, setUpdatingStage] = useState(false)
  const [activeViewingPhotos, setActiveViewingPhotos] = useState<{ photos: any[], title?: string } | null>(null)
  const [previewQuoteData, setPreviewQuoteData] = useState<{ quotation: any, type: string, lead: any } | null>(null)

  const handleQuickStageChange = async (leadId: string, newStage: string) => {
    const current = leads.find((l: any) => l.id === leadId);
    if (!current || current.stage === newStage) return;
    setUpdatingStage(true);
    try {
      await updateLead(leadId, { ...current, stage: newStage, lastActivity: toMySQLDate(new Date()) });
      await refetch();
    } catch (e) {
      console.error(e);
    } finally {
      setUpdatingStage(false);
    }
  };

  const handleQuickConvertToCustomer = async (leadId: string) => {
    const ok = await showConfirm(
      'Are you sure you want to convert this lead to an official Customer? It will be saved into the Customer Database and marked as Won.',
      'Convert to Customer',
      { confirmLabel: 'Convert & Save', cancelLabel: 'Cancel' }
    );
    if (!ok) return;

    setSubmitting(true);
    try {
      const data = await convertLeadToCustomer(leadId);
      if (data.success) {
        toast(`Successfully converted & saved to Customer Database! Customer ID: ${data.customerId}`, 'success');
        await refetch();
      } else {
        toast(`Error: ${data.error}`, 'error');
      }
    } catch (e: any) {
      toast(`Error: ${e.message || 'Network error'}`, 'error');
    } finally {
      setSubmitting(false);
    }
  };
  
  // Custom Confirmation Modal State
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'lead' | 'quotation', id: string | number } | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [showCustomerSearch, setShowCustomerSearch] = useState<boolean>(false)

  const [formData, setFormData] = useState<any>({
    name: '', company: '', email: '', phone: '', source: 'website', leadType: 'custom', priority: 'medium', value: '', currency: 'LKR', isForeign: false, stage: 'new', vat: '', svat: '', description: '', customerId: '', saveToCustomerDatabase: true, requiresAdvance: false, address: '', brNumber: '', financeContactName: '', financeContactPhone: '', industry: '', includeGRN: false, grnItems: '', grnReceivedBy: '', grnList: [] as any[]
  })

  const [leadQuotations, setLeadQuotations] = React.useState<any[]>([])
  React.useEffect(() => {
    if (editId) {
      fetchQuotations(editId).then(setLeadQuotations).catch(console.error)
    } else {
      setLeadQuotations([])
    }
  }, [editId])

  // Fast memoized map of quotation numbers strictly per lead ID
  const leadQuotesMap = useMemo(() => {
    const lMap: Record<string, any[]> = {};

    (allQuotations || []).forEach((q: any) => {
      let parsed: any = {};
      try {
        parsed = typeof q.data === 'string' ? JSON.parse(q.data) : (q.data || {});
        if (typeof parsed === 'string') {
          try { parsed = JSON.parse(parsed); } catch(e) {}
        }
      } catch (e) {}

      const quoNo = q.quotationNo || parsed.quotationNo || q.docNo || parsed.docNo || q.id;
      const quoteObj = {
        id: q.id,
        raw: q,
        data: q.data,
        quotationNo: quoNo,
        status: q.status || parsed.status || 'Draft',
        type: q.type || parsed.type || 'custom',
        isProduct: q.type === 'product' || q.type === 'product_draft' || parsed.isProductQuotation,
        total: Number(q.totalAmount || parsed.custTotals?.withSSCL || parsed.total || 0),
        currency: resolveDocCurrencyAndRate(q).currency,
        leadId: q.leadId || parsed.leadId,
        customerId: q.customerId || parsed.customerId,
        company: q.leadCompany || parsed.company,
        customerName: parsed.customerName || q.leadName || '',
        date: q.date || q.createdAt
      };

      // Strictly index quotations ONLY by explicit lead ID
      const lKeys = [
        q.leadId, 
        parsed.leadId, 
        q.leadId ? String(q.leadId).replace(/^LEAD-0*/i, '') : null
      ].filter(Boolean);

      lKeys.forEach((key: any) => {
        const kStr = String(key);
        if (!lMap[kStr]) lMap[kStr] = [];
        if (!lMap[kStr].some(existing => String(existing.id) === String(quoteObj.id))) {
          lMap[kStr].push(quoteObj);
        }
      });
    });

    return lMap;
  }, [allQuotations]);

  const getLeadQuotes = React.useCallback((lead: any) => {
    if (!lead || !lead.id) return [];
    // Strictly isolate quotations to this specific lead ID only
    const directQuotes = leadQuotesMap[String(lead.id)] || [];
    const numId = String(lead.id).replace(/^LEAD-0*/i, '');
    const numQuotes = numId ? (leadQuotesMap[numId] || []) : [];
    
    const combined = [...directQuotes];
    numQuotes.forEach(q => {
      if (!combined.some(c => String(c.id) === String(q.id))) {
        combined.push(q);
      }
    });

    return combined;
  }, [leadQuotesMap]);

  const aiContext = useMemo(() => ({
    customers: customers || [],
    salesOrders: allSalesOrders || [],
    invoices: allInvoices || [],
    quotations: allQuotations || [],
    leads: leads || [],
    followups: allFollowups || [],
  }), [customers, allSalesOrders, allInvoices, allQuotations, leads, allFollowups]);

  const aiProfilesMap = useMemo(() => {
    const map: Record<string, AICustomerProfile> = {};
    (leads || []).forEach((l: any) => {
      if (l?.id) {
        map[String(l.id)] = analyzeCustomerIntelligence(l, aiContext);
      }
    });
    return map;
  }, [leads, aiContext]);

  const aiFollowupQueue = useMemo(() => {
    return buildAIFollowupRecommendations(leads || [], aiContext);
  }, [leads, aiContext]);

  const openAIFollowupModal = (lead: any, profile?: AICustomerProfile, mode: 'reminder' | 'contacted' = 'reminder') => {
    const p = profile || aiProfilesMap[String(lead?.id)] || analyzeCustomerIntelligence(lead, aiContext);
    const rec = p.recommendedFollowup;
    setReminderModalLead(lead);
    setReminderMode(mode);
    setReminderType(mode === 'contacted' ? 'call' : rec.type);
    setReminderPriority(rec.priority);
    setReminderDate(mode === 'contacted' ? new Date().toISOString().slice(0, 10) : rec.dueDate);
    setReminderTime(rec.dueTime || '09:30');
    setReminderSubject(mode === 'contacted' ? `Contacted ${lead?.company || lead?.name || 'Lead'}` : rec.subject);
    setReminderNote(mode === 'contacted' ? '' : rec.notes);
  };

  const handleMarkFollowupDone = async (followupId: string, outcome = 'Followed up via Leads Command') => {
    try {
      await updateFollowup(followupId, {
        status: 'done',
        outcome,
        completedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
      });
      invalidateDataCache('followups');
      await refetchFollowups();
      toast('Follow-up marked as done!', 'success');
    } catch (e: any) {
      toast(e?.message || 'Failed to update follow-up', 'error');
    }
  };

    useEffect(() => {
    fetchAllCustomerGRNs().then(setLeadGrns).catch(() => {});
  }, []);

  // Dedicated Collect Sample Modal State
  const [sampleModalLead, setSampleModalLead] = useState<any | null>(null);
  const [sampleModalData, setSampleModalData] = useState<any>({
    id: '',
    quoteId: '',
    quoNo: '',
    items: [{ description: '', qty: 1, unit: 'Nos' }],
    receivedAt: new Date().toISOString().slice(0, 10),
    receivedBy: 'System Admin',
    notes: '',
    photos: []
  });
  const [leadQuotesForSample, setLeadQuotesForSample] = useState<any[]>([]);
  const [collectingSample, setCollectingSample] = useState(false);

  const openCollectSampleModal = async (lead: any) => {
    setSampleModalLead(lead);
    const nextGrnId = getNextSampleGrnId(leadGrns);
    setSampleModalData({
      id: nextGrnId,
      quoteId: '',
      quoNo: '',
      items: [{ description: '', qty: 1, unit: 'Nos' }],
      receivedAt: new Date().toISOString().slice(0, 10),
      receivedBy: user?.name || 'System Admin',
      notes: '',
      photos: []
    });
    try {
      const quotes = await fetchQuotations(lead.id);
      let qList = Array.isArray(quotes) ? quotes : [];
      if (qList.length === 0) {
        qList = getLeadQuotes(lead);
      }
      setLeadQuotesForSample(qList);
      if (qList.length === 1) {
        setSampleModalData((prev: any) => ({
          ...prev,
          quoteId: qList[0].id,
          quoNo: qList[0].quotationNo || qList[0].docNo || qList[0].id
        }));
      }
    } catch (e) {
      setLeadQuotesForSample(getLeadQuotes(lead));
    }
  };

  const handleSaveSampleFromLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sampleModalLead) return;
    setCollectingSample(true);
    try {
      const res = await createCustomerGRN({
        id: sampleModalData.id,
        leadId: sampleModalLead.id,
        customerCompany: sampleModalLead.company,
        customerName: sampleModalLead.name,
        customerPhone: sampleModalLead.phone || '',
        quoteId: sampleModalData.quoteId || '',
        quoNo: sampleModalData.quoNo || '',
        items: JSON.stringify(sampleModalData.items),
        receivedAt: sampleModalData.receivedAt,
        receivedBy: sampleModalData.receivedBy || user?.name || 'System Admin',
        notes: sampleModalData.notes,
        photos: JSON.stringify(sampleModalData.photos || []),
        status: 'In Stock'
      });
      if (res && res.success) {
        const updatedGrns = await fetchAllCustomerGRNs();
        setLeadGrns(updatedGrns);
        setSampleModalLead(null);
        toast('Sample photos saved successfully!', 'success');
      } else {
        toast('Failed to save sample: ' + (res?.error || 'Unknown error'), 'error');
      }
    } catch (err: any) {
      toast('Error: ' + err.message, 'error');
    } finally {
      setCollectingSample(false);
    }
  };

  const openCreateModal = (defaultLeadType?: 'custom' | 'product' | React.MouseEvent) => {
    const resolvedType: 'custom' | 'product' = (defaultLeadType === 'product' || defaultLeadType === 'custom') ? defaultLeadType : 'custom'
    setEditId(null)
    setDeletedGrnIds([])
    setShowCustomerSearch(false)
    setFormData({ 
      name: '', company: '', email: '', phone: '', source: 'website', leadType: resolvedType, priority: 'medium', value: '', currency: 'LKR', isForeign: false, stage: 'new', vat: '', svat: '', description: '', customerId: '', saveToCustomerDatabase: true, requiresAdvance: false, address: '', brNumber: '', financeContactName: '', financeContactPhone: '', industry: '', 
      grnList: [] as any[] 
    })
    setIsModalOpen(true)
  }

  useEffect(() => {
    const newType = searchParams.get('newLeadType')
    if (newType === 'product' || newType === 'custom') {
      openCreateModal(newType)
    }
  }, [searchParams])

  const openEditModal = (lead: any) => {
    setEditId(lead.id)
    setDeletedGrnIds([])
    setShowCustomerSearch(false)
    const { currency: resolvedCur, isUSD: resolvedUsd } = resolveDocCurrencyAndRate(lead)
    setFormData({
      name: lead.name || lead.customerContactName || '',
      company: lead.company || lead.customerCompanyName || '',
      email: lead.email || lead.customerEmail || '',
      phone: lead.phone || lead.customerPhone || '',
      source: lead.source || 'website',
      leadType: lead.leadType || (leadQuotesMap[lead.id]?.some((q: any) => q.isProduct) ? 'product' : 'custom'),
      currency: resolvedCur,
      isForeign: Boolean(lead.isForeign || resolvedUsd),
      vat: lead.vat || '',
      svat: lead.svat || '',
      description: lead.description || '',
      customerId: lead.customerId || '',
      priority: lead.priority || 'medium',
      value: String(lead.value !== undefined && lead.value !== null ? lead.value : ''),
      stage: lead.stage || 'new',
      saveToCustomerDatabase: !lead.customerId,
      address: lead.address || '',
      brNumber: lead.brNumber || '',
      financeContactName: lead.financeContactName || '',
      financeContactPhone: lead.financeContactPhone || '',
      industry: lead.industry || '',
      grnList: findMatchingSamplePhotos(
        { id: lead.id, leadId: lead.id, customerName: lead.name, customerCompany: lead.company, company: lead.company },
        leadGrns
      ).grns.map((g: any) => {
        let items: any[] = [];
        try {
          items = typeof g.items === 'string' ? JSON.parse(g.items) : (Array.isArray(g.items) ? g.items : [{ description: g.items || '', qty: 1, unit: 'Nos' }]);
        } catch(e) {
          items = [{ description: g.items || '', qty: 1, unit: 'Nos' }];
        }
        const photos = extractPhotosFromGrn(g);
        return {
          id: g.id,
          isExisting: true,
          items: items.length > 0 ? items : [{ description: '', qty: 1, unit: 'Nos' }],
          receivedAt: g.receivedAt ? g.receivedAt.slice(0, 10) : new Date().toISOString().slice(0, 10),
          receivedBy: g.receivedBy || user?.name || 'System Admin',
          notes: g.notes || '',
          photos: photos
        };
      })
    })
    setIsModalOpen(true)
  }

  const handleSaveLead = async (e: React.FormEvent, submittedFormData?: any) => {
    e.preventDefault();
    const activeForm = submittedFormData || formData;
    if (!activeForm.company?.trim()) {
      toast('Please enter a Company / Business Name.', 'warning');
      return;
    }
    if (!activeForm.name?.trim()) {
      toast('Please enter a Contact Person Name.', 'warning');
      return;
    }
    if (!activeForm.phone?.trim()) {
      toast('Please enter a Phone Number.', 'warning');
      return;
    }

    setSubmitting(true);
    let currentLeadId = editId;

    try {
      const payload: any = {
        ...activeForm,
        company: (activeForm.company || '').trim().toUpperCase(),
        name: (activeForm.name || '').trim(),
        phone: (activeForm.phone || '').trim(),
        value: Number(activeForm.value) || 0,
        currency: activeForm.isForeign || String(activeForm.currency || '').toUpperCase() === 'USD' ? 'USD' : (activeForm.currency || 'LKR'),
        isForeign: Boolean(activeForm.isForeign || String(activeForm.currency || '').toUpperCase() === 'USD'),
        lastActivity: toMySQLDate(new Date())
      };

      if (editId) {
        // Update existing lead
        const res = await updateLead(editId, payload);
        if (res && res.customerId && !activeForm.customerId) {
          setFormData((prev: any) => ({ ...prev, customerId: res.customerId }));
        }
      } else {
        // Create new lead
        const newLeadId = 'LEAD-' + Math.floor(Math.random() * 10000).toString().padStart(4, '0');
        payload.id = newLeadId;
        payload.probability = Number(payload.probability) || 10;
        payload.assignedTo = user?.name || 'System Admin';
        currentLeadId = newLeadId;
        const res = await createLead(payload);
        if (res && res.customerId) {
          payload.customerId = res.customerId;
        }
      }

      // Process removed customer GRNs
      if (deletedGrnIds.length > 0) {
        for (const delId of deletedGrnIds) {
          try {
            await deleteCustomerGRN(delId);
          } catch (e) {
            console.error('Failed to delete sample GRN:', e);
          }
        }
        setDeletedGrnIds([]);
      }

      // Save/Update samples
      if (activeForm.grnList && activeForm.grnList.length > 0 && currentLeadId) {
        for (const g of activeForm.grnList) {
          const isExisting = g.isExisting || (g.id && leadGrns.some((lg: any) => lg.id === g.id));
          const itemsPayload = typeof g.items === 'string' ? g.items : JSON.stringify(g.items || []);
          const photosPayload = Array.isArray(g.photos) ? JSON.stringify(g.photos) : (typeof g.photos === 'string' ? g.photos : '[]');

          if (isExisting && g.id) {
            await updateCustomerGRN(g.id, {
              customerName: activeForm.name,
              customerCompany: activeForm.company,
              customerPhone: activeForm.phone || '',
              items: itemsPayload,
              receivedBy: g.receivedBy || user?.name || 'System Admin',
              receivedAt: g.receivedAt || new Date().toISOString().slice(0, 10),
              notes: g.notes || '',
              photos: photosPayload
            });
          } else {
            await createCustomerGRN({
              id: g.id || undefined,
              quoteId: '',
              quoNo: '',
              leadId: currentLeadId,
              customerName: activeForm.name,
              customerCompany: activeForm.company,
              customerPhone: activeForm.phone || '',
              items: itemsPayload,
              receivedBy: g.receivedBy || user?.name || 'System Admin',
              receivedAt: g.receivedAt || new Date().toISOString().slice(0, 10),
              notes: g.notes || '',
              photos: photosPayload,
              status: 'In Stock'
            });
          }
        }
      }

      const updatedGrns = await fetchAllCustomerGRNs();
      setLeadGrns(updatedGrns);
      await refetch();
      setIsModalOpen(false);
      toast('Lead saved successfully!', 'success');
    } catch (err: any) {
      toast('Error saving lead: ' + (err.message || 'Unknown error'), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const handleConvertToCustomer = async (targetLeadId?: string) => {
    const lId = targetLeadId || editId;
    if (!lId) return;
    const ok = await showConfirm(
      'Are you sure you want to convert this lead to a Customer? It will be registered in the Customer Database and marked as Won.',
      'Register Customer',
      { confirmLabel: 'Convert to Customer', cancelLabel: 'Cancel' }
    );
    if (!ok) return;

    setSubmitting(true);
    try {
      const data = await convertLeadToCustomer(lId);
      if (data.success) {
        toast(`Successfully converted to Customer! ID: ${data.customerId}`, 'success');
        if (isModalOpen) {
          setFormData((prev: any) => ({ ...prev, customerId: data.customerId, stage: 'won', saveToCustomerDatabase: false }));
        }
        await refetch();
      } else {
        toast(`Error: ${data.error}`, 'error');
      }
    } catch (e: any) {
      toast(`Error: ${e.message || 'Network error'}`, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editId) return
    setDeleteTarget({ type: 'lead', id: editId })
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setSubmitting(true)
    
    if (deleteTarget.type === 'lead') {
      const res = await deleteLead(deleteTarget.id as string)
      if (res.error) {
        await showAlert("Cannot delete this lead because it has associated quotations, deals, or follow-ups. In an ERP system, you cannot delete records that have financial or transaction history. Please mark it as 'Lost' instead.", "Cannot Delete Lead");
      } else {
        toast('Lead deleted successfully', 'success');
        await refetch()
        setIsModalOpen(false)
      }
    } else if (deleteTarget.type === 'quotation') {
      await deleteQuotation(String(deleteTarget.id))
      toast('Quotation deleted', 'success');
      const fresh = await fetchQuotations(editId!)
      setLeadQuotations(fresh)
    }
    
    setSubmitting(false)
    setDeleteTarget(null)
  }

  const handleDragStart = (e: React.DragEvent, leadId: string) => {
    e.dataTransfer.setData('leadId', leadId)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
  }

  const handleDrop = async (e: React.DragEvent, targetStage: string) => {
    e.preventDefault()
    const leadId = e.dataTransfer.getData('leadId')
    if (!leadId) return
    const lead = leads.find(l => l.id === leadId)
    if (!lead || lead.stage === targetStage) return
    
    // Optimistic UI update could go here, but since it's local, simple refetch is fine
    // We just do the API call in background and refetch
    await updateLead(leadId, { ...lead, stage: targetStage, lastActivity: toMySQLDate(new Date()) })
    await refetch()
  }

  const getDaysSinceActivity = (dateStr?: string) => {
    if (!dateStr) return 999
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return 999
    const diffTime = Date.now() - d.getTime()
    return Math.max(0, Math.floor(diffTime / (1000 * 60 * 60 * 24)))
  }

  const getLeadValueLkr = (l: any) => {
    const raw = Number(l?.value || 0)
    const { currency, rate } = resolveDocCurrencyAndRate(l)
    return currency !== 'LKR' ? raw * rate : raw
  }

  const metrics = useMemo(() => {
    const list = leads || []
    const activeLeads = list.filter((l: any) => !['won', 'lost'].includes(l.stage))
    const activeValue = activeLeads.reduce((s: number, l: any) => s + getLeadValueLkr(l), 0)

    const hotLeads = activeLeads.filter((l: any) => (l.priority === 'high' || l.priority === 'urgent'))
    const hotValue = hotLeads.reduce((s: number, l: any) => s + getLeadValueLkr(l), 0)

    const staleLeads = activeLeads.filter((l: any) => getDaysSinceActivity(l.lastActivity) >= 7)

    const wonLeads = list.filter((l: any) => l.stage === 'won')
    const wonValue = wonLeads.reduce((s: number, l: any) => s + getLeadValueLkr(l), 0)

    const lostLeads = list.filter((l: any) => l.stage === 'lost')
    const conversionRate = list.length > 0 ? Math.round((wonLeads.length / list.length) * 100) : 0
    const avgDealSize = activeLeads.length > 0 ? Math.round(activeValue / activeLeads.length) : 0

    return {
      activeCount: activeLeads.length,
      activeValue,
      hotCount: hotLeads.length,
      hotValue,
      staleCount: staleLeads.length,
      wonCount: wonLeads.length,
      wonValue,
      lostCount: lostLeads.length,
      conversionRate,
      avgDealSize,
      totalCount: list.length
    }
  }, [leads])

  const uniqueOwners = useMemo(() => {
    const owners = new Set<string>()
    ;(leads || []).forEach((l: any) => {
      if (l.assignedTo && typeof l.assignedTo === 'string' && l.assignedTo.trim()) {
        owners.add(l.assignedTo.trim())
      }
    })
    return Array.from(owners)
  }, [leads])

  const filtered = useMemo(() => {
    let result = [...(leads || [])]

    // 1. Search Query
    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter((l: any) =>
        (l.name && l.name.toLowerCase().includes(q)) ||
        (l.company && l.company.toLowerCase().includes(q)) ||
        (l.id && l.id.toLowerCase().includes(q)) ||
        (l.phone && l.phone.toLowerCase().includes(q)) ||
        (l.email && l.email.toLowerCase().includes(q)) ||
        (l.description && l.description.toLowerCase().includes(q))
      )
    }

    // 2. Preset Filter
    if (presetFilter === 'active') {
      result = result.filter((l: any) => !['won', 'lost'].includes(l.stage))
    } else if (presetFilter === 'hot') {
      result = result.filter((l: any) => (l.priority === 'high' || l.priority === 'urgent') && !['won', 'lost'].includes(l.stage))
    } else if (presetFilter === 'stale') {
      result = result.filter((l: any) => getDaysSinceActivity(l.lastActivity) >= 7 && !['won', 'lost'].includes(l.stage))
    } else if (presetFilter === 'won') {
      result = result.filter((l: any) => l.stage === 'won')
    } else if (presetFilter === 'lost') {
      result = result.filter((l: any) => l.stage === 'lost')
    }

    // 3. Stage Filter
    if (selectedStage !== 'all') {
      result = result.filter((l: any) => l.stage === selectedStage)
      if (selectedStage === 'proposal' && proposalAgingFilter !== 'all') {
        result = result.filter((l: any) => {
          const days = Math.floor((Date.now() - new Date(l.updatedAt || l.createdAt || Date.now()).getTime()) / 86400000);
          const d = isNaN(days) ? 0 : days;
          if (proposalAgingFilter === '0-7') return d <= 7;
          if (proposalAgingFilter === '8-14') return d >= 8 && d <= 14;
          if (proposalAgingFilter === '15+') return d >= 15;
          return true;
        });
      }
    }

    // 4. Priority Filter
    if (selectedPriority !== 'all') {
      result = result.filter((l: any) => (l.priority || '').toLowerCase() === selectedPriority.toLowerCase())
    }

    // 5. Owner Filter
    if (selectedOwner !== 'all') {
      result = result.filter((l: any) => l.assignedTo === selectedOwner)
    }

    // 5b. Lead Quotation Type Filter (Custom vs Product)
    if (leadTypeFilter !== 'all') {
      result = result.filter((l: any) => {
        const isProd = l.leadType === 'product' || (l.leadType !== 'custom' && leadQuotesMap[l.id]?.some((q: any) => q.isProduct))
        return leadTypeFilter === 'product' ? isProd : !isProd
      })
    }

    // 6. Sorting
    result.sort((a: any, b: any) => {
      if (sortBy === 'value_desc') return Number(b.value || 0) - Number(a.value || 0)
      if (sortBy === 'value_asc') return Number(a.value || 0) - Number(b.value || 0)
      if (sortBy === 'prob_desc') return Number(b.probability || 0) - Number(a.probability || 0)
      if (sortBy === 'activity_asc') {
        return new Date(a.lastActivity || 0).getTime() - new Date(b.lastActivity || 0).getTime()
      }
      // date_desc (default): newest first
      const dateA = new Date(a.lastActivity || a.createdAt || 0).getTime();
      const dateB = new Date(b.lastActivity || b.createdAt || 0).getTime();
      if (dateB !== dateA) return dateB - dateA;
      return String(b.id || '').localeCompare(String(a.id || ''));
    })

    return result
  }, [leads, search, presetFilter, selectedStage, proposalAgingFilter, selectedPriority, selectedOwner, sortBy, leadTypeFilter, leadQuotesMap])

  const displayedStages = useMemo(() => {
    if (selectedStage !== 'all') {
      return [selectedStage as any]
    }
    if (presetFilter === 'active' || presetFilter === 'hot' || presetFilter === 'stale') {
      return ['new', 'contacted', 'qualified', 'proposal', 'negotiation'] as const
    }
    if (presetFilter === 'won') {
      return ['won'] as const
    }
    if (presetFilter === 'lost') {
      return ['lost'] as const
    }
    return STAGES
  }, [presetFilter, selectedStage])

  // Visible leads (Default latest 20, expand with See More)
  const visibleLeads = useMemo(() => {
    if (showAllLeads) return filtered;
    return filtered.slice(0, displayLimit);
  }, [filtered, showAllLeads, displayLimit]);

  const hasActiveFilters = search.trim() !== '' || selectedStage !== 'all' || selectedPriority !== 'all' || selectedOwner !== 'all' || presetFilter !== 'active' || sortBy !== 'date_desc' || showAllLeads

  const resetFilters = () => {
    setSearch('')
    setPresetFilter('active')
    setSelectedStage('all')
    setSelectedPriority('all')
    setSelectedOwner('all')
    setSortBy('date_desc')
    setDisplayLimit(20)
    setShowAllLeads(false)
  }

  const columns: Column<any>[] = [
    {
      key: 'name', 
      header: 'Company & Contact', 
      sortable: true,
      render: (_, row) => {
        const aiProfile = aiProfilesMap[String(row.id)];
        const isProd = isProductLead(row);
        return (
        <div className={`py-1 min-w-[210px] ${isProd ? 'border-l-4 border-l-emerald-500 pl-2.5' : ''}`}>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-bold text-sm text-primary hover:text-rex-600 transition-colors">
              {row.company || 'Unnamed Company'}
            </span>
            {isProd && (
              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 rounded-none">
                Product
              </span>
            )}
            {aiProfile && (
              <AICustomerBadge
                profile={aiProfile}
                variant="pill"
                onQuickFollowup={() => openAIFollowupModal(row, aiProfile)}
              />
            )}
          </div>
          <div className="flex items-center gap-2 mt-0.5 text-xs text-secondary flex-wrap">
            <span className="flex items-center gap-1">
              <User size={11} className="text-muted" /> {row.name || 'No contact'}
            </span>
            <span className="text-[10px] font-mono text-muted bg-surface2 px-1 rounded-none border border-theme-subtle">
              {row.id}
            </span>
            {row.customerId ? (
              <span className="text-[10px] font-mono text-emerald-600 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/30 font-bold" title={`Customer ID: ${row.customerId}`}>
                {row.customerId}
              </span>
            ) : (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handleQuickConvertToCustomer(row.id); }}
                className="text-[10px] font-semibold text-emerald-600 hover:text-emerald-700 bg-emerald-500/10 hover:bg-emerald-500/20 px-1.5 py-0.5 rounded border border-emerald-500/30 flex items-center gap-0.5 transition-colors cursor-pointer"
                title="Save & Convert to Customer Database"
              >
                <UserPlus size={10} />
                <span>+ Save Customer</span>
              </button>
            )}
          </div>
        </div>
        );
      },
    },
    {
      key: 'contact',
      header: 'Contact Info',
      render: (_, row) => (
        <div className="space-y-0.5 min-w-[150px] text-xs">
          {row.phone ? (
            <a 
              href={`tel:${row.phone}`} 
              onClick={e => e.stopPropagation()} 
              className="flex items-center gap-1.5 text-primary hover:text-rex-600 font-mono"
            >
              <Phone size={11} className="text-muted" /> {row.phone}
            </a>
          ) : (
            <span className="text-muted text-[11px] italic">No phone</span>
          )}
          {row.email && (
            <a 
              href={`mailto:${row.email}`} 
              onClick={e => e.stopPropagation()} 
              className="flex items-center gap-1.5 text-[11px] text-muted hover:text-primary truncate max-w-[160px]"
            >
              <Mail size={11} className="text-muted shrink-0" /> <span className="truncate">{row.email}</span>
            </a>
          )}
        </div>
      )
    },
    {
      key: 'quotation',
      header: 'Quotation #',
      render: (_, row) => {
        const quotes = getLeadQuotes(row);
        if (!quotes || quotes.length === 0) {
          return (
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <span className="italic text-[11px]">—</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(getNewQuotePath(row));
                }}
                className={`text-[10px] hover:underline font-semibold cursor-pointer ${isProductLead(row) ? 'text-emerald-600 dark:text-emerald-400' : 'text-rex-600 dark:text-rex-400'}`}
                title={isProductLead(row) ? 'Create Product Quotation for this Lead' : 'Create Custom Quotation for this Lead'}
              >
                + {isProductLead(row) ? 'Product Quote' : 'Quote'}
              </button>
            </div>
          );
        }

        return (
          <div className="flex flex-wrap gap-1.5 max-w-[240px]" onClick={e => e.stopPropagation()}>
            {quotes.map((q: any) => {
              const statusColor = 
                q.status === 'Approved' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30' :
                q.status === 'Sent' ? 'bg-blue-500/10 text-blue-600 border-blue-500/30' :
                q.status === 'Rejected' ? 'bg-red-500/10 text-red-600 border-red-500/30' :
                'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30';

              const editUrl = q.isProduct
                ? `/crm/product-quotations/new/${row.id}?quoteId=${q.id}`
                : `/crm/quotations/new/${row.id}?quoteId=${q.id}`;

              return (
                <div key={q.id} className="inline-flex items-stretch border border-theme-subtle bg-surface shadow-2xs overflow-hidden">
                  {/* Quote Number -> Opens in Builder (Edit) */}
                  <button
                    type="button"
                    onClick={() => navigate(editUrl)}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono font-bold hover:underline hover:opacity-90 cursor-pointer ${statusColor}`}
                    title={`Edit ${q.quotationNo} in Builder (${q.status}) • Value: ${formatCurrency(q.total, false, q.currency || 'LKR')}`}
                  >
                    <FileEdit size={10} className="shrink-0 text-amber-500" />
                    <span>{q.quotationNo}</span>
                  </button>
                  {/* View Document Preview Button */}
                  <button
                    type="button"
                    onClick={() => setPreviewQuoteData({
                      quotation: q.raw || q,
                      type: q.isProduct ? 'product' : 'main',
                      lead: row
                    })}
                    className="px-1.5 py-0.5 bg-surface hover:bg-surface2 text-muted hover:text-primary border-l border-theme-subtle transition-colors cursor-pointer flex items-center justify-center"
                    title={`View ${q.quotationNo} Document`}
                  >
                    <Eye size={11} />
                  </button>
                </div>
              );
            })}
          </div>
        );
      }
    },
    {
      key: 'stage',
      header: 'Stage & Priority',
      sortable: true,
      render: (_, row) => (
        <div className="space-y-1 min-w-[110px]">
          <Badge value={row.stage} />
          <div className="flex items-center gap-1">
            <Badge value={row.priority} size="sm" />
            {row.source && (
              <span className="text-[9px] uppercase tracking-wider text-muted font-medium">
                {row.source.replace(/_/g, ' ')}
              </span>
            )}
          </div>
        </div>
      )
    },
    {
      key: 'value',
      header: 'Deal Value & Probability',
      sortable: true,
      align: 'right',
      render: (_, row) => {
        const { currency: rowCur, rate: rowRate } = resolveDocCurrencyAndRate(row)
        return (
        <div className="space-y-1 text-right min-w-[130px]">
          <span className="font-mono font-bold text-xs text-primary block">
            {formatCurrency(Number(row.value || 0), false, rowCur)}
          </span>
          {rowCur !== 'LKR' && Number(row.value || 0) > 0 && (
            <span className="text-[9.5px] font-mono text-blue-600 dark:text-blue-400 block">
              ≈ {formatCurrency(Number(row.value || 0) * rowRate)}
            </span>
          )}
          <div className="flex items-center justify-end gap-1.5">
            <div className="w-16 h-1.5 bg-surface2 rounded-none overflow-hidden border border-theme-subtle">
              <div 
                className="h-full bg-rex-500 rounded-none" 
                style={{ width: `${row.probability || 10}%` }} 
              />
            </div>
            <span className="text-[10px] font-mono text-muted">{row.probability || 10}%</span>
          </div>
        </div>
        )
      }
    },
    {
      key: 'activity',
      header: 'Activity & Follow-up',
      sortable: true,
      render: (_, row) => {
        const days = getDaysSinceActivity(row.lastActivity)
        const isStale = days >= 7 && !['won', 'lost'].includes(row.stage)
        const aiProfile = aiProfilesMap[String(row.id)]

        return (
          <div className="space-y-1 min-w-[140px]" onClick={e => e.stopPropagation()}>
            <span className="text-xs text-secondary block">
              {relativeTime(row.lastActivity)}
            </span>
            {aiProfile?.nextFollowup ? (
              <button
                type="button"
                onClick={() => openAIFollowupModal(row, aiProfile, 'reminder')}
                className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border cursor-pointer ${
                  aiProfile.overdueFollowupsCount > 0
                    ? 'bg-rose-500/10 text-rose-600 border-rose-500/30'
                    : 'bg-blue-500/10 text-blue-600 border-blue-500/30'
                }`}
                title={aiProfile.nextFollowup.subject}
              >
                <Calendar size={10} /> {String(aiProfile.nextFollowup.dueDate || '').slice(0, 10)}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAIFollowupModal(row, aiProfile, 'reminder')}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 px-1.5 py-0.5 rounded border border-amber-500/30 cursor-pointer"
                title="Schedule AI Follow-up Reminder"
              >
                <Bell size={10} /> + AI Follow-up
              </button>
            )}
            {isStale && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                <AlertTriangle size={10} /> {days}d inactive
              </span>
            )}
          </div>
        )
      }
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (_, row) => (
        <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
          {(() => {
            const { photos: sPhotos, grns: matchedGrns } = findMatchingSamplePhotos({ id: row.id, leadId: row.id }, leadGrns);
            if (sPhotos.length === 0) return null;
            return (
              <button
                type="button"
                onClick={() => setActiveViewingPhotos({
                  photos: sPhotos,
                  title: `Sample Photos - ${row.company || row.name} (${matchedGrns.map(g => g.id).join(', ')})`
                })}
                className="px-2 py-1 text-xs font-semibold rounded-none bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 transition-colors flex items-center gap-1 cursor-pointer"
                title={`View ${sPhotos.length} Customer Sample Photo(s)`}
              >
                <Camera size={12} className="text-amber-500" /> Photos ({sPhotos.length})
              </button>
            );
          })()}
          <button
            type="button"
            onClick={() => openCollectSampleModal(row)}
            className="px-2 py-1 text-xs font-semibold rounded-none bg-surface hover:bg-surface2 text-primary border border-theme-subtle hover:border-rex-500 hover:text-rex-600 transition-colors flex items-center gap-1"
            title="Collect Customer Sample (GRN)"
          >
            <Package size={12} className="text-rex-600 dark:text-rex-400" /> Sample
          </button>
          {row.stage === 'qualified' && (
            <button
              type="button"
              onClick={() => handleNavigateToNewQuote(row, getNewQuotePath(row))}
              className="px-2 py-1 text-xs font-bold rounded-none bg-rex-600 hover:bg-rex-700 text-white transition-colors flex items-center gap-1"
              title="Create Quotation"
            >
              <FileText size={12} /> Quote
            </button>
          )}
        </div>
      )
    }
  ]

  const stageColorBorder: Record<string, string> = {
    won: 'border-b-2 border-b-emerald-500',
    lost: 'border-b-2 border-b-slate-400 opacity-60',
    negotiation: 'border-b-2 border-b-rex-500',
    new: 'border-b-2 border-b-blue-400',
    contacted: 'border-b-2 border-b-purple-400',
    qualified: 'border-b-2 border-b-cyan-400',
    proposal: 'border-b-2 border-b-amber-400',
  }

  if (loading) return <div className="p-8 text-center text-muted animate-pulse">Loading leads...</div>

  return (
    <div className="space-y-4 animate-fade-in pb-12">
      {isCrmOrAdmin && showRegNotice && (
        <div className="w-full px-4 py-2.5 bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-blue-500/10 border border-amber-500/35 rounded-lg flex items-center justify-between gap-3 text-xs shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle size={16} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="text-primary leading-snug">
              <strong className="font-bold text-amber-700 dark:text-amber-300">Customer Registration &amp; Tax Documents Reminder:</strong>{' '}
              <span className="text-secondary">
                Please complete customer registrations by submitting Tax Documents (VAT Certificate, SVAT, BR) so quotations &amp; sales orders can be approved smoothly.
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/crm/customers')}
              className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors"
            >
              Complete Registrations →
            </button>
            <button
              type="button"
              onClick={() => setShowRegNotice(false)}
              className="p-1 rounded text-muted hover:text-primary hover:bg-surface2/60 cursor-pointer"
              title="Dismiss"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}
      {view === 'reporting' ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-theme-subtle">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-none bg-blue-500/10 text-blue-500 border border-blue-500/20">
              <BarChart3 size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-primary tracking-tight">Leads Reporting &amp; Analytics</h1>
                <span className="text-xs font-mono font-bold bg-blue-500/10 text-blue-500 px-2 py-0.5 rounded-none border border-blue-500/20">
                  {metrics.totalCount} Leads Total
                </span>
              </div>
              <p className="text-xs text-secondary mt-0.5">
                Won vs pending performance, user-wise leaderboard, stage funnel, source breakdown, and aging analysis.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" icon={LayoutGrid} onClick={() => setView('kanban')}>
              Back to Pipeline
            </Button>
            <Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => refetch()}>
              Refresh
            </Button>
          </div>
        </div>
      ) : (
        <>
      {/* ── TOP HEADER ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-primary tracking-tight">Lead Pipeline & CRM Command</h1>
            <span className="text-xs font-mono font-bold bg-rex-500/10 text-rex-600 dark:text-rex-400 px-2 py-0.5 rounded-none border border-rex-500/20">
              {metrics.totalCount} Leads Total
            </span>
          </div>
          <p className="text-xs text-secondary mt-0.5">
            Real-time pipeline tracking, stale follow-up detection, sample collections, and quick quotation generation.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <PageHelpButton moduleId="crm-leads" />
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => refetch()} 
            disabled={loading}
            className="rounded-none border-theme text-xs"
          >
            <RefreshCw size={12} className={`mr-1.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>

          <Button
            variant={showRemindersDashboard ? 'primary' : 'outline'}
            size="sm"
            icon={Bell}
            onClick={() => setShowRemindersDashboard(v => !v)}
            className="rounded-none text-xs font-bold"
          >
            Reminders ({allFollowups.filter((f: any) => !['done', 'completed', 'cancelled', 'canceled'].includes(String(f.status || '').toLowerCase())).length})
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={Trophy}
            disabled={syncingWon}
            onClick={async () => {
              try {
                setSyncingWon(true)
                const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/leads/sync-won-from-orders`, { method: 'POST' })
                const data = await res.json()
                toast(`Synced ${data.updatedCount || 0} leads with Sales Orders to Won!`, 'success')
                refetch()
              } catch (e: any) {
                toast(e?.message || 'Failed to sync Won leads', 'error')
              } finally {
                setSyncingWon(false)
              }
            }}
            className="rounded-none text-xs font-bold text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10"
          >
            {syncingWon ? 'Syncing...' : 'Sync Won Orders'}
          </Button>
          <Button 
            variant="primary" 
            size="sm" 
            icon={Plus} 
            onClick={openCreateModal}
            className="rounded-none text-xs font-bold"
          >
            Add New Lead
          </Button>
        </div>
      </div>

      {/* ── FOLLOW-UP & REMINDERS DASHBOARD ── */}
      {showRemindersDashboard && (() => {
        const pendingFollowups = allFollowups.filter((f: any) => !['done', 'completed', 'cancelled', 'canceled'].includes(String(f.status || '').toLowerCase()));
        return (
        <GlassCard className="p-4 border-amber-500/30 bg-amber-500/5 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="text-sm font-bold text-primary flex items-center gap-2">
              <Bell size={15} className="text-amber-500" />
              AI Follow-up &amp; Reminders Command Center
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/crm/followups')}
                className="text-xs font-bold text-rex-600 dark:text-rex-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                Open Full Follow-ups Hub <ArrowRight size={12} />
              </button>
              <button onClick={() => setShowRemindersDashboard(false)} className="text-xs text-muted hover:text-primary cursor-pointer">Close</button>
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {/* Scheduled Reminders */}
            <div className="p-3 bg-surface border border-theme-subtle rounded-lg space-y-2 max-h-72 overflow-y-auto custom-scrollbar">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600 flex items-center justify-between">
                <span>Scheduled Reminders ({pendingFollowups.length})</span>
              </div>
              {pendingFollowups.slice(0, 12).map((f: any) => {
                const leadObj = leads.find((l: any) => l.id === f.relatedId);
                const prof = leadObj ? aiProfilesMap[String(leadObj.id)] : undefined;
                return (
                  <div key={f.id} className="flex items-center justify-between gap-2 p-2 rounded bg-surface2/50 border border-theme-subtle/60 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-primary truncate">{leadObj?.company || leadObj?.name || f.relatedName || 'Lead'}</span>
                        {prof && <AICustomerBadge profile={prof} variant="icon" onQuickFollowup={() => openAIFollowupModal(leadObj, prof)} />}
                      </div>
                      <div className="text-[11px] text-secondary truncate">{f.subject || f.notes || f.title || 'Follow-up'}</div>
                      <div className="text-[10px] font-mono text-amber-600">
                        {String(f.dueDate || f.date || '').slice(0, 10)} {f.dueTime ? `@ ${f.dueTime}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[10px] px-2 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10"
                        onClick={() => handleMarkFollowupDone(f.id)}
                      >
                        ✓ Done
                      </Button>
                      {leadObj && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[10px] px-2"
                          onClick={() => openAIFollowupModal(leadObj, prof, 'contacted')}
                        >
                          Log
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
              {pendingFollowups.length === 0 && (
                <div className="text-xs text-muted py-4 text-center">No pending reminders.</div>
              )}
            </div>

            {/* AI Recommended Smart Follow-ups */}
            <div className="p-3 bg-surface border border-rex-500/30 rounded-lg space-y-2 max-h-72 overflow-y-auto custom-scrollbar">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rex-600 dark:text-rex-400 flex items-center gap-1.5">
                <Sparkles size={12} />
                <span>AI Priority Follow-up Queue ({aiFollowupQueue.length})</span>
              </div>
              {aiFollowupQueue.slice(0, 12).map((item) => (
                <div key={item.lead.id} className="flex items-center justify-between gap-2 p-2 rounded bg-rex-500/5 border border-rex-500/20 text-xs">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-primary truncate">{item.lead.company || item.lead.name}</span>
                      <AICustomerBadge profile={item.profile} variant="icon" onQuickFollowup={() => openAIFollowupModal(item.lead, item.profile)} />
                    </div>
                    <div className="flex items-center gap-1 flex-wrap text-[9.5px] font-mono">
                      <span className="px-1 py-0.2 rounded bg-surface border border-theme-subtle text-primary font-bold">
                        {item.profile.ordersCount} Ord
                      </span>
                      <span className="px-1 py-0.2 rounded bg-surface border border-theme-subtle text-rex-600 dark:text-rex-300 font-bold">
                        {formatCurrency(item.profile.totalSalesRevenue)}
                      </span>
                      <span className="px-1 py-0.2 rounded bg-rose-500/10 text-rose-600 font-bold">
                        {item.profile.daysIdle}d
                      </span>
                      <span className="px-1 py-0.2 rounded bg-rex-500/15 text-rex-600 dark:text-rex-400 font-bold uppercase">
                        {item.profile.recommendedFollowup.type}
                      </span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    className="h-7 text-[10px] shrink-0 px-2"
                    onClick={() => openAIFollowupModal(item.lead, item.profile, 'reminder')}
                  >
                    ⚡ Schedule
                  </Button>
                </div>
              ))}
              {aiFollowupQueue.length === 0 && (
                <div className="text-xs text-muted py-4 text-center">All active leads covered!</div>
              )}
            </div>

            {/* Overdue Proposals (8+ Days) */}
            <div className="p-3 bg-surface border border-theme-subtle rounded-lg space-y-2 max-h-72 overflow-y-auto custom-scrollbar">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-600">
                Aging Proposals (8+ Days Idle)
              </div>
              {leads
                .filter((l: any) => String(l.stage || l.status || '').toLowerCase() === 'proposal')
                .map((l: any) => {
                  const days = getDaysSinceActivity(l.lastActivity || l.updatedAt || l.createdAt);
                  return { ...l, ageDays: isNaN(days) ? 0 : days };
                })
                .filter((l: any) => l.ageDays >= 8)
                .sort((a: any, b: any) => b.ageDays - a.ageDays)
                .slice(0, 12)
                .map((l: any) => {
                  const prof = aiProfilesMap[String(l.id)];
                  return (
                  <div key={l.id} className="flex items-center justify-between gap-2 p-2 rounded bg-surface2/50 border border-theme-subtle/60 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-primary truncate">{l.company || l.name}</span>
                        {prof && <AICustomerBadge profile={prof} variant="icon" onQuickFollowup={() => openAIFollowupModal(l, prof)} />}
                      </div>
                      <div className="text-[10px] font-mono text-rose-600 font-bold">{l.ageDays} days since last update</div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[10px] shrink-0"
                      onClick={() => openAIFollowupModal(l, prof, 'reminder')}
                    >
                      + AI Remind
                    </Button>
                  </div>
                )})}
            </div>
          </div>
        </GlassCard>
        );
      })()}

      {/* ── INTERACTIVE 5-METRIC COMMAND RIBBON (CLICK TO FILTER IMMEDIATELY) ── */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <GlassCard 
          onClick={() => { setPresetFilter('active'); setSelectedStage('all'); }}
          className={`p-3 border-theme-subtle rounded-none cursor-pointer transition-all hover:border-theme ${
            presetFilter === 'active' ? 'ring-1 ring-rex-500/50 bg-rex-500/5' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-muted uppercase tracking-wider font-semibold">Active Pipeline</span>
            <Briefcase size={13} className="text-rex-600 dark:text-rex-400" />
          </div>
          <p className="text-lg font-mono font-bold text-primary mt-1">{metrics.activeCount}</p>
          <span className="text-[11px] font-mono font-bold text-rex-600 dark:text-rex-300 block truncate">
            {formatCurrency(metrics.activeValue)}
          </span>
        </GlassCard>

        <GlassCard 
          onClick={() => { setPresetFilter('hot'); setSelectedStage('all'); }}
          className={`p-3 border-theme-subtle rounded-none cursor-pointer transition-all hover:border-theme ${
            presetFilter === 'hot' ? 'ring-1 ring-amber-500/50 bg-amber-500/5' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-muted uppercase tracking-wider font-semibold">🔥 Hot / Urgent</span>
            <Flame size={13} className="text-amber-500 animate-pulse" />
          </div>
          <p className="text-lg font-mono font-bold text-amber-600 dark:text-amber-400 mt-1">{metrics.hotCount}</p>
          <span className="text-[11px] font-mono text-muted block truncate">
            {formatCurrency(metrics.hotValue)}
          </span>
        </GlassCard>

        <GlassCard 
          onClick={() => { setPresetFilter('stale'); setSelectedStage('all'); }}
          className={`p-3 border-theme-subtle rounded-none cursor-pointer transition-all hover:border-theme ${
            presetFilter === 'stale' ? 'ring-1 ring-rose-500/50 bg-rose-500/5' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-muted uppercase tracking-wider font-semibold">⚠️ Needs Follow-up</span>
            <AlertTriangle size={13} className={metrics.staleCount > 0 ? "text-rose-500" : "text-muted"} />
          </div>
          <p className={`text-lg font-mono font-bold mt-1 ${metrics.staleCount > 0 ? 'text-rose-500' : 'text-primary'}`}>
            {metrics.staleCount}
          </p>
          <span className="text-[11px] text-muted block truncate">
            &gt; 7 days idle
          </span>
        </GlassCard>

        <GlassCard 
          onClick={() => { setPresetFilter('won'); setSelectedStage('all'); }}
          className={`p-3 border-theme-subtle rounded-none cursor-pointer transition-all hover:border-theme ${
            presetFilter === 'won' ? 'ring-1 ring-emerald-500/50 bg-emerald-500/5' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-muted uppercase tracking-wider font-semibold">🏆 Won Deals</span>
            <Trophy size={13} className="text-emerald-500" />
          </div>
          <p className="text-lg font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-1">{metrics.wonCount}</p>
          <span className="text-[11px] font-mono text-muted block truncate">
            {formatCurrency(metrics.wonValue)}
          </span>
        </GlassCard>

        <GlassCard className="p-3 border-theme-subtle rounded-none">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-muted uppercase tracking-wider font-semibold">Conversion & Avg</span>
            <Zap size={13} className="text-blue-500" />
          </div>
          <p className="text-lg font-mono font-bold text-primary mt-1">{metrics.conversionRate}%</p>
          <span className="text-[11px] font-mono text-muted block truncate">
            Avg: {formatCurrency(metrics.avgDealSize)}
          </span>
        </GlassCard>
      </div>

      {/* ── FILTER & WORKSPACE CONTROL BAR ──────────────────────────────────── */}
      <GlassCard className="p-3 space-y-2.5 rounded-none border-theme-subtle">
        {/* Preset Tabs */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {[
              { id: 'active', label: 'Active Pipeline', count: metrics.activeCount },
              { id: 'hot', label: '🔥 Hot Deals', count: metrics.hotCount },
              { id: 'stale', label: '⚠️ Needs Attention', count: metrics.staleCount },
              { id: 'won', label: '🏆 Won', count: metrics.wonCount },
              { id: 'lost', label: 'Lost', count: metrics.lostCount },
              { id: 'all', label: 'All Leads', count: metrics.totalCount }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => { setPresetFilter(tab.id as PresetFilter); setSelectedStage('all'); }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-none tracking-wider shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
                  presetFilter === tab.id
                    ? 'border-b-2 border-rex-600 text-rex-600 dark:text-rex-400 font-bold bg-rex-500/10 border-rex-500/30'
                    : 'bg-surface border border-theme-subtle text-muted hover:text-secondary hover:border-theme'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-none font-mono ${
                  presetFilter === tab.id ? 'bg-rex-600 text-white font-bold' : 'text-muted'
                }`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="text-xs text-rose-500 hover:text-rose-600 flex items-center gap-1 font-semibold cursor-pointer underline"
            >
              <X size={12} /> Clear all filters
            </button>
          )}
        </div>

        {/* Detailed Controls Row */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-1 border-t border-theme-subtle">
          <div className="flex items-center gap-2 flex-wrap flex-1">
            <div className="w-56">
              <SearchBar 
                placeholder="Search company, name, phone, email..." 
                value={search} 
                onChange={setSearch} 
                size="sm" 
                className="rounded-none text-xs" 
              />
            </div>

            {/* Stage Selector */}
            <select
              value={selectedStage}
              onChange={e => setSelectedStage(e.target.value)}
              className="bg-surface border border-theme-subtle rounded-none px-2 py-1 text-primary text-xs font-medium focus:border-primary outline-none"
            >
              <option value="all">Stage: All Stages</option>
              {STAGES.map(s => (
                <option key={s} value={s}>{STAGE_LABELS[s]}</option>
              ))}
            </select>

            {/* Priority Selector */}
            <select
              value={selectedPriority}
              onChange={e => setSelectedPriority(e.target.value)}
              className="bg-surface border border-theme-subtle rounded-none px-2 py-1 text-primary text-xs font-medium focus:border-primary outline-none"
            >
              <option value="all">Priority: All</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            {/* Owner Selector */}
            {uniqueOwners.length > 0 && (
              <select
                value={selectedOwner}
                onChange={e => setSelectedOwner(e.target.value)}
                className="bg-surface border border-theme-subtle rounded-none px-2 py-1 text-primary text-xs font-medium focus:border-primary outline-none"
              >
                <option value="all">Owner: All Reps</option>
                {uniqueOwners.map(owner => (
                  <option key={owner} value={owner}>{owner}</option>
                ))}
              </select>
            )}

            {/* Sort Selector */}
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value)}
              className="bg-surface border border-theme-subtle rounded-none px-2 py-1 text-primary text-xs font-medium focus:border-primary outline-none"
            >
              <option value="value_desc">Sort: Highest Value</option>
              <option value="value_asc">Sort: Lowest Value</option>
              <option value="activity_asc">Sort: Oldest Idle (Followup)</option>
              <option value="date_desc">Sort: Newest First</option>
              <option value="prob_desc">Sort: Highest Probability</option>
            </select>
          </div>

          {/* View Mode & Density Switch */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {/* Lead Type Split Filter (All / Custom / Product) */}
            <div className="flex items-center bg-surface border border-theme-subtle p-0.5 rounded-none text-xs">
              <button
                type="button"
                onClick={() => setLeadTypeFilter('all')}
                className={`px-2 py-1 text-[11px] rounded-none transition-colors cursor-pointer ${
                  leadTypeFilter === 'all' ? 'bg-surface2 text-primary font-bold' : 'text-muted hover:text-primary'
                }`}
              >
                All Types
              </button>
              <button
                type="button"
                onClick={() => setLeadTypeFilter('custom')}
                className={`px-2 py-1 text-[11px] rounded-none transition-colors cursor-pointer ${
                  leadTypeFilter === 'custom' ? 'bg-rex-500/15 text-rex-600 dark:text-rex-400 font-bold' : 'text-muted hover:text-primary'
                }`}
              >
                Custom Quote
              </button>
              <button
                type="button"
                onClick={() => setLeadTypeFilter('product')}
                className={`px-2 py-1 text-[11px] rounded-none transition-colors cursor-pointer flex items-center gap-1 ${
                  leadTypeFilter === 'product' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-bold' : 'text-muted hover:text-primary'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Product Quote
              </button>
            </div>
            {view === 'kanban' && (
              <div className="flex items-center bg-surface border border-theme-subtle p-0.5 rounded-none text-xs">
                <button
                  onClick={() => setCardDensity('compact')}
                  className={`px-2 py-1 text-[11px] rounded-none transition-colors cursor-pointer ${
                    cardDensity === 'compact' ? 'bg-surface2 text-primary font-bold' : 'text-muted hover:text-primary'
                  }`}
                  title="Compact Cards (Fits 3x more cards)"
                >
                  Compact
                </button>
                <button
                  onClick={() => setCardDensity('detailed')}
                  className={`px-2 py-1 text-[11px] rounded-none transition-colors cursor-pointer ${
                    cardDensity === 'detailed' ? 'bg-surface2 text-primary font-bold' : 'text-muted hover:text-primary'
                  }`}
                  title="Detailed Cards (Full view)"
                >
                  Detailed
                </button>
              </div>
            )}

            {/* Latest 20 vs All Toggle */}
            {filtered.length > 20 && (
              <div className="flex items-center bg-surface border border-theme-subtle p-0.5 rounded-none text-xs">
                <button
                  type="button"
                  onClick={() => { setShowAllLeads(false); setDisplayLimit(20); }}
                  className={`px-2 py-1 text-[11px] rounded-none transition-colors cursor-pointer ${
                    !showAllLeads ? 'bg-surface2 text-primary font-bold' : 'text-muted hover:text-primary'
                  }`}
                  title="Show Latest 20 Only"
                >
                  Latest 20
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllLeads(true)}
                  className={`px-2 py-1 text-[11px] rounded-none transition-colors cursor-pointer ${
                    showAllLeads ? 'bg-surface2 text-primary font-bold' : 'text-muted hover:text-primary'
                  }`}
                  title={`See All ${filtered.length} Leads`}
                >
                  See All ({filtered.length})
                </button>
              </div>
            )}

            <div className="flex items-center bg-surface border border-theme-subtle p-0.5 rounded-none">
              <button 
                onClick={() => setView('kanban')} 
                className={`p-1.5 rounded-none transition-colors cursor-pointer ${
                  view === 'kanban' ? 'bg-surface2 text-primary font-bold' : 'text-muted hover:text-primary'
                }`}
                title="Kanban Board View"
              >
                <LayoutGrid size={13} />
              </button>
              <button 
                onClick={() => setView('list')}   
                className={`p-1.5 rounded-none transition-colors cursor-pointer ${
                  view === 'list' ? 'bg-surface2 text-primary font-bold' : 'text-muted hover:text-primary'
                }`}
                title="Data Table View"
              >
                <List size={13} />
              </button>
              <button 
                onClick={() => setView('reporting')}   
                className="px-2 py-1.5 rounded-none transition-colors cursor-pointer flex items-center gap-1 text-xs text-muted hover:text-primary"
                title="Leads Reporting"
              >
                <BarChart3 size={13} />
                <span className="hidden sm:inline">Leads Reporting</span>
              </button>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* ── PROPOSAL QUOTATION AGING (3 BUCKETS) ── */}
      {selectedStage === 'proposal' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { id: 'all', label: 'All Proposals', color: 'border-theme-subtle text-primary' },
            { id: '0-7', label: '0–7 Days (Fresh)', color: 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400' },
            { id: '8-14', label: '8–14 Days (Follow-up)', color: 'border-amber-500/40 text-amber-600 dark:text-amber-400' },
            { id: '15+', label: '15+ Days (Critical)', color: 'border-rose-500/40 text-rose-600 dark:text-rose-400' }
          ].map(b => (
            <button
              key={b.id}
              type="button"
              onClick={() => setProposalAgingFilter(b.id as any)}
              className={`px-3 py-2 text-xs font-bold border transition-all text-left ${b.color} ${
                proposalAgingFilter === b.id ? 'bg-surface2 ring-1 ring-amber-500/50 shadow-sm' : 'bg-surface/60 hover:bg-surface2/50'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}

        </>
      )}

      {/* ── MAIN CONTENT (KANBAN OR TABLE) ─────────────────────────────────── */}
      {view === 'reporting' ? (
        <LeadsReportingView
          leads={leads || []}
          currency={settings?.currency || 'LKR'}
          onOpenLead={(lead) => {
            setSelectedLeadId(lead.id)
          }}
        />
      ) : view === 'kanban' ? (
        <div className="flex gap-3 overflow-x-auto pb-4 h-[calc(100vh-270px)] min-h-[450px]">
          {displayedStages.map(stage => {
            const stageLeads = filtered.filter((l: any) => l.stage === stage)
            const stageValue = stageLeads.reduce((s: number, l: any) => s + getLeadValueLkr(l), 0)
            const visibleStageLeads = showAllLeads ? stageLeads : stageLeads.slice(0, displayLimit)
            const hasMoreInStage = !showAllLeads && stageLeads.length > displayLimit
            const isCollapsed = Boolean(collapsedStages[stage])

            if (isCollapsed) {
              return (
                <div
                  key={stage}
                  onClick={() => toggleStageCollapse(stage)}
                  onDragOver={handleDragOver}
                  onDrop={(e) => handleDrop(e, stage)}
                  title={`Expand ${STAGE_LABELS[stage] || stage} (${stageLeads.length})`}
                  className={`flex-shrink-0 w-11 flex flex-col items-center py-2.5 px-1 h-full bg-surface/60 hover:bg-surface2/80 border border-theme-subtle border-t-2 cursor-pointer transition-all select-none ${stageColorBorder[stage] || ''}`}
                >
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); toggleStageCollapse(stage); }}
                    className="p-1 text-muted hover:text-primary mb-2"
                    title={`Expand ${STAGE_LABELS[stage] || stage}`}
                  >
                    <ArrowRight size={13} />
                  </button>
                  <span className="text-[10px] bg-surface text-primary px-1.5 py-0.5 font-mono font-bold border border-theme-subtle mb-3">
                    {stageLeads.length}
                  </span>
                  <span
                    className="text-[11px] font-bold uppercase tracking-widest text-primary whitespace-nowrap"
                    style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                  >
                    {STAGE_LABELS[stage] || stage}
                  </span>
                </div>
              )
            }

            return (
              <div 
                key={stage} 
                className={`flex-shrink-0 ${stage === 'proposal' ? 'w-[780px]' : 'w-64'} flex flex-col h-full bg-surface/50 border border-theme-subtle rounded-none transition-all`}
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, stage)}
              >
                {/* Column header */}
                <div className={`p-2.5 shrink-0 bg-surface2/60 border-b ${stageColorBorder[stage] || 'border-b-theme'}`}>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-primary truncate">
                      {STAGE_LABELS[stage] || stage}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[10px] bg-surface text-primary px-1.5 py-0.5 font-mono font-bold border border-theme-subtle">
                        {stageLeads.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleStageCollapse(stage)}
                        className="p-0.5 text-muted hover:text-primary hover:bg-surface rounded transition-colors cursor-pointer"
                        title={`Collapse ${STAGE_LABELS[stage] || stage} column`}
                      >
                        <ChevronDown size={13} className="rotate-90" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[10px] font-mono font-semibold text-muted mt-1">
                    {formatCurrency(stageValue)}
                  </p>
                </div>

                {/* Cards Container */}
                {(() => {
                  const renderLeadCard = (lead: any) => {
                    const days = getDaysSinceActivity(lead.lastActivity)
                    const isStale = days >= 7 && !['won', 'lost'].includes(lead.stage)
                    const quotes = getLeadQuotes(lead)
                    const isSelected = selectedLeadId === lead.id
                    const aiProfile = aiProfilesMap[String(lead.id)]
                    const isProd = isProductLead(lead)
                    const bucketBadge = null;

                    if (cardDensity === 'compact') {
                      return (
                        <React.Fragment key={lead.id}>
                          {bucketBadge}
                        <div 
                          className={`p-2 bg-surface border transition-all cursor-pointer rounded-none group hover:shadow-xs ${
                            isProd ? 'border-l-4 border-l-emerald-500 ' : ''
                          }${
                            isSelected 
                              ? 'border-rex-500 ring-2 ring-rex-500/80 bg-rex-500/5 shadow-sm' 
                              : 'border-theme-subtle hover:border-rex-500/50'
                          }`}
                          onClick={() => setSelectedLeadId(lead.id)}
                          draggable
                          onDragStart={(e) => handleDragStart(e, lead.id)}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <div className="flex items-center gap-1 min-w-0 flex-1">
                              {aiProfile && (
                                <AICustomerBadge
                                  profile={aiProfile}
                                  variant="icon"
                                  onQuickFollowup={() => openAIFollowupModal(lead, aiProfile)}
                                />
                              )}
                              <p className="text-xs font-bold text-primary truncate flex-1 group-hover:text-rex-600 transition-colors" title={lead.company}>
                                {lead.company}
                              </p>
                              {isProd && (
                                <span className="text-[8.5px] font-bold uppercase px-1 py-0.2 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 shrink-0">
                                  Prod
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); openAIFollowupModal(lead, aiProfile); }}
                                className="opacity-0 group-hover:opacity-100 p-0.5 text-amber-500 hover:text-amber-600 transition-opacity"
                                title="AI Follow-up / Reminder"
                              >
                                <Bell size={10} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); openEditModal(lead); }}
                                className="opacity-0 group-hover:opacity-100 p-0.5 text-muted hover:text-rex-600 transition-opacity"
                                title="Edit Lead Form"
                              >
                                <Edit3 size={10} />
                              </button>
                              <span className={`w-2 h-2 rounded-full shrink-0 ${
                                lead.priority === 'urgent' ? 'bg-rose-500' :
                                lead.priority === 'high' ? 'bg-amber-500' :
                                lead.priority === 'medium' ? 'bg-blue-400' : 'bg-slate-300'
                              }`} title={`Priority: ${lead.priority}`} />
                            </div>
                          </div>
                          
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-muted truncate max-w-[110px]">{lead.name}</span>
                            <span className="font-mono font-bold text-rex-600 dark:text-rex-300">
                              {formatCurrency(lead.value, false, resolveDocCurrencyAndRate(lead).currency)}
                            </span>
                          </div>

                          {/* Quotation number tags before click */}
                          {quotes.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 mt-1 pt-1 border-t border-theme-subtle/50">
                              {quotes.slice(0, 2).map((q: any) => (
                                <span
                                  key={q.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const url = q.isProduct
                                      ? `/crm/product-quotations/new/${lead.id}?quoteId=${q.id}`
                                      : `/crm/quotations/new/${lead.id}?quoteId=${q.id}`;
                                    navigate(url);
                                  }}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9.5px] font-mono font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 rounded-none transition-colors"
                                  title={`Quotation ${q.quotationNo} (${q.status}) • Click to open`}
                                >
                                  <FileText size={9} className="text-amber-500 shrink-0" />
                                  <span className="truncate max-w-[90px]">{q.quotationNo}</span>
                                </span>
                              ))}
                              {quotes.length > 2 && (
                                <span className="text-[9px] font-mono text-muted font-bold">+{quotes.length - 2}</span>
                              )}
                            </div>
                          )}

                          {(isStale || aiProfile?.nextFollowup) && (
                            <div className="mt-1 pt-1 border-t border-theme-subtle flex items-center justify-between text-[10px] font-semibold">
                              {isStale ? (
                                <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                                  <Clock size={10} /> {days}d idle
                                </span>
                              ) : (
                                <span className="text-muted font-mono">{aiProfile?.ordersCount ? `${aiProfile.ordersCount} ord` : ''}</span>
                              )}
                              {aiProfile?.nextFollowup ? (
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); openAIFollowupModal(lead, aiProfile); }}
                                  className={`flex items-center gap-0.5 font-mono text-[9.5px] ${
                                    aiProfile.overdueFollowupsCount > 0 ? 'text-rose-500 font-bold' : 'text-blue-600 dark:text-blue-400'
                                  }`}
                                  title={`Next follow-up: ${aiProfile.nextFollowup.subject}`}
                                >
                                  <Calendar size={9} /> {String(aiProfile.nextFollowup.dueDate || '').slice(5, 10)}
                                </button>
                              ) : (
                                <span className="text-muted font-mono">{lead.probability}%</span>
                              )}
                            </div>
                          )}
                        </div>
                        </React.Fragment>
                      )
                    }

                    // Detailed Card View
                    return (
                      <React.Fragment key={lead.id}>
                        {bucketBadge}
                      <div 
                        className={`p-3 bg-surface border transition-all cursor-pointer rounded-none group ${
                          isProd ? 'border-l-4 border-l-emerald-500 ' : ''
                        }${
                          isSelected 
                            ? 'border-rex-500 ring-2 ring-rex-500/80 bg-rex-500/5 shadow-md' 
                            : 'border-theme-subtle hover:border-rex-500/50'
                        }`}
                        onClick={() => setSelectedLeadId(lead.id)}
                        draggable
                        onDragStart={(e) => handleDragStart(e, lead.id)}
                      >
                        <div className="flex items-start justify-between mb-1 gap-1.5">
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-xs font-bold text-primary leading-snug group-hover:text-rex-600 transition-colors">{lead.company}</p>
                            {aiProfile && (
                              <AICustomerBadge
                                profile={aiProfile}
                                variant="pill"
                                onQuickFollowup={() => openAIFollowupModal(lead, aiProfile)}
                              />
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); openEditModal(lead); }}
                              className="opacity-0 group-hover:opacity-100 p-0.5 text-muted hover:text-rex-600 transition-opacity"
                              title="Edit Lead Form"
                            >
                              <Edit3 size={11} />
                            </button>
                            <Badge value={lead.priority} size="sm" />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-1 mb-1.5">
                          <p className="text-[11px] text-muted truncate flex items-center gap-1">
                            <User size={10} className="text-muted shrink-0" /> {lead.name}
                          </p>
                          {lead.customerId ? (
                            <span className="text-[9px] px-1.5 py-0.5 rounded font-mono font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 shrink-0" title={`Linked Customer ID: ${lead.customerId}`}>
                              {lead.customerId}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); handleQuickConvertToCustomer(lead.id); }}
                              className="text-[9px] px-1.5 py-0.5 rounded font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 border border-emerald-500/30 shrink-0 transition-colors flex items-center gap-0.5 cursor-pointer"
                              title="Convert & Save to Customer Database"
                            >
                              <UserPlus size={9} />
                              <span>+ Customer</span>
                            </button>
                          )}
                        </div>

                        {lead.description && (
                          <p className="text-[10px] text-secondary mb-2 line-clamp-2 italic border-l-2 border-theme-subtle pl-1.5">
                            {lead.description}
                          </p>
                        )}

                        <div className="flex items-center justify-between">
                          <span className="text-xs text-rex-600 dark:text-rex-300 font-bold font-mono">
                            {formatCurrency(lead.value, false, resolveDocCurrencyAndRate(lead).currency)}
                          </span>
                          <span className="text-[10px] text-muted font-mono">{lead.probability}%</span>
                        </div>

                        <div className="mt-1.5 h-1 bg-surface2 rounded-none overflow-hidden">
                          <div className="h-full bg-rex-500 rounded-none" style={{ width: `${lead.probability}%` }} />
                        </div>

                        {/* Quotations Ribbon */}
                        {quotes.length > 0 && (
                          <div className="mt-2 pt-1.5 border-t border-theme-subtle">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[9.5px] font-bold text-muted uppercase tracking-wider flex items-center gap-1">
                                <FileText size={10} className="text-amber-500" /> Quotation{quotes.length > 1 ? 's' : ''} ({quotes.length})
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {quotes.map((q: any) => {
                                const statusColor = 
                                  q.status === 'Approved' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/20' :
                                  q.status === 'Sent' ? 'bg-blue-500/10 text-blue-600 border-blue-500/30 hover:bg-blue-500/20' :
                                  q.status === 'Rejected' ? 'bg-red-500/10 text-red-600 border-red-500/30 hover:bg-red-500/20' :
                                  'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20';

                                return (
                                  <button
                                    key={q.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const url = q.isProduct
                                        ? `/crm/product-quotations/new/${lead.id}?quoteId=${q.id}`
                                        : `/crm/quotations/new/${lead.id}?quoteId=${q.id}`;
                                      navigate(url);
                                    }}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono font-bold border rounded-none transition-all cursor-pointer ${statusColor}`}
                                    title={`Click to open ${q.quotationNo} • Status: ${q.status} • Total: ${formatCurrency(q.total, false, q.currency || 'LKR')}`}
                                  >
                                    <span>{q.quotationNo}</span>
                                    <span className="text-[8.5px] opacity-75 uppercase font-sans font-normal">({q.status})</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {aiProfile && (
                          <div className="mt-2 flex items-center justify-between gap-1 text-[9.5px] font-mono">
                            <span className="px-1.5 py-0.5 rounded bg-surface2 border border-theme-subtle text-primary font-bold truncate">
                              {aiProfile.ordersCount} Ord • {formatCurrency(aiProfile.totalSalesRevenue)}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-rex-500/10 border border-rex-500/25 text-rex-600 dark:text-rex-400 font-bold uppercase shrink-0 flex items-center gap-0.5">
                              <Zap size={9} /> {aiProfile.recommendedFollowup.type}
                            </span>
                          </div>
                        )}

                        <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-theme-subtle">
                          <span className="text-[10px] text-faint truncate max-w-[90px]">{lead.assignedTo?.split(' ')[0] || 'Unassigned'}</span>
                          <div className="flex items-center gap-1.5">
                            {isStale ? (
                              <span className="text-[10px] text-amber-600 font-bold flex items-center gap-0.5">
                                <Clock size={10} /> {days}d
                              </span>
                            ) : (
                              <span className="text-[10px] text-muted">{relativeTime(lead.lastActivity)}</span>
                            )}
                          </div>
                        </div>

                        {/* Action buttons on kanban card */}
                        <div className="mt-2 pt-1.5 border-t border-theme-subtle flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openAIFollowupModal(lead, aiProfile); }}
                            className={`text-[10px] font-semibold py-1 px-1.5 rounded-none border transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                              aiProfile?.nextFollowup
                                ? 'bg-blue-500/10 text-blue-600 border-blue-500/30 hover:bg-blue-500/20'
                                : 'bg-amber-500/10 text-amber-600 border-amber-500/30 hover:bg-amber-500/20'
                            }`}
                            title={aiProfile?.nextFollowup ? `Next: ${String(aiProfile.nextFollowup.dueDate || '').slice(0, 10)}` : 'Schedule AI Follow-up'}
                          >
                            <Bell size={11} />
                            {aiProfile?.nextFollowup ? String(aiProfile.nextFollowup.dueDate || '').slice(5, 10) : 'Follow-up'}
                          </button>
                          {(() => {
                            const { photos: sPhotos, grns: matchedGrns } = findMatchingSamplePhotos({ id: lead.id, leadId: lead.id }, leadGrns);
                            if (sPhotos.length === 0) return null;
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveViewingPhotos({
                                    photos: sPhotos,
                                    title: `Sample Photos - ${lead.company || lead.name} (${matchedGrns.map(g => g.id).join(', ')})`
                                  });
                                }}
                                className="text-[10px] font-semibold py-1 px-1.5 rounded-none bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                                title={`View ${sPhotos.length} Sample Photos`}
                              >
                                <Camera size={11} className="text-amber-500" /> Photos ({sPhotos.length})
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openCollectSampleModal(lead); }}
                            className="flex-1 text-[10px] font-semibold py-1 px-1.5 rounded-none bg-surface hover:bg-surface2 text-primary border border-theme-subtle hover:border-rex-500 hover:text-rex-600 transition-colors flex items-center justify-center gap-1"
                            title="Collect Customer Sample (GRN)"
                          >
                            <Package size={11} className="text-rex-600 dark:text-rex-400" /> Sample
                          </button>
                          {quotes.length > 0 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const primary = quotes[0];
                                const url = primary.isProduct
                                  ? `/crm/product-quotations/new/${lead.id}?quoteId=${primary.id}`
                                  : `/crm/quotations/new/${lead.id}?quoteId=${primary.id}`;
                                navigate(url);
                              }}
                              className="text-[10px] font-bold py-1 px-2 rounded-none bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 transition-colors flex items-center justify-center gap-1"
                              title={`Open Quotation ${quotes[0].quotationNo}`}
                            >
                              <FileText size={11} className="text-amber-500" /> {quotes[0].quotationNo}
                            </button>
                          ) : (
                            lead.stage === 'qualified' && (
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); handleNavigateToNewQuote(lead, getNewQuotePath(lead)); }}
                                className="text-[10px] font-bold py-1 px-2 rounded-none bg-rex-600 hover:bg-rex-700 text-white transition-colors flex items-center justify-center gap-1"
                                title="Create Quotation"
                              >
                                <FileText size={11} /> Quote
                              </button>
                            )
                          )}
                        </div>
                      </div>
                      </React.Fragment>
                    )
                  }

                  if (stage === 'proposal') {
                    const proposalBuckets = [
                      {
                        key: '0-7',
                        label: '0–7 Days (Fresh)',
                        headerCls: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400',
                        leads: visibleStageLeads.filter((l: any) => getDaysSinceActivity(l.lastActivity) <= 7),
                      },
                      {
                        key: '8-14',
                        label: '8–14 Days (Follow-up)',
                        headerCls: 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400',
                        leads: visibleStageLeads.filter((l: any) => {
                          const d = getDaysSinceActivity(l.lastActivity)
                          return d >= 8 && d <= 14
                        }),
                      },
                      {
                        key: '15+',
                        label: '15+ Days (Critical)',
                        headerCls: 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-400',
                        leads: visibleStageLeads.filter((l: any) => getDaysSinceActivity(l.lastActivity) >= 15),
                      },
                    ]

                    return (
                      <div className="grid grid-cols-3 gap-2 p-2 flex-1 overflow-hidden">
                        {proposalBuckets.map((b) => (
                          <div key={b.key} className="flex flex-col h-full bg-surface2/30 border border-theme-subtle overflow-hidden">
                            <div className={`px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider border-b flex items-center justify-between shrink-0 ${b.headerCls}`}>
                              <span className="truncate">{b.label}</span>
                              <span className="font-mono ml-1">{b.leads.length}</span>
                            </div>
                            <div className="p-1.5 space-y-2 flex-1 overflow-y-auto pb-6 custom-scrollbar">
                              {b.leads.length === 0 ? (
                                <p className="text-[10px] text-muted text-center py-6">No proposals</p>
                              ) : (
                                b.leads.map((lead: any) => renderLeadCard(lead))
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  }

                  return (
                    <div className="p-2 space-y-2 flex-1 overflow-y-auto pb-6 custom-scrollbar">
                      {visibleStageLeads.map((lead: any) => renderLeadCard(lead))}
                      {hasMoreInStage && (
                        <button
                          type="button"
                          onClick={() => setShowAllLeads(true)}
                          className="w-full py-2 px-2 text-[11px] font-bold text-rex-600 dark:text-rex-400 hover:text-white bg-rex-50 dark:bg-rex-950/40 hover:bg-rex-600 border border-dashed border-rex-300 dark:border-rex-700 rounded-none transition-all flex items-center justify-center gap-1.5 cursor-pointer mt-1"
                        >
                          <span>+{stageLeads.length - displayLimit} more in {STAGE_LABELS[stage] || stage}</span>
                        </button>
                      )}
                      {stageLeads.length === 0 && (
                        <div className="py-10 text-center border border-dashed border-theme-subtle m-1">
                          <p className="text-[11px] text-muted italic">No leads in {STAGE_LABELS[stage] || stage}</p>
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>
            )
          })}
        </div>
      ) : (
        <GlassCard className="p-0 border-theme-subtle overflow-hidden rounded-none">
          <div className="px-4 py-2.5 border-b border-theme-subtle flex items-center justify-between bg-surface2/40">
            <span className="text-xs text-muted">
              Showing <span className="text-primary font-bold font-mono">{visibleLeads.length}</span> of <span className="font-mono">{filtered.length}</span> leads
              {!showAllLeads && filtered.length > displayLimit && (
                <span className="ml-1.5 text-[11px] text-rex-600 dark:text-rex-400 font-semibold">
                  (Latest {visibleLeads.length})
                </span>
              )}
            </span>
            {hasActiveFilters && (
              <span className="text-xs text-rex-600 dark:text-rex-400 font-semibold">
                Filters Active
              </span>
            )}
          </div>
          <DataTable 
            columns={columns} 
            data={visibleLeads} 
            keyExtractor={(r: any) => r.id} 
            onRowClick={(r: any) => setSelectedLeadId(r.id)} 
            emptyMessage="No leads found matching your criteria. Try adjusting your filters or search." 
          />
          {!showAllLeads && filtered.length > displayLimit && (
            <div className="p-3 border-t border-theme-subtle bg-surface2/30 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted">
                Showing latest <span className="font-bold text-primary">{visibleLeads.length}</span> of <span className="font-bold text-primary">{filtered.length}</span> leads.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDisplayLimit(prev => prev + 20)}
                  className="px-3 py-1.5 text-xs font-semibold bg-surface border border-theme-subtle hover:border-rex-500 hover:text-rex-600 text-primary transition-all cursor-pointer rounded-none"
                >
                  Load Next +20 Leads
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllLeads(true)}
                  className="px-3.5 py-1.5 text-xs font-bold bg-rex-600 hover:bg-rex-700 text-white transition-all cursor-pointer rounded-none"
                >
                  See All ({filtered.length})
                </button>
              </div>
            </div>
          )}
        </GlassCard>
      )}

      {isModalOpen && (
      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editId ? "Edit Lead" : "Create New Lead"} size="lg">
        <IsolatedLeadFormModal
          initialData={formData}
          renderForm={(formData, setFormData, showCustomerSearch, setShowCustomerSearch) => (
        <form onSubmit={(e) => handleSaveLead(e, formData)} className="space-y-6">
          
          {/* Section: Basic Info */}
          <div>
            <h3 className="text-xs font-bold text-primary uppercase tracking-widest mb-3 pb-2 border-b border-theme-subtle flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Building2 size={14} className="text-rex-500" />
                Customer & Lead Information
              </span>
              {formData.customerId ? (
                <span className="text-[10px] font-mono font-bold text-emerald-600 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded">
                  Linked Customer: {formData.customerId}
                </span>
              ) : (
                <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded">
                  Lead Only (Not in Customer DB)
                </span>
              )}
            </h3>

            {/* Customer Status & Linking Bar */}
            <div className="mb-4">
              {formData.customerId ? (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-primary">
                        Linked to Customer Master: <span className="text-emerald-600 dark:text-emerald-400 font-bold">{customers?.find((c: any) => c.id === formData.customerId)?.company || formData.company || formData.customerId}</span>
                      </p>
                      <p className="text-[10px] text-muted font-mono">Customer ID: {formData.customerId}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCustomerSearch(!showCustomerSearch)}
                      className="text-xs text-secondary hover:text-primary font-semibold underline px-2 py-1"
                    >
                      {showCustomerSearch ? 'Close Search' : 'Switch Customer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData((prev: any) => ({ ...prev, customerId: '', saveToCustomerDatabase: true }))}
                      className="text-xs text-rose-500 hover:text-rose-600 font-semibold underline px-2 py-1"
                    >
                      Unlink Customer
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle size={16} className="text-amber-500 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-amber-600 dark:text-amber-400">
                        Lead Only (Not yet registered in Customer Database)
                      </p>
                      <p className="text-[10px] text-muted">
                        This lead is only in the leads table. You can link to an existing customer or save it to Customer Master.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCustomerSearch(!showCustomerSearch)}
                      className="text-xs px-2.5 py-1 bg-surface border border-theme-subtle hover:border-rex-500 rounded font-semibold text-secondary hover:text-primary transition-colors flex items-center gap-1"
                    >
                      <Search size={12} />
                      <span>{showCustomerSearch ? 'Close Search' : 'Link Existing Customer'}</span>
                    </button>
                    {editId && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleConvertToCustomer()}
                        className="text-xs px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold transition-colors flex items-center gap-1 shadow-xs"
                      >
                        <UserPlus size={12} />
                        <span>Save as Customer Now</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Customer Autocomplete Dropdown when searching */}
              {showCustomerSearch && (
                <div className="mt-2 p-3 bg-surface border border-rex-500/40 rounded-lg space-y-1.5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                      Select Customer from Database
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowCustomerSearch(false)}
                      className="text-[10px] text-muted hover:text-primary"
                    >
                      Cancel
                    </button>
                  </div>
                  <CustomerAutocomplete
                    value={formData.customerId}
                    customers={customers}
                    onChange={(val, c) => {
                      if (c) {
                        setFormData((prev: any) => ({
                          ...prev,
                          customerId: val,
                          company: c.company || prev.company || '',
                          name: c.name || prev.name || '',
                          email: c.email || prev.email || '',
                          phone: c.phone || prev.phone || '',
                          vat: c.vat || prev.vat || '',
                          svat: c.svat || prev.svat || '',
                          address: c.address || prev.address || '',
                          brNumber: c.brNumber || prev.brNumber || '',
                          industry: c.industry || prev.industry || '',
                          financeContactName: c.financeContactName || prev.financeContactName || '',
                          financeContactPhone: c.financeContactPhone || prev.financeContactPhone || '',
                          currency: c.currency || (c.isForeign ? 'USD' : 'LKR'),
                          isForeign: Boolean(c.isForeign || String(c.currency || '').toUpperCase() === 'USD'),
                          saveToCustomerDatabase: false
                        }));
                        setShowCustomerSearch(false);
                      }
                    }}
                    placeholder="Search existing customer by company, name, or phone..."
                    className="text-xs"
                  />
                </div>
              )}
            </div>

            {/* Customer Details Form Grid - ALWAYS VISIBLE & EDITABLE */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                  Company / Business Name <span className="text-rex-500">*</span> (BLOCK CAPITALS)
                </label>
                <CompanyAutocompleteInput
                  value={formData.company}
                  customers={customers || []}
                  onChange={val => setFormData((prev: any) => ({ ...prev, company: val }))}
                  onSelectCustomer={c => {
                    setFormData((prev: any) => ({
                      ...prev,
                      customerId: c.id,
                      company: (c.company || c.name || prev.company || '').toUpperCase(),
                      name: c.name || prev.name || '',
                      email: c.email || prev.email || '',
                      phone: c.phone || prev.phone || '',
                      vat: c.vat || prev.vat || '',
                      svat: c.svat || prev.svat || '',
                      address: c.address || prev.address || '',
                      brNumber: c.brNumber || prev.brNumber || '',
                      industry: c.industry || prev.industry || '',
                      financeContactName: c.financeContactName || prev.financeContactName || '',
                      financeContactPhone: c.financeContactPhone || prev.financeContactPhone || '',
                      currency: c.currency || (c.isForeign ? 'USD' : 'LKR'),
                      isForeign: Boolean(c.isForeign || String(c.currency || '').toUpperCase() === 'USD'),
                      saveToCustomerDatabase: false
                    }));
                  }}
                />
              </div>

              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                  Contact Person Name <span className="text-rex-500">*</span>
                </label>
                <input
                  required
                  value={formData.name}
                  onChange={e => setFormData((prev: any) => ({ ...prev, name: e.target.value }))}
                  className="w-full input-base"
                  placeholder="e.g. Kasun Herath"
                />
              </div>

              {/* Contact Person selector chips if linked customer has multiple contacts */}
              {formData.customerId && (() => {
                const sc = customers?.find((x: any) => x.id === formData.customerId);
                if (!sc) return null;

                let rawContacts: any[] = [];
                if (Array.isArray(sc.contacts)) {
                  rawContacts = sc.contacts;
                } else if (typeof sc.contacts === 'string' && sc.contacts.trim()) {
                  try {
                    const parsed = JSON.parse(sc.contacts);
                    rawContacts = Array.isArray(parsed) ? parsed : [];
                  } catch (e) {
                    rawContacts = [];
                  }
                }

                const contactOptions: Array<{
                  id: string;
                  name: string;
                  designation?: string;
                  phone?: string;
                  email?: string;
                  roleTag: string;
                }> = [];

                if (sc.name) {
                  contactOptions.push({
                    id: '__primary__',
                    name: sc.name,
                    designation: 'Primary Contact',
                    phone: sc.phone || sc.phone2 || '',
                    email: sc.email || '',
                    roleTag: 'Primary'
                  });
                }

                if (sc.financeContactName) {
                  contactOptions.push({
                    id: '__finance__',
                    name: sc.financeContactName,
                    designation: 'Finance',
                    phone: sc.financeContactPhone || '',
                    email: sc.financeContactEmail || '',
                    roleTag: 'Finance'
                  });
                }

                rawContacts.forEach((c: any, idx: number) => {
                  if (c && typeof c === 'object' && (c.name || c.phone || c.email)) {
                    const contactPhone = c.phone || c.mobile || c.tel || c.contactPhone || c.phone1 || '';
                    contactOptions.push({
                      id: String(c.id || `contact-${idx}`),
                      name: c.name || `Contact ${idx + 1}`,
                      designation: c.designation || '',
                      phone: contactPhone,
                      email: c.email || '',
                      roleTag: c.designation || 'Additional'
                    });
                  }
                });

                if (contactOptions.length <= 1) return null;

                const currentSelectedId = contactOptions.find(c => 
                  c.name.trim().toLowerCase() === (formData.name || '').trim().toLowerCase()
                )?.id || '__primary__';

                const handleSelectContact = (targetId: string) => {
                  const chosen = contactOptions.find(c => c.id === targetId);
                  if (!chosen) return;
                  setFormData((f: any) => ({
                    ...f,
                    name: chosen.name,
                    phone: chosen.phone ? chosen.phone : (sc.phone || f.phone || ''),
                    email: chosen.email ? chosen.email : (sc.email || f.email || '')
                  }));
                };

                return (
                  <div className="col-span-2 bg-surface p-2.5 rounded-lg border border-theme-subtle">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider flex items-center gap-1.5">
                        <User size={12} className="text-rex-500" />
                        Available Customer Contacts ({contactOptions.length})
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {contactOptions.map(c => {
                        const isSelected = currentSelectedId === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleSelectContact(c.id)}
                            className={`text-[10px] px-2.5 py-1 rounded-full border transition-all flex items-center gap-1.5 ${
                              isSelected 
                                ? 'bg-rex-500/15 border-rex-500 text-rex-600 font-bold shadow-sm' 
                                : 'bg-surface2/60 border-theme-subtle/80 text-secondary hover:border-rex-500/50 hover:text-primary'
                            }`}
                          >
                            <span>{c.name}</span>
                            {c.designation && <span className="opacity-70 text-[9px]">({c.designation})</span>}
                            {c.phone && <span className="opacity-80 font-mono text-[9px] text-rex-600 font-semibold">• {c.phone}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-1.5 col-span-2">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                  Full Address
                </label>
                <input
                  value={formData.address}
                  onChange={e => setFormData({ ...formData, address: e.target.value })}
                  className="w-full input-base"
                  placeholder="e.g. 123 Main Street, Colombo 03"
                />
              </div>

              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                  Business Registration (BR) No.
                </label>
                <input
                  value={formData.brNumber}
                  onChange={e => setFormData({ ...formData, brNumber: e.target.value })}
                  className="w-full input-base"
                  placeholder="e.g. PV00123"
                />
              </div>

              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                  Industry
                </label>
                <input
                  value={formData.industry}
                  onChange={e => setFormData({ ...formData, industry: e.target.value })}
                  className="w-full input-base"
                  placeholder="e.g. Manufacturing, Construction"
                />
              </div>

              <div className="space-y-1.5 col-span-2">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                  Quotation Type (Lead Classification)
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, leadType: 'custom' })}
                    className={`p-2.5 border text-left transition-all cursor-pointer rounded-none ${
                      (formData.leadType || 'custom') === 'custom'
                        ? 'border-rex-500 bg-rex-500/10 text-primary'
                        : 'border-theme-subtle bg-surface text-muted hover:text-primary'
                    }`}
                  >
                    <div className="text-xs font-bold">Custom / Engineering Quotation</div>
                    <div className="text-[10px] opacity-80">Standard manufacturing, fabrication &amp; custom jobs</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, leadType: 'product' })}
                    className={`p-2.5 border-2 text-left transition-all cursor-pointer rounded-none ${
                      formData.leadType === 'product'
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-theme-subtle bg-surface text-muted hover:border-emerald-500/40 hover:text-primary'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Product Quotation
                    </div>
                    <div className="text-[10px] opacity-80">Trading / catalog product items (Green Lead indicator)</div>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                  Currency &amp; Market
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={formData.currency || 'LKR'}
                    onChange={e => {
                      const nextCur = e.target.value;
                      setFormData({
                        ...formData,
                        currency: nextCur,
                        isForeign: nextCur === 'USD'
                      });
                    }}
                    className="w-full input-base font-mono font-bold"
                  >
                    <option value="LKR">LKR (Rs. - Local)</option>
                    <option value="USD">USD ($ - Export / Foreign)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                  Estimated Value ({formData.currency === 'USD' ? '$ USD' : 'Rs.'}) <span className="text-rex-500">*</span>
                </label>
                <input
                  type="number"
                  required
                  value={formData.value}
                  onChange={e => setFormData({ ...formData, value: e.target.value })}
                  className="w-full input-base font-mono"
                  placeholder={formData.currency === 'USD' ? '5000' : '100000'}
                />
                {formData.currency === 'USD' && Number(formData.value || 0) > 0 && (
                  <p className="text-[10px] font-mono text-blue-600 dark:text-blue-400 font-semibold">
                    ≈ {formatCurrency(Number(formData.value || 0) * getLiveExchangeRate('USD'))} (at live rate {getLiveExchangeRate('USD')})
                  </p>
                )}
              </div>

              <div className="col-span-2">
                <label
                  className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-all text-xs ${
                    formData.isForeign || formData.currency === 'USD'
                      ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'border-theme-subtle bg-surface/50 text-secondary hover:bg-surface'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(formData.isForeign || formData.currency === 'USD')}
                    onChange={e => {
                      const isFor = e.target.checked;
                      setFormData({
                        ...formData,
                        isForeign: isFor,
                        currency: isFor ? 'USD' : 'LKR'
                      });
                    }}
                    className="rounded border-blue-500 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <span className="font-bold block">Foreign / USD Export Lead ($)</span>
                    <span className="text-[10.5px] text-muted font-normal">
                      Enable for overseas clients — quotations &amp; customer master will default to USD ($).
                    </span>
                  </div>
                </label>
              </div>

              {/* Save / Sync Customer Master Database Option */}
              <div className="col-span-2">
                {!formData.customerId ? (
                  <label className="flex items-center gap-2 cursor-pointer p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.saveToCustomerDatabase)}
                      onChange={e => setFormData({ ...formData, saveToCustomerDatabase: e.target.checked })}
                      className="rounded border-emerald-500 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Automatically register as an official Customer in the Customer Database on save</span>
                  </label>
                ) : (
                  <label className="flex items-center gap-2 cursor-pointer p-2 rounded-lg bg-surface2 border border-theme-subtle text-xs text-secondary font-medium">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.saveToCustomerDatabase)}
                      onChange={e => setFormData({ ...formData, saveToCustomerDatabase: e.target.checked })}
                      className="rounded text-rex-600 focus:ring-rex-500"
                    />
                    <span>Sync and update Customer Master Database record ({formData.customerId})</span>
                  </label>
                )}

                <label className="mt-2 flex items-start gap-2.5 cursor-pointer p-2.5 rounded-lg bg-amber-500/5 border border-amber-500/20 text-xs">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.requiresAdvance)}
                    onChange={e => setFormData({ ...formData, requiresAdvance: e.target.checked })}
                    className="mt-0.5 rounded border-amber-500 text-amber-600 focus:ring-amber-500"
                  />
                  <div>
                    <span className="font-semibold text-primary block">Requires Advance Payment</span>
                    <span className="text-[11px] text-muted">
                      If unchecked (Advance Not Required), the customer/lead must be saved and approved by Finance first before creating a quotation.
                    </span>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {/* Section: Contact & Priority */}
          <div>
            <h3 className="text-xs font-bold text-primary uppercase tracking-widest mb-3 pb-2 border-b border-theme-subtle flex items-center gap-2">
              <Phone size={14} className="text-rex-500" />
              Contact Details & Status
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Email Address</label>
                <input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} className="w-full input-base" placeholder="jane@example.com" />
              </div>
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Phone Number <span className="text-rex-500">*</span></label>
                <input type="tel" required value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="w-full input-base" placeholder="+94 7X XXX XXXX" />
              </div>
              
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">VAT Number</label>
                <input value={formData.vat} onChange={e => setFormData({...formData, vat: e.target.value})} className="w-full input-base" placeholder="VAT Number" />
              </div>
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">SVAT Number</label>
                <input value={formData.svat} onChange={e => setFormData({...formData, svat: e.target.value})} className="w-full input-base" placeholder="SVAT Number" />
              </div>
              <div className="space-y-1.5 col-span-2">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Description / Notes</label>
                <textarea rows={3} value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} className="w-full input-base resize-none" placeholder="Requirements, context, etc..." />
              </div>

              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Priority</label>
                <select value={formData.priority} onChange={e => setFormData({...formData, priority: e.target.value})} className="w-full input-base">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Stage</label>
                <select value={formData.stage} onChange={e => setFormData({...formData, stage: e.target.value})} className="w-full input-base">
                  {STAGES.map(s => (
                    <option key={s} value={s}>{STAGE_LABELS[s]}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          
            {/* Section: Customer Samples */}
            <div>
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-theme-subtle">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                    <Package size={14} className="text-rex-500" /> Customer Samples (GRN)
                  </h3>
                  {formData.grnList && formData.grnList.length > 0 && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-rex-100 dark:bg-rex-900/50 text-rex-700 dark:text-rex-300 border border-rex-200 dark:border-rex-800">
                      {formData.grnList.length}
                    </span>
                  )}
                </div>
                <Button 
                  type="button" 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => {
                    const nextId = getNextSampleGrnId(leadGrns, formData.grnList);
                    setFormData({
                      ...formData, 
                      grnList: [
                        ...(formData.grnList || []), 
                        { 
                          id: nextId, 
                          isExisting: false, 
                          items: [{ description: '', qty: 1, unit: 'Nos' }], 
                          receivedAt: new Date().toISOString().slice(0, 10),
                          receivedBy: user?.name || 'System Admin', 
                          notes: '',
                          photos: []
                        }
                      ]
                    });
                  }} 
                  className="h-6 text-[10px] flex items-center gap-1 font-semibold text-rex-600 hover:text-rex-500 hover:bg-rex-50 dark:hover:bg-rex-950/30"
                >
                  <Plus size={12}/> Add Sample
                </Button>
              </div>
              
              <div className="space-y-4">
                {formData.grnList?.map((g: any, i: number) => {
                  const grnNumber = g.id || getNextSampleGrnId(leadGrns, formData.grnList?.slice(0, i));
                  const sampleItems = Array.isArray(g.items) 
                    ? g.items 
                    : (typeof g.items === 'string' 
                        ? (() => { try { return JSON.parse(g.items) } catch(e) { return [{ description: g.items || '', qty: 1, unit: 'Nos' }] } })() 
                        : [{ description: '', qty: 1, unit: 'Nos' }]);

                  return (
                    <div key={g.id || i} className="p-3.5 bg-surface2/70 rounded-lg border border-theme-subtle space-y-3 relative group transition-all shadow-sm">
                      {/* Top Header of Sample Card: GRN Number and Actions */}
                      <div className="flex items-center justify-between pb-2 border-b border-theme-subtle">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded text-[11px] font-mono font-bold bg-rex-50 text-rex-600 dark:bg-rex-950/60 dark:text-rex-300 border border-rex-300 dark:border-rex-700 flex items-center gap-1.5 shadow-sm">
                            <Package size={12} className="text-rex-500" />
                            GRN #{grnNumber}
                          </span>
                          <span className="text-[10.5px] text-muted font-medium">Customer Sample Goods Receipt</span>
                          {g.isExisting && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold border border-emerald-500/20">
                              Saved in GRN
                            </span>
                          )}
                        </div>

                        <button 
                          type="button" 
                          onClick={() => {
                            if (g.isExisting && g.id) {
                              setDeletedGrnIds(prev => [...prev, g.id]);
                            }
                            const newList = [...formData.grnList];
                            newList.splice(i, 1);
                            setFormData({...formData, grnList: newList});
                          }} 
                          className="text-red-500 hover:text-red-600 p-1 hover:bg-red-500/10 rounded transition-colors"
                          title="Remove sample"
                        >
                          <Trash2 size={13}/>
                        </button>
                      </div>
                      
                      {/* Items table */}
                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center mb-1">
                          <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                            Sample Items <span className="text-rex-500">*</span>
                          </label>
                          <Button 
                            type="button" 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => {
                              const l = [...formData.grnList];
                              const curItems = Array.isArray(l[i].items) ? [...l[i].items] : [{ description: '', qty: 1, unit: 'Nos' }];
                              curItems.push({ description: '', qty: 1, unit: 'Nos' });
                              l[i].items = curItems;
                              setFormData({ ...formData, grnList: l });
                            }} 
                            className="h-5 text-[9px] py-0 px-1.5"
                          >
                            <Plus size={10} className="mr-1"/> Add Item
                          </Button>
                        </div>
                        <div className="space-y-1.5">
                          {sampleItems.map((item: any, idx: number) => (
                            <div key={idx} className="flex gap-2 items-center">
                              <input 
                                className="input-base text-xs flex-1 py-1 h-7" 
                                placeholder="Item description (e.g. Flange Part, Bracket Sample)" 
                                value={item.description} 
                                onChange={e => {
                                  const l = [...formData.grnList];
                                  const curItems = Array.isArray(l[i].items) ? [...l[i].items] : [...sampleItems];
                                  curItems[idx] = { ...curItems[idx], description: e.target.value };
                                  l[i].items = curItems;
                                  setFormData({ ...formData, grnList: l });
                                }} 
                              />
                              <input 
                                type="number" 
                                step="0.01" 
                                className="input-base text-xs w-16 py-1 h-7 text-center font-mono" 
                                placeholder="Qty" 
                                value={item.qty} 
                                onChange={e => {
                                  const l = [...formData.grnList];
                                  const curItems = Array.isArray(l[i].items) ? [...l[i].items] : [...sampleItems];
                                  curItems[idx] = { ...curItems[idx], qty: Number(e.target.value) };
                                  l[i].items = curItems;
                                  setFormData({ ...formData, grnList: l });
                                }} 
                              />
                              <input 
                                className="input-base text-xs w-16 py-1 h-7 text-center" 
                                placeholder="Unit" 
                                value={item.unit || 'Nos'} 
                                onChange={e => {
                                  const l = [...formData.grnList];
                                  const curItems = Array.isArray(l[i].items) ? [...l[i].items] : [...sampleItems];
                                  curItems[idx] = { ...curItems[idx], unit: e.target.value };
                                  l[i].items = curItems;
                                  setFormData({ ...formData, grnList: l });
                                }} 
                              />
                              {sampleItems.length > 1 && (
                                <button 
                                  type="button" 
                                  onClick={() => {
                                    const l = [...formData.grnList];
                                    const curItems = Array.isArray(l[i].items) ? [...l[i].items] : [...sampleItems];
                                    curItems.splice(idx, 1);
                                    l[i].items = curItems;
                                    setFormData({ ...formData, grnList: l });
                                  }} 
                                  className="text-red-400 hover:text-red-600 p-0.5"
                                >
                                  <X size={13} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Received Date, Received By, Notes */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                            Received Date <span className="text-rex-500">*</span>
                          </label>
                          <input 
                            type="date" 
                            value={g.receivedAt ? g.receivedAt.slice(0, 10) : new Date().toISOString().slice(0, 10)} 
                            onChange={e => {
                              const l = [...formData.grnList];
                              l[i].receivedAt = e.target.value;
                              setFormData({ ...formData, grnList: l });
                            }} 
                            className="w-full input-base text-xs py-1 h-8" 
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">
                            Received By <span className="text-rex-500">*</span>
                          </label>
                          <input 
                            type="text" 
                            required 
                            placeholder="Employee name" 
                            value={g.receivedBy || ''} 
                            onChange={e => {
                              const l = [...formData.grnList]; 
                              l[i].receivedBy = e.target.value; 
                              setFormData({...formData, grnList: l});
                            }} 
                            className="w-full input-base text-xs py-1 h-8" 
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold text-secondary uppercase tracking-wider">Notes</label>
                          <input 
                            type="text" 
                            placeholder="e.g. Dimensions verification" 
                            value={g.notes || ''} 
                            onChange={e => {
                              const l = [...formData.grnList]; 
                              l[i].notes = e.target.value; 
                              setFormData({...formData, grnList: l});
                            }} 
                            className="w-full input-base text-xs py-1 h-8" 
                          />
                        </div>
                      </div>

                      {/* Sample Photos Upload Section */}
                      <div className="pt-2 border-t border-theme-subtle">
                        <SamplePhotoUploadSection
                          photos={g.photos || []}
                          onChange={photos => {
                            const l = [...formData.grnList];
                            l[i].photos = photos;
                            setFormData({ ...formData, grnList: l });
                          }}
                          onPreview={(p) => setActiveViewingPhotos({ photos: g.photos || [], title: `Sample ${grnNumber} Photos` })}
                          maxPhotos={8}
                        />
                      </div>
                    </div>
                  );
                })}

                {(!formData.grnList || formData.grnList.length === 0) && (
                  <p className="text-xs text-muted text-center py-3 bg-surface rounded border border-dashed border-theme-subtle">
                    No physical samples added yet. Click &quot;+ Add Sample&quot; to inward customer samples with GRN and photos.
                  </p>
                )}
              </div>
            </div>

          {/* Section: Linked Follow-ups (Only visible in edit mode) */}
          {editId && (
            <div>
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-theme-subtle">
                <h3 className="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                  <Bell size={14} className="text-amber-500" />
                  Linked Activities
                </h3>
                <button
                  type="button"
                  onClick={() => navigate('/crm/followups')}
                  className="text-[10px] text-rex-500 hover:underline"
                >
                  Manage Activities
                </button>
              </div>
              <div className="space-y-2">
                {allFollowups.filter((f: any) => f.relatedType === 'lead' && f.relatedId === editId).length === 0 ? (
                  <p className="text-[10px] text-muted italic">No follow-ups linked to this lead.</p>
                ) : (
                  allFollowups.filter((f: any) => f.relatedType === 'lead' && f.relatedId === editId).slice(0, 3).map((f: any) => (
                    <div key={f.id} className="flex items-center justify-between p-2 bg-surface2 rounded border border-theme-subtle">
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-medium text-secondary truncate">{f.subject}</p>
                        <p className="text-[9px] text-muted">{f.status.toUpperCase()} · Due: {String(f.dueDate).slice(0, 10)} {f.dueTime}</p>
                      </div>
                      <Badge variant={f.status === 'done' ? 'success' : f.status === 'overdue' ? 'error' : 'info'} size="sm">
                        {f.status}
                      </Badge>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Section: Saved Quotations for this Lead */}
          {editId && (
            <div>
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-theme-subtle">
                <h3 className="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                  <FileText size={14} className="text-blue-500" />
                  Saved Quotations (This Lead)
                </h3>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate(`/crm/product-quotations/new/${editId}`)}
                    className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    + New Product Quotation
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/crm/quotations/new/${editId}`)}
                    className="text-[10px] font-bold text-rex-500 hover:underline cursor-pointer"
                  >
                    + New Custom Quotation
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {leadQuotations.length === 0 ? (
                  <p className="text-[10px] text-muted italic">No direct quotations saved for this lead.</p>
                ) : (
                  (() => {
                    const seenTypes = new Set<string>()
                    return leadQuotations.map((q: any) => {
                      const isLatest = !seenTypes.has(q.type)
                      if (isLatest) seenTypes.add(q.type)

                      return (
                        <div key={q.id} className={`flex items-center justify-between p-2.5 rounded border ${isLatest ? 'bg-rex-500/5 border-rex-500/20' : 'bg-surface2 border-theme-subtle'}`}>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 mb-0.5">
                              <p className={`text-[11px] font-bold ${isLatest ? 'text-primary' : 'text-secondary'}`}>
                                {q.id} · <span className="font-mono text-[10px] text-muted">v{q.version || '?'}</span>
                              </p>
                              <span className={`text-[9px] px-1.5 py-0.5 border rounded font-bold uppercase ${q.type === 'job' ? 'bg-amber-100 border-amber-200 text-amber-700' : q.type === 'customer' ? 'bg-blue-100 border-blue-200 text-blue-700' : 'bg-rex-500/10 border-rex-500/20 text-rex-600'}`}>
                                {q.type === 'job' ? 'Job Quote' : q.type === 'customer' ? 'Customer Quote' : 'Main Quote'}
                              </span>
                              {isLatest && (
                                <span className="text-[9px] px-1.5 py-0.5 bg-green-100 text-green-700 rounded font-bold uppercase animate-pulse">
                                  Latest
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[9px] text-muted mt-1">
                              <span>{new Date(q.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
                              <span>•</span>
                              <span>{relativeTime(q.date)}</span>
                              <span>•</span>
                              <span className="font-semibold">{formatCurrency(Number(q.totalAmount))}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            {q.type === 'customer' && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-[10px] h-6 py-0 px-2 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 border border-emerald-200"
                                onClick={async () => {
                                  try {
                                    const payload = {
                                      id: `INV-${Date.now().toString().slice(-6)}`,
                                      quotationId: q.id,
                                      leadId: editId,
                                      date: new Date().toISOString().slice(0, 19).replace('T', ' '),
                                      dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' '),
                                      items: '[]',
                                      subtotal: Number(q.totalAmount),
                                      tax: 0,
                                      total: Number(q.totalAmount),
                                      status: 'draft',
                                      notes: 'Generated from Quotation'
                                    }
                                    await createInvoice(payload);
                                    navigate('/finance/invoices');
                                  } catch (e) {
                                    console.error('Failed to create invoice', e);
                                  }
                                }}
                              >
                                Invoice
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-[10px] h-6 py-0 px-2"
                              onClick={() => navigate(`/crm/quotations/new/${editId}`)}
                            >
                              View
                            </Button>
                            {isAdmin && (
                              <button
                                type="button"
                                className="h-6 w-6 flex items-center justify-center text-muted hover:text-red-500 rounded-md transition-colors"
                                onClick={() => setDeleteTarget({ type: 'quotation', id: q.id })}
                                title="Delete Quotation"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })
                  })()
                )}
              </div>
            </div>
          )}

          <div className="pt-4 flex items-center justify-between border-t border-theme-subtle">
            {editId ? (
              <div className="flex items-center gap-2">
                <Button variant="ghost" type="button" onClick={handleDelete} className="text-rex-500 hover:bg-rex-500/10">Delete Lead</Button>
                {!formData.customerId && (
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => handleConvertToCustomer()}
                    disabled={submitting}
                    className="text-emerald-600 border-emerald-500/40 hover:bg-emerald-500/10 text-xs font-bold"
                  >
                    <UserPlus size={13} className="mr-1.5" />
                    Save to Customer Database
                  </Button>
                )}
              </div>
            ) : <div />}
            <div className="flex gap-3">
              <Button variant="ghost" type="button" onClick={() => setIsModalOpen(false)}>Cancel</Button>
              <Button variant="primary" type="submit" disabled={submitting}>
                {submitting ? 'Saving...' : (editId ? 'Save Changes' : 'Create Lead')}
              </Button>
            </div>
          </div>
        </form>
          )}
        />
      </Modal>
      )}

      {/* Confirmation Modal */}
      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Confirm Deletion">
        <div className="p-4">
          <p className="text-sm text-secondary mb-4">
            Are you sure you want to delete this {deleteTarget?.type}? This action cannot be undone.
          </p>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="primary" className="bg-red-500 hover:bg-red-600 border-red-500" onClick={confirmDelete} disabled={submitting}>
              {submitting ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Collect Customer Sample Modal */}
      <Modal 
        isOpen={!!sampleModalLead} 
        onClose={() => setSampleModalLead(null)} 
        title="Collect Customer Sample (GRN)"
        size="md"
        containerClassName="z-[160]"
      >
        {sampleModalLead && (
          <form onSubmit={handleSaveSampleFromLead} className="p-6 space-y-4">
            {/* Lead Summary Info */}
            <div className="bg-surface2/50 p-3 rounded-lg border border-theme-subtle flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-primary">{sampleModalLead.company}</p>
                <p className="text-[11px] text-muted">{sampleModalLead.name} · {sampleModalLead.id}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded bg-rex-50 text-rex-600 dark:bg-rex-950/60 dark:text-rex-300 border border-rex-300 dark:border-rex-700 flex items-center gap-1.5 shadow-sm">
                  <Package size={13} className="text-rex-500" />
                  GRN #{sampleModalData.id || getNextSampleGrnId(leadGrns)}
                </span>
                <Badge variant="warning" className="text-xs font-mono font-bold">
                  {sampleModalLead.stage.toUpperCase()}
                </Badge>
              </div>
            </div>

            {/* Quotation Link if exists */}
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">
                Link to Quotation (Optional)
              </label>
              <select
                className="w-full input-base text-xs"
                value={sampleModalData.quoteId}
                onChange={e => {
                  const qId = e.target.value;
                  const found = leadQuotesForSample.find(q => q.id === qId);
                  setSampleModalData({
                    ...sampleModalData,
                    quoteId: found ? found.id : '',
                    quoNo: found ? (found.docNo || found.id) : ''
                  });
                }}
              >
                <option value="">-- Direct Sample (No Quotation Yet) --</option>
                {leadQuotesForSample.map(q => (
                  <option key={q.id} value={q.id}>
                    {q.docNo || q.id} - Total: {formatCurrency(Number(q.totalAmount))} ({q.status || 'Draft'})
                  </option>
                ))}
              </select>
              {leadQuotesForSample.length === 0 && (
                <p className="text-[10px] text-muted mt-1 italic">
                  No quotations created for this lead yet. Sample will be registered directly under {sampleModalLead.company}.
                </p>
              )}
            </div>

            {/* Receipt Date & Received By */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">Received Date *</label>
                <input
                  required
                  type="date"
                  className="w-full input-base text-xs"
                  value={sampleModalData.receivedAt}
                  onChange={e => setSampleModalData({...sampleModalData, receivedAt: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">Received By *</label>
                <input
                  required
                  type="text"
                  className="w-full input-base text-xs"
                  value={sampleModalData.receivedBy}
                  onChange={e => setSampleModalData({...sampleModalData, receivedBy: e.target.value})}
                  placeholder="Employee name"
                />
              </div>
            </div>

            {/* Item Rows */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs font-bold text-secondary">Sample Items Received *</label>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={() => setSampleModalData({
                    ...sampleModalData,
                    items: [...sampleModalData.items, { description: '', qty: 1, unit: 'Nos' }]
                  })}
                  className="h-6 text-[10px]"
                >
                  <Plus size={12} className="mr-1" /> Add Item
                </Button>
              </div>
              <div className="space-y-2">
                {sampleModalData.items.map((it: any, idx: number) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <input
                      required
                      className="flex-1 input-base text-xs py-1.5"
                      placeholder="Item description (e.g. Flange Part, Bracket Sample)"
                      value={it.description}
                      onChange={e => {
                        const updated = [...sampleModalData.items];
                        updated[idx].description = e.target.value;
                        setSampleModalData({...sampleModalData, items: updated});
                      }}
                    />
                    <input
                      required
                      type="number"
                      step="0.01"
                      className="w-20 input-base text-xs py-1.5 font-mono text-center"
                      placeholder="Qty"
                      value={it.qty}
                      onChange={e => {
                        const updated = [...sampleModalData.items];
                        updated[idx].qty = Number(e.target.value);
                        setSampleModalData({...sampleModalData, items: updated});
                      }}
                    />
                    <input
                      className="w-20 input-base text-xs py-1.5 text-center"
                      placeholder="Unit"
                      value={it.unit}
                      onChange={e => {
                        const updated = [...sampleModalData.items];
                        updated[idx].unit = e.target.value;
                        setSampleModalData({...sampleModalData, items: updated});
                      }}
                    />
                    {sampleModalData.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const updated = [...sampleModalData.items];
                          updated.splice(idx, 1);
                          setSampleModalData({...sampleModalData, items: updated});
                        }}
                        className="text-red-400 hover:text-red-600 p-1"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-semibold text-secondary mb-1">Notes / Sample Condition</label>
              <input
                type="text"
                className="w-full input-base text-xs"
                value={sampleModalData.notes}
                onChange={e => setSampleModalData({...sampleModalData, notes: e.target.value})}
                placeholder="e.g. Received for dimension verification and quotation estimation"
              />
            </div>

            {/* Inspection Photos Upload (Single or Multiple) */}
            <div className="pt-2 border-t border-theme-subtle">
              <SamplePhotoUploadSection
                photos={sampleModalData.photos || []}
                onChange={photos => setSampleModalData({ ...sampleModalData, photos })}
                disabled={collectingSample}
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-theme-subtle">
              <Button variant="ghost" type="button" onClick={() => setSampleModalLead(null)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" disabled={collectingSample}>
                {collectingSample ? 'Saving GRN...' : 'Confirm & Collect Sample'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ── 360° COMMAND CENTER DRAWER (SPLIT-PANE DOSSIER) ────────────────────── */}
      {selectedLead && (() => {
        const leadQuotes = getLeadQuotes(selectedLead);
        const leadSamples = findMatchingSamplePhotos(
          {
            id: selectedLead.id,
            leadId: selectedLead.id,
            customerName: selectedLead.name,
            customerCompany: selectedLead.company,
            company: selectedLead.company
          },
          leadGrns
        ).grns;
        const selectedAiProfile = aiProfilesMap[String(selectedLead.id)] || analyzeCustomerIntelligence(selectedLead, aiContext);
        const leadFollowups = [...selectedAiProfile.pendingFollowups, ...selectedAiProfile.completedFollowups];
        const daysInStage = getDaysSinceActivity(selectedLead.lastActivity);
        const cleanPhone = (selectedLead.phone || '').replace(/[^0-9]/g, '');
        const waLink = cleanPhone ? `https://wa.me/${cleanPhone.startsWith('0') ? '94' + cleanPhone.slice(1) : cleanPhone}` : null;

        return createPortal(
          <>
            {/* Mobile backdrop */}
            {/* Centered Modal with Blurred Backdrop */}
            <div
              className="fixed inset-0 z-[120] flex items-center justify-center bg-white/60 dark:bg-white/15 backdrop-blur-md p-3 sm:p-6"
              onClick={() => setSelectedLeadId(null)}
            >
              <aside
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-2xl max-h-[90vh] bg-surface border border-theme-subtle rounded-xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
              >
              {/* Header */}
              <div className="p-4 border-b border-theme-subtle bg-surface2/70 shrink-0">
                <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] font-bold text-rex-600 dark:text-rex-400 bg-rex-500/10 px-2 py-0.5 border border-rex-500/30">
                      {selectedLead.id}
                    </span>
                    <Badge value={selectedLead.priority} size="sm" />
                    <AICustomerBadge
                      profile={selectedAiProfile}
                      variant="pill"
                      onQuickFollowup={() => openAIFollowupModal(selectedLead, selectedAiProfile, 'reminder')}
                    />
                    {selectedLead.customerId && (
                      <span className="text-[10px] font-mono text-muted bg-surface px-1.5 py-0.5 border border-theme-subtle">
                        Cust: {selectedLead.customerId}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => openAIFollowupModal(selectedLead, selectedAiProfile, 'reminder')}
                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/25 transition-colors cursor-pointer"
                    >
                      + Add Follow-up / Reminder
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedLead)}
                      className="p-1.5 text-muted hover:text-primary hover:bg-surface transition-colors border border-theme-subtle cursor-pointer"
                      title="Open Full Edit Modal"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedLeadId(null)}
                      className="p-1.5 text-muted hover:text-rose-600 hover:bg-rose-500/10 transition-colors border border-theme-subtle cursor-pointer"
                      title="Close Command Center"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>

                <h2 className="text-base font-bold text-primary leading-snug truncate" title={selectedLead.company}>
                  {selectedLead.company || selectedLead.name}
                </h2>
                <div className="flex items-center gap-2 text-xs text-muted mt-1">
                  <span className="flex items-center gap-1 font-medium text-secondary">
                    <User size={12} className="text-rex-500" /> {selectedLead.name}
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <Clock size={11} /> {relativeTime(selectedLead.lastActivity)}
                  </span>
                </div>

                {/* Industrial Interactive Stage Stepper */}
                <div className="mt-3 pt-3 border-t border-theme-subtle/80">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-muted mb-1.5">
                    <span>Pipeline Stage</span>
                    {updatingStage && <span className="text-rex-500 animate-pulse font-mono">Updating...</span>}
                  </div>
                  <div className="grid grid-cols-6 gap-1 bg-surface p-1 border border-theme-subtle">
                    {STAGES.filter(s => s !== 'lost').map((stg) => {
                      const isCurrent = selectedLead.stage === stg;
                      return (
                        <button
                          key={stg}
                          type="button"
                          disabled={updatingStage}
                          onClick={() => handleQuickStageChange(selectedLead.id, stg)}
                          className={`text-center py-1 text-[9px] font-bold uppercase transition-all rounded-none cursor-pointer ${
                            isCurrent
                              ? 'bg-rex-600 text-white shadow-xs'
                              : 'text-muted hover:text-primary hover:bg-surface2'
                          }`}
                          title={`Move to ${STAGE_LABELS[stg] || stg}`}
                        >
                          {STAGE_LABELS[stg] || stg}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-4 border-b border-theme-subtle bg-surface/80 shrink-0 divide-x divide-theme-subtle">
                <div className="p-2.5 text-center">
                  <p className="text-[9.5px] uppercase font-bold text-muted">Est. Value</p>
                  <p className="text-xs font-mono font-bold text-rex-600 dark:text-rex-300 mt-0.5 truncate">
                    {formatCurrency(selectedLead.value, false, resolveDocCurrencyAndRate(selectedLead).currency)}
                  </p>
                </div>
                <div className="p-2.5 text-center">
                  <p className="text-[9.5px] uppercase font-bold text-muted">Win Prob.</p>
                  <p className="text-xs font-mono font-bold text-primary mt-0.5">
                    {selectedLead.probability || 0}%
                  </p>
                </div>
                <div className="p-2.5 text-center">
                  <p className="text-[9.5px] uppercase font-bold text-muted">Stage Age</p>
                  <p className={`text-xs font-mono font-bold mt-0.5 ${
                    daysInStage >= 7 ? 'text-rose-500' : daysInStage >= 3 ? 'text-amber-500' : 'text-emerald-600'
                  }`}>
                    {daysInStage === 999 ? 'New' : `${daysInStage}d`}
                  </p>
                </div>
                <div className="p-2.5 text-center">
                  <p className="text-[9.5px] uppercase font-bold text-muted">Source</p>
                  <p className="text-[11px] font-bold text-primary mt-0.5 capitalize truncate">
                    {selectedLead.source || 'Direct'}
                  </p>
                </div>
              </div>

              {/* Scrollable Content Body */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
                {/* AI Customer Relationship & Past Sales Intelligence */}
                <AICustomerInsightPanel
                  profile={selectedAiProfile}
                  onApplyFollowup={() => openAIFollowupModal(selectedLead, selectedAiProfile, 'reminder')}
                />

                {/* Follow-ups & Reminders Timeline */}
                <div className="bg-surface2/40 border border-theme-subtle p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                      <Bell size={13} className="text-amber-500" />
                      Follow-ups &amp; Reminders ({leadFollowups.length})
                    </h3>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openAIFollowupModal(selectedLead, selectedAiProfile, 'contacted')}
                        className="px-2 py-0.5 text-[10px] font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 transition-colors cursor-pointer"
                      >
                        + Log Call
                      </button>
                      <button
                        type="button"
                        onClick={() => openAIFollowupModal(selectedLead, selectedAiProfile, 'reminder')}
                        className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 transition-colors cursor-pointer"
                      >
                        + Schedule AI
                      </button>
                    </div>
                  </div>
                  {leadFollowups.length === 0 ? (
                    <p className="text-[11px] text-muted italic">No follow-ups yet.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                      {leadFollowups.map((f: any) => {
                        const isDone = ['done', 'completed'].includes(String(f.status || '').toLowerCase());
                        return (
                          <div
                            key={f.id}
                            className={`px-2.5 py-1.5 bg-surface border border-theme-subtle flex items-center justify-between gap-2 text-xs ${
                              isDone ? 'opacity-60' : ''
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap">
                              <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 border shrink-0 ${
                                isDone
                                  ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                                  : 'bg-amber-500/10 text-amber-600 border-amber-500/30'
                              }`}>
                                {f.type || 'call'} • {isDone ? 'Done' : 'Pending'}
                              </span>
                              <span className={`font-semibold text-primary truncate max-w-[230px] ${isDone ? 'line-through text-muted' : ''}`}>
                                {f.subject || f.title || 'Follow-up'}
                              </span>
                              <span className="text-[10px] font-mono text-muted shrink-0">
                                {String(f.dueDate || '').slice(5, 10)}
                              </span>
                            </div>
                            {!isDone && (
                              <button
                                type="button"
                                onClick={() => handleMarkFollowupDone(f.id)}
                                className="px-2 py-0.5 text-[10px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer"
                              >
                                ✓ Done
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                {/* Contact & Communication Channels */}
                <div className="bg-surface2/40 border border-theme-subtle p-3 space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted flex items-center justify-between">
                    <span>Contact & Direct Connect</span>
                    <span className="text-[9px] font-normal text-secondary">Quick Action</span>
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {selectedLead.phone ? (
                      <div className="flex items-center gap-1.5 col-span-2">
                        <a
                          href={`tel:${selectedLead.phone}`}
                          className="flex-1 flex items-center gap-2 px-2.5 py-1.5 bg-surface border border-theme-subtle hover:border-rex-500 text-xs text-primary transition-colors font-mono"
                        >
                          <Phone size={12} className="text-emerald-500 shrink-0" />
                          <span className="truncate">{selectedLead.phone}</span>
                        </a>
                        {waLink && (
                          <a
                            href={waLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
                            title="Open WhatsApp Chat"
                          >
                            <MessageSquare size={12} className="text-emerald-600" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-muted italic col-span-2">No phone number recorded</span>
                    )}

                    {selectedLead.email && (
                      <a
                        href={`mailto:${selectedLead.email}`}
                        className="col-span-2 flex items-center gap-2 px-2.5 py-1.5 bg-surface border border-theme-subtle hover:border-rex-500 text-xs text-primary transition-colors truncate"
                      >
                        <Mail size={12} className="text-blue-500 shrink-0" />
                        <span className="truncate font-mono">{selectedLead.email}</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* Quotations Dossier */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                      <FileText size={13} className="text-amber-500" />
                      Quotations ({leadQuotes.length})
                    </h3>
                    <div className="flex items-center gap-1">
                      {quotationMode !== 'product' && (
                        <button
                          type="button"
                          onClick={() => handleNavigateToNewQuote(selectedLead, `/crm/quotations/new/${selectedLead.id}`)}
                          className="px-2 py-0.5 text-[10px] font-bold bg-surface border border-theme-subtle hover:border-amber-500 hover:text-amber-600 text-primary transition-colors flex items-center gap-1 cursor-pointer"
                          title="New Custom Job Costing Quotation"
                        >
                          <Plus size={10} /> Custom
                        </button>
                      )}
                      {quotationMode !== 'normal' && (
                        <button
                          type="button"
                          onClick={() => handleNavigateToNewQuote(selectedLead, `/crm/product-quotations/new/${selectedLead.id}`)}
                          className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 transition-colors flex items-center gap-1 cursor-pointer"
                          title="New Product Catalog Quotation"
                        >
                          <Plus size={10} /> Product
                        </button>
                      )}
                    </div>
                  </div>

                  {leadQuotes.length === 0 ? (
                    <div className="p-3 bg-surface border border-dashed border-theme-subtle text-center space-y-1.5">
                      <p className="text-xs text-muted">No quotation created for this lead yet.</p>
                      <div className="flex justify-center gap-2 pt-1">
                        {quotationMode !== 'product' && (
                          <button
                            type="button"
                            onClick={() => handleNavigateToNewQuote(selectedLead, `/crm/quotations/new/${selectedLead.id}`)}
                            className="px-2.5 py-1 text-xs font-bold bg-amber-500 text-slate-900 hover:bg-amber-400 transition-colors cursor-pointer"
                          >
                            + Create Custom Quote
                          </button>
                        )}
                        {quotationMode !== 'normal' && (
                          <button
                            type="button"
                            onClick={() => handleNavigateToNewQuote(selectedLead, `/crm/product-quotations/new/${selectedLead.id}`)}
                            className="px-2.5 py-1 text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                          >
                            + Create Product Quote
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {leadQuotes.map((q: any) => {
                        const statusColor = 
                          q.status === 'Approved' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30' :
                          q.status === 'Sent' ? 'bg-blue-500/10 text-blue-600 border-blue-500/30' :
                          q.status === 'Rejected' ? 'bg-red-500/10 text-red-600 border-red-500/30' :
                          'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30';

                        const editUrl = q.isProduct
                          ? `/crm/product-quotations/new/${selectedLead.id}?quoteId=${q.id}`
                          : `/crm/quotations/new/${selectedLead.id}?quoteId=${q.id}`;

                        return (
                          <div 
                            key={q.id}
                            className="p-2.5 bg-surface border border-theme-subtle hover:border-amber-500/50 flex items-center justify-between gap-2 group transition-all"
                          >
                            <div 
                              className="min-w-0 flex-1 cursor-pointer"
                              onClick={() => navigate(editUrl)}
                              title="Click to edit quotation in builder"
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-xs font-bold text-primary group-hover:text-amber-600 hover:underline transition-colors flex items-center gap-1">
                                  <FileEdit size={11} className="text-amber-500" />
                                  {q.quotationNo}
                                </span>
                                <span className={`text-[9px] font-bold px-1.5 py-0.2 border uppercase ${statusColor}`}>
                                  {q.status}
                                </span>
                                <span className="text-[9px] font-mono text-muted bg-surface2 px-1 border border-theme-subtle">
                                  {q.isProduct ? 'Product' : 'Custom'}
                                </span>
                              </div>
                              <p className="text-[11px] font-mono font-bold text-rex-600 dark:text-rex-300 mt-1">
                                {formatCurrency(q.total, false, q.currency || 'LKR')}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {/* VIEW BUTTON */}
                              <button
                                type="button"
                                onClick={() => setPreviewQuoteData({
                                  quotation: q.raw || q,
                                  type: q.isProduct ? 'product' : 'main',
                                  lead: selectedLead
                                })}
                                className="px-2 py-1 text-xs font-semibold bg-surface hover:bg-surface2 border border-theme-subtle text-secondary hover:text-primary transition-colors flex items-center gap-1 cursor-pointer"
                                title="View Quotation Document"
                              >
                                <Eye size={12} />
                                <span>View</span>
                              </button>

                              {/* EDIT BUTTON */}
                              <button
                                type="button"
                                onClick={() => navigate(editUrl)}
                                className="px-2.5 py-1 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-900 border border-amber-500 transition-colors flex items-center gap-1 cursor-pointer"
                                title="Edit Quotation in Builder"
                              >
                                <FileEdit size={12} />
                                <span>Edit</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Samples & Customer Inward GRN Dossier */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                      <Package size={13} className="text-rex-500" />
                      Physical Samples (GRN) ({leadSamples.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => openCollectSampleModal(selectedLead)}
                      className="px-2 py-0.5 text-[10px] font-bold bg-surface border border-theme-subtle hover:border-rex-500 hover:text-rex-600 text-primary transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={10} /> Inward Sample
                    </button>
                  </div>

                  {leadSamples.length === 0 ? (
                    <div className="p-3 bg-surface border border-dashed border-theme-subtle text-center">
                      <p className="text-xs text-muted">No physical samples collected yet.</p>
                      <button
                        type="button"
                        onClick={() => openCollectSampleModal(selectedLead)}
                        className="mt-1.5 px-2.5 py-1 text-xs font-semibold bg-surface border border-theme-subtle hover:border-rex-500 text-primary transition-colors cursor-pointer"
                      >
                        + Record Sample Inward
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {leadSamples.map((sample: any) => {
                        let parsedItems: any[] = [];
                        try {
                          parsedItems = typeof sample.items === 'string' ? JSON.parse(sample.items) : (sample.items || []);
                        } catch (e) {
                          parsedItems = [{ description: sample.items || 'Sample Part', qty: 1 }];
                        }

                        const samplePhotos = extractPhotosFromGrn(sample);

                        return (
                          <div key={sample.id} className="p-2.5 bg-surface border border-theme-subtle text-xs space-y-1">
                            <div className="flex items-center justify-between font-mono font-bold text-[11px] text-primary">
                              <span className="text-rex-600">{sample.id}</span>
                              <span className="text-[10px] text-muted font-normal">
                                {sample.receivedAt ? sample.receivedAt.slice(0, 10) : ''}
                              </span>
                            </div>
                            <div className="space-y-0.5 pt-0.5">
                              {parsedItems.map((it, i) => (
                                <p key={i} className="text-secondary font-medium truncate">
                                • {it.description || 'Part'} {it.qty ? `(Qty: ${it.qty} ${it.unit || ''})` : ''}
                                </p>
                              ))}
                            </div>
                            {sample.notes && (
                              <p className="text-[10px] text-muted italic border-l border-theme-subtle pl-1.5 mt-1">
                                {sample.notes}
                              </p>
                            )}

                            {/* Sample Photos Gallery */}
                            {samplePhotos.length > 0 && (
                              <div className="pt-2 border-t border-theme-subtle/60 mt-1">
                                <div className="flex items-center justify-between mb-1">
                                  <span className="text-[9.5px] font-bold text-muted uppercase flex items-center gap-1">
                                    <Camera size={11} className="text-amber-500" /> Photos ({samplePhotos.length})
                                  </span>
                                  <span 
                                    className="text-[9px] text-rex-600 dark:text-rex-400 font-semibold cursor-pointer hover:underline" 
                                    onClick={() => setActiveViewingPhotos({ photos: samplePhotos, title: `Sample ${sample.id} - ${selectedLead.company || selectedLead.name}` })}
                                  >
                                    View Full
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 overflow-x-auto py-1 custom-scrollbar">
                                  {samplePhotos.map((p: any, pIdx: number) => (
                                    <button
                                      key={pIdx}
                                      type="button"
                                      onClick={() => setActiveViewingPhotos({ photos: samplePhotos, title: `Sample ${sample.id} - ${selectedLead.company || selectedLead.name}` })}
                                      className="w-12 h-12 shrink-0 rounded border border-theme-subtle hover:border-amber-500 overflow-hidden relative group cursor-pointer"
                                      title={p.name || 'Click to enlarge photo'}
                                    >
                                      <img src={p.url} alt={p.name || 'Sample photo'} className="w-full h-full object-cover group-hover:scale-110 transition-transform" />
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Scope & Requirements Notes */}
                {selectedLead.description && (
                  <div className="bg-surface border border-theme-subtle p-3 space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      Requirements & Scope
                    </p>
                    <p className="text-xs text-secondary whitespace-pre-wrap leading-relaxed">
                      {selectedLead.description}
                    </p>
                  </div>
                )}
              </div>

              {/* Drawer Footer Actions */}
              <div className="p-3 bg-surface2/80 border-t border-theme-subtle flex items-center justify-between gap-2 shrink-0">
                {selectedLead.stage !== 'won' ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleQuickConvertToCustomer(selectedLead.id)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-all cursor-pointer shadow-xs disabled:opacity-50"
                  >
                    <Trophy size={13} />
                    <span>{submitting ? 'Converting...' : 'Convert to Customer / Won'}</span>
                  </button>
                ) : (
                  <div className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/30">
                    <CheckCircle2 size={14} />
                    <span>Converted / Won Customer</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => openEditModal(selectedLead)}
                  className="px-3 py-2 text-xs font-semibold bg-surface border border-theme-subtle hover:border-rex-500 hover:text-rex-600 text-primary transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Edit3 size={13} />
                  <span>Full Edit</span>
                </button>
              </div>
            </aside>
            </div>
          </>,
          document.body
        );
      })()}

      {/* Sample Photos Full Lightbox Viewer */}
      {activeViewingPhotos && (
        <SamplePhotoViewerModal
          isOpen={!!activeViewingPhotos}
          onClose={() => setActiveViewingPhotos(null)}
          photos={activeViewingPhotos.photos}
          title={activeViewingPhotos.title}
        />
      )}

      {/* ── QUOTATION DOCUMENT PREVIEW / VIEW MODAL ── */}
      <Modal 
        isOpen={!!previewQuoteData} 
        onClose={() => setPreviewQuoteData(null)} 
        title={'Quotation Document - ' + (previewQuoteData?.quotation?.quotationNo || previewQuoteData?.quotation?.id || '')} 
        size="xl"
      >
        {previewQuoteData && (
          <div className="bg-white text-black p-5 sm:p-8 max-h-[82vh] overflow-y-auto w-[900px] max-w-full">
            <QuotationPrintView 
              data={((): any => {
                let parsed: any = {};
                try {
                  parsed = typeof previewQuoteData.quotation.data === 'string' 
                    ? JSON.parse(previewQuoteData.quotation.data) 
                    : (previewQuoteData.quotation.data || previewQuoteData.quotation);
                } catch(e) {
                  parsed = previewQuoteData.quotation;
                }
                if (previewQuoteData.quotation?.deletedAt || previewQuoteData.quotation?.isDeleted) {
                  parsed.isDeleted = true;
                  parsed.deletedAt = previewQuoteData.quotation.deletedAt;
                }
                parsed.quotationNo = parsed.quotationNo || previewQuoteData.quotation?.quotationNo || (previewQuoteData.quotation?.docNo && !previewQuoteData.quotation.docNo.startsWith('FO/') ? previewQuoteData.quotation.docNo : '') || previewQuoteData.quotation?.id || '';
                parsed.docNo = parsed.docNo || previewQuoteData.quotation?.docNo || 'FO/PD/02';
                if (!parsed.vatNo && previewQuoteData.lead?.vat) parsed.vatNo = previewQuoteData.lead.vat;
                if (!parsed.tinNo && (previewQuoteData.lead?.tin || previewQuoteData.lead?.brNumber)) parsed.tinNo = previewQuoteData.lead.tin || previewQuoteData.lead.brNumber;
                if (!parsed.customerAddress && previewQuoteData.lead?.address) parsed.customerAddress = previewQuoteData.lead.address;
                if (!parsed.customerName && (previewQuoteData.lead?.company || previewQuoteData.lead?.name)) {
                  parsed.customerName = previewQuoteData.lead.company || previewQuoteData.lead.name;
                }
                parsed.currency = parsed.currency || previewQuoteData.quotation?.currency || previewQuoteData.lead?.currency || (previewQuoteData.lead?.isForeign ? 'USD' : 'LKR');
                parsed.exchangeRate = parsed.exchangeRate || previewQuoteData.quotation?.exchangeRate || 1;
                return parsed;
              })()} 
              type={previewQuoteData.type}
              lead={previewQuoteData.lead}
              settings={settings}
            />

            {/* Quotation Attachments & Technical Drawings */}
            {(() => {
              let parsed: any = {};
              try {
                parsed = typeof previewQuoteData.quotation?.data === 'string' 
                  ? JSON.parse(previewQuoteData.quotation.data) 
                  : (previewQuoteData.quotation?.data || previewQuoteData.quotation || {});
              } catch(e) {
                parsed = previewQuoteData.quotation || {};
              }
              const atts: any[] = [
                ...(parsed.attachments || []).map((a: any, idx: number) => ({
                  id: a.id || `lead-q-att-${idx}`,
                  name: a.name || `Attachment ${idx + 1}`,
                  type: a.type,
                  dataUrl: a.dataUrl,
                  url: a.url,
                  source: 'Quotation Specs'
                })),
                ...(parsed.boms || []).flatMap((b: any, bIdx: number) => 
                  (b.attachments || []).map((ba: any, aIdx: number) => ({
                    id: ba.id || `bom-${bIdx}-att-${aIdx}`,
                    name: ba.name || `${b.title || `Part #${bIdx + 1}`} Drawing ${aIdx + 1}`,
                    type: ba.type,
                    dataUrl: ba.dataUrl,
                    url: ba.url,
                    source: `Part #${bIdx + 1}: ${b.title || 'BOM Part'}`
                  }))
                )
              ];
              if (atts.length === 0) return null;
              return (
                <div className="mt-6 pt-5 border-t border-gray-200">
                  <QuotationAttachmentsGallery attachments={atts} title="Quotation Attachments & Technical Drawings" />
                </div>
              );
            })()}

            {previewQuoteData.quotation?.status === 'Pending Approval' && (
              <div className="w-full mt-4 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 rounded flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                <span>
                  <strong>Approval Required:</strong> This quotation has been sent for approval and is currently <strong>Pending Approval</strong>. Exporting and printing are locked until approved.
                </span>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 pb-4 border-t border-theme-subtle pt-6">
              <Button
                variant="outline"
                size="sm"
                icon={FileEdit}
                onClick={() => {
                  const q = previewQuoteData.quotation;
                  const isProd = previewQuoteData.type === 'product';
                  const leadId = previewQuoteData.lead?.id || q.leadId;
                  const url = isProd
                    ? `/crm/product-quotations/new/${leadId}?quoteId=${q.id}`
                    : `/crm/quotations/new/${leadId}?quoteId=${q.id}`;
                  setPreviewQuoteData(null);
                  navigate(url);
                }}
                className="bg-amber-500 hover:bg-amber-400 text-slate-900 border-none font-bold text-xs"
              >
                Edit in Quotation Builder
              </Button>

              <div className="flex items-center gap-2">
                <Button 
                  variant="ghost" 
                  size="sm"
                  disabled={previewQuoteData.quotation?.status === 'Pending Approval'}
                  onClick={async () => {
                    if (previewQuoteData.quotation?.status === 'Pending Approval') {
                      toast('This quotation is currently Pending Approval and cannot be exported until approved.', 'warning');
                      return;
                    }
                    const quoteNo = previewQuoteData?.quotation?.quotationNo || previewQuoteData?.quotation?.id || 'Quote';
                    const { exportPdf } = await import('@/lib/exportPdf');
                    await exportPdf('print-section', `Quotation_${quoteNo}.pdf`);
                  }}
                  className={`text-xs font-semibold ${previewQuoteData.quotation?.status === 'Pending Approval' ? 'opacity-50 cursor-not-allowed bg-surface border border-theme-subtle' : 'bg-surface border border-theme-subtle hover:bg-surface2'}`}
                >
                  Export PDF
                </Button>
                <Button 
                  variant="primary" 
                  size="sm"
                  disabled={previewQuoteData.quotation?.status === 'Pending Approval'}
                  onClick={() => {
                    if (previewQuoteData.quotation?.status === 'Pending Approval') {
                      toast('This quotation is currently Pending Approval and cannot be printed until approved.', 'warning');
                      return;
                    }
                    printElement('print-section', previewQuoteData?.quotation?.quotationNo || 'Quotation');
                  }}
                  className={`text-xs font-bold ${previewQuoteData.quotation?.status === 'Pending Approval' ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  Print Quotation
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ── FULL DETAILED AI FOLLOW-UP & REMINDER MODAL (z-[160] above Lead Modal) ── */}
      {reminderModalLead && (() => {
        const modalAiProfile = aiProfilesMap[String(reminderModalLead.id)] || analyzeCustomerIntelligence(reminderModalLead, aiContext);
        const shiftDate = (days: number) => {
          const d = new Date();
          d.setDate(d.getDate() + days);
          setReminderDate(d.toISOString().slice(0, 10));
        };
        const applyAiPlan = (rec: typeof modalAiProfile.recommendedFollowup) => {
          setReminderMode('reminder');
          setReminderType(rec.type);
          setReminderPriority(rec.priority);
          setReminderDate(rec.dueDate);
          setReminderTime(rec.dueTime || '09:30');
          setReminderSubject(rec.subject);
          setReminderNote(rec.notes);
        };

        return createPortal(
        <div
          className="fixed inset-0 z-[160] flex items-center justify-center bg-white/60 dark:bg-white/15 backdrop-blur-md p-4"
          onClick={() => setReminderModalLead(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90vh] flex flex-col bg-surface border border-theme-subtle rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="px-5 py-3.5 border-b border-theme-subtle bg-surface2/70 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Bell size={16} className="text-amber-500 shrink-0" />
                <h3 className="text-sm font-bold text-primary truncate">
                  AI Follow-up &amp; Reminder: {reminderModalLead?.company || reminderModalLead?.name || 'Lead'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReminderModalLead(null)}
                className="p-1 text-muted hover:text-primary rounded cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs overflow-y-auto custom-scrollbar">
              {/* Customer Historical Relationship & AI Recommendation */}
              <AICustomerInsightPanel
                profile={modalAiProfile}
                compact
                actionLabel="Auto-Fill AI Plan"
                onApplyFollowup={applyAiPlan}
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setReminderMode('reminder')}
                  className={`p-2.5 rounded-lg border font-bold text-center transition-colors cursor-pointer ${
                    reminderMode === 'reminder'
                      ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300'
                      : 'bg-surface border-theme-subtle text-secondary hover:border-theme'
                  }`}
                >
                  📅 Schedule Future Reminder
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReminderMode('contacted');
                    setReminderDate(new Date().toISOString().slice(0, 10));
                    if (!reminderSubject.trim()) {
                      setReminderSubject(`Contacted ${reminderModalLead?.company || reminderModalLead?.name || 'Lead'}`);
                    }
                  }}
                  className={`p-2.5 rounded-lg border font-bold text-center transition-colors cursor-pointer ${
                    reminderMode === 'contacted'
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                      : 'bg-surface border-theme-subtle text-secondary hover:border-theme'
                  }`}
                >
                  📞 Log Contacted / Outcome
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-secondary uppercase mb-1.5">
                  Follow-up Channel / Type
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {[
                    { value: 'call', label: 'Call', icon: Phone },
                    { value: 'whatsapp', label: 'WhatsApp', icon: MessageSquare },
                    { value: 'email', label: 'Email', icon: Mail },
                    { value: 'meeting', label: 'Meeting', icon: UserCheck },
                    { value: 'site_visit', label: 'Site Visit', icon: Briefcase },
                    { value: 'task', label: 'Task', icon: CheckCircle2 },
                  ].map((ch) => {
                    const ChIcon = ch.icon;
                    const active = reminderType.toLowerCase() === ch.value;
                    return (
                      <button
                        key={ch.value}
                        type="button"
                        onClick={() => setReminderType(ch.value)}
                        className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border text-[10.5px] font-bold transition-all cursor-pointer ${
                          active
                            ? 'bg-rex-500/15 border-rex-500 text-rex-600 dark:text-rex-400 shadow-xs'
                            : 'bg-surface border-theme-subtle text-secondary hover:border-theme'
                        }`}
                      >
                        <ChIcon size={13} />
                        <span>{ch.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-secondary uppercase mb-1">
                    Subject / Action Title *
                  </label>
                  <input
                    type="text"
                    value={reminderSubject}
                    onChange={(e) => setReminderSubject(e.target.value)}
                    placeholder="e.g. Quotation follow-up & PO check..."
                    className="w-full bg-surface border border-theme-subtle rounded-lg px-3 py-2 text-xs text-primary"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-secondary uppercase mb-1">
                    Priority
                  </label>
                  <select
                    value={reminderPriority.toLowerCase()}
                    onChange={(e) => setReminderPriority(e.target.value)}
                    className="w-full bg-surface border border-theme-subtle rounded-lg px-3 py-2 text-xs text-primary"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-secondary uppercase mb-1">
                    {reminderMode === 'reminder' ? 'Due Date' : 'Contacted Date'}
                  </label>
                  <input
                    type="date"
                    value={reminderDate}
                    onChange={(e) => setReminderDate(e.target.value)}
                    className="w-full bg-surface border border-theme-subtle rounded-lg px-3 py-2 text-xs text-primary"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-secondary uppercase mb-1">
                    Time
                  </label>
                  <input
                    type="time"
                    value={reminderTime}
                    onChange={(e) => setReminderTime(e.target.value)}
                    className="w-full bg-surface border border-theme-subtle rounded-lg px-3 py-2 text-xs text-primary"
                  />
                </div>
              </div>

              {reminderMode === 'reminder' && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold text-muted uppercase mr-1">Quick Schedule:</span>
                  {[
                    { label: 'Today', days: 0 },
                    { label: 'Tomorrow', days: 1 },
                    { label: '+3 Days', days: 3 },
                    { label: '+7 Days', days: 7 },
                  ].map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => shiftDate(q.days)}
                      className="px-2 py-1 text-[10px] font-bold rounded bg-surface2 hover:bg-rex-500/15 hover:text-rex-600 border border-theme-subtle transition-colors cursor-pointer"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-secondary uppercase mb-1">
                  {reminderMode === 'reminder' ? 'Reminder Notes / Talking Points' : 'Customer Feedback / Outcome'}
                </label>
                <textarea
                  rows={3}
                  value={reminderNote}
                  onChange={(e) => setReminderNote(e.target.value)}
                  placeholder={reminderMode === 'reminder' ? 'e.g. Confirm quote feedback and PO delivery date...' : 'e.g. Customer requested minor revision / confirmed PO next week...'}
                  className="w-full bg-surface border border-theme-subtle rounded-lg px-3 py-2 text-xs text-primary"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-theme-subtle">
                <Button variant="ghost" size="sm" onClick={() => setReminderModalLead(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={savingReminder || (!reminderNote.trim() && !reminderSubject.trim())}
                  onClick={async () => {
                    if (!reminderModalLead) return;
                    try {
                      setSavingReminder(true);
                      const finalSubject = reminderSubject.trim() || `${reminderType.toUpperCase()}: ${reminderNote.trim().slice(0, 45)}`;
                      await createFollowup({
                        relatedType: 'lead',
                        relatedId: reminderModalLead.id,
                        relatedName: reminderModalLead.company || reminderModalLead.name,
                        subject: finalSubject,
                        type: reminderType.toLowerCase(),
                        priority: reminderPriority.toLowerCase() === 'urgent' ? 'high' : reminderPriority.toLowerCase(),
                        dueDate: `${reminderDate} ${reminderTime || '09:30'}:00`,
                        dueTime: reminderTime || '09:30',
                        assignedTo: user?.name || user?.username || reminderModalLead.assignedTo || '',
                        status: reminderMode === 'contacted' ? 'done' : 'pending',
                        outcome: reminderMode === 'contacted' ? reminderNote.trim() : undefined,
                        notes: reminderNote.trim(),
                      });
                      invalidateDataCache('followups');
                      toast(reminderMode === 'reminder' ? 'AI Follow-up reminder saved!' : 'Contact feedback logged!', 'success');
                      await refetchFollowups();
                      setReminderModalLead(null);
                    } catch (err: any) {
                      toast(err?.message || 'Failed to save follow-up', 'error');
                    } finally {
                      setSavingReminder(false);
                    }
                  }}
                >
                  {savingReminder ? 'Saving...' : (reminderMode === 'reminder' ? 'Save Follow-up Reminder' : 'Save Contact Log')}
                </Button>
              </div>
            </div>
          </div>
        </div>,
        document.body
        );
      })()}
    </div>
  )
}

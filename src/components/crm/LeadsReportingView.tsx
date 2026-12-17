import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BarChart3, Calendar, CheckCircle2, Clock, Download, Filter,
  Flame, Printer, Trophy, Users, XCircle, Eye, RefreshCw,
  TrendingUp, AlertTriangle, Layers, Target, Search, FileText, BellPlus,
  Building2, ChevronDown, ChevronRight, RotateCw, MessageSquare
} from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, PieChart, Pie, Cell, AreaChart, Area, Legend
} from 'recharts'
import { GlassCard } from '@/components/ui/GlassCard'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Pagination } from '@/components/ui/Pagination'
import { UsdLkrHint } from '@/components/ui/UsdLkrHint'
import { formatCurrency, formatDate, resolveDocCurrencyAndRate } from '@/lib/utils'
import { createFollowup, updateFollowup, getUsers } from '@/lib/api'
import { useDialog } from '@/components/ui/DialogProvider'
import { useQuotations, useFinishedGoodsOrders, useFollowups, invalidateDataCache } from '@/hooks/useData'
import { QuotationPrintView } from '@/components/QuotationPrintView'
import { useSettings } from '@/contexts/SettingsContext'
import { useAuth } from '@/contexts/AuthContext'
import * as XLSX from 'xlsx'

interface LeadsReportingViewProps {
  leads: any[]
  currency?: string
  onOpenLead?: (lead: any) => void
}

type DatePreset = 'all' | 'today' | '7d' | 'this_month' | 'last_month' | 'this_quarter' | 'this_year' | 'custom'
type StatusFilter = 'all' | 'won' | 'pending' | 'lost'
type AgingBucket = 'all' | '0-7' | '8-14' | '15-30' | '31-60' | '60+'

const STAGES = ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'won', 'lost'] as const
const STAGE_LABELS: Record<string, string> = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  proposal: 'Proposal',
  negotiation: 'Negotiation',
  won: 'Won',
  lost: 'Lost',
}

const STAGE_COLORS: Record<string, string> = {
  new: '#3b82f6',
  contacted: '#6366f1',
  qualified: '#8b5cf6',
  proposal: '#f59e0b',
  negotiation: '#f97316',
  won: '#10b981',
  lost: '#ef4444',
}

const PIE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316']

const toLocalISO = (d: Date): string => {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const getLeadDate = (lead: any): Date | null => {
  const raw = lead.createdAt || lead.created_at || lead.date || lead.lastActivity
  if (!raw) return null
  const d = new Date(raw)
  return isNaN(d.getTime()) ? null : d
}

const getLeadAgeDays = (lead: any, now: Date): number => {
  const d = getLeadDate(lead)
  if (!d) return 0
  const diff = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24))
  return Math.max(0, diff)
}

const isPendingStage = (stage?: string) => !['won', 'lost'].includes((stage || 'new').toLowerCase())

const getLeadValueLkr = (l: any): number => {
  const raw = Number(l?.value) || 0
  const { currency: c, rate } = resolveDocCurrencyAndRate(l)
  return c !== 'LKR' ? raw * rate : raw
}

export const LeadsReportingView: React.FC<LeadsReportingViewProps> = ({
  leads = [],
  currency = 'LKR',
  onOpenLead,
}) => {
  const now = useMemo(() => new Date(), [])
  const { toast } = useDialog()
  const { user } = useAuth()
  const { settings } = useSettings()
  const { data: allQuotations = [] } = useQuotations()
  const { data: allSalesOrders = [] } = useFinishedGoodsOrders()
  const { data: allFollowups = [], refetch: refetchFollowups } = useFollowups()
  const [quoteAgingFilter, setQuoteAgingFilter] = useState<AgingBucket>('all')
  const [companyUserFilter, setCompanyUserFilter] = useState<string>('all')
  const [companyFollowupFilter, setCompanyFollowupFilter] = useState<
    'all' | 'followed_up' | 'not_followed_up' | 'pending_only' | 'round_1' | 'round_2' | 'round_3' | 'round_3_plus'
  >('all')
  const [companySearch, setCompanySearch] = useState<string>('')
  const [companySortKey, setCompanySortKey] = useState<'aging' | 'value' | 'company' | 'quotes'>('aging')
  const [companySortDir, setCompanySortDir] = useState<'asc' | 'desc'>('desc')
  const [expandedCompanies, setExpandedCompanies] = useState<Record<string, boolean>>({})
  const [companyPage, setCompanyPage] = useState<number>(1)
  const [companyPageSize, setCompanyPageSize] = useState<number>(15)
  const [previewQuote, setPreviewQuote] = useState<any>(null)
  const [apiUsers, setApiUsers] = useState<any[]>([])
  const [userSearch, setUserSearch] = useState<string>('')
  const [showUserDropdown, setShowUserDropdown] = useState<boolean>(false)

  useEffect(() => {
    let mounted = true
    getUsers()
      .then((rows) => {
        if (mounted && Array.isArray(rows)) setApiUsers(rows)
      })
      .catch(() => {})
    return () => { mounted = false }
  }, [])

  const userLookupMap = useMemo(() => {
    const map = new Map<string, string>()
    ;(apiUsers || []).forEach((u: any) => {
      const displayName = String(u.name || u.username || '').trim()
      if (!displayName) return
      if (u.id) map.set(String(u.id).trim().toLowerCase(), displayName)
      if (u.username) map.set(String(u.username).trim().toLowerCase(), displayName)
      if (u.email) map.set(String(u.email).trim().toLowerCase(), displayName)
      map.set(displayName.toLowerCase(), displayName)
    })
    return map
  }, [apiUsers])

  const resolveUserName = useCallback((raw: any): string => {
    const val = String(raw || '').trim()
    if (!val) return 'Unassigned'
    return userLookupMap.get(val.toLowerCase()) || val
  }, [userLookupMap])
  const [followupTarget, setFollowupTarget] = useState<{
    label: string
    relatedType: 'Lead' | 'Quotation' | 'Customer'
    relatedId: string
    leadId?: string
    customerId?: string
    company?: string
    assignedTo?: string
    activePendingFollowup?: any
  } | null>(null)
  const [followupForm, setFollowupForm] = useState({
    title: '',
    type: 'Call',
    dueDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    priority: 'medium',
    assignedTo: '',
    notes: '',
    outcome: '',
    scheduleNext: true,
    nextTitle: '',
    nextType: 'Call',
    nextDueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    nextPriority: 'medium',
    nextAssignedTo: '',
    nextNotes: '',
  })
  const [savingFollowup, setSavingFollowup] = useState(false)
  const [datePreset, setDatePreset] = useState<DatePreset>('this_month')
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date()
    return toLocalISO(new Date(d.getFullYear(), d.getMonth(), 1))
  })
  const [endDate, setEndDate] = useState<string>(() => toLocalISO(new Date()))
  const [selectedUser, setSelectedUser] = useState<string>('all')
  const [selectedStage, setSelectedStage] = useState<string>('all')
  const [selectedSource, setSelectedSource] = useState<string>('all')
  const [selectedPriority, setSelectedPriority] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [agingFilter, setAgingFilter] = useState<AgingBucket>('all')
  const [searchQuery, setSearchQuery] = useState<string>('')

  const pendingQuotations = useMemo(() => {
    const doneStatuses = new Set(['po received', 'without po', 'rejected', 'cancelled', 'won', 'converted', 'in production'])
    return (allQuotations || [])
      .filter((q: any) => {
        if (q.deletedAt) return false
        if (q.type === 'draft' || q.type === 'product_draft') return false
        const st = String(q.status || 'Draft').trim().toLowerCase()
        if (doneStatuses.has(st)) return false
        if (q.customerPoNo && q.customerPoNo !== 'PO PENDING') return false
        return true
      })
      .map((q: any) => {
        let parsed: any = {}
        try { parsed = typeof q.data === 'string' ? JSON.parse(q.data || '{}') : (q.data || {}) } catch {}
        const dRaw = q.date || q.createdAt
        const dObj = dRaw ? new Date(dRaw) : null
        const ageDays = dObj && !isNaN(dObj.getTime()) ? Math.max(0, Math.floor((now.getTime() - dObj.getTime()) / 86400000)) : 0
        const matchedLead = leads.find((l: any) => l.id === q.leadId)
        const quoNo = q.quotationNo || parsed?.quotationNo || q.docNo || q.id
        const { currency: quoteCurrency, rate } = resolveDocCurrencyAndRate(q, matchedLead)
        return {
          ...q,
          quoNo,
          ageDays,
          customerDisplay: q.leadCompany || matchedLead?.company || parsed?.customerCompany || q.leadName || matchedLead?.name || parsed?.customerName || 'Customer',
          contactDisplay: q.leadName || matchedLead?.name || parsed?.customerName || '',
          quoteCurrency,
          exchangeRate: rate
        }
      })
      .filter((q: any) => {
        if (quoteAgingFilter === 'all') return true
        if (quoteAgingFilter === '0-7') return q.ageDays <= 7
        if (quoteAgingFilter === '8-14') return q.ageDays >= 8 && q.ageDays <= 14
        if (quoteAgingFilter === '15-30') return q.ageDays >= 15 && q.ageDays <= 30
        if (quoteAgingFilter === '31-60') return q.ageDays >= 31 && q.ageDays <= 60
        if (quoteAgingFilter === '60+') return q.ageDays > 60
        return true
      })
      .sort((a: any, b: any) => b.ageDays - a.ageDays)
  }, [allQuotations, leads, now, quoteAgingFilter, currency])

  const leadQuotesMap = useMemo(() => {
    const map = new Map<string, any[]>()
    const nonDraftQuotes = (allQuotations || []).filter(
      (q: any) => q.type !== 'draft' && q.type !== 'product_draft'
    )
    leads.forEach((l: any) => {
      const matched = nonDraftQuotes.filter(
        (q: any) =>
          (q.leadId && q.leadId === l.id) ||
          (l.customerId && q.leadId && q.leadId === l.customerId)
      )
      map.set(l.id, matched)
    })
    return map
  }, [allQuotations, leads])

  // Sales Orders lookup: identify leads & quotations that already have an active Sales Order
  const { soQuoteKeys, soLeadIds, leadSalesOrderValueMap } = useMemo(() => {
    const qKeys = new Set<string>()
    const lIds = new Set<string>()
    const quoteToLeadMap = new Map<string, string>()
    Object.entries(leadQuotesMap || {}).forEach(([lid, quotes]: [string, any]) => {
      ;(quotes || []).forEach((q: any) => {
        if (q.id) quoteToLeadMap.set(String(q.id).trim().toLowerCase(), lid)
        if (q.quotationNo) quoteToLeadMap.set(String(q.quotationNo).trim().toLowerCase(), lid)
        if (q.docNo) quoteToLeadMap.set(String(q.docNo).trim().toLowerCase(), lid)
      })
    })

    const soValMap = new Map<string, { totalValue: number; hasSalesOrder: boolean }>()
    ;(allSalesOrders || []).forEach((so: any) => {
      const st = String(so.status || '').trim().toLowerCase()
      if (st === 'cancelled' || st === 'canceled') return
      if (so.quoteId) qKeys.add(String(so.quoteId).trim().toLowerCase())
      if (so.quotationId) qKeys.add(String(so.quotationId).trim().toLowerCase())
      if (so.quotationNo) qKeys.add(String(so.quotationNo).trim().toLowerCase())
      if (so.leadId) lIds.add(String(so.leadId).trim())

      const matchedLeadId =
        (so.leadId ? String(so.leadId).trim() : '') ||
        (so.quoteId ? quoteToLeadMap.get(String(so.quoteId).trim().toLowerCase()) : '') ||
        (so.quotationId ? quoteToLeadMap.get(String(so.quotationId).trim().toLowerCase()) : '') ||
        (so.quotationNo ? quoteToLeadMap.get(String(so.quotationNo).trim().toLowerCase()) : '') ||
        ''

      if (matchedLeadId) {
        const rawAmt = Number(so.totalPrice || so.subtotal || 0)
        const rate = String(so.currency || '').toUpperCase() === 'USD'
          ? (Number(so.exchangeRate) > 1 ? Number(so.exchangeRate) : 310)
          : 1
        const amtLkr = rawAmt * rate
        const cur = soValMap.get(matchedLeadId) || { totalValue: 0, hasSalesOrder: false }
        cur.totalValue += amtLkr
        cur.hasSalesOrder = true
        soValMap.set(matchedLeadId, cur)
      }
    })
    return { soQuoteKeys: qKeys, soLeadIds: lIds, leadSalesOrderValueMap: soValMap }
  }, [allSalesOrders, leadQuotesMap])

  const resolveLeadValueLkr = useCallback((l: any): number => {
    const info = leadSalesOrderValueMap.get(String(l?.id || '').trim())
    return info ? info.totalValue : 0
  }, [leadSalesOrderValueMap])

  // Pending follow-ups count lookup by relatedId / leadId
  const pendingFollowupsMap = useMemo(() => {
    const map = new Map<string, number>()
    ;(allFollowups || []).forEach((f: any) => {
      const st = String(f.status || 'Pending').toLowerCase()
      if (st === 'completed' || st === 'done' || st === 'cancelled') return
      ;[f.relatedId, f.leadId, f.customerId].filter(Boolean).forEach((k: any) => {
        const key = String(k)
        map.set(key, (map.get(key) || 0) + 1)
      })
    })
    return map
  }, [allFollowups])

  // Company-wise Leads & Quotations without Sales Orders (Not-Won Leads & Open Quotations)
  const companyWiseUnconverted = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string
        company: string
        customerId?: string
        leads: any[]
        quotations: any[]
        owners: Set<string>
        totalValue: number
        maxAgeDays: number
        pendingFollowups: number
      }
    >()

    const ensureGroup = (rawCompany: string, customerId?: string) => {
      const display = (rawCompany || '').trim() || 'Walk-in / No Company'
      const key = display.toLowerCase()
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          company: display,
          customerId,
          leads: [],
          quotations: [],
          owners: new Set<string>(),
          totalValue: 0,
          maxAgeDays: 0,
          pendingFollowups: 0,
        })
      }
      const g = groups.get(key)!
      if (!g.customerId && customerId) g.customerId = customerId
      return g
    }

    const activeUserFilter = (companyUserFilter !== 'all' ? companyUserFilter : (selectedUser !== 'all' ? selectedUser : 'all')).trim().toLowerCase()
    const qLower = (companySearch.trim() || searchQuery.trim()).toLowerCase()
    const fromMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null
    const toMs = endDate ? new Date(`${endDate}T23:59:59`).getTime() : null

    // Open Quotations (both Product & Custom, excluding drafts) with NO Sales Order
    const closedQuoteStatuses = new Set(['cancelled', 'canceled', 'rejected', 'po received', 'in production', 'converted', 'won'])
    ;(allQuotations || []).forEach((q: any) => {
      if (q.deletedAt) return
      if (q.type === 'draft' || q.type === 'product_draft') return
      const st = String(q.status || 'Draft').trim().toLowerCase()
      if (closedQuoteStatuses.has(st)) return

      let parsed: any = {}
      try { parsed = typeof q.data === 'string' ? JSON.parse(q.data || '{}') : (q.data || {}) } catch {}
      const quoNo = q.quotationNo || parsed?.quotationNo || q.docNo || q.id
      const qIdKey = String(q.id || '').trim().toLowerCase()
      const qNoKey = String(quoNo || '').trim().toLowerCase()
      if ((qIdKey && soQuoteKeys.has(qIdKey)) || (qNoKey && soQuoteKeys.has(qNoKey))) return
      if (q.customerPoNo && q.customerPoNo !== 'PO PENDING') return

      const dRaw = q.date || q.createdAt
      const dObj = dRaw ? new Date(dRaw) : null
      if (dObj && !isNaN(dObj.getTime())) {
        const ms = dObj.getTime()
        if (fromMs !== null && ms < fromMs) return
        if (toMs !== null && ms > toMs) return
      } else if (fromMs !== null || toMs !== null) {
        return
      }

      const matchedLead = leads.find((l: any) => l.id === q.leadId)
      const owner = resolveUserName(q.createdBy || q.salesPerson || matchedLead?.assignedTo || matchedLead?.ownerName)
      if (activeUserFilter !== 'all' && owner.toLowerCase() !== activeUserFilter) return

      const companyName = (q.leadCompany || matchedLead?.company || parsed?.customerCompany || q.leadName || matchedLead?.name || parsed?.customerName || 'Walk-in / No Company').trim()
      if (qLower) {
        const hay = `${companyName} ${quoNo} ${owner} ${q.leadName || ''} ${matchedLead?.name || ''}`.toLowerCase()
        if (!hay.includes(qLower)) return
      }

      const ageDays = dObj && !isNaN(dObj.getTime()) ? Math.max(0, Math.floor((now.getTime() - dObj.getTime()) / 86400000)) : 0
      const amt = Number(q.totalAmount) || 0
      const { currency: quoteCurrency, rate } = resolveDocCurrencyAndRate(q, matchedLead)
      const amtLkr = quoteCurrency !== 'LKR' ? amt * rate : amt

      const quoNoLower = String(quoNo || '').trim().toLowerCase()
      const matchedFollowups = (allFollowups || [])
        .filter((f: any) => {
          const relId = String(f.relatedId || '')
          if (relId && relId === String(q.id)) return true
          if (q.leadId && relId && relId === String(q.leadId)) {
            const hay = `${f.subject || ''} ${f.notes || ''}`.toLowerCase()
            if (!quoNoLower || hay.includes(quoNoLower)) return true
          }
          if (quoNoLower) {
            const hay = `${f.subject || ''} ${f.notes || ''} ${f.relatedName || ''}`.toLowerCase()
            if (hay.includes(quoNoLower)) return true
          }
          return false
        })
        .sort((a: any, b: any) => new Date(a.createdAt || a.dueDate || 0).getTime() - new Date(b.createdAt || b.dueDate || 0).getTime())

      const roundCount = matchedFollowups.length
      const doneRoundCount = matchedFollowups.filter((f: any) => {
        const fst = String(f.status || '').toLowerCase()
        return fst === 'done' || fst === 'completed'
      }).length
      if (companyFollowupFilter === 'followed_up' && roundCount === 0) return
      if (companyFollowupFilter === 'not_followed_up' && roundCount > 0) return
      if (companyFollowupFilter === 'pending_only' && (roundCount === 0 || doneRoundCount > 0)) return
      if (companyFollowupFilter === 'round_1' && doneRoundCount !== 1) return
      if (companyFollowupFilter === 'round_2' && doneRoundCount !== 2) return
      if (companyFollowupFilter === 'round_3' && doneRoundCount !== 3) return
      if (companyFollowupFilter === 'round_3_plus' && doneRoundCount < 4) return

      const fuCount = matchedFollowups.filter((f: any) => {
        const fst = String(f.status || 'Pending').toLowerCase()
        return fst !== 'completed' && fst !== 'done' && fst !== 'cancelled'
      }).length

      const g = ensureGroup(companyName, q.customerId || matchedLead?.customerId)
      g.quotations.push({
        ...q,
        quoNo,
        quoteKind: q.type === 'product' ? 'Product' : 'Custom',
        owner,
        ageDays,
        amt,
        quoteCurrency,
        matchedLead,
        contactDisplay: q.leadName || matchedLead?.name || parsed?.customerName || '',
        pendingFollowups: fuCount,
        followupsHistory: matchedFollowups,
      })
      g.owners.add(owner)
      g.totalValue += amtLkr
      g.pendingFollowups += fuCount
      if (ageDays > g.maxAgeDays) g.maxAgeDays = ageDays
    })

    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        ownersList: Array.from(g.owners),
        quotations: [...g.quotations].sort((a, b) =>
          companySortKey === 'aging' && companySortDir === 'asc'
            ? a.ageDays - b.ageDays
            : b.ageDays - a.ageDays
        ),
      }))
      .sort((a, b) => {
        const dir = companySortDir === 'asc' ? 1 : -1
        if (companySortKey === 'aging') {
          return (a.maxAgeDays - b.maxAgeDays) * dir || (b.totalValue - a.totalValue)
        }
        if (companySortKey === 'value') {
          return (a.totalValue - b.totalValue) * dir
        }
        if (companySortKey === 'quotes') {
          return (a.quotations.length - b.quotations.length) * dir
        }
        return a.company.localeCompare(b.company) * dir
      })
  }, [
    leads,
    allQuotations,
    soQuoteKeys,
    pendingFollowupsMap,
    allFollowups,
    companyUserFilter,
    companyFollowupFilter,
    selectedUser,
    companySearch,
    searchQuery,
    startDate,
    endDate,
    companySortKey,
    companySortDir,
    now,
    currency,
    resolveUserName,
  ])

  const handlePresetChange = (preset: DatePreset) => {
    setDatePreset(preset)
    const today = new Date()

    if (preset === 'all') {
      setStartDate('')
      setEndDate('')
    } else if (preset === 'today') {
      const t = toLocalISO(today)
      setStartDate(t)
      setEndDate(t)
    } else if (preset === '7d') {
      const s = new Date(today)
      s.setDate(s.getDate() - 6)
      setStartDate(toLocalISO(s))
      setEndDate(toLocalISO(today))
    } else if (preset === 'this_month') {
      setStartDate(toLocalISO(new Date(today.getFullYear(), today.getMonth(), 1)))
      setEndDate(toLocalISO(today))
    } else if (preset === 'last_month') {
      const first = new Date(today.getFullYear(), today.getMonth() - 1, 1)
      const last = new Date(today.getFullYear(), today.getMonth(), 0)
      setStartDate(toLocalISO(first))
      setEndDate(toLocalISO(last))
    } else if (preset === 'this_quarter') {
      const qMonth = Math.floor(today.getMonth() / 3) * 3
      setStartDate(toLocalISO(new Date(today.getFullYear(), qMonth, 1)))
      setEndDate(toLocalISO(today))
    } else if (preset === 'this_year') {
      setStartDate(toLocalISO(new Date(today.getFullYear(), 0, 1)))
      setEndDate(toLocalISO(today))
    }
  }

  const uniqueUsers = useMemo(() => {
    const map = new Map<string, string>()
    const addOwner = (raw: any) => {
      const owner = String(raw || '').trim()
      if (!owner) return
      const key = owner.toLowerCase()
      if (!map.has(key)) map.set(key, owner)
    }
    leads.forEach((l) => {
      addOwner(resolveUserName(l.assignedTo || l.ownerName))
    })
    ;(allQuotations || []).forEach((q: any) => {
      if (q.deletedAt) return
      if (q.type === 'draft' || q.type === 'product_draft') return
      const matchedLead = leads.find((l: any) => l.id === q.leadId)
      addOwner(resolveUserName(q.createdBy || q.salesPerson || matchedLead?.assignedTo || matchedLead?.ownerName))
    })
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b))
  }, [leads, allQuotations, resolveUserName])

  const crmSalesUsers = useMemo(() => {
    const map = new Map<string, { name: string; roleLabel: string }>()
    const isSalesOrCrm = (u: any) => {
      const r = `${u.role || ''} ${u.roleName || ''}`.toLowerCase()
      return (
        r.includes('sales') ||
        r.includes('crm') ||
        r.includes('marketing') ||
        r.includes('business') ||
        r.includes('bd') ||
        r.includes('manager') ||
        r.includes('executive') ||
        r.includes('admin')
      )
    }
    const matching = apiUsers.filter(isSalesOrCrm)
    const sourceList = matching.length > 0 ? matching : apiUsers
    sourceList.forEach((u: any) => {
      const displayName = String(u.name || u.username || '').trim()
      if (!displayName) return
      const key = displayName.toLowerCase()
      if (!map.has(key)) {
        map.set(key, { name: displayName, roleLabel: u.roleName || u.role || '' })
      }
    })
    uniqueUsers.forEach((uName) => {
      if (!uName || uName === 'Unassigned') return
      const key = uName.toLowerCase()
      if (!map.has(key)) {
        map.set(key, { name: uName, roleLabel: 'Sales / CRM' })
      }
    })
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [apiUsers, uniqueUsers])

  const uniqueSources = useMemo(() => {
    const set = new Set<string>()
    leads.forEach((l) => {
      const src = (l.source || 'Unknown').trim()
      if (src) set.add(src)
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [leads])

  // Leads filtered by date range, user, stage, source, priority, search
  const baseFilteredLeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return leads.filter((lead) => {
      const owner = resolveUserName(lead.assignedTo || lead.ownerName)
      if (selectedUser !== 'all' && owner.toLowerCase() !== selectedUser.toLowerCase()) return false

      const stage = (lead.stage || 'new').toLowerCase()
      if (selectedStage !== 'all' && stage !== selectedStage) return false

      const src = (lead.source || 'Unknown').trim()
      if (selectedSource !== 'all' && src !== selectedSource) return false

      const prio = (lead.priority || 'medium').toLowerCase()
      if (selectedPriority !== 'all' && prio !== selectedPriority) return false

      if (datePreset !== 'all' && (startDate || endDate)) {
        const d = getLeadDate(lead)
        if (!d) return false
        const iso = toLocalISO(d)
        if (startDate && iso < startDate) return false
        if (endDate && iso > endDate) return false
      }

      if (q) {
        const hay = `${lead.name || ''} ${lead.company || ''} ${lead.email || ''} ${lead.phone || ''} ${owner}`.toLowerCase()
        if (!hay.includes(q)) return false
      }

      return true
    })
  }, [leads, selectedUser, selectedStage, selectedSource, selectedPriority, datePreset, startDate, endDate, searchQuery])

  // KPI Metrics
  const kpis = useMemo(() => {
    let wonCount = 0
    let wonValue = 0
    let pendingCount = 0
    let pendingValue = 0
    let lostCount = 0
    let lostValue = 0
    let totalAgeDays = 0
    let staleCount = 0

    baseFilteredLeads.forEach((l) => {
      const val = getLeadValueLkr(l)
      const stage = (l.stage || 'new').toLowerCase()
      const age = getLeadAgeDays(l, now)
      totalAgeDays += age

      if (stage === 'won') {
        wonCount++
        wonValue += val
      } else if (stage === 'lost') {
        lostCount++
        lostValue += val
      } else {
        pendingCount++
        pendingValue += val
        if (age > 14) staleCount++
      }
    })

    const totalCount = baseFilteredLeads.length
    const closedCount = wonCount + lostCount
    const winRate = closedCount > 0 ? Math.round((wonCount / closedCount) * 100) : 0
    const overallConversion = totalCount > 0 ? Math.round((wonCount / totalCount) * 100) : 0
    const avgAge = totalCount > 0 ? Math.round(totalAgeDays / totalCount) : 0
    const avgWonDeal = wonCount > 0 ? Math.round(wonValue / wonCount) : 0

    return {
      totalCount,
      wonCount,
      wonValue,
      pendingCount,
      pendingValue,
      lostCount,
      lostValue,
      winRate,
      overallConversion,
      avgAge,
      avgWonDeal,
      staleCount,
    }
  }, [baseFilteredLeads, now])

  // Stage Breakdown for Funnel BarChart
  const stageChartData = useMemo(() => {
    const map = new Map<string, { stage: string; key: string; count: number; value: number; fill: string }>()
    STAGES.forEach((s) => {
      map.set(s, { stage: STAGE_LABELS[s], key: s, count: 0, value: 0, fill: STAGE_COLORS[s] })
    })
    baseFilteredLeads.forEach((l) => {
      const s = (l.stage || 'new').toLowerCase()
      const row = map.get(s) || map.get('new')!
      row.count++
      row.value += getLeadValueLkr(l)
    })
    return Array.from(map.values())
  }, [baseFilteredLeads])

  // Daily Trend Data (Created vs Won)
  const trendChartData = useMemo(() => {
    const map = new Map<string, { date: string; created: number; won: number; value: number }>()
    baseFilteredLeads.forEach((l) => {
      const d = getLeadDate(l)
      if (!d) return
      const key = toLocalISO(d)
      if (!map.has(key)) {
        map.set(key, { date: key, created: 0, won: 0, value: 0 })
      }
      const row = map.get(key)!
      row.created++
      if ((l.stage || '').toLowerCase() === 'won') {
        row.won++
        row.value += getLeadValueLkr(l)
      }
    })
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-30)
  }, [baseFilteredLeads])

  // Source Breakdown
  const sourceChartData = useMemo(() => {
    const map = new Map<string, { name: string; count: number; won: number; value: number }>()
    baseFilteredLeads.forEach((l) => {
      const src = (l.source || 'Unknown').trim() || 'Unknown'
      if (!map.has(src)) map.set(src, { name: src, count: 0, won: 0, value: 0 })
      const row = map.get(src)!
      row.count++
      if ((l.stage || '').toLowerCase() === 'won') {
        row.won++
        row.value += getLeadValueLkr(l)
      }
    })
    return Array.from(map.values()).sort((a, b) => b.count - a.count)
  }, [baseFilteredLeads])

  // User-wise summary
  const userSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        user: string
        total: number
        won: number
        pending: number
        lost: number
        stale: number
        wonValue: number
        pendingValue: number
        totalAge: number
      }
    >()

    baseFilteredLeads.forEach((l) => {
      const owner = resolveUserName(l.assignedTo || l.ownerName)
      if (!map.has(owner)) {
        map.set(owner, {
          user: owner,
          total: 0,
          won: 0,
          pending: 0,
          lost: 0,
          stale: 0,
          wonValue: 0,
          pendingValue: 0,
          totalAge: 0,
        })
      }
      const row = map.get(owner)!
      const val = resolveLeadValueLkr(l)
      const hasSo = Boolean(leadSalesOrderValueMap.get(String(l.id || '').trim())?.hasSalesOrder)
      const stage = (l.stage || 'new').toLowerCase()
      const age = getLeadAgeDays(l, now)
      row.total++
      row.totalAge += age
      if (hasSo) {
        row.wonValue += val
      }
      if (stage === 'won') {
        row.won++
      } else if (stage === 'lost') {
        row.lost++
      } else {
        row.pending++
        row.pendingValue += val
        if (age > 14) row.stale++
      }
    })

    return Array.from(map.values()).sort((a, b) => b.wonValue - a.wonValue || b.total - a.total)
  }, [baseFilteredLeads, now])

  // Aging buckets (for pending leads)
  const agingBuckets = useMemo(() => {
    const buckets: Record<Exclude<AgingBucket, 'all'>, { label: string; count: number; value: number }> = {
      '0-7': { label: '0–7 Days', count: 0, value: 0 },
      '8-14': { label: '8–14 Days', count: 0, value: 0 },
      '15-30': { label: '15–30 Days', count: 0, value: 0 },
      '31-60': { label: '31–60 Days', count: 0, value: 0 },
      '60+': { label: '60+ Days', count: 0, value: 0 },
    }

    baseFilteredLeads.forEach((l) => {
      if (!isPendingStage(l.stage)) return
      const age = getLeadAgeDays(l, now)
      const val = getLeadValueLkr(l)
      if (age <= 7) {
        buckets['0-7'].count++
        buckets['0-7'].value += val
      } else if (age <= 14) {
        buckets['8-14'].count++
        buckets['8-14'].value += val
      } else if (age <= 30) {
        buckets['15-30'].count++
        buckets['15-30'].value += val
      } else if (age <= 60) {
        buckets['31-60'].count++
        buckets['31-60'].value += val
      } else {
        buckets['60+'].count++
        buckets['60+'].value += val
      }
    })

    return buckets
  }, [baseFilteredLeads, now])

  // Final detail list
  const detailLeads = useMemo(() => {
    return baseFilteredLeads
      .filter((l) => {
        const stage = (l.stage || 'new').toLowerCase()
        if (statusFilter === 'won' && stage !== 'won') return false
        if (statusFilter === 'lost' && stage !== 'lost') return false
        if (statusFilter === 'pending' && !isPendingStage(stage)) return false

        if (agingFilter !== 'all') {
          if (!isPendingStage(stage)) return false
          const age = getLeadAgeDays(l, now)
          if (agingFilter === '0-7' && age > 7) return false
          if (agingFilter === '8-14' && (age < 8 || age > 14)) return false
          if (agingFilter === '15-30' && (age < 15 || age > 30)) return false
          if (agingFilter === '31-60' && (age < 31 || age > 60)) return false
          if (agingFilter === '60+' && age <= 60) return false
        }
        return true
      })
      .sort((a, b) => getLeadAgeDays(b, now) - getLeadAgeDays(a, now))
  }, [baseFilteredLeads, statusFilter, agingFilter, now])

  const handleExport = () => {
    const rows = detailLeads.map((l) => {
      const lQuotes = leadQuotesMap.get(l.id) || []
      const quoteStr = lQuotes
        .map((q: any) => `${q.quotationNo || q.docNo || q.id} (${q.status || 'Draft'} - ${Number(q.totalAmount || 0).toLocaleString()})`)
        .join('; ')
      return {
        'Lead Name': l.name || '-',
        Company: l.company || '-',
        Phone: l.phone || '-',
        Email: l.email || '-',
        Owner: l.assignedTo || l.ownerName || 'Unassigned',
        Stage: STAGE_LABELS[(l.stage || 'new').toLowerCase()] || l.stage,
        Quotations: quoteStr || '-',
        Source: l.source || '-',
        Priority: l.priority || '-',
        Value: getLeadValueLkr(l),
        'Created Date': getLeadDate(l) ? formatDate(getLeadDate(l)!.toISOString()) : '-',
        'Age (Days)': getLeadAgeDays(l, now),
      }
    })
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Leads Report')
    XLSX.writeFile(wb, `Leads_Report_${toLocalISO(new Date())}.xlsx`)
  }

  const hasActiveFilters =
    selectedUser !== 'all' ||
    selectedStage !== 'all' ||
    selectedSource !== 'all' ||
    selectedPriority !== 'all' ||
    statusFilter !== 'all' ||
    agingFilter !== 'all' ||
    searchQuery.trim() !== ''

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <GlassCard className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-secondary mr-1">
              <Calendar size={14} className="text-blue-500" />
              <span>Time Range:</span>
            </div>
            {(
              [
                ['all', 'All Time'],
                ['today', 'Today'],
                ['7d', 'Last 7 Days'],
                ['this_month', 'This Month'],
                ['last_month', 'Last Month'],
                ['this_quarter', 'This Quarter'],
                ['this_year', 'This Year'],
                ['custom', 'Custom'],
              ] as [DatePreset, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => handlePresetChange(key)}
                className={`px-2.5 py-1 text-xs rounded-none border transition-colors cursor-pointer ${
                  datePreset === key
                    ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                    : 'bg-surface border-theme-subtle text-secondary hover:text-primary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" icon={Download} onClick={handleExport}>
              Export Excel
            </Button>
            <Button variant="ghost" size="sm" icon={Printer} onClick={() => window.print()}>
              Print
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 mt-3 pt-3 border-t border-theme-subtle">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search lead, company, owner..."
              className="w-full bg-surface2 border border-theme-subtle pl-7 pr-2.5 py-1 text-xs text-primary rounded-none outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-muted">From:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setDatePreset('custom')
                setStartDate(e.target.value)
              }}
              className="bg-surface2 border border-theme-subtle px-2 py-1 text-xs text-primary rounded-none outline-none"
            />
            <span className="text-muted">To:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setDatePreset('custom')
                setEndDate(e.target.value)
              }}
              className="bg-surface2 border border-theme-subtle px-2 py-1 text-xs text-primary rounded-none outline-none"
            />
          </div>

          <select
            value={companyUserFilter !== 'all' ? companyUserFilter : selectedUser}
            onChange={(e) => { setSelectedUser(e.target.value); setCompanyUserFilter(e.target.value); setCompanyPage(1); }}
            className="bg-surface2 border border-theme-subtle px-2.5 py-1 text-xs text-primary rounded-none outline-none"
          >
            <option value="all">All Users</option>
            {uniqueUsers.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>

          <select
            value={selectedStage}
            onChange={(e) => setSelectedStage(e.target.value)}
            className="bg-surface2 border border-theme-subtle px-2.5 py-1 text-xs text-primary rounded-none outline-none"
          >
            <option value="all">All Stages</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABELS[s]}
              </option>
            ))}
          </select>

          <select
            value={selectedSource}
            onChange={(e) => setSelectedSource(e.target.value)}
            className="bg-surface2 border border-theme-subtle px-2.5 py-1 text-xs text-primary rounded-none outline-none"
          >
            <option value="all">All Sources</option>
            {uniqueSources.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>

          <select
            value={selectedPriority}
            onChange={(e) => setSelectedPriority(e.target.value)}
            className="bg-surface2 border border-theme-subtle px-2.5 py-1 text-xs text-primary rounded-none outline-none"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="bg-surface2 border border-theme-subtle px-2.5 py-1 text-xs text-primary rounded-none outline-none"
          >
            <option value="all">All Status ({kpis.totalCount})</option>
            <option value="won">Won ({kpis.wonCount})</option>
            <option value="pending">Pending ({kpis.pendingCount})</option>
            <option value="lost">Lost ({kpis.lostCount})</option>
          </select>

          {hasActiveFilters && (
            <button
              onClick={() => {
                setSelectedUser('all')
                setCompanyUserFilter('all')
                setCompanyPage(1)
                setSelectedStage('all')
                setSelectedSource('all')
                setSelectedPriority('all')
                setStatusFilter('all')
                setAgingFilter('all')
                setSearchQuery('')
              }}
              className="text-xs text-blue-500 hover:underline flex items-center gap-1 cursor-pointer ml-auto"
            >
              <RefreshCw size={12} /> Reset Filters
            </button>
          )}
        </div>
      </GlassCard>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <GlassCard className="p-4 border-l-4 border-l-blue-500">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Total Leads</span>
            <BarChart3 size={15} className="text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-primary mt-1">{kpis.totalCount}</div>
          <div className="text-[11px] text-muted mt-1">Conv: {kpis.overallConversion}% overall</div>
        </GlassCard>

        <GlassCard
          className="p-4 border-l-4 border-l-emerald-500 cursor-pointer hover:bg-surface2/50 transition-colors"
          onClick={() => setStatusFilter(statusFilter === 'won' ? 'all' : 'won')}
        >
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Won Leads</span>
            <Trophy size={15} className="text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-500 mt-1">{kpis.wonCount}</div>
          <div className="text-[11px] font-mono text-secondary mt-1">
            {formatCurrency(kpis.wonValue, false, currency)}
          </div>
        </GlassCard>

        <GlassCard
          className="p-4 border-l-4 border-l-amber-500 cursor-pointer hover:bg-surface2/50 transition-colors"
          onClick={() => setStatusFilter(statusFilter === 'pending' ? 'all' : 'pending')}
        >
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Pending / Active</span>
            <Clock size={15} className="text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-amber-500 mt-1">{kpis.pendingCount}</div>
          <div className="text-[11px] font-mono text-secondary mt-1">
            {formatCurrency(kpis.pendingValue, false, currency)}
          </div>
        </GlassCard>

        <GlassCard
          className="p-4 border-l-4 border-l-rose-500 cursor-pointer hover:bg-surface2/50 transition-colors"
          onClick={() => setStatusFilter(statusFilter === 'lost' ? 'all' : 'lost')}
        >
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Lost Leads</span>
            <XCircle size={15} className="text-rose-500" />
          </div>
          <div className="text-2xl font-bold text-rose-500 mt-1">{kpis.lostCount}</div>
          <div className="text-[11px] font-mono text-secondary mt-1">
            Win Rate: {kpis.winRate}%
          </div>
        </GlassCard>

        <GlassCard className="p-4 border-l-4 border-l-indigo-500">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Avg Won Deal</span>
            <Target size={15} className="text-indigo-500" />
          </div>
          <div className="text-lg font-bold font-mono text-primary mt-1">
            {formatCurrency(kpis.avgWonDeal, true, currency)}
          </div>
          <div className="text-[11px] text-muted mt-1">Per won lead</div>
        </GlassCard>

        <GlassCard
          className="p-4 border-l-4 border-l-orange-500 cursor-pointer hover:bg-surface2/50 transition-colors"
          onClick={() => setAgingFilter(agingFilter === '15-30' ? 'all' : '15-30')}
        >
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Stale (&gt;14d)</span>
            <AlertTriangle size={15} className="text-orange-500" />
          </div>
          <div className="text-2xl font-bold text-orange-500 mt-1">{kpis.staleCount}</div>
          <div className="text-[11px] text-muted mt-1">Avg Age: {kpis.avgAge}d</div>
        </GlassCard>
      </div>

      {/* Charts Row: Stage Funnel + Daily Trend + Lead Sources */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Stage Funnel */}
        <GlassCard className="p-4">
          <h3 className="text-sm font-bold text-primary flex items-center gap-2 mb-3">
            <Layers size={15} className="text-blue-500" />
            Pipeline Stage Breakdown
          </h3>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stageChartData} margin={{ top: 5, right: 10, left: -15, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 11 }}
                  formatter={(value: any, name: any) =>
                    name === 'value' ? [formatCurrency(Number(value), false, currency), 'Value'] : [value, 'Leads']
                  }
                />
                <Bar dataKey="count" name="Leads" radius={[2, 2, 0, 0]}>
                  {stageChartData.map((entry) => (
                    <Cell key={entry.key} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        {/* Daily Trend */}
        <GlassCard className="p-4">
          <h3 className="text-sm font-bold text-primary flex items-center gap-2 mb-3">
            <TrendingUp size={15} className="text-emerald-500" />
            Daily Lead Trend (Created vs Won)
          </h3>
          <div className="h-[220px]">
            {trendChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-muted">No trend data in range</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendChartData} margin={{ top: 5, right: 10, left: -15, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={(v) => String(v).slice(5)} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 11 }} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Area type="monotone" dataKey="created" name="Created" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.2} />
                  <Area type="monotone" dataKey="won" name="Won" stroke="#10b981" fill="#10b981" fillOpacity={0.3} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </GlassCard>

        {/* Source Breakdown */}
        <GlassCard className="p-4">
          <h3 className="text-sm font-bold text-primary flex items-center gap-2 mb-3">
            <Flame size={15} className="text-purple-500" />
            Lead Sources
          </h3>
          <div className="h-[220px] flex items-center">
            {sourceChartData.length === 0 ? (
              <div className="w-full text-center text-xs text-muted">No source data</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={sourceChartData}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={75}
                    paddingAngle={2}
                  >
                    {sourceChartData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 11 }} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </GlassCard>
      </div>

      {/* User-wise Summary & Aging Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* User-wise Summary */}
        <GlassCard className="p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-primary flex items-center gap-2">
              <Users size={16} className="text-blue-500" />
              User-wise Performance Summary
            </h3>
            <span className="text-xs text-muted">{userSummary.length} users (click row to filter)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-theme-subtle text-muted text-left">
                  <th className="py-2 pr-3 font-semibold">User</th>
                  <th className="py-2 px-2 text-right font-semibold">Total</th>
                  <th className="py-2 px-2 text-right font-semibold text-emerald-500">Won</th>
                  <th className="py-2 px-2 text-right font-semibold text-amber-500">Pending</th>
                  <th className="py-2 px-2 text-right font-semibold text-rose-500">Lost</th>
                  <th className="py-2 px-2 text-right font-semibold text-orange-500">Stale</th>
                  <th className="py-2 px-2 text-right font-semibold">Win %</th>
                  <th className="py-2 pl-2 text-right font-semibold">Pending Value</th>
                  <th className="py-2 pl-2 text-right font-semibold">Won Value</th>
                  <th className="py-2 pl-2 text-right font-semibold">Avg Age</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-theme-subtle/50">
                {userSummary.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-6 text-center text-muted">
                      No leads found for the selected filters.
                    </td>
                  </tr>
                ) : (
                  userSummary.map((row) => {
                    const closed = row.won + row.lost
                    const rate = closed > 0 ? Math.round((row.won / closed) * 100) : 0
                    const avg = row.total > 0 ? Math.round(row.totalAge / row.total) : 0
                    return (
                      <tr
                        key={row.user}
                        onClick={() => setSelectedUser(selectedUser === row.user ? 'all' : row.user)}
                        className={`hover:bg-surface2/60 cursor-pointer transition-colors ${
                          selectedUser === row.user ? 'bg-blue-500/10' : ''
                        }`}
                      >
                        <td className="py-2 pr-3 font-medium text-primary">{row.user}</td>
                        <td className="py-2 px-2 text-right font-mono">{row.total}</td>
                        <td className="py-2 px-2 text-right font-mono text-emerald-500 font-semibold">{row.won}</td>
                        <td className="py-2 px-2 text-right font-mono text-amber-500 font-semibold">{row.pending}</td>
                        <td className="py-2 px-2 text-right font-mono text-rose-500">{row.lost}</td>
                        <td className="py-2 px-2 text-right font-mono text-orange-500">{row.stale}</td>
                        <td className="py-2 px-2 text-right font-mono">{rate}%</td>
                        <td className="py-2 pl-2 text-right font-mono text-secondary">
                          {formatCurrency(row.pendingValue, false, currency)}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono font-semibold text-primary">
                          {formatCurrency(row.wonValue, false, currency)}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono text-muted">{avg}d</td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </GlassCard>

        {/* Pending Leads Aging */}
        <GlassCard className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-primary flex items-center gap-2">
              <Clock size={16} className="text-amber-500" />
              Pending Leads Aging
            </h3>
            {agingFilter !== 'all' && (
              <button
                onClick={() => setAgingFilter('all')}
                className="text-[11px] text-blue-500 hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <div className="space-y-2.5">
            {(Object.keys(agingBuckets) as Exclude<AgingBucket, 'all'>[]).map((key) => {
              const b = agingBuckets[key]
              const pct = kpis.pendingCount > 0 ? Math.round((b.count / kpis.pendingCount) * 100) : 0
              const isSelected = agingFilter === key
              return (
                <div
                  key={key}
                  onClick={() => setAgingFilter(isSelected ? 'all' : key)}
                  className={`p-2.5 border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-theme-subtle hover:bg-surface2/50'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-primary">{b.label}</span>
                    <span className="font-mono text-secondary">
                      {b.count} leads ({pct}%) · {formatCurrency(b.value, false, currency)}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-surface2 overflow-hidden">
                    <div
                      className={`h-full ${
                        key === '60+'
                          ? 'bg-rose-500'
                          : key === '31-60'
                          ? 'bg-orange-500'
                          : key === '15-30'
                          ? 'bg-amber-500'
                          : 'bg-blue-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </GlassCard>
      </div>

      {/* Company-wise Quoted Leads & Quotations (No Sales Order) — CRM Manager Follow-up Hub */}
      <GlassCard className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-primary flex items-center gap-2">
              <Building2 size={16} className="text-blue-500" />
              Company-wise Quoted Leads &amp; Quotations (No SO) ({companyWiseUnconverted.length} Companies)
            </h3>
            <p className="text-[11px] text-muted mt-0.5">
              Open quotations without a Sales Order, grouped by company with creator/owner, quotation preview &amp; quick follow-up scheduling.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="text"
                value={companySearch}
                onChange={(e) => setCompanySearch(e.target.value)}
                placeholder="Search company, user, quote..."
                className="bg-surface2 border border-theme-subtle pl-7 pr-2.5 py-1 text-xs text-primary rounded-none outline-none w-48"
              />
            </div>

            <select
              value={companyUserFilter}
              onChange={(e) => {
                setCompanyUserFilter(e.target.value)
                setCompanyPage(1)
              }}
              className="bg-surface2 border border-theme-subtle px-2.5 py-1 text-xs text-primary rounded-none outline-none"
              title="Filter by Salesperson / Lead Creator"
            >
              <option value="all">All Users (Creators)</option>
              {uniqueUsers.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>

            <select
              value={companyFollowupFilter}
              onChange={(e) => {
                setCompanyFollowupFilter(e.target.value as any)
                setCompanyPage(1)
              }}
              className="bg-surface2 border border-theme-subtle px-2.5 py-1 text-xs text-primary rounded-none outline-none"
              title="Filter by Follow-up Status / Round"
            >
              <option value="all">All Follow-up Status</option>
              <option value="followed_up">Followed-up Only</option>
              <option value="not_followed_up">Not Followed-up</option>
              <option value="pending_only">Scheduled Only (0 Contacted)</option>
              <option value="round_1">1st Round Follow-up (1 Contacted)</option>
              <option value="round_2">2nd Round Follow-up (2 Contacted)</option>
              <option value="round_3">3rd Round Follow-up (3 Contacted)</option>
              <option value="round_3_plus">3rd+ Round Follow-up (4+ Contacted)</option>
            </select>
          </div>
        </div>

        {companyWiseUnconverted.length === 0 ? (
          <div className="py-10 text-center text-xs text-muted border border-dashed border-theme-subtle rounded-lg">
            No open quotations without a Sales Order match the current filters.
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Sortable Column Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-3.5 py-2 bg-surface border border-theme-subtle rounded-md text-[10px] font-bold uppercase tracking-wider text-muted">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => {
                    if (companySortKey === 'company') setCompanySortDir(d => d === 'asc' ? 'desc' : 'asc')
                    else { setCompanySortKey('company'); setCompanySortDir('asc') }
                  }}
                  className={`flex items-center gap-1 hover:text-primary cursor-pointer ${companySortKey === 'company' ? 'text-blue-500' : ''}`}
                >
                  <span>Company</span>
                  {companySortKey === 'company' && <span>{companySortDir === 'asc' ? '↑' : '↓'}</span>}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (companySortKey === 'quotes') setCompanySortDir(d => d === 'asc' ? 'desc' : 'asc')
                    else { setCompanySortKey('quotes'); setCompanySortDir('desc') }
                  }}
                  className={`flex items-center gap-1 hover:text-primary cursor-pointer ${companySortKey === 'quotes' ? 'text-blue-500' : ''}`}
                >
                  <span>Quotes</span>
                  {companySortKey === 'quotes' && <span>{companySortDir === 'asc' ? '↑' : '↓'}</span>}
                </button>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (companySortKey === 'value') setCompanySortDir(d => d === 'asc' ? 'desc' : 'asc')
                    else { setCompanySortKey('value'); setCompanySortDir('desc') }
                  }}
                  className={`flex items-center gap-1 hover:text-primary cursor-pointer ${companySortKey === 'value' ? 'text-blue-500' : ''}`}
                >
                  <span>Total Value</span>
                  {companySortKey === 'value' && <span>{companySortDir === 'asc' ? '↑' : '↓'}</span>}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (companySortKey === 'aging') setCompanySortDir(d => d === 'asc' ? 'desc' : 'asc')
                    else { setCompanySortKey('aging'); setCompanySortDir('desc') }
                  }}
                  className={`flex items-center gap-1 hover:text-primary cursor-pointer min-w-[68px] justify-end ${companySortKey === 'aging' ? 'text-amber-500 font-black' : ''}`}
                  title="Click to sort by Aging"
                >
                  <span>Aging</span>
                  <span>{companySortKey === 'aging' ? (companySortDir === 'asc' ? '↑' : '↓') : '↕'}</span>
                </button>
                <span className="min-w-[92px] text-right">Action</span>
              </div>
            </div>

            {companyWiseUnconverted.slice((companyPage - 1) * companyPageSize, companyPage * companyPageSize).map((group) => {
              const isExpanded = expandedCompanies[group.key] !== false;
              const primaryQuote = group.quotations[0];

              return (
                <div key={group.key} className="border border-theme-subtle bg-surface2/40 rounded-lg overflow-hidden">
                  {/* Company Header */}
                  <div
                    onClick={() =>
                      setExpandedCompanies((prev) => ({
                        ...prev,
                        [group.key]: !isExpanded,
                      }))
                    }
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-surface2/70 hover:bg-surface2 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isExpanded ? (
                        <ChevronDown size={14} className="text-muted shrink-0" />
                      ) : (
                        <ChevronRight size={14} className="text-muted shrink-0" />
                      )}
                      <Building2 size={14} className="text-blue-500 shrink-0" />
                      <span className="font-bold text-xs text-primary truncate">{group.company}</span>
                      <span className="text-[10px] px-1.5 py-0.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 font-semibold">
                        {group.quotations.length} Quote{group.quotations.length !== 1 ? 's' : ''}
                      </span>
                      {group.pendingFollowups > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-semibold">
                          {group.pendingFollowups} Scheduled
                        </span>
                      )}
                      <div className="hidden md:flex items-center gap-1 ml-1">
                        {group.ownersList.map((owner) => (
                          <span
                            key={owner}
                            className="text-[10px] px-1.5 py-0.5 bg-surface border border-theme-subtle text-secondary font-medium"
                            title={`Added / Owned by ${owner}`}
                          >
                            {owner}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <div className="text-right">
                        <span className="text-xs font-mono font-bold text-primary">
                          {formatCurrency(group.totalValue, false, currency)}
                        </span>
                        <span
                          className={`ml-2 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                            group.maxAgeDays > 30
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : group.maxAgeDays > 14
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-surface text-muted'
                          }`}
                        >
                          {group.maxAgeDays}d old
                        </span>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        icon={BellPlus}
                        className="h-7 text-[11px] px-2.5 text-blue-600 dark:text-blue-400 border-blue-500/30 hover:bg-blue-500/10"
                        onClick={() => {
                          const targetLeadId = primaryQuote?.leadId;
                          const targetCustId = group.customerId || primaryQuote?.customerId;
                          const defaultOwner = group.ownersList[0] || user?.name || '';
                          setUserSearch(defaultOwner);
                          setShowUserDropdown(false);
                          setFollowupTarget({
                            label: group.company,
                            relatedType: primaryQuote ? 'Quotation' : (targetLeadId ? 'Lead' : 'Customer'),
                            relatedId: primaryQuote?.id || targetLeadId || targetCustId || group.company,
                            leadId: targetLeadId,
                            customerId: targetCustId,
                            company: group.company,
                            assignedTo: defaultOwner,
                          });
                          setFollowupForm({
                            title: `Follow up: ${group.company} (${group.quotations.length} quote${group.quotations.length !== 1 ? 's' : ''})`,
                            type: 'Call',
                            dueDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
                            priority: group.maxAgeDays > 30 ? 'high' : 'medium',
                            assignedTo: defaultOwner,
                            notes: `Company: ${group.company} | Owners: ${group.ownersList.join(', ')} | Quoted, No Sales Order yet`,
                            outcome: '',
                            scheduleNext: true,
                            nextTitle: `Next Follow-up: ${group.company}`,
                            nextType: 'Call',
                            nextDueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
                            nextPriority: group.maxAgeDays > 30 ? 'high' : 'medium',
                            nextAssignedTo: defaultOwner,
                            nextNotes: '',
                          });
                        }}
                      >
                        + Follow-up
                      </Button>
                    </div>
                  </div>

                  {/* Expanded Details: Quotations under this Company */}
                  {isExpanded && (
                    <div className="divide-y divide-theme-subtle/50 bg-surface/60 text-xs">
                      {group.quotations.map((q: any) => (
                        <div key={`quote-${q.id}`} className="px-4 py-2 hover:bg-surface2/40">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`text-[9.5px] font-bold uppercase px-1.5 py-0.5 border shrink-0 ${
                                  q.quoteKind === 'Product'
                                    ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/25'
                                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25'
                                }`}
                              >
                                {q.quoteKind || 'Custom'}
                              </span>
                              <button
                                type="button"
                                onClick={() => setPreviewQuote(q)}
                                className="font-mono font-bold text-primary hover:text-blue-500 underline decoration-dotted underline-offset-2"
                                title="Click to preview quotation"
                              >
                                {q.quoNo}
                              </button>
                              {q.contactDisplay && (
                                <span className="text-secondary truncate">{q.contactDisplay}</span>
                              )}
                              <Badge className="rounded-none text-[10px] uppercase bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25">
                                {q.status || 'Draft'}
                              </Badge>
                              <span className="text-[10.5px] text-muted">
                                By: <strong className="text-secondary">{q.owner}</strong>
                              </span>
                              {q.followupsHistory?.length > 0 && (
                                <span className="text-[10px] px-1.5 py-0.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 font-semibold">
                                  {q.followupsHistory.length} follow-up{q.followupsHistory.length > 1 ? 's' : ''}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-primary font-semibold">
                                {formatCurrency(q.amt, false, q.quoteCurrency)}
                              </span>
                              <span
                                className={`text-[10.5px] font-mono font-bold px-1.5 py-0.5 rounded min-w-[44px] text-center ${
                                  q.ageDays > 30
                                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                    : q.ageDays > 14
                                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                    : 'bg-surface2 text-muted'
                                }`}
                                title={`Quotation age: ${q.ageDays} days`}
                              >
                                {q.ageDays}d
                              </span>
                              <Button
                                size="sm"
                                variant="ghost"
                                icon={Eye}
                                className="h-6 text-[10.5px] px-2 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10"
                                onClick={() => setPreviewQuote(q)}
                                title="Preview Quotation"
                              >
                                Preview
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                icon={MessageSquare}
                                className="h-6 text-[10.5px] px-2 text-amber-600 dark:text-amber-400 border-amber-500/35 hover:bg-amber-500/10 font-semibold"
                                onClick={() => {
                                  const activePending = (q.followupsHistory || []).find((f: any) => {
                                    const fst = String(f.status || 'pending').toLowerCase();
                                    return fst !== 'done' && fst !== 'completed' && fst !== 'cancelled';
                                  });
                                  const defaultUser = activePending?.assignedTo ? resolveUserName(activePending.assignedTo) : (q.owner || user?.name || '');
                                  setUserSearch(defaultUser);
                                  setShowUserDropdown(false);
                                  setFollowupTarget({
                                    label: `${q.quoNo} (${group.company})`,
                                    relatedType: 'Quotation',
                                    relatedId: q.id,
                                    leadId: q.leadId || undefined,
                                    customerId: q.customerId || undefined,
                                    company: group.company,
                                    assignedTo: defaultUser,
                                    activePendingFollowup: activePending || undefined,
                                  });
                                  setFollowupForm({
                                    title: activePending?.subject || `Follow up: ${q.quoNo} (${group.company})`,
                                    type: activePending?.type || 'Call',
                                    dueDate: new Date().toISOString().slice(0, 10),
                                    priority: q.ageDays > 30 ? 'high' : 'medium',
                                    assignedTo: defaultUser,
                                    notes: `Quotation ${q.quoNo} without SO (${q.ageDays} days old) - ${formatCurrency(q.amt, false, q.quoteCurrency)}`,
                                    outcome: '',
                                    scheduleNext: true,
                                    nextTitle: `Next Follow-up: ${q.quoNo} (${group.company})`,
                                    nextType: 'Call',
                                    nextDueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
                                    nextPriority: q.ageDays > 30 ? 'high' : 'medium',
                                    nextAssignedTo: defaultUser,
                                    nextNotes: '',
                                  });
                                }}
                              >
                                Follow-up
                              </Button>
                            </div>
                          </div>

                          {q.followupsHistory && q.followupsHistory.length > 0 && (() => {
                            const fList = q.followupsHistory as any[];
                            const idSet = new Set(fList.map((f: any) => String(f.id)));
                            const childrenMap = new Map<string, any[]>();
                            fList.forEach((f: any) => {
                              const pId = f.parentFollowupId ? String(f.parentFollowupId) : '';
                              if (pId && idSet.has(pId)) {
                                if (!childrenMap.has(pId)) childrenMap.set(pId, []);
                                childrenMap.get(pId)!.push(f);
                              }
                            });
                            const rootNodes = fList.filter((f: any) => !f.parentFollowupId || !idSet.has(String(f.parentFollowupId)));

                            const renderFollowupFlowNode = (fh: any, depth = 0, stepNum = 1): React.ReactNode => {
                              const fSt = String(fh.status || 'pending').toLowerCase();
                              const isDone = fSt === 'done' || fSt === 'completed';
                              const dueStr = String(fh.dueDate || '').slice(0, 10);
                              const isOverdue = !isDone && fSt !== 'cancelled' && dueStr && dueStr < toLocalISO(new Date());
                              const childNodes = childrenMap.get(String(fh.id)) || [];

                              return (
                                <div
                                  key={fh.id || `${depth}-${stepNum}`}
                                  className={depth > 0 ? 'ml-5 pl-3 border-l-2 border-rex-500/45 mt-1' : 'mt-1 first:mt-0'}
                                >
                                  <div
                                    className={`flex flex-wrap items-center justify-between gap-2 text-[10.5px] py-1 px-2 border ${
                                      isOverdue
                                        ? 'bg-rose-500/5 border-rose-500/35'
                                        : isDone
                                        ? 'bg-emerald-500/5 border-emerald-500/25'
                                        : 'bg-surface2/60 border-theme-subtle/60'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 flex-1">
                                      <span className="font-mono text-[9.5px] font-bold text-muted">
                                        {depth > 0 ? `↳ Next #${depth + 1}` : `Step #${stepNum}`}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.2 text-[9.5px] font-bold uppercase border ${
                                          isDone
                                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                            : isOverdue
                                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                        }`}
                                      >
                                        {isDone ? 'Done' : isOverdue ? 'Overdue' : fh.status || 'Pending'}
                                      </span>
                                      <span className="font-semibold text-primary truncate max-w-[260px]">
                                        {fh.subject || 'Follow-up'}
                                      </span>
                                      {fh.dueDate && (
                                        <span className="text-muted font-mono">
                                          Due: {formatDate(fh.dueDate)}
                                        </span>
                                      )}
                                      {fh.assignedTo && (
                                        <span className="text-secondary">• {resolveUserName(fh.assignedTo)}</span>
                                      )}
                                      {fh.outcome && (
                                        <span className="text-emerald-700 dark:text-emerald-300 font-medium bg-emerald-500/10 px-1.5 py-0.2 border border-emerald-500/20">
                                          Result: {fh.outcome}
                                        </span>
                                      )}
                                    </div>
                                    {!isDone && fSt !== 'cancelled' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const defaultUser = fh.assignedTo ? resolveUserName(fh.assignedTo) : (q.owner || user?.name || '');
                                          setUserSearch(defaultUser);
                                          setShowUserDropdown(false);
                                          setFollowupTarget({
                                            label: `${q.quoNo} (${group.company})`,
                                            relatedType: 'Quotation',
                                            relatedId: q.id,
                                            leadId: q.leadId || undefined,
                                            customerId: q.customerId || undefined,
                                            company: group.company,
                                            assignedTo: defaultUser,
                                            activePendingFollowup: fh,
                                          });
                                          setFollowupForm({
                                            title: fh.subject || `Follow up: ${q.quoNo} (${group.company})`,
                                            type: fh.type || 'Call',
                                            dueDate: new Date().toISOString().slice(0, 10),
                                            priority: q.ageDays > 30 ? 'high' : 'medium',
                                            assignedTo: defaultUser,
                                            notes: fh.notes || '',
                                            outcome: '',
                                            scheduleNext: true,
                                            nextTitle: `Next Follow-up: ${q.quoNo} (${group.company})`,
                                            nextType: fh.type || 'Call',
                                            nextDueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
                                            nextPriority: fh.priority || (q.ageDays > 30 ? 'high' : 'medium'),
                                            nextAssignedTo: defaultUser,
                                            nextNotes: '',
                                          });
                                        }}
                                        className="text-[10px] font-bold px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer"
                                      >
                                        + Result / Next
                                      </button>
                                    )}
                                  </div>
                                  {childNodes.length > 0 && (
                                    <div>
                                      {childNodes.map((c: any) => renderFollowupFlowNode(c, depth + 1, stepNum + 1))}
                                    </div>
                                  )}
                                </div>
                              );
                            };

                            return (
                              <div className="mt-2 ml-3 pl-3 border-l-2 border-emerald-500/35 space-y-1">
                                {rootNodes.map((fh: any, fIdx: number) => renderFollowupFlowNode(fh, 0, fIdx + 1))}
                              </div>
                            );
                          })()}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <div className="pt-3 border-t border-theme-subtle">
              <Pagination
                currentPage={companyPage}
                totalItems={companyWiseUnconverted.length}
                pageSize={companyPageSize}
                onPageChange={setCompanyPage}
                onPageSizeChange={(sz) => {
                  setCompanyPageSize(sz)
                  setCompanyPage(1)
                }}
                pageSizeOptions={[15, 25, 50, 100]}
                itemLabel="companies"
              />
            </div>
          </div>
        )}
      </GlassCard>

      {/* Quotation Quick Preview Modal */}
      {previewQuote && (() => {
        let parsed: any = {}
        try {
          parsed = typeof previewQuote.data === 'string' ? JSON.parse(previewQuote.data || '{}') : (previewQuote.data || previewQuote)
        } catch {
          parsed = previewQuote
        }
        parsed = { ...parsed }
        parsed.quotationNo = parsed.quotationNo || previewQuote.quotationNo || previewQuote.quoNo || previewQuote.id
        parsed.status = previewQuote.status || parsed.status
        const matchedLead = previewQuote.matchedLead || leads.find((l: any) => l.id === previewQuote.leadId) || null
        const qNo = parsed.quotationNo

        return (
          <Modal
            isOpen={Boolean(previewQuote)}
            onClose={() => setPreviewQuote(null)}
            title={`Quotation Preview — ${qNo}`}
            size="2xl"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-theme-subtle">
                <div className="text-xs text-muted">
                  Company: <strong className="text-primary">{previewQuote.customerDisplay || matchedLead?.company || parsed.customerCompany || '-'}</strong>
                  {previewQuote.owner && (
                    <span className="ml-3">By: <strong className="text-secondary">{previewQuote.owner}</strong></span>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  icon={BellPlus}
                  onClick={() => {
                    const companyName = previewQuote.customerDisplay || matchedLead?.company || parsed.customerCompany || 'Customer'
                    const owner = previewQuote.owner || matchedLead?.assignedTo || user?.name || ''
                    const activePending = (previewQuote.followupsHistory || []).find((f: any) => {
                      const fst = String(f.status || 'pending').toLowerCase()
                      return fst !== 'done' && fst !== 'completed' && fst !== 'cancelled'
                    })
                    const defaultUser = activePending?.assignedTo ? resolveUserName(activePending.assignedTo) : owner
                    setUserSearch(defaultUser)
                    setShowUserDropdown(false)
                    setFollowupTarget({
                      label: `${qNo} (${companyName})`,
                      relatedType: 'Quotation',
                      relatedId: previewQuote.id,
                      leadId: previewQuote.leadId || undefined,
                      customerId: previewQuote.customerId || undefined,
                      company: companyName,
                      assignedTo: defaultUser,
                      activePendingFollowup: activePending || undefined,
                    })
                    setFollowupForm({
                      title: activePending?.subject || `Follow up: ${qNo} (${companyName})`,
                      type: activePending?.type || 'Call',
                      dueDate: new Date().toISOString().slice(0, 10),
                      priority: (previewQuote.ageDays || 0) > 30 ? 'high' : 'medium',
                      assignedTo: defaultUser,
                      notes: `Quotation ${qNo} (${previewQuote.ageDays || 0} days old)`,
                      outcome: '',
                      scheduleNext: true,
                      nextTitle: `Next Follow-up: ${qNo} (${companyName})`,
                      nextType: 'Call',
                      nextDueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
                      nextPriority: (previewQuote.ageDays || 0) > 30 ? 'high' : 'medium',
                      nextAssignedTo: defaultUser,
                      nextNotes: '',
                    })
                  }}
                >
                  Follow-up
                </Button>
              </div>
              <div className="max-h-[75vh] overflow-y-auto bg-white text-black p-4 rounded border border-theme-subtle">
                <QuotationPrintView
                  data={parsed}
                  type={previewQuote.type || 'main'}
                  lead={matchedLead}
                  settings={settings}
                />
              </div>
            </div>
          </Modal>
        )
      })()}

      {/* Follow-up Result & Next Schedule Modal */}
      {followupTarget && (
        <Modal
          isOpen={Boolean(followupTarget)}
          onClose={() => {
            setFollowupTarget(null)
            setShowUserDropdown(false)
          }}
          title={`Follow-up & Result — ${followupTarget.label}`}
          size="xl"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const hasOutcome = Boolean(followupForm.outcome.trim())
              if (!hasOutcome && !followupForm.scheduleNext) {
                toast('Please enter a Follow-up Result or enable Schedule Next Follow-up.', 'warning')
                return
              }
              setSavingFollowup(true)
              try {
                let parentId: string | undefined = followupTarget.activePendingFollowup?.id
                const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ')

                if (followupTarget.activePendingFollowup && (hasOutcome || !followupForm.scheduleNext)) {
                  await updateFollowup(followupTarget.activePendingFollowup.id, {
                    status: 'done',
                    outcome: followupForm.outcome.trim() || 'Follow-up completed',
                    completedAt: nowIso,
                    assignedTo: followupForm.assignedTo || followupTarget.assignedTo || undefined,
                  })
                } else if (!followupTarget.activePendingFollowup && hasOutcome) {
                  const doneId = `FU-${Date.now().toString().slice(-6)}`
                  await createFollowup({
                    id: doneId,
                    subject: followupForm.title || `Follow up: ${followupTarget.label}`,
                    relatedName: followupTarget.label,
                    type: followupForm.type,
                    dueDate: followupForm.dueDate || toLocalISO(new Date()),
                    priority: followupForm.priority,
                    assignedTo: followupForm.assignedTo || followupTarget.assignedTo || undefined,
                    notes: followupForm.notes,
                    outcome: followupForm.outcome.trim(),
                    completedAt: nowIso,
                    status: 'done',
                    relatedType: followupTarget.relatedType,
                    relatedId: followupTarget.relatedId,
                    customerId: followupTarget.customerId || undefined,
                    leadId: followupTarget.leadId || undefined,
                  })
                  parentId = doneId
                }

                if (followupForm.scheduleNext) {
                  const nextId = `FU-${(Date.now() + 1).toString().slice(-6)}`
                  await createFollowup({
                    id: nextId,
                    subject: followupForm.nextTitle.trim() || `Next Follow-up: ${followupTarget.label}`,
                    relatedName: followupTarget.label,
                    type: followupForm.nextType || followupForm.type,
                    dueDate: followupForm.nextDueDate,
                    priority: followupForm.nextPriority || followupForm.priority,
                    assignedTo: followupForm.assignedTo || followupForm.nextAssignedTo || followupTarget.assignedTo || undefined,
                    notes: followupForm.nextNotes.trim()
                      || (hasOutcome ? `Previous result: ${followupForm.outcome.trim()}` : followupForm.notes),
                    status: 'Pending',
                    relatedType: followupTarget.relatedType,
                    relatedId: followupTarget.relatedId,
                    customerId: followupTarget.customerId || undefined,
                    leadId: followupTarget.leadId || undefined,
                    parentFollowupId: parentId || undefined,
                  })
                }

                invalidateDataCache('followups')
                refetchFollowups?.()
                toast(
                  hasOutcome && followupForm.scheduleNext
                    ? 'Follow-up result saved & next follow-up scheduled!'
                    : hasOutcome
                    ? 'Follow-up result recorded!'
                    : `Next follow-up scheduled for ${followupTarget.label}!`,
                  'success'
                )
                setFollowupTarget(null)
              } catch (err: any) {
                toast(err?.message || 'Failed to save follow-up', 'error')
              } finally {
                setSavingFollowup(false)
              }
            }}
            className="space-y-4 p-2 text-xs"
          >
            {/* Section 1: Record Follow-up Result */}
            <div className="p-3 bg-emerald-500/5 border border-emerald-500/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <CheckCircle2 size={14} />
                  <span>
                    {followupTarget.activePendingFollowup
                      ? `Complete Pending Follow-up & Record Result`
                      : `Record Follow-up Result / Interaction`}
                  </span>
                </div>
                {followupTarget.activePendingFollowup && (
                  <span className="text-[10.5px] font-mono px-2 py-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    Active: {followupTarget.activePendingFollowup.subject} (Due {formatDate(followupTarget.activePendingFollowup.dueDate)})
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-secondary mb-1">Contact Method</label>
                  <select
                    value={followupForm.type}
                    onChange={e => setFollowupForm({ ...followupForm, type: e.target.value })}
                    className="w-full input-base py-1.5"
                  >
                    <option value="Call">Call</option>
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Email">Email</option>
                    <option value="Meeting">Meeting</option>
                  </select>
                </div>
                <div className="sm:col-span-2 relative">
                  <label className="block font-semibold text-secondary mb-1">Handled / Assigned User (Autocomplete)</label>
                  <div className="relative">
                    <input
                      type="text"
                      value={userSearch}
                      onFocus={() => setShowUserDropdown(true)}
                      onBlur={() => setTimeout(() => setShowUserDropdown(false), 180)}
                      onChange={(e) => {
                        const val = e.target.value
                        setUserSearch(val)
                        setFollowupForm({ ...followupForm, assignedTo: val, nextAssignedTo: val })
                        setShowUserDropdown(true)
                      }}
                      placeholder="Type user name..."
                      className="w-full input-base py-1.5 pr-7"
                      autoComplete="off"
                    />
                    {userSearch && (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault()
                          setUserSearch('')
                          setFollowupForm({ ...followupForm, assignedTo: '', nextAssignedTo: '' })
                          setShowUserDropdown(true)
                        }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-primary text-xs px-1"
                        title="Clear user"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  {showUserDropdown && (() => {
                    const q = userSearch.trim().toLowerCase()
                    const matches = crmSalesUsers.filter((u) =>
                      !q || u.name.toLowerCase().includes(q) || (u.roleLabel || '').toLowerCase().includes(q)
                    )
                    return (
                      <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-surface border border-theme-subtle shadow-lg max-h-48 overflow-y-auto divide-y divide-theme-subtle/50">
                        {matches.length === 0 ? (
                          <div className="px-3 py-2 text-[11px] text-muted">No matching user</div>
                        ) : (
                          matches.map((u) => (
                            <button
                              key={u.name}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault()
                                setUserSearch(u.name)
                                setFollowupForm({ ...followupForm, assignedTo: u.name, nextAssignedTo: u.name })
                                setShowUserDropdown(false)
                              }}
                              className={`w-full text-left px-3 py-2 hover:bg-surface2 flex items-center justify-between gap-2 text-xs ${
                                followupForm.assignedTo === u.name ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 font-semibold' : 'text-primary'
                              }`}
                            >
                              <span className="truncate">{u.name}</span>
                              {u.roleLabel && (
                                <span className="text-[10px] text-muted shrink-0">{u.roleLabel}</span>
                              )}
                            </button>
                          ))
                        )}
                      </div>
                    )
                  })()}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-secondary mb-1">
                  Follow-up Result / Outcome
                </label>
                <textarea
                  rows={2}
                  value={followupForm.outcome}
                  onChange={e => setFollowupForm({ ...followupForm, outcome: e.target.value })}
                  placeholder="e.g. Spoke with Mr. Kamal — requested revised price / will confirm PO on Monday..."
                  className="w-full input-base"
                />
              </div>
            </div>

            {/* Section 2: Schedule Next Follow-up */}
            <div className="p-3 bg-surface2/40 border border-theme-subtle space-y-3">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={followupForm.scheduleNext}
                  onChange={e => setFollowupForm({ ...followupForm, scheduleNext: e.target.checked })}
                  className="w-4 h-4 accent-rex-600 cursor-pointer"
                />
                <span className="font-bold text-primary uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <RotateCw size={13} className="text-amber-500" />
                  Schedule Next Follow-up (Chained in Flow)
                </span>
              </label>

              {followupForm.scheduleNext && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block font-semibold text-secondary mb-1">Next Follow-up Title *</label>
                    <input
                      required={followupForm.scheduleNext}
                      value={followupForm.nextTitle}
                      onChange={e => setFollowupForm({ ...followupForm, nextTitle: e.target.value })}
                      className="w-full input-base py-1.5"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-secondary mb-1">Next Method</label>
                      <select
                        value={followupForm.nextType}
                        onChange={e => setFollowupForm({ ...followupForm, nextType: e.target.value })}
                        className="w-full input-base py-1.5"
                      >
                        <option value="Call">Call</option>
                        <option value="WhatsApp">WhatsApp</option>
                        <option value="Email">Email</option>
                        <option value="Meeting">Meeting</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-secondary mb-1">Next Due Date *</label>
                      <input
                        type="date"
                        required={followupForm.scheduleNext}
                        value={followupForm.nextDueDate}
                        onChange={e => setFollowupForm({ ...followupForm, nextDueDate: e.target.value })}
                        className="w-full input-base py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-secondary mb-1">Priority</label>
                      <select
                        value={followupForm.nextPriority}
                        onChange={e => setFollowupForm({ ...followupForm, nextPriority: e.target.value })}
                        className="w-full input-base py-1.5"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-secondary mb-1">Next Action Notes</label>
                    <textarea
                      rows={2}
                      value={followupForm.nextNotes}
                      onChange={e => setFollowupForm({ ...followupForm, nextNotes: e.target.value })}
                      placeholder="Optional instructions for the next follow-up..."
                      className="w-full input-base"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-theme-subtle">
              <Button
                variant="ghost"
                type="button"
                onClick={() => {
                  setFollowupTarget(null)
                  setShowUserDropdown(false)
                }}
                disabled={savingFollowup}
              >
                Cancel
              </Button>
              <Button variant="primary" type="submit" disabled={savingFollowup}>
                {savingFollowup
                  ? 'Saving...'
                  : followupForm.outcome.trim() && followupForm.scheduleNext
                  ? 'Save Result & Schedule Next'
                  : followupForm.outcome.trim()
                  ? 'Save Result'
                  : 'Schedule Follow-up'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

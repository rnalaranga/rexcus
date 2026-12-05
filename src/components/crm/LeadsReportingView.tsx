import React, { useMemo, useState } from 'react'
import {
  BarChart3, Calendar, CheckCircle2, Clock, Download, Filter,
  Flame, Printer, Trophy, Users, XCircle, Eye, RefreshCw
} from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { formatCurrency, formatDate } from '@/lib/utils'
import * as XLSX from 'xlsx'

interface LeadsReportingViewProps {
  leads: any[]
  currency?: string
  onOpenLead?: (lead: any) => void
}

type DatePreset = 'all' | 'today' | '7d' | 'this_month' | 'last_month' | 'this_quarter' | 'this_year' | 'custom'
type StatusFilter = 'all' | 'won' | 'pending' | 'lost'
type AgingBucket = 'all' | '0-7' | '8-14' | '15-30' | '31-60' | '60+'

const STAGE_LABELS: Record<string, string> = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  proposal: 'Proposal',
  negotiation: 'Negotiation',
  won: 'Won',
  lost: 'Lost',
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

export const LeadsReportingView: React.FC<LeadsReportingViewProps> = ({
  leads = [],
  currency = 'LKR',
  onOpenLead,
}) => {
  const now = useMemo(() => new Date(), [])
  const [datePreset, setDatePreset] = useState<DatePreset>('this_month')
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10)
  })
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10))
  const [selectedUser, setSelectedUser] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [agingFilter, setAgingFilter] = useState<AgingBucket>('all')

  const handlePresetChange = (preset: DatePreset) => {
    setDatePreset(preset)
    const today = new Date()
    const toISO = (d: Date) => d.toISOString().slice(0, 10)

    if (preset === 'all') {
      setStartDate('')
      setEndDate('')
    } else if (preset === 'today') {
      const t = toISO(today)
      setStartDate(t)
      setEndDate(t)
    } else if (preset === '7d') {
      const s = new Date(today)
      s.setDate(s.getDate() - 6)
      setStartDate(toISO(s))
      setEndDate(toISO(today))
    } else if (preset === 'this_month') {
      setStartDate(toISO(new Date(today.getFullYear(), today.getMonth(), 1)))
      setEndDate(toISO(today))
    } else if (preset === 'last_month') {
      const first = new Date(today.getFullYear(), today.getMonth() - 1, 1)
      const last = new Date(today.getFullYear(), today.getMonth(), 0)
      setStartDate(toISO(first))
      setEndDate(toISO(last))
    } else if (preset === 'this_quarter') {
      const qMonth = Math.floor(today.getMonth() / 3) * 3
      setStartDate(toISO(new Date(today.getFullYear(), qMonth, 1)))
      setEndDate(toISO(today))
    } else if (preset === 'this_year') {
      setStartDate(toISO(new Date(today.getFullYear(), 0, 1)))
      setEndDate(toISO(today))
    }
  }

  const uniqueUsers = useMemo(() => {
    const set = new Set<string>()
    leads.forEach((l) => {
      const owner = (l.assignedTo || l.ownerName || 'Unassigned').trim()
      if (owner) set.add(owner)
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [leads])

  // Leads filtered by date range & user
  const baseFilteredLeads = useMemo(() => {
    return leads.filter((lead) => {
      const owner = (lead.assignedTo || lead.ownerName || 'Unassigned').trim()
      if (selectedUser !== 'all' && owner !== selectedUser) return false

      if (datePreset !== 'all' && (startDate || endDate)) {
        const d = getLeadDate(lead)
        if (!d) return false
        const iso = d.toISOString().slice(0, 10)
        if (startDate && iso < startDate) return false
        if (endDate && iso > endDate) return false
      }
      return true
    })
  }, [leads, selectedUser, datePreset, startDate, endDate])

  // KPI Metrics
  const kpis = useMemo(() => {
    let wonCount = 0
    let wonValue = 0
    let pendingCount = 0
    let pendingValue = 0
    let lostCount = 0
    let lostValue = 0
    let totalAgeDays = 0

    baseFilteredLeads.forEach((l) => {
      const val = Number(l.value) || 0
      const stage = (l.stage || 'new').toLowerCase()
      totalAgeDays += getLeadAgeDays(l, now)

      if (stage === 'won') {
        wonCount++
        wonValue += val
      } else if (stage === 'lost') {
        lostCount++
        lostValue += val
      } else {
        pendingCount++
        pendingValue += val
      }
    })

    const totalCount = baseFilteredLeads.length
    const closedCount = wonCount + lostCount
    const winRate = closedCount > 0 ? Math.round((wonCount / closedCount) * 100) : 0
    const avgAge = totalCount > 0 ? Math.round(totalAgeDays / totalCount) : 0

    return {
      totalCount,
      wonCount,
      wonValue,
      pendingCount,
      pendingValue,
      lostCount,
      lostValue,
      winRate,
      avgAge,
    }
  }, [baseFilteredLeads, now])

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
        wonValue: number
        pendingValue: number
        totalAge: number
      }
    >()

    baseFilteredLeads.forEach((l) => {
      const owner = (l.assignedTo || l.ownerName || 'Unassigned').trim()
      if (!map.has(owner)) {
        map.set(owner, {
          user: owner,
          total: 0,
          won: 0,
          pending: 0,
          lost: 0,
          wonValue: 0,
          pendingValue: 0,
          totalAge: 0,
        })
      }
      const row = map.get(owner)!
      const val = Number(l.value) || 0
      const stage = (l.stage || 'new').toLowerCase()
      row.total++
      row.totalAge += getLeadAgeDays(l, now)
      if (stage === 'won') {
        row.won++
        row.wonValue += val
      } else if (stage === 'lost') {
        row.lost++
      } else {
        row.pending++
        row.pendingValue += val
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
      const val = Number(l.value) || 0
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
    const rows = detailLeads.map((l) => ({
      'Lead Name': l.name || '-',
      Company: l.company || '-',
      Owner: l.assignedTo || l.ownerName || 'Unassigned',
      Stage: STAGE_LABELS[(l.stage || 'new').toLowerCase()] || l.stage,
      Value: Number(l.value) || 0,
      'Created Date': getLeadDate(l) ? formatDate(getLeadDate(l)!.toISOString()) : '-',
      'Age (Days)': getLeadAgeDays(l, now),
      Source: l.source || '-',
      Priority: l.priority || '-',
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Leads Report')
    XLSX.writeFile(wb, `Leads_Report_${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <GlassCard className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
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
          <div className="flex items-center gap-2 text-xs">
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

          <div className="flex items-center gap-2 text-xs">
            <Users size={14} className="text-muted" />
            <span className="text-muted">User:</span>
            <select
              value={selectedUser}
              onChange={(e) => setSelectedUser(e.target.value)}
              className="bg-surface2 border border-theme-subtle px-2.5 py-1 text-xs text-primary rounded-none outline-none"
            >
              <option value="all">All Users</option>
              {uniqueUsers.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <Filter size={14} className="text-muted" />
            <span className="text-muted">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="bg-surface2 border border-theme-subtle px-2.5 py-1 text-xs text-primary rounded-none outline-none"
            >
              <option value="all">All ({kpis.totalCount})</option>
              <option value="won">Won ({kpis.wonCount})</option>
              <option value="pending">Pending ({kpis.pendingCount})</option>
              <option value="lost">Lost ({kpis.lostCount})</option>
            </select>
          </div>

          {(selectedUser !== 'all' || statusFilter !== 'all' || agingFilter !== 'all') && (
            <button
              onClick={() => {
                setSelectedUser('all')
                setStatusFilter('all')
                setAgingFilter('all')
              }}
              className="text-xs text-blue-500 hover:underline flex items-center gap-1 cursor-pointer ml-auto"
            >
              <RefreshCw size={12} /> Reset Filters
            </button>
          )}
        </div>
      </GlassCard>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <GlassCard className="p-4 border-l-4 border-l-blue-500">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Total Leads</span>
            <BarChart3 size={16} className="text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-primary mt-1">{kpis.totalCount}</div>
          <div className="text-[11px] text-muted mt-1">Win Rate: {kpis.winRate}%</div>
        </GlassCard>

        <GlassCard
          className="p-4 border-l-4 border-l-emerald-500 cursor-pointer hover:bg-surface2/50 transition-colors"
          onClick={() => setStatusFilter(statusFilter === 'won' ? 'all' : 'won')}
        >
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Won Leads</span>
            <Trophy size={16} className="text-emerald-500" />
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
            <Clock size={16} className="text-amber-500" />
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
            <XCircle size={16} className="text-rose-500" />
          </div>
          <div className="text-2xl font-bold text-rose-500 mt-1">{kpis.lostCount}</div>
          <div className="text-[11px] font-mono text-secondary mt-1">
            {formatCurrency(kpis.lostValue, false, currency)}
          </div>
        </GlassCard>

        <GlassCard className="p-4 border-l-4 border-l-purple-500">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Avg Lead Age</span>
            <Flame size={16} className="text-purple-500" />
          </div>
          <div className="text-2xl font-bold text-primary mt-1">{kpis.avgAge} days</div>
          <div className="text-[11px] text-muted mt-1">Across filtered leads</div>
        </GlassCard>
      </div>

      {/* User-wise Summary & Aging Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* User-wise Summary */}
        <GlassCard className="p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-primary flex items-center gap-2">
              <Users size={16} className="text-blue-500" />
              User-wise Lead Summary
            </h3>
            <span className="text-xs text-muted">{userSummary.length} users</span>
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
                  <th className="py-2 px-2 text-right font-semibold">Win %</th>
                  <th className="py-2 pl-2 text-right font-semibold">Won Value</th>
                  <th className="py-2 pl-2 text-right font-semibold">Avg Age</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-theme-subtle/50">
                {userSummary.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-muted">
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
                        <td className="py-2 px-2 text-right font-mono">{rate}%</td>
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
                      {b.count} leads · {formatCurrency(b.value, false, currency)}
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

      {/* Detailed Leads List */}
      <GlassCard className="p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-primary flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-500" />
            Lead Details ({detailLeads.length})
          </h3>
          <span className="text-xs text-muted">Sorted by oldest first</span>
        </div>
        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-surface z-10">
              <tr className="border-b border-theme-subtle text-muted text-left">
                <th className="py-2 pr-3 font-semibold">Lead / Company</th>
                <th className="py-2 px-2 font-semibold">Owner</th>
                <th className="py-2 px-2 font-semibold">Stage</th>
                <th className="py-2 px-2 text-right font-semibold">Value</th>
                <th className="py-2 px-2 font-semibold">Created</th>
                <th className="py-2 px-2 text-right font-semibold">Age</th>
                {onOpenLead && <th className="py-2 pl-2 text-right font-semibold">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-theme-subtle/50">
              {detailLeads.length === 0 ? (
                <tr>
                  <td colSpan={onOpenLead ? 7 : 6} className="py-8 text-center text-muted">
                    No leads match the current filters.
                  </td>
                </tr>
              ) : (
                detailLeads.map((l) => {
                  const age = getLeadAgeDays(l, now)
                  const stage = (l.stage || 'new').toLowerCase()
                  const d = getLeadDate(l)
                  return (
                    <tr key={l.id} className="hover:bg-surface2/50">
                      <td className="py-2 pr-3">
                        <div className="font-semibold text-primary">{l.name || '-'}</div>
                        <div className="text-[11px] text-muted">{l.company || '-'}</div>
                      </td>
                      <td className="py-2 px-2 text-secondary">{l.assignedTo || l.ownerName || 'Unassigned'}</td>
                      <td className="py-2 px-2">
                        <Badge
                          className={`rounded-none text-[10px] uppercase ${
                            stage === 'won'
                              ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                              : stage === 'lost'
                              ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
                              : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                          }`}
                        >
                          {STAGE_LABELS[stage] || stage}
                        </Badge>
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-semibold text-primary">
                        {formatCurrency(Number(l.value) || 0, false, currency)}
                      </td>
                      <td className="py-2 px-2 text-muted">{d ? formatDate(d.toISOString()) : '-'}</td>
                      <td className="py-2 px-2 text-right font-mono">
                        <span
                          className={
                            age > 30 && isPendingStage(stage)
                              ? 'text-rose-500 font-bold'
                              : age > 14 && isPendingStage(stage)
                              ? 'text-amber-500 font-semibold'
                              : 'text-muted'
                          }
                        >
                          {age}d
                        </span>
                      </td>
                      {onOpenLead && (
                        <td className="py-2 pl-2 text-right">
                          <button
                            onClick={() => onOpenLead(l)}
                            className="text-blue-500 hover:text-blue-400 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye size={13} /> View
                          </button>
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  )
}

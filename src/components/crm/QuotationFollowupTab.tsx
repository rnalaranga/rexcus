import React, { useMemo, useState } from 'react'
import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  RotateCw,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { useAuth } from '@/contexts/AuthContext'
import { useDialog } from '@/components/ui/DialogProvider'
import { createFollowup, updateFollowup } from '@/lib/api'
import { invalidateDataCache } from '@/hooks/useData'
import { formatCurrency, formatDate } from '@/lib/utils'

interface QuotationFollowupTabProps {
  quotations: any[]
  followups: any[]
  leads: any[]
  customers: any[]
  currency?: string
  search?: string
  onRefetchFollowups: () => void
  onPreviewQuotation: (q: any) => void
}

const normStatus = (s: any) => {
  const v = String(s || 'pending').trim().toLowerCase()
  if (v === 'completed' || v === 'done') return 'done'
  if (v === 'cancelled' || v === 'canceled') return 'cancelled'
  if (v === 'overdue') return 'overdue'
  return 'pending'
}

const getTypeIcon = (type: string) => {
  const t = String(type || 'call').toLowerCase()
  if (t.includes('whatsapp')) return MessageSquare
  if (t.includes('email')) return Mail
  if (t.includes('meeting') || t.includes('visit')) return Users
  return Phone
}

export const QuotationFollowupTab: React.FC<QuotationFollowupTabProps> = ({
  quotations,
  followups,
  leads,
  customers,
  currency = 'LKR',
  search = '',
  onRefetchFollowups,
  onPreviewQuotation,
}) => {
  const { user } = useAuth()
  const { toast } = useDialog()
  const [subFilter, setSubFilter] = useState<'all' | 'active' | 'history'>('all')
  const [outcomeTarget, setOutcomeTarget] = useState<any | null>(null)
  const [outcomeText, setOutcomeText] = useState('')
  const [nextModal, setNextModal] = useState<{
    parentItem?: any
    quotation: any
    quoNo: string
    company: string
  } | null>(null)
  const [nextForm, setNextForm] = useState({
    subject: '',
    type: 'call',
    dueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    priority: 'medium',
    assignedTo: '',
    notes: '',
  })
  const [saving, setSaving] = useState(false)

  const roleStr = `${user?.role || ''} ${user?.roleName || ''}`.toLowerCase()
  const isManagerOrAdmin =
    roleStr.includes('admin') ||
    roleStr.includes('manager') ||
    roleStr.includes('super') ||
    roleStr.includes('director')

  const currentUserNames = useMemo(() => {
    const names = [user?.name, user?.username]
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(Boolean)
    return new Set(names)
  }, [user])

  const todayStr = new Date().toISOString().slice(0, 10)

  // Group follow-ups per quotation
  const items = useMemo(() => {
    const qLower = search.trim().toLowerCase()
    const nonDrafts = (quotations || []).filter(
      (q: any) => !q.deletedAt && q.type !== 'draft' && q.type !== 'product_draft'
    )

    const results: Array<{
      quotation: any
      quoNo: string
      quoteKind: 'Product' | 'Custom'
      company: string
      owner: string
      followups: any[]
      activeCount: number
      doneCount: number
    }> = []

    nonDrafts.forEach((q: any) => {
      let parsed: any = {}
      try {
        parsed = typeof q.data === 'string' ? JSON.parse(q.data || '{}') : (q.data || {})
      } catch {}

      const quoNo = String(q.quotationNo || parsed?.quotationNo || q.docNo || q.id || '').trim()
      const quoNoLower = quoNo.toLowerCase()
      const matchedLead = (leads || []).find((l: any) => l.id === q.leadId)
      const matchedCust = (customers || []).find(
        (c: any) => c.id === (q.customerId || matchedLead?.customerId)
      )
      const company = (
        q.leadCompany ||
        matchedCust?.company ||
        matchedLead?.company ||
        parsed?.customerCompany ||
        q.leadName ||
        matchedLead?.name ||
        parsed?.customerName ||
        'Customer'
      ).trim()
      const owner = (
        q.createdBy ||
        q.salesPerson ||
        matchedLead?.assignedTo ||
        matchedLead?.ownerName ||
        'Unassigned'
      ).trim()

      // Match all follow-ups belonging to this quotation
      let matchedFollowups = (followups || []).filter((f: any) => {
        const relId = String(f.relatedId || '')
        const relType = String(f.relatedType || '').toLowerCase()
        if (relId && relId === String(q.id)) return true
        if (q.leadId && relId && relId === String(q.leadId) && relType === 'lead') {
          const hay = `${f.subject || ''} ${f.notes || ''}`.toLowerCase()
          if (quoNoLower && hay.includes(quoNoLower)) return true
        }
        if (quoNoLower) {
          const hay = `${f.subject || ''} ${f.notes || ''} ${f.relatedName || ''}`.toLowerCase()
          if (hay.includes(quoNoLower)) return true
        }
        return false
      })

      if (matchedFollowups.length === 0) return

      // Role-based visibility: CRM Manager/Admin sees all; regular user sees only theirs
      if (!isManagerOrAdmin && currentUserNames.size > 0) {
        const userFollowups = matchedFollowups.filter((f: any) => {
          const assigned = String(f.assignedTo || '').trim().toLowerCase()
          if (assigned) return currentUserNames.has(assigned)
          return currentUserNames.has(owner.toLowerCase())
        })
        if (userFollowups.length === 0) return
        matchedFollowups = userFollowups
      }

      // Enrich status with overdue check
      const enriched = matchedFollowups
        .map((f: any) => {
          const st = normStatus(f.status)
          const due = String(f.dueDate || '').slice(0, 10)
          const effectiveStatus = st === 'pending' && due && due < todayStr ? 'overdue' : st
          return { ...f, effectiveStatus }
        })
        .sort((a: any, b: any) => {
          const da = new Date(a.createdAt || a.dueDate || 0).getTime()
          const db = new Date(b.createdAt || b.dueDate || 0).getTime()
          return da - db
        })

      const activeCount = enriched.filter(
        (f: any) => f.effectiveStatus === 'pending' || f.effectiveStatus === 'overdue'
      ).length
      const doneCount = enriched.filter((f: any) => f.effectiveStatus === 'done').length

      if (subFilter === 'active' && activeCount === 0) return
      if (subFilter === 'history' && doneCount === 0) return

      if (qLower) {
        const hay = `${quoNo} ${company} ${owner} ${enriched.map((f: any) => `${f.subject || ''} ${f.assignedTo || ''} ${f.outcome || ''}`).join(' ')}`.toLowerCase()
        if (!hay.includes(qLower)) return
      }

      results.push({
        quotation: q,
        quoNo,
        quoteKind: q.type === 'product' ? 'Product' : 'Custom',
        company,
        owner,
        followups: enriched,
        activeCount,
        doneCount,
      })
    })

    // Sort: active follow-ups first, then newest activity
    return results.sort((a, b) => {
      if (b.activeCount !== a.activeCount) return b.activeCount - a.activeCount
      const lastA = a.followups[a.followups.length - 1]
      const lastB = b.followups[b.followups.length - 1]
      return (
        new Date(lastB?.dueDate || lastB?.createdAt || 0).getTime() -
        new Date(lastA?.dueDate || lastA?.createdAt || 0).getTime()
      )
    })
  }, [quotations, followups, leads, customers, isManagerOrAdmin, currentUserNames, todayStr, subFilter, search])

  const handleMarkDone = async (f: any, quotation: any, quoNo: string, company: string, chainNext: boolean) => {
    setSaving(true)
    try {
      await updateFollowup(f.id, {
        status: 'done',
        outcome: outcomeText.trim() || 'Completed',
        completedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
      })
      invalidateDataCache('followups')
      onRefetchFollowups()
      setOutcomeTarget(null)
      const savedOutcome = outcomeText.trim()
      setOutcomeText('')
      toast('Follow-up marked as done!', 'success')

      if (chainNext) {
        setNextModal({
          parentItem: f,
          quotation,
          quoNo,
          company,
        })
        setNextForm({
          subject: `Next Follow-up: ${quoNo} (${company})`,
          type: String(f.type || 'call').toLowerCase(),
          dueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
          priority: f.priority || 'medium',
          assignedTo: f.assignedTo || user?.name || '',
          notes: savedOutcome
            ? `Previous outcome: ${savedOutcome}\nNext action: Follow up on ${quoNo}.`
            : `Next follow-up for ${quoNo}`,
        })
      }
    } catch (err: any) {
      toast(err?.message || 'Failed to update follow-up', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleCreateNext = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!nextModal) return
    setSaving(true)
    try {
      await createFollowup({
        id: `FU-${Date.now().toString().slice(-6)}`,
        relatedType: 'Quotation',
        relatedId: nextModal.quotation.id,
        relatedName: `${nextModal.quoNo} (${nextModal.company})`,
        subject: nextForm.subject.trim() || `Follow-up: ${nextModal.quoNo}`,
        type: nextForm.type,
        dueDate: nextForm.dueDate,
        priority: nextForm.priority,
        assignedTo: nextForm.assignedTo || user?.name || undefined,
        notes: nextForm.notes,
        status: 'Pending',
        parentFollowupId: nextModal.parentItem?.id || undefined,
      })
      invalidateDataCache('followups')
      onRefetchFollowups()
      toast('Next follow-up scheduled!', 'success')
      setNextModal(null)
    } catch (err: any) {
      toast(err?.message || 'Failed to schedule follow-up', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Header & Visibility Indicator */}
      <GlassCard className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
            <Bell size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-primary">
                Follow-up Quotations &amp; History ({items.length})
              </h3>
              <span
                className={`text-[10px] font-bold uppercase px-2 py-0.5 border inline-flex items-center gap-1 ${
                  isManagerOrAdmin
                    ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                }`}
              >
                <ShieldCheck size={11} />
                {isManagerOrAdmin
                  ? 'All Users (Manager / Admin View)'
                  : `My Follow-ups (${user?.name || user?.username || 'User'})`}
              </span>
            </div>
            <p className="text-[11px] text-muted mt-0.5">
              Active quotation follow-ups and chained follow-up history flow.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              ['all', 'All'],
              ['active', 'Active Follow-ups'],
              ['history', 'History / Completed'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubFilter(id)}
              className={`px-2.5 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                subFilter === id
                  ? 'bg-rex-600 text-white border-rex-600'
                  : 'bg-surface border-theme-subtle text-muted hover:text-primary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </GlassCard>

      {items.length === 0 ? (
        <GlassCard className="p-12 text-center text-muted">
          <Bell size={32} className="mx-auto mb-2 opacity-30" />
          <p className="text-sm font-medium text-primary">No follow-up quotations found</p>
          <p className="text-xs text-muted mt-1">
            Schedule a follow-up from Leads Reporting or Follow-ups to track it here.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-4">
          {items.map(({ quotation, quoNo, quoteKind, company, owner, followups: qFollowups, activeCount, doneCount }) => {
            const idsInList = new Set(qFollowups.map((f: any) => String(f.id)))
            const childrenByParent = new Map<string, any[]>()
            qFollowups.forEach((f: any) => {
              const pId = f.parentFollowupId ? String(f.parentFollowupId) : ''
              if (pId && idsInList.has(pId)) {
                if (!childrenByParent.has(pId)) childrenByParent.set(pId, [])
                childrenByParent.get(pId)!.push(f)
              }
            })
            const roots = qFollowups.filter(
              (f: any) => !f.parentFollowupId || !idsInList.has(String(f.parentFollowupId))
            )

            const renderFlowNode = (f: any, depth = 0, stepNum = 1): React.ReactNode => {
              const Icon = getTypeIcon(f.type)
              const isDone = f.effectiveStatus === 'done'
              const isOverdue = f.effectiveStatus === 'overdue'
              const children = childrenByParent.get(String(f.id)) || []

              return (
                <div
                  key={f.id}
                  className={
                    depth > 0
                      ? 'ml-6 sm:ml-8 pl-4 border-l-2 border-rex-500/50 mt-2 relative'
                      : 'mt-2 first:mt-0'
                  }
                >
                  <div
                    className={`p-3 border transition-colors ${
                      isOverdue
                        ? 'border-red-500/40 bg-red-500/5'
                        : isDone
                        ? 'border-emerald-500/25 bg-emerald-500/5'
                        : 'border-theme-subtle bg-surface2/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div className="p-1.5 bg-surface border border-theme-subtle shrink-0 mt-0.5">
                          <Icon size={13} className="text-rex-600 dark:text-rex-400" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 bg-surface border border-theme-subtle text-muted">
                              {depth > 0 ? `↳ Next #${depth + 1}` : `Step #${stepNum}`}
                            </span>
                            <span className={`text-xs font-semibold ${isDone ? 'text-secondary' : 'text-primary'}`}>
                              {f.subject || 'Follow-up'}
                            </span>
                            <Badge
                              variant={
                                isDone
                                  ? 'success'
                                  : isOverdue
                                  ? 'danger'
                                  : f.effectiveStatus === 'cancelled'
                                  ? 'default'
                                  : 'warning'
                              }
                            >
                              {isDone ? 'Done' : isOverdue ? 'Overdue' : f.effectiveStatus === 'cancelled' ? 'Cancelled' : 'Pending'}
                            </Badge>
                          </div>

                          <div className="flex items-center gap-3 mt-1 text-[11px] text-muted flex-wrap">
                            <span className="inline-flex items-center gap-1">
                              <Calendar size={11} />
                              Due: <strong className="text-secondary">{formatDate(f.dueDate)}</strong>
                            </span>
                            {f.assignedTo && (
                              <span className="inline-flex items-center gap-1">
                                <User size={11} />
                                {f.assignedTo}
                              </span>
                            )}
                            {f.completedAt && (
                              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 size={11} />
                                Completed: {formatDate(f.completedAt)}
                              </span>
                            )}
                          </div>

                          {f.notes && (
                            <p className="text-[11px] text-secondary mt-1.5 whitespace-pre-line">
                              {f.notes}
                            </p>
                          )}

                          {f.outcome && (
                            <div className="mt-1.5 px-2.5 py-1.5 bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-700 dark:text-emerald-300">
                              <strong>Outcome:</strong> {f.outcome}
                            </div>
                          )}
                        </div>
                      </div>

                      {!isDone && f.effectiveStatus !== 'cancelled' && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            icon={CheckCircle2}
                            onClick={() => {
                              setOutcomeTarget({ f, quotation, quoNo, company })
                              setOutcomeText('')
                            }}
                            className="h-7 text-[11px] px-2 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10"
                          >
                            Done / Next
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>

                  {children.length > 0 && (
                    <div className="space-y-1">
                      {children.map((c: any) => renderFlowNode(c, depth + 1, stepNum + 1))}
                    </div>
                  )}
                </div>
              )
            }

            return (
              <GlassCard key={quotation.id} className="p-4 border border-theme-subtle">
                {/* Quotation Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-theme-subtle">
                  <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                    <span
                      className={`text-[10px] font-bold uppercase px-1.5 py-0.5 border ${
                        quoteKind === 'Product'
                          ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                      }`}
                    >
                      {quoteKind}
                    </span>
                    <button
                      type="button"
                      onClick={() => onPreviewQuotation(quotation)}
                      className="font-mono text-sm font-bold text-primary hover:text-blue-500 underline decoration-dotted underline-offset-2"
                    >
                      {quoNo}
                    </button>
                    <span className="text-xs font-semibold text-secondary">{company}</span>
                    <Badge className="rounded-none text-[10px] uppercase bg-surface2 text-secondary border-theme-subtle">
                      {quotation.status || 'Draft'}
                    </Badge>
                    <span className="text-[11px] text-muted">
                      Owner: <strong className="text-secondary">{owner}</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-xs font-bold text-primary">
                      {formatCurrency(Number(quotation.totalAmount) || 0, false, quotation.currency || currency)}
                    </span>
                    <span className="text-[10.5px] font-mono px-2 py-0.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                      {activeCount} Active • {doneCount} Done
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={Eye}
                      onClick={() => onPreviewQuotation(quotation)}
                      className="h-7 text-[11px] px-2"
                    >
                      Preview
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={Plus}
                      onClick={() => {
                        setNextModal({ quotation, quoNo, company })
                        setNextForm({
                          subject: `Follow up: ${quoNo} (${company})`,
                          type: 'call',
                          dueDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
                          priority: 'medium',
                          assignedTo: owner !== 'Unassigned' ? owner : (user?.name || ''),
                          notes: '',
                        })
                      }}
                      className="h-7 text-[11px] px-2 text-amber-600 border-amber-500/30 hover:bg-amber-500/10"
                    >
                      + Follow-up
                    </Button>
                  </div>
                </div>

                {/* Follow-up Flow / History */}
                <div className="pt-3">
                  {roots.map((r: any, idx: number) => renderFlowNode(r, 0, idx + 1))}
                </div>
              </GlassCard>
            )
          })}
        </div>
      )}

      {/* Mark Done / Done & Schedule Next Modal */}
      {outcomeTarget && (
        <Modal
          isOpen={Boolean(outcomeTarget)}
          onClose={() => setOutcomeTarget(null)}
          title={`Complete Follow-up — ${outcomeTarget.quoNo}`}
          size="md"
        >
          <div className="space-y-3 p-2 text-xs">
            <p className="text-secondary">
              Record the outcome for <strong>{outcomeTarget.f.subject}</strong>:
            </p>
            <textarea
              rows={3}
              value={outcomeText}
              onChange={(e) => setOutcomeText(e.target.value)}
              placeholder="e.g. Customer requested revised delivery date, will confirm PO on Friday..."
              className="w-full input-base"
            />
            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-theme-subtle">
              <Button variant="ghost" onClick={() => setOutcomeTarget(null)} disabled={saving}>
                Cancel
              </Button>
              <Button
                variant="outline"
                disabled={saving}
                onClick={() =>
                  handleMarkDone(
                    outcomeTarget.f,
                    outcomeTarget.quotation,
                    outcomeTarget.quoNo,
                    outcomeTarget.company,
                    false
                  )
                }
              >
                Mark Done
              </Button>
              <Button
                variant="primary"
                icon={RotateCw}
                disabled={saving}
                onClick={() =>
                  handleMarkDone(
                    outcomeTarget.f,
                    outcomeTarget.quotation,
                    outcomeTarget.quoNo,
                    outcomeTarget.company,
                    true
                  )
                }
              >
                Done &amp; Mark Next Follow-up
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Schedule Next Follow-up Modal */}
      {nextModal && (
        <Modal
          isOpen={Boolean(nextModal)}
          onClose={() => setNextModal(null)}
          title={`${nextModal.parentItem ? 'Next Follow-up' : 'New Follow-up'} — ${nextModal.quoNo}`}
          size="lg"
        >
          <form onSubmit={handleCreateNext} className="space-y-3 p-2 text-xs">
            <div>
              <label className="block font-semibold text-secondary mb-1">Subject *</label>
              <input
                required
                value={nextForm.subject}
                onChange={(e) => setNextForm({ ...nextForm, subject: e.target.value })}
                className="w-full input-base"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold text-secondary mb-1">Type</label>
                <select
                  value={nextForm.type}
                  onChange={(e) => setNextForm({ ...nextForm, type: e.target.value })}
                  className="w-full input-base"
                >
                  <option value="call">Call</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">Email</option>
                  <option value="meeting">Meeting</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">Due Date *</label>
                <input
                  type="date"
                  required
                  value={nextForm.dueDate}
                  onChange={(e) => setNextForm({ ...nextForm, dueDate: e.target.value })}
                  className="w-full input-base"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">Priority</label>
                <select
                  value={nextForm.priority}
                  onChange={(e) => setNextForm({ ...nextForm, priority: e.target.value })}
                  className="w-full input-base"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-secondary mb-1">Assigned To</label>
                <input
                  value={nextForm.assignedTo}
                  onChange={(e) => setNextForm({ ...nextForm, assignedTo: e.target.value })}
                  className="w-full input-base"
                  placeholder="User name"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">Notes</label>
              <textarea
                rows={3}
                value={nextForm.notes}
                onChange={(e) => setNextForm({ ...nextForm, notes: e.target.value })}
                className="w-full input-base"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-theme-subtle">
              <Button variant="ghost" type="button" onClick={() => setNextModal(null)} disabled={saving}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Schedule Follow-up'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

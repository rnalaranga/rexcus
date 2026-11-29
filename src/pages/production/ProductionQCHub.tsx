import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Search,
  RefreshCw,
  ArrowRight,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { WorkOrderQCHub } from '@/components/production/WorkOrderQCHub';
import { fetchWorkOrders, fetchWorkOrderById } from '@/lib/api';

type QcFilter = 'all' | 'pending' | 'rework' | 'passed';

export const ProductionQCHub: React.FC = () => {
  const navigate = useNavigate();
  const [workOrders, setWorkOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<QcFilter>('all');

  // Active Work Order opened in full QC Hub modal
  const [activeWo, setActiveWo] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadWorkOrders = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchWorkOrders();
      setWorkOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load work orders for QC:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWorkOrders();
  }, [loadWorkOrders]);

  const openQcModal = async (woId: string) => {
    setLoadingDetail(true);
    try {
      const detail = await fetchWorkOrderById(woId);
      setActiveWo(detail);
    } catch (err) {
      console.error('Failed to load work order detail:', err);
    } finally {
      setLoadingDetail(false);
    }
  };

  const refreshActiveWo = async () => {
    if (!activeWo?.id) return;
    await Promise.all([openQcModal(activeWo.id), loadWorkOrders()]);
  };

  const enrichedWOs = useMemo(() => {
    return workOrders
      .map((wo) => {
        let routes: any[] = [];
        try {
          routes =
            typeof wo.routes === 'string'
              ? JSON.parse(wo.routes || '[]')
              : Array.isArray(wo.routes)
              ? wo.routes
              : Array.isArray(wo.operations)
              ? wo.operations
              : [];
        } catch {
          routes = [];
        }

        let bomItems: any[] = [];
        try {
          bomItems =
            typeof wo.bom === 'string'
              ? JSON.parse(wo.bom || '[]')
              : Array.isArray(wo.bom)
              ? wo.bom
              : Array.isArray(wo.materials)
              ? wo.materials
              : [];
        } catch {
          bomItems = [];
        }

        const isBomPlanned = Boolean(wo.bomSubmitted || wo.bomAdjusted || routes.length > 0);
        if (!isBomPlanned) return null;

        let checkpoints: any[] = [];
        try {
          checkpoints =
            typeof wo.qcCheckpoints === 'string'
              ? JSON.parse(wo.qcCheckpoints || '[]')
              : Array.isArray(wo.qcCheckpoints)
              ? wo.qcCheckpoints
              : [];
        } catch {
          checkpoints = [];
        }

        const reworkLogs = Array.isArray(wo.reworkLogs) ? wo.reworkLogs : [];
        const openReworks = reworkLogs.filter((r: any) => r.status !== 'Resolved').length;
        const passedCount = checkpoints.filter((c: any) => c.status === 'Pass').length;
        const failedCount = checkpoints.filter((c: any) => c.status === 'Fail').length;
        const pendingCount = checkpoints.filter((c: any) => !c.status || c.status === 'Pending').length;

        const st = String(wo.status || '').toLowerCase();
        const isRework = st.includes('rework') || openReworks > 0 || failedCount > 0;
        const isPassed =
          !isRework &&
          ((checkpoints.length > 0 && pendingCount === 0 && failedCount === 0) ||
            st === 'completed' ||
            st === 'closed' ||
            st === 'qc passed');

        return {
          ...wo,
          routes,
          bomItems,
          checkpoints,
          reworkLogs,
          openReworks,
          passedCount,
          failedCount,
          pendingCount,
          isRework,
          isPassed,
        };
      })
      .filter(Boolean) as any[];
  }, [workOrders]);

  const stats = useMemo(() => {
    const total = enrichedWOs.length;
    const rework = enrichedWOs.filter((w) => w.isRework).length;
    const passed = enrichedWOs.filter((w) => w.isPassed).length;
    const pending = enrichedWOs.filter((w) => !w.isRework && !w.isPassed).length;
    return { total, rework, passed, pending };
  }, [enrichedWOs]);

  const filteredWOs = useMemo(() => {
    return enrichedWOs.filter((w) => {
      if (filter === 'rework' && !w.isRework) return false;
      if (filter === 'passed' && !w.isPassed) return false;
      if (filter === 'pending' && (w.isRework || w.isPassed)) return false;

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const match =
          String(w.orderNo || w.id || '').toLowerCase().includes(q) ||
          String(w.title || w.productName || '').toLowerCase().includes(q) ||
          String(w.customerName || '').toLowerCase().includes(q) ||
          String(w.quotationNo || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [enrichedWOs, filter, search]);

  const activeParsedBoms = useMemo(() => {
    if (!activeWo) return [];
    try {
      const b = typeof activeWo.bom === 'string' ? JSON.parse(activeWo.bom || '[]') : activeWo.bom;
      return Array.isArray(b) ? b : [];
    } catch {
      return [];
    }
  }, [activeWo]);

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-theme-subtle">
        <div>
          <h1 className="text-xl font-black text-primary tracking-tight flex items-center gap-2">
            <ShieldCheck size={20} className="text-emerald-500" />
            Production Quality Control (QC) &amp; Inspection Hub
          </h1>
          <p className="text-xs text-secondary mt-1">
            Inspect work orders, log dimensional &amp; visual QC checkpoints, manage rework loops, and print official QC reports.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" icon={RefreshCw} onClick={loadWorkOrders} className="text-xs">
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => navigate('/production/work-orders')}
            className="bg-rex-600 hover:bg-rex-700 text-xs"
          >
            All Work Orders <ArrowRight size={13} className="ml-1" />
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard className="p-4 border-l-4 border-l-blue-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Total Work Orders</div>
          <div className="text-2xl font-black text-primary mt-1 font-mono">{stats.total}</div>
        </GlassCard>
        <GlassCard className="p-4 border-l-4 border-l-amber-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Awaiting / In QC</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1 font-mono">{stats.pending}</div>
        </GlassCard>
        <GlassCard className="p-4 border-l-4 border-l-rose-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Failed / Rework Loop</div>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1 font-mono">{stats.rework}</div>
        </GlassCard>
        <GlassCard className="p-4 border-l-4 border-l-emerald-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">QC Passed / Completed</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 font-mono">{stats.passed}</div>
        </GlassCard>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface p-3 rounded-xl border border-theme-subtle">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: `All (${stats.total})` },
              { id: 'pending', label: `Awaiting QC (${stats.pending})` },
              { id: 'rework', label: `Rework / Failed (${stats.rework})` },
              { id: 'passed', label: `Passed (${stats.passed})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                filter === t.id
                  ? 'bg-rex-600 text-white shadow-xs'
                  : 'bg-surface2/60 text-secondary hover:text-primary'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="text"
            placeholder="Search WO #, customer, part..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 bg-surface2/50 border border-theme-subtle rounded-lg text-xs text-primary focus:border-rex-500 outline-none"
          />
        </div>
      </div>

      {/* Work Orders QC Table */}
      <GlassCard className="p-0 overflow-hidden border border-theme-subtle">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface2/60 border-b border-theme-subtle text-[10px] font-bold uppercase tracking-wider text-muted">
                <th className="p-3.5">Work Order #</th>
                <th className="p-3.5">Job / Part Description</th>
                <th className="p-3.5">Customer</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-center">QC Checkpoints</th>
                <th className="p-3.5 text-center">Rework Logs</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-theme-subtle">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-muted animate-pulse">
                    Loading Work Orders for QC Inspection...
                  </td>
                </tr>
              ) : filteredWOs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-muted">
                    No Work Orders match this QC filter.
                  </td>
                </tr>
              ) : (
                filteredWOs.map((wo) => (
                  <tr key={wo.id} className="hover:bg-surface2/30 transition-colors">
                    <td className="p-3.5 font-mono font-bold text-primary">
                      {wo.orderNo || wo.id}
                      {wo.quotationNo && (
                        <div className="text-[10px] text-muted font-normal mt-0.5">
                          Quote: {wo.quotationNo}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5">
                      <div className="font-bold text-primary max-w-xs truncate">
                        {wo.title || wo.productName || 'Production Job'}
                      </div>
                      <div className="text-[10.5px] text-muted">Qty: {wo.jobQty || 1}</div>
                    </td>
                    <td className="p-3.5 font-medium text-secondary">
                      {wo.customerName || 'Walk-in Customer'}
                    </td>
                    <td className="p-3.5">
                      {wo.isRework ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-[10.5px] font-bold">
                          <AlertTriangle size={11} /> Rework / Fail
                        </span>
                      ) : wo.isPassed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10.5px] font-bold">
                          <CheckCircle2 size={11} /> QC Passed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-[10.5px] font-bold">
                          <Clock size={11} /> {wo.status || 'QC Pending'}
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 text-center font-mono">
                      {wo.checkpoints.length === 0 ? (
                        <span className="text-muted text-[11px]">No checkpoints</span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 text-[11px]">
                          <span className="text-emerald-600 font-bold">{wo.passedCount}P</span>
                          <span className="text-muted">/</span>
                          <span className="text-amber-600 font-bold">{wo.pendingCount}W</span>
                          {wo.failedCount > 0 && (
                            <>
                              <span className="text-muted">/</span>
                              <span className="text-rose-600 font-bold">{wo.failedCount}F</span>
                            </>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 text-center font-mono">
                      {wo.openReworks > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/10 text-rose-600 font-bold text-[10.5px]">
                          <RotateCcw size={10} /> {wo.openReworks} Open
                        </span>
                      ) : (
                        <span className="text-muted">-</span>
                      )}
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="primary"
                          size="sm"
                          icon={ShieldCheck}
                          onClick={() => openQcModal(wo.id)}
                          className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          Inspect QC
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          icon={ExternalLink}
                          onClick={() => navigate(`/production/work-orders/${wo.id}?tab=qc_rework`)}
                          className="h-7 px-2 text-[11px]"
                          title="Open in Work Order Detail"
                        >
                          Detail
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Inline QC Inspection Hub Modal */}
      <Modal
        isOpen={!!activeWo}
        onClose={() => setActiveWo(null)}
        title={`QC & Inspection — ${activeWo?.orderNo || activeWo?.id || ''}`}
        size="xl"
      >
        {loadingDetail ? (
          <div className="p-10 text-center text-xs text-muted animate-pulse">Loading QC Checkpoints...</div>
        ) : activeWo ? (
          <WorkOrderQCHub
            workOrder={activeWo}
            parsedBoms={activeParsedBoms}
            operations={activeWo.operations || []}
            reworkLogs={activeWo.reworkLogs || []}
            qcInspections={activeWo.qcInspections || []}
            onRefreshWO={refreshActiveWo}
          />
        ) : null}
      </Modal>
    </div>
  );
};

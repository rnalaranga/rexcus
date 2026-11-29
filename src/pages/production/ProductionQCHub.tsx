import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
  Plus,
  Trash2,
  Package,
  Layers,
  Play,
  Flag,
  GripVertical,
  Box,
  GitBranch,
  Send,
  Sliders,
} from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Flow3DVisualizer } from '@/components/production/Flow3DVisualizer';
import { WorkOrderQCHub } from '@/components/production/WorkOrderQCHub';
import {
  fetchWorkOrders,
  fetchWorkOrderById,
  saveWorkOrderQcCheckpoints,
  markWorkOrderReadyForFloor,
} from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';

type QcFilter = 'needs_qc' | 'ready' | 'rework' | 'all';

const QUICK_QC_GATES = [
  { label: 'OD / Bore Check', parameter: 'Diameter / Bore Fit Check', nominalSpec: 'Per Drawing Tolerance' },
  { label: 'Dimension & Length', parameter: 'Critical Dimensions & Length', nominalSpec: '±0.05 mm' },
  { label: 'Thread / Pitch', parameter: 'Thread Gauge / Pitch Check', nominalSpec: 'Go / No-Go' },
  { label: 'Weld / Surface', parameter: 'Weld Integrity & Surface Finish', nominalSpec: 'Visual + Clean' },
  { label: 'Final Inspection', parameter: 'Final Assembly & Runout Check', nominalSpec: '100% Pass' },
];

export const ProductionQCHub: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  const [workOrders, setWorkOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(() => searchParams.get('wo') || '');
  const [filter, setFilter] = useState<QcFilter>('needs_qc');

  // Active Work Order in Visual Block QC Workspace
  const [activeWo, setActiveWo] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [checkpoints, setCheckpoints] = useState<any[]>([]);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [flowMode, setFlowMode] = useState<'2d' | '3d'>('2d');
  const [showAdvancedQcModal, setShowAdvancedQcModal] = useState(false);
  const [savingQc, setSavingQc] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Simple Quick QC Point form for selected step
  const [qcParam, setQcParam] = useState('');
  const [qcSpec, setQcSpec] = useState('');
  const [qcNote, setQcNote] = useState('');
  const [qcStatus, setQcStatus] = useState<'Pending' | 'Pass' | 'Fail'>('Pending');
  const [draggedGateIdx, setDraggedGateIdx] = useState<number | null>(null);

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 3500);
  };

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

  // Parse submitted WOs ONLY (bomSubmitted === true)
  const submittedWOs = useMemo(() => {
    return workOrders
      .filter((wo) => Boolean(wo.bomSubmitted))
      .map((wo) => {
        let cpList: any[] = [];
        try {
          cpList =
            typeof wo.qcCheckpoints === 'string'
              ? JSON.parse(wo.qcCheckpoints || '[]')
              : Array.isArray(wo.qcCheckpoints)
              ? wo.qcCheckpoints
              : [];
        } catch {
          cpList = [];
        }

        let ops: any[] = [];
        try {
          ops = Array.isArray(wo.operations)
            ? wo.operations
            : typeof wo.routes === 'string'
            ? JSON.parse(wo.routes || '[]')
            : [];
        } catch {
          ops = [];
        }

        const reworkLogs = Array.isArray(wo.reworkLogs) ? wo.reworkLogs : [];
        const openReworks = reworkLogs.filter((r: any) => r.status !== 'Resolved').length;
        const passedCount = cpList.filter((c: any) => c.status === 'Pass').length;
        const failedCount = cpList.filter((c: any) => c.status === 'Fail').length;
        const pendingCount = cpList.filter((c: any) => !c.status || c.status === 'Pending').length;

        const st = String(wo.status || '').toLowerCase();
        const isRework = st.includes('rework') || openReworks > 0 || failedCount > 0;
        const isReady = Boolean(wo.qcReadyForFloor);

        return {
          ...wo,
          ops,
          checkpoints: cpList,
          reworkLogs,
          openReworks,
          passedCount,
          failedCount,
          pendingCount,
          isRework,
          isReady,
        };
      })
      .sort((a, b) => {
        const da = new Date(a.bomSubmittedAt || a.updatedAt || 0).getTime();
        const db = new Date(b.bomSubmittedAt || b.updatedAt || 0).getTime();
        return db - da;
      });
  }, [workOrders]);

  const stats = useMemo(() => {
    return {
      all: submittedWOs.length,
      needsQc: submittedWOs.filter((w) => !w.isReady && !w.isRework).length,
      ready: submittedWOs.filter((w) => w.isReady && !w.isRework).length,
      rework: submittedWOs.filter((w) => w.isRework).length,
    };
  }, [submittedWOs]);

  const filteredWOs = useMemo(() => {
    return submittedWOs.filter((w) => {
      if (filter === 'needs_qc' && (w.isReady || w.isRework)) return false;
      if (filter === 'ready' && (!w.isReady || w.isRework)) return false;
      if (filter === 'rework' && !w.isRework) return false;

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          String(w.orderNo || w.id || '').toLowerCase().includes(q) ||
          String(w.title || w.productName || '').toLowerCase().includes(q) ||
          String(w.customerName || w.customerCompany || '').toLowerCase().includes(q) ||
          String(w.quotationNo || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [submittedWOs, filter, search]);

  const openQcWorkspace = async (woId: string) => {
    setLoadingDetail(true);
    try {
      const detail = await fetchWorkOrderById(woId);
      setActiveWo(detail);
      let cp: any[] = [];
      try {
        cp =
          typeof detail?.qcCheckpoints === 'string'
            ? JSON.parse(detail.qcCheckpoints || '[]')
            : Array.isArray(detail?.qcCheckpoints)
            ? detail.qcCheckpoints
            : [];
      } catch {
        cp = [];
      }
      setCheckpoints(cp);
      const ops = Array.isArray(detail?.operations) ? detail.operations : [];
      setSelectedStepId(ops[0]?.id ? String(ops[0].id) : null);
      setQcParam('');
      setQcSpec('');
      setQcNote('');
      setQcStatus('Pending');
    } catch (err) {
      console.error('Failed to load work order detail:', err);
      showToast('error', 'Failed to open Work Order QC workspace');
    } finally {
      setLoadingDetail(false);
    }
  };

  // Auto-open if ?wo= query param matches a submitted WO
  useEffect(() => {
    const woParam = searchParams.get('wo');
    if (woParam && submittedWOs.length > 0 && !activeWo) {
      const found = submittedWOs.find(
        (w) =>
          String(w.id).toLowerCase() === woParam.toLowerCase() ||
          String(w.orderNo || '').toLowerCase() === woParam.toLowerCase()
      );
      if (found) {
        if (found.isReady) setFilter('ready');
        openQcWorkspace(found.id);
      }
    }
  }, [searchParams, submittedWOs]);

  // Parse active WO's adjusted BOM materials & workflow steps
  const activeMaterials = useMemo(() => {
    if (!activeWo) return [];
    let bomArr: any[] = [];
    try {
      bomArr = typeof activeWo.bom === 'string' ? JSON.parse(activeWo.bom || '[]') : activeWo.bom || [];
    } catch {
      bomArr = [];
    }
    const flat: any[] = [];
    let num = 1;
    if (Array.isArray(bomArr)) {
      bomArr.forEach((entry: any) => {
        const list = [
          ...(Array.isArray(entry?.autoMats) ? entry.autoMats : []),
          ...(Array.isArray(entry?.manualMats) ? entry.manualMats : []),
          ...(Array.isArray(entry?.materials) ? entry.materials : []),
        ];
        if (list.length > 0) {
          list.forEach((m: any) => {
            flat.push({
              id: m.id || `mat-${num}`,
              matNumber: m.matNumber || `Mat #${num++}`,
              material: m.material || m.name || 'Raw Material',
              spec: m.rawSpec || m.spec || '',
              qty: Number(m.qty || 1),
              unit: m.unit || 'pcs',
            });
          });
        } else if (entry?.material || entry?.name) {
          flat.push({
            id: entry.id || `mat-${num}`,
            matNumber: entry.matNumber || `Mat #${num++}`,
            material: entry.material || entry.name,
            spec: entry.rawSpec || entry.spec || '',
            qty: Number(entry.qty || 1),
            unit: entry.unit || 'pcs',
          });
        }
      });
    }
    return flat;
  }, [activeWo]);

  const activeSteps = useMemo<any[]>(() => {
    if (!activeWo) return [];
    const ops = Array.isArray(activeWo.operations) ? activeWo.operations : [];
    return ops.map((op: any, idx: number) => ({
      id: String(op.id || `step-${idx + 1}`),
      stepNo: idx + 1,
      processName: op.operationName || op.procName || op.displayOpName || `Step ${idx + 1}`,
      durationValue: Number(op.plannedHours || 1),
      durationUnit: 'hrs' as const,
      materialRefs: Array.isArray(op.materialRefs) ? op.materialRefs : [],
      pieceNote: op.notes || '',
      status: op.status || 'Pending',
      machineId: op.machineId || null,
      raw: op,
    }));
  }, [activeWo]);

  const selectedStep = useMemo(
    () => activeSteps.find((s) => s.id === selectedStepId) || activeSteps[0] || null,
    [activeSteps, selectedStepId]
  );

  const persistCheckpoints = async (nextList: any[], msg?: string) => {
    if (!activeWo?.id) return;
    setSavingQc(true);
    try {
      await saveWorkOrderQcCheckpoints(activeWo.id, nextList);
      setCheckpoints(nextList);
      if (msg) showToast('success', msg);
      await loadWorkOrders();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to save QC checkpoint');
    } finally {
      setSavingQc(false);
    }
  };

  const handleAddQcPoint = async (step: any, override?: { parameter: string; nominalSpec: string }) => {
    if (!step) return;
    const param = (override?.parameter || qcParam).trim();
    if (!param) {
      showToast('error', 'Enter what to check for this QC point');
      return;
    }
    const newCp = {
      id: `qc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      opId: step.id,
      operationName: step.processName,
      checkpointNo: `QC-${checkpoints.length + 1}`,
      parameter: param,
      category: 'Dimensional',
      nominalSpec: (override?.nominalSpec ?? qcSpec).trim() || 'As per drawing',
      unit: 'mm',
      instrument: 'Standard Gauge / Visual',
      samplingFrequency: '100% Check',
      inspectorNotes: qcNote.trim(),
      status: override ? 'Pending' : qcStatus,
      lastInspectedBy: user?.name || 'QC Officer',
      lastInspectedAt: new Date().toISOString(),
    };
    const nextList = [...checkpoints, newCp];
    setSelectedStepId(step.id);
    if (!override) {
      setQcParam('');
      setQcSpec('');
      setQcNote('');
      setQcStatus('Pending');
    }
    await persistCheckpoints(nextList, `QC point added to ${step.processName}`);
  };

  const handleSetPointStatus = async (cpId: string, nextStatus: 'Pending' | 'Pass' | 'Fail') => {
    const nextList = checkpoints.map((c) =>
      c.id === cpId
        ? {
            ...c,
            status: nextStatus,
            lastInspectedBy: user?.name || 'QC Officer',
            lastInspectedAt: new Date().toISOString(),
          }
        : c
    );
    await persistCheckpoints(nextList);
  };

  const handleDeletePoint = async (cpId: string) => {
    const nextList = checkpoints.filter((c) => c.id !== cpId);
    await persistCheckpoints(nextList, 'QC point removed');
  };

  const handleReadyToFloor = async () => {
    if (!activeWo?.id) return;
    setSavingQc(true);
    try {
      await markWorkOrderReadyForFloor(activeWo.id, {
        checkpoints,
        readyBy: user?.name || 'QC Officer',
        ready: true,
      });
      setActiveWo((prev: any) => (prev ? { ...prev, qcReadyForFloor: true } : prev));
      showToast('success', `${activeWo.orderNo || activeWo.id} released to Floor Planning!`);
      await loadWorkOrders();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to mark Ready for Floor');
    } finally {
      setSavingQc(false);
    }
  };

  const getStepCheckpoints = (step: any) =>
    checkpoints.filter(
      (c) =>
        String(c.opId || '') === String(step.id) ||
        String(c.operationName || '').toLowerCase() === String(step.processName || '').toLowerCase()
    );

  return (
    <div className="space-y-5 animate-fade-in pb-12">
      {toast && (
        <div
          className={`fixed top-4 right-4 z-[80] px-4 py-2.5 rounded-xl shadow-xl border text-xs font-bold flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          {toast.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-theme-subtle">
        <div>
          <h1 className="text-xl font-black text-primary tracking-tight flex items-center gap-2">
            <ShieldCheck size={22} className="text-emerald-500" />
            QC &amp; Workflow Gate Planning
          </h1>
          <p className="text-xs text-secondary mt-1">
            Shows only Designer-submitted Work Orders. Click or drag QC gates onto workflow steps, then mark <strong>Ready to Floor</strong>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={ArrowRight}
            onClick={() => navigate('/production/planning')}
            className="text-xs"
          >
            Go to Floor Planning
          </Button>
          <Button variant="outline" size="sm" icon={RefreshCw} onClick={loadWorkOrders} className="text-xs">
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Blocks */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <GlassCard
          onClick={() => setFilter('needs_qc')}
          className={`p-4 rounded-xl cursor-pointer transition-all border-l-4 border-l-amber-500 ${
            filter === 'needs_qc' ? 'ring-1 ring-amber-500/40' : ''
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Needs QC Plan</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1 font-mono">{stats.needsQc}</div>
        </GlassCard>

        <GlassCard
          onClick={() => setFilter('ready')}
          className={`p-4 rounded-xl cursor-pointer transition-all border-l-4 border-l-emerald-500 ${
            filter === 'ready' ? 'ring-1 ring-emerald-500/40' : ''
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Ready for Floor</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 font-mono">{stats.ready}</div>
        </GlassCard>

        <GlassCard
          onClick={() => setFilter('rework')}
          className={`p-4 rounded-xl cursor-pointer transition-all border-l-4 border-l-rose-500 ${
            filter === 'rework' ? 'ring-1 ring-rose-500/40' : ''
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Rework / Fail</div>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1 font-mono">{stats.rework}</div>
        </GlassCard>

        <GlassCard
          onClick={() => setFilter('all')}
          className={`p-4 rounded-xl cursor-pointer transition-all border-l-4 border-l-indigo-500 ${
            filter === 'all' ? 'ring-1 ring-indigo-500/40' : ''
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">All Submitted</div>
          <div className="text-2xl font-black text-primary mt-1 font-mono">{stats.all}</div>
        </GlassCard>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface p-3 rounded-xl border border-theme-subtle">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'needs_qc', label: `Needs QC Plan (${stats.needsQc})` },
              { id: 'ready', label: `Ready for Floor (${stats.ready})` },
              { id: 'rework', label: `Rework / Fail (${stats.rework})` },
              { id: 'all', label: `All Submitted (${stats.all})` },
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

        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="text"
            placeholder="Search submitted WO #, customer, part..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 bg-surface2/50 border border-theme-subtle rounded-lg text-xs text-primary focus:border-rex-500 outline-none"
          />
        </div>
      </div>

      {/* Submitted Work Orders Block Cards */}
      {loading ? (
        <GlassCard className="p-12 text-center rounded-xl text-xs text-muted animate-pulse">
          Loading Designer-Submitted Work Orders...
        </GlassCard>
      ) : filteredWOs.length === 0 ? (
        <GlassCard className="p-12 text-center rounded-xl text-xs text-muted">
          No Designer-submitted Work Orders match this filter. Once a Designer finalizes &amp; submits BOM + Workflow steps, it appears here.
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredWOs.map((wo) => (
            <GlassCard
              key={wo.id}
              className="p-4 rounded-xl border border-theme-subtle hover:border-emerald-500/40 transition-all shadow-xs"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 font-mono font-bold text-xs">
                      {wo.orderNo || wo.id}
                    </span>
                    {wo.quotationNo && (
                      <span className="px-2 py-0.5 rounded-md bg-surface2 text-muted font-mono text-[11px] border border-theme-subtle">
                        Quote: {wo.quotationNo}
                      </span>
                    )}
                    {wo.isRework ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-[11px] font-bold">
                        <AlertTriangle size={12} /> Rework / Fail
                      </span>
                    ) : wo.isReady ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[11px] font-bold">
                        <CheckCircle2 size={12} /> Ready for Floor
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-[11px] font-bold">
                        <Clock size={12} /> Needs QC Points
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-surface2 text-secondary font-mono text-[11px] border border-theme-subtle">
                      QC Points: <strong>{wo.checkpoints.length}</strong>
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-primary truncate">
                      {wo.title || wo.productName || 'Production Job'}
                    </h3>
                    <p className="text-xs text-secondary mt-0.5">
                      {wo.customerCompany || wo.customerName || 'Customer'} &middot; Qty: <strong className="font-mono">{wo.jobQty || 1}</strong>
                      {wo.bomSubmittedAt && (
                        <span className="text-muted"> &middot; Submitted {formatDate(wo.bomSubmittedAt)}</span>
                      )}
                    </p>
                  </div>

                  {/* Mini Visual Workflow Blocks */}
                  {wo.ops.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-1">
                      {wo.ops.map((op: any, idx: number) => {
                        const opName = op.operationName || op.procName || `Step ${idx + 1}`;
                        const hasQc = wo.checkpoints.some(
                          (c: any) =>
                            String(c.opId || '') === String(op.id) ||
                            String(c.operationName || '').toLowerCase() === String(opName).toLowerCase()
                        );
                        return (
                          <React.Fragment key={op.id || idx}>
                            {idx > 0 && <ArrowRight size={12} className="text-muted shrink-0" />}
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                                hasQc
                                  ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-surface2/80 border-theme-subtle text-primary'
                              }`}
                            >
                              {hasQc && <ShieldCheck size={11} className="text-emerald-500 shrink-0" />}
                              <span>{opName}</span>
                            </span>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="primary"
                    size="sm"
                    icon={ShieldCheck}
                    onClick={() => openQcWorkspace(wo.id)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                  >
                    {wo.isReady ? 'Review QC & Flow' : 'Add QC Points'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={ExternalLink}
                    onClick={() => navigate(`/production/work-orders/${wo.id}?tab=qc_rework`)}
                    className="text-xs"
                    title="Open Work Order Detail"
                  />
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {/* Visual Block Workflow QC Modal */}
      <Modal
        isOpen={Boolean(activeWo) || loadingDetail}
        onClose={() => {
          setActiveWo(null);
          setLoadingDetail(false);
          setShowAdvancedQcModal(false);
        }}
        title={
          activeWo
            ? `QC Workflow Planner — ${activeWo.orderNo || activeWo.id}`
            : 'Loading QC Workflow...'
        }
        size="xl"
      >
        {loadingDetail || !activeWo ? (
          <div className="p-12 text-center text-xs text-muted animate-pulse">
            Loading Adjusted BOM &amp; Workflow Diagram...
          </div>
        ) : (
          <div className="space-y-4 max-h-[82vh] overflow-y-auto pr-1">
            {/* Top Banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-surface2/50 border border-theme-subtle">
              <div>
                <div className="text-sm font-black text-primary">
                  {activeWo.title || activeWo.productName || 'Production Job'}
                </div>
                <div className="text-xs text-secondary mt-0.5">
                  {activeWo.customerCompany || activeWo.customerName || 'Customer'} &middot; Qty:{' '}
                  <strong className="font-mono text-primary">{activeWo.jobQty || 1}</strong> &middot;{' '}
                  <strong className="text-emerald-600">{checkpoints.length}</strong> QC Point(s) placed
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center bg-surface border border-theme-subtle rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setFlowMode('2d')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 ${
                      flowMode === '2d' ? 'bg-rex-600 text-white' : 'text-muted hover:text-primary'
                    }`}
                  >
                    <GitBranch size={12} /> 2D Blocks
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlowMode('3d')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 ${
                      flowMode === '3d' ? 'bg-indigo-600 text-white' : 'text-muted hover:text-primary'
                    }`}
                  >
                    <Box size={12} /> 3D View
                  </button>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  icon={Sliders}
                  onClick={() => setShowAdvancedQcModal(true)}
                  className="text-xs"
                >
                  Detailed QC Sheet
                </Button>

                <Button
                  variant="primary"
                  size="sm"
                  icon={Send}
                  loading={savingQc}
                  onClick={handleReadyToFloor}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                >
                  {activeWo.qcReadyForFloor ? 'Ready for Floor (Update)' : 'Approve & Ready to Floor'}
                </Button>
              </div>
            </div>

            {/* Section 1: Adjusted BOM Summary Blocks */}
            <div className="p-3.5 rounded-xl bg-surface border border-theme-subtle space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <Package size={14} className="text-amber-500" /> Adjusted BOM ({activeMaterials.length})
                </h4>
              </div>
              {activeMaterials.length === 0 ? (
                <p className="text-xs text-muted italic">No materials recorded in BOM.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {activeMaterials.map((m) => (
                    <div
                      key={m.id}
                      className="px-3 py-1.5 rounded-lg bg-surface2/60 border border-theme-subtle text-xs flex items-center gap-2"
                    >
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{m.matNumber}</span>
                      <span className="font-semibold text-primary">{m.material}</span>
                      {m.spec && <span className="text-muted">({m.spec})</span>}
                      <span className="font-mono text-secondary font-bold">
                        × {m.qty} {m.unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Section 2: Draggable QC Gate Chips + Visual Workflow Drawing */}
            <div className="p-3.5 rounded-xl bg-surface border border-theme-subtle space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <Layers size={14} className="text-rex-500" /> Workflow Drawing — Click or Drop QC Gates onto Steps
                </h4>
                <span className="text-[11px] text-muted">
                  Click any step block below or drag a QC gate onto it
                </span>
              </div>

              {/* Draggable Quick QC Gates Palette */}
              <div className="flex items-center gap-1.5 flex-wrap p-2 rounded-lg bg-surface2/40 border border-dashed border-theme-subtle">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted px-1">
                  Drag QC Gate:
                </span>
                {QUICK_QC_GATES.map((gate, gIdx) => (
                  <div
                    key={gate.label}
                    draggable
                    onDragStart={() => setDraggedGateIdx(gIdx)}
                    onDragEnd={() => setDraggedGateIdx(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-bold cursor-grab active:cursor-grabbing select-none"
                    title={`Drag onto any workflow step to add "${gate.parameter}"`}
                  >
                    <GripVertical size={11} className="opacity-60" />
                    <ShieldCheck size={11} />
                    <span>{gate.label}</span>
                  </div>
                ))}
              </div>

              {activeSteps.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted border border-dashed border-theme-subtle rounded-xl">
                  No workflow steps found on this Work Order.
                </div>
              ) : flowMode === '3d' ? (
                <Flow3DVisualizer
                  materials={activeMaterials}
                  routes={activeSteps}
                  partName={activeWo.title || activeWo.productName || 'Job'}
                  selectedStepId={selectedStep?.id || null}
                  onSelectStep={(id) => setSelectedStepId(id)}
                />
              ) : (
                <div className="flex items-center gap-2 overflow-x-auto pb-2 pt-1">
                  <div className="px-3 py-2.5 rounded-xl bg-rex-600 text-white font-bold text-xs shrink-0 flex items-center gap-1.5 shadow-xs">
                    <Play size={11} className="fill-white" />
                    <span>RAW STOCK</span>
                  </div>

                  {activeSteps.map((step) => {
                    const stepCps = getStepCheckpoints(step);
                    const isSelected = selectedStep?.id === step.id;
                    const hasFail = stepCps.some((c) => c.status === 'Fail');
                    const allPass = stepCps.length > 0 && stepCps.every((c) => c.status === 'Pass');

                    return (
                      <React.Fragment key={step.id}>
                        <div className="flex items-center shrink-0 text-muted">
                          <div className="w-4 h-0.5 bg-theme-subtle" />
                          <ArrowRight size={13} className="-ml-1" />
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedStepId(step.id)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (draggedGateIdx !== null) {
                              const gate = QUICK_QC_GATES[draggedGateIdx];
                              setDraggedGateIdx(null);
                              if (gate) handleAddQcPoint(step, gate);
                            }
                          }}
                          className={`text-left p-3 rounded-xl border-2 shrink-0 min-w-[185px] space-y-1.5 transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-rex-500/10 border-rex-500 shadow-sm ring-2 ring-rex-500/20'
                              : stepCps.length > 0
                              ? 'bg-emerald-500/5 border-emerald-500/40 hover:border-emerald-500'
                              : 'bg-surface2/40 border-theme-subtle hover:border-rex-500/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2 py-0.5 rounded bg-surface border border-theme-subtle font-mono font-bold text-[10px] text-primary">
                              STEP {step.stepNo}
                            </span>
                            <span className="font-mono text-[10.5px] text-muted">{step.durationValue}h</span>
                          </div>

                          <div className="text-xs font-bold text-primary truncate">{step.processName}</div>

                          <div className="pt-0.5">
                            {stepCps.length === 0 ? (
                              <span className="inline-flex items-center gap-1 text-[10.5px] text-muted">
                                <Plus size={10} /> Click / Drop QC Point
                              </span>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                                  hasFail
                                    ? 'bg-rose-500/15 text-rose-600'
                                    : allPass
                                    ? 'bg-emerald-500/15 text-emerald-600'
                                    : 'bg-amber-500/15 text-amber-600'
                                }`}
                              >
                                <ShieldCheck size={11} /> {stepCps.length} QC Point{stepCps.length > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        </button>
                      </React.Fragment>
                    );
                  })}

                  <div className="flex items-center shrink-0 text-emerald-500/60">
                    <div className="w-4 h-0.5 bg-emerald-500/40" />
                    <ArrowRight size={13} className="-ml-1" />
                  </div>

                  <div className="px-3 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs shrink-0 flex items-center gap-1.5 shadow-xs">
                    <Flag size={11} />
                    <span>READY FOR FLOOR</span>
                  </div>
                </div>
              )}
            </div>

            {/* Section 3: Add & Manage QC Points for Selected Workflow Step */}
            {selectedStep && (
              <div className="p-4 rounded-xl bg-surface2/40 border border-theme-subtle space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-primary flex items-center gap-2">
                    <ShieldCheck size={15} className="text-emerald-500" />
                    QC Points at Step {selectedStep.stepNo}: {selectedStep.processName}
                  </h4>
                  <span className="text-[11px] font-mono text-muted">
                    {getStepCheckpoints(selectedStep).length} checkpoint(s)
                  </span>
                </div>

                {/* Simple 1-Row Add Form */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-surface p-3 rounded-xl border border-theme-subtle">
                  <div className="sm:col-span-4">
                    <label className="block text-[10px] font-bold uppercase text-muted mb-1">
                      What to Check (QC Point) *
                    </label>
                    <input
                      type="text"
                      value={qcParam}
                      onChange={(e) => setQcParam(e.target.value)}
                      placeholder="e.g. Shaft OD, Bore Fit, Weld..."
                      className="w-full px-2.5 py-1.5 rounded-lg bg-surface2/60 border border-theme-subtle text-xs text-primary outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-bold uppercase text-muted mb-1">
                      Target / Spec
                    </label>
                    <input
                      type="text"
                      value={qcSpec}
                      onChange={(e) => setQcSpec(e.target.value)}
                      placeholder="e.g. 50mm ±0.02"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-surface2/60 border border-theme-subtle text-xs text-primary outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-bold uppercase text-muted mb-1">
                      Note / Status
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={qcNote}
                        onChange={(e) => setQcNote(e.target.value)}
                        placeholder="Optional note..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-surface2/60 border border-theme-subtle text-xs text-primary outline-none focus:border-emerald-500"
                      />
                      <select
                        value={qcStatus}
                        onChange={(e) => setQcStatus(e.target.value as any)}
                        className="px-2 py-1.5 rounded-lg bg-surface2/60 border border-theme-subtle text-xs font-bold text-primary outline-none"
                      >
                        <option value="Pending">Pending</option>
                        <option value="Pass">Pass</option>
                        <option value="Fail">Fail</option>
                      </select>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <Button
                      variant="primary"
                      size="sm"
                      icon={Plus}
                      loading={savingQc}
                      onClick={() => handleAddQcPoint(selectedStep)}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      Add QC
                    </Button>
                  </div>
                </div>

                {/* Existing Checkpoints at this Step */}
                <div className="space-y-2">
                  {getStepCheckpoints(selectedStep).length === 0 ? (
                    <p className="text-xs text-muted italic py-2 text-center">
                      No QC points on {selectedStep.processName} yet — drag a QC gate above or add one here.
                    </p>
                  ) : (
                    getStepCheckpoints(selectedStep).map((cp) => (
                      <div
                        key={cp.id}
                        className="p-3 rounded-xl bg-surface border border-theme-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-[11px] text-muted">{cp.checkpointNo}</span>
                            <span className="text-xs font-bold text-primary">{cp.parameter}</span>
                            {cp.nominalSpec && (
                              <span className="px-2 py-0.5 rounded bg-surface2 text-secondary font-mono text-[10.5px]">
                                {cp.nominalSpec}
                              </span>
                            )}
                          </div>
                          {cp.inspectorNotes && (
                            <p className="text-[11px] text-muted mt-0.5">{cp.inspectorNotes}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {(['Pending', 'Pass', 'Fail'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleSetPointStatus(cp.id, st)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                                (cp.status || 'Pending') === st
                                  ? st === 'Pass'
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : st === 'Fail'
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : 'bg-amber-500 text-white border-amber-500'
                                  : 'bg-surface2/50 text-muted border-theme-subtle hover:text-primary'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => handleDeletePoint(cp.id)}
                            className="p-1.5 rounded-lg text-muted hover:text-rose-500 hover:bg-rose-500/10"
                            title="Delete QC Point"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Optional Detailed QC Modal (Full Measurements / Calibration / NCR) */}
      <Modal
        isOpen={showAdvancedQcModal && Boolean(activeWo)}
        onClose={() => setShowAdvancedQcModal(false)}
        title={activeWo ? `Detailed QC Inspection Sheet — ${activeWo.orderNo || activeWo.id}` : 'Detailed QC'}
        size="xl"
      >
        {activeWo && (
          <div className="max-h-[82vh] overflow-y-auto pr-1">
            <WorkOrderQCHub
              workOrder={activeWo}
              parsedBoms={
                typeof activeWo.bom === 'string'
                  ? (() => {
                      try {
                        return JSON.parse(activeWo.bom || '[]');
                      } catch {
                        return [];
                      }
                    })()
                  : activeWo.bom || []
              }
              operations={activeWo.operations || []}
              reworkLogs={activeWo.reworkLogs || []}
              qcInspections={activeWo.qcInspections || []}
              onRefreshWO={() => openQcWorkspace(activeWo.id)}
            />
          </div>
        )}
      </Modal>
    </div>
  );
};

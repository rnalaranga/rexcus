import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Factory,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  User,
  Wrench,
  Search,
  RotateCcw,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  ExternalLink,
  X,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Package,
} from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { formatDate } from '@/lib/utils';

const API_URL = import.meta.env.VITE_API_URL || '/api';

export function computeDueUrgency(targetDateStr?: string) {
  if (!targetDateStr) {
    return {
      status: 'none' as const,
      label: 'No Due Date',
      badgeClass: 'bg-surface2 text-muted border-theme-subtle',
      daysDiff: 999,
    };
  }
  const target = new Date(targetDateStr);
  target.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysDiff = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (daysDiff < 0) {
    return {
      status: 'overdue' as const,
      label: `Overdue ${Math.abs(daysDiff)}d`,
      badgeClass: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30 font-bold',
      daysDiff,
    };
  }
  if (daysDiff === 0) {
    return {
      status: 'today' as const,
      label: 'Due Today',
      badgeClass: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40 font-bold',
      daysDiff,
    };
  }
  if (daysDiff <= 7) {
    return {
      status: 'this_week' as const,
      label: `Due in ${daysDiff}d`,
      badgeClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/25 font-semibold',
      daysDiff,
    };
  }
  return {
    status: 'future' as const,
    label: `Due in ${daysDiff}d`,
    badgeClass: 'bg-surface2 text-secondary border-theme-subtle',
    daysDiff,
  };
}

function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + deltaDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const WorkshopPlanning: React.FC = () => {
  const navigate = useNavigate();

  const [workOrders, setWorkOrders] = useState<any[]>([]);
  const [machineries, setMachineries] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [dateScope, setDateScope] = useState<'day' | 'all'>('day');
  const [shiftHours] = useState<number>(8.0);
  const [searchQuery, setSearchQuery] = useState('');
  const [machineFilter, setMachineFilter] = useState<string>('all');
  const [stationTypeFilter, setStationTypeFilter] = useState<string>('all');

  // Drag & Drop state
  const [draggedOp, setDraggedOp] = useState<any | null>(null);
  const [dragOverMachineId, setDragOverMachineId] = useState<string | null>(null);

  // Assign Modal State
  const [assigningOp, setAssigningOp] = useState<any | null>(null);
  const [targetMachineId, setTargetMachineId] = useState<string>('');
  const [targetEmployeeId, setTargetEmployeeId] = useState<string>('');
  const [targetDate, setTargetDate] = useState<string>(selectedDate);
  const [savingAssign, setSavingAssign] = useState(false);
  const [viewingMaterialsOp, setViewingMaterialsOp] = useState<any | null>(null);

  const showToast = (type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 3500);
  };

  const loadFloorData = useCallback(async () => {
    setLoading(true);
    try {
      const [woRes, machRes, empRes] = await Promise.all([
        fetch(`${API_URL}/production/work-orders`).then((r) => r.json()).catch(() => []),
        fetch(`${API_URL}/production/machineries`).then((r) => r.json()).catch(() => []),
        fetch(`${API_URL}/hr/employees`).then((r) => r.json()).catch(() => []),
      ]);
      setWorkOrders(Array.isArray(woRes) ? woRes : []);
      setMachineries(Array.isArray(machRes) ? machRes : []);
      setEmployees(Array.isArray(empRes) ? empRes : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFloorData();
  }, [loadFloorData]);

  // Flatten operations from Work Orders
  const allOperations = useMemo(() => {
    const ops: any[] = [];
    workOrders.forEach((wo) => {
      const woStatus = String(wo.status || '').toLowerCase();
      if (
        wo.isFullyDispatched ||
        Number(wo.dispatchedQty || 0) >= Math.max(1, Number(wo.jobQty || 1)) ||
        ['completed', 'closed', 'dispatched', 'fully dispatched', 'cancelled'].includes(woStatus)
      ) {
        return;
      }
      const urgency = computeDueUrgency(wo.dueDate || wo.deliveryDate);

      let plannedMaterials: any[] = [];
      try {
        const rawBom = typeof wo.bom === 'string' ? JSON.parse(wo.bom || '[]') : (wo.bom || []);
        if (Array.isArray(rawBom)) {
          let matIdx = 1;
          rawBom.forEach((b: any) => {
            if (b && (b.autoMats || b.manualMats || b.materials)) {
              const mats = [...(b.autoMats || []), ...(b.manualMats || []), ...(b.materials || [])];
              mats.forEach((m: any) => {
                plannedMaterials.push({
                  matNumber: m.matNumber || `Mat #${matIdx++}`,
                  partTitle: b.title || b.partName || '',
                  material: m.material || m.name || 'Raw Material',
                  profile: m.profile || 'Raw Stock',
                  spec: m.rawSpec !== undefined ? m.rawSpec : String(m.spec || '').replace(/^\[Mat #\d+\]\s*/, ''),
                  qty: Number(m.qty || 1),
                  unit: m.unit || 'pcs',
                });
              });
            } else if (b && (b.material || b.name)) {
              plannedMaterials.push({
                matNumber: b.matNumber || `Mat #${matIdx++}`,
                partTitle: '',
                material: b.material || b.name || 'Raw Material',
                profile: b.profile || 'Raw Stock',
                spec: b.rawSpec || b.spec || b.notes || '',
                qty: Number(b.qty || 1),
                unit: b.unit || 'pcs',
              });
            }
          });
        }
      } catch {
        plannedMaterials = [];
      }

      let qcPoints: any[] = [];
      try {
        qcPoints =
          typeof wo.qcCheckpoints === 'string'
            ? JSON.parse(wo.qcCheckpoints || '[]')
            : Array.isArray(wo.qcCheckpoints)
            ? wo.qcCheckpoints
            : [];
      } catch {
        qcPoints = [];
      }

      const woOps = Array.isArray(wo.operations) ? wo.operations : [];
      woOps.forEach((op: any) => {
        if (String(op.status || '').toLowerCase() === 'completed') return;
        const stepQcPoints = qcPoints.filter(
          (c: any) =>
            String(c.opId || '') === String(op.id) ||
            String(c.operationName || '').toLowerCase() === String(op.operationName || op.procName || '').toLowerCase()
        );
        ops.push({
          ...op,
          woId: wo.id,
          woNo: wo.orderNo || wo.id,
          woTitle: wo.title || wo.productName || 'Production Job',
          customerName: wo.customerCompany || wo.customerName || 'Customer',
          dueDate: wo.dueDate || wo.deliveryDate || '',
          qcReadyForFloor: Boolean(wo.qcReadyForFloor),
          bomSubmitted: Boolean(wo.bomSubmitted),
          plannedMaterials,
          stepQcPoints,
          urgency,
          plannedHrs: Number(op.plannedHours || 1),
        });
      });
    });

    return ops.sort((a, b) => a.urgency.daysDiff - b.urgency.daysDiff);
  }, [workOrders]);

  // Unassigned Queue: Strictly shows steps from QC-approved ("Ready to Floor") Work Orders
  const unassignedOps = useMemo(() => {
    return allOperations.filter((op) => {
      if (op.machineId) return false;
      if (!op.qcReadyForFloor) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          String(op.operationName || '').toLowerCase().includes(q) ||
          String(op.woNo || '').toLowerCase().includes(q) ||
          String(op.woTitle || '').toLowerCase().includes(q) ||
          String(op.customerName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allOperations, searchQuery]);

  // Scheduled Ops: All scheduled ops, and day-filtered ops for selectedDate
  const scheduledOpsAll = useMemo(() => allOperations.filter((op) => Boolean(op.machineId)), [allOperations]);
  const scheduledOpsForDay = useMemo(() => {
    if (dateScope === 'all') return scheduledOpsAll;
    return scheduledOpsAll.filter((op) => {
      const opDate = op.scheduledStart ? String(op.scheduledStart).slice(0, 10) : '';
      return opDate === selectedDate;
    });
  }, [scheduledOpsAll, dateScope, selectedDate]);

  const inProgressOps = useMemo(
    () => scheduledOpsForDay.filter((op) => String(op.status || '').toLowerCase() === 'in progress'),
    [scheduledOpsForDay]
  );

  // Station Types (Lathe, Milling, Welding, etc.) derived from machineries
  const stationTypes = useMemo(() => {
    const types = new Set<string>();
    machineries.forEach((m) => {
      const t = String(m.type || m.name || '').trim();
      if (t) types.add(t);
    });
    return Array.from(types);
  }, [machineries]);

  // Daily load summary per Station Type for selectedDate
  const dailyTypeSummary = useMemo(() => {
    const map: Record<string, { jobs: number; hours: number }> = {};
    scheduledOpsForDay.forEach((op) => {
      const m = machineries.find((mac) => String(mac.id) === String(op.machineId));
      const key = String(m?.type || m?.name || 'Other').trim();
      if (!map[key]) map[key] = { jobs: 0, hours: 0 };
      map[key].jobs += 1;
      map[key].hours += Number(op.plannedHrs || 0);
    });
    return Object.entries(map);
  }, [scheduledOpsForDay, machineries]);

  const visibleMachines = useMemo(() => {
    return machineries.filter((m) => {
      if (machineFilter !== 'all' && String(m.id) !== machineFilter) return false;
      if (stationTypeFilter !== 'all') {
        const t = String(m.type || m.name || '').trim().toLowerCase();
        if (t !== stationTypeFilter.toLowerCase()) return false;
      }
      return true;
    });
  }, [machineries, machineFilter, stationTypeFilter]);

  const assignOpToMachine = async (op: any, machineId: string, dateStr: string, employeeId?: string | null) => {
    try {
      const res = await fetch(`${API_URL}/production/operations/${op.id}/assign`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          machineId,
          employeeId: employeeId !== undefined ? employeeId : op.employeeId || null,
          scheduledStart: `${dateStr} 08:00:00`,
          scheduledEnd: `${dateStr} 17:00:00`,
        }),
      });
      if (!res.ok) throw new Error('Failed to assign operation');
      const mach = machineries.find((m) => String(m.id) === String(machineId));
      showToast('success', `${op.woNo} (${op.operationName}) scheduled on ${mach?.name || 'Machine'} for ${dateStr}`);
      await loadFloorData();
    } catch (err: any) {
      showToast('error', err?.message || 'Assignment failed');
    }
  };

  const openAssignModal = (op: any, preselectedMachineId?: string) => {
    setAssigningOp(op);
    const opNameLower = String(op.operationName || '').toLowerCase();
    const matchedMachine =
      preselectedMachineId ||
      op.machineId ||
      machineries.find((m) => opNameLower.includes(String(m.type || m.name || '').toLowerCase()))?.id ||
      machineries[0]?.id ||
      '';
    setTargetMachineId(matchedMachine);
    setTargetEmployeeId(op.employeeId || employees[0]?.id || '');
    setTargetDate(op.scheduledStart ? String(op.scheduledStart).slice(0, 10) : selectedDate);
  };

  const handleSaveAssign = async () => {
    if (!assigningOp) return;
    setSavingAssign(true);
    try {
      await assignOpToMachine(assigningOp, targetMachineId, targetDate, targetEmployeeId || null);
      setAssigningOp(null);
    } finally {
      setSavingAssign(false);
    }
  };

  const handleUnassign = async (opId: string) => {
    try {
      const res = await fetch(`${API_URL}/production/operations/${opId}/assign`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          machineId: null,
          employeeId: null,
          scheduledStart: null,
          scheduledEnd: null,
        }),
      });
      if (!res.ok) throw new Error('Failed to unassign');
      showToast('success', 'Moved back to Ready-to-Floor queue.');
      await loadFloorData();
    } catch (err: any) {
      showToast('error', err?.message || 'Unassign failed');
    }
  };

  const handleAutoPlan = async () => {
    if (unassignedOps.length === 0 || machineries.length === 0) return;
    try {
      const slice = unassignedOps.slice(0, 15);
      await Promise.all(
        slice.map((op, idx) => {
          const opLower = String(op.operationName || '').toLowerCase();
          const match =
            machineries.find((m) => {
              const t = String(m.type || m.name || '').toLowerCase();
              return t && (opLower.includes(t) || t.includes(opLower.split(' ')[0]));
            }) || machineries[idx % machineries.length];
          const empId = employees[idx % Math.max(employees.length, 1)]?.id || null;
          return fetch(`${API_URL}/production/operations/${op.id}/assign`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              machineId: match.id,
              employeeId: empId,
              scheduledStart: `${selectedDate} 08:00:00`,
              scheduledEnd: `${selectedDate} 17:00:00`,
            }),
          });
        })
      );
      showToast('success', `Auto-scheduled ${slice.length} operation(s) for ${selectedDate}.`);
      await loadFloorData();
    } catch (err: any) {
      showToast('error', err?.message || 'Auto-plan failed');
    }
  };

  return (
    <div className="space-y-5 animate-fade-in pb-12">
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-2.5 rounded-xl shadow-xl border text-xs font-bold flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          {toast.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header + Date Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-theme-subtle">
        <div>
          <h1 className="text-xl font-black text-primary tracking-tight flex items-center gap-2">
            <Factory size={20} className="text-rex-500" />
            Daily Floor &amp; Machine Planning
          </h1>
          <p className="text-xs text-secondary mt-1">
            Drag Ready-to-Floor steps onto Lathe, Milling &amp; workshop bays to schedule jobs for <strong>{formatDate(selectedDate)}</strong>.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-surface border border-theme-subtle rounded-xl p-1 gap-1">
            <button
              type="button"
              onClick={() => {
                setDateScope('day');
                setSelectedDate((d) => shiftIsoDate(d, -1));
              }}
              className="p-1.5 rounded-lg hover:bg-surface2 text-muted hover:text-primary"
              title="Previous Day"
            >
              <ChevronLeft size={14} />
            </button>
            <div className="flex items-center gap-1.5 px-2 text-xs">
              <Calendar size={13} className="text-rex-500" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setDateScope('day');
                  setSelectedDate(e.target.value);
                }}
                className="bg-transparent font-mono font-bold text-primary outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setDateScope('day');
                setSelectedDate((d) => shiftIsoDate(d, 1));
              }}
              className="p-1.5 rounded-lg hover:bg-surface2 text-muted hover:text-primary"
              title="Next Day"
            >
              <ChevronRight size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                setDateScope('day');
                setSelectedDate(todayStr);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                dateScope === 'day' && selectedDate === todayStr
                  ? 'bg-rex-600 text-white'
                  : 'bg-surface2 text-secondary hover:text-primary'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setDateScope((s) => (s === 'day' ? 'all' : 'day'))}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                dateScope === 'all' ? 'bg-indigo-600 text-white' : 'bg-surface2 text-secondary hover:text-primary'
              }`}
              title="Toggle between Selected Day only or All Scheduled Dates"
            >
              {dateScope === 'all' ? 'All Dates' : 'Day Only'}
            </button>
          </div>

          <Button variant="outline" size="sm" icon={RefreshCw} onClick={loadFloorData} className="text-xs">
            Refresh
          </Button>
          {unassignedOps.length > 0 && (
            <Button
              variant="primary"
              size="sm"
              icon={Sparkles}
              onClick={handleAutoPlan}
              className="bg-indigo-600 hover:bg-indigo-700 text-xs text-white"
            >
              Auto-Assign ({unassignedOps.length})
            </Button>
          )}
        </div>
      </div>

      {/* Floor KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <GlassCard className="p-4 rounded-xl border-l-4 border-l-amber-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Ready for Floor Queue</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1 font-mono">
            {unassignedOps.length}
          </div>
        </GlassCard>
        <GlassCard className="p-4 rounded-xl border-l-4 border-l-blue-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
            {dateScope === 'day' ? `Scheduled (${formatDate(selectedDate)})` : 'All Scheduled Jobs'}
          </div>
          <div className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1 font-mono">
            {scheduledOpsForDay.length}
          </div>
        </GlassCard>
        <GlassCard className="p-4 rounded-xl border-l-4 border-l-emerald-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">In Progress Now</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 font-mono">
            {inProgressOps.length}
          </div>
        </GlassCard>
        <GlassCard className="p-4 rounded-xl border-l-4 border-l-indigo-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Active Machine Bays</div>
          <div className="text-2xl font-black text-primary mt-1 font-mono">{machineries.length}</div>
        </GlassCard>
      </div>

      {/* Daily Station Breakdown Pills (Lathe / Milling / Welding for selectedDate) */}
      {dailyTypeSummary.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap bg-surface p-3 rounded-xl border border-theme-subtle">
          <span className="text-[11px] font-black uppercase tracking-wider text-muted mr-1">
            {dateScope === 'day' ? `${formatDate(selectedDate)} Load:` : 'Total Station Load:'}
          </span>
          {dailyTypeSummary.map(([type, info]) => (
            <button
              key={type}
              type="button"
              onClick={() => setStationTypeFilter((prev) => (prev === type ? 'all' : type))}
              className={`px-3 py-1 rounded-lg text-xs font-bold border transition-all ${
                stationTypeFilter === type
                  ? 'bg-rex-600 text-white border-rex-600'
                  : 'bg-surface2/60 text-primary border-theme-subtle hover:border-rex-500/50'
              }`}
            >
              {type}: <span className="font-mono">{info.jobs} job{info.jobs > 1 ? 's' : ''}</span> ({info.hours.toFixed(1)}h)
            </button>
          ))}
        </div>
      )}

      {/* 2-Column Drag & Drop Floor Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (4 cols): Ready-for-Floor Unassigned Route Steps */}
        <GlassCard className="lg:col-span-4 p-4 rounded-xl space-y-3">
          <div className="flex items-center justify-between border-b border-theme-subtle pb-2.5">
            <div>
              <h2 className="text-xs font-black uppercase tracking-wider text-primary">
                Ready-to-Floor Steps ({unassignedOps.length})
              </h2>
              <p className="text-[11px] text-muted">Drag a block onto a machine bay or click Assign</p>
            </div>
          </div>

          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              placeholder="Search WO #, part, step (Lathe/Milling)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 bg-surface2/50 border border-theme-subtle rounded-lg text-xs text-primary focus:border-rex-500 outline-none"
            />
          </div>

          <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
            {loading ? (
              <div className="p-8 text-center text-xs text-muted animate-pulse">Loading Ready-to-Floor steps...</div>
            ) : unassignedOps.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted border border-dashed border-theme-subtle rounded-xl">
                No pending Ready-to-Floor steps. Approve QC checkpoints on submitted Work Orders in QC Hub to send them here.
              </div>
            ) : (
              unassignedOps.map((op) => (
                <div
                  key={op.id}
                  draggable
                  onDragStart={() => setDraggedOp(op)}
                  onDragEnd={() => {
                    setDraggedOp(null);
                    setDragOverMachineId(null);
                  }}
                  className={`p-3 rounded-xl bg-surface2/40 border border-theme-subtle hover:border-rex-500/60 transition-all space-y-2 cursor-grab active:cursor-grabbing ${
                    draggedOp?.id === op.id ? 'opacity-50 scale-[0.98]' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-1.5 min-w-0">
                      <GripVertical size={14} className="text-muted shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-mono font-bold text-rex-600 dark:text-rex-400">
                            {op.woNo}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded border text-[9.5px] ${op.urgency.badgeClass}`}>
                            {op.urgency.label}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-primary mt-0.5 truncate">{op.operationName}</div>
                        <div className="text-[10.5px] text-secondary truncate">
                          {op.woTitle} • {op.customerName}
                        </div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-surface border border-theme-subtle font-mono text-[10.5px] font-bold text-primary shrink-0">
                      {op.plannedHrs}h
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-theme-subtle/50">
                    {op.stepQcPoints.length > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 text-[10px] font-bold">
                        <ShieldCheck size={10} /> {op.stepQcPoints.length} QC Point{op.stepQcPoints.length > 1 ? 's' : ''}
                      </span>
                    ) : (
                      <span className="text-[10px] text-muted">QC Ready</span>
                    )}

                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        icon={Package}
                        onClick={() => setViewingMaterialsOp(op)}
                        className="h-7 px-2 text-[11px]"
                      >
                        Mat ({op.plannedMaterials?.length || 0})
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        icon={Wrench}
                        onClick={() => openAssignModal(op)}
                        className="h-7 px-2.5 text-[11px] bg-rex-600 hover:bg-rex-700 text-white"
                      >
                        Assign
                      </Button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </GlassCard>

        {/* RIGHT COLUMN (8 cols): Machine Bay Daily Schedule Grid */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-surface p-3 rounded-xl border border-theme-subtle">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setStationTypeFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                  stationTypeFilter === 'all' ? 'bg-rex-600 text-white' : 'bg-surface2 text-secondary hover:text-primary'
                }`}
              >
                All Stations
              </button>
              {stationTypes.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStationTypeFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                    stationTypeFilter === st ? 'bg-rex-600 text-white' : 'bg-surface2 text-secondary hover:text-primary'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <select
              value={machineFilter}
              onChange={(e) => setMachineFilter(e.target.value)}
              className="px-3 py-1.5 bg-surface2/60 border border-theme-subtle rounded-lg text-xs text-primary outline-none"
            >
              <option value="all">All Machine Bays ({machineries.length})</option>
              {machineries.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name} ({m.type || 'Machine'})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleMachines.map((mach) => {
              const bayOps = scheduledOpsForDay.filter((op) => String(op.machineId) === String(mach.id));
              const totalBayHours = bayOps.reduce((sum, op) => sum + Number(op.plannedHrs || 0), 0);
              const loadPct = Math.min(100, Math.round((totalBayHours / shiftHours) * 100));
              const isDropTarget = dragOverMachineId === String(mach.id);

              return (
                <div
                  key={mach.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverMachineId(String(mach.id));
                  }}
                  onDragLeave={() => setDragOverMachineId((prev) => (prev === String(mach.id) ? null : prev))}
                  onDrop={async () => {
                    setDragOverMachineId(null);
                    if (draggedOp) {
                      const op = draggedOp;
                      setDraggedOp(null);
                      await assignOpToMachine(op, String(mach.id), selectedDate);
                    }
                  }}
                >
                  <GlassCard
                    className={`p-4 rounded-xl space-y-3 border-t-4 border-t-blue-500 transition-all ${
                      isDropTarget ? 'ring-2 ring-emerald-500 bg-emerald-500/5 scale-[1.01]' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black text-primary">{mach.name}</h3>
                        <div className="text-[11px] text-secondary">
                          {mach.type || 'Workshop Station'} {mach.code ? `• ${mach.code}` : ''}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                          bayOps.some((o) => String(o.status).toLowerCase() === 'in progress')
                            ? 'bg-emerald-500/15 text-emerald-600 border border-emerald-500/30'
                            : bayOps.length > 0
                            ? 'bg-blue-500/15 text-blue-600 border border-blue-500/30'
                            : 'bg-surface2 text-muted border border-theme-subtle'
                        }`}
                      >
                        {bayOps.length} Job{bayOps.length !== 1 ? 's' : ''}
                      </span>
                    </div>

                    {/* Capacity Bar */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10.5px] font-mono">
                        <span className="text-muted">
                          {dateScope === 'day' ? `${formatDate(selectedDate)} Load:` : 'Total Load:'}
                        </span>
                        <span className={loadPct > 95 ? 'text-rose-600 font-bold' : 'text-primary font-bold'}>
                          {totalBayHours.toFixed(1)}h / {shiftHours}h ({loadPct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-surface2 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            loadPct > 95 ? 'bg-rose-500' : loadPct > 70 ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${loadPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Scheduled Operations */}
                    <div className="space-y-2 pt-2 border-t border-theme-subtle/60">
                      {bayOps.length === 0 ? (
                        <div className="py-5 text-center text-[11px] text-muted italic border border-dashed border-theme-subtle rounded-lg">
                          Drop a step here to schedule on {formatDate(selectedDate)}
                        </div>
                      ) : (
                        bayOps.map((op) => {
                          const emp = employees.find((e) => String(e.id) === String(op.employeeId));
                          return (
                            <div
                              key={op.id}
                              draggable
                              onDragStart={() => setDraggedOp(op)}
                              onDragEnd={() => {
                                setDraggedOp(null);
                                setDragOverMachineId(null);
                              }}
                              className="p-2.5 rounded-xl bg-surface2/45 border border-theme-subtle text-xs space-y-1.5 cursor-grab active:cursor-grabbing hover:border-blue-500/40"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-bold text-rex-600 dark:text-rex-400">
                                  {op.woNo} • {op.operationName}
                                </span>
                                <span className="font-mono text-[10.5px] font-bold text-primary">
                                  {op.plannedHrs}h
                                </span>
                              </div>
                              <div className="text-[11px] text-secondary truncate">{op.woTitle}</div>
                              <div className="flex items-center justify-between text-[10.5px] text-secondary">
                                <span className="flex items-center gap-1 truncate">
                                  <User size={11} /> {emp?.name || 'Unassigned Operator'}
                                </span>
                                {op.stepQcPoints.length > 0 && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                    <ShieldCheck size={10} /> {op.stepQcPoints.length} QC
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center justify-between pt-1.5 border-t border-theme-subtle/40">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/production/qc?wo=${encodeURIComponent(op.woNo)}`)}
                                    className="text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-0.5"
                                  >
                                    <ShieldCheck size={11} /> QC
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openAssignModal(op, mach.id)}
                                    className="text-[10.5px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setViewingMaterialsOp(op)}
                                    className="text-[10.5px] font-semibold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-0.5"
                                  >
                                    <Package size={10} /> Materials ({op.plannedMaterials?.length || 0})
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/production/work-orders/${op.woId}/adjust`)}
                                    className="text-[10.5px] font-semibold text-muted hover:text-primary flex items-center gap-0.5"
                                  >
                                    <ExternalLink size={10} /> Edit BOM
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleUnassign(op.id)}
                                  className="text-[10.5px] font-semibold text-rose-500 hover:underline flex items-center gap-0.5"
                                >
                                  <RotateCcw size={10} /> Unassign
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </GlassCard>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Assign Operation Modal */}
      <Modal
        isOpen={Boolean(assigningOp)}
        onClose={() => setAssigningOp(null)}
        title={assigningOp ? `Schedule ${assigningOp.operationName}` : 'Assign Step'}
        size="md"
      >
        {assigningOp && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-surface2/50 border border-theme-subtle text-xs space-y-1">
              <div className="font-mono font-bold text-rex-600">{assigningOp.woNo}</div>
              <div className="font-bold text-primary">{assigningOp.woTitle}</div>
              <div className="text-muted">Planned Duration: {assigningOp.plannedHrs} hours</div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-muted mb-1">Machine Bay *</label>
                <select
                  value={targetMachineId}
                  onChange={(e) => setTargetMachineId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface2/60 border border-theme-subtle text-xs font-semibold text-primary outline-none"
                >
                  {machineries.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.type || 'Machine'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-muted mb-1">Operator</label>
                <select
                  value={targetEmployeeId}
                  onChange={(e) => setTargetEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface2/60 border border-theme-subtle text-xs font-semibold text-primary outline-none"
                >
                  <option value="">-- Unassigned --</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} {e.designation ? `(${e.designation})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-muted mb-1">Schedule Date</label>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface2/60 border border-theme-subtle text-xs font-mono font-semibold text-primary outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-theme-subtle">
              <Button variant="ghost" size="sm" icon={X} onClick={() => setAssigningOp(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={CheckCircle2}
                loading={savingAssign}
                onClick={handleSaveAssign}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                Save Schedule
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── PLANNED MATERIALS DETAILS MODAL ───────────────────────────────────── */}
      <Modal
        isOpen={Boolean(viewingMaterialsOp)}
        onClose={() => setViewingMaterialsOp(null)}
        title={viewingMaterialsOp ? `Planned Materials — ${viewingMaterialsOp.woNo}` : 'Planned Materials'}
        size="lg"
      >
        {viewingMaterialsOp && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-surface2/60 border border-theme-subtle flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-primary">{viewingMaterialsOp.woTitle}</div>
                <div className="text-[11px] text-muted">{viewingMaterialsOp.customerName}</div>
              </div>
              <Button
                size="sm"
                variant="outline"
                icon={ExternalLink}
                onClick={() => {
                  const woId = viewingMaterialsOp.woId;
                  setViewingMaterialsOp(null);
                  navigate(`/production/work-orders/${woId}/material-plan`);
                }}
              >
                Edit Material Plan
              </Button>
            </div>

            {!viewingMaterialsOp.plannedMaterials || viewingMaterialsOp.plannedMaterials.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted border border-dashed border-theme-subtle rounded-lg">
                No materials have been planned for this Work Order yet.
              </div>
            ) : (
              <div className="overflow-x-auto border border-theme-subtle rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface2/60 text-[10px] uppercase tracking-wider text-muted font-bold border-b border-theme-subtle">
                    <tr>
                      <th className="px-3 py-2">Mat #</th>
                      <th className="px-3 py-2">Material</th>
                      <th className="px-3 py-2">Profile</th>
                      <th className="px-3 py-2">Spec / Dimensions</th>
                      <th className="px-3 py-2 text-right">Planned Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-theme-subtle/50">
                    {viewingMaterialsOp.plannedMaterials.map((m: any, idx: number) => (
                      <tr key={idx} className="hover:bg-surface2/30">
                        <td className="px-3 py-2 font-mono font-bold text-rex-600 dark:text-rex-400">{m.matNumber}</td>
                        <td className="px-3 py-2 font-semibold text-primary">
                          {m.material}
                          {m.partTitle && <span className="block text-[10px] text-muted font-normal">{m.partTitle}</span>}
                        </td>
                        <td className="px-3 py-2 text-secondary">{m.profile}</td>
                        <td className="px-3 py-2 font-mono text-secondary">{m.spec || '-'}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-primary">
                          {m.qty} {m.unit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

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
  Cpu,
  ShieldCheck,
  Sparkles,
  ExternalLink,
  X,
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

export const WorkshopPlanning: React.FC = () => {
  const navigate = useNavigate();

  const [workOrders, setWorkOrders] = useState<any[]>([]);
  const [machineries, setMachineries] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [shiftHours] = useState<number>(8.0);
  const [searchQuery, setSearchQuery] = useState('');
  const [machineFilter, setMachineFilter] = useState<string>('all');

  // Assign Modal State
  const [assigningOp, setAssigningOp] = useState<any | null>(null);
  const [targetMachineId, setTargetMachineId] = useState<string>('');
  const [targetEmployeeId, setTargetEmployeeId] = useState<string>('');
  const [targetDate, setTargetDate] = useState<string>(selectedDate);
  const [savingAssign, setSavingAssign] = useState(false);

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

  // Flatten active operations from all open Work Orders
  const allOperations = useMemo(() => {
    const ops: any[] = [];
    workOrders.forEach((wo) => {
      const woStatus = String(wo.status || '').toLowerCase();
      if (woStatus === 'completed' || woStatus === 'closed') return;
      const urgency = computeDueUrgency(wo.dueDate || wo.deliveryDate);
      const woOps = Array.isArray(wo.operations) ? wo.operations : [];
      woOps.forEach((op: any) => {
        if (String(op.status || '').toLowerCase() === 'completed') return;
        ops.push({
          ...op,
          woId: wo.id,
          woNo: wo.orderNo || wo.id,
          woTitle: wo.title || wo.productName || 'Production Job',
          customerName: wo.customerName || 'Customer',
          dueDate: wo.dueDate || wo.deliveryDate || '',
          urgency,
          plannedHrs: Number(op.plannedHours || 1),
        });
      });
    });

    return ops.sort((a, b) => a.urgency.daysDiff - b.urgency.daysDiff);
  }, [workOrders]);

  const unassignedOps = useMemo(() => {
    return allOperations.filter((op) => {
      if (op.machineId) return false;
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

  const scheduledOps = useMemo(() => allOperations.filter((op) => Boolean(op.machineId)), [allOperations]);
  const inProgressOps = useMemo(
    () => allOperations.filter((op) => String(op.status || '').toLowerCase() === 'in progress'),
    [allOperations]
  );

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
      const res = await fetch(`${API_URL}/production/operations/${assigningOp.id}/assign`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          machineId: targetMachineId || null,
          employeeId: targetEmployeeId || null,
          scheduledStart: `${targetDate} 08:00:00`,
          scheduledEnd: `${targetDate} 17:00:00`,
        }),
      });
      if (!res.ok) throw new Error('Failed to assign operation');
      showToast('success', `${assigningOp.operationName} scheduled on floor.`);
      setAssigningOp(null);
      await loadFloorData();
    } catch (err: any) {
      showToast('error', err?.message || 'Assignment failed');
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
      showToast('success', 'Moved back to unassigned queue.');
      await loadFloorData();
    } catch (err: any) {
      showToast('error', err?.message || 'Unassign failed');
    }
  };

  const handleAutoPlan = async () => {
    if (unassignedOps.length === 0 || machineries.length === 0) return;
    try {
      const assignments = unassignedOps.slice(0, 15).map((op, idx) => {
        const opLower = String(op.operationName || '').toLowerCase();
        const match =
          machineries.find((m) => {
            const t = String(m.type || m.name || '').toLowerCase();
            return t && (opLower.includes(t) || t.includes(opLower.split(' ')[0]));
          }) || machineries[idx % machineries.length];
        return {
          operationId: op.id,
          machineId: match.id,
          employeeId: employees[idx % Math.max(employees.length, 1)]?.id || null,
          scheduledStart: `${selectedDate} 08:00:00`,
          scheduledEnd: `${selectedDate} 17:00:00`,
        };
      });

      const res = await fetch(`${API_URL}/production/operations/batch-assign`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignments }),
      });
      if (!res.ok) throw new Error('Auto-plan failed');
      showToast('success', `Auto-scheduled ${assignments.length} operation(s) to machine bays.`);
      await loadFloorData();
    } catch (err: any) {
      showToast('error', err?.message || 'Auto-plan failed');
    }
  };

  const visibleMachines = useMemo(() => {
    if (machineFilter === 'all') return machineries;
    return machineries.filter((m) => String(m.id) === machineFilter);
  }, [machineries, machineFilter]);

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

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-theme-subtle">
        <div>
          <h1 className="text-xl font-black text-primary tracking-tight flex items-center gap-2">
            <Factory size={20} className="text-rex-500" />
            Production Floor Planning
          </h1>
          <p className="text-xs text-secondary mt-1">
            Assign planned Work Order route steps to workshop machine bays, balance daily shift hours, and track floor execution.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 bg-surface border border-theme-subtle px-2.5 py-1 rounded-lg text-xs">
            <Calendar size={13} className="text-muted" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent font-mono font-semibold text-primary outline-none"
            />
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
              Auto-Assign Pending ({unassignedOps.length})
            </Button>
          )}
        </div>
      </div>

      {/* Floor KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard className="p-4 border-l-4 border-l-amber-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Waiting for Machine</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1 font-mono">
            {unassignedOps.length}
          </div>
        </GlassCard>
        <GlassCard className="p-4 border-l-4 border-l-blue-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Scheduled on Floor</div>
          <div className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1 font-mono">
            {scheduledOps.length}
          </div>
        </GlassCard>
        <GlassCard className="p-4 border-l-4 border-l-emerald-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">In Progress Now</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 font-mono">
            {inProgressOps.length}
          </div>
        </GlassCard>
        <GlassCard className="p-4 border-l-4 border-l-indigo-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Active Machine Bays</div>
          <div className="text-2xl font-black text-primary mt-1 font-mono">{machineries.length}</div>
        </GlassCard>
      </div>

      {/* 2-Column Floor Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (4 cols): Unassigned Route Steps Queue */}
        <GlassCard className="lg:col-span-4 p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-theme-subtle pb-2.5">
            <div>
              <h2 className="text-xs font-black uppercase tracking-wider text-primary">
                Unassigned Route Steps ({unassignedOps.length})
              </h2>
              <p className="text-[11px] text-muted">Click Assign to place on a machine bay</p>
            </div>
          </div>

          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              placeholder="Search WO #, operation, customer..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 bg-surface2/50 border border-theme-subtle rounded-lg text-xs text-primary outline-none focus:border-rex-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-primary"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
            {loading ? (
              <div className="py-10 text-center text-xs text-muted animate-pulse">Loading floor queue...</div>
            ) : unassignedOps.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted">
                All planned route steps are assigned!
              </div>
            ) : (
              unassignedOps.map((op) => (
                <div
                  key={op.id}
                  className="p-3 rounded-xl bg-surface2/35 border border-theme-subtle hover:border-rex-500/40 transition-all space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[11px] font-black text-rex-600 dark:text-rex-400">
                          {op.woNo}
                        </span>
                        <span className={`px-1.5 py-0.2 rounded text-[9.5px] border ${op.urgency.badgeClass}`}>
                          {op.urgency.label}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-primary mt-0.5 truncate">{op.operationName}</div>
                      <div className="text-[10.5px] text-secondary truncate">
                        {op.customerName} • {op.woTitle}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono font-bold text-primary bg-surface px-2 py-0.5 rounded border border-theme-subtle shrink-0">
                      {op.plannedHrs}h
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-1.5 border-t border-theme-subtle/50">
                    <button
                      type="button"
                      onClick={() => navigate(`/production/work-orders/${op.woId}`)}
                      className="text-[10.5px] font-semibold text-muted hover:text-primary flex items-center gap-1"
                    >
                      <ExternalLink size={11} /> View WO
                    </button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => openAssignModal(op)}
                      className="h-6 px-2.5 text-[10.5px] bg-rex-600 hover:bg-rex-700 text-white font-bold"
                    >
                      Assign Machine →
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </GlassCard>

        {/* RIGHT COLUMN (8 cols): Machine Bays & Floor Schedule */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between bg-surface p-3 rounded-xl border border-theme-subtle">
            <div className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-2">
              <Cpu size={15} className="text-blue-500" />
              Workshop Machine Bays ({visibleMachines.length})
            </div>
            <select
              value={machineFilter}
              onChange={(e) => setMachineFilter(e.target.value)}
              className="bg-surface2/60 border border-theme-subtle px-2.5 py-1 rounded-lg text-xs font-semibold text-primary outline-none"
            >
              <option value="all">All Machines ({machineries.length})</option>
              {machineries.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.type || 'Machine'})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleMachines.map((mach) => {
              const bayOps = scheduledOps.filter((op) => String(op.machineId) === String(mach.id));
              const totalBayHours = bayOps.reduce((sum, op) => sum + Number(op.plannedHrs || 0), 0);
              const loadPct = Math.min(100, Math.round((totalBayHours / shiftHours) * 100));

              return (
                <GlassCard key={mach.id} className="p-4 space-y-3 border-t-4 border-t-blue-500">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-primary">{mach.name}</h3>
                      <div className="text-[11px] text-secondary">
                        {mach.type || 'Workshop Station'} {mach.code ? `• ${mach.code}` : ''}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        bayOps.some((o) => String(o.status).toLowerCase() === 'in progress')
                          ? 'bg-emerald-500/15 text-emerald-600 border border-emerald-500/30'
                          : bayOps.length > 0
                          ? 'bg-blue-500/15 text-blue-600 border border-blue-500/30'
                          : 'bg-surface2 text-muted border border-theme-subtle'
                      }`}
                    >
                      {bayOps.length} Job(s)
                    </span>
                  </div>

                  {/* Capacity Bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10.5px] font-mono">
                      <span className="text-muted">Shift Load:</span>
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

                  {/* Assigned Operations */}
                  <div className="space-y-2 pt-2 border-t border-theme-subtle/60">
                    {bayOps.length === 0 ? (
                      <div className="py-4 text-center text-[11px] text-muted italic">
                        Machine bay idle — assign steps from left queue
                      </div>
                    ) : (
                      bayOps.map((op) => {
                        const emp = employees.find((e) => String(e.id) === String(op.employeeId));
                        return (
                          <div
                            key={op.id}
                            className="p-2.5 rounded-lg bg-surface2/45 border border-theme-subtle text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-rex-600 dark:text-rex-400">
                                {op.woNo} • {op.operationName}
                              </span>
                              <span className="font-mono text-[10.5px] font-bold text-primary">
                                {op.plannedHrs}h
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[10.5px] text-secondary">
                              <span className="flex items-center gap-1 truncate">
                                <User size={11} /> {emp?.name || 'Unassigned Operator'}
                              </span>
                              {op.scheduledStart && (
                                <span className="font-mono text-muted">
                                  {formatDate(String(op.scheduledStart).slice(0, 10))}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center justify-between pt-1 border-t border-theme-subtle/40">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/production/work-orders/${op.woId}?tab=qc_rework`)}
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
                              </div>
                              <button
                                type="button"
                                onClick={() => handleUnassign(op.id)}
                                className="text-[10.5px] font-semibold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-0.5"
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
              );
            })}
          </div>
        </div>
      </div>

      {/* Quick Assign Modal */}
      <Modal
        isOpen={!!assigningOp}
        onClose={() => setAssigningOp(null)}
        title={`Schedule Operation — ${assigningOp?.woNo || ''}`}
        size="md"
      >
        {assigningOp && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-surface2/50 border border-theme-subtle text-xs">
              <div className="font-bold text-primary">{assigningOp.operationName}</div>
              <div className="text-secondary mt-0.5">
                {assigningOp.customerName} • Planned Time: <strong>{assigningOp.plannedHrs}h</strong>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-secondary mb-1">Machine Bay *</label>
              <select
                value={targetMachineId}
                onChange={(e) => setTargetMachineId(e.target.value)}
                className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-xs font-semibold text-primary"
              >
                <option value="">Select Machine...</option>
                {machineries.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.type || 'Machine'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-secondary mb-1">Operator</label>
                <select
                  value={targetEmployeeId}
                  onChange={(e) => setTargetEmployeeId(e.target.value)}
                  className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-xs font-semibold text-primary"
                >
                  <option value="">Unassigned</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-secondary mb-1">Scheduled Date</label>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full bg-surface border border-theme-subtle px-3 py-2 rounded-lg text-xs font-mono font-semibold text-primary"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-theme-subtle">
              <Button variant="ghost" size="sm" onClick={() => setAssigningOp(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSaveAssign}
                disabled={savingAssign || !targetMachineId}
                className="bg-rex-600 hover:bg-rex-700 text-white"
              >
                {savingAssign ? 'Saving...' : 'Confirm Schedule'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
